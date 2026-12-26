"""软体、固着与底栖小动物组共用件：带自定法线的网格、管与印章、高度图印制、贴图拼板、预览与验收。
只给本组脚本（softcoral、seafan、anemone、jelly、lobster、octopus…）用。"""
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from seakit import *
from scipy.spatial import cKDTree
import cv2

ARGS = sys.argv[1:]
LOOK = 'look' in ARGS       # 只出预览，不导出
NOPREV = 'export' in ARGS   # 只导出，不渲染


def pick(keys):
    """命令行里点名的那几种，没点名就全做。"""
    return [k for k in keys if k in ARGS] or list(keys)


def unit(a, axis=-1):
    return a / np.maximum(np.linalg.norm(a, axis=axis, keepdims=True), 1e-12)


# ------------------------------------------------------------------ 网格
class G(Geo):
    """Geo 多两样：nrm 自定法线（薄片、圆管用），tint 每顶点乘色。"""

    def __init__(self, v, f, uv=None, rig=None, mat=None, nrm=None, tint=None):
        super().__init__(v, f, uv, rig, mat)
        self.nrm = None if nrm is None else np.asarray(nrm, float)
        self.tint = np.broadcast_to(np.asarray(1. if tint is None else tint, float), (len(self.v), 3)).copy()

    def copy(self):
        return G(self.v.copy(), self.f.copy(), None if self.uv is None else self.uv.copy(), self.rig.copy(), self.mat.copy(), None if self.nrm is None else self.nrm.copy(), self.tint.copy())

    def moved(self, m=None, t=(0, 0, 0), s=1):
        g, m = self.copy(), np.eye(3) if m is None else np.asarray(m, float)
        g.v = (g.v * s) @ m.T + np.asarray(t, float)
        if g.nrm is not None:
            g.nrm = g.nrm @ m.T
        return g

    def mirrored(self, axis=2):
        g = Geo.mirrored(self, axis)
        if g.nrm is not None:
            g.nrm[:, axis] *= -1
        return g

    def normals(self):
        return Geo.normals(self) if self.nrm is None else self.nrm

    def flipped(self):
        g = self.copy()
        g.f = g.f[:, ::-1].copy()
        if g.uv is not None:
            g.uv = g.uv[:, ::-1].copy()
        if g.nrm is not None:
            g.nrm = -g.nrm
        return g


def wrap(g, tint=None):
    """seakit 的 Geo → G。"""
    return G(g.v, g.f, g.uv, g.rig, g.mat, getattr(g, 'nrm', None), getattr(g, 'tint', None) if tint is None else tint)


def fuse(*gs):
    gs = [g if isinstance(g, G) else wrap(g) for g in gs if g is not None and len(g.f)]
    off = np.cumsum([0] + [len(g.v) for g in gs])
    c = lambda k: np.concatenate([getattr(g, k) for g in gs])
    n = None if all(g.nrm is None for g in gs) else np.concatenate([g.normals() for g in gs])
    return G(c('v'), np.concatenate([g.f + o for g, o in zip(gs, off)]), c('uv') if all(g.uv is not None for g in gs) else None, c('rig'), c('mat'), n, c('tint'))


def tidy(g, eps=1e-11):
    """去掉零面积三角形和没用到的顶点。"""
    a, b, c = (g.v[g.f[:, k]] for k in range(3))
    ok = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2 > eps
    used, inv = np.unique(g.f[ok], return_inverse=True)
    return G(g.v[used], inv.reshape(-1, 3), None if g.uv is None else g.uv[ok], g.rig[used], g.mat[ok], None if g.nrm is None else g.nrm[used], g.tint[used])


def frames(pts, up=None):
    """平行移动标架：切向、法向、副法向。up 给定时首个法向尽量朝它。"""
    pts = np.asarray(pts, float)
    T = unit(np.gradient(pts, axis=0))
    v = np.asarray(up, float) if up is not None else np.cross(T[0], [0, 1, 0.] if abs(T[0, 1]) < .9 else [1., 0, 0])
    N = np.empty_like(T)
    for i in range(len(pts)):
        v = v - T[i] * (v @ T[i])
        if np.linalg.norm(v) < 1e-6:
            v = np.cross(T[i], [.3, .5, .81])
        v = v / np.linalg.norm(v)
        N[i] = v
    return T, N, np.cross(T, N)


def arc(pts):
    return np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.asarray(pts, float), axis=0), axis=1))]


def resample(pts, q):
    """按弧长取点。q 为整数时均匀取 q 个，否则为 0..1 的位置。"""
    pts = np.asarray(pts, float)
    s = arc(pts)
    q = (np.linspace(0, 1, q) if np.isscalar(q) else np.asarray(q, float)) * s[-1]
    keep = np.r_[True, np.diff(s) > 1e-9]
    if keep.sum() > 3:
        return CubicSpline(s[keep], pts[keep])(q)
    return np.stack([np.interp(q, s, pts[:, k]) for k in range(3)], 1)


def pipe(pts, rad, n=6, uv=(0, 0, 1, 1), v=None, tip=0., spin=0., oval=None, up=None, rig=None, tint=None, wob=None, mat=0, base=False):
    """变径管。uv 矩形：横向绕一圈，纵向沿长度；v 给每环 0..1 的位置。tip>0 末端收成尖（tip 倍末端半径高）。
    oval (k,2) 各环沿 N、B 的倍率；wob (k,n) 半径扰动。rig、tint 可按环给。"""
    pts = np.asarray(pts, float)
    m = len(pts)
    T, N, B = frames(pts, up)
    r = np.broadcast_to(np.asarray(rad, float), (m,))
    s = arc(pts)
    dr = np.gradient(r, s) if m > 1 and s[-1] > 0 else np.zeros(m)
    a = np.arange(n) / n * tau + spin
    ov = np.ones((m, 2)) if oval is None else np.broadcast_to(np.asarray(oval, float), (m, 2))
    rr = r[:, None] * (1 if wob is None else wob)
    c, q = np.cos(a), np.sin(a)
    P = pts[:, None] + (rr * c * ov[:, :1])[..., None] * N[:, None] + (rr * q * ov[:, 1:])[..., None] * B[:, None]
    nr = unit((c / ov[:, :1])[..., None] * N[:, None] + (q / ov[:, 1:])[..., None] * B[:, None])
    nr = unit(nr - (np.clip(dr, -3, 3))[:, None, None] * T[:, None])
    V, NR = P.reshape(-1, 3), nr.reshape(-1, 3)
    vv = (s / max(s[-1], 1e-12)) if v is None else np.asarray(v, float)
    u0, v0, u1, v1 = uv
    U = lambda j: u0 + (u1 - u0) * j / n
    W = v0 + (v1 - v0) * vv
    i, j = (q_.ravel() for q_ in np.meshgrid(np.arange(m - 1), np.arange(n), indexing='ij'))
    j1 = (j + 1) % n
    A, D, C_, E = i * n + j, i * n + j1, (i + 1) * n + j1, (i + 1) * n + j
    ua, ub, wa, wb = U(j), U(j + 1), W[i], W[i + 1]
    f = np.concatenate([np.stack([A, D, C_], 1), np.stack([A, C_, E], 1)])
    st = lambda *p: np.stack([np.stack(x, 1) for x in p], 1)
    t = np.concatenate([st((ua, wa), (ub, wa), (ub, wb)), st((ua, wa), (ub, wb), (ua, wb))])
    R = np.zeros((m, 4)) if rig is None else np.broadcast_to(np.asarray(rig, float), (m, 4))
    K = np.ones((m, 3)) if tint is None else np.broadcast_to(np.asarray(tint, float).reshape(-1, 1 if np.ndim(tint) == 1 and len(tint) == m and m != 3 else np.shape(tint)[-1]) if np.ndim(tint) else np.full((m, 3), tint), (m, 3))
    R, K = np.repeat(R, n, 0), np.repeat(K, n, 0)
    if tip:
        k = len(V)
        V = np.concatenate([V, (pts[-1] + T[-1] * r[-1] * tip)[None]])
        NR = np.concatenate([NR, T[-1:]])
        jj = np.arange(n)
        f = np.concatenate([f, np.stack([(m - 1) * n + jj, (m - 1) * n + (jj + 1) % n, np.full(n, k)], 1)])
        e = np.full(n, W[-1])
        t = np.concatenate([t, st((U(jj), e), (U(jj + 1), e), (U(jj + .5), np.full(n, v1)))])
        R, K = np.concatenate([R, R[-1:]]), np.concatenate([K, K[-1:]])
    if base:
        k = len(V)
        V = np.concatenate([V, (pts[0] - T[0] * r[0] * .25)[None]])
        NR = np.concatenate([NR, -T[:1]])
        jj = np.arange(n)
        f = np.concatenate([f, np.stack([(jj + 1) % n, jj, np.full(n, k)], 1)])
        e = np.full(n, W[0])
        t = np.concatenate([t, st((U(jj + 1), e), (U(jj), e), (U(jj + .5), np.full(n, v0)))])
        R, K = np.concatenate([R, R[:1]]), np.concatenate([K, K[:1]])
    g = G(V, f, t, R, np.full(len(f), mat), NR, K)
    # 标架可能左手，面要朝外
    a_, b_, c_ = (g.v[g.f[:8, k]] for k in range(3))
    if (np.cross(b_ - a_, c_ - a_) * (g.nrm[g.f[:8, 0]])).sum() < 0:
        g.f, g.uv = g.f[:, ::-1].copy(), g.uv[:, ::-1].copy()
    return g


def skin(P, uv=None, closed=False, flip=False, rig=None, tint=None, mat=0):
    """参数曲面 (nu,nv,3) → G。uv 可给矩形或逐点 (nu,nv,2)（闭合方向多一列）。"""
    nu, nv = P.shape[:2]
    g = grid(P, closed_v=closed, uv=uv if uv is not None and np.ndim(uv) == 1 else None, mat=mat, flip=False)
    if uv is not None and np.ndim(uv) > 1:
        W = np.asarray(uv, float)
        i, j = (q.ravel() for q in np.meshgrid(np.arange(nu - 1), np.arange(nv - (0 if closed else 1)), indexing='ij'))
        g.uv = np.concatenate([np.stack([W[i, j], W[i + 1, j], W[i + 1, j + 1]], 1), np.stack([W[i, j], W[i + 1, j + 1], W[i, j + 1]], 1)])
    q = lambda a, k: None if a is None else np.broadcast_to(a, (nu, nv, k)).reshape(-1, k)
    g = G(g.v, g.f, g.uv, q(rig, 4), g.mat, None, q(tint, 3))
    return g.flipped() if flip else g


def basis(z, x=None):
    """给一批方向 z (n,3) 配出正交基 (n,3,3)，列为 X、Y、Z。"""
    z = unit(np.atleast_2d(np.asarray(z, float)))
    x = np.where(np.abs(z[:, 1:2]) < .9, [[0., 1, 0]], [[1., 0, 0]]) if x is None else np.broadcast_to(np.asarray(x, float), z.shape)
    x = unit(x - z * (x * z).sum(1, keepdims=True))
    return np.stack([x, np.cross(z, x), z], -1)


def turned(M, ang):
    """绕各自 Z 轴转 ang。"""
    c, s = np.cos(ang)[:, None], np.sin(ang)[:, None]
    X, Y = M[..., 0], M[..., 1]
    return np.stack([X * c + Y * s, Y * c - X * s, M[..., 2]], -1)


def stamp(p, M, t, s=1., rig=None, tint=None, uvs=None):
    """把原型 p 复制 k 份：M (k,3,3) 朝向，t (k,3) 位置，s 缩放（标量、(k,) 或 (k,3) 分轴）。
    rig (k,4) 或 (k,nv,4) 覆盖；tint (k,3) 乘上去；uvs (k,2) 贴图平移。"""
    k, nv, nf = len(t), len(p.v), len(p.f)
    s = np.broadcast_to(np.asarray(s, float).reshape(-1, 1) if np.ndim(s) < 2 else np.asarray(s, float), (k, 3))
    v = np.einsum('kij,knj->kni', M, p.v[None] * s[:, None]) + np.asarray(t, float)[:, None]
    n = unit(np.einsum('kij,knj->kni', M, p.normals()[None] / s[:, None]))
    f = (p.f[None] + np.arange(k)[:, None, None] * nv).reshape(-1, 3)
    uv = np.broadcast_to(p.uv, (k,) + p.uv.shape)
    if uvs is not None:
        uv = uv + np.asarray(uvs, float)[:, None, None]
    r = np.broadcast_to(p.rig, (k, nv, 4)) if rig is None else np.broadcast_to(np.asarray(rig, float) if np.ndim(rig) == 3 else np.asarray(rig, float)[:, None], (k, nv, 4))
    c = np.broadcast_to(p.tint, (k, nv, 3)) * (1 if tint is None else np.asarray(tint, float).reshape(k, 1, -1))
    return G(v.reshape(-1, 3), f, uv.reshape(-1, 3, 2), r.reshape(-1, 4), np.tile(p.mat, k), n.reshape(-1, 3), c.reshape(-1, 3))


def sprinkle(g, n, rng, weight=None, gap=0.):
    """在网格表面按面积撒点（weight 每面权重，gap 最小间距）。返回 位置、法线、rig、乘色、所在面。"""
    a, b, c = (g.v[g.f[:, k]] for k in range(3))
    w = np.linalg.norm(np.cross(b - a, c - a), axis=1) * (1 if weight is None else weight)
    m = n if gap <= 0 else n * 8
    t = rng.choice(len(w), m, p=w / w.sum())
    r1, r2 = np.sqrt(rng.random(m)), rng.random(m)
    q = np.stack([1 - r1, r1 * (1 - r2), r1 * r2], 1)
    at = lambda x: np.einsum('kij,ki->kj', x[g.f[t]], q)
    P, N, R, T = at(g.v), unit(at(g.normals())), at(g.rig), at(g.tint)
    if gap > 0:
        keep, tree = [], {}
        key = np.floor(P / gap).astype(int)
        for i in range(m):
            k = tuple(key[i]); ok = True
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for dz in (-1, 0, 1):
                        for j in tree.get((k[0] + dx, k[1] + dy, k[2] + dz), ()):
                            if ((P[i] - P[j]) ** 2).sum() < gap * gap:
                                ok = False
            if ok:
                tree.setdefault(k, []).append(i); keep.append(i)
                if len(keep) >= n:
                    break
        P, N, R, T, t = (x[keep] for x in (P, N, R, T, t))
    return P, N, R, T, t


def leaf(mid, side, half, nrm, uv=(0, 0, 1, 1), v=None, round_=.0, rig=None, tint=None, thick=0., back=None):
    """双面薄叶：中线 mid (m,3)，side 单位横向 (m,3)，half 半宽 (m,)，nrm 面法线 (m,3)。
    round_ 让两缘法线外倾，看着是鼓的；back 给背面的 uv 矩形。末端半宽为 0 时自动收尖。"""
    m = len(mid)
    half = np.broadcast_to(np.asarray(half, float), (m,))
    vv = arc(mid) / max(arc(mid)[-1], 1e-9) if v is None else np.asarray(v, float)
    out = []
    for sgn, rect in ((1, uv), (-1, back or uv)):
        L, R = mid - side * half[:, None], mid + side * half[:, None]
        P = np.stack([L, R], 1) + sgn * nrm[:, None] * thick
        n = np.stack([unit(nrm * sgn - side * round_), unit(nrm * sgn + side * round_)], 1)
        W = np.stack([np.stack([np.full(m, rect[0]), np.full(m, rect[2])], 1), np.repeat((rect[1] + (rect[3] - rect[1]) * vv)[:, None], 2, 1)], -1)
        g = skin(P, W, rig=None if rig is None else np.repeat(np.broadcast_to(rig, (m, 4))[:, None], 2, 1), tint=None if tint is None else np.repeat(np.broadcast_to(tint, (m, 3))[:, None], 2, 1))
        g.nrm = n.reshape(-1, 3)
        a, b, c = (g.v[g.f[:, k]] for k in range(3))
        if (np.cross(b - a, c - a) * g.nrm[g.f[:, 0]]).sum() < 0:
            g.f, g.uv = g.f[:, ::-1].copy(), g.uv[:, ::-1].copy()
        out.append(g)
    return tidy(fuse(*out), 1e-12)


def tiled(uv, rect, margin=.25):
    """把以周期为单位的每角 uv (m,3,2) 折回贴图里的一块：该块存了 1+margin 个周期，三角形跨界时用多出来的那条边。"""
    lo = np.floor(uv.min(1, keepdims=True))
    q = np.clip((uv - lo) / (1 + margin), 0, 1)
    return np.array(rect[:2]) + q * (np.array(rect[2:]) - np.array(rect[:2]))


def wrapv(g, rect, margin=.25):
    """圆管的 uv：u 已是 0..1 绕一圈，v 以周期为单位，折回贴图里存了 1+margin 个周期的一条。"""
    u, v = g.uv[..., 0], g.uv[..., 1]
    v = v - np.floor(v.min(1, keepdims=True))
    g.uv = np.stack([rect[0] + (rect[2] - rect[0]) * u, rect[1] + (rect[3] - rect[1]) * np.clip(v / (1 + margin), 0, 1)], -1)
    return g


def star(px, pal, seed=0, arms=8, pinn=7, open_=1., mm=2.3, body=True):
    """一朵展开的八触手水螅体，正俯视，铺满整块。返回 颜色、法线、粗糙度。pal：base arm tip mouth back。"""
    rng = np.random.default_rng(seed)
    sc = 2 * mm / px
    H = np.full((px, px), -.6)
    c = np.array([mm, mm])
    caps, kind, tt = [], [], []
    def add(a, b, k, t):
        caps.append([*a, *b]); kind.append(k); tt.append(t)
    add([*c, .1, .62], [*c, .5, .55], 0, 0)
    ph = rng.random() * tau
    for k in range(arms):
        a = ph + (k + rng.normal(0, .06)) / arms * tau
        e, f = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)])
        R, tw = mm * .90 * open_ * rng.uniform(.9, 1.05), rng.normal(0, .12) * mm
        K, Z = [c + e * .35, c + e * R * .55 + f * tw * .4, c + e * R + f * tw], [.95, 1.25, .75]
        for q, (r0, r1) in enumerate(((.24, .23), (.23, .09))):
            add([*K[q], Z[q], r0], [*K[q + 1], Z[q + 1], r1], 1, q * .5)
        for u in np.linspace(.22, .97, pinn):
            q = 0 if u < .5 else 1
            b, z = mix(K[q], K[q + 1], u * 2 - q), mix(Z[q], Z[q + 1], u * 2 - q)
            for sd in (-1, 1):
                add([*b, z, .085], [*(b + (f * sd * .55 + e * .30) * (1.05 - .55 * u)), z - .1, .05], 2, u)
    add([*c, .95, .26], [*c, 1.12, .18], 3, 0)
    I, T, S = splat(H, sc, caps)
    hit, kind, tt = I >= 0, np.array(kind), np.array(tt)
    k, t = np.where(hit, kind[I], -1), np.where(hit, tt[I] + T * np.where(kind[I] == 1, .5, .1), 0)
    col = np.tile(rgb(pal['back']), (px, px, 1))
    lay = lambda m, q: np.where(m[..., None], q, col)
    col = lay(k == 0, rgb(pal['base']))
    col = lay(k == 1, mix(rgb(pal['base']), rgb(pal['arm']), np.clip(t * 1.5, 0, 1)[..., None]))
    col = lay(k == 2, mix(rgb(pal['arm']), rgb(pal['tip']), np.clip(t * 1.1, 0, 1)[..., None]))
    col = lay(k == 3, rgb(pal['mouth']))
    cav = cavity(H, sc, (3, 9))
    return np.clip(col * mix(.6, 1.05, cav)[..., None], 0, 1), relief(ndi.gaussian_filter(H, .7), sc, .6, lim=2.2), np.full((px, px), .5)


def spear(n=3, wide=.62, rect=(.5, .5, .1), low=-.2, high=.8, side=.88):
    """倒锥形小水螅体原型：根细口大，口面贴圆心在 rect=(cx,cy,r) 的星。局部 +Z 朝外，高 1。"""
    a = np.arange(n) / n * tau
    e = np.stack([np.cos(a), np.sin(a), a * 0], 1)
    cx, cy, cr = rect
    ring = np.stack([cx + cr * np.cos(a), cy + cr * np.sin(a)], 1)
    top = [(0, k, k + 1) for k in range(1, n - 1)]
    V = np.concatenate([e * wide + [0, 0, high], [[0, 0, low]], e * wide + [0, 0, high]])
    F = np.array(top + [(n, n + 1 + (k + 1) % n, n + 1 + k) for k in range(n)])
    T = np.concatenate([ring, [[cx, cy]], ring])[F]
    N = unit(np.concatenate([e * .35 + [0, 0, 1], [[0, 0, 1.]], e + [0, 0, .25]]))
    return G(V, F, T, None, None, N, np.array([[1.] * 3] * n + [[.6] * 3] + [[side] * 3] * n))


def bloom(rect, arms=8, cup=.35, wide=.17, stalk=1., both=True, seed=0, jit=.08, droop=0., foot=.12, split=False):
    """张开的水螅体原型：arms 根尖触手，每根一片三角（split 时两节，梢头下垂 droop），下连三棱细柄。
    局部 +Z 朝外，口盘在 z=0，柄长 stalk，触手长 1。rect 是一根触手的贴图（v 从根到梢）。rig.y 存 0（柄根）..1（口盘）。"""
    rng = np.random.default_rng(seed)
    V, F, N, T, K, Y = [], [], [], [], [], []
    u0, v0, u1, v1 = rect
    um = (u0 + u1) / 2
    def tri(p, n, t, k, y=1.):
        o = len(V)
        p = [np.asarray(q, float) for q in p]
        idx = [0, 1, 2] if np.cross(p[1] - p[0], p[2] - p[0]) @ np.mean(n, 0) > 0 else [1, 0, 2]
        V.extend(p); N.extend(n); K.extend(k); Y.extend(y if np.ndim(y) else [y] * 3)
        F.append([o + i for i in idx]); T.append([t[i] for i in idx])
    ph = rng.random() * tau
    for j in range(arms):
        a = ph + (j + rng.normal(0, jit * 2)) / arms * tau
        e, s = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0])
        c = cup + rng.normal(0, jit)
        L = rng.uniform(1 - 1.5 * jit, 1 + jit)
        d = unit(e + [0, 0, c])
        up = unit(np.array([0, 0, 1.]) - e * c)
        A, B = d * -.04 - s * wide, d * -.04 + s * wide
        tip = d * L - [0, 0, droop]
        if split:
            m = d * L * .55
            M0, M1 = m - s * wide * .78, m + s * wide * .78
            fs = [([A, B, M1], [(u0, v0), (u1, v0), (u1, mix(v0, v1, .55))], [.86, .86, .97]), ([A, M1, M0], [(u0, v0), (u1, mix(v0, v1, .55)), (u0, mix(v0, v1, .55))], [.86, .97, .97]), ([M0, M1, tip], [(u0, mix(v0, v1, .55)), (u1, mix(v0, v1, .55)), (um, v1)], [.97, .97, 1.])]
        else:
            fs = [([A, B, tip], [(u0, v0), (u1, v0), (um, v1)], [.86, .86, 1.])]
        for q, t, k in fs:
            for sg in ((1, -1) if both else (1,)):
                nn = unit(up * sg + e * (.25 if sg > 0 else .5))
                tri(q, [nn] * 3, t, [k_ * (1 if sg > 0 else .78) for k_ in k])
    if stalk > 0:
        b = np.arange(3) / 3 * tau + ph
        r = np.stack([np.cos(b), np.sin(b), 0 * b], 1)
        for j in range(3):
            p, q = r[j] * foot - [0, 0, stalk], r[(j + 1) % 3] * foot - [0, 0, stalk]
            tri([p, q, [0, 0, .02]], [r[j], r[(j + 1) % 3], unit(r[j] + r[(j + 1) % 3])], [(u0, mix(v0, v1, .5)), (u1, mix(v0, v1, .5)), (um, mix(v0, v1, .9))], [.78, .78, .95], [0., 0., 1.])
    g = G(np.array(V), np.array(F), np.array(T), None, None, np.array(N), np.repeat(np.array(K)[:, None], 3, 1))
    g.rig[:, 1] = Y
    return g


def plant_(protos, P, M, s, R, rng, tint=None, sway=.08, soft=.8, which=None):
    """把 bloom 一类原型种到表面：柄根沿用表面的 rig，口盘以上另给随机相位和一点额外柔软度，各晃各的。"""
    w = rng.integers(0, len(protos), len(P)) if which is None else which
    out = []
    for k, p in enumerate(protos):
        m = np.nonzero(w == k)[0]
        if not len(m):
            continue
        y = p.rig[None, :, 1]
        r = np.stack([mix(R[m, :1], np.clip(R[m, :1] + rng.uniform(-.25, .25, (len(m), 1)), 0, 1), y), np.clip(R[m, 1:2] + sway * y, 0, 1), np.repeat(R[m, 2:3], y.shape[1], 1), np.full((len(m), y.shape[1]), soft)], -1)
        out.append(stamp(p, M[m], P[m], np.asarray(s)[m], r, None if tint is None else np.asarray(tint)[m]))
    return fuse(*out)


def tentacle_tile(w, h, pal, seed=0, pinn=16, ring=0.):
    """一根触手（v 从根到梢），两侧带羽状小枝，铺满整块。pal：root arm tip。返回 颜色、法线、粗糙度。"""
    sc = 1. / w
    H = np.full((h, w), -.25)
    caps, kind, tt = [], [], []
    L = h * sc
    rng = np.random.default_rng(seed)
    for u in np.linspace(0, 1, 9)[:-1]:
        caps.append([.5, u * L, .12, .26 - .12 * u, .5, (u + .125) * L, .12, .26 - .12 * (u + .125)]); kind.append(0); tt.append(u)
    for u in np.linspace(.08, 1, pinn):
        for sd in (-1, 1):
            j = rng.normal(0, .04)
            caps.append([.5, u * L, .22, .09, .5 + sd * .52, (u + .05 + j * .3) * L, .10, .06]); kind.append(1); tt.append(u)
    I, T, S = splat(H, sc, caps)
    k = np.where(I >= 0, np.array(kind)[I], -1)
    v = np.broadcast_to(np.linspace(0, 1, h)[:, None], (h, w))
    c = ramp(v, [(0, pal['root']), (.45, pal['arm']), (1, pal['tip'])])
    c = np.where((k == 1)[..., None], mix(c, rgb(pal['tip']), .35), c)
    c = np.where((k == -1)[..., None], c * .55, c) * mix(.62, 1.05, cavity(H, sc, (2, 6)))[..., None]
    if ring:
        c = c * (1 - ring * smoothstep(.2, .9, np.sin(v * 40)))[..., None]
    return np.clip(c, 0, 1), relief(blur(H, .7), sc, .55), np.full((h, w), .45)


# ------------------------------------------------------------------ 褶皱生长：边缘比平面长出一截的薄片自己会起皱
@numba.njit(cache=True)
def _relax(P, A, B, L, K, hard, iters):
    for _ in range(iters):
        for c in range(len(A)):
            i, j = A[c], B[c]
            dx, dy, dz = P[j, 0] - P[i, 0], P[j, 1] - P[i, 1], P[j, 2] - P[i, 2]
            d = math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-12
            if K[c] < 0 and d > L[c]:           # 负刚度：只推不拉（抗弯）
                continue
            k = abs(K[c]) * (d - L[c]) / d * .5
            wi, wj = hard[i], hard[j]
            P[i, 0] += dx * k * wi; P[i, 1] += dy * k * wi; P[i, 2] += dz * k * wi
            P[j, 0] -= dx * k * wj; P[j, 1] -= dy * k * wj; P[j, 2] -= dz * k * wj


def ruffle(nt, na, R, excess, thick, seed=0, bend=.25, force=None, hold=None, steps=260, start=None, waves=(5, 9), kick=.02, bendr=.3):
    """极坐标薄片 (nt+1, na)：t 环半径 t*R(a)，环长放大 excess(t) 倍，松弛成自然的褶。thick 为自碰撞的最小间距。
    force(P (nt+1,na,3), k 进度) → 位移；hold (nt+1,) 0 固定 1 自由。返回 (nt+1, na, 3)。"""
    rng = np.random.default_rng(seed)
    a = np.arange(na) / na * tau
    t = np.linspace(0, 1, nt + 1); t[0] = .25 / nt
    R = np.broadcast_to(R, (na,))
    rr = t[:, None] * R
    P = np.stack([rr * np.cos(a), 0 * rr, rr * np.sin(a)], -1) if start is None else start(t, a, rr)
    w = sum(rng.normal(0, 1) * np.sin(k * a + rng.random() * tau) for k in range(waves[0], waves[1]))
    P[..., 1] += kick * w / np.abs(w).max() * t[:, None] ** 2
    idx = np.arange((nt + 1) * na).reshape(nt + 1, na)
    A, B, L, K = [], [], [], []
    seg = tau * rr / na * np.array([excess(x) for x in t])[:, None]
    dr = np.diff(t)[:, None] * R
    def add(i, j, l, k):
        A.append(i.ravel()); B.append(j.ravel()); L.append(np.broadcast_to(l, i.shape).ravel()); K.append(np.full(i.size, k))
    add(idx, np.roll(idx, -1, 1), seg, .9)
    add(idx[:-1], idx[1:], dr, .9)
    dg = np.hypot((seg[:-1] + seg[1:]) / 2, dr)
    add(idx[:-1], np.roll(idx, -1, 1)[1:], dg, .35); add(np.roll(idx, -1, 1)[:-1], idx[1:], dg, .35)
    for m in (2, 4, 6):
        add(idx[1:], np.roll(idx, -m, 1)[1:], seg[1:] * m * .97, -bend / m ** .5)
    for m in (2, 4):
        add(idx[:-m], idx[m:], sum(dr[i:nt + 1 - m + i] for i in range(m)) * .99, -bendr)
    A, B, L, K = (np.concatenate(q) for q in (A, B, L, K))
    o = rng.permutation(len(A))
    A, B, L, K = A[o], B[o], L[o].astype(float), K[o].astype(float)
    h = np.repeat(np.ones(nt + 1) if hold is None else np.asarray(hold, float), na)
    Q = P.reshape(-1, 3).copy()
    mat_ = np.stack([rr * np.cos(a), rr * np.sin(a)], -1).reshape(-1, 2)
    for s in range(steps):
        if force is not None:
            Q += (force(Q.reshape(nt + 1, na, 3), s / steps)).reshape(-1, 3) * h[:, None]
        _relax(Q, A, B, L, K, h, 6)
        if thick and s % 2 == 0:
            pr = cKDTree(Q).query_pairs(thick, output_type='ndarray')
            if len(pr):
                far = np.linalg.norm(mat_[pr[:, 0]] - mat_[pr[:, 1]], axis=1) * excess(1.) > thick * 1.9
                pr = pr[far]
                d = Q[pr[:, 1]] - Q[pr[:, 0]]
                l = np.linalg.norm(d, axis=1, keepdims=True) + 1e-9
                m = d / l * (thick - l) * .25
                np.add.at(Q, pr[:, 0], -m * h[pr[:, 0], None]); np.add.at(Q, pr[:, 1], m * h[pr[:, 1], None])
    return Q.reshape(nt + 1, na, 3)


class Sheet:
    """把 ruffle 的结果当成连续曲面 f(t, a) 取用（t 0..1，a 弧度）。"""

    def __init__(self, P):
        P = P.copy(); c = P[0].mean(0)
        for k in range(1, 9):                           # 圆心附近的小环沿圈抹平、重排，免得拧在一起
            P[k] = ndi.gaussian_filter1d(P[k], 12 * (1 - k / 9), axis=0, mode='wrap')
        for k in range(3):
            P[k] = c + (P[3] - c) * (k / 3) ** 1.0
        self.P, (self.n, self.m) = P, P.shape[:2]
        N = unit(np.cross(np.roll(P, -1, 1) - np.roll(P, 1, 1), np.gradient(P, axis=0)))
        self.N = N * np.sign(N[1, :, 1].mean())
        self.N[0] = unit(self.N[1].mean(0))

    def _at(self, X, t, a):
        t, a = np.broadcast_arrays(np.asarray(t, float), np.asarray(a, float))
        pad = np.concatenate([X[:, -3:], X, X[:, :4]], 1)
        c = [np.clip(t, 0, 1) * (self.n - 1), (a / tau * self.m) % self.m + 3]
        return np.stack([ndi.map_coordinates(pad[..., k], c, order=3, mode='nearest') for k in range(3)], -1)

    def __call__(self, t, a):
        return self._at(self.P, t, a)

    def normal(self, t, a):
        return unit(self._at(self.N, t, a))


# ------------------------------------------------------------------ 分枝生长
def colonise(att, chain, step, reach, kill, bias=None, inertia=.35, seed=0, maxn=6000, fix=None):
    """空间殖民：att (n,3) 养分点，chain (m,3) 起始主干。每步长出 step，吃掉 kill 以内的点。
    bias(p (k,3)) → 附加方向；fix(p) → 投影到某个曲面。返回 节点 (n,3)、父节点编号。"""
    rng = np.random.default_rng(seed)
    P = [np.asarray(q, float) for q in chain]
    par = [-1] + list(range(len(P) - 1))
    D = [unit(P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]) for i in range(len(P))]
    alive, idle = np.asarray(att, float).copy(), 0
    while len(alive) and len(P) < maxn:
        Q = np.array(P)
        d, j = cKDTree(Q).query(alive)
        m = d < reach
        if not m.any():
            m = d <= d.min() + 1e-9
        acc = np.zeros_like(Q)
        np.add.at(acc, j[m], unit(alive[m] - Q[j[m]]))
        who = np.nonzero(np.linalg.norm(acc, axis=1) > 1e-6)[0]
        g = unit(acc[who]) + inertia * np.array(D)[who] + rng.normal(0, .06, (len(who), 3))
        if bias is not None:
            g = g + bias(Q[who])
        g = unit(g)
        q = Q[who] + g * step
        if fix is not None:
            q = fix(q)
        near = cKDTree(Q).query(q)[0]
        ok = near > step * .45
        for k in np.nonzero(ok)[0]:
            P.append(q[k]); par.append(int(who[k])); D.append(unit(q[k] - Q[who[k]]))
        idle = 0 if ok.any() else idle + 1
        d = cKDTree(np.array(P)).query(alive)[0]
        keep = d > kill
        if idle:                    # 卡住：丢掉最近的养分点
            keep &= d > d.min() + 1e-9
        alive = alive[keep]
    return np.array(P), np.array(par)


def tree_info(P, par):
    """每个节点：末梢数、到根的路程、主枝延续的孩子（-1 为梢）。"""
    n = len(P)
    tips, dist, heir = np.zeros(n, int), np.zeros(n), np.full(n, -1)
    kids = np.bincount(par[par >= 0], minlength=n)
    tips[kids == 0] = 1
    for i in range(n - 1, 0, -1):
        tips[par[i]] += tips[i]
    for i in range(1, n):
        dist[i] = dist[par[i]] + np.linalg.norm(P[i] - P[par[i]])
    best = np.zeros(n)
    for i in range(1, n):
        a = par[i]
        w = tips[i] + .5 * (unit(P[i] - P[a]) @ unit(P[a] - P[par[a]]) if par[a] >= 0 else 1)
        if w > best[a]:
            best[a], heir[a] = w, i
    return tips, dist, heir


def tree_paths(par, heir):
    """拆成首尾相接的枝：每条是节点编号列表，首个是父枝上的分叉点（主干除外）。"""
    out = []
    for i in range(len(par)):
        if par[i] < 0 or heir[par[i]] != i:
            c = [par[i]] if par[i] >= 0 else []
            k = i
            while k >= 0:
                c.append(k); k = heir[k]
            out.append(np.array(c))
    return out


def tree_relax(P, par, times=6, k=.5, pin=1):
    """沿枝平滑节点，去掉折角。前 pin 个点和末梢不动。"""
    P, n = P.copy(), len(P)
    kids = np.bincount(par[par >= 0], minlength=n)
    for _ in range(times):
        s, w = np.zeros_like(P), np.zeros(n)
        np.add.at(s, par[1:], P[1:]); np.add.at(w, par[1:], 1)
        s[1:] += P[par[1:]] * np.maximum(kids[1:, None], 1); w[1:] += np.maximum(kids[1:], 1)
        m = (kids > 0) & (np.arange(n) >= pin)
        P[m] += k * (s[m] / w[m, None] - P[m])
    return P


@numba.njit(parallel=True, fastmath=True, cache=True)
def _field(p, C, own, nb, k):
    out, idx = np.empty(len(p)), np.empty(len(p), np.int64)
    for i in numba.prange(len(p)):
        d = np.full(nb, 1e9)
        for j in range(len(C)):
            c = C[j]
            ux, uy, uz = c[4] - c[0], c[5] - c[1], c[6] - c[2]
            wx, wy, wz = p[i, 0] - c[0], p[i, 1] - c[1], p[i, 2] - c[2]
            t = min(max((wx * ux + wy * uy + wz * uz) / (ux * ux + uy * uy + uz * uz), 0.), 1.)
            e = math.sqrt((wx - t * ux)**2 + (wy - t * uy)**2 + (wz - t * uz)**2) - (c[3] + (c[7] - c[3]) * t)
            if e < d[own[j]]:
                d[own[j]] = e
        s, b, bi = 1e9, 1e9, 0
        for j in range(nb):
            if d[j] < b:
                b, bi = d[j], j
            h = max(k[j] - abs(s - d[j]), 0.) / k[j]
            s = min(s, d[j]) - h * h * k[j] * .25
        out[i], idx[i] = s, bi
    return out, idx


class Limbs:
    """一组变径枝的圆滑并集。每枝 dict：p 折线 (n,3)、r 半径 (n,)、其余键为逐点量（rig 等）。
    枝内取最小、枝间圆滑相接；能出网格、能按枝展 UV、能把逐点量插值到网格上。"""

    def __init__(self, br, blend=1.3):
        self.br = br
        C, own = [], []
        for i, b in enumerate(br):
            for a in range(len(b['p']) - 1):
                C.append(np.r_[b['p'][a], b['r'][a], b['p'][a + 1], b['r'][a + 1]]); own.append(i)
        self.C, self.own = np.array(C), np.array(own)
        self.k = np.array([max(b['r'][0] * blend, 1e-3) for b in br])

    def __call__(self, p):
        return _field(np.ascontiguousarray(np.asarray(p, float).reshape(-1, 3)), self.C, self.own, len(self.br), self.k)[0].reshape(p.shape[:-1])

    def which(self, p):
        return _field(np.ascontiguousarray(np.asarray(p, float)), self.C, self.own, len(self.br), self.k)[1]

    def mesh(self, step, bottom=None, pad=.02, smooth=1, extra=None):
        lo, hi = np.min([(b['p'] - b['r'][:, None]).min(0) for b in self.br], 0) - pad, np.max([(b['p'] + b['r'][:, None]).max(0) for b in self.br], 0) + pad
        if bottom is not None:
            lo[1] = bottom
        g = from_sdf(self if extra is None else (lambda p: extra(p, self(p))), lo, hi, step, smooth)
        if bottom is not None:                  # 底面敞开
            g = Geo(g.v, g.f[~(g.v[g.f][:, :, 1] < bottom + step * .6).all(1)])
        return tidy(wrap(g))

    def orient(self, g):
        """减面后偶有翻折的三角形，按距离场梯度把朝里的翻回来。"""
        a, b, c = (g.v[g.f[:, k]] for k in range(3))
        n, m = unit(np.cross(b - a, c - a)), (a + b + c) / 3
        e = np.median(np.linalg.norm(b - a, axis=1)) * .2
        bad = self(m + n * e) < self(m - n * e)
        g.f[bad] = g.f[bad][:, ::-1]
        if g.uv is not None:
            g.uv[bad] = g.uv[bad][:, ::-1]
        return g

    def along(self, i, q):
        """点到第 i 枝的最近处：段号、段内比例、弧长。"""
        p, s = self.br[i]['p'], arc(self.br[i]['p'])
        a, d = p[:-1], np.diff(p, axis=0)
        t = np.clip(((q[:, None] - a) * d).sum(-1) / (d * d).sum(-1), 0, 1)
        e = np.linalg.norm(q[:, None] - a - t[..., None] * d, axis=-1)
        j, r = e.argmin(1), np.arange(len(q))
        return j, t[r, j], s[j] + t[r, j] * (s[j + 1] - s[j])

    def uv(self, g, tile, rect, margin=.25):
        """周期贴图展开：绕枝整数个周期，沿枝按弧长。"""
        b = self.which(g.v[g.f].mean(1))
        out = np.zeros((len(g.f), 3, 2))
        for i in np.unique(b):
            m = np.nonzero(b == i)[0]
            L = self.br[i]
            q = g.v[g.f[m]].reshape(-1, 3)
            j, t, s = self.along(i, q)
            _, N, B = frames(L['p'])
            c = L['p'][j] + t[:, None] * (L['p'][j + 1] - L['p'][j])
            n_, b_ = mix(N[j], N[j + 1], t[:, None]), mix(B[j], B[j + 1], t[:, None])
            a = (np.arctan2(((q - c) * b_).sum(1), ((q - c) * n_).sum(1)) / tau).reshape(-1, 3)
            a = a - np.round(a - a[:, :1])
            out[m] = np.stack([a * max(1, round(tau * L['r'].mean() / tile)), s.reshape(-1, 3) / tile + i * .37], -1)
        return tiled(out, rect, margin)

    def spread(self, g, *keys):
        """把各枝的逐点量插值到网格顶点。"""
        b = self.which(g.v)
        out = np.zeros((len(g.v), len(keys)))
        for i in np.unique(b):
            m = np.nonzero(b == i)[0]
            j, t, _ = self.along(i, g.v[m])
            for c, k in enumerate(keys):
                q = np.broadcast_to(self.br[i][k], (len(self.br[i]['p']),))
                out[m, c] = mix(q[j], q[j + 1], t)
        return out


# ------------------------------------------------------------------ 高度图印制
@numba.njit(cache=True)
def _splat(H, I, T, S, px, C, wx, wy):
    ny, nx = H.shape
    for i in range(C.shape[0]):
        x0, y0, z0, r0, x1, y1, z1, r1, k = C[i, 0], C[i, 1], C[i, 2], C[i, 3], C[i, 4], C[i, 5], C[i, 6], C[i, 7], C[i, 8]
        R = max(r0, r1)
        dx, dy = x1 - x0, y1 - y0
        L2 = dx * dx + dy * dy
        for yy in range(int(np.floor((min(y0, y1) - R) / px)), int((max(y0, y1) + R) / px) + 2):
            py = yy % ny if wy else yy
            if py < 0 or py >= ny:
                continue
            for xx in range(int(np.floor((min(x0, x1) - R) / px)), int((max(x0, x1) + R) / px) + 2):
                qx = xx % nx if wx else xx
                if qx < 0 or qx >= nx:
                    continue
                X, Y = (xx + .5) * px - x0, (yy + .5) * px - y0
                t = min(max((X * dx + Y * dy) / L2, 0.), 1.) if L2 > 1e-18 else (1. if z1 > z0 else 0.)
                r = r0 + (r1 - r0) * t
                ex, ey = X - t * dx, Y - t * dy
                d2 = ex * ex + ey * ey
                if d2 >= r * r:
                    continue
                z = z0 + (z1 - z0) * t + k * math.sqrt(r * r - d2)
                if z > H[py, qx]:
                    H[py, qx], I[py, qx], T[py, qx] = z, i, t
                    S[py, qx] = math.sqrt(d2) / r * (1. if ex * dy - ey * dx > 0 else -1.)


def splat(H, px, caps, wx=False, wy=False):
    """往高度图 H（行=y，列=x，单位同 px）上压一批胶囊，取最高。caps (n,8|9)：x0 y0 z0 r0 x1 y1 z1 r1 [压扁]。
    就地改 H，返回 (归属编号 -1 为没碰到, 沿轴位置, 横向位置 -1..1)。"""
    C = np.asarray(caps, float)
    if C.shape[1] == 8:
        C = np.concatenate([C, np.ones((len(C), 1))], 1)
    I, T, S = np.full(H.shape, -1, np.int64), np.zeros(H.shape), np.zeros(H.shape)
    _splat(H, I, T, S, float(px), C, wx, wy)
    return I, T, S


def blur(a, s, wx=False, wy=False):
    return ndi.gaussian_filter(a, (s, s), mode=('wrap' if wy else 'nearest', 'wrap' if wx else 'nearest'))


def cavity(H, px, scales=(3, 9, 27), wx=False, wy=False):
    """高度图 → 缝隙遮蔽 0..1（1 敞亮）。scales 为像素尺度。"""
    o = 0
    for s in scales:
        o = o + np.clip((blur(H, s, wx, wy) - H) / (s * px), 0, 1.5)
    return np.clip(1 - .55 * o, .12, 1)


def relief(H, px, bump=1., wx=False, wy=False, lim=2.5):
    """高度图 → 切线空间法线（行向上为 +v）。"""
    gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / (2 * px)
    gy = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) / (2 * px)
    if not wx:
        gx[:, 0], gx[:, -1] = gx[:, 1], gx[:, -2]
    if not wy:
        gy[0], gy[-1] = gy[1], gy[-2]
    s = np.hypot(gx, gy)
    k = np.minimum(1, lim / np.maximum(s, 1e-9)) * bump
    n = np.stack([-gx * k, -gy * k, np.ones_like(H)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def pnoise(shape, wave, seed=0, octaves=1, aniso=1.):
    """两个方向都无缝的噪声图，约 -1..1。wave 特征波长（像素），aniso>1 时沿行方向拉长。"""
    rng = np.random.default_rng(seed)
    fy, fx = np.fft.fftfreq(shape[0])[:, None] * aniso, np.fft.rfftfreq(shape[1])[None]
    f, out = np.hypot(fy, fx), 0
    for o in range(octaves):
        k = 2 ** o / wave
        s = np.fft.irfft2(np.fft.rfft2(rng.standard_normal(shape)) * np.exp(-((f / k - 1) / .55) ** 2) * (f > 0), s=shape)
        out = out + s / s.std() * .5 ** o
    return np.clip(out / out.std() * .42, -1.4, 1.4)


@numba.njit(cache=True)
def _disc(w, h, gap, seed, wx, wy, n, pad):
    np.random.seed(seed)
    nx, ny = max(1, int(w / gap)), max(1, int(h / gap))
    cell = np.full((ny, nx, 8), -1, np.int64)
    out = np.empty((n, 2))
    m = 0
    for g in (gap, gap * .92, gap * .84):
        for _ in range(n):
            x, y = pad + np.random.random() * (w - 2 * pad), pad + np.random.random() * (h - 2 * pad)
            cx, cy = min(int(x / w * nx), nx - 1), min(int(y / h * ny), ny - 1)
            ok = True
            for a in range(-1, 2):
                for b in range(-1, 2):
                    qx, qy = cx + b, cy + a
                    if wx: qx %= nx
                    if wy: qy %= ny
                    if qx < 0 or qy < 0 or qx >= nx or qy >= ny:
                        continue
                    for k in range(8):
                        j = cell[qy, qx, k]
                        if j < 0:
                            break
                        dx, dy = abs(out[j, 0] - x), abs(out[j, 1] - y)
                        if wx: dx = min(dx, w - dx)
                        if wy: dy = min(dy, h - dy)
                        if dx * dx + dy * dy < g * g:
                            ok = False
                            break
                    if not ok: break
                if not ok: break
            if ok and m < n:
                for k in range(8):
                    if cell[cy, cx, k] < 0:
                        cell[cy, cx, k] = m
                        out[m, 0], out[m, 1] = x, y
                        m += 1
                        break
    return out[:m].copy()


def disc(w, h, gap, seed=0, wx=False, wy=False, tries=40, pad=0.):
    """泊松盘撒点（可周期）。返回 (n,2)。"""
    return _disc(float(w), float(h), float(gap), seed, wx, wy, int(w * h / gap ** 2 * tries / 2) + 40, float(pad))


def farther(a, k, n):
    """周期贴图重复 k 遍再缩到 n 像素：给远处的大三角用。"""
    return cv2.resize(np.tile(a, (k, k) + (1,) * (a.ndim - 2)).astype(np.float32), (n, n), interpolation=cv2.INTER_AREA).astype(float)


def shrink(a, k):
    h, w = a.shape[0] // k * k, a.shape[1] // k * k
    return a[:h, :w].reshape(h // k, k, w // k, k, *a.shape[2:]).mean((1, 3))


class Atlas:
    """贴图拼板。put 写一块（行 0 为 v 低端），四周自动外扩防渗色；rect 取该块的 uv 矩形；done 出三张图。"""

    def __init__(self, res=1024):
        self.res = res
        self.c, self.n, self.r = np.zeros((res, res, 3)), np.zeros((res, res, 3)), np.full((res, res), .7)
        self.n[..., 2] = 1
        self.hit = np.zeros((res, res), bool)
        self.a = None

    def put(self, x, y, color, normal, rough=.6, ss=1, alpha=None):
        if ss > 1:
            color, normal = shrink(color, ss), shrink(normal, ss)
            rough = shrink(rough, ss) if np.ndim(rough) else rough
            alpha = shrink(alpha, ss) if alpha is not None and np.ndim(alpha) else alpha
        h, w = color.shape[:2]
        self.c[y:y + h, x:x + w], self.n[y:y + h, x:x + w], self.r[y:y + h, x:x + w], self.hit[y:y + h, x:x + w] = color, normal, rough, True
        if alpha is not None:
            if self.a is None:
                self.a = np.ones((self.res, self.res))
            self.a[y:y + h, x:x + w] = alpha
        return self.rect(x, y, w, h)

    def rect(self, x, y, w, h, inset=.5):
        r = self.res
        return ((x + inset) / r, (y + inset) / r, (x + w - inset) / r, (y + h - inset) / r)

    def done(self, nres=512, rres=256):
        near = ndi.distance_transform_edt(~self.hit, return_distances=False, return_indices=True)
        c, n, r = (q[tuple(near)] for q in (self.c, self.n, self.r))
        fit = lambda q, k: q if k == self.res else cv2.resize(q, (k, k), interpolation=cv2.INTER_AREA)
        n = unit(fit(n, nres))
        up = lambda q: q[::-1]
        u8 = lambda q: (np.clip(q, 0, 1) * 255 + .5).astype(np.uint8)
        col = u8(srgb(up(c)))
        if self.a is not None:
            col = np.concatenate([col, u8(up(self.a[tuple(near)]))[..., None]], -1)
        return dict(color=col, normal=u8(up(n) * .5 + .5), rough=u8(up(fit(r, rres))))


def fitn(tex, nres=512, rres=256):
    """烘焙出来的整张图：法线、粗糙度缩小。"""
    f = lambda a, k: a if a.shape[0] <= k else cv2.resize(a, (k, k), interpolation=cv2.INTER_AREA)
    n = f(tex['normal'].astype(np.float32) / 127.5 - 1, nres)
    return dict(color=tex['color'], normal=((unit(n) * .5 + .5) * 255 + .5).astype(np.uint8), rough=f(tex['rough'], rres))


# ------------------------------------------------------------------ 遮蔽、验收
def ao_lods(lods, reach, samples=40, floor=0., gamma=1., lo=.1, top=.97):
    """最细一级逐顶点算遮蔽，粗的两级从邻近细顶点取平均。"""
    g0 = lods[0]
    a0 = np.clip(ambient(g0, samples, reach, floor), 0, 1) ** gamma
    a0 = np.clip(lo + (1 - lo) * a0 / max(np.quantile(a0, top), 1e-3), 0, 1)
    tree, n0, out = cKDTree(g0.v), g0.normals(), [a0]
    for g in lods[1:]:
        d, j = tree.query(g.v, 16)
        w = 1 / (d + reach * .03) ** 2 * np.clip((n0[j] * g.normals()[:, None]).sum(-1) + .3, .02, 1.3)
        out.append((a0[j] * w).sum(1) / w.sum(1))
    return out


def tints(lods, ao):
    return [np.concatenate([np.clip(g.tint, 0, 1), np.clip(a, 0, 1)[:, None]], 1) for g, a in zip(lods, ao)]


def check(lods):
    for k, g in enumerate(lods):
        a, b, c = (g.v[g.f[:, q]] for q in range(3))
        cr = np.cross(b - a, c - a)
        ar = np.linalg.norm(cr, axis=1) / 2
        n = g.normals()
        back = ((n[g.f].mean(1)) * cr).sum(1) < 0
        print(f'  LOD{k}: {g.tris} 面 {len(g.v)} 点 NaN={bool(np.isnan(g.v).any() or np.isnan(n).any() or np.isnan(g.rig).any())} 零面={int((ar < 1e-11).sum())} '
              f'法线反向={int(back.sum())} 坏法线={int((np.abs(np.linalg.norm(n, axis=1) - 1) > .02).sum())} UV {g.uv.min():.3f}..{g.uv.max():.3f} 范围 {np.round(g.v.min(0), 3)} {np.round(g.v.max(0), 3)} rig {np.round(g.rig.max(0), 2)}')


# ------------------------------------------------------------------ 预览：背面剔除、透光、多件同框，尽量接近游戏里的材质
def look(name, items, views, size=560, bg='#2a5568', soft=.45, samples=40, cols=None, sun=1., warm=True, floor=None, cull=True):
    """items: [(G, 贴图, tint (n,4) 或 None, 平移)]。views 同 seakit.preview：(方位, 仰角[, 放大, 看向的点])。"""
    from mathutils import Vector, Matrix
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    if not bpy.context.preferences.addons.get('cycles'):
        bpy.ops.preferences.addon_enable(module='cycles')
    try:
        pr = bpy.context.preferences.addons['cycles'].preferences
        pr.compute_device_type = 'OPTIX'; pr.get_devices()
        for d in pr.devices:
            d.use = d.type == 'OPTIX'
        sc.cycles.device = 'GPU'
    except Exception as e:
        print('GPU 不可用', e)
    sc.cycles.samples, sc.cycles.use_denoising = samples, True
    sc.cycles.transparent_max_bounces = 24; sc.cycles.max_bounces = 6
    try:
        sc.cycles.denoising_use_gpu = True
    except Exception:
        pass
    sc.render.use_persistent_data = True
    sc.render.resolution_x = sc.render.resolution_y = size
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (*rgb(bg), 1); w.node_tree.nodes['Background'].inputs[1].default_value = .9
    tmp = pathlib.Path(tempfile.mkdtemp())
    lo, hi = np.full(3, 1e9), np.full(3, -1e9)
    cache = {}
    for idx, it in enumerate(items):
        g, tex, tint, off = (tuple(it) + (None, None, None))[:4] if isinstance(it, (tuple, list)) else (it, None, None, None)
        off = np.zeros(3) if off is None else np.asarray(off, float)
        V = g.v + off
        lo, hi = np.minimum(lo, V.min(0)), np.maximum(hi, V.max(0))
        q = Geo(V, g.f, g.uv, g.rig)
        o = to_object(q, f'{name}{idx}')
        if getattr(g, 'nrm', None) is not None:
            o.data.normals_split_custom_set_from_vertices(unit(g.normals()).tolist())
        o.data.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
        col = np.ones((len(g.v), 4), np.float32) if tint is None else np.asarray(tint, np.float32).copy()
        col[:, :3] *= (col[:, 3:] * .85 + .15); col[:, 3] = 1
        o.data.attributes.new('tint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', col.reshape(-1))
        key = id(tex)
        if key not in cache:
            m = bpy.data.materials.new('m'); m.use_nodes = True
            nt, bs = m.node_tree, m.node_tree.nodes['Principled BSDF']
            L = nt.links.new
            bs.inputs['Roughness'].default_value = .55
            a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'tint'
            src = a.outputs['Color']
            def image(k, linear):
                f = tmp / f'{idx}_{k}.png'
                Image.fromarray(np.asarray(tex[k])[..., :3] if np.ndim(tex[k]) == 3 else np.asarray(tex[k])).save(f)
                n = nt.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(str(f)); n.extension = 'EXTEND'
                if linear:
                    n.image.colorspace_settings.name = 'Non-Color'
                return n
            if tex and 'color' in tex:
                mx = nt.nodes.new('ShaderNodeMixRGB'); mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
                L(image('color', False).outputs['Color'], mx.inputs[1]); L(src, mx.inputs[2]); src = mx.outputs['Color']
            if tex and 'rough' in tex:
                L(image('rough', True).outputs['Color'], bs.inputs['Roughness'])
            nm = None
            if tex and 'normal' in tex:
                nm = nt.nodes.new('ShaderNodeNormalMap'); L(image('normal', True).outputs['Color'], nm.inputs['Color']); L(nm.outputs['Normal'], bs.inputs['Normal'])
            L(src, bs.inputs['Base Color'])
            tr = nt.nodes.new('ShaderNodeBsdfTranslucent'); L(src, tr.inputs['Color'])
            if nm:
                L(nm.outputs['Normal'], tr.inputs['Normal'])
            rg = nt.nodes.new('ShaderNodeAttribute'); rg.attribute_name = 'rig'
            mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = soft
            L(rg.outputs['Alpha'], mu.inputs[0])
            m1 = nt.nodes.new('ShaderNodeMixShader'); L(mu.outputs[0], m1.inputs[0]); L(bs.outputs[0], m1.inputs[1]); L(tr.outputs[0], m1.inputs[2])
            outp = nt.nodes['Material Output']
            if cull:
                ge = nt.nodes.new('ShaderNodeNewGeometry'); tp = nt.nodes.new('ShaderNodeBsdfTransparent'); m2 = nt.nodes.new('ShaderNodeMixShader')
                L(ge.outputs['Backfacing'], m2.inputs[0]); L(m1.outputs[0], m2.inputs[1]); L(tp.outputs[0], m2.inputs[2]); L(m2.outputs[0], outp.inputs['Surface'])
            else:
                L(m1.outputs[0], outp.inputs['Surface'])
            cache[key] = m
        o.data.materials.clear(); o.data.materials.append(cache[key])
        o.data.polygons.foreach_set('material_index', np.zeros(len(o.data.polygons), np.int32))
    ctr, rad = (lo + hi) / 2, np.linalg.norm(hi - lo) / 2
    if floor is not None:
        bpy.ops.mesh.primitive_plane_add(size=rad * 30, location=(0, 0, floor))
        m = bpy.data.materials.new('fl'); m.use_nodes = True
        m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.42, .38, .30, 1); m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .95
        bpy.context.object.data.materials.append(m)
    C = Vector((ctr[0], -ctr[2], ctr[1]))
    for e, d, s, colr in ((3.2 * sun, (-.4, -.5, 1), 2.2, (1, .97, .9)), (1.1, (.9, .7, .25), 3, (.55, .8, 1)), (.6, (.1, -1, -.4), 3, (.6, .85, .9))):
        l = bpy.data.lights.new('k', 'AREA'); l.energy = e * 60 * rad * rad; l.size = s * rad; l.color = colr
        q = bpy.data.objects.new('k', l); sc.collection.objects.link(q)
        q.location = C + Vector(d).normalized() * rad * 4
        q.rotation_euler = (C - q.location).to_track_quat('-Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    cam.lens = 60; cam.clip_start = rad * .004; cam.clip_end = rad * 60
    shots = []
    for i, view in enumerate(views):
        a, e = math.radians(view[0] - 90), math.radians(view[1])
        zoom = view[2] if len(view) > 2 else 1
        at = Vector((view[3][0], -view[3][2], view[3][1])) if len(view) > 3 else C
        co.location = at + Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e))) * rad * max(2.75 / zoom, .05)
        co.rotation_euler = (at - co.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = str(tmp / f'v{i}.png')
        bpy.ops.render.render(write_still=True)
        shots.append(Image.open(tmp / f'v{i}.png').convert('RGB'))
    cols = cols or (2 if len(shots) > 1 else 1)
    sheet = Image.new('RGB', (size * cols, size * ((len(shots) + cols - 1) // cols)))
    for i, s in enumerate(shots):
        sheet.paste(s, (size * (i % cols), size * (i // cols)))
    PREVIEW.mkdir(parents=True, exist_ok=True)
    sheet.save(PREVIEW / f'{name}.png')
    print('预览', PREVIEW / f'{name}.png')


def lodrow(name, lods, tex, tint, el=10, az=0, gap=1.12, size=1500, soft=.45):
    """三级并排，再加一行缩到远处大小的样子。"""
    w = max(np.ptp(lods[0].v[:, 0]), .4 * np.ptp(lods[0].v[:, 1])) * gap
    look(name + '_lod', [(g, tex, t, (k * w, 0, 0)) for k, (g, t) in enumerate(zip(lods, tint))], ((az, el, 1.0),), size=size, soft=soft, samples=32)
    p = PREVIEW / f'{name}_lod.png'
    im = Image.open(p)
    a = np.asarray(im).astype(int)
    rows = np.nonzero(np.abs(a - a[2, 2]).sum(-1).max(1) > 30)[0]
    y0, y1 = max(rows.min() - 20, 0), min(rows.max() + 20, size)
    im = im.crop((0, y0, size, y1))
    out = Image.new('RGB', (size, im.height + im.height // 4 + 10), im.getpixel((2, 2)))
    out.paste(im, (0, 0))
    s = im.resize((size // 4, im.height // 4), Image.LANCZOS)
    out.paste(s, (0, im.height + 5))
    s2 = im.resize((size // 10, im.height // 10), Image.LANCZOS)
    out.paste(s2, (size // 4 + 40, im.height + 5))
    out.save(p)


def rigview(name, g, views, size=420, chan=None):
    """把 rig 当颜色渲：默认 红=x 绿=y 蓝=w；chan='z' 时按部位编号上色。"""
    if chan == 'z':
        k = np.round(g.rig[:, 2] * 255).astype(int)
        pal = np.array([[.6, .6, .6], [1, .2, .2], [.2, 1, .2], [.2, .3, 1], [1, 1, .1], [1, .2, 1], [.1, 1, 1], [1, .5, .1], [.5, .2, 1], [0, 0, 0]])
        c = pal[k % 10]
    else:
        c = g.rig[:, [0, 1, 3]]
    look(name + '_rig', [(G(g.v, g.f, g.uv, None, None, g.nrm), None, np.concatenate([c, np.ones((len(c), 1))], 1))], views, size=size, soft=0, samples=16)


def ship(name, lods, tex, reach=None, floor=0., gamma=1., lo=.1, samples=40, views=((35, 18), (90, 4), (0, 80), (200, -14)), size=560, soft=.45, ao=None, keep=None, **meta):
    """收尾一条龙：遮蔽 → 验收 → 导出 → 预览。返回 tint 列表。"""
    t0 = time.time()
    ext = np.ptp(lods[0].v, 0).max()
    ao = ao or ao_lods(lods, reach or ext * .3, samples, floor, gamma, lo)
    T = tints(lods, ao)
    check(lods)
    if not LOOK:
        export(name, lods, tex, T, **meta)
    if not NOPREV:
        look(name, [(lods[0], tex, T[0])], views, size=size, soft=soft)
        if 'lod' in ARGS:
            lodrow(name, lods, tex, T, soft=soft)
        if 'rig' in ARGS:
            rigview(name, lods[0], views[:2])
            rigview(name + '_z', lods[0], views[:2], chan='z')
    if 'tex' in ARGS:
        Image.fromarray(np.concatenate([tex['color'][..., :3], cv2.resize(tex['normal'], tex['color'].shape[:2])], 1)).save(PREVIEW / f'{name}_tex.png')
    print('用时', round(time.time() - t0, 1), 's')
    return T


# ------------------------------------------------------------------ 海绵
def sponge_tile(px, mm, pal, seed=0, margin=.25, pore=1.6, dens=1., rough=1., grain=0., holes=0.):
    """海绵表皮周期贴图：起伏的绒面、密布的小入水孔、短而钝的突起。mm 为一个周期的毫米数。
    pal：hi mid low pore。holes 为大出水孔的间距（毫米，0 没有）。返回带 margin 的 颜色、法线、粗糙度。"""
    n = int(round(px / (1 + margin)))
    sc = mm / n
    rng = np.random.default_rng(seed)
    big, midn, fine = pnoise((n, n), 60 / sc, seed, 3), pnoise((n, n), 14 / sc, seed + 1, 3), pnoise((n, n), max(2.6, 1.6 / sc), seed + 2, 2)
    rib = pnoise((n, n), 9 / sc, seed + 3, 2, 3.2)
    H = (2.0 * midn + 1.6 * np.maximum(rib, 0) * grain + .8 * big) * rough + .30 * fine
    net = np.abs(pnoise((n, n), 3.4 / sc, seed + 4, 1))                     # 细网状的表皮纤维
    H = H - .45 * smoothstep(.16, .0, net)
    top = H.copy()
    q = disc(mm, mm, pore * 2.1, seed + 5, True, True, 24)
    q = q[rng.random(len(q)) < dens]
    r = rng.uniform(.35, 1., len(q)) * pore * .5
    pit = np.zeros((n, n))
    I, _, S = splat(pit, sc, np.stack([q[:, 0], q[:, 1], 0 * r, r, q[:, 0], q[:, 1], 0 * r + 1e-6, r, 0 * r + 1.6], 1), True, True)
    H = H - pit
    if holes:
        h = disc(mm, mm, holes, seed + 6, True, True)
        r = rng.uniform(.5, 1., len(h)) * holes * .24
        P2 = np.zeros((n, n))
        splat(P2, sc, np.stack([h[:, 0], h[:, 1], 0 * r, r, h[:, 0], h[:, 1], 0 * r + 1e-6, r, 0 * r + 2.], 1), True, True)
        lip = np.exp(-((ndi.gaussian_filter(P2, 1.2 / sc, mode='wrap') - .5) / .5) ** 2) * (P2 <= 0)
        H = H + lip * .9 - P2 * 1.6
        pit = np.maximum(pit, P2 * 1.2)
    t = np.clip(.5 + .42 * midn + .25 * np.maximum(rib, 0) * grain + .22 * fine + .30 * big, 0, 1)
    c = np.where((t < .5)[..., None], mix(rgb(pal['low']), rgb(pal['mid']), (t * 2)[..., None]), mix(rgb(pal['mid']), rgb(pal['hi']), (t * 2 - 1)[..., None]))
    c = mix(c, rgb(pal['pore']), np.clip(pit / (pore * .35), 0, 1)[..., None] * .9)
    c = c * mix(.52, 1.06, cavity(H, sc, (3, 9, 22), True, True))[..., None]
    N = relief(blur(H, .7, True, True), sc, .62, True, True, 2.0)
    ex = lambda a: np.pad(a, ((0, px - n), (0, px - n)) + ((0, 0),) * (a.ndim - 2), mode='wrap')
    return ex(np.clip(c, 0, 1)), ex(N), ex(np.clip(.82 + .06 * fine, 0, 1))


def cylinder_uv(g, turns, s, period, rect, margin=.25, axis=None):
    """绕 y 轴的周期展开：横向一圈 turns 个周期，纵向 s（每顶点弧长）除以 period。"""
    c = np.zeros(3) if axis is None else np.asarray(axis, float)
    u = np.arctan2(g.v[:, 2] - c[2], g.v[:, 0] - c[0]) / tau
    u = u[g.f]
    u = (u - np.round(u - u[:, :1])) * turns
    return tiled(np.stack([u, np.asarray(s)[g.f] / period], -1), rect, margin)


def weld(g, eps=1e-6):
    """并掉重合的点（极点、接缝），返回无 UV 的干净网格，给减面用。"""
    _, first, inv = np.unique(np.round(g.v / eps).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    f = inv.reshape(-1)[g.f]
    ok = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])
    return Geo(g.v[first], f[ok], None, g.rig[first], g.mat[ok])
