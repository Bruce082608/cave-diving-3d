"""海岸组（棕榈、树、灌木、藤、草、礁石、潜水船、海鸥）共用件：叶带、变径管、拼板贴图、密度遮蔽、带太阳和背面剔除的预览。"""
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from seakit import *
import cv2

ARGS = [a for a in sys.argv[1:]]
_T0 = time.time()


def tick(msg):
    print(f'  [{time.time() - _T0:6.1f}s] {msg}', flush=True)


GOLD = math.pi * (3 - math.sqrt(5))


def unit(a):
    a = np.asarray(a, float)
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)


def dot(a, b):
    return (a * b).sum(-1, keepdims=True)


# ------------------------------------------------------------------ 带乘色的网格
class Part(Geo):
    """Geo 加每顶点乘色 tint (n,3)，复制、移动、镜像时一起带走。"""
    def __init__(self, v, f, uv=None, rig=None, mat=None, tint=None):
        super().__init__(v, f, uv, rig, mat)
        self.tint = np.ones((len(self.v), 3)) if tint is None else np.broadcast_to(np.asarray(tint, float), (len(self.v), 3)).copy()

    @staticmethod
    def of(g, tint=None, rig=None):
        p = Part(g.v, g.f, g.uv, g.rig, g.mat, tint if tint is not None else getattr(g, 'tint', None))
        if rig is not None:
            p.rig = np.broadcast_to(np.asarray(rig, float), (len(p.v), 4)).copy()
        return p

    def copy(self):
        return Part(self.v.copy(), self.f.copy(), None if self.uv is None else self.uv.copy(), self.rig.copy(), self.mat.copy(), self.tint.copy())


class Soft(Part):
    """自带法线的网格：远处一级的叶丛用它把法线揉向树冠外侧。"""
    nrm = None
    def normals(self):
        return self.nrm


def merge(*parts):
    parts = [p if isinstance(p, Part) else Part.of(p) for p in parts if p is not None and len(p.f)]
    g = Part.of(join(*parts))
    g.tint = np.concatenate([p.tint for p in parts])
    return g


def soften(g, centre, k=.5, squash=(1, 1, 1), only=None):
    """法线向以 centre 为心的椭球外法线混合 k。"""
    n = g.normals()
    out = unit((g.v - np.asarray(centre, float)) / np.asarray(squash, float))
    w = np.broadcast_to(k, (len(n),)).astype(float).copy()
    if only is not None:
        w[~only] = 0
    s = Soft(g.v, g.f, g.uv, g.rig, g.mat, g.tint)
    s.nrm = unit(n * (1 - w[:, None]) + out * w[:, None])
    return s


# ------------------------------------------------------------------ 叶带与管
def ribbons(P, S, W, rect, back=None, rig=None, tint=None, fold=0., lift=.0008, vr=(0, 1), tip=True, two=True, mat=0, order=None):
    """一批段数相同的叶带。P (n,k,3) 中线，S (n,k,3) 或 (n,3) 朝右的侧向，W (n,k) 半宽。正面法线为 S×T。
    fold：中线加一列顶点，两缘沿法线抬起 fold×半宽。rect (n,4) 正面贴图，back 背面贴图。rig (n,k,4)，tint (n,3) 或 (n,k,3)。"""
    P = np.asarray(P, float)
    n, k = P.shape[:2]
    S = np.asarray(S, float)
    if S.ndim == 2:
        S = np.repeat(S[:, None], k, 1)
    W = np.broadcast_to(np.asarray(W, float), (n, k))
    T = unit(np.gradient(P, axis=1))
    S = unit(S - T * dot(S, T))
    N = np.cross(S, T)
    off = np.array([-1., 0, 1]) if fold else np.array([-1., 1])
    c = len(off)
    m = k - 1 if tip else k
    s = np.concatenate([np.zeros((n, 1)), np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2), 1)], 1)
    s = vr[0] + (vr[1] - vr[0]) * s / np.maximum(s[:, -1:], 1e-9)
    f = np.broadcast_to(np.asarray(fold, float), (n, k)) if fold is not None else 0
    body = P[:, :m, None] + off[None, None, :, None] * (S * W[..., None])[:, :m, None] + np.abs(off)[None, None, :, None] * (N * (W * f)[..., None])[:, :m, None]
    V = body.reshape(n, m * c, 3)
    uu = np.broadcast_to((off + 1) / 2, (n, m, c)).reshape(n, -1)
    vv = np.repeat(s[:, :m, None], c, 2).reshape(n, -1)
    nn = np.repeat(N[:, :m, None], c, 2).reshape(n, -1, 3)
    st = np.repeat(np.arange(m), c)
    if tip:
        V = np.concatenate([V, P[:, -1:]], 1)
        uu, vv = np.concatenate([uu, np.full((n, 1), .5)], 1), np.concatenate([vv, s[:, -1:]], 1)
        nn = np.concatenate([nn, N[:, -1:]], 1)
        st = np.r_[st, k - 1]
    q = V.shape[1]
    F = []
    for i in range(m - 1):
        for j in range(c - 1):
            a = i * c + j
            F += [(a, a + 1, a + 1 + c), (a, a + 1 + c, a + c)]
    if tip:
        F += [((m - 1) * c + j, (m - 1) * c + j + 1, m * c) for j in range(c - 1)]
    F = np.array(F)
    f1 = (F[None] + np.arange(n)[:, None, None] * q).reshape(-1, 3)
    def uvs(r):
        r = np.broadcast_to(np.asarray(r, float), (n, 4))
        w = np.stack([r[:, :1] + (r[:, 2:3] - r[:, :1]) * uu, r[:, 1:2] + (r[:, 3:4] - r[:, 1:2]) * vv], -1)
        return w[:, F].reshape(-1, 3, 2)
    rg = np.zeros((n, q, 4)) if rig is None else np.broadcast_to(np.asarray(rig, float), (n, k, 4))[:, st]
    if tint is None:
        tn = np.ones((n, q, 3))
    else:
        tint = np.asarray(tint, float)
        tn = np.repeat(tint[:, None], q, 1) if tint.ndim == 2 else tint[:, st]
    mt = np.repeat(np.broadcast_to(mat, (n,)), len(F))
    front = Part((V + nn * lift * .5).reshape(-1, 3), f1, uvs(rect), rg.reshape(-1, 4), mt, tn.reshape(-1, 3))
    if not two:
        return front
    under = Part((V - nn * lift * .5).reshape(-1, 3), f1[:, ::-1], uvs(rect if back is None else back)[:, ::-1], rg.reshape(-1, 4), mt, tn.reshape(-1, 3))
    return merge(front, under)


def pipe(pts, r, n=8, rect=(0, 0, 1, 1), tile=None, v0=0., up=None, caps=(0., 0.), rig=None, tint=None, spin=0., wob=None, mat=0, nu=1):
    """变径管。r (k,) 或 (k,2)=(沿侧向, 沿 up)。tile：每 tile 米走完一张贴图（可给每点的累计 v）；跨界处自动加一圈。
    caps：两端各凸出多少倍半径的尖顶。rig、tint 可逐站给。wob (k,n) 半径起伏。"""
    pts = np.asarray(pts, float)
    k = len(pts)
    r = np.asarray(r, float)
    r = np.repeat(np.broadcast_to(r, (k,))[:, None], 2, 1) if r.ndim < 2 else r
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    if tile is None:
        v = s / s[-1]
    elif np.ndim(tile):
        v = np.asarray(tile, float)
    else:
        v = v0 + s / tile
    rg = np.zeros((k, 4)) if rig is None else np.broadcast_to(np.asarray(rig, float), (k, 4))
    tn = np.ones((k, 3)) if tint is None else np.broadcast_to(np.asarray(tint, float), (k, 3))
    wob = np.ones((k, n)) if wob is None else wob
    if tile is not None:        # 在整数 v 处插一圈
        cut = [q for q in np.arange(math.floor(v[0]) + 1, math.ceil(v[-1])) if np.min(np.abs(v - q)) > 1e-3]
        for q in cut:
            i = int(np.searchsorted(v, q))
            t = (q - v[i - 1]) / (v[i] - v[i - 1])
            ins = lambda a: np.insert(a, i, a[i - 1] + (a[i] - a[i - 1]) * t, 0)
            pts, r, rg, tn, wob, v, k = ins(pts), ins(r), ins(rg), ins(tn), ins(wob), ins(v), k + 1
        for q in range(math.floor(v[0]) + 1, math.ceil(v[-1])):
            v[np.argmin(np.abs(v - q))] = q
    T = unit(np.gradient(pts, axis=0))
    if up is None:
        ref = np.array([0, 1, 0.]) if abs(T[0, 1]) < .9 else np.array([1., 0, 0])
        N, rows = unit(np.cross(T[0], ref)), []
        for i in range(k):
            N = unit(N - T[i] * (N @ T[i]))
            rows.append(N)
        S = np.stack(rows)
    else:
        S = unit(np.cross(T, np.broadcast_to(np.asarray(up, float), (k, 3))))
    U = np.cross(S, T)
    a = np.arange(n) / n * tau + spin
    P = pts[:, None] + (np.cos(a)[None, :, None] * (r[:, 0, None] * wob)[..., None] * S[:, None] + np.sin(a)[None, :, None] * (r[:, 1, None] * wob)[..., None] * U[:, None])
    V = P.reshape(-1, 3)
    x0, y0, x1, y1 = rect
    I, J = np.meshgrid(np.arange(k - 1), np.arange(n), indexing='ij')
    I, J = I.ravel(), J.ravel()
    J1 = (J + 1) % n
    A, B, C, D = I * n + J, I * n + J1, (I + 1) * n + J1, (I + 1) * n + J
    base = np.floor((v[I] + v[I + 1]) / 2) if tile is not None else np.zeros(len(I))
    fu = lambda j: ((j / n * nu) % 1.0000001)
    ua = J / n * nu
    ub = (J + 1) / n * nu
    ku = np.floor((ua + ub) / 2)
    ua, ub = x0 + (x1 - x0) * (ua - ku), x0 + (x1 - x0) * (ub - ku)
    va, vb = y0 + (y1 - y0) * (v[I] - base), y0 + (y1 - y0) * (v[I + 1] - base)
    odd = (I + J) % 2 == 0
    q = lambda *c: np.stack([np.stack(p, -1) for p in c], 1)
    F = np.concatenate([np.where(odd[:, None], np.stack([A, B, C], 1), np.stack([A, B, D], 1)), np.where(odd[:, None], np.stack([A, C, D], 1), np.stack([B, C, D], 1))])
    UV = np.concatenate([np.where(odd[:, None, None], q((ua, va), (ub, va), (ub, vb)), q((ua, va), (ub, va), (ua, vb))),
                         np.where(odd[:, None, None], q((ua, va), (ub, vb), (ua, vb)), q((ub, va), (ub, vb), (ua, vb)))])
    rgv, tnv = np.repeat(rg, n, 0), np.repeat(tn, n, 0)
    for end, h in ((0, caps[0]), (k - 1, caps[1])):
        if not h:
            continue
        sg = -1 if end == 0 else 1
        c = len(V)
        V = np.concatenate([V, (pts[end] + sg * T[end] * r[end].mean() * (h if h > 0 else 0))[None]])
        rgv, tnv = np.concatenate([rgv, rg[end:end + 1]]), np.concatenate([tnv, tn[end:end + 1]])
        j = np.arange(n)
        e = end * n
        vv = y0 + (y1 - y0) * (v[end] - (math.floor(v[end]) if tile is not None and v[end] != math.floor(v[end]) else (v[end] - 1 if tile is not None and end else v[end] if tile is not None else 0)))
        vv = float(np.clip(vv, min(y0, y1), max(y0, y1)))
        tri = np.stack([e + j, e + (j + 1) % n, np.full(n, c)], 1)
        w = np.stack([np.stack([x0 + (x1 - x0) * (j / n), np.full(n, vv)], 1), np.stack([x0 + (x1 - x0) * ((j + 1) / n), np.full(n, vv)], 1),
                      np.stack([x0 + (x1 - x0) * ((j + .5) / n), np.full(n, vv - (y1 - y0) * .004 * (1 if vv > (y0 + y1) / 2 else -1))], 1)], 1)
        if end == 0:
            tri, w = tri[:, ::-1], w[:, ::-1]
        F, UV = np.concatenate([F, tri]), np.concatenate([UV, w])
    g = Part(V, F, UV, rgv, mat, tnv)
    # 朝外：侧面第一个面应当背离中线
    a_, b_, c_ = (g.v[g.f[:, z]] for z in range(3))
    nrm = np.cross(b_ - a_, c_ - a_)[:len(I)]
    mid = (pts[I] + pts[I + 1]) / 2
    if (((a_ + b_ + c_)[:len(I)] / 3 - mid) * nrm).sum() < 0:
        g.f, g.uv = g.f[:, ::-1].copy(), g.uv[:, ::-1].copy()
    return g


def lathe(profile, n=16, rect=(0, 0, 1, 1), axis=(0, 1, 0), at=(0, 0, 0), arc=1., mat=0, tint=None, wob=None):
    """旋转体。profile [(半径, 高)…]，自下而上，外侧法线朝外。"""
    pr = np.asarray(profile, float)
    a = np.arange(n + (0 if arc == 1 else 1)) / n * tau * arc
    P = np.stack([pr[:, :1] * np.cos(a), np.repeat(pr[:, 1:2], len(a), 1), pr[:, :1] * np.sin(a)], -1)
    if wob is not None:
        P = P * wob
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pr, axis=0), axis=1))]
    g = grid(P, closed_v=arc == 1, uv=(0, 0, 1, 1), mat=mat)
    # u 绕一圈，v 沿母线弧长
    iu = np.round(g.uv[..., 0] * (len(pr) - 1)).astype(int)
    g.uv = np.stack([rect[0] + (rect[2] - rect[0]) * g.uv[..., 1], rect[1] + (rect[3] - rect[1]) * L[iu] / L[-1]], -1)
    ax = unit(axis)
    if abs(ax[1]) < .9999:
        x = unit(np.cross(ax, [0, 0, 1.] if abs(ax[2]) < .9 else [1., 0, 0]))
        M = np.stack([x, ax, np.cross(x, ax)], 1)
    else:
        M = np.diag([1., math.copysign(1, ax[1]), math.copysign(1, ax[1])])
    g.v = g.v @ M.T + np.asarray(at, float)
    g = drop(Part.of(g, tint))
    return g


def drop(g, eps=1e-11):
    """去掉零面积三角形和没用到的顶点。"""
    a, b, c = (g.v[g.f[:, q]] for q in range(3))
    ok = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2 > eps
    f = g.f[ok]
    used, inv = np.unique(f, return_inverse=True)
    return Part(g.v[used], inv.reshape(-1, 3), None if g.uv is None else g.uv[ok], g.rig[used], g.mat[ok], g.tint[used] if hasattr(g, 'tint') else None)


# ------------------------------------------------------------------ 贴图拼板
def pnoise(shape, wave, seed=0, octaves=1, aniso=1.):
    """两方向都无缝的噪声图，约 -1..1。wave 特征波长（像素），aniso>1 沿行方向（v）拉长。"""
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(shape[0])[:, None] * aniso
    fx = np.fft.rfftfreq(shape[1])[None]
    f = np.hypot(fy, fx)
    out = 0
    for o in range(octaves):
        k = 2 ** o / wave
        s = np.fft.irfft2(np.fft.rfft2(rng.standard_normal(shape)) * np.exp(-((f / k - 1) / .55) ** 2) * (f > 0), s=shape)
        out = out + s / max(s.std(), 1e-9) * .55 ** o
    return np.clip(out / out.std() * .42, -1.5, 1.5)


def over(c, col, a):
    """把颜色 col 以不透明度 a 盖上去。"""
    col = rgb(col) if isinstance(col, str) else np.asarray(col, float)
    return c + (col - c) * np.clip(np.asarray(a, float), 0, 1)[..., None]


def lum(c, k):
    return c * np.asarray(k, float)[..., None]


def bell(x, w):
    return np.exp(-(np.asarray(x, float) / w) ** 2)


class Sheet:
    """贴图拼板，行 0 是 v=0。put 写一格：color 线性 (h,w,3)、height 米、size=(宽,高) 米决定法线斜率。"""
    def __init__(self, res=2048):
        self.res = res
        self.c = np.full((res, res, 3), .18)
        self.n = np.zeros((res, res, 3)); self.n[..., 2] = 1
        self.r = np.full((res, res), .7)
        self.cells = {}

    def put(self, name, x, y, color, height=None, size=(1, 1), rough=.6, bump=1., wrap=(False, False), pad=1.5):
        h, w = color.shape[:2]
        assert x + w <= self.res and y + h <= self.res, (name, x, y, w, h)
        self.c[y:y + h, x:x + w] = color
        self.r[y:y + h, x:x + w] = rough
        if height is not None:
            dx, dy = size[0] / w, size[1] / h
            gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * dx)
            gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * dy)
            if not wrap[0]:
                gx[:, 0], gx[:, -1] = (height[:, 1] - height[:, 0]) / dx, (height[:, -1] - height[:, -2]) / dx
            if not wrap[1]:
                gy[0], gy[-1] = (height[1] - height[0]) / dy, (height[-1] - height[-2]) / dy
            self.n[y:y + h, x:x + w] = unit(np.stack([-gx * bump, -gy * bump, np.ones_like(height)], -1))
        px, py = (0 if wrap[0] else pad), (0 if wrap[1] else pad)
        self.cells[name] = ((x + px) / self.res, (y + py) / self.res, (x + w - px) / self.res, (y + h - py) / self.res)

    def rect(self, name):
        return self.cells[name]

    def rects(self, names, pick):
        return np.array([self.cells[q] for q in names])[pick]

    def done(self, cres=None, nres=1024, rres=512):
        fit = lambda q, k: q if k is None or k == self.res else cv2.resize(q, (k, k), interpolation=cv2.INTER_AREA)
        n = unit(fit(self.n, nres))
        up = lambda a: a[::-1]
        return dict(color=(srgb(up(fit(self.c, cres))) * 255 + .5).astype(np.uint8), normal=((up(n) * .5 + .5) * 255 + .5).astype(np.uint8),
                    rough=(np.clip(up(fit(self.r, rres)), 0, 1) * 255 + .5).astype(np.uint8))


def look(q):
    """(颜色, 高度, 粗糙度) → Sheet.put 的参数。"""
    return dict(color=q[0], height=q[1], rough=q[2])


def cached(key, build, *deps):
    """贴图画一次就存到预览目录，相关函数的源码变了才重画。"""
    import hashlib, inspect, pickle
    src = ''.join(inspect.getsource(f) if callable(f) else repr(f) for f in (build, *deps))
    f = PREVIEW / 'cache' / f'{key}_{hashlib.sha1(src.encode()).hexdigest()[:12]}.pkl'
    if f.exists():
        return pickle.loads(f.read_bytes())
    for old in f.parent.glob(f'{key}_*.pkl'):
        old.unlink()
    out = build()
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_bytes(pickle.dumps(out))
    return out


def cellgrid(w, h):
    """一格贴图的参数：u 横向 0..1，v 沿长 0..1，形状 (h,w)。"""
    return np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h)


# ------------------------------------------------------------------ 叶冠的遮蔽：把叶面积撒进体素，沿天空方向积分
def leaf_ao(Q, P, area, cell=.18, dirs=26, reach=3., k=.55, low=.35, blur=.8, N=None, nk=.0):
    """Q 处看到的天空 0..1。P、area 为叶片中心与面积。low 为下半球（地面反光）的权重。"""
    lo = P.min(0) - cell * 3
    n = np.ceil((P.max(0) + cell * 3 - lo) / cell).astype(int) + 1
    vol = np.zeros(n)
    ij = np.clip(np.round((P - lo) / cell).astype(int), 0, n - 1)
    np.add.at(vol, tuple(ij.T), area)
    vol = ndi.gaussian_filter(vol / cell ** 3, blur)
    i = np.arange(dirs) + .5
    y = 1 - 1.55 * i / dirs
    r = np.sqrt(np.maximum(1 - y * y, 0))
    D = np.stack([r * np.cos(i * GOLD), y, r * np.sin(i * GOLD)], 1)
    w = np.where(y > 0, .45 + .55 * y, low * .5)
    step = cell * 1.1
    out, tot = np.zeros(len(Q)), np.zeros(len(Q))
    for d, ww in zip(D, w):
        t = np.arange(step * .9, reach, step)
        tauq = np.zeros(len(Q))
        for q in t:
            tauq += ndi.map_coordinates(vol, ((Q + d * q - lo) / cell).T, order=1, mode='constant')
        wq = ww if N is None else ww * (1 - nk + nk * np.clip((N @ d) + .35, 0, 1.35))
        out += wq * np.exp(-tauq * step * k)
        tot += wq
    return out / np.maximum(tot, 1e-9)


# ------------------------------------------------------------------ 预览：太阳、天空、背面剔除
def _gpu(sc):
    pr = bpy.context.preferences.addons.get('cycles') or (bpy.ops.preferences.addon_enable(module='cycles') and bpy.context.preferences.addons['cycles'])
    try:
        pr.preferences.compute_device_type = 'OPTIX'; pr.preferences.get_devices()
        for d in pr.preferences.devices:
            d.use = d.type == 'OPTIX'
        sc.cycles.device = 'GPU'
    except Exception as e:
        print('GPU 不可用', e)


def stage(name, items, tex=None, views=((30, 8),), size=560, cols=None, ground='#cdbb96', sun=(40, 48), lens=50, sky=1., samples=40, cull=True, thin=.45, wh=None, water=None, power=3.6, bumpk=1., debug=None):
    """items：Geo 或 [(Geo, tint(n,4) 或 None, 位移)…]。views=[(方位, 仰角[, 放大, (看向)])]，方位 0 从 +Z 看，90 从 +X 看。
    ground 为 None 时不放地面。cull：背面透明，和游戏里一样能看出漏面。debug='rig'|'ao'：直接显示数据。"""
    from mathutils import Vector, Matrix
    tick('开始布景')
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; _gpu(sc)
    sc.cycles.samples, sc.cycles.use_denoising = samples, True
    sc.render.use_persistent_data = True
    sc.cycles.transparent_max_bounces, sc.cycles.max_bounces = 48, 5
    sc.render.resolution_x, sc.render.resolution_y = wh or (size, size)
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    nt = w.node_tree; bg = nt.nodes['Background']
    tc, sep, cr = nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeSeparateXYZ'), nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], cr.inputs[0]); nt.links.new(cr.outputs[0], bg.inputs[0])
    e = cr.color_ramp.elements
    e[0].position, e[0].color = 0., (*rgb('#c3d6e2'), 1); e[1].position, e[1].color = .6, (*rgb('#4f86bd'), 1)
    bg.inputs[1].default_value = .85 * sky
    tmp = pathlib.Path(tempfile.mkdtemp())
    m = bpy.data.materials.new('m'); m.use_nodes = True
    nt, bs = m.node_tree, m.node_tree.nodes['Principled BSDF']
    out = nt.nodes['Material Output']
    bs.inputs['Roughness'].default_value = .6
    new, link = nt.nodes.new, nt.links.new
    def image(key, linear):
        Image.fromarray(np.asarray(tex[key])).save(tmp / f'{key}.png')
        q = new('ShaderNodeTexImage'); q.image = bpy.data.images.load(str(tmp / f'{key}.png'))
        if linear:
            q.image.colorspace_settings.name = 'Non-Color'
        return q
    src = None
    if tex:
        src = image('color', False).outputs['Color']
        if 'rough' in tex:
            link(image('rough', True).outputs['Color'], bs.inputs['Roughness'])
        if 'normal' in tex:
            nm = new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = bumpk
            link(image('normal', True).outputs['Color'], nm.inputs['Color']); link(nm.outputs['Normal'], bs.inputs['Normal'])
    a = new('ShaderNodeAttribute'); a.attribute_name = 'tintao'
    if src is None:
        src = a.outputs['Color']
    else:
        mx = new('ShaderNodeMixRGB'); mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
        link(src, mx.inputs[1]); link(a.outputs['Color'], mx.inputs[2]); src = mx.outputs['Color']
    if debug:
        em = new('ShaderNodeEmission'); q = new('ShaderNodeAttribute'); q.attribute_name = 'dbg'; link(q.outputs['Color'], em.inputs[0]); shader = em.outputs[0]
    else:
        link(src, bs.inputs['Base Color'])
        shader = bs.outputs[0]
        if thin:
            tr, mt, sf = new('ShaderNodeBsdfTranslucent'), new('ShaderNodeMixShader'), new('ShaderNodeAttribute')
            sf.attribute_name = 'soft'
            mu = new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = thin; link(sf.outputs['Fac'], mu.inputs[0])
            link(src, tr.inputs[0]); link(mu.outputs[0], mt.inputs[0]); link(shader, mt.inputs[1]); link(tr.outputs[0], mt.inputs[2]); shader = mt.outputs[0]
    if cull:
        ge, tp, mc = new('ShaderNodeNewGeometry'), new('ShaderNodeBsdfTransparent'), new('ShaderNodeMixShader')
        link(ge.outputs['Backfacing'], mc.inputs[0]); link(shader, mc.inputs[1]); link(tp.outputs[0], mc.inputs[2]); shader = mc.outputs[0]
    link(shader, out.inputs['Surface'])
    if isinstance(items, Geo):
        items = [(items, None, (0, 0, 0))]
    lo, hi = np.full(3, 1e9), np.full(3, -1e9)
    for it in items:
        g, tint, at = it[0], it[1], np.asarray(it[2] if len(it) > 2 else (0, 0, 0), float)
        o = to_object(Geo(g.v + at, g.f, g.uv, g.rig, g.mat), 'g')
        nn = g.normals()
        o.data.normals_split_custom_set_from_vertices(np.stack([nn[:, 0], nn[:, 1], nn[:, 2]], 1).tolist())
        o.data.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
        t = np.ones((len(g.v), 4)) if tint is None else np.asarray(tint, float).copy()
        t[:, :3] *= (t[:, 3:] * .85 + .15); t[:, 3] = 1
        at_ = o.data.attributes.new('tintao', 'FLOAT_COLOR', 'POINT'); at_.data.foreach_set('color', t.reshape(-1).astype(np.float32))
        at_ = o.data.attributes.new('soft', 'FLOAT', 'POINT'); at_.data.foreach_set('value', g.rig[:, 3].astype(np.float32))
        if debug:
            d = np.ones((len(g.v), 4)); d[:, :3] = g.rig[:, :3] if debug == 'rig' else np.repeat(np.asarray(tint)[:, 3:], 3, 1) if debug == 'ao' else nn * .5 + .5
            at_ = o.data.attributes.new('dbg', 'FLOAT_COLOR', 'POINT'); at_.data.foreach_set('color', d.reshape(-1).astype(np.float32))
        o.data.materials.clear(); o.data.materials.append(m)
        o.data.polygons.foreach_set('material_index', np.zeros(len(o.data.polygons), np.int32))
        lo, hi = np.minimum(lo, (g.v + at).min(0)), np.maximum(hi, (g.v + at).max(0))
    ctr, rad = (lo + hi) / 2, np.linalg.norm(hi - lo) / 2
    def plane(y, col, ext, rough=.9, a=1.):
        me = bpy.data.meshes.new('p'); s = ext
        me.from_pydata([(ctr[0] - s, -ctr[2] - s, y), (ctr[0] + s, -ctr[2] - s, y), (ctr[0] + s, -ctr[2] + s, y), (ctr[0] - s, -ctr[2] + s, y)], [], [(0, 1, 2, 3)])
        q = bpy.data.objects.new('p', me); sc.collection.objects.link(q)
        mm = bpy.data.materials.new('p'); mm.use_nodes = True
        b = mm.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*rgb(col), 1); b.inputs['Roughness'].default_value = rough; b.inputs['Alpha'].default_value = a
        me.materials.append(mm)
    if ground:
        plane(0, ground, rad * 60)
    if water is not None:
        plane(water, '#2a7f8c', rad * 60, .08, .55)
    l = bpy.data.lights.new('s', 'SUN'); l.energy = power; l.angle = .01; l.color = (1, .95, .86)
    q = bpy.data.objects.new('s', l); sc.collection.objects.link(q)
    az, el = math.radians(sun[0] - 90), math.radians(sun[1])
    d = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)))
    q.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    cam.lens = lens; cam.clip_start = rad * .002; cam.clip_end = rad * 200
    fit = 1 / math.tan(math.atan(18 / lens)) * 1.04
    shots = []
    for i, view in enumerate(views):
        if isinstance(view, dict):      # 指定机位：eye、at、lens
            cam.lens = view.get('lens', 24)
            q, t = view['eye'], view['at']
            co.location = Vector((q[0], -q[2], q[1]))
            co.rotation_euler = (Vector((t[0], -t[2], t[1])) - co.location).to_track_quat('-Z', 'Y').to_euler()
            sc.render.filepath = str(tmp / f'v{i}.png')
            bpy.ops.render.render(write_still=True)
            shots.append(Image.open(tmp / f'v{i}.png').convert('RGB'))
            continue
        a, e = math.radians(view[0] - 90), math.radians(view[1])
        zoom = view[2] if len(view) > 2 else 1
        p = view[3] if len(view) > 3 else ctr
        cam.lens = view[4] if len(view) > 4 else lens
        at = Vector((p[0], -p[2], p[1]))
        co.location = at + Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e))) * rad * fit / zoom
        co.rotation_euler = (at - co.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = str(tmp / f'v{i}.png')
        bpy.ops.render.render(write_still=True)
        shots.append(Image.open(tmp / f'v{i}.png').convert('RGB'))
    tick('渲染完')
    cols = cols or (2 if len(shots) > 1 else 1)
    sw, sh = shots[0].size
    sheet = Image.new('RGB', (sw * cols, sh * ((len(shots) + cols - 1) // cols)))
    for i, s in enumerate(shots):
        sheet.paste(s, (sw * (i % cols), sh * (i // cols)))
    PREVIEW.mkdir(parents=True, exist_ok=True)
    sheet.save(PREVIEW / f'{name}.png')
    print('预览', PREVIEW / f'{name}.png')


def tints(lods, ao):
    """乘色与遮蔽合成 export 要的 (n,4)。"""
    return [np.concatenate([np.clip(g.tint, 0, 1), np.clip(a, 0, 1)[:, None]], 1) for g, a in zip(lods, ao)]


def check(name, lods, tint=None):
    for k, g in enumerate(lods):
        a, b, c = (g.v[g.f[:, q]] for q in range(3))
        ar = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
        t = '' if tint is None else f' 遮蔽 {tint[k][:, 3].min():.2f}..{tint[k][:, 3].max():.2f}'
        print(f'  {name} LOD{k}: {g.tris} 面 {len(g.v)} 点 NaN={bool(np.isnan(g.v).any() or np.isnan(g.normals()).any())} 零面={int((ar < 1e-10).sum())} '
              f'UV {g.uv.min():.3f}..{g.uv.max():.3f} rig {np.round(g.rig.min(0), 2)}..{np.round(g.rig.max(0), 2)}{t} 范围 {np.round(g.v.min(0), 2)} {np.round(g.v.max(0), 2)}')


def texsheet(name, tex, size=900):
    """把颜色、法线两张贴图并排存一张小图。"""
    PREVIEW.mkdir(parents=True, exist_ok=True)
    s = Image.new('RGB', (size * 2, size))
    s.paste(Image.fromarray(tex['color']).resize((size, size)), (0, 0))
    s.paste(Image.fromarray(tex['normal']).resize((size, size)), (size, 0))
    s.save(PREVIEW / f'{name}_tex.png')
