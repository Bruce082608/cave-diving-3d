"""帕劳海沟上缘的巨龟遗骨，全长 26 m。按古巨龟（Archelon）的骨架：背甲只剩中脊、七对宽肋和一圈缘板，肋间空隙 1.2–1.6 m，人能游进去；
头骨 3.6 m，喙尖下钩，眼眶深；前肢指骨散开。骨头按安放处的海床起伏逐块落底（见 RELIEF），埋深约 1 m。
贴图是一张可循环的风化骨面加四小块（海绵、死珊瑚、骨松质、淤泥），每个三角形按周期平移到图内；大尺度的染色写在 tint。"""
from _giants import *
from scipy.interpolate import RegularGridInterpolator

rng = np.random.default_rng(905)
LEN = 26.
# 安放处（48_sea_bones.js：130, 905，转 .62）相对模型原点的海床高，厘米；行 z、列 x，-16..16 每 2 m
RELIEF = np.array([
    [167, 161, 157, 156, 192, 210, 222, 218, 227, 239, 245, 252, 254, 259, 265, 279, 299],
    [153, 143, 138, 142, 154, 169, 178, 183, 189, 197, 204, 213, 221, 232, 249, 270, 296],
    [141, 130, 124, 125, 132, 142, 149, 153, 157, 160, 167, 177, 192, 211, 233, 259, 289],
    [133, 120, 112, 111, 115, 121, 124, 125, 125, 126, 132, 146, 165, 188, 215, 243, 275],
    [128, 114, 105, 100, 101, 102, 103, 100, 95, 94, 100, 115, 138, 165, 193, 221, 252],
    [129, 113, 101, 93, 90, 87, 83, 77, 70, 67, 72, 89, 113, 140, 167, 194, 223],
    [134, 116, 103, 92, 84, 77, 69, 61, 51, 47, 52, 66, 90, 116, 141, 165, 192],
    [143, 125, 109, 96, 83, 73, 61, 50, 40, 34, 36, 48, 69, 92, 116, 139, 163],
    [154, 137, 120, 104, 88, 73, 59, 46, 35, 28, 28, 36, 52, 72, 94, 118, 143],
    [165, 148, 131, 112, 94, 76, 60, 47, 36, 29, 25, 30, 40, 58, 79, 104, 130],
    [174, 157, 139, 120, 99, 80, 63, 50, 40, 33, 28, 29, 35, 48, 69, 95, 123],
    [184, 165, 145, 124, 102, 82, 66, 54, 46, 38, 33, 30, 32, 42, 62, 89, 119],
    [196, 172, 149, 126, 103, 83, 68, 56, 48, 42, 36, 30, 30, 37, 55, 82, 114],
    [209, 181, 153, 128, 104, 84, 68, 57, 48, 41, 35, 29, 27, 33, 49, 76, 107],
    [225, 190, 158, 131, 107, 85, 68, 55, 45, 37, 31, 27, 26, 33, 47, 72, 103],
    [242, 201, 165, 135, 110, 88, 68, 52, 40, 32, 28, 28, 30, 37, 51, 74, 103],
    [262, 212, 174, 142, 115, 91, 69, 51, 37, 32, 30, 33, 40, 50, 66, 85, 111]]) / 100.
_g = np.arange(-16, 17, 2.)
_rel = RegularGridInterpolator((_g, _g), RELIEF, bounds_error=False, fill_value=None)
bed = lambda x, z: _rel(np.stack(np.broadcast_arrays(np.clip(z, -16, 16), np.clip(x, -16, 16)), -1))

# ------------------------------------------------------------------ 体素
class Vol:
    def __init__(s, lo, hi, step):
        s.lo, s.step = np.asarray(lo, float), step
        s.n = np.ceil((np.asarray(hi, float) - s.lo) / step).astype(int) + 1
        s.v = np.full(s.n, 9., np.float32)
    def box(s, lo, hi):
        a = np.clip(np.floor((np.asarray(lo) - s.lo) / s.step).astype(int), 0, s.n - 1); b = np.clip(np.ceil((np.asarray(hi) - s.lo) / s.step).astype(int) + 1, a + 1, s.n)
        ax = [s.lo[k] + np.arange(a[k], b[k]) * s.step for k in range(3)]
        return tuple(slice(a[k], b[k]) for k in range(3)), np.stack(np.meshgrid(*ax, indexing='ij'), -1)
    def add(s, fn, lo=None, hi=None, k=0.):
        q, P = s.box(s.lo if lo is None else lo, s.lo + s.n * s.step if hi is None else hi)
        d = fn(P); s.v[q] = smin(s.v[q], d, k) if k else np.minimum(s.v[q], d)
        return s
    def cut(s, fn, lo=None, hi=None, k=.04):
        q, P = s.box(s.lo if lo is None else lo, s.lo + s.n * s.step if hi is None else hi)
        s.v[q] = smax(s.v[q], -fn(P), k)
        return s
    def line(s, L, k=0.):
        m = max(L.W.max(), L.H.max()) + max(k, .1) + s.step * 2
        return s.add(L.sd, L.p.min(0) - m, L.p.max(0) + m, k)
    def mesh(s, smooth=2):
        v = np.pad(s.v, 1, constant_values=9.)
        p, f, _, _ = measure.marching_cubes(v, 0, spacing=(s.step,) * 3)
        g = Geo(p + s.lo - s.step, f)
        a, b, c = (g.v[g.f[:, i]] for i in range(3))
        if np.einsum('ij,ij->', a, np.cross(b, c)) < 0:
            g.f = g.f[:, ::-1]
        return g.smoothed(smooth)

class Line:
    """骨的中心线：T 走向，A 宽的方向，B 厚的方向（朝外）；W、H 半宽半厚按弧长分数给。"""
    def __init__(s, pts, W, H, across=(1, 0, 0), out=(0, 1, 0), ds=.05, rnd=.85, jag=(0, 0), wob=.12, seed=0):
        pts = np.asarray(pts, float); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
        n = max(int(L[-1] / ds), 6); u = np.linspace(0, 1, n)
        s.p = np.stack([(CubicSpline if len(pts) > 2 else (lambda a, b: (lambda q: np.interp(q, a, b))))(L / L[-1], pts[:, k])(u) for k in range(3)], 1)
        s.T = unit(np.gradient(s.p, axis=0))
        a = np.broadcast_to(np.asarray(across, float), s.p.shape); s.A = unit(a - s.T * (a * s.T).sum(1, keepdims=True))
        s.B = np.cross(s.A, s.T); o = np.broadcast_to(np.asarray(out, float), s.p.shape); s.B *= np.sign((s.B * o).sum(1))[:, None] + 1e-9; s.B = unit(s.B)
        f = lambda w: w(u) if callable(w) else np.interp(u, np.linspace(0, 1, len(np.atleast_1d(w))), np.atleast_1d(w))
        s.L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(s.p, axis=0), axis=1))]
        nz = lambda q: noise(np.stack([s.L / q, s.L * 0 + seed * 3.7, s.L * 0], -1), 1., 11 + seed)
        s.W, s.H = f(W) * (1 + wob * nz(.55) + .5 * wob * nz(.18)), f(H) * (1 + .6 * wob * nz(.4))
        s.rnd, s.jag, s.seed, s.tree = rnd, jag, seed, cKDTree(s.p)
    def local(s, P):
        q = P.reshape(-1, 3); _, i = s.tree.query(q, workers=-1); d = q - s.p[i]
        return i, (d * s.A[i]).sum(1), (d * s.B[i]).sum(1), (d * s.T[i]).sum(1)
    def sd(s, P):
        i, a, b, t = s.local(P); W, H = s.W[i], s.H[i]
        r = s.rnd * np.minimum(W, H); qa, qb = np.abs(a) - W + r, np.abs(b) - H + r
        d = np.hypot(np.maximum(qa, 0), np.maximum(qb, 0)) + np.minimum(np.maximum(qa, qb), 0) - r
        n = len(s.p) - 1
        e = np.where(i == 0, -t, np.where(i == n, t, -1.))
        for k, end in enumerate((0, n)):
            m = i == end
            if s.jag[k] and m.any():
                q = P.reshape(-1, 3)[m]; e[m] += s.jag[k] * (noise(q, .16, 21 + s.seed) + .6 * noise(q, .06, 22 + s.seed))
        return np.where(e > -.5, smax(d, e, .05), d).reshape(P.shape[:-1])
    def reach(s):
        return s.p.min(0), s.p.max(0)

def cap(a, b, ra, rb=None):
    return lambda P: sd_capsule(P, a, b, ra, rb)
def ell(c, r, R=None):
    def f(P):
        q = P - np.asarray(c, float); q = q if R is None else q @ R
        return sd_ellipsoid(q, (0, 0, 0), r)
    return f

def weather(g, seed, k=1.):
    """风化：大起伏、边角剥蚀、凹坑。"""
    n = g.normals(); P = g.v
    d = .026 * fbm(P, .55, seed, 3) + .013 * fbm(P, .16, seed + 9, 3)
    a, _, q = worley(P, .34, seed + 5)
    d -= .030 * smoothstep(.34, .10, a) * (q > .72)
    g = g.copy(); g.v = P + n * (d * k)[:, None]
    return g

# ------------------------------------------------------------------ 贴图坐标
PU, PV = .875, .65625          # 骨面的循环周期（贴图单位），一格 = 4 m
KM = .25
PATCH = dict(sponge=(0., .50), coral=(.25, .50), spongy=(.50, .45), silt=(.75, 1.4))      # 左缘 u，周期边长（米）
def wrap(uv, sheet='bone'):
    """每个三角形按整周期平移进图里。uv 以米计 (m,3,2)。"""
    if sheet == 'bone':
        q, per, lim, off = uv * KM, np.array([PU, PV]), np.array([1., .75]) - 1.5 / 2048, np.array([0, .25])
        lo = 1.5 / 2048
    else:
        u0, size = PATCH[sheet]
        q, per, lim, off = uv * (.21875 / size), np.array([.21875, .21875]), np.array([.25, .25]) - 2. / 2048, np.array([u0, 0]); lo = 2. / 2048
    m = q.min(1, keepdims=True); q = q - np.floor(m / per) * per
    m = q.min(1, keepdims=True); M = q.max(1, keepdims=True)
    k = np.minimum((lim - m) / np.maximum(M - m, 1e-9), 1)
    q = m + (q - m) * np.maximum(k, .02)
    return np.clip(q, lo, lim) + off

def box_uv(v, f, seed, sheet='bone', frame=None):
    q = v if frame is None else v @ frame
    p = q[f]; n = np.abs(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])); k = n.argmax(1)
    r = np.random.default_rng(seed).uniform(0, 9, 6)
    a = np.where((k == 0)[:, None], p[..., 2] + r[0], p[..., 0] + np.where(k == 1, r[1], r[2])[:, None])
    b = np.where((k == 1)[:, None], p[..., 2] + r[3], p[..., 1] + np.where(k == 0, r[4], r[5])[:, None])
    return wrap(np.stack([a, b], -1), sheet)

def line_uv(v, f, lines, seed):
    """沿骨的走向铺：顺纹永远沿中心线。断口换成骨松质。"""
    C = np.concatenate([L.p for L in lines]); own = np.concatenate([np.full(len(L.p), k) for k, L in enumerate(lines)])
    T, A, B = (np.concatenate([getattr(L, n) for L in lines]) for n in 'TAB')
    p = v[f]; c = p.mean(1); fn = unit(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
    R = np.concatenate([np.maximum(L.W, L.H) for L in lines])
    dd, j = cKDTree(C).query(c, k=4, workers=-1); i = j[np.arange(len(c)), np.argmin(dd - .5 * R[j], 1)]
    o = own[i]; uv = np.zeros((len(f), 3, 2)); end = np.zeros(len(f), bool)
    nt, na, nb = (np.abs((fn * q[i]).sum(1)) for q in (T, A, B))
    r = np.random.default_rng(seed).uniform(0, 9, (len(lines), 4))
    for k, L in enumerate(lines):
        m = np.nonzero(o == k)[0]
        if not len(m):
            continue
        ii, a, b, t = L.local(p[m].reshape(-1, 3)); s = L.L[ii] + t
        s, a, b = (q.reshape(-1, 3) for q in (s, a, b))
        w = (na[m] > nb[m])[:, None]
        uv[m] = np.stack([s + r[k, 0], np.where(w, b + r[k, 1], a + r[k, 2])], -1)
        e = (nt[m] > .75) & ((L.jag[0] > 0) & (s.mean(1) < .25) | (L.jag[1] > 0) & (s.mean(1) > L.L[-1] - .25))
        uv[m[e]] = np.stack([a[e], b[e]], -1); end[m[e]] = True
    out = wrap(uv)
    if end.any():
        out[end] = wrap(uv[end], 'spongy')
    return out

# ------------------------------------------------------------------ 骨头清单
BONES = []          # dict(name, g 高模（自身坐标）, uv(v,f), put(v)→世界, w 面数权重, keep 各级最少面, kind)
def bone(name, g, uv, put=None, w=1., keep=(60, 24, 0), kind=0):
    BONES.append(dict(name=name, g=g, uv=uv, put=put or (lambda v: v), w=w, keep=keep, kind=kind))
SOLID = []
def solid(p, r):
    SOLID.append([round(float(q), 2) for q in p] + [round(float(r), 2)])

# 背甲
SPX = np.array([6.35, 5.0, 3.0, 1.0, -1.0, -3.0, -5.0, -6.8, -8.45]); SPY = np.array([1.62, 2.22, 2.92, 3.30, 3.32, 2.98, 2.32, 1.62, .88])
spy = CubicSpline(SPX[::-1], SPY[::-1]); spz = lambda x: .14 * np.sin(np.asarray(x) * .33 + .5)
RG = np.array([(6.35, 0), (6.2, 1.2), (5.7, 2.7), (4.9, 4.1), (3.4, 5.45), (1.2, 6.2), (-1.0, 6.2), (-3.2, 5.6), (-5.2, 4.45), (-6.9, 2.9), (-8.1, 1.3), (-8.5, .25)])
RY = np.array([1.45, 1.30, .72, .38, .22, .16, .16, .18, .22, .34, .60, .78])
_rl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(RG, axis=0), axis=1))]
ringp = lambda q, sd: (lambda c: np.stack([c[..., 0], c[..., 2], c[..., 1] * sd], -1))(path(_rl, np.c_[RG, RY])(q))
_px = np.linspace(0, _rl[-1], 400)
def ring_at(x, sd):
    q = _px[np.argmin(np.abs(ringp(_px, 1)[:, 0] - x))]; return ringp(np.array([q]), sd)[0]
_fit = np.concatenate([ringp(np.linspace(1.5, _rl[-1], 60), sd) for sd in (1, -1)])
PLANE = np.linalg.lstsq(np.c_[_fit[:, 0], _fit[:, 2], np.ones(len(_fit))], bed(_fit[:, 0], _fit[:, 2]), rcond=None)[0]
def seat(v):
    """背甲整体随海床倾一点，右侧沉得深些。"""
    v = v.copy(); v[:, 1] += v[:, 0] * PLANE[0] + v[:, 2] * (PLANE[1] - .022) + PLANE[2] - .06
    return v
X0 = 4.9 - 1.9 * np.arange(7); FAN = np.array([.75, .35, .05, -.30, -.70, -1.15, -1.35])
def rib_path(i, sd, n=60):
    x0 = X0[i] + .05 * sd * (-1) ** i; e = ring_at(X0[i] + FAN[i] + .10 * sd * math.sin(i * 2.1), sd)
    y0 = spy(x0) - .06; z0 = spz(x0)
    ph = np.linspace(.055, 1.50, n); s, c = np.sin(ph) / math.sin(1.5), np.cos(ph)
    x = x0 + (e[0] - x0) * s ** 1.5; z = z0 * (1 - s) + e[2] * s; y = e[1] + .02 + (y0 - e[1]) * (c / c[0]) ** .92
    return np.stack([x + .06 * np.sin(s * 5 + i), y + .05 * np.sin(s * 7 + i * 1.7 + sd) * s * (1 - s) * 4, z], 1), s
BREAK = {(4, 1): [(0, .47), (.90, 1)], (2, -1): [(0, .60), (.80, 1)], (5, -1): [(0, .82)], (6, 1): [(0, .66)]}      # 断肋：保留的弧段
LOOSE = {(4, 1): (.47, .90), (2, -1): (.60, .80)}
def rib_line(i, sd, a=0., b=1., under=False):
    p, s = rib_path(i, sd); u = np.linspace(0, 1, len(p)); m = (u >= a - 1e-9) & (u <= b + 1e-9)
    k = .82 if i in (0, 6) else 1.
    W = np.interp(u, [0, .10, .22, .5, .8, 1], [.47, .42, .315, .255, .205, .14]) * k; H = np.interp(u, [0, .2, .6, 1], [.15, .13, .11, .095])
    o = np.stack([p[:, 0] * 0, np.cos(np.arcsin(np.clip(s, 0, 1))) + .02, np.sign(sd) * s], 1)
    w, h = W[m], H[m]
    if under:
        p = p - unit(o) * (.10 + .02 * np.sin(u * 5))[:, None]; w, h = w * 0 + .105, h * 0 + .10
    return Line(p[m], w, h, (1, 0, 0), _res(o[m], p[m]), jag=(.09 if a > 0 else 0, .09 if b < 1 else 0), seed=i * 2 + (sd > 0), wob=.10 if under else .16)
def _res(o, p):
    """外法向按 Line 的重采样密度给。"""
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; n = max(int(L[-1] / .05), 6)
    return np.stack([np.interp(np.linspace(0, 1, n), L / L[-1], o[:, k]) for k in range(3)], 1)

def carapace():
    V = Vol((-9.1, -1.1, -7.0), (7.1, 4.3, 7.0), .046); lines = []
    x = np.linspace(6.3, -8.4, 60); sp = np.stack([x, spy(x), spz(x)], 1)
    seg = lambda x: np.cos((x - X0[0]) / 1.9 * tau)          # 1 椎板中央，-1 椎间缝
    n = max(int(np.linalg.norm(np.diff(sp, axis=0), axis=1).sum() / .05), 6); xx = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, 60), x)
    f = lambda q: (lambda u: np.interp(u, np.linspace(0, 1, n), q))
    fade = np.interp(xx, [-8.4, -6.5, 5, 6.3], [.55, 1, 1, .9])
    S = Line(sp, f((.50 + .07 * seg(xx)) * fade), f(.125 * fade), (0, 0, 1), wob=.08); V.line(S); lines.append(S)
    C = Line(sp - [0, .50, 0], f(.185 + .055 * np.abs(np.sin((xx - X0[0]) / 1.9 * math.pi)) ** 3), f(.19 + .05 * np.abs(np.sin((xx - X0[0]) / 1.9 * math.pi)) ** 3), (0, 0, 1), wob=.05, seed=3); V.line(C, .06); lines.append(C)
    lam = Line(sp - [0, .28, 0], f(.065 + 0 * xx), f(.24 * (.75 + .25 * seg(xx))), (0, 0, 1), wob=.1, seed=5); V.line(lam, .07)
    for i, a in enumerate(X0):       # 中脊的棘突
        for da, h, r in ((.10, .20, .60), (-.42, .13, .42)):
            c = np.array([a + da, spy(a + da) + .05, spz(a + da)])
            V.add(ell(c, (r, h * (1 + .3 * math.sin(i * 2.3)), .13), rot((0, 0, 1), math.atan(float(spy(a + da, 1))))), c - .9, c + .9, .10)
    for i in range(7):
        for sd in (1, -1):
            for a, b in BREAK.get((i, sd), [(0, 1.)]):
                L = rib_line(i, sd, a, b); V.line(L, .10); lines.append(L)
                if b - a > .3:
                    V.line(rib_line(i, sd, max(a, .02), b - .03, True), .07)
            p, _ = rib_path(i, sd); c = np.array([X0[i] + .12, spy(X0[i]) - .52, spz(X0[i])])
            V.add(cap(c, p[9] - [0, .10, 0], .12, .085), np.minimum(c, p[9]) - .4, np.maximum(c, p[9]) + .4, .08)
    # 颈板与尾板
    z = np.linspace(-1.85, 1.85, 40); q = np.stack([ringp(np.interp(np.abs(z), RG[:4, 1], _rl[:4]), 1)[:, 0] - .42 + .10 * np.cos(z * 1.5), ringp(np.interp(np.abs(z), RG[:4, 1], _rl[:4]), 1)[:, 1] + .06 * np.cos(z * 4), z], 1)
    N = Line(q, [.30, .44, .56, .60, .56, .42, .28], [.10, .13, .14, .13, .10], (1, 0, 0), wob=.14, seed=7); V.line(N, .12); lines.append(N)
    R = Line([(-7.6, spy(-7.6) - .02, 0), (-8.75, .80, .02)], [.34, .62, .50], [.12, .11, .08], (0, 0, 1), wob=.14, seed=8); V.line(R, .12); lines.append(R)
    # 缘板
    T0, T1 = 2.05, _rl[-1] - .25; m = 11; e = np.linspace(T0, T1, m + 1)
    for sd in (1, -1):
        for i in range(m):
            if (i, sd) in ((3, 1), (5, -1), (6, -1)):
                continue
            t = np.linspace(e[i] + .05 + .05 * (i % 2), e[i + 1] - .04, 14); p = ringp(t, sd); p[:, 1] += .04 * math.sin(i * 1.9 + sd)
            c = p.mean(0); o = np.array([c[0] * .10, 0, sd]); o = o / np.linalg.norm(o); ac = o * .95 + np.array([0, -.32, 0])
            L = Line(p + o * .04, [.24, .33, .37, .34, .25], [.10, .14, .15, .14, .10], ac, wob=.20, seed=20 + i * 2 + (sd > 0)); V.line(L, .025); lines.append(L)
            for j in (3, 10):       # 外缘的突起
                k = p[j] + o * .36 - [0, .10, 0]; V.add(ell(k, (.20, .10, .17)), k - .4, k + .4, .10)
    g = weather(V.mesh(2), 31)
    ls = lines
    bone('背甲', g, lambda v, f: line_uv(v, f, ls, 1), seat, 1.0, (0, 0, 0))
    # 挡人的球：背脊、肋、缘板
    for x_ in np.arange(6.0, -8.4, -1.15):
        solid(seat(np.array([[x_, spy(x_) - .25, spz(x_)]]))[0], .52)
    for i in range(7):
        for sd in (1, -1):
            for a, b in BREAK.get((i, sd), [(0, 1.)]):
                p, _ = rib_path(i, sd); u = np.linspace(0, 1, len(p)); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
                for s in np.arange(max(L[-1] * a, .75), L[-1] * b, .72):
                    solid(seat(np.array([[np.interp(s, L, p[:, k]) for k in range(3)]]))[0], .27)
    for sd in (1, -1):
        for t in np.arange(1.2, _rl[-1], 1.0):
            solid(seat(ringp(np.array([t]), sd))[0], .38)

# 头骨
def skull():
    V = Vol((-2.1, -.25, -1.5), (2.0, 2.0, 1.5), .029); W = lambda f, k=.0: V.add(f, k=k)
    W(ell((-.25, 1.00, 0), (1.28, .70, 1.10))); W(ell((.72, .84, 0), (.95, .60, .74)), .15)
    W(cap((1.12, .84, 0), (1.56, .50, 0), .40, .23), .12); W(cap((1.56, .48, 0), (1.76, .02, 0), .20, .055), .08)
    for s in (1, -1):
        z = lambda p: (p[0], p[1], p[2] * s)
        W(lambda P: sd_tube(P, [z(q) for q in ((1.70, .20, .08), (1.46, .20, .33), (1.0, .24, .62), (.45, .32, .88))], [.08, .10, .13, .16]), .08)
        W(lambda P: sd_tube(P, [z(q) for q in ((.45, .42, .93), (-.10, .58, 1.07), (-.65, .64, 1.12))], [.17, .15, .17]), .09)
        W(cap(z((-.70, .66, 1.08)), z((-.90, .10, .97)), .20, .15), .10)
        W(ell(z((-1.02, .94, .88)), (.55, .33, .27)), .12); W(cap(z((-1.1, .95, .88)), z((-1.55, .82, .76)), .22, .10), .10)
    # 下方与后方掏空，再放回脑颅
    V.cut(ell((-.25, -.02, 0), (1.45, .52, .84)), k=.06)
    for s in (1, -1):
        V.cut(ell((-1.30, .74, .50 * s), (1.10, .46, .27)), k=.06); V.cut(ell((-.35, .38, .72 * s), (.60, .36, .30)), k=.05)
    W(cap((-1.28, .66, 0), (-.1, .74, 0), .27, .40), .10); W(ell((-1.46, .58, 0), (.16, .16, .19)), .05); W(cap((-.2, .52, 0), (1.2, .40, 0), .16, .14), .10)
    cr = Line([(-.55, 1.52, 0), (-1.2, 1.36, 0), (-1.88, 1.02, .03)], [.12, .075, .05], [.24, .25, .11], (0, 0, 1), wob=.06, ds=.04); V.line(cr, .09)
    V.cut(ell((-1.45, .60, 0), (.5, .09, .10)), k=.03)
    # 眼眶：朝外略朝前，边上一圈厚唇
    for s in (1, -1):
        d = unit(np.array([.34, .13, .93 * s])); u = unit(np.cross([0, 1., 0], d)); w = np.cross(d, u); R = np.stack([u, w, d], 1)
        c = np.array([.60, .99, .74 * s])
        def rim(P, R=R, c=c):
            q = (P - c) @ R; return np.hypot(np.hypot(q[..., 0] / 1.06, q[..., 1]) - .445, (q[..., 2] - .06) * .8) - .105
        V.add(rim, k=.10); V.cut(ell(c + d * .12, (.41, .385, .62), R), k=.05); V.cut(ell(c - d * .20, (.30, .27, .42), R), k=.05)
    V.cut(ell((1.62, .93, 0), (.36, .20, .22), rot((0, 0, 1), -.5)), k=.05); V.cut(ell((1.25, .86, 0), (.45, .13, .14)), k=.04)
    g = V.mesh(2); P = g.v; n = g.normals()
    # 骨缝
    x, y, z = P.T; az = np.abs(z); up = smoothstep(.2, .5, n[:, 1]); wv = .035 * noise(P, .16, 41) + .018 * noise(P, .06, 42)
    q = np.full(len(P), 9.)
    q = np.minimum(q, np.where((x > -1.1) & (x < 1.25), np.abs(z + wv), 9))
    q = np.minimum(q, np.where(az < .60, np.abs(x + .02 - .25 * az + wv), 9)); q = np.minimum(q, np.where(az < .42, np.abs(x - .80 + .3 * az + wv), 9))
    q = np.minimum(q, np.where((x < .1) & (x > -1.2), np.abs(az - .56 - .16 * np.sin((x + .1) * 2.4) + wv), 9))
    q = np.where(up > .1, q, 9.)
    lat = np.where((n[:, 1] < .6) & (az > .6), np.minimum(np.where((y > .55) & (y < 1.35), np.abs(x + .12 + .2 * (y - .9) + wv), 9), np.where((x < -.1) & (x > -1.0), np.abs(y - .86 + .15 * x + wv), 9)), 9)
    q = np.minimum(q, lat)
    g.v = P - n * (.024 * np.exp(-(q / .024) ** 2))[:, None]
    g = weather(g, 43, .62)
    R = rot((0, 1, 0), math.radians(-9)) @ rot((1, 0, 0), math.radians(6)) @ rot((0, 0, 1), math.radians(-5))
    t = np.array([12.03, 0, .30]); t[1] = float(bed(12.03, .3)) + .10
    put = lambda v: v @ R.T + t
    bone('头骨', g, lambda v, f: box_uv(v, f, 2), put, 1.75, (0, 0, 0))
    for c, r in (((-.35, .95, 0), 1.02), ((.75, .8, 0), .78), ((1.45, .5, 0), .42), ((-1.4, 1.0, 0), .5)):
        solid(put(np.array([c]))[0], r)
    # 下颌
    V = Vol((-1.2, -.5, -1.3), (1.9, .75, 1.3), .028); ls = []
    for s in (1, -1):
        L = Line([(1.50, -.02, .05 * s), (1.25, -.04, .36 * s), (.6, -.02, .68 * s), (-.1, .03, .88 * s), (-.88, .08, .97 * s)], [.10, .11, .09, .08, .11], [.15, .20, .20, .23, .14], (0, 0, 1), wob=.10, seed=3 + s); V.line(L, .06); ls.append(L)
        V.add(ell((-.38, .24, .92 * s), (.30, .24, .07)), k=.09); V.add(ell((-.92, .16, .96 * s), (.17, .12, .19)), k=.07)
    V.add(ell((1.30, -.05, 0), (.36, .15, .30)), k=.10); V.add(cap((1.45, .02, 0), (1.66, .16, 0), .12, .05), k=.07)
    g = weather(V.mesh(2), 45, .6); Rj = rot((0, 1, 0), math.radians(-7)) @ rot((1, 0, 0), math.radians(5)) @ rot((0, 0, 1), math.radians(-10)); tj = np.array([12.10, float(bed(12.1, .3)) - .02, .28])
    bone('下颌', g, lambda v, f: line_uv(v, f, ls, 3), lambda v: v @ Rj.T + tj, 1.2, (0, 0, 0))

# 脊椎骨原型：椎体长 1，沿 X
def vertebra(seed, spine=.5, wing=.55, neck=True):
    V = Vol((-.95, -.75, -1.05), (.95, 1.35, 1.05), .042); W = lambda f, k=.08: V.add(f, k=k)
    W(lambda P: smax(np.hypot(P[..., 1], P[..., 2] * .92) - (.27 + .13 * np.clip(np.abs(P[..., 0]) / .5, 0, 1) ** 2.5), np.abs(P[..., 0]) - .5, .08), 0)
    V.cut(ell((.62, 0, 0), (.20, .27, .27)), k=.05); W(ell((-.50, 0, 0), (.14, .26, .27)))
    W(lambda P: smax(np.abs(np.hypot(P[..., 1] - .52, P[..., 2]) - .27) - .085, np.abs(P[..., 0]) - .36, .06))
    W(ell((-.08, .80 + spine * .35, 0), (.34, .20 + spine * .45, .07)))
    for s in (1, -1):
        if neck:
            W(cap((.22, .55, .26 * s), (.66, .62, .34 * s), .12, .10)); W(cap((-.20, .55, .26 * s), (-.62, .50, .36 * s), .12, .10))
        W(cap((.05, .12, .25 * s), (-.05, .02, (.35 + wing) * s), .13, .08)); 
    if neck:
        W(ell((0, -.36, 0), (.38, .14, .06)))
    else:
        W(cap((-.45, -.3, .10), (-.62, -.62, .02), .07, .05)); W(cap((-.45, -.3, -.10), (-.62, -.62, -.02), .07, .05))
    return weather(V.mesh(2), seed, 1.1)

def along(p, q, roll=0., up=(0, 1, 0)):
    """把骨的 X 轴摆到 p→q。"""
    T = unit(np.asarray(q, float) - p); B = unit(np.cross(T, np.asarray(up, float))); N = np.cross(B, T)
    return np.stack([T, N, B], 1) @ rot((1, 0, 0), roll)

def spines():
    neck = [vertebra(51 + k, .45 + .15 * k, .5) for k in range(3)]; tl = [vertebra(55 + k, .25, .35 - .1 * k, False) for k in range(2)]
    def chain(P, size, bank, tag, jit, w):
        L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; C = CubicSpline(L / L[-1], P); s = 0.; out = []
        n = len(size); e = np.r_[0, np.cumsum(size)]; e = e / e[-1]
        for i in range(n):
            a, b = C(e[i]), C(e[i + 1]); c = (a + b) / 2 + rng.normal(0, jit, 3) * [1, .4, 1]
            R = along(a, b, rng.normal(0, .12)) @ rot((0, 1, 0), rng.normal(0, .07)); S = np.linalg.norm(b - a) * .96
            g = bank[i % len(bank)]
            bone(f'{tag}{i}', Geo(g.v * [S, S, S], g.f), lambda v, f, i=i: box_uv(v, f, 60 + i + len(tag) * 20), lambda v, R=R, c=c: v @ R.T + c, w, (70, 26, 12))
            solid(c, S * .55)
    o = lambda x, z, h: (x, float(bed(x, z)) + h, z)
    chain(np.array([o(10.55, .03, .62), o(9.7, -.25, .36), o(8.7, -.48, .36), o(7.6, -.32, .72), seat(np.array([[6.45, .95, 0]]))[0]]), [.60, .62, .64, .66, .66, .64, .60], neck, '颈椎', .03, 1.3)
    chain(np.array([seat(np.array([[-8.75, .45, .02]]))[0], o(-9.7, .22, .30), o(-10.9, .62, .16), o(-12.12, 1.25, .04)]), [.52, .50, .47, .44, .41, .37, .33, .29, .24, .19], tl, '尾椎', .015, 1.1)

# 长骨原型
def longbone(seed, r=.13, ends=(1.45, 1.35), flat=.8, waist=.85, bend=.03, step=.030):
    """单位长（X 0..1），r 为半径比例。"""
    u = np.linspace(0, 1, 20); p = np.stack([u, bend * np.sin(u * math.pi), bend * .5 * np.sin(u * 5)], 1)
    prof = np.interp(np.linspace(0, 1, 60), [0, .07, .22, .5, .78, .93, 1], [ends[0] * .92, ends[0], 1.02, waist, 1.0, ends[1], ends[1] * .9]); prof = ndi.gaussian_filter1d(prof, 2)
    f = lambda k: (lambda t: np.interp(t, np.linspace(0, 1, 60), prof) * r * k)
    L = Line(p, f(1.), f(flat), (0, 0, 1), ds=.02, rnd=1., wob=.05, seed=seed)
    V = Vol((-.10, -r * 2.2, -r * 2.2), (1.10, r * 2.2, r * 2.2), min(step, r / 4.2)); V.line(L)
    V.cut(ell((-.02, .0, 0), (.05, r * .35, r * .5)), k=.03)
    g = V.mesh(2); n = g.normals(); d = r * (.10 * fbm(g.v, .22, seed, 3) + .05 * fbm(g.v, .07, seed + 3, 2)); g.v = g.v + n * d[:, None]
    return g
def humerus(seed):
    V = Vol((-.45, -.45, -.75), (3.05, .55, .75), .034)
    L = Line([(0, 0, 0), (.7, .06, -.02), (1.5, .03, .05), (2.6, 0, 0)], [.23, .20, .175, .20, .33], [.20, .17, .145, .13, .15], (0, 0, 1), wob=.07, seed=seed); V.line(L)
    V.add(ell((-.02, .06, .10), (.27, .27, .26)), k=.08); V.add(ell((-.02, .0, -.34), (.40, .15, .24), rot((0, 1, 0), .5)), k=.12)
    V.add(ell((.72, .10, -.20), (.28, .12, .13)), k=.10); V.add(ell((2.62, 0, .17), (.16, .16, .15)), k=.07); V.add(ell((2.62, 0, -.17), (.15, .15, .15)), k=.07)
    return weather(V.mesh(2), seed), L
def lay(p, q, h=(.10, .10)):
    """两端按海床定高。"""
    return np.array([p[0], float(bed(p[0], p[1])) + h[0], p[1]]), np.array([q[0], float(bed(q[0], q[1])) + h[1], q[1]])

BANK = {}
def limb_bones():
    BANK['ph'] = [longbone(70 + k, .105 + .012 * k, (1.5, 1.32), .72, .80 + .04 * k, .02) for k in range(4)]
    BANK['lg'] = [longbone(80 + k, .080 + .008 * k, (1.7, 1.55), .85, .85, .035) for k in range(2)]
    def carpal(seed):
        r = np.random.default_rng(seed); V = Vol((-.75,) * 3, (.75,) * 3, .045); V.add(ell((0, 0, 0), (.5, .20, .42)))
        for _ in range(3):
            c = r.uniform(-.3, .3, 3) * [1, .25, 1]; V.add(ell(c, (.26, .20, .24)), k=.12)
        return weather(V.mesh(2), seed, 1.2)
    BANK['ca'] = [carpal(90 + k) for k in range(3)]
    def stick(kind, k, p, q, r, name, w=1., roll=0., keep=(70, 24, 10)):
        """r 为中段半径（米）。"""
        g = BANK[kind][k % len(BANK[kind])]; L = np.linalg.norm(q - p); r0 = (.105 + .012 * (k % 4)) if kind == 'ph' else .080 + .008 * (k % 2)
        R = along(p, q, roll); s = np.array([L, r / r0, r / r0])
        bone(name, Geo(g.v * s, g.f), lambda v, f, z=len(BONES): box_uv(v, f, 100 + z), lambda v: v @ R.T + p, w, keep)
    def pebble(k, c, r, name):
        R = rot((0, 1, 0), rng.uniform(0, 6)) @ rot((1, 0, 0), rng.normal(0, .18)); c = np.array([c[0], float(bed(c[0], c[1])) + r * .10, c[1]])
        g = BANK['ca'][k % 3]; bone(name, Geo(g.v * r * 2, g.f), lambda v, f, z=len(BONES): box_uv(v, f, 100 + z), lambda v: v @ R.T + c, .8, (44, 18, 0))
    def hand(o, d, digits, spread, base, r, tag, drop=(), stray={}):
        """o 腕部，d 朝向（平面单位向量），digits 每指各节长。"""
        d = np.asarray(d, float) / np.hypot(*d); e = np.array([-d[1], d[0]])
        for i, (segs, a, b) in enumerate(zip(digits, spread, base)):
            p = np.asarray(o, float) + e * b + d * .28; ang = math.radians(a)
            for j, l in enumerate(segs):
                w = d * math.cos(ang) + e * math.sin(ang); q = p + w * l
                if (i, j) not in drop:
                    P, Q = p + w * .03, q - w * .03
                    if (i, j) in stray:
                        t, sh = stray[i, j]; c = (P + Q) / 2 + sh; h = (Q - P) / 2; t = math.radians(t); h = np.array([h[0] * math.cos(t) - h[1] * math.sin(t), h[0] * math.sin(t) + h[1] * math.cos(t)]); P, Q = c - h, c + h
                    rr = r * (1 - .13 * j) * (1. if 0 < i < 4 else .88); a_, b_ = lay(P, Q, (rr * .35 + rng.normal(0, .02), rr * .30 + rng.normal(0, .02)))
                    stick('ph', i + j, a_, b_, rr, f'{tag}{i}{j}', .9)
                p = q; ang += math.radians(rng.normal(5, 2.5)) * (-1 if tag[1] == '右' else 1)
    FD = [[.72, .60], [1.00, 1.02, .78], [1.06, 1.16, .96, .55], [.96, .98, .82, .46], [.70, .60]]
    HD = [[.50, .42], [.66, .56, .42], [.70, .60, .48, .30], [.62, .52, .40], [.44, .34]]
    for sd, tag, S, E, W, D, hp, kn, an, hd in ((1, '前右', (4.35, 3.45), (5.55, 5.95), (5.10, 7.70), (-2.6, 4.6), (-5.75, 1.75), (-6.65, 3.35), (-7.75, 4.35), (-2.5, 2.1)), (-1, '前左', (4.15, -3.35), (5.15, -5.90), (4.10, -7.40), (-4.2, -4.0), (-5.6, -1.7), (-6.95, -2.95), (-8.25, -3.55), (-2.7, -1.0))):
        S, E, W, D = (np.array(q, float) for q in (S, E, W, D))
        g, L = humerus(61 + sd); p, q = lay(S, E, (.42, .16)); R = along(p, q, .25 * sd); k = np.linalg.norm(q - p) / 2.65
        g = Geo(g.v * [1, 1, sd], g.f if sd > 0 else g.f[:, ::-1]); bone('肱骨' + tag, Geo(g.v * k, g.f), lambda v, f, s=sd: box_uv(v, f, 63 + s), lambda v, R=R, p=p: v @ R.T + p, 1.15, (0, 0, 0))
        for t in (.1, .4, .7, 1.):
            solid(p + (q - p) * t, .34)
        d = unit(W - E); e = np.array([-d[1], d[0]])
        for j, (a, r, l) in enumerate(((.20, .125, 1.), (-.21, .115, .90))):
            stick('lg', j, *lay(E + e * a + d * .16, E + e * a * 1.25 + d * (.16 + 1.62 * l), (.12, .07)), r, f'桡尺{tag}{j}', 1.1)
        dn = D / np.hypot(*D); en = np.array([-dn[1], dn[0]])
        for j, (a, b, r) in enumerate(((.02, -.42, .20), (.05, -.10, .24), (.02, .24, .22), (.30, -.50, .17), (.33, -.20, .19), (.32, .10, .19), (.28, .42, .20), (-.12, .52, .24))):
            pebble(j, W + dn * a + en * b * 1.05 + rng.normal(0, .03, 2), r, f'腕{tag}{j}')
        sp = np.array([-24, -10, 0, 9, 25]) * (1 if sd > 0 else -1); ba = np.array([-.50, -.26, 0, .26, .48]) * (1 if sd > 0 else -1)
        hand(W + dn * .30, D, FD, sp, ba, .125, '指' + tag[1], () if sd > 0 else ((4, 1), (1, 2)), {(3, 3): (35, np.array([.25, .1]))} if sd > 0 else {(2, 3): (-50, np.array([-.35, -.2])), (3, 2): (18, np.array([.12, -.1])), (0, 1): (70, np.array([.5, -.15]))})
        # 后肢
        hp, kn, an, hd = (np.array(q, float) for q in (hp, kn, an, hd)); a, b = lay(hp, kn, (.34, .12)); stick('lg', 1, a, b, .155, '股骨' + tag[1], 1.3)
        solid((a + b) / 2, .3)
        d = unit(an - kn); e = np.array([-d[1], d[0]])
        for j, (o, r) in enumerate(((.15, .095), (-.16, .080))):
            stick('lg', j, *lay(kn + e * o + d * .12, an + e * o * 1.2 - d * .10, (.09, .05)), r, f'胫腓{tag[1]}{j}', 1.)
        dn = hd / np.hypot(*hd); en = np.array([-dn[1], dn[0]])
        for j, (o, b_, r) in enumerate(((.04, -.20, .18), (.06, .14, .20), (.28, -.02, .14))):
            pebble(j + 1, an + dn * o + en * b_, r, f'踝{tag[1]}{j}')
        hand(an + dn * .18, hd, HD, sp * .9, ba * .62, .085, '趾' + tag[1], ((0, 1),) if sd > 0 else ((3, 2),))

def girdles():
    """肩带、腰带、腹甲：塌在腔内的沉积物上。"""
    for sd in (1, -1):
        c = np.array([4.05, 0, 2.95 * sd]); c[1] = float(bed(c[0], c[2])) + .28; ls = []
        V = Vol((-2.2, -.6, -2.4), (1.4, 2.0, 2.4), .040)
        for q, r, n in (((-.25, 1.62, -1.05 * sd), [.17, .12, .11, .14], 1), ((.35, .10, -2.0 * sd), [.16, .11, .10, .15], 2), ((-2.0, -.05, -.75 * sd), [.17, .13, .24, .36], 3)):
            L = Line([(0, 0, 0), np.array(q) * .5 + [0, .05, .05], q], r, [.15, .10, .085, .07 if n == 3 else .10], (0, 1, 0) if n < 3 else (0, 0, 1), out=(1, 0, 0) if n < 3 else (0, 1, 0), wob=.12, seed=30 + n + sd); V.line(L, .12); ls.append(L)
        g = weather(V.mesh(2), 33 + sd); bone(f'肩带{sd}', g, lambda v, f, ls=ls: line_uv(v, f, ls, 34), lambda v, c=c: v + c, 1., (0, 0, 40))
        # 腹甲：星芒状的板，半埋
        V = Vol((-1.7, -.35, -1.6), (1.7, .35, 1.6), .042); V.add(ell((0, 0, 0), (.85, .10, .72)))
        for j, a in enumerate(np.radians([5, 38, 72, 118, 150, 182, 214, 250, 300, 335])):
            r = 1.45 + .18 * math.sin(j * 2.7); L = Line([(0, 0, 0), (r * .6 * math.cos(a), .02, r * .6 * math.sin(a)), (r * math.cos(a + .08), -.05, r * math.sin(a + .08))], [.24, .16, .10, .035], [.09, .07, .05, .03], (-math.sin(a), 0, math.cos(a)), wob=.15, seed=40 + j); V.line(L, .06)
        g = weather(V.mesh(2), 36 + sd, .8)
        for x, z, yaw, tl in ((1.95, 1.75 * sd, .3 * sd, .05), (-1.65, 1.85 * sd, 2.4 * sd, -.06)):
            R = rot((0, 1, 0), yaw) @ rot((1, 0, 0), tl * 2 + .05 * sd) @ rot((0, 0, 1), tl); t = np.array([x, float(bed(x, z)) + .03, z])
            bone(f'腹甲{sd}{x}', g, lambda v, f, s=sd: box_uv(v, f, 38 + s), lambda v, R=R, t=t: v @ R.T + t, .55, (0, 0, 0))
    # 腰带
    V = Vol((-1.3, -.5, -1.7), (1.3, 1.5, 1.7), .042)
    for s in (1, -1):
        V.add(ell((.35, 0, .62 * s), (.62, .10, .62)), k=.08); V.add(ell((-.55, .02, .42 * s), (.40, .10, .42)), k=.08); V.add(ell((-.05, .10, 1.05 * s), (.26, .24, .24)), k=.10); V.add(cap((-.05, .15, 1.05 * s), (-.55, 1.15, .72 * s), .15, .12), k=.09)
        V.cut(ell((-.12, 0, .46 * s), (.24, .5, .25)), k=.05); V.cut(ell((-.02, .06, 1.32 * s), (.14, .13, .14)), k=.03)
    g = weather(V.mesh(2), 37); t = np.array([-5.45, float(bed(-5.45, 0)) + .16, .05]); R = rot((0, 0, 1), .10) @ rot((1, 0, 0), .07)
    bone('腰带', g, lambda v, f: box_uv(v, f, 39), lambda v: v @ R.T + t, .9, (0, 0, 30))

def fallen():
    """断肋的残段，落在一旁。"""
    for (i, sd), (a, b) in LOOSE.items():
        L = rib_line(i, sd, a + .015, b - .015); c = L.p.mean(0); d = L.p[-1] - L.p[0]; T = unit(d); N = unit(L.B.mean(0)); N = unit(N - T * (N @ T)); F = np.stack([T, N, np.cross(T, N)], 1)
        V = Vol(L.p.min(0) - .6, L.p.max(0) + .6, .042); V.line(L); g = weather(V.mesh(2), 47 + i)
        x, z, yaw, rl = {(4, 1): (-3.7, 7.35, .55, 2.75), (2, -1): (1.75, -4.1, 2.2, .12)}[i, sd]
        R = rot((0, 1, 0), yaw) @ rot((1, 0, 0), rl) @ F.T; n = np.array([math.cos(yaw), 0, -math.sin(yaw)]); h = 1.3
        s = float(bed(x + n[0] * h, z + n[2] * h) - bed(x - n[0] * h, z - n[2] * h)) / (2 * h); R = rot(np.cross(n, [0, 1, 0]), math.atan(s)) @ R; t = np.array([x, float(bed(x, z)) + .07, z])
        bone(f'残肋{i}', g, lambda v, f, L=L: line_uv(v, f, [L], 48), lambda v, R=R, c=c, t=t: (v - c) @ R.T + t, 1., (0, 0, 24))
    # 掉下来的缘板
    for k, (x, z, yaw, tl) in enumerate(((5.05, 5.15, .9, .25), (-1.9, -7.25, .2, -.3), (-.2, -5.1, -.5, 2.9))):
        L = Line([(-.62, 0, 0), (0, .05, .06), (.62, 0, 0)], [.22, .34, .36, .24], [.10, .14, .13, .09], (0, 0, 1), wob=.22, seed=50 + k); V = Vol((-1, -.5, -.8), (1, .5, .8), .04); V.line(L)
        g = weather(V.mesh(2), 52 + k); R = rot((0, 1, 0), yaw) @ rot((1, 0, 0), tl); t = np.array([x, float(bed(x, z)) + .06, z])
        bone(f'散板{k}', g, lambda v, f, L=L: line_uv(v, f, [L], 53), lambda v, R=R, t=t: v @ R.T + t, 1., (0, 0, 16))

# ------------------------------------------------------------------ 附着物与落淤
def growths():
    """返回 [(高模, 贴图块, 名)]，单位高 1，根在原点。"""
    out = []
    def vase(P):
        r = np.hypot(P[..., 0], P[..., 2]); a = np.arctan2(P[..., 2], P[..., 0]); y = P[..., 1]
        R = np.interp(y, [-.1, 0, .12, .5, .85, 1.], [.17, .12, .11, .24, .31, .29]) * (1 + .10 * np.sin(a * 2 + 1 + y * 2) + .05 * np.sin(a * 7 + 3 * y)); top = .95 + .06 * np.sin(a * 3 + .5)
        return smax(np.maximum(np.abs(r - R + .035) - .035 - .03 * smoothstep(.3, 0, y), np.where(y < .16, r - R, -1)) * .8, np.maximum(y - top, -y - .1), .03)
    V = Vol((-.5, -.12, -.5), (.5, 1.1, .5), .026); V.add(vase); out.append((V.mesh(2), 'sponge'))
    r = np.random.default_rng(7); V = Vol((-.6, -.15, -.6), (.6, 1.1, .6), .026); V.add(ell((0, 0, 0), (.26, .12, .24)))
    for i in range(6):
        a = i * 1.05 + r.normal(0, .25); t = r.uniform(.10, .38); h = r.uniform(.55, 1.); b = np.array([math.cos(a) * .12, .02, math.sin(a) * .12]); m = b + [math.cos(a) * t * .5, h * .55, math.sin(a) * t * .5]; e = b + [math.cos(a) * t * .8 + .04, h, math.sin(a) * t * .8]
        V.add(cap(b, m, .085, .075), k=.05); V.add(cap(m, e, .075, .085), k=.03); V.cut(ell(e + [0, .07, 0], (.035, .10, .035)), k=.02)
    out.append((V.mesh(2), 'sponge'))
    V = Vol((-.8, -.2, -.7), (.8, .5, .7), .034)
    for i in range(7):
        c = np.array([r.uniform(-.45, .45), r.uniform(0, .08), r.uniform(-.35, .35)]); V.add(ell(c, (r.uniform(.2, .32), r.uniform(.12, .26), r.uniform(.18, .3))), k=.10)
        V.cut(ell(c + [0, .24, 0], (.04, .14, .04)), k=.03)
    out.append((V.mesh(2), 'sponge'))
    for s in range(2):
        r = np.random.default_rng(12 + s); V = Vol((-1, -.15, -1), (1, 1.15, 1), .024); V.add(ell((0, 0, 0), (.16, .08, .15)))
        def grow(p, d, l, w, n):
            q = p + d * l; V.add(cap(p, q, w, w * .88), np.minimum(p, q) - .12, np.maximum(p, q) + .12, .03)
            if n:
                for k in range(2 if r.random() < .75 else 1):
                    grow(q, unit(d + r.normal(0, .55, 3) * [1, .45, 1] + [0, .12, 0]), l * r.uniform(.72, .95), w * .84, n - 1)
        for a in range(3):
            grow(np.zeros(3), unit(np.array([math.cos(a * 2.1 + s), 1.1, math.sin(a * 2.1 + s)])), .27, .052, 4)
        out.append((V.mesh(1), 'coral'))
    return out

def silt_sheets(world):
    """朝上的面积一层淤：沿骨面抬高，边缘沉到骨面以下，交线自然。"""
    out = []
    for b, g in world:
        if b['name'][:2] not in ('背甲', '头骨', '肱骨', '散板', '残肋', '股骨', '腰带'):
            continue
        n = g.normals(); P = g.v
        q = fbm(P * [1, .3, 1], .75, 201, 4) + .55 * smoothstep(.55, .98, n[:, 1]) - .34
        th = .095 * smoothstep(-.05, .62, q) - .024 - .03 * smoothstep(-.02, -.2, q)
        ok = (n[:, 1] > .40) & (q > -.18)
        f = g.f[ok[g.f].all(1)]
        if not len(f):
            continue
        u = np.zeros(len(P), bool); u[f] = True; re = np.cumsum(u) - 1
        s = Geo((P + th[:, None] * unit(n * .4 + np.array([0, .6, 0])))[u], re[f]).smoothed(5, .5, -.35)
        out.append(s)
    return join(*out)

def keepface(g, m):
    f = g.f[m]; u = np.zeros(len(g.v), bool); u[f] = True; re = np.cumsum(u) - 1
    return Geo(g.v[u], re[f])

# ------------------------------------------------------------------ 染色（逐顶点乘色）
def stain(P, n, kind):
    top = smoothstep(.10, .75, n[:, 1]); h = P[:, 1] - bed(P[:, 0], P[:, 2])
    a = np.clip(.48 * (1 - top) + .42 * smoothstep(.9, .05, h) + .85 * (fbm(P, 1.1, 211, 4) + .02), 0, 1)
    c = mix(np.array([1., .985, .955]), np.array([.56, .455, .36]), a[:, None])
    m = smoothstep(.10, .42, fbm(P + 9, .62, 212, 4) + .10 * (1 - top)) * (1 - .55 * top)
    c = c * mix(np.ones(3), np.array([.44, .40, .385]), (m * .85)[:, None])
    return c

# ------------------------------------------------------------------ 循环贴图
@numba.njit(parallel=True, fastmath=True, cache=True)
def _pn(u, v, nu, nv, seed):
    out = np.empty(u.shape[0])
    for i in numba.prange(u.shape[0]):
        x, y = u[i], v[i]; ix, iy = int(np.floor(x)), int(np.floor(y)); fx, fy = x - ix, y - iy
        a = fx**3 * (fx * (fx * 6 - 15) + 10); b = fy**3 * (fy * (fy * 6 - 15) + 10); r = 0.
        for p in range(2):
            for q in range(2):
                h = (((ix + p) % nu) * 374761393 + ((iy + q) % nv) * 668265263 + seed * 1442695041) & 0xffffffff
                h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff; h ^= h >> 16
                t = (h & 0xffff) / 65536. * 6.283185307
                r += (np.cos(t) * (fx - p) + np.sin(t) * (fy - q)) * (a if p else 1 - a) * (b if q else 1 - b)
        out[i] = r * 1.5
    return out
@numba.njit(parallel=True, fastmath=True, cache=True)
def _pw(u, v, nu, nv, seed):
    out = np.empty((u.shape[0], 3))
    for i in numba.prange(u.shape[0]):
        x, y = u[i], v[i]; ix, iy = int(np.floor(x)), int(np.floor(y)); d1, d2, d0 = 9., 9., 0.
        for p in range(-1, 2):
            for q in range(-1, 2):
                h = (((ix + p) % nu) * 374761393 + ((iy + q) % nv) * 668265263 + seed * 1442695041) & 0xffffffff
                h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff; h ^= h >> 16
                g = (h * 2246822519) & 0xffffffff; g ^= g >> 15
                d = np.sqrt((ix + p + .5 + .9 * ((h & 1023) / 1023. - .5) - x)**2 + (iy + q + .5 + .9 * (((h >> 10) & 1023) / 1023. - .5) - y)**2)
                if d < d1:
                    d2 = d1; d1 = d; d0 = (g & 4095) / 4095.
                elif d < d2:
                    d2 = d
        out[i, 0], out[i, 1], out[i, 2] = d1, d2, d0
    return out
class Tile:
    """(rows, cols) 的循环画布，u 沿列、v 沿行，格数取整保证首尾相接。"""
    def __init__(s, rows, cols, mu, mv):
        s.shape, s.mu, s.mv = (rows, cols), mu, mv
        s.V, s.U = (q.ravel() for q in np.meshgrid((np.arange(rows) + .5) / rows, (np.arange(cols) + .5) / cols, indexing='ij'))
    def n(s, nu, nv, seed, du=0., dv=0.):
        return _pn(s.U * nu + du, s.V * nv + dv, nu, nv, seed)
    def f(s, nu, nv, seed, o=4, g=.5):
        r, a, t = 0, 1., 0.
        for k in range(o):
            r = r + a * s.n(nu << k, nv << k, seed + k); t += a; a *= g
        return r / t
    def w(s, nu, nv, seed, du=0., dv=0.):
        return _pw(s.U * nu + du, s.V * nv + dv, nu, nv, seed).T
    def normal(s, h):
        h = h.reshape(s.shape); a = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * s.mu / s.shape[1]); b = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * s.mv / s.shape[0])
        m = np.hypot(a, b); k = np.minimum(1, 1.5 / np.maximum(m, 1e-9))
        return unit(np.stack([-a * k, -b * k, np.ones_like(a)], -1))

def bone_tile():
    T = Tile(1344, 1792, 3.5, 2.625); n = T.n; f = T.f
    w1, w2 = f(4, 3, 1, 4), f(5, 4, 11, 4)
    gr = .55 * n(16, 150, 21, 1.2 * w1, 9 * w2) + .35 * n(44, 330, 22, 2 * w2, 18 * w2) + .25 * n(9, 60, 23, w1, 3 * w2)
    big = f(6, 5, 31, 5)
    # 剥落的层片
    t = 3.2 * f(9, 8, 41, 6, .56) + .30 * gr + 1.2 * w1; q = t - np.floor(t); flake = np.floor(t) + smoothstep(.0, .06, q); lip = np.exp(-q / .055)
    # 顺纹开裂，偶有横裂
    c1 = np.abs(n(5, 19, 51, 1.1 * w1, 2.6 * w2 + .22 * n(60, 60, 52))); c2 = np.abs(n(13, 46, 53, 1.7 * w2, 4.6 * w1 + .3 * n(80, 80, 54))); c3 = np.abs(n(24, 9, 55, 2.4 * w1 + .3 * n(70, 70, 56), 1.6 * w2))
    m1 = smoothstep(-.05, .30, f(5, 6, 57, 3)); m2 = smoothstep(.0, .35, f(7, 6, 58, 3)); m3 = smoothstep(.12, .42, f(8, 7, 59, 3))
    crack = np.maximum(np.maximum(smoothstep(.040, .012, c1) * m1, .8 * smoothstep(.055, .018, c2) * m2), .8 * smoothstep(.028, .008, c3) * m3)
    # 孔：细孔成片，滋养孔零星，顺纹拉长
    a, _, i = T.w(96, 118, 61, .8 * w1, .8 * w2); po = smoothstep(.30, .16, a / (.55 + .7 * i)) * smoothstep(-.02, .32, f(8, 7, 62, 3)) * (i > .25)
    a, _, i = T.w(30, 38, 63); fo = smoothstep(.20, .11, a / (.5 + .9 * i)) * (i > .72)
    a, _, i = T.w(210, 160, 64); fine = smoothstep(.34, .18, a) * (i > .55) * smoothstep(.05, .30, f(10, 9, 65, 3))
    h = .0021 * gr + .0065 * big + .0024 * flake - .0085 * crack - .0036 * po - .0100 * fo - .0014 * fine + .0008 * f(90, 70, 66, 3)
    lo_ = ndi.gaussian_filter(h.reshape(T.shape), 9, mode='wrap').ravel(); cav = np.clip((lo_ - h) / .0045, -1, 1)
    c = ramp(np.clip(.52 + .75 * big + .16 * (np.floor(t) % 3 - 1) + .12 * gr, 0, 1), [(0, '#7d6c54'), (.3, '#9c8a6d'), (.55, '#b5a486'), (.8, '#c9bb9f'), (1, '#d8ccb3')])
    c = c * (1 + .10 * gr + .06 * f(120, 90, 67, 2))[:, None]
    c = mix(c, rgb('#ddd2bb'), (.45 * lip)[:, None])
    # 锰壳：成片的薄染加枝点
    mn = smoothstep(.10, .48, f(7, 6, 71, 5) + .12 * gr) * .55; a, _, i = T.w(190, 144, 72); dt = smoothstep(.42, .22, a) * smoothstep(.0, .30, f(9, 8, 73, 4)) * (i > .3) * .7
    c = mix(c, rgb('#3b3029'), np.maximum(mn, dt)[:, None])
    c = mix(c, rgb('#8d6a45'), (.35 * smoothstep(.12, .5, f(5, 5, 74, 4)))[:, None])
    # 低处积的细泥
    dust = smoothstep(.15, .75, cav + .5 * f(12, 9, 75, 3)) * (1 - crack); c = mix(c, rgb('#a0978a'), (.42 * dust)[:, None]); h = h + .0010 * dust * f(150, 120, 76, 2)
    c = mix(c, rgb('#1f1812'), (np.maximum(.88 * crack, np.maximum(.72 * po, np.maximum(.92 * fo, .45 * fine))))[:, None])
    # 龙介虫管与苔藓虫斑
    r = np.random.default_rng(8); pts, sid = [], []
    for k in range(46):
        p = r.uniform(0, 1, 2) * [3.5, 2.625]; a = r.uniform(0, 6.3); cur = r.normal(0, 9)
        for s in range(int(r.uniform(40, 150))):
            cur = .97 * cur + r.normal(0, 3.2); a += cur * .0016; p = p + [math.cos(a) * .0016, math.sin(a) * .0016]; pts.append(p.copy()); sid.append(s)
    pts = np.mod(np.array(pts), [3.5, 2.625]); d, j = cKDTree(pts, boxsize=[3.5, 2.625]).query(np.stack([T.U * 3.5, T.V * 2.625], 1), distance_upper_bound=.009, workers=-1)
    wd = np.r_[.0026 + .0016 * np.minimum(np.array(sid) / 90., 1), 1.][np.minimum(j, len(pts))]; tb = np.where(np.isfinite(d), smoothstep(1.05, .75, d / wd), 0); bodyh = np.where(np.isfinite(d), np.sqrt(np.clip(1 - (d / wd) ** 2, 0, 1)), 0)
    h = h + .0050 * bodyh; c = mix(c, rgb('#cfc7b4') * (1 + .15 * f(200, 150, 77, 2))[:, None], (tb * .9)[:, None])
    ctr = r.uniform(0, 1, (60, 2)) * [3.5, 2.625]; rad = r.uniform(.010, .045, 60); d, j = cKDTree(ctr, boxsize=[3.5, 2.625]).query(np.stack([T.U * 3.5, T.V * 2.625], 1), workers=-1)
    e = d / rad[j] + .35 * f(60, 45, 78, 3); b = smoothstep(1.02, .88, e); a, _, i = T.w(330, 250, 79); h = h + b * (.0016 - .0010 * smoothstep(.4, .2, a)); c = mix(c, mix(rgb('#b9ab98'), rgb('#a98e78'), (j % 3 / 2.)[:, None]) * (1 - .35 * smoothstep(.45, .2, a))[:, None], (b * .8)[:, None])
    rough = np.clip(.80 + .10 * dust - .10 * mn + .06 * gr, .55, 1)
    return T, c, h, rough

def patch(kind):
    size = PATCH[kind][1]; T = Tile(448, 448, size, size); f = T.f
    if kind == 'sponge':
        a, b, i = T.w(46, 46, 101); por = smoothstep(.42, .20, a); g = f(7, 7, 102, 4); a2, _, i2 = T.w(9, 9, 103); os_ = smoothstep(.22, .13, a2) * (i2 > .55)
        h = .0012 * smoothstep(.0, .3, b - a) + .006 * g - .010 * os_ - .0012 * por; c = ramp(np.clip(.5 + .9 * g, 0, 1), [(0, '#8f7f62'), (.5, '#bfae8a'), (1, '#dccfb0')]) * (1 - .42 * por)[:, None]; c = mix(c, rgb('#3a3025'), (os_ * .85)[:, None]); return T, c, h, np.full(len(h), .88)
    if kind == 'coral':
        a, b, i = T.w(15, 15, 111, .12 * f(20, 20, 112, 2)); cup = smoothstep(.34, .22, a); rim = np.exp(-((a - .36) / .07) ** 2); fn = f(70, 70, 113, 3); g = f(5, 5, 114, 4)
        h = .0030 * rim - .0055 * cup + .0006 * fn + .003 * g; c = ramp(np.clip(.5 + .8 * g + .25 * fn, 0, 1), [(0, '#7b7062'), (.5, '#aaa08f'), (1, '#cdc6b6')]); c = mix(c, rgb('#35302a'), (cup * .75)[:, None]); return T, c, h, np.full(len(h), .9)
    if kind == 'spongy':
        w = .4 * f(10, 10, 121, 3); a, b, i = T.w(34, 34, 122, w, w); a2, b2, _ = T.w(13, 13, 123, w, w); wall = smoothstep(.20, .05, b - a); hole = 1 - np.maximum(wall, smoothstep(.10, .03, b2 - a2)); g = f(6, 6, 124, 4)
        h = -.0065 * hole * (.6 + .6 * i) + .006 * g; c = mix(ramp(np.clip(.5 + g, 0, 1), [(0, '#8a7556'), (1, '#c4b08c')]), rgb('#2a2019'), (hole * .85)[:, None]); return T, c, h, np.full(len(h), .92)
    g = f(5, 5, 131, 5); fn = f(80, 80, 132, 3); a, _, i = T.w(60, 60, 133); gr = smoothstep(.22, .12, a) * (i > .8); a, _, i = T.w(8, 8, 134); bu = smoothstep(.10, .06, a) * (i > .5)
    tr = smoothstep(.035, .010, np.abs(T.n(5, 4, 135, .5 * g, .6 * g))) * smoothstep(.1, .4, f(4, 4, 136, 2))
    h = .006 * g + .0010 * fn + .0022 * gr - .010 * bu - .0022 * tr; c = ramp(np.clip(.5 + .7 * g + .18 * fn, 0, 1), [(0, '#8d8474'), (.5, '#a59c8b'), (1, '#b9b1a0')]); c = mix(c, rgb('#d0c8b6'), (gr * .7)[:, None]); c = mix(c, rgb('#4a4237'), (bu * .8)[:, None]); return T, c * (1 - .12 * tr)[:, None], h, np.full(len(h), .97)

def sheets():
    C, N, R = np.zeros((2048, 2048, 3)), np.zeros((2048, 2048, 3)), np.zeros((2048, 2048))
    ext = lambda a, r, c: a[np.arange(r) % a.shape[0]][:, np.arange(c) % a.shape[1]]
    def put(t, r0, c0, r, c):
        T, col, h, ro = t
        C[r0:r0 + r, c0:c0 + c] = ext(np.clip(col, 0, 1).reshape(T.shape + (3,)), r, c); N[r0:r0 + r, c0:c0 + c] = ext(T.normal(h), r, c); R[r0:r0 + r, c0:c0 + c] = ext(np.broadcast_to(ro, (T.U.size,)).reshape(T.shape), r, c)
    put(bone_tile(), 512, 0, 1536, 2048)
    for k in ('sponge', 'coral', 'spongy', 'silt'):
        put(patch(k), 0, int(PATCH[k][0] * 2048), 512, 512)
    R = R.reshape(1024, 2, 1024, 2).mean((1, 3))
    return dict(color=(srgb(C[::-1]) * 255 + .5).astype(np.uint8), normal=((N[::-1] * .5 + .5) * 255 + .5).astype(np.uint8), rough=(R[::-1] * 255 + .5).astype(np.uint8))

# ------------------------------------------------------------------ 组装
SHARE = [dict(bone=33500, silt=3600, grow=2900), dict(bone=10000, silt=1100, grow=800), dict(bone=2750, silt=0, grow=200)]
def make():
    t0 = time.time()
    for fn in (carapace, skull, spines, limb_bones, girdles, fallen):
        fn(); print(fn.__name__, len(BONES), f'{time.time() - t0:.1f}s', flush=True)
    world = []
    for b in BONES:
        g = b['g']; v = b['put'](g.v); deep = v[:, 1] - bed(v[:, 0], v[:, 2]); m = (deep[g.f] > -.75).any(1)
        b['g'] = keepface(g, m); w = b['put'](b['g'].v); a = (deep[g.f] > -.05).any(1) & m
        p = v[g.f[a]]; b['area'] = max(np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1).sum() / 2, .02)
        world.append((b, Geo(w, b['g'].f)))
    lo, hi = np.min([g.v.min(0) for _, g in world], 0), np.max([g.v.max(0) for _, g in world], 0); print('范围', lo.round(2), hi.round(2))
    silt = silt_sheets(world)
    # 附着点：露出海床、朝上或朝侧的骨面，三五成群
    GW = growths(); P, N, H = [], [], []
    for b, g in world:
        if b['name'][0] in '指趾腕踝':
            continue
        n = g.normals(); P.append(g.v); N.append(n); H.append(g.v[:, 1] - bed(g.v[:, 0], g.v[:, 2]))
    P, N, H = np.concatenate(P), np.concatenate(N), np.concatenate(H)
    ok = np.nonzero((N[:, 1] > .15) & (H > .30))[0]; spots = []
    seeds = ok[rng.integers(0, len(ok), 400)]; seeds = seeds[np.argsort(-(H[seeds] + rng.uniform(0, 2.2, 400)))]; T = cKDTree(P[ok]); chosen = []
    for s in seeds:
        if all(np.linalg.norm(P[s] - P[c]) > 2.1 for c in chosen):
            chosen.append(s)
        if len(chosen) == 17:
            break
    for s in chosen:
        for k in range(rng.integers(1, 4)):
            q = P[s] + rng.normal(0, .28, 3) * (k > 0); j = ok[T.query(q)[1]]; kd = rng.choice([0, 1, 2, 3, 4], p=[.24, .22, .22, .17, .15]); sz = [.42, .38, .40, .62, .55][kd] * rng.uniform(.55, 1.25)
            spots.append((j, kd, sz, rng.uniform(0, 6.3), rng.uniform(0, 1)))
    # 几丛断珊瑚和海绵长在颅顶与中脊
    lods, tints = [], []
    ar = np.array([b['area'] * b['w'] for b in BONES])
    for k in range(3):
        sh = SHARE[k]; share = ar ** .92; share = share / share.sum() * sh['bone']; gs, kinds = [], []
        for b, s in zip(BONES, share):
            t = int(max(s, b['keep'][k]))
            if k == 2 and b['keep'][2] == 0 and s < 12:
                continue
            g = decimate(b['g'], t)
            uv = b['uv'](g.v, g.f); gs.append(G(b['put'](g.v), g.f, uv, None, 0))
        if sh['silt']:
            g = decimate(silt, sh['silt']); p = g.v[g.f]; gs.append(G(g.v, g.f, wrap(p[..., [0, 2]] * [1, 1], 'silt')[..., :], None, 1))
        w = np.array([q[2] ** 1.2 * (1 if q[1] < 3 else 1.5) for q in spots]); w = w / w.sum() * sh['grow']
        for (j, kd, sz, a, tone), t in zip(spots, w):
            if k == 2 and (kd < 3 or t < 10):
                if t < 10:
                    continue
            g0, pt = GW[kd]; g = decimate(g0, int(max(t, [40, 16, 10][k]))); up = unit(N[j] * .55 + np.array([0, .8, 0])); x = unit(np.cross(up, [math.cos(a), 0, math.sin(a)])); R = np.stack([x, up, np.cross(x, up)], 1)
            uv = box_uv(g.v * sz, g.f, 300 + j % 97, pt); gs.append(G((g.v * sz) @ R.T + P[j] - N[j] * .02, g.f, uv, None, 2 + int(tone * 4)))
        g = fuse(*gs)
        # 贴图的 v 方向与法线：法线贴图按 u、v 增向，朝向由引擎从 UV 导数求
        mat = g.mat; mv = np.zeros(len(g.v), int); mv[g.f.ravel()] = np.repeat(mat, 3)
        g.ex = np.c_[mv, mv * 0, mv * 0, mv * 0].astype(float); g = finish(g, 1e-6); mv = g.ex[:, 0].astype(int)
        n = g.normals(); col = stain(g.v, n, mv); s = mv == 1; col[s] = mix(np.array([1, .99, .965]), np.array([.80, .77, .72]), np.clip(.45 + fbm(g.v[s], .9, 221, 3), 0, 1)[:, None])
        for q, cc in enumerate(((1, .97, .90), (.93, .84, .70), (.88, .90, .86), (.80, .62, .48))):
            s = mv == 2 + q; col[s] = np.array(cc) * (1 + .15 * noise(g.v[s], .3, 222))[:, None]
        A = occl(g, (40, 32, 24)[k]); lods.append(g); tints.append(np.c_[np.clip(col, 0, 1), A]); print('LOD', k, g.tris, len(g.v), f'{time.time() - t0:.1f}s', flush=True)
    return lods, tints

def occl(g, samples):
    """环境遮蔽，海床按安放处的起伏算进遮挡。"""
    x = np.linspace(-15, 15, 61); X, Z = np.meshgrid(x, x, indexing='ij'); fl = grid(np.stack([X, bed(X, Z), Z], -1), flip=True)
    w = np.concatenate([g.v, fl.v]); f = np.concatenate([g.f, fl.f + len(g.v)]); T = BVHTree.FromPolygons(w.tolist(), f.tolist()); n = g.normals(); inv = same_place(g.v); u, first = np.unique(inv, return_index=True)
    k = np.arange(samples) + .5; ph, z = k * 2.399963, np.sqrt(1 - k / samples); r = np.sqrt(1 - z * z); D = np.stack([r * np.cos(ph), r * np.sin(ph), z], 1); out = np.empty(len(first)); reach = 2.6
    for m, i in enumerate(first):
        q = n[i]; a = np.array([1., 0, 0]) if abs(q[0]) < .8 else np.array([0, 1., 0]); e = np.cross(q, a); e /= np.linalg.norm(e); d = D[:, :1] * e + D[:, 1:2] * np.cross(q, e) + D[:, 2:] * q
        o = Vector(g.v[i] + q * .02); s = 0.
        for v in d:
            h = T.ray_cast(o, Vector(v), reach); s += 1. if h[0] is None else (h[3] / reach) ** .7
        out[m] = s / samples
    return np.clip(.10 + .98 * out[inv], 0, 1)

VIEWS = dict(
    main=[(35, 24, 1.15), (0, 12, 1.35), (0, 88, 1.0), (90, 10, 1.7), (62, 14, -7.5, (12.2, 1.9, .3)), (0, 6, -11, (12.0, 1.6, 0)), (200, 25, -17, (0, 2, 0)), (30, 3, -8, (2.0, 1.9, 3.)), (115, 8, -10, (1.5, 2.0, 0))],
    skull=[(90, 4, -6, (13, 1.7, .3)), (55, 12, -6.5, (12.3, 1.8, .3)), (0, 3, -7.5, (12, 1.8, .3)), (0, 80, -7.5, (12, 1.8, .3)), (150, 25, -7, (11.6, 1.9, .3)), (60, 8, -2.6, (12.9, 2.1, 1.0))],
    limb=[(20, 45, -9, (4.5, .5, 8.5)), (150, 40, -9, (2.5, 1.2, -8.5)), (200, 35, -8, (-7.8, 1, 4)), (60, 20, -4, (3.6, .5, 9.5)), (0, 30, -6, (8.4, 1.2, 0)), (180, 25, -7, (-10.5, 1, .5))],
    near=[(20, 12, -2.6, (1.2, 2.6, 5.2)), (0, 35, -2.4, (1, 4., .4)), (80, 5, -5.5, (0, 1.6, .5)), (170, 30, -3, (-2.6, 3., -2.5)), (30, 15, -1.6, (1.2, 2.4, 5.4)), (180, -20, -3.5, (-.5, 3.2, 1.5))])
def floor_item():
    x = np.linspace(-15.9, 15.9, 161); X, Z = np.meshgrid(x, x, indexing='ij'); P = np.stack([X, bed(X, Z), Z], -1); P[..., 1] += .02 * fbm(P, .9, 5, 3); g = grid(P, flip=True)
    c = np.full((4, 4, 3), (srgb(rgb('#8f8778')) * 255).astype(np.uint8), np.uint8); return (g if g.normals()[:, 1].mean() > 0 else Geo(g.v, g.f[:, ::-1], g.uv[:, ::-1]), dict(color=c), None, (0, 0, 0))

if __name__ == '__main__':
    import pickle
    PREVIEW.mkdir(parents=True, exist_ok=True); keep = PREVIEW / 'cache_ao_bones.pkl'
    if 'old' in ARGS and keep.exists():
        lods, tints = pickle.loads(keep.read_bytes())
        SOLID = json.loads((PREVIEW / 'ao_solid.json').read_text())
    else:
        lods, tints = make(); keep.write_bytes(pickle.dumps((lods, tints))); (PREVIEW / 'ao_solid.json').write_text(json.dumps(SOLID))
    keep = PREVIEW / 'cache_ao_tex.pkl'
    if 'oldtex' in ARGS and keep.exists():
        tex = pickle.loads(keep.read_bytes())
    else:
        t0 = time.time(); tex = sheets(); keep.write_bytes(pickle.dumps(tex)); Image.fromarray(tex['color']).resize((1024, 1024)).save(PREVIEW / 'ao_sheet.png'); print(f'贴图 {time.time() - t0:.1f}s')
    if EXPORT:
        export('ao_bones', lods, tex, tints, rig='static', length=LEN, solid=SOLID, floor='RELIEF@130,905,.62')
        inspect('ao_bones', lods)
    if 'nolook' not in ARGS:
        vs = VIEWS.get(VIEW, VIEWS['main']); nm = 'ao_bones' + ('' if VIEW == 'main' else '_' + VIEW)
        if 'clay' in ARGS:
            look(nm + '_clay', [(lods[0], None, None, (0, 0, 0)), floor_item()], vs, mode='clay', samples=16)
        elif 'lod' in ARGS:
            im = [look(None, [(g, tex, t, (0, 0, 0)), floor_item()], [(35, 24, 1.3), (0, 12, 1.5), (62, 14, -8, (12.2, 1.9, .3))], size=420) for g, t in zip(lods, tints)]
            o = Image.new('RGB', (im[0].width, sum(q.height for q in im))); [o.paste(q, (0, k * q.height)) for k, q in enumerate(im)]; o.save(PREVIEW / 'ao_bones_lod.png')
        else:
            look(nm, [(lods[0], tex, tints[0], (0, 0, 0)), floor_item()], vs, bg='#0d1b26', sun=.75, fill=.25)
