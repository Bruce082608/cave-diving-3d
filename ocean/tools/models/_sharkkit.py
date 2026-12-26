"""大型游动动物（鲨、鲸、海豚）共用件。
做法：每块曲面先做成参数网格的高模（吻→尾 s、绕一圈 t），嘴、鳃、眼窝都雕在高模上；
鳍与身体按平滑并集互相鼓起，接缝相切；再带着参数坐标减面成三级，高模法线与细节烘到贴图。
"""
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from seakit import *
from seakit import _raster, noise as _seanoise
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter1d
from numba import njit, prange

MODES = ('clay', 'fast', 'export', 'view')
CLAY = 'clay' in sys.argv       # 只看素模
FAST = 'fast' in sys.argv       # 1024 贴图，不导出
VIEW = 'view' in sys.argv       # 读回已导出的成品再渲染
SHOTS = [a for a in sys.argv[1:] if a not in MODES]       # 要渲的几组视图
EXPORT = not (CLAY or FAST or VIEW)
SZ = 2048                       # 贴图边长；高模网格取一半密度，细节在烘焙时按像素补


def dims(rect):
    return rect[2] // 2, rect[3] // 2


# ------------------------------------------------------------------ 噪声：逐层转角，看不出格子方向
_RT = [rot((1, 2, 3), .7), rot((3, -1, 2), 1.9), rot((-2, 3, 1), 2.6), rot((1, 1, -2), 4.1), rot((2, 1, 1), 5.2)]


def noise(p, scale=1., seed=0):
    return _seanoise(np.asarray(p, float) @ _RT[seed % 5], scale, seed)


def fbm(p, scale=1., seed=0, octaves=4, gain=.5):
    s, a, t = 0, 1, 0
    for o in range(octaves):
        s = s + a * _seanoise(np.asarray(p, float) @ _RT[(o + seed) % 5] + o * 13.7 * scale, scale, seed + o)
        t += a
        a *= gain
        scale /= 2.03
    return s / t


# ------------------------------------------------------------------ 控制曲线
def prof(fs, vs, sm=.012, root=True):
    """沿体轴的控制曲线，f=0 吻端。root 时按 √f 插值，吻端自然圆钝；再轻轻抹平曲率跳变。"""
    to = (lambda q: np.sqrt(np.maximum(q, 0))) if root else (lambda q: np.asarray(q, float))
    fs, vs = np.asarray(fs, float), np.asarray(vs, float)
    g = np.linspace(to(fs[0]), to(fs[-1]), 4001)
    y = PchipInterpolator(to(fs), vs)(g)
    if sm:
        m = 1500
        y = gaussian_filter1d(np.concatenate([2 * y[0] - y[m:0:-1], y, 2 * y[-1] - y[-2:-m - 2:-1]]), sm * 4000)[m:m + 4001]
    c = CubicSpline(g, y)
    return lambda f: c(np.clip(to(f), g[0], g[-1]))


def path(pts, sm=.01, warp=None):
    """平面折线控制点 → 按弧长归一的光滑曲线 q(r)。warp 可改疏密。"""
    p = np.asarray(pts, float)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    d /= d[-1]
    g = np.linspace(0, 1, 3001)
    y = PchipInterpolator(d, p, axis=0)(g)
    if sm:
        m = 900
        y = gaussian_filter1d(np.concatenate([2 * y[:1] - y[m:0:-1], y, 2 * y[-1:] - y[-2:-m - 2:-1]]), sm * 3000, axis=0)[m:m + 3001]
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(y, axis=0), axis=1))]
    d /= d[-1]
    c = CubicSpline(d, y, axis=0)
    return lambda r: c(np.clip(r if warp is None else warp(r), 0, 1))


@njit(parallel=True, fastmath=True, cache=True)
def _ss(x, a, k):
    o = np.empty(x.size)
    for i in prange(x.size):
        t = (x[i] - a) * k
        t = 0. if t < 0 else (1. if t > 1 else t)
        o[i] = t * t * (3 - 2 * t)
    return o


@njit(parallel=True, fastmath=True, cache=True)
def _ga(x, k):
    o = np.empty(x.size)
    for i in prange(x.size):
        q = x[i] * k
        o[i] = np.exp(-q * q)
    return o


_smooth0 = smoothstep


def smoothstep(a, b, x):
    x = np.asarray(x, float)
    if x.size < 4000 or np.ndim(a) or np.ndim(b):
        return _smooth0(a, b, x)
    return _ss(np.ascontiguousarray(x).ravel(), float(a), 1. / (b - a)).reshape(x.shape)


def gauss(x, w):
    x = np.asarray(x, float)
    if x.size < 4000 or np.ndim(w):
        return np.exp(-(x / w) ** 2)
    return _ga(np.ascontiguousarray(x).ravel(), 1. / w).reshape(x.shape)


_t0 = time.time()
def tick(msg):
    print(f'[{time.time() - _t0:5.1f}s] {msg}', flush=True)


def bump01(x, a, b, c, d):
    """a→b 升起、c→d 落下的平台。"""
    return smoothstep(a, b, x) * (1 - smoothstep(c, d, x))


# ------------------------------------------------------------------ 高模曲面
def stations(n, funcs, f1, L, density=None):
    """按轮廓弧长（可乘密度）等分站位，吻端自动加密。"""
    g = np.linspace(0, math.sqrt(f1), 20001)
    f = g * g
    pts = np.stack([f * L] + [np.broadcast_to(fn(f), f.shape) for fn in funcs], -1)
    dl = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    if density is not None:
        dl = dl * density(.5 * (f[1:] + f[:-1]))
    c = np.r_[0, np.cumsum(dl)]
    return np.interp(np.linspace(0, 1, n + 1), c / c[-1], f)


def loft_tube(x, top, bot, wid, mid, pu, pl, nv, K=500, density=None):
    """上下两半指数不同的超椭圆截面。t=0 腹中线 → .25 右侧 → .5 背中线 → .75 左侧 → 1，按弧长铺匀。"""
    n = len(x)
    top, bot, wid, mid, pu, pl = (np.broadcast_to(np.asarray(q, float), (n,)) for q in (top, bot, wid, mid, pu, pl))
    ph = np.linspace(-math.pi / 2, math.pi / 2, K)
    S, C = np.sin(ph), np.maximum(np.cos(ph), 0)
    C[[0, -1]] = 0
    h = nv // 2
    P = np.empty((n, nv + 1, 3))
    for i in range(n):
        e = np.where(S >= 0, 2 / pu[i], 2 / pl[i])
        y = mid[i] + np.sign(S) * np.abs(S) ** e * np.where(S >= 0, top[i] - mid[i], mid[i] - bot[i])
        z = wid[i] * C ** e
        dl = np.hypot(np.diff(y), np.diff(z))
        if density is not None:
            dl = dl * density(np.linspace(0, 1, K - 1))
        d = np.r_[0, np.cumsum(dl)]
        q = np.linspace(0, 1, h + 1) * d[-1]
        yy, zz = (np.interp(q, d, y), np.interp(q, d, z)) if d[-1] > 1e-12 else (np.full(h + 1, mid[i]), np.zeros(h + 1))
        zz[0] = zz[-1] = 0
        P[i, :h + 1, 1], P[i, :h + 1, 2] = yy, zz
        P[i, h:, 1], P[i, h:, 2] = yy[::-1], -zz[::-1]
    P[..., 0] = np.asarray(x)[:, None]
    return P


def foil(c, peak=.24):
    """翼型半厚 0..1，前缘圆、后半段薄而微凹。"""
    c = np.clip(c, 0, 1)
    a = np.sqrt(c / peak) * (1.5 - .5 * c / peak)
    b = (1 - (np.maximum(c - peak, 0) / (1 - peak)) ** 1.25) * (1 - .35 * np.sin(math.pi * np.clip((c - peak) / (1 - peak), 0, 1)))
    return np.where(c < peak, a, np.maximum(b, 0))


def fin_tube(LE, TE, thick, nu, nv, place, edge=.0006, camber=None, blend=.35, rows=None, shape=foil):
    """闭合翼型绕成的鳍。LE/TE(r) → 鳍平面坐标 (a 前后, b 展向)；thick(r) 半厚；place(a,b,n) → 世界坐标。
    t=0 后缘，.5 前缘。r=1 收成尖。返回高模 P 与 (r,c) 场。"""
    r = np.linspace(0, 1, nu + 1) if rows is None else rows
    t = np.linspace(0, 1, nv + 1)
    c = (1 - blend) * np.abs(1 - 2 * t) + blend * (1 + np.cos(tau * t)) / 2
    c[0] = c[-1] = 1
    side = np.where(t < .5, 1., -1.)
    le, te = LE(r), TE(r)
    A = le[:, None, 0] + (te - le)[:, None, 0] * c
    B = le[:, None, 1] + (te - le)[:, None, 1] * c
    R, Cc = np.broadcast_to(r[:, None], A.shape), np.broadcast_to(c, A.shape)
    chord = np.linalg.norm(te - le, axis=1)[:, None]
    ed = np.minimum(edge, chord * .25)
    h = np.maximum(np.asarray(thick(r))[:, None] * shape(c), 0) + ed * np.sqrt(np.clip(np.sin(math.pi * np.clip(c, .0, .985)) * 3, 0, 1)) * (c < .999)
    h = np.minimum(h, chord * .5)
    n = side * h + (0 if camber is None else camber(R, Cc, A, B))
    n[:, 0] = n[:, -1] = (n[:, 1] + n[:, -2]) / 2
    return place(A, B, n), R, Cc


@njit(parallel=True, cache=True)
def _gnorm(P, sg, i0, i1):
    """参数网格的外法线（行 i0..i1），t 方向首尾相接。"""
    n, m = P.shape[0], P.shape[1] - 1
    N = np.zeros((i1 - i0, m + 1, 3))
    for a in prange(i1 - i0):
        i = a + i0
        ia, ib = max(i - 1, 0), min(i + 1, n - 1)
        for j in range(m):
            ja, jb = (j - 1) % m, (j + 1) % m
            sx, sy, sz = P[ib, j, 0] - P[ia, j, 0], P[ib, j, 1] - P[ia, j, 1], P[ib, j, 2] - P[ia, j, 2]
            tx, ty, tz = P[i, jb, 0] - P[i, ja, 0], P[i, jb, 1] - P[i, ja, 1], P[i, jb, 2] - P[i, ja, 2]
            x, y, z = ty * sz - tz * sy, tz * sx - tx * sz, tx * sy - ty * sx
            l = np.sqrt(x * x + y * y + z * z)
            if l > 1e-22:
                N[a, j, 0], N[a, j, 1], N[a, j, 2] = sg * x / l, sg * y / l, sg * z / l
        N[a, m] = N[a, 0]
    return N


def gnormals(P, flip=False, rows=None):
    n = len(P)
    i0, i1 = (0, n) if rows is None else (max(rows[0], 0), min(rows[1], n))
    N = _gnorm(np.ascontiguousarray(P), -1. if flip else 1., i0, i1)
    for i, j in ((0, 1), (n - 1, n - 2)):         # 极点行
        if i0 <= i < i1 and i0 <= j < i1 and np.ptp(P[i], 0).max() < 1e-9:
            m = N[j - i0].mean(0)
            N[i - i0] = m / max(np.linalg.norm(m), 1e-9)
    bad = np.abs(N).max(-1) < 1e-9
    if bad.any() and not bad.all():
        near = ndi.distance_transform_edt(bad, return_distances=False, return_indices=True)
        N = N[tuple(near)]
    return N


@njit(parallel=True, cache=True)
def _samples(A, s, t):
    nu, nv, k = A.shape[0] - 1, A.shape[1] - 1, A.shape[2]
    out = np.empty((len(s), k))
    for q in prange(len(s)):
        x = min(max(s[q], 0.), 1.) * nu
        i = min(int(x), nu - 1)
        fx = x - i
        y = (t[q] - np.floor(t[q])) * nv
        j = min(int(y), nv - 1)
        fy = y - j
        for c in range(k):
            out[q, c] = (A[i, j, c] * (1 - fx) + A[i + 1, j, c] * fx) * (1 - fy) + (A[i, j + 1, c] * (1 - fx) + A[i + 1, j + 1, c] * fx) * fy
    return out


class Tube:
    """一块闭合参数曲面。rect=(x0,y0,w,h) 是贴图里的像素矩形（y 从下往上），s 走 w、t 走 h。"""

    def __init__(self, name, P, rect, mat=0, w=1., pole=(True, True), **ch):
        self.name, self.P, self.rect, self.mat, self.pole = name, np.asarray(P, float), rect, mat, pole
        q = self.P[::4, ::4]
        c, a = q.reshape(-1, 3).mean(0), np.cross(np.gradient(q, axis=1), np.gradient(q, axis=0))
        self.flip = float(np.einsum('ijk,ijk->', q - c, a)) < 0
        self.w = np.broadcast_to(np.asarray(w, float), self.P.shape[:2]).copy()
        self.ch = {k: np.broadcast_to(np.asarray(v, float), self.P.shape[:2]).copy() for k, v in ch.items()}
        self.rig = np.zeros(self.P.shape[:2] + (4,))
        self.update()

    def update(self):
        self.N = gnormals(self.P, self.flip)
        return self

    def push(self, d):
        """沿法线推起（正为外），只重算动到的行。"""
        d = np.asarray(d, float)
        hit = np.nonzero(np.abs(d).max(1) > 1e-9)[0]
        if not len(hit):
            return self
        a, b = hit[0], hit[-1] + 1
        self.P[a:b] += self.N[a:b] * d[a:b, :, None]
        if self.pole[0] and a == 0: self.P[0] = self.P[0].mean(0)
        if self.pole[1] and b == len(self.P): self.P[-1] = self.P[-1].mean(0)
        self.P[a:b, -1] = self.P[a:b, 0]
        a, b = max(a - 2, 0), min(b + 2, len(self.P))
        self.N[a:b] = gnormals(self.P, self.flip, (a, b))
        return self

    def blurred(self, px):
        P = np.concatenate([self.P[:1]] * 1 + [self.P], 0)[1:]
        Q = ndi.gaussian_filter1d(P[:, :-1], px, axis=1, mode='wrap')
        Q = np.concatenate([Q, Q[:, :1]], 1)
        return ndi.gaussian_filter1d(Q, px, axis=0, mode='nearest')

    def smooth_normals(self, px):
        """低频法线：顶点用它，细节交给法线贴图。"""
        Q = self.N[:, :-1]
        Q = ndi.gaussian_filter1d(ndi.gaussian_filter1d(Q, px, axis=1, mode='wrap'), px, axis=0, mode='nearest')
        Q = np.concatenate([Q, Q[:, :1]], 1)
        if self.pole[0]: Q[0] = Q[0].mean(0)
        if self.pole[1]: Q[-1] = Q[-1].mean(0)
        return Q / np.maximum(np.linalg.norm(Q, axis=-1, keepdims=True), 1e-9)

    def at(self, arr, s, t):
        a = np.asarray(arr, float)
        a = a[..., None] if a.ndim == 2 else a
        return _samples(np.ascontiguousarray(a), np.asarray(s, float).ravel(), np.asarray(t, float).ravel())


# ------------------------------------------------------------------ 鳍的两种摆法
def _ragged(B, amp, seed, a=.15, b=.9):
    """后缘不齐：轻微缺刻和磨损。"""
    if not amp:
        return B
    def TE(r):
        q = B(r)
        z = np.full(len(r), seed * 2.3)
        j = noise(np.stack([q[:, 0], q[:, 1], z], 1), 1.2, seed) + .6 * noise(np.stack([q[:, 0], q[:, 1], z], 1), .45, seed + 1)
        return q + np.array([amp, 0]) * (j * smoothstep(0, a, r) * smoothstep(1, b, r))[:, None]
    return TE


def upright(name, rect, le, te, thick, mat, X0, u, root, up=1, ragged=.06, seed=0, wave=.1, sm=(.01, .006), edge=.035, pole=(False, True), lean=0.):
    """正中直立的鳍（背鳍、臀鳍、尾鳍）。控制点是体轴坐标 (f, y)，单位 % 全长；root=(根部高, 梢部高)。"""
    A, B = path([(-a, b) for a, b in le], sm[0]), _ragged(path([(-a, b) for a, b in te], sm[1]), ragged, seed + 21)
    w, h = dims(rect)
    def cam(R, C, a, b):
        g = np.clip((up * b - root[0]) / (root[1] - root[0]), 0, 1)
        return wave * g ** 1.4 * np.sin(1.1 + seed + 2.2 * C) * (.3 + C) + .05 * noise(np.stack([a, b, 0 * a + seed], -1), 3.5, seed + 7) * g + lean * g * g
    P, R, C = fin_tube(A, B, thick, w, h, lambda a, b, n: np.stack([(X0 + a) * u, b * u, n * u], -1), edge=edge, camber=cam)
    T = Tube(name, P, rect, mat, pole=pole, r=R, c=C)
    y = np.clip((up * (P[..., 1] / u) - root[0]) / (root[1] - root[0]), 0, 1)
    T.rig[..., 1] = y ** 1.15 * (.55 + .45 * C)
    return T


def paired(name, rect, side, origin, le, te, thick, mat, u, dihedral, attack, span, ragged=.08, seed=0, droop=.0065, sm=(.012, .006), edge=.035, camber=.10, extra=None, shape=foil, sweep=0.):
    """成对的胸鳍、腹鳍。鳍平面坐标 (前后 a, 展向 b)，origin 是前缘根部的世界坐标（右侧），dihedral 下垂角（度）。"""
    LE, TE = path(le, sm[0]), _ragged(path(te, sm[1]), ragged, seed + 31)
    w, h = dims(rect)
    di, ao = math.radians(dihedral), math.radians(attack)
    A_ = np.array([math.cos(ao), math.sin(ao), 0]); B_ = np.array([0, -math.sin(di), math.cos(di)])
    B_ -= A_ * (A_ @ B_); B_ /= np.linalg.norm(B_)
    N_ = np.cross(B_, A_); N_ *= np.sign(N_[1] + 1e-9)
    O = np.asarray(origin, float)
    def place(a, b, n):
        off = n - droop * np.maximum(b, 0) ** 2 * np.sign(1)
        if extra is not None:
            a, b, off = extra(a, b, off)
        p = O + (a * u)[..., None] * A_ + (b * u)[..., None] * B_ + (off * u)[..., None] * N_
        p[..., 2] *= side
        return p
    cam = lambda R, C, a, b: camber * np.sin(math.pi * C) + .06 * noise(np.stack([a, b, 0 * a + 9 * side], -1), 3.5, 33 + seed) * R
    P, R, C = fin_tube(LE, TE, thick, w, h, place, edge=edge, camber=cam, shape=shape)
    T = Tube(name, P, rect, mat, pole=(False, True), r=R, c=C)
    rr = np.linspace(0, 1, w + 1)
    T.ch['b'] = LE(rr)[:, 1][:, None] * (1 - C) + TE(rr)[:, 1][:, None] * C
    T.rig[..., 1] = np.clip((T.ch['b'] - .04 * span) / (.96 * span), 0, 1) ** 1.15 * (.6 + .4 * C)
    return T


# ------------------------------------------------------------------ 平滑并集：鳍根圆角
class Field:
    """用高模点云近似的有符号距离。"""

    def __init__(self, tube, step=2, box=None):
        P, N = tube.P[::step, :-1:step], tube.N[::step, :-1:step]
        self.p, self.n = P.reshape(-1, 3), N.reshape(-1, 3)
        if box is not None:
            m = ((self.p > box[0]) & (self.p < box[1])).all(1)
            self.p, self.n = self.p[m], self.n[m]
        self.tree = cKDTree(self.p, balanced_tree=False, compact_nodes=False)
        d = np.linalg.norm(np.diff(P, axis=0), axis=-1)
        self.gap = float(np.percentile(d, 90))

    def __call__(self, p, reach=np.inf):
        d, i = self.tree.query(p, workers=-1, distance_upper_bound=reach)
        ok = np.isfinite(d)
        out = np.full(len(p), reach if np.isfinite(reach) else 1e9)
        q = p[ok] - self.p[i[ok]]
        h = (q * self.n[i[ok]]).sum(1)
        tan2 = np.maximum((q * q).sum(1) - h * h - (self.gap * .8) ** 2, 0)
        out[ok] = np.where(h >= 0, 1, -1) * np.sqrt(h * h + tan2)
        return out


def fuse(A, B, k, eps=.0006, iters=14, step=2):
    """A（身体）与 B（鳍）互相鼓起到平滑并集表面。k(p) → 圆角半径（米）。埋在对方内部的部分权重降到很低。"""
    k = k if callable(k) else (lambda p, _k=k: np.full(len(p), _k))
    bp = B.P.reshape(-1, 3)
    kmax = max(float(k(bp[::7]).max()), 1e-6)
    box = (bp.min(0) - kmax * 4, bp.max(0) + kmax * 4)
    FA, FB = Field(A, step, box), Field(B, step)
    q = B.P.reshape(-1, 3)          # 鳍上每点离身体原表面多远（按圆角半径计），上色时用来过渡
    B.ch['lift'] = np.minimum(B.ch.get('lift', 1e9), (FA(q, kmax * 4) / np.maximum(k(q), kmax * .25)).reshape(B.P.shape[:2]))
    moved = []
    for T, O, sink in ((A, FB, 1.), (B, FA, 1.)):
        p0, n0 = T.P.reshape(-1, 3), T.N.reshape(-1, 3)
        lo, hi = O.p.min(0) - kmax * 1.3, O.p.max(0) + kmax * 1.3
        idx = np.nonzero(((p0 > lo) & (p0 < hi)).all(1))[0]
        d0 = O(p0[idx], kmax * 1.5)
        idx, d0 = idx[d0 < kmax * 1.05], d0[d0 < kmax * 1.05]
        p, n = p0[idx], n0[idx]
        h = np.zeros(len(idx))
        kk = np.maximum(k(p), 1e-6)
        cap = smoothstep(-.5, 0, d0 / kk)           # 已在对方内部的点少动，免得从另一面顶出来
        for _ in range(iters):
            b = O(p + n * h[:, None], kmax * 2)
            f = np.minimum(h, b) - np.maximum(kk - np.abs(h - b), 0) ** 2 / kk * .25
            h = np.clip(h - f, 0, kk * .98 * cap)
            kk = np.maximum(k(p + n * h[:, None]), 1e-6)
        off = h - eps * sink * smoothstep(.18, .45, h / kk)
        moved.append((T, idx, off))
    for T, idx, off in moved:
        d = np.zeros(T.P.shape[0] * T.P.shape[1]); d[idx] = off
        T.push(d.reshape(T.P.shape[:2]))
    FA2, FB2 = Field(A, step, box), Field(B, step)
    for T, O in ((A, FB2), (B, FA2)):
        p = T.P.reshape(-1, 3)
        lo, hi = O.p.min(0), O.p.max(0)
        idx = np.nonzero(((p > lo) & (p < hi)).all(1))[0]
        d = O(p[idx], kmax * 3)
        w, kk = T.w.reshape(-1), np.maximum(k(p[idx]), kmax * .3)
        inside = smoothstep(-.25, -.6, d / kk)                        # 埋得够深才算看不见
        near = smoothstep(1.3, .5, np.abs(d) / kk) * (1 - inside)     # 圆角一带多留些面
        w[idx] = np.maximum(w[idx], 1 + 2.2 * near) * (1 - inside) + 1e-3 * inside
        T.w = w.reshape(T.w.shape)
        T.ch.setdefault('hid', np.zeros(T.w.shape))
        hd = T.ch['hid'].reshape(-1); hd[idx] = np.maximum(hd[idx], inside)
        T.ch['hid'] = hd.reshape(T.w.shape)
    B.rig[..., 1] *= smoothstep(.7, 2.2, B.ch['lift'])          # 圆角范围内不随鳍摆动，接缝不裂
    return A, B


# ------------------------------------------------------------------ 带参数坐标的二次误差减面
@njit(cache=True)
def _pt(P, s, t, o):
    nu, nv = P.shape[0] - 1, P.shape[1] - 1
    x = min(max(s, 0.), 1.) * nu
    i = min(int(x), nu - 1)
    fx = x - i
    y = (t - np.floor(t)) * nv
    j = min(int(y), nv - 1)
    fy = y - j
    for c in range(3):
        o[c] = (P[i, j, c] * (1 - fx) + P[i + 1, j, c] * fx) * (1 - fy) + (P[i, j + 1, c] * (1 - fx) + P[i + 1, j + 1, c] * fx) * fy


@njit(cache=True)
def _err(Q, u, v, p):
    x, y, z = p[0], p[1], p[2]
    a = Q[u] + Q[v]
    return a[0] * x * x + 2 * a[1] * x * y + 2 * a[2] * x * z + 2 * a[3] * x + a[4] * y * y + 2 * a[5] * y * z + 2 * a[6] * y + a[7] * z * z + 2 * a[8] * z + a[9]


@njit(cache=True)
def _best(u, v, S, T, K, Q, P, o):
    """两端与中点里误差最小的落点。返回 (误差, 保留点, 去掉点, s, t)。"""
    if K[u] < K[v]:
        u, v = v, u
    ku, kv = K[u], K[v]
    if ku >= 3:
        if kv >= 3:
            return 1e30, u, v, 0., 0.
        _pt(P, S[u], T[u], o)
        return _err(Q, u, v, o), u, v, S[u], T[u]
    if (ku == 2 and kv == 1):
        return 1e30, u, v, 0., 0.
    if ku != kv:
        _pt(P, S[u], T[u], o)
        return _err(Q, u, v, o), u, v, S[u], T[u]
    be, bs, bt = 1e30, 0., 0.
    for k in range(3):
        f = k * .5
        s, t = S[u] + (S[v] - S[u]) * f, T[u] + (T[v] - T[u]) * f
        _pt(P, s, t, o)
        e = _err(Q, u, v, o)
        if e < be:
            be, bs, bt = e, s, t
    return be, u, v, bs, bt


@njit(cache=True)
def _push(hc, hu, hv, hs, n, c, u, v, s):
    i = n
    while i > 0:
        p = (i - 1) >> 1
        if hc[p] <= c:
            break
        hc[i], hu[i], hv[i], hs[i] = hc[p], hu[p], hv[p], hs[p]
        i = p
    hc[i], hu[i], hv[i], hs[i] = c, u, v, s
    return n + 1


@njit(cache=True)
def _pop(hc, hu, hv, hs, n):
    n -= 1
    c, u, v, s = hc[n], hu[n], hv[n], hs[n]
    i = 0
    while True:
        k = 2 * i + 1
        if k >= n:
            break
        if k + 1 < n and hc[k + 1] < hc[k]:
            k += 1
        if hc[k] >= c:
            break
        hc[i], hu[i], hv[i], hs[i] = hc[k], hu[k], hv[k], hs[k]
        i = k
    hc[i], hu[i], hv[i], hs[i] = c, u, v, s
    return n


@njit(cache=True)
def _parea(f, x, sn, cn, F, C, S, K):
    """面 f 在参数平面里的有向面积；顶点 x 换成 (sn, cn)。极点的 t 取另两角平均。"""
    s0 = np.empty(3); c0 = np.empty(3); pole = -1
    for k in range(3):
        a = F[f, k]
        s0[k], c0[k] = (sn, cn) if a == x else (S[a], C[f, k])
        if K[a] == 4:
            pole = k
    if pole >= 0:
        c0[pole] = .5 * (c0[(pole + 1) % 3] + c0[(pole + 2) % 3])
    return (s0[1] - s0[0]) * (c0[2] - c0[0]) - (s0[2] - s0[0]) * (c0[1] - c0[0])


@njit(cache=True)
def _qem(V, S, T, K, Q, F, C, P, target, maxl, cosmin, sgn):
    n, m = len(S), len(F)
    head = np.full(n, -1, np.int64); tail = np.full(n, -1, np.int64); nxt = np.full(m * 3, -1, np.int64)
    alive = np.ones(m, np.bool_); va = np.ones(n, np.bool_); ver = np.zeros(n, np.int64)
    for c in range(3 * m):
        v = F[c // 3, c % 3]
        if tail[v] < 0:
            head[v] = c
        else:
            nxt[tail[v]] = c
        tail[v] = c
    cap = 24 * n + 1000
    hc = np.empty(cap); hu = np.empty(cap, np.int64); hv = np.empty(cap, np.int64); hs = np.empty(cap, np.int64)
    hn = 0
    o = np.empty(3); p = np.empty(3); a0 = np.empty((3, 3)); a1 = np.empty((3, 3))
    for f in range(m):
        for k in range(3):
            a, b = F[f, k], F[f, (k + 1) % 3]
            if a < b or (K[a] >= 2 and K[b] >= 2):
                e = _best(a, b, S, T, K, Q, P, o)[0]
                if e < 1e29:
                    hn = _push(hc, hu, hv, hs, hn, e, a, b, 0)
    mark = np.zeros(n, np.int64); tick = 0
    nf = m
    while nf > target and hn > 0:
        ec, u, v, st = hc[0], hu[0], hv[0], hs[0]
        hn = _pop(hc, hu, hv, hs, hn)
        if not va[u] or not va[v] or st != ver[u] + ver[v]:
            continue
        e, u, v, sn, tn = _best(u, v, S, T, K, Q, P, o)
        if e > 1e29:
            continue
        _pt(P, sn, tn, p)
        # 邻接条件
        tick += 1
        shared = 0
        c = head[u]
        while c >= 0:
            f = c // 3
            if alive[f]:
                for k in range(3):
                    mark[F[f, k]] = tick
                if F[f, 0] == v or F[f, 1] == v or F[f, 2] == v:
                    shared += 1
            c = nxt[c]
        tick += 1
        common = 0
        c = head[v]
        while c >= 0:
            f = c // 3
            if alive[f]:
                for k in range(3):
                    q = F[f, k]
                    if q != u and q != v and mark[q] == tick - 1:
                        mark[q] = tick
                        common += 1
            c = nxt[c]
        if common != shared or shared == 0:
            continue
        ok = True
        seam = K[u] == 1 or (K[u] == 3 and T[u] == 0)
        for w in (0, 1):
            x = u if w == 0 else v
            c = head[x]
            while c >= 0 and ok:
                f = c // 3
                if alive[f] and not ((F[f, 0] == u or F[f, 1] == u or F[f, 2] == u) and (F[f, 0] == v or F[f, 1] == v or F[f, 2] == v)):
                    lmax = 0.
                    for k in range(3):
                        q = F[f, k]
                        for d in range(3):
                            a0[k, d] = V[q, d]
                            a1[k, d] = p[d] if q == x else V[q, d]
                    n0 = np.cross(a0[1] - a0[0], a0[2] - a0[0]); n1 = np.cross(a1[1] - a1[0], a1[2] - a1[0])
                    l0 = np.sqrt((n0 * n0).sum()); l1 = np.sqrt((n1 * n1).sum())
                    e2 = 0.
                    for k in range(3):
                        g = 0.
                        for d in range(3):
                            g += (a1[k, d] - a1[(k + 1) % 3, d]) ** 2
                        e2 += g
                        lmax = max(lmax, g)
                    if lmax > maxl * maxl or l1 < 1e-16 or (n0 * n1).sum() < cosmin * l0 * l1 or l1 < .035 * e2 and l1 / e2 < .6 * l0 / max(((a0[0] - a0[1]) ** 2).sum() + ((a0[1] - a0[2]) ** 2).sum() + ((a0[2] - a0[0]) ** 2).sum(), 1e-30):
                        ok = False
                    else:
                        cn = tn
                        if K[u] == 4:
                            cn = 0.
                        elif seam:
                            kx = c % 3
                            if K[x] == 1 or K[x] == 3:
                                cn = C[f, kx]
                            else:
                                sm, ct = 0., 0
                                for k in range(3):
                                    if K[F[f, k]] != 4:
                                        sm += C[f, k]; ct += 1
                                cn = 1. if sm / max(ct, 1) > .5 else 0.
                        if _parea(f, x, sn, cn, F, C, S, K) * sgn < 1e-10:
                            ok = False
                c = nxt[c]
        if not ok:
            continue
        # 塌边 v → u
        for w in (0, 1):
            x = u if w == 0 else v
            c = head[x]
            while c >= 0:
                f, kx = c // 3, c % 3
                if alive[f]:
                    if x == v and (F[f, 0] == u or F[f, 1] == u or F[f, 2] == u):
                        alive[f] = False
                        nf -= 1
                    elif x == u and (F[f, 0] == v or F[f, 1] == v or F[f, 2] == v):
                        pass
                    else:
                        cn = tn
                        if seam:
                            if K[x] == 1 or K[x] == 3:
                                cn = C[f, kx]
                            else:
                                sm, ct = 0., 0
                                for k in range(3):
                                    if K[F[f, k]] != 4:
                                        sm += C[f, k]; ct += 1
                                cn = 1. if sm / max(ct, 1) > .5 else 0.
                        C[f, kx] = cn
                        F[f, kx] = u
                c = nxt[c]
        nxt[tail[u]] = head[v]
        tail[u] = tail[v]
        va[v] = False
        S[u], T[u] = sn, tn
        for d in range(3):
            V[u, d] = p[d]
        for d in range(10):
            Q[u, d] += Q[v, d]
        ver[u] += 1
        # 清掉死面，重排 u 的边
        prev = -1
        c = head[u]
        while c >= 0:
            nx = nxt[c]
            if not alive[c // 3]:
                if prev < 0:
                    head[u] = nx
                else:
                    nxt[prev] = nx
                if tail[u] == c:
                    tail[u] = prev
            else:
                prev = c
            c = nx
        tick += 1
        c = head[u]
        while c >= 0:
            f = c // 3
            for k in range(3):
                q = F[f, k]
                if q != u and mark[q] != tick:
                    mark[q] = tick
                    e = _best(u, q, S, T, K, Q, P, o)[0]
                    if e < 1e29 and hn < cap - 2:
                        hn = _push(hc, hu, hv, hs, hn, e, u, q, ver[u] + ver[q])
            c = nxt[c]
    return alive


class NGeo(Geo):
    """自带顶点法线的网格（取自高模），导出时直接用。"""
    nn = None
    part = None

    def normals(self):
        return super().normals() if self.nn is None else self.nn

    def copy(self):
        g = NGeo(self.v.copy(), self.f.copy(), None if self.uv is None else self.uv.copy(), self.rig.copy(), self.mat.copy())
        g.nn = None if self.nn is None else self.nn.copy()
        return g


def ngeo(v, f, uv, rig, mat, nn):
    g = NGeo(v, f, uv, rig, mat)
    g.nn = nn
    return g


def njoin(*gs):
    gs = [g for g in gs if g is not None and len(g.f)]
    g = join(*gs)
    q = NGeo(g.v, g.f, g.uv, g.rig, g.mat)
    q.nn = np.concatenate([a.normals() for a in gs])
    return q


def _quadrics(V, F, W, reg):
    a, b, c = (V[F[:, k]] for k in range(3))
    n = np.cross(b - a, c - a)
    l = np.linalg.norm(n, axis=1)
    n = n / np.maximum(l, 1e-20)[:, None]
    d = -(n * a).sum(1)
    w = l * .5 * W[F].mean(1) / 3
    x, y, z = n.T
    q = np.stack([x * x, x * y, x * z, x * d, y * y, y * z, y * d, z * z, z * d, d * d], 1) * w[:, None]
    Q = np.zeros((len(V), 10))
    ww = np.zeros(len(V))
    for k in range(3):
        np.add.at(Q, F[:, k], q)
        np.add.at(ww, F[:, k], w)
    vx, vy, vz = V.T
    o, e = np.zeros(len(V)), np.ones(len(V))
    Q += np.stack([e, o, o, -vx, e, o, -vy, e, -vz, (V * V).sum(1)], 1) * (ww * reg)[:, None]
    return Q


def simplify(T, targets, si=None, tj=None, reg=3e-4, maxl=(9, 9, 9), blur=(3, 7, 12), cosmin=.25):
    """高模 → 逐级减面。si/tj 是初始取样的参数位置（缺省隔几行取一行）。返回各级 NGeo。"""
    nu, nv = T.P.shape[0] - 1, T.P.shape[1] - 1
    si = np.linspace(0, 1, min(nu, 600) + 1) if si is None else np.asarray(si, float)
    tj = np.linspace(0, 1, min(nv, 300) + 1)[:-1] if tj is None else np.asarray(tj, float)
    ni, nj = len(si), len(tj)
    ids = np.full((ni, nj + 1), -1)
    S, Tt, K = [], [], []
    for i in range(ni):
        if (i == 0 and T.pole[0]) or (i == ni - 1 and T.pole[1]):
            ids[i] = len(S); S.append(si[i]); Tt.append(.25); K.append(4)
            continue
        k0 = len(S)
        ids[i, :nj] = np.arange(k0, k0 + nj); ids[i, nj] = k0
        S += [si[i]] * nj; Tt += tj.tolist()
        ring = i in (0, ni - 1)
        K += [3 if ring else 1] + [2 if ring else 0] * (nj - 1)
    S, Tt, K = np.array(S), np.array(Tt), np.array(K, np.int64)
    I, J = np.meshgrid(np.arange(ni - 1), np.arange(nj), indexing='ij'); I, J = I.ravel(), J.ravel()
    tc = np.r_[tj, 1.]
    q = [(I, J), (I + 1, J), (I + 1, J + 1), (I, J + 1)]
    V = T.at(T.P, S, Tt)
    vid = [ids[a, b] for a, b in q]
    alt = np.linalg.norm(V[vid[0]] - V[vid[2]], axis=1) <= np.linalg.norm(V[vid[1]] - V[vid[3]], axis=1)
    F, C = [], []
    for m, tri in ((alt, (0, 1, 2)), (alt, (0, 2, 3)), (~alt, (0, 1, 3)), (~alt, (1, 2, 3))):
        F.append(np.stack([vid[k][m] for k in tri], 1)); C.append(np.stack([tc[q[k][1][m]] for k in tri], 1))
    F, C = np.concatenate(F), np.concatenate(C)
    good = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])
    F, C = F[good], C[good]
    # 初始三角形的绕向：参数平面 (s,t) 正向，与外法线一致则不翻
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    vn = T.at(T.N, S, Tt)
    turn = np.einsum('ij,ij->', fn, vn[F].mean(1)) < 0
    W = np.maximum(T.at(T.w, S, Tt)[:, 0], 1e-4)
    sgn = 1.
    if turn:
        F, C = F[:, ::-1].copy(), C[:, ::-1].copy()
        sgn = -1.
    Q = _quadrics(V, F, W, reg)
    out = []
    Pc = np.ascontiguousarray(T.P)
    x0, y0, w, h = T.rect
    for lv, target in enumerate(targets):
        if len(F) > target:
            al = _qem(V, S, Tt, K, Q, F, C, Pc, int(target), maxl[lv] if np.ndim(maxl) else maxl, cosmin if lv < 2 else .05, sgn)
            F, C = F[al], C[al]
            used, inv = np.unique(F, return_inverse=True)
            F = inv.reshape(-1, 3)
            V, S, Tt, K, Q = V[used], S[used], Tt[used], K[used], Q[used]
        Ck = C.copy()
        pl = K[F] == 4
        for k in range(3):
            m = pl[:, k]
            Ck[m, k] = .5 * (C[m, (k + 1) % 3] + C[m, (k + 2) % 3])
        uv = np.stack([(x0 + S[F] * w) / SZ, (y0 + Ck * h) / SZ], -1)
        nn = T.at(T.smooth_normals(blur[lv]), S, Tt)
        nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
        g = ngeo(V.copy(), F.copy(), uv, T.at(T.rig, S, Tt), T.mat, nn)
        g.st = (S.copy(), Tt.copy())
        out.append(g)
    return out


# ------------------------------------------------------------------ 眼窝
def socket(T, i, u, r1, r2, side, fwd=(1, .04, 0), depth=.30, rim=.03, brow=.085, sag=.03, sink=.035, pw=(1.85, 2.1)):
    """在高模顶点 i 处压出眼窝、眼睑，返回眼球的坐标架 (中心, 前, 上, 外, 侧)。尺寸单位 % 全长。"""
    c, n = T.P[i].copy(), T.N[i].copy()
    e1 = np.asarray(fwd, float); e1 = e1 - n * (e1 @ n); e1 /= np.linalg.norm(e1)
    e2 = np.cross(n, e1); e2 *= np.sign(e2[1])
    q = T.P - c
    a, b = (q @ e1) / (r1 * u), (q @ e2) / (r2 * u)
    near = np.linalg.norm(q, axis=-1) < 5 * max(r1, r2) * u
    r = np.where(near & ((T.N @ n) > -.2), (np.abs(a) ** pw[0] + np.abs(b) ** pw[1] + .10 * np.minimum(np.abs(a), 3) ** 6) ** .5, 9)
    ring = float(np.median((q @ n)[np.abs(r - 1.02) < .04]))
    lid = -depth * smoothstep(1.05, .93, r) + rim * gauss(r - 1.13, .12) + brow * smoothstep(2.1, 1.1, r) * smoothstep(-.1, 1, b) - sag * gauss(np.hypot(a + .1, b + 1.25), .55)
    T.push(lid * near * u)
    T.ch.setdefault('eye', np.full(r.shape, 9.)); T.ch['eye'] = np.minimum(T.ch['eye'], r)
    return c + n * (ring - sink * u), e1, e2, n, side


# ------------------------------------------------------------------ 眼睛：平面展开的球冠
class Eye:
    """眼球冠。c 中心、e1 前向、e2 上向、e3 朝外；r1、r2 半轴，dome 鼓起高度。贴图是正方形平面投影。"""

    def __init__(self, name, c, e1, e2, e3, r1, r2, dome, rect, mat, rig, span=1.25, sink=.0):
        self.name, self.rect, self.mat, self.rigv, self.span = name, rect, mat, np.asarray(rig, float), span
        self.c, self.e1, self.e2, self.e3 = (np.asarray(q, float) for q in (c, e1, e2, e3))
        self.r1, self.r2, self.dome, self.sink = r1, r2, dome, sink

    def point(self, a, b):
        """a、b 以半轴为单位。"""
        q = np.maximum(1 - (a * a + b * b) / (self.span ** 2 * 1.02), 0)
        h = self.dome * (np.sqrt(q) - math.sqrt(1 - 1 / (self.span ** 2 * 1.02))) / (1 - math.sqrt(1 - 1 / (self.span ** 2 * 1.02))) - self.sink
        return self.c + self.e1 * (a * self.r1)[..., None] + self.e2 * (b * self.r2)[..., None] + self.e3 * h[..., None]

    def normal(self, a, b, d=1e-3):
        u = self.point(a + d, b) - self.point(a - d, b)
        v = self.point(a, b + d) - self.point(a, b - d)
        n = np.cross(u, v)
        n *= np.sign((n * self.e3).sum(-1, keepdims=True) + 1e-12)
        return n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-12)

    def geo(self, n, rings):
        k = np.linspace(0, 1, rings + 1)[1:] ** .9 * self.span * .97
        th = np.arange(n) / n * tau
        a = np.r_[0, (k[:, None] * np.cos(th)).ravel()]; b = np.r_[0, (k[:, None] * np.sin(th)).ravel()]
        f = [[0, 1 + i, 1 + (i + 1) % n] for i in range(n)]
        for j in range(rings - 1):
            p, q = 1 + j * n, 1 + (j + 1) * n
            for i in range(n):
                i1 = (i + 1) % n
                f += [[p + i, q + i, q + i1], [p + i, q + i1, p + i1]]
        f = np.array(f)
        v, nn = self.point(a, b), self.normal(a, b)
        fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        if (fn * nn[f[:, 0]]).sum() < 0:
            f = f[:, ::-1]
        x0, y0, w, h = self.rect
        uv = np.stack([(x0 + (a / self.span * .5 + .5) * w) / SZ, (y0 + (b / self.span * .5 + .5) * h) / SZ], -1)
        return ngeo(v, f, uv[f], np.broadcast_to(self.rigv, (len(v), 4)).copy(), self.mat, nn)


# ------------------------------------------------------------------ 烘焙
def bake_atlas(parts, lod0, res, paint, micro=None, nres=None, pad=5, bump=1., blur=1.5):
    """逐块在贴图像素上取高模的位置、法线与通道，上色并把高模法线转进 LOD0 的切线空间。
    paint(part, d) → (线性色 (k,3), 粗糙度)；micro(part, d) → 起伏（米）。d 含 P N s t rig 与自定通道。"""
    col, rgh = np.zeros((res, res, 3)), np.zeros((res, res))
    nhi, tx, base = np.zeros((res, res, 3)), np.zeros((res, res, 3)), np.zeros((res, res, 3))
    tsgn, own = np.ones((res, res)), np.zeros((res, res), np.int8)
    for T in parts:
        x0, y0, w, h = (q * res // SZ for q in T.rect)
        X, Y = np.arange(max(x0 - pad, 0), min(x0 + w + pad, res)), np.arange(max(y0 - pad, 0), min(y0 + h + pad, res))
        gy, gx = np.meshgrid(Y, X, indexing='ij')
        sh = gx.shape
        s, t = (gx + .5 - x0) / w, (gy + .5 - y0) / h
        core = (gx >= x0) & (gx < x0 + w) & (gy >= y0) & (gy < y0 + h)
        if isinstance(T, Eye):
            a, b = (s * 2 - 1) * T.span, (t * 2 - 1) * T.span
            P, N = T.point(a, b), T.normal(a, b)
            d = dict(P=P.reshape(-1, 3), N=N.reshape(-1, 3), s=s.ravel(), t=t.ravel(), a=a.ravel(), b=b.ravel(), rig=np.broadcast_to(T.rigv, (a.size, 4)))
            Nb = N
        else:
            sc = np.clip(s, 0, 1)
            P = T.at(T.P, sc, t).reshape(sh + (3,)); N = T.at(T.N, sc, t).reshape(sh + (3,))
            N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
            Nb = T.at(T.smooth_normals(blur), sc, t).reshape(sh + (3,))
            Nb /= np.maximum(np.linalg.norm(Nb, axis=-1, keepdims=True), 1e-9)
            d = dict(P=P.reshape(-1, 3), N=N.reshape(-1, 3), s=sc.ravel(), t=(t % 1).ravel(), rig=T.at(T.rig, sc, t))
            for k, v in T.ch.items():
                d[k] = T.at(v, sc, t)[:, 0]
        d['shape'] = sh
        r = paint(T, d)
        c, q = r if isinstance(r, tuple) else (r, .5)
        g0, g1 = np.gradient(P, axis=1), np.gradient(P, axis=0)
        H = N
        if micro is not None:
            hh = np.asarray(micro(T, d), float).reshape(sh) * bump
            hx, hy = np.gradient(hh, axis=1), np.gradient(hh, axis=0)
            E, F_, G = (g0 * g0).sum(-1), (g0 * g1).sum(-1), (g1 * g1).sum(-1)
            det = E * G - F_ * F_
            ok = det > 1e-3 * E * G + 1e-24
            det = np.where(ok, det, 1)
            gr = ((G * hx - F_ * hy) / det)[..., None] * g0 + ((E * hy - F_ * hx) / det)[..., None] * g1
            gl = np.linalg.norm(gr, axis=-1, keepdims=True)
            gr = gr * np.minimum(1, 1.2 / np.maximum(gl, 1e-9)) * ok[..., None]
            H = N - gr
            H /= np.maximum(np.linalg.norm(H, axis=-1, keepdims=True), 1e-9)
        put = core | (own[Y[0]:Y[-1] + 1, X[0]:X[-1] + 1] == 0)
        sl = (slice(Y[0], Y[-1] + 1), slice(X[0], X[-1] + 1))
        for A, B in ((col, np.asarray(c).reshape(sh + (3,))), (rgh, np.broadcast_to(np.asarray(q, float).reshape(-1) if np.ndim(q) else np.full(s.size, q), (s.size,)).reshape(sh)), (nhi, H), (tx, g0), (base, Nb), (tsgn, np.where((np.cross(g0, g1) * Nb).sum(-1) >= 0, 1., -1.))):
            A[sl][put] = B[put]
        own[sl][put] = np.where(core[put], 2, 1)
    # LOD0 插值法线
    tri = np.full((res, res), -1, np.int64); bary = np.zeros((res, res, 3))
    _raster(lod0.uv.astype(float), res, tri, bary)
    hit = tri != -1
    k = np.where(tri[hit] < -1, -2 - tri[hit], tri[hit])
    nl = base.copy()
    nl[hit] = np.einsum('kij,ki->kj', lod0.normals()[lod0.f[k]], bary[hit])
    nl /= np.maximum(np.linalg.norm(nl, axis=-1, keepdims=True), 1e-9)
    Tx = tx - nl * (tx * nl).sum(-1, keepdims=True)
    l = np.linalg.norm(Tx, axis=-1, keepdims=True)
    Tx = Tx / np.maximum(l, 1e-15)
    By = np.cross(nl, Tx) * tsgn[..., None]
    nt = np.stack([(nhi * Tx).sum(-1), (nhi * By).sum(-1), np.maximum((nhi * nl).sum(-1), .08)], -1)
    nt[(l[..., 0] < 1e-13) | (own == 0)] = (0, 0, 1)
    nt /= np.linalg.norm(nt, axis=-1, keepdims=True)
    near = ndi.distance_transform_edt(own == 0, return_distances=False, return_indices=True)
    col, rgh, nt = col[tuple(near)], rgh[tuple(near)], nt[tuple(near)]
    if nres and nres < res:
        f = res // nres
        nt = nt.reshape(nres, f, nres, f, 3).mean((1, 3))
        nt /= np.linalg.norm(nt, axis=-1, keepdims=True)
    up = lambda a: a[::-1]
    if nres and nres < res:
        f = res // nres
        rgh = rgh.reshape(nres, f, nres, f).mean((1, 3))
    return dict(color=(srgb(up(col)) * 255 + .5).astype(np.uint8), normal=((up(nt) * .5 + .5) * 255 + .5).astype(np.uint8), rough=(np.clip(up(rgh), 0, 1) * 255 + .5).astype(np.uint8))


# ------------------------------------------------------------------ 摄影棚
def shoot(name, g, tex=None, views=((0, 0),), size=(960, 540), samples=40, cols=2, bg='#5b7a84', color='#8f8b84', sun=3.0, fill=1.15, ortho=False, flat=False, tint=None):
    """views：(方位, 仰角[, 放大, (看向点)])。方位 0 从 +Z 看侧面，90 看正脸。tex 为空时用素色泥模。"""
    import mathutils
    from mathutils import Vector
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    if not bpy.context.preferences.addons.get('cycles'):
        bpy.ops.preferences.addon_enable(module='cycles')
    pr = bpy.context.preferences.addons['cycles'].preferences
    try:
        pr.compute_device_type = 'OPTIX'; pr.get_devices()
        for d in pr.devices:
            d.use = d.type == 'OPTIX'
        sc.cycles.device = 'GPU'
    except Exception as e:
        print('GPU 不可用', e)
    sc.cycles.samples, sc.cycles.use_denoising = samples, True
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    bgn = w.node_tree.nodes['Background']
    bgn.inputs[0].default_value = (*rgb(bg), 1); bgn.inputs[1].default_value = fill
    o = to_object(g, name)
    if getattr(g, 'nn', None) is not None:
        o.data.normals_split_custom_set_from_vertices(g.nn.tolist())
    o.data.transform(mathutils.Matrix.Rotation(math.pi / 2, 4, 'X'))
    if getattr(g, 'nn', None) is not None:
        q = np.stack([g.nn[:, 0], -g.nn[:, 2], g.nn[:, 1]], 1)
        o.data.normals_split_custom_set_from_vertices(q.tolist())
    m = bpy.data.materials.new('m'); m.use_nodes = True
    nt, bs = m.node_tree, m.node_tree.nodes['Principled BSDF']
    bs.inputs['Roughness'].default_value = .5
    tmp = pathlib.Path(tempfile.mkdtemp())
    if tex is None:
        bs.inputs['Base Color'].default_value = (*rgb(color), 1)
    else:
        def image(key, linear):
            Image.fromarray(np.asarray(tex[key])).save(tmp / f'{key}.png')
            n = nt.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(str(tmp / f'{key}.png'))
            if linear:
                n.image.colorspace_settings.name = 'Non-Color'
            return n
        src = image('color', False).outputs['Color']
        if tint is not None:
            at = o.data.attributes.new('tint', 'FLOAT_COLOR', 'POINT')
            q = np.asarray(tint, np.float32).copy(); q[:, :3] *= q[:, 3:]; q[:, 3] = 1
            at.data.foreach_set('color', q.reshape(-1))
            a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'tint'
            mx = nt.nodes.new('ShaderNodeMixRGB'); mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
            nt.links.new(src, mx.inputs[1]); nt.links.new(a.outputs['Color'], mx.inputs[2]); src = mx.outputs['Color']
        if flat:
            em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(src, em.inputs['Color']); nt.links.new(em.outputs[0], nt.nodes['Material Output'].inputs['Surface'])
        nt.links.new(src, bs.inputs['Base Color'])
        nt.links.new(image('rough', True).outputs['Color'], bs.inputs['Roughness'])
        nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(image('normal', True).outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
    o.data.materials.clear(); o.data.materials.append(m)
    o.data.polygons.foreach_set('material_index', np.zeros(len(o.data.polygons), np.int32))
    lo, hi = g.v.min(0), g.v.max(0)
    ctr, rad = (lo + hi) / 2, np.linalg.norm(hi - lo) / 2
    ctr = Vector((ctr[0], -ctr[2], ctr[1]))
    for e, d, s, c in ((sun, (-.15, -.55, 1), 1.6, (1, .98, .93)), (sun * .3, (.9, .7, .15), 3, (.65, .85, 1)), (sun * .16, (.1, -1, -.5), 3, (.7, .88, .9))):
        l = bpy.data.lights.new('k', 'AREA'); l.energy = e * 60 * rad * rad; l.size = s * rad; l.color = c
        q = bpy.data.objects.new('k', l); sc.collection.objects.link(q)
        q.location = ctr + Vector(d).normalized() * rad * 4
        q.rotation_euler = (ctr - q.location).to_track_quat('-Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    cam.lens = 60; cam.clip_start = rad * .004; cam.clip_end = rad * 60
    if ortho:
        cam.type = 'ORTHO'
    shots = []
    for i, view in enumerate(views):
        a, e = math.radians(view[0] - 90), math.radians(view[1])
        zoom = view[2] if len(view) > 2 else 1
        at = Vector((view[3][0], -view[3][2], view[3][1])) if len(view) > 3 else ctr
        fit = 2 * rad * 1.02 / zoom
        dirv = Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)))
        if ortho:
            cam.ortho_scale = fit; co.location = at + dirv * rad * 4
        else:
            co.location = at + dirv * max(fit / (36 / 60), rad * .05)
        up = 'Y'
        co.rotation_euler = (at - co.location).to_track_quat('-Z', up).to_euler()
        sc.render.filepath = str(tmp / f'v{i}.png')
        bpy.ops.render.render(write_still=True)
        shots.append(Image.open(tmp / f'v{i}.png').convert('RGB'))
    cols = min(cols, len(shots))
    W, H = size
    sheet = Image.new('RGB', (W * cols, H * ((len(shots) + cols - 1) // cols)))
    for i, s in enumerate(shots):
        sheet.paste(s, (W * (i % cols), H * (i // cols)))
    PREVIEW.mkdir(parents=True, exist_ok=True)
    sheet.save(PREVIEW / f'{name}.png')
    print('预览', PREVIEW / f'{name}.png')


def clay_mesh(tubes, step=3):
    """高模抽稀后的素模，只看形体。"""
    out = []
    for T in tubes:
        if isinstance(T, Eye):
            out.append(T.geo(28, 8)); continue
        P, N = T.P[::step], T.N[::step]
        if (len(T.P) - 1) % step:
            P, N = np.concatenate([P, T.P[-1:]]), np.concatenate([N, T.N[-1:]])
        P, N = P[:, :-1:step], N[:, :-1:step]
        g = grid(P, closed_v=True)
        g = ngeo(g.v, g.f, g.uv, None, T.mat, N.reshape(-1, 3))
        fn = np.cross(g.v[g.f[:, 1]] - g.v[g.f[:, 0]], g.v[g.f[:, 2]] - g.v[g.f[:, 0]])
        if (fn * g.nn[g.f[:, 0]]).sum() < 0:
            g.f = g.f[:, ::-1]; g.uv = g.uv[:, ::-1]
        out.append(g)
    return njoin(*out)


def load_model(name):
    """按引擎的读法取回导出的模型，用来核对成品。"""
    doc = json.loads((MODELS / f'{name}.json').read_text(encoding='utf8'))
    raw = (MODELS / f'{name}.bin').read_bytes()
    lo, span = np.array(doc['lo']), np.array(doc['span'])
    out = []
    for r in doc['lods']:
        at, n = r['at'], r['nv']
        get = lambda k, t, w: np.frombuffer(raw, t, n * w, at[k]).reshape(n, w)
        v = get('pos', '<u2', 4)[:, :3] / 65535 * span + lo
        nn = get('nor', np.int8, 4)[:, :3] / 127.
        f = np.frombuffer(raw, '<u4' if r['big'] else '<u2', r['ni'], at['idx']).reshape(-1, 3).astype(np.int64)
        g = ngeo(v, f, (get('uv', '<u2', 2) / 65535)[f], get('rig', np.uint8, 4) / 255, 0, nn / np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-6))
        g.tint = get('col', np.uint8, 4) / 255
        out.append(g)
    img = lambda k: np.asarray(Image.open(MODELS / doc['tex'][k]).convert('L' if k == 'r' else 'RGB'))
    return out, dict(color=img('c'), normal=img('n'), rough=img('r')), doc


def rig_tex(g, res=64):
    """把 rig 当颜色看：红=体轴，绿=鳍缘，蓝=部位编号。用顶点色渲染。"""
    q = np.ones((len(g.v), 4))
    q[:, 0], q[:, 1], q[:, 2] = g.rig[:, 0], g.rig[:, 1], g.rig[:, 2] * 255 / 9
    white = np.full((res, res, 3), 255, np.uint8)
    return dict(color=white, normal=np.broadcast_to(np.array([128, 128, 255], np.uint8), (res, res, 3)).copy(), rough=np.full((res, res), 200, np.uint8)), q


def review(name, lods, tex, sets, keys, tints=None):
    """按名字渲染几组视图；lod 并排三级，rig 渲部位色。"""
    for k in keys:
        if k == 'lod':
            w = np.ptp(lods[0].v, 0)
            gs = []
            for i, g in enumerate(lods):
                h = g.copy(); h.v = h.v - np.array([0, i * w[1] * 1.12, 0]); gs.append(h)
            shoot(name + '_lod', njoin(*gs), tex, views=((0, 0, 1.25),), size=(1100, 1300), ortho=True)
        elif k == 'rig':
            t, q = rig_tex(lods[0])
            shoot(name + '_rig', lods[0], t, views=((0, 0), (0, 89.9), (40, 25), (140, -25)), size=(900, 480), tint=q)
        else:
            shoot(name + '_' + k, lods[0], tex, tint=None if tints is None else tints[0], **sets[k])


def run_model(name, build, meshes, paint, micro, sets, meta, patch=None):
    """统一入口：建高模 → 减面 → 烘焙 → 导出 → 预览。命令行：[clay|fast|view] [视图名…]"""
    if VIEW:
        lods, tex, doc = load_model(name)
        return review(name, lods, tex, sets, SHOTS or ['all', 'head'])
    parts, span = build(); tick('高模')
    if CLAY:
        g = clay_mesh(parts, 1)
        for k in SHOTS or ['all', 'head']:
            shoot(f'{name}_clay_{k}', g, None, **sets[k])
        return
    lods = meshes(parts, span); tick('减面')
    extra = [] if patch is None else [patch[0]]
    pt = lambda T, d: patch[1](d) if extra and T is extra[0] else paint(T, d)
    mi = lambda T, d: np.zeros(len(d['P'])) if extra and T is extra[0] else micro(T, d)
    tex = bake_atlas(parts + extra, lods[0], 1024 if FAST else SZ, pt, mi, nres=1024); tick('贴图')
    audit(name, lods)
    if EXPORT:
        export(name, lods, tex, **meta(parts, span))
    review(name, lods, tex, sets, SHOTS)
    tick('完')


# ------------------------------------------------------------------ 检查
def audit(name, lods):
    for k, g in enumerate(lods):
        a, b, c = (g.v[g.f[:, i]] for i in range(3))
        fn = np.cross(b - a, c - a)
        area = np.linalg.norm(fn, axis=1) * .5
        dot = (fn * g.normals()[g.f].mean(1)).sum(1)
        uva = np.abs(np.cross(g.uv[:, 1] - g.uv[:, 0], g.uv[:, 2] - g.uv[:, 0]))
        print(f'  LOD{k}: 面 {g.tris} 点 {len(g.v)} NaN {int(np.isnan(g.v).any() or np.isnan(g.uv).any() or np.isnan(g.normals()).any())} '
              f'零面积 {int((area < 1e-12).sum())} 反向 {(dot < 0).mean() * 100:.2f}% UV越界 {int(((g.uv < 0) | (g.uv > 1)).any())} 零UV {int((uva < 1e-12).sum())} '
              f'rig {g.rig.min(0).round(3).tolist()}~{g.rig.max(0).round(3).tolist()} 部位 {sorted(set(np.round(g.rig[:, 2] * 255).astype(int).tolist()))}')
