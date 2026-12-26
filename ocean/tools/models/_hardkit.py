"""硬表面拼装件：面板、倒角盒、圆角拉伸、旋转体、管件，自动把各部件的贴图块排进一张拼板。船用。
每个部件带局部 UV（0..1）和部件编号 mat；最细一级登记尺寸，三级细节共用同一块贴图。"""
from _coast import *


class Kit:
    def __init__(self, res=2048, pad=3):
        self.res, self.pad = res, pad
        self.ids, self.size, self.names, self.swatch = {}, [], [], []
        self.rect = None

    def key(self, name, w, h, dens=1., swatch=False):
        if name not in self.ids:
            assert self.rect is None, f'排版后又出现新部件 {name}'
            self.ids[name] = len(self.names)
            self.names.append(name); self.size.append((max(w * dens, .02), max(h * dens, .02))); self.swatch.append(swatch)
        return self.ids[name]

    # 天际线装箱，二分找最大比例；允许横竖对调
    def pack(self):
        order = sorted(range(len(self.size)), key=lambda i: -min(self.size[i]) * 1e3 - max(self.size[i]))
        def attempt(k):
            W = self.res
            sky = [(0, 0, W)]           # (x, y, 宽)
            out = {}
            for i in order:
                a, b = (int(math.ceil(q * k)) + 2 * self.pad for q in self.size[i])
                best = None
                for w, h, ro in ((a, b, 0), (b, a, 1)):
                    if w > W or h > W:
                        continue
                    for s in range(len(sky)):
                        x = sky[s][0]
                        if x + w > W:
                            continue
                        y, left, j = 0, w, s
                        while left > 0:
                            y = max(y, sky[j][1]); left -= sky[j][2]; j += 1
                        if y + h > W:
                            continue
                        c = (y + h, x, w, h, ro, y)
                        if best is None or c < best:
                            best = c
                if best is None:
                    return None
                top, x, w, h, ro, y = best
                out[i] = (x, y, w, h, ro)
                new = []
                for (sx, sy, sw) in sky:
                    if sx + sw <= x or sx >= x + w:
                        new.append((sx, sy, sw)); continue
                    if sx < x:
                        new.append((sx, sy, x - sx))
                    if sx + sw > x + w:
                        new.append((x + w, sy, sx + sw - x - w))
                new.append((x, top, w))
                new.sort()
                sky = [new[0]]
                for q in new[1:]:
                    if q[1] == sky[-1][1]:
                        sky[-1] = (sky[-1][0], q[1], sky[-1][2] + q[2])
                    else:
                        sky.append(q)
            return out
        lo, hi, best = 5., 2000., None
        for _ in range(22):
            m = (lo + hi) / 2
            r = attempt(m)
            if r:
                lo, best = m, r
            else:
                hi = m
        self.scale = lo
        self.rect = np.array([best[i] for i in range(len(self.size))], float)
        used = sum((r[2] * r[3] for r in best.values())) / self.res ** 2
        print(f'  拼板 {len(self.size)} 块，{lo:.0f} 像素/米，占用 {used:.0%}')

    def apply(self, g):
        """局部 UV → 拼板 UV。"""
        r = self.rect[g.mat]
        a = np.clip(g.uv, 0, 1)
        s = np.where(r[:, None, 4:5] > 0, a[..., ::-1], a)
        g = g.copy()
        g.uv = (r[:, None, :2] + self.pad + s * (r[:, None, 2:4] - 2 * self.pad)) / self.res
        return g

    def local(self, uv, mat):
        r = self.rect[mat]
        s = (uv * self.res - r[:, :2] - self.pad) / (r[:, 2:4] - 2 * self.pad)
        return np.clip(np.where(r[:, 4:5] > 0, s[:, ::-1], s), 0, 1)

    # ---------------------------------------------------------- 部件
    def panel(self, P, name, out=None, inside=None, dens=1., closed=False, uv=None, swatch=False, tint=None, split=False):
        """参数面 P (nu,nv,3)：u 沿第一维、v 沿第二维，按弧长铺。out 给出外法线大致方向，inside 给出内部一点。"""
        P = np.asarray(P, float)
        if closed:
            Q = np.concatenate([P, P[:, :1]], 1)
        else:
            Q = P
        lu = np.linalg.norm(np.diff(Q, axis=0), axis=2).mean(1)
        lv = np.linalg.norm(np.diff(Q, axis=1), axis=2).mean(0)
        su, sv = np.r_[0, np.cumsum(lu)], np.r_[0, np.cumsum(lv)]
        k = self.key(name, su[-1], sv[-1], dens, swatch)
        g = Part.of(grid(P, closed_v=closed, mat=k), tint)
        iu = np.round(g.uv[..., 0] * (len(su) - 1)).astype(int); iv = np.round(g.uv[..., 1] * (len(sv) - 1)).astype(int)
        g.uv = np.stack([su[iu] / max(su[-1], 1e-9), sv[iv] / max(sv[-1], 1e-9)], -1)
        if uv is not None:
            g.uv = g.uv * [uv[2] - uv[0], uv[3] - uv[1]] + [uv[0], uv[1]]
        a, b, c = (g.v[g.f[:, q]] for q in range(3))
        n = np.cross(b - a, c - a)
        ref = (n @ np.asarray(out, float)).sum() if out is not None else (n * ((a + b + c) / 3 - np.asarray(inside, float))).sum() if inside is not None else 1
        if ref < 0:
            g.f, g.uv = g.f[:, ::-1].copy(), g.uv[:, ::-1].copy()
        return drop(g)

    def box(self, size, name, t=(0, 0, 0), M=None, c=.008, dens=1., swatch=False, tint=None, skip=''):
        """倒角盒，44 个三角形。skip 里写不要的面，如 '-y'。"""
        w, h, d = size
        c = min(c, w * .45, h * .45, d * .45)
        hs = np.array([w, h, d]) / 2
        V, ix = [], {}
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    sg = np.array([sx, sy, sz])
                    for ax in range(3):
                        p = sg * (hs - c); p[ax] = sg[ax] * hs[ax]
                        ix[(sx, sy, sz, ax)] = len(V); V.append(p)
        V = np.array(V)
        F, A = [], []
        def quad(q, ax):
            F.extend([(q[0], q[1], q[2]), (q[0], q[2], q[3])]); A.extend([ax, ax])
        for ax in range(3):
            o = [(1, 2), (0, 2), (0, 1)][ax]
            for s in (-1, 1):
                if ('-+'[s > 0] + 'xyz'[ax]) in skip:
                    continue
                def cn(a, b):
                    k = [0, 0, 0]; k[ax] = s; k[o[0]] = a; k[o[1]] = b
                    return ix[(*k, ax)]
                quad([cn(-1, -1), cn(1, -1), cn(1, 1), cn(-1, 1)], ax)
        for ax in range(3):                 # 沿 ax 方向的 4 条棱
            o = [(1, 2), (0, 2), (0, 1)][ax]
            for a in (-1, 1):
                for b in (-1, 1):
                    if ('-+'[a > 0] + 'xyz'[o[0]]) in skip or ('-+'[b > 0] + 'xyz'[o[1]]) in skip:
                        continue
                    def cn(s, face):
                        k = [0, 0, 0]; k[ax] = s; k[o[0]] = a; k[o[1]] = b
                        return ix[(*k, face)]
                    quad([cn(-1, o[0]), cn(1, o[0]), cn(1, o[1]), cn(-1, o[1])], 1 if 1 in o else 2)
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    if any(('-+'[s > 0] + 'xyz'[q]) in skip for q, s in enumerate((sx, sy, sz))):
                        continue
                    F.append(tuple(ix[(sx, sy, sz, q)] for q in range(3))); A.append(1)
        F, A = np.array(F), np.array(A)
        a_, b_, c_ = (V[F[:, q]] for q in range(3))
        bad = (np.cross(b_ - a_, c_ - a_) * ((a_ + b_ + c_) / 3)).sum(1) < 0
        F[bad] = F[bad][:, ::-1]
        q = V[F] / (2 * hs) + .5
        uv = np.where((A == 0)[:, None, None], q[..., [2, 1]], np.where((A == 1)[:, None, None], q[..., [0, 2]], q[..., [0, 1]]))
        sg = np.take_along_axis(V[F].mean(1), A[:, None], 1)[:, 0]          # 对面那一侧左右翻过来，字才不会反
        rev = ((A == 0) & (sg > 0)) | ((A == 2) & (sg < 0))
        uv[rev, :, 0] = 1 - uv[rev, :, 0]
        if swatch:
            mat = np.full(len(F), self.key(name, .25, .25, dens, True))
        else:
            ks = [self.key(f'{name}.x', d, h, dens), self.key(f'{name}.y', w, d, dens), self.key(f'{name}.z', w, h, dens)]
            mat = np.array(ks)[A]
        g = Part(V, F, uv, None, mat, tint)
        if M is not None:
            g.v = g.v @ np.asarray(M).T
        g.v = g.v + np.asarray(t, float)
        return drop(g)

    def extrude(self, prof, z0, z1, name, bevel=.012, fillet=.0, nf=3, M=None, t=(0, 0, 0), dens=1., swatch=False, tint=None, caps=(1, 1), seg=1, side=True):
        """平面轮廓 prof (n,2) 逆时针，在 z0..z1 之间拉伸。fillet 圆掉轮廓拐角（可逐点给），bevel 是端面倒角。"""
        prof = np.asarray(prof, float)
        if np.any(np.asarray(fillet) > 0):
            fl = np.broadcast_to(fillet, (len(prof),))
            out = []
            for i in range(len(prof)):
                p, a, b = prof[i], prof[i - 1] - prof[i], prof[(i + 1) % len(prof)] - prof[i]
                la, lb = np.linalg.norm(a), np.linalg.norm(b)
                r = min(fl[i], la * .48, lb * .48)
                if r <= 1e-6:
                    out.append(p); continue
                a, b = a / la, b / lb
                for s in np.linspace(0, 1, nf):
                    out.append((1 - s) ** 2 * (p + a * r) + 2 * s * (1 - s) * p + s * s * (p + b * r))
            prof = np.array(out)
        n = len(prof)
        nx = np.roll(prof, -1, 0) - prof
        nrm = unit(np.stack([nx[:, 1], -nx[:, 0]], 1))
        vn = unit(nrm + np.roll(nrm, 1, 0))
        vn = vn / np.maximum((vn * nrm).sum(1, keepdims=True), .5)
        bevel = min(bevel, abs(z1 - z0) * .45)
        ins = prof - vn * bevel
        zs = [(z0, ins), (z0 + bevel, prof)] + [(z0 + bevel + (z1 - z0 - 2 * bevel) * i / seg, prof) for i in range(1, seg)] + [(z1 - bevel, prof), (z1, ins)]
        if bevel <= 1e-6:
            zs = [(z0 + (z1 - z0) * i / seg, prof) for i in range(seg + 1)]
        P = np.stack([np.concatenate([q, np.full((n, 1), z)], 1) for z, q in zs])
        ctr = np.r_[prof.mean(0), (z0 + z1) / 2]
        parts = []
        if side:
            Q = np.concatenate([P, P[:, :1]], 1)
            lu = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))]; lv = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=1), axis=2).mean(0))]
            k = self.key(name if swatch else name + '.s', .25 if swatch else lu[-1], .25 if swatch else lv[-1], dens, swatch)
            g = Part.of(grid(P, closed_v=True, mat=k), tint)
            iu, iv = np.round(g.uv[..., 0] * (len(P) - 1)).astype(int), np.round(g.uv[..., 1] * n).astype(int)
            g.uv = np.stack([lu[iu] / lu[-1], lv[iv] / lv[-1]], -1)
            parts.append(g)
        lo, hi = prof.min(0), prof.max(0)
        kc = self.key(name if swatch else name + '.c', .25 if swatch else hi[0] - lo[0], .25 if swatch else hi[1] - lo[1], dens, swatch)
        tris = _earclip(prof)
        base = len(P) * n
        g = parts[0] if parts else Part(P.reshape(-1, 3), np.zeros((0, 3), int), np.zeros((0, 3, 2)), None, None, tint)
        F, U, Mt = [g.f], [g.uv], [g.mat]
        for on, row, rev in ((caps[0], 0, False), (caps[1], len(P) - 1, True)):
            if not on:
                continue
            f = tris + row * n
            uvc = ((P[row][tris][..., :2] - lo) / np.maximum(hi - lo, 1e-9))
            F.append(f); U.append(uvc); Mt.append(np.full(len(f), kc))
        g = Part(g.v, np.concatenate(F), np.concatenate(U), None, np.concatenate(Mt), g.tint)
        # 逐面定向：端面朝 ±z，侧面朝轮廓外
        a_, b_, c_ = (g.v[g.f[:, q]] for q in range(3))
        fn = np.cross(b_ - a_, c_ - a_)
        want = np.zeros_like(fn)
        ns = len(F[0])
        if side:
            idx = np.tile(np.arange(n), 2 * (len(P) - 1))      # grid 的面按 (行, 边) 排两遍
            want[:ns, :2] = nrm[idx]
        off = ns
        for on, sg in ((caps[0], -1), (caps[1], 1)):
            if on:
                want[off:off + len(tris), 2] = sg * np.sign(z1 - z0); off += len(tris)
        bad = (fn * want).sum(1) < 0
        g.f[bad], g.uv[bad] = g.f[bad][:, ::-1], g.uv[bad][:, ::-1]
        if M is not None:
            g.v = g.v @ np.asarray(M).T
        g.v = g.v + np.asarray(t, float)
        return drop(g)

    def tube(self, pts, r, n, name, smooth=0, caps=(.0, .0), swatch=True, dens=1., tint=None, tile=None, up=None, wob=None, spin=0.):
        """管件。smooth>0 时先用样条细分到这么多点。默认贴公用色块。"""
        pts = np.asarray(pts, float)
        r = np.asarray(r, float)
        if smooth:
            s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
            q = np.linspace(0, s[-1], smooth)
            if r.ndim:
                r = np.interp(q, s, r) if r.ndim == 1 else np.stack([np.interp(q, s, r[:, k]) for k in range(2)], 1)
            pts = PchipInterpolator(s, pts)(q) if len(pts) > 2 else np.stack([np.interp(q, s, pts[:, k]) for k in range(3)], 1)
        l = np.linalg.norm(np.diff(pts, axis=0), axis=1).sum()
        k = self.key(name, .1 if swatch else float(np.mean(r)) * tau, .5 if swatch else l, dens, swatch)
        return pipe(pts, r, n, (0, 0, 1, 1), caps=caps, mat=k, tint=tint, tile=tile, up=up, wob=wob, spin=spin)

    def lathe(self, prof, n, name, axis=(0, 1, 0), at=(0, 0, 0), dens=1., swatch=False, tint=None):
        prof = np.asarray(prof, float)
        l = np.linalg.norm(np.diff(prof, axis=0), axis=1).sum()
        k = self.key(name, .25 if swatch else prof[:, 0].max() * tau, .25 if swatch else l, dens, swatch)
        g = lathe(prof, n, axis=axis, at=at, tint=tint)
        g.mat[:] = k
        return g


def _earclip(p):
    """简单多边形三角化（逆时针）。"""
    p = np.asarray(p, float)
    idx = list(range(len(p)))
    area = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if sum(area(p[0], p[i], p[(i + 1) % len(p)]) for i in range(len(p))) < 0:
        idx.reverse()
    out = []
    while len(idx) > 3:
        best = None
        for i in range(len(idx)):
            a, b, c = idx[i - 1], idx[i], idx[(i + 1) % len(idx)]
            s = area(p[a], p[b], p[c])
            if s <= 1e-14:
                continue
            if any(area(p[a], p[b], p[q]) >= -1e-14 and area(p[b], p[c], p[q]) >= -1e-14 and area(p[c], p[a], p[q]) >= -1e-14 for q in idx if q not in (a, b, c)):
                continue
            l = [np.linalg.norm(p[a] - p[b]), np.linalg.norm(p[b] - p[c]), np.linalg.norm(p[c] - p[a])]
            sc = s / max(l) ** 2
            if best is None or sc > best[0]:
                best = (sc, i, (a, b, c))
        if best is None:
            idx.pop(0); continue
        out.append(best[2]); idx.pop(best[1])
    out.append(tuple(idx))
    return np.array(out)


def sym(g):
    """左右各一份（z 镜像），共用贴图。"""
    return merge(g, g.mirrored(2))


# ------------------------------------------------------------------ 贴图取样噪声：按主轴投影，省时间
_NOISE = {}


def pn(P, N, wave, seed=0, stretch=(1, 1), octaves=2):
    """物体空间噪声，约 -1..1。wave 米；stretch 把 (横, 竖) 两个方向拉长。"""
    key = (seed % 16, octaves)
    if key not in _NOISE:
        _NOISE[key] = pnoise((1024, 1024), 64, 900 + seed % 16, octaves).astype(np.float32)
        if octaves > 2:         # 混进更低频的一层，边界打散
            _NOISE[key] = (_NOISE[key] * .8 + .6 * pnoise((1024, 1024), 200, 950 + seed % 16, 2)).astype(np.float32)
    im = _NOISE[key]
    ax = np.abs(N).argmax(1)
    a = np.choose(ax, [P[:, 2], P[:, 0], P[:, 0]]) + ax * 3.7 + seed * 1.31
    b = np.choose(ax, [P[:, 1], P[:, 2], P[:, 1]]) + seed * 2.17
    s = 64 / wave
    x = np.mod(a * s / stretch[0], 1024).astype(np.float32); y = np.mod(b * s / stretch[1], 1024).astype(np.float32)
    n = len(P); w = 4096; h = -(-n // w)
    X, Y = np.zeros(w * h, np.float32), np.zeros(w * h, np.float32)
    X[:n], Y[:n] = x, y
    return cv2.remap(im, X.reshape(h, w), Y.reshape(h, w), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP).reshape(-1)[:n].astype(float)


def bake_ao(g, res, dist, samples=32):
    """用 Cycles 按拼板 UV 烘一张近距离遮蔽图（0..1，行 0 为 v=0）。"""
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    sc = bpy.context.scene
    from _coast import _gpu
    sc.render.engine = 'CYCLES'; _gpu(sc)
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    w = sc.world or bpy.data.worlds.new('w'); sc.world = w
    w.light_settings.distance = dist
    o = to_object(Geo(g.v, g.f, g.uv, None, np.zeros(len(g.f), int)), 'ao')
    m = bpy.data.materials.new('ao'); m.use_nodes = True
    im = bpy.data.images.new('ao', res, res, float_buffer=True, is_data=True)
    q = m.node_tree.nodes.new('ShaderNodeTexImage'); q.image = im
    m.node_tree.nodes.active = q
    o.data.materials.append(m)
    sc.render.bake.margin = 6
    bpy.ops.object.bake(type='AO')
    a = np.empty(res * res * 4, np.float32); im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(res, res, 4)[..., 0]


def vert_ao(g, dist, samples=64):
    """逐顶点大范围遮蔽（0..1），Cycles 烘到顶点色，比逐条射线快得多。"""
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    sc = bpy.context.scene
    from _coast import _gpu
    sc.render.engine = 'CYCLES'; _gpu(sc)
    sc.cycles.samples = samples
    w = sc.world or bpy.data.worlds.new('w'); sc.world = w
    w.light_settings.distance = dist
    o = to_object(Geo(g.v, g.f, g.uv, None, np.zeros(len(g.f), int)), 'ao')
    a = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT')
    o.data.color_attributes.active_color = a
    m = bpy.data.materials.new('ao'); m.use_nodes = True
    o.data.materials.append(m)
    sc.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.bake(type='AO')
    sc.render.bake.target = 'IMAGE_TEXTURES'
    q = np.empty(len(g.v) * 4, np.float32); o.data.color_attributes['ao'].data.foreach_get('color', q)
    return q.reshape(-1, 4)[:, 0].astype(float)


# ------------------------------------------------------------------ 形体小件
def plan(K, prof, y0, y1, name, **kw):
    """俯视轮廓 (x,z)，沿 y 拉伸。"""
    q = np.asarray(prof, float) * [1, -1]
    if _area(q) < 0:
        q = q[::-1]
    return K.extrude(q, y0, y1, name, M=np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float), **kw)


def cross(K, prof, x0, x1, name, **kw):
    """横截面轮廓 (z,y)，沿 x 拉伸。"""
    q = np.asarray(prof, float)
    if _area(q) < 0:
        q = q[::-1]
    return K.extrude(q, -x1, -x0, name, M=np.array([[0, 0, -1], [0, 1, 0], [1, 0, 0]], float), **kw)


def side(K, prof, z0, z1, name, **kw):
    """侧面轮廓 (x,y)，沿 z 拉伸。"""
    q = np.asarray(prof, float)
    if _area(q) < 0:
        q = q[::-1]
    return K.extrude(q, z0, z1, name, **kw)


def _area(q):
    n = np.roll(q, -1, 0)
    return (q[:, 0] * n[:, 1] - q[:, 1] * n[:, 0]).sum() / 2


def rings(ys, cx, hl, hw, pw=2.6, n=20, cz=0., lean=0.):
    """竖直叠起来的超椭圆环 (nu,n,3)，发动机罩、支腿用。lean：y 随 x 倾斜（可逐环给）。"""
    ys = np.asarray(ys, float)
    cx, hl, hw, pw, cz, lean = (np.broadcast_to(np.asarray(q, float), ys.shape)[:, None] for q in (cx, hl, hw, pw, cz, lean))
    a = np.arange(n) / n * tau + tau / n / 2
    c, s = np.cos(a), np.sin(a)
    x = np.sign(c) * np.abs(c) ** (2 / pw) * hl
    z = np.sign(s) * np.abs(s) ** (2 / pw) * hw
    return np.stack([cx + x, ys[:, None] + lean * x, cz + z], -1)


def sweep(C, out, prof, up=(0, 1, 0)):
    """轮廓 prof [(外, 上)…] 沿曲线 C 扫掠 → (nu,nv,3)。"""
    prof = np.asarray(prof, float)
    return C[:, None] + out[:, None] * prof[None, :, :1] + np.asarray(up, float) * prof[None, :, 1:2]


def bend(pts, r, nb=3):
    """折线拐角倒圆：每个内角换成 nb 个点的圆弧，直段不加点。r 可逐角给。"""
    pts = np.asarray(pts, float)
    r = np.broadcast_to(r, (len(pts),))
    out = [pts[0]]
    for i in range(1, len(pts) - 1):
        a, b = pts[i - 1] - pts[i], pts[i + 1] - pts[i]
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        q = min(r[i], la * .49, lb * .49)
        if q < 1e-5:
            out.append(pts[i]); continue
        for t in np.linspace(0, 1, nb):
            out.append((1 - t) ** 2 * (pts[i] + a / la * q) + 2 * t * (1 - t) * pts[i] + t * t * (pts[i] + b / lb * q))
    return np.array(out + [pts[-1]])


def torus(K, c, R, r, n, m, name, axis=(0, 1, 0), **kw):
    ax = unit(axis); x = unit(np.cross(ax, [0, 0, 1.] if abs(ax[2]) < .9 else [1., 0, 0])); y = np.cross(ax, x)
    a, b = np.arange(n) / n * tau, np.arange(m) / m * tau
    d = np.cos(a)[:, None] * x + np.sin(a)[:, None] * y
    P = np.asarray(c, float) + d[:, None] * (R + r * np.cos(b))[None, :, None] + ax * (r * np.sin(b))[None, :, None]
    k = K.key(name, .25 if kw.get('swatch') else R * tau, .25 if kw.get('swatch') else r * tau, kw.get('dens', 1.), kw.get('swatch', False))
    g = Part.of(grid(P, closed_u=True, closed_v=True, mat=k), kw.get('tint'))
    a_, b_, c_ = (g.v[g.f[:, q]] for q in range(3))
    mid = (a_ + b_ + c_) / 3 - np.asarray(c, float); rad = mid - ax * (mid @ ax)[:, None]
    if ((np.cross(b_ - a_, c_ - a_)) * (mid - unit(rad) * R)).sum() < 0:
        g.f, g.uv = g.f[:, ::-1].copy(), g.uv[:, ::-1].copy()
    return g


def two(g, gap=.0):
    """薄片加背面。"""
    b = g.copy(); n = g.normals()
    b.f, b.uv = b.f[:, ::-1].copy(), b.uv[:, ::-1].copy()
    g = g.copy(); g.v = g.v + n * gap / 2; b.v = b.v - n * gap / 2
    return merge(g, b)


# ------------------------------------------------------------------ 上色
class Paint:
    """按部件名分派上色函数。注册 fn(p) → 改 p.c / p.r / p.h；p 有 P N uv(局部) tint ao(烘的近距遮蔽)。"""
    def __init__(self, K, ao=None):
        self.K, self.ao, self.rules = K, ao, []

    def on(self, *names):
        def deco(f):
            self.rules.append((names, f)); return f
        return deco

    def rule(self, name):
        best = None
        for names, f in self.rules:
            for q in names:
                if name == q or (q.endswith('*') and name.startswith(q[:-1])):
                    if best is None or len(q) > best[0]:
                        best = (len(q), f)
        assert best, f'没有上色规则：{name}'
        return best[1]

    def bake(self, g, res, nres=1024, rres=512, aok=.75):
        K = self.K
        keep = {}
        def paint(P, N, info):
            col, rgh, hgt = np.zeros((len(P), 3)), np.full(len(P), .5), np.zeros(len(P))
            loc = K.local(info['uv'], info['mat'])
            ao = np.ones(len(P))
            if self.ao is not None:
                m = self.ao.shape[0]
                ix = np.clip((info['uv'] * m).astype(int), 0, m - 1)
                ao = self.ao[ix[:, 1], ix[:, 0]]
            for k in np.unique(info['mat']):
                w = np.nonzero(info['mat'] == k)[0]
                p = Px(); p.P, p.N, p.uv, p.name, p.n = P[w], N[w], loc[w], K.names[k], len(w)
                p.ao = np.ones(len(w)) if K.swatch[k] else ao[w]
                p.c, p.r, p.h = np.ones((len(w), 3)) * .5, np.full(len(w), .5), np.zeros(len(w))
                p.size = K.size[k]
                self.rule(K.names[k])(p)
                a = p.ao ** aok
                col[w] = p.c * (.18 + .82 * a)[:, None]; rgh[w] = p.r; hgt[w] = p.h
            keep['h'] = hgt
            return np.clip(col, 0, 1), rgh
        t = bake(g, res, paint, lambda P, N, info: keep['h'])
        n = t['normal'].astype(np.float32) / 127.5 - 1
        n = unit(cv2.resize(n, (nres, nres), interpolation=cv2.INTER_AREA))
        t['normal'] = ((n * .5 + .5) * 255 + .5).astype(np.uint8)
        t['rough'] = cv2.resize(t['rough'], (rres, rres), interpolation=cv2.INTER_AREA)
        return t


class Px:
    def fill(self, col, r=None):
        self.c = np.broadcast_to(rgb(col) if isinstance(col, str) else np.asarray(col, float), (self.n, 3)).copy()
        if r is not None:
            self.r = np.full(self.n, float(r))
        return self

    def over(self, col, a, r=None):
        a = np.clip(np.broadcast_to(np.asarray(a, float), (self.n,)), 0, 1)
        self.c = over(self.c, col, a)
        if r is not None:
            self.r = self.r + (r - self.r) * a
        return self

    def mul(self, k):
        self.c = self.c * np.asarray(k, float)[..., None]; return self

    def noise(self, wave, seed=0, stretch=(1, 1), octaves=4):
        return pn(self.P, self.N, wave, seed, stretch, octaves)


_FONT = {}


def text(s, font='bahnschrift.ttf', px=160):
    """文字蒙版 (h,w) 0..1，行 0 在上。"""
    from PIL import ImageFont, ImageDraw
    if (s, font) not in _FONT:
        f = ImageFont.truetype('C:/Windows/Fonts/' + font, px)
        x0, y0, x1, y1 = f.getbbox(s)
        im = Image.new('L', (x1 - x0 + 8, y1 - y0 + 8), 0)
        ImageDraw.Draw(im).text((4 - x0, 4 - y0), s, 255, font=f)
        _FONT[(s, font)] = np.asarray(im, np.float32) / 255
    return _FONT[(s, font)]


def stamp(mask, a, b, x, y, h, w=None):
    """蒙版贴在 (a 向右, b 向上) 平面的 (x,y) 为左下角、高 h 处；返回每像素 0..1。"""
    H, W = mask.shape
    w = w or h * W / H
    u, v = (a - x) / w * W - .5, (1 - (b - y) / h) * H - .5
    # 按目标像素密度先缩小蒙版，免得锯齿
    n = len(u); q = 4096; m = -(-n // q)
    U, V = np.full(q * m, -9, np.float32), np.full(q * m, -9, np.float32); U[:n], V[:n] = u, v
    im = cv2.GaussianBlur(mask, (0, 0), max(H / (h * 230) * .42, .3))
    return cv2.remap(im, U.reshape(m, q), V.reshape(m, q), cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0).reshape(-1)[:n].astype(float)


def box2(a, b, a0, a1, b0, b1, r=.0, soft=.003):
    """圆角矩形蒙版，边缘柔化 soft 米。"""
    qx, qy = np.abs(a - (a0 + a1) / 2) - (a1 - a0) / 2 + r, np.abs(b - (b0 + b1) / 2) - (b1 - b0) / 2 + r
    d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
    return np.clip(.5 - d / soft, 0, 1)


def sdbox2(a, b, a0, a1, b0, b1, r=0.):
    qx, qy = np.abs(a - (a0 + a1) / 2) - (a1 - a0) / 2 + r, np.abs(b - (b0 + b1) / 2) - (b1 - b0) / 2 + r
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


def disc(a, b, x, y, r, soft=.003):
    return np.clip(.5 + (r - np.hypot(a - x, b - y)) / soft, 0, 1)


def outward(g, name=''):
    """自检：从外面打光线，看到背面的比例。"""
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    t = BVHTree.FromPolygons(g.v.tolist(), g.f.tolist())
    c, R = (g.v.min(0) + g.v.max(0)) / 2, np.linalg.norm(np.ptp(g.v, 0))
    rng = np.random.default_rng(1); bad, hit, where = 0, 0, {}
    for d in unit(rng.standard_normal((3000, 3))):
        o = c + d * R; a = g.v[rng.integers(len(g.v))] + rng.normal(0, .01, 3)
        r = unit(a - o); q = t.ray_cast(Vector(o), Vector(r))
        if q[0] is not None:
            hit += 1
            f = g.f[q[2]]; n = np.cross(g.v[f[1]] - g.v[f[0]], g.v[f[2]] - g.v[f[0]])
            if n @ r > 0:
                bad += 1; where[int(g.mat[q[2]])] = where.get(int(g.mat[q[2]]), 0) + 1
    return bad / max(hit, 1), where


# ------------------------------------------------------------------ 距离场模型：三级细节同板展开，法线直接取距离场梯度
def unwrap_all(lods, scale=(1, .42, .24), angle=62, margin=.003):
    """三级一起展开到同一张贴图，粗级占小块。返回带 UV 的各级。"""
    ext = np.ptp(lods[0].v, 0).max() * 1.3
    j = join(*[Geo(g.v * s + [i * ext, 0, 0], g.f, None, None, np.full(len(g.f), i)) for i, (g, s) in enumerate(zip(lods, scale))])
    u = unwrap(j, angle, margin)
    out = []
    for i, g in enumerate(lods):
        f = u.f[u.mat == i]
        a = np.unique(f); inv = np.zeros(len(u.v), int); inv[a] = np.arange(len(a))
        q = Part((u.v[a] - [i * ext, 0, 0]) / scale[i], inv[f], u.uv[u.mat == i])
        out.append(q)
    return out


def bake_field(lods, res, shade, nres=1024, rres=512, clampz=.22):
    """shade(P, N) → (颜色, 粗糙度, 物体空间法线)。切线空间用 UV 梯度，与 three.js 的求法一致。"""
    from seakit import _raster
    g = merge(*lods)
    tri = np.full((res, res), -1, np.int64); bary = np.zeros((res, res, 3))
    _raster(g.uv.astype(float), res, tri, bary)
    hit = tri != -1
    t = np.where(tri[hit] < -1, -2 - tri[hit], tri[hit]); b = bary[hit]
    n = np.concatenate([q.normals() for q in lods])
    P = np.einsum('kij,ki->kj', g.v[g.f[t]], b)
    N = unit(np.einsum('kij,ki->kj', n[g.f[t]], b))
    e1, e2 = g.v[g.f[:, 1]] - g.v[g.f[:, 0]], g.v[g.f[:, 2]] - g.v[g.f[:, 0]]
    d1, d2 = g.uv[:, 1] - g.uv[:, 0], g.uv[:, 2] - g.uv[:, 0]
    det = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]; det = np.where(np.abs(det) < 1e-14, 1e-14, det)
    T = unit((e1 * d2[:, 1:] - e2 * d1[:, 1:]) / det[:, None])[t]
    B = unit((e2 * d1[:, :1] - e1 * d2[:, :1]) / det[:, None])[t]
    T = unit(T - N * dot(T, N)); B = unit(B - N * dot(B, N))
    c, r, m = shade(P, N)
    q = np.stack([(m * T).sum(1), (m * B).sum(1), np.maximum((m * N).sum(1), clampz)], 1)
    q = unit(q)
    near = ndi.distance_transform_edt(~hit, return_distances=False, return_indices=True)
    def full(a, z):
        o = np.zeros((res, res) + a.shape[1:]); o[hit] = a
        return o[tuple(near)][::-1]
    col, rgh, nor = full(np.clip(c, 0, 1), 0), full(np.clip(r, 0, 1), 0), full(q, 0)
    if nres != res:
        nor = cv2.resize(nor, (nres, nres), interpolation=cv2.INTER_AREA)
    nor = unit(nor); rgh = cv2.resize(rgh, (rres, rres), interpolation=cv2.INTER_AREA)
    return dict(color=(srgb(col) * 255 + .5).astype(np.uint8), normal=((nor * .5 + .5) * 255 + .5).astype(np.uint8), rough=(rgh * 255 + .5).astype(np.uint8))


def gradient(fn, P, h):
    """四面体差分求梯度方向。"""
    k = np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1.]])
    return unit(sum(q * fn(P + q * h)[:, None] for q in k))
