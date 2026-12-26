"""桌形轴孔珊瑚两种：a 沙金色 1.6 m 两层，b 橄榄灰绿 2.4 m 三层。
偏心的粗柄托着薄板，板面密生竖直小枝（每枝一朵小杯组成的莲座），板缘成裂片、小枝向外伸。
用法：coral_table.py [a|b] [quick|export] [lod]"""
from _hardcoral import *
from scipy.spatial import Delaunay
from matplotlib.path import Path as Poly

TOP = 704                       # 贴图左下角 704² 是板面，其余放板底、小枝、老骨架


# ------------------------------------------------------------------ 贴图
@numba.njit(cache=True)
def _rosettes(H, own, hole, lip, pet, rad, dx, C, Q):
    """俯视的小枝：C 每枝 (x,y,R,h)；Q 每个小杯 (x,y,朝外 ux,uy,半径,抬高,归属,是否轴杯)。两方向都无缝。
    小杯像一片勺：开口朝上偏内侧，外侧是浅色的唇。"""
    n = H.shape[0]
    for i in range(C.shape[0]):
        cx, cy, R, h = C[i, 0], C[i, 1], C[i, 2], C[i, 3]
        for yy in range(int((cy - R) / dx) - 1, int((cy + R) / dx) + 2):
            for xx in range(int((cx - R) / dx) - 1, int((cx + R) / dx) + 2):
                x, y = (xx + .5) * dx - cx, (yy + .5) * dx - cy
                q = math.sqrt(x * x + y * y) / R
                if q >= 1:
                    continue
                v, a, b = h * (1 - q) ** .8, yy % n, xx % n
                if v > H[a, b]:
                    H[a, b], own[a, b], rad[a, b] = v, i, q
    for k in range(Q.shape[0]):
        cx, cy, ux, uy, r, lift, o, axial = Q[k]
        j, m = int(o), r * 1.5
        for yy in range(int((cy - m) / dx) - 1, int((cy + m) / dx) + 2):
            for xx in range(int((cx - m) / dx) - 1, int((cx + m) / dx) + 2):
                X, Y = (xx + .5) * dx, (yy + .5) * dx
                x, y = X - cx, Y - cy
                a, b = x * ux + y * uy, -x * uy + y * ux
                q = math.sqrt((b / r) ** 2 + (a / (r * 1.18)) ** 2)
                if q >= 1:
                    continue
                g = min(max(.5 + a / r * .5, 0.), 1.)
                qq = math.sqrt((X - C[j, 0]) ** 2 + (Y - C[j, 1]) ** 2) / C[j, 2]
                rise = 1. if axial > 0 else .45 + .55 * g
                v = lift * rise * (1 - q ** 4) ** .5 + C[j, 3] * max(1 - qq, 0.) ** .8
                py, px = yy % n, xx % n
                if v > H[py, px]:
                    H[py, px], own[py, px], rad[py, px], pet[py, px] = v, j, min(qq, 1.), 1 - q ** 3
                    s = 0. if axial > 0 else .22 * r
                    e = math.sqrt((b / (r * .56)) ** 2 + ((a + s) / (r * .50)) ** 2)
                    hole[py, px] = min(max((1.06 - e) / .34, 0.), 1.)
                    lip[py, px] = math.exp(-((q - .76) / .20) ** 2) * (1. if axial > 0 else min(max(.30 + a / r, 0.), 1.))


def hexjit(mm, gap, seed, jit=.36):
    """无缝的抖动六角点阵。"""
    rng = np.random.default_rng(seed)
    nx = int(round(mm / gap)); ny = int(round(mm / (gap * .866) / 2)) * 2
    j, i = np.meshgrid(np.arange(ny), np.arange(nx), indexing='ij')
    p = np.stack([(i + .5 * (j % 2) + .25) / nx * mm, (j + .5) / ny * mm], -1).reshape(-1, 2)
    return (p + rng.normal(0, jit * .5, p.shape) * gap) % mm


def rosette_list(mm, gap, seed):
    """每朵莲座 (x, y, 半径, 高) 毫米。贴图和真实小枝用同一份，小枝就长在图里那一朵上。"""
    rng = np.random.default_rng(seed)
    p = hexjit(mm, gap, seed)
    p = p[rng.random(len(p)) > .025]
    R = gap * rng.uniform(.52, .74, len(p))
    return np.stack([p[:, 0], p[:, 1], R, R * rng.uniform(1.6, 2.6, len(p))], 1)


def table_top(n, mm, seed, pal, gap):
    rng = np.random.default_rng(seed + 1); dx = mm / n
    C = rosette_list(mm, gap, seed)
    p, R, h = C[:, :2], C[:, 2], C[:, 3]
    Q = []
    for i in range(len(p)):
        a0 = rng.random() * tau
        for ring, (f, m, s) in enumerate(((.98, 9, .27), (.70, 7, .25), (.42, 5, .20))):
            m += int(rng.integers(-1, 2))
            for j in range(m):
                a = a0 + (j + .5 * ring) / m * tau + rng.normal(0, .13)
                rr, r = R[i] * f * rng.uniform(.93, 1.07), R[i] * s * rng.uniform(.88, 1.18)
                Q.append((p[i, 0] + math.cos(a) * rr, p[i, 1] + math.sin(a) * rr, math.cos(a), math.sin(a), r, r * 2.0, i, 0))
        Q.append((p[i, 0], p[i, 1], 1, 0, R[i] * .20, R[i] * .55, i, 1))
    H, own = np.zeros((n, n)), np.full((n, n), -1, np.int64)
    hole, lip, pet, rad = np.zeros((n, n)), np.zeros((n, n)), np.zeros((n, n)), np.full((n, n), 1.2)
    _rosettes(H, own, hole, lip, pet, rad, dx, C, np.array(Q, float))
    dep = np.clip(H / np.median(h), 0, 1)
    tone = 1 + rng.normal(0, .08, len(p) + 1)[own]
    rr = np.clip(rad + pnoise((n, n), 30, seed + 3) * .05, 0, 1)
    ground = ramp(rr, [(0, pal['pale']), (.35, pal['live']), (1., pal['deep'])]) * .62       # 小杯之间的缝
    petal = ramp(rr, [(0, pal['tip']), (.22, pal['tip']), (.55, pal['pale']), (1., pal['live'])])
    c = mix(ground, petal, smoothstep(.05, .5, pet)[..., None])
    c = mix(c, ramp(rr, [(0, pal['tip']), (.5, pal['rimc']), (1, pal['pale'])]), (np.clip(lip, 0, 1) * .8)[..., None])
    c = mix(c, c * np.array([.30, .26, .22]), (hole * .85)[..., None])
    c = c * tone[..., None]
    c = mix(c, rgb(pal['deep']) * .45, (own < 0).astype(float)[..., None])
    c = c * (.40 + .64 * dep ** .6)[..., None]
    cav = H - ndi.gaussian_filter(H, 3 * n / 1536, mode='wrap')
    c = c * np.clip(1 + cav * .13, .66, 1.14)[..., None]
    N = bumpmap(H * .60 - hole * 1.1, dx, dx, 1., True, True)
    return np.clip(c, 0, 1), N, np.clip(.72 - .14 * lip + .1 * hole, .4, .95)


def twig(n, seed, pal, r=8., L=17.):
    """一根小枝的皮，按锥面俯视摊开成圆：圆心是枝梢，一圈圈勺形小杯，已按锥面斜长修正。n 像素见方。"""
    rng = np.random.default_rng(seed)
    y, x = (np.mgrid[0:n, 0:n] + .5) / n * 2 - 1
    rho, phi = np.hypot(x, y) / .97, np.arctan2(y, x)
    H, own = np.zeros((n, n)) - 1, np.zeros((n, n))
    hole, lip, pet, bri = np.zeros((n, n)), np.zeros((n, n)), np.zeros((n, n)), np.ones((n, n))
    rows = np.array([.26, .43, .60, .77, .94, 1.10])
    a0 = rng.random() * tau
    for k, f in enumerate(rows):
        m = max(4, int(round(tau * r * f / 4.4)) + int(rng.integers(0, 2)))
        for j in range(m):
            ff, a = f + rng.normal(0, .012), a0 + (j + .5 * (k % 2)) / m * tau + rng.normal(0, .10)
            q0 = rng.uniform(1.75, 2.25) * (.75 + .3 * min(f, 1))
            s_, b_ = (rho - ff) * L, ((phi - a + math.pi) % tau - math.pi) * r * np.maximum(rho, .1)
            q = np.hypot(b_ / q0, s_ / (q0 * 1.15))
            g = np.clip(.5 + s_ / q0 * .5, 0, 1)
            v = q0 * .8 * (.45 + .55 * g) * np.sqrt(np.clip(1 - q ** 4, 0, 1)) + (1 - f) * .6
            w = (q < 1) & (v > H)
            e = np.hypot(b_ / (q0 * .56), (s_ + .22 * q0) / (q0 * .5))
            H = np.where(w, v, H); pet = np.where(w, 1 - q ** 3, pet); bri = np.where(w, rng.normal(1, .07), bri)
            hole = np.where(w, np.clip((1.06 - e) / .34, 0, 1), hole)
            lip = np.where(w, np.exp(-((q - .76) / .2) ** 2) * np.clip(.3 + s_ / q0, 0, 1), lip)
    q = rho * L / 2.1                                       # 轴杯
    w = q < 1
    H = np.where(w, 2.2 * np.sqrt(np.clip(1 - q ** 4, 0, 1)), H); pet = np.where(w, 1, pet)
    hole, lip = np.where(w, np.clip((.52 - q) / .2, 0, 1), hole), np.where(w, np.exp(-((q - .74) / .2) ** 2), lip)
    H = np.maximum(H, 0)
    ground = ramp(rho, [(0, pal['pale']), (.4, pal['pale']), (.9, pal['live']), (1.2, pal['deep'])]) * .66
    c = mix(ground, ramp(rho, [(0, pal['tip']), (.38, pal['tip']), (.78, pal['pale']), (1.15, pal['live'])]), smoothstep(.05, .5, pet)[..., None])
    c = mix(c, ramp(rho, [(0, pal['tip']), (.7, pal['rimc']), (1.2, pal['pale'])]), (np.clip(lip, 0, 1) * .8)[..., None])
    c = mix(c, c * np.array([.30, .26, .22]), (hole * .8)[..., None]) * bri[..., None]
    px = 2 * r / n
    return np.clip(c, 0, 1), bumpmap(ndi.gaussian_filter(H - hole * 1.0, n / 120), px * 1.3, px * 1.3, .9, False, False), np.clip(.7 - .12 * lip, .4, .95)


def under(w, h, mw, mh, seed, pal):
    """板底：放射状并合的枝条留下的肋，近缘有活组织。行方向为径向，顶端是板缘。"""
    dx, dy = mw / w, mh / h
    a = pnoise((h, w), w / 26, seed, 1, 9) + .55 * pnoise((h, w), w / 60, seed + 1, 1, 7)
    rib = 1 - np.abs(np.tanh(a * 1.7))
    fine = pnoise((h, w), 6, seed + 2, 2)
    H = rib * 5 + fine * .35
    s = ((np.arange(h) + .5) / h)[:, None] + pnoise((h, w), 60, seed + 3) * .05
    c = ramp(s, [(0, pal['dead']), (.45, pal['dead']), (.72, pal['deep']), (.92, pal['live']), (1, pal['pale'])])
    c = c * (.52 + .6 * rib)[..., None] * (1 + fine * .10)[..., None]
    pink = smoothstep(.45, .85, pnoise((h, w), 70, seed + 4, 2)) * smoothstep(.75, .4, s)
    c = mix(c, rgb('#a5808a') * (.6 + .5 * rib)[..., None], (pink * .75)[..., None])
    p = scatter(mw, mh, 5, 9, seed + 5, True)
    p = p[p[:, 1] > mh * .45]
    r = np.random.default_rng(seed).uniform(1.1, 1.7, len(p))
    b, own, hole, rim, along = tubes((h, w), dx, dy, np.stack([p[:, 0], p[:, 1], r, r * 2.4 * dy / dx, r, r * 0], 1), True)
    c = mix(c, rgb(pal['pale']), (np.clip(b, 0, 1) * .4)[..., None]); c = mix(c, c * .3, (hole * along)[..., None])
    return np.clip(c, 0, 1), bumpmap(H + b, dx, dx, 1., True), np.full((h, w), .85)


def oldrock(w, h, mm, seed, pal):
    """柄和基座：长满藻和粉色壳状藻的老骨架。"""
    dx = mm / w
    a, b, f = pnoise((h, w), 60, seed, 3), pnoise((h, w), 26, seed + 1, 2), pnoise((h, w), 5, seed + 2, 2)
    c = ramp(a * .5 + .5 + f * .1, [(0, '#3f3b28'), (.4, '#6a6143'), (.7, '#8a7f60'), (1, '#a39a80')])
    c = mix(c, rgb('#a8747f') * (1 + .2 * f)[..., None], (smoothstep(.25, .6, b) * .8)[..., None])
    c = mix(c, rgb('#5d6b35') * (1 + .3 * f)[..., None], (smoothstep(.3, .7, pnoise((h, w), 40, seed + 5, 2)) * .6)[..., None])
    return np.clip(c, 0, 1), bumpmap(a * 2.2 + b * 1.2 + f * .4, dx, dx), np.full((h, w), .9)


def texture(P):
    K, A, pal, s = 2 if QUICK else 3, Atlas(1024), P['pal'], P['seed'] * 10
    A.put(0, 0, *shrink3(table_top(TOP * K, P['tile'] * 1000, s, pal, P['gap']), K))
    A.put(0, TOP, *shrink3(under(TOP * K, 320 * K, 380, 380, s + 1, pal), K))
    for k in range(16):
        A.put(TOP + k % 4 * 80, k // 4 * 80, *shrink3(twig(80 * K, s + 20 + k, pal), K))
    A.put(TOP, 320, *shrink3(oldrock(320 * K, 704 * K, 200, s + 7, pal), K))
    return A.done()


# ------------------------------------------------------------------ 几何
class Plate:
    """一层板。c 柄心 (x,z)，y 高，R 平均半径，off 偏心方向与量，dish 边缘上翘。"""
    def __init__(self, c, y, R, off, seed, dish=.06, tilt=(0, 0), lobes=.05):
        self.c, self.y, self.R, self.off, self.seed, self.dish, self.tilt = np.array(c, float), y, R, off, seed, dish, tilt
        rng = np.random.default_rng(seed)
        self.k = np.array([2, 3, 4, 5, 7, 9, 13, 17, 22]); self.p = rng.random(9) * tau
        self.a = np.array([.055, .05, .035, .035, .03, .026, .024, .020, .014]) * lobes / .05 * rng.uniform(.6, 1.3, 9)

    def out(self, th):
        th = np.asarray(th, float)
        e, d = self.off
        base = e * np.cos(th - d) + np.sqrt(np.maximum(1 - (e * np.sin(th - d)) ** 2, .01))
        w = 1 + (self.a * np.cos(th[..., None] * self.k + self.p)).sum(-1)
        notch = -.10 * np.clip(np.cos(th * 3 + self.p[0] * 2) - .86, 0, 1) / .14
        return self.R * base * (w + notch)

    def t(self, x, z):
        dx, dz = x - self.c[0], z - self.c[1]
        return np.hypot(dx, dz) / self.out(np.arctan2(dz, dx))

    def h(self, x, z):
        q = np.stack([x, np.zeros_like(x) + self.seed, z], -1)
        t = np.clip(self.t(x, z), 0, 1.1)
        return self.y + self.dish * t ** 1.7 + self.tilt[0] * (x - self.c[0]) + self.tilt[1] * (z - self.c[1]) \
            + (.030 * noise(q, .34, self.seed) + .012 * noise(q, .13, self.seed + 1)) * (.35 + .65 * t) * min(self.R / .6, 1.2)

    def thick(self, t):
        return (.0075 + .036 * np.clip(1 - t, 0, 1) ** 1.2) * min(self.R / .7, 1.25)

    def rim(self, n):
        th = np.linspace(0, tau, 1441)
        r = self.out(th)
        p = np.stack([np.cos(th) * r, np.sin(th) * r], 1)
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
        th = np.interp(np.arange(n) / n * s[-1], s, th)
        r = self.out(th)
        return th, np.stack([self.c[0] + np.cos(th) * r, self.c[1] + np.sin(th) * r], 1), s[-1]


def split(P2, F, T):
    """沿贴图格线切开跨格的三角形。"""
    P2, F = [tuple(p) for p in P2], [tuple(f) for f in F]
    for ax in (0, 1):
        lo, hi = min(p[ax] for p in P2), max(p[ax] for p in P2)
        for k in range(int(math.floor(lo / T)) + 1, int(math.ceil(hi / T))):
            L, new, cut = k * T, [], {}
            for f in F:
                d = [P2[i][ax] - L for i in f]
                if min(d) > -1e-6 or max(d) < 1e-6:
                    new.append(f); continue
                on = [i for i in range(3) if abs(d[i]) <= 1e-6]
                def mid(a, b):
                    key = (min(a, b), max(a, b))
                    if key not in cut:
                        pa, pb = P2[key[0]], P2[key[1]]
                        t = (L - pa[ax]) / (pb[ax] - pa[ax])
                        q = [pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t]; q[ax] = L
                        cut[key] = len(P2); P2.append(tuple(q))
                    return cut[key]
                if on:
                    i = on[0]; a, b, c = f[i], f[(i + 1) % 3], f[(i + 2) % 3]
                    m = mid(b, c); new += [(a, b, m), (a, m, c)]
                else:
                    s = [q > 0 for q in d]
                    i = next(i for i in range(3) if s[i] != s[(i + 1) % 3] and s[i] != s[(i + 2) % 3])
                    a, b, c = f[i], f[(i + 1) % 3], f[(i + 2) % 3]
                    m, n = mid(a, b), mid(a, c)
                    new += [(a, m, n), (m, b, c), (m, c, n)]
            F = new
    return np.array(P2), np.array(F)


def plate(pl, T, sub, n, rings, tone):
    """板面按贴图格子对齐取点，两方向无缝；板底是放射肋；侧缘一圈。"""
    th, rp, per = pl.rim(n)
    g = T / sub
    lo, hi = np.floor(rp.min(0) / g).astype(int), np.ceil(rp.max(0) / g).astype(int)
    I, J = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1), indexing='ij')
    rng = np.random.default_rng(pl.seed)
    q = np.stack([I, J], -1).reshape(-1, 2)
    jit = rng.uniform(-.22, .22, q.shape) * (q % sub != 0)
    q = (q + jit) * g
    keep = pl.t(q[:, 0], q[:, 1]) < 1 - g * .42 / pl.R
    P2 = np.concatenate([rp, q[keep]])
    F = Delaunay(P2).simplices
    ctr = P2[F].mean(1)
    F = F[Poly(rp).contains_points(ctr)]
    P2, F = split(P2, F, T)
    t = pl.t(P2[:, 0], P2[:, 1])
    y = pl.h(P2[:, 0], P2[:, 1])
    V = np.stack([P2[:, 0], y + pl.thick(t) * .5, P2[:, 1]], 1)
    e0 = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    F = np.where((e0[:, 1] < 0)[:, None], F[:, ::-1], F)
    c = np.floor(P2[F].mean(1) / T)[:, None] * T
    top = Geo(V, F, np.clip((P2[F] - c) / T, 0, 1) * (TOP - 1) / 1024 + .5 / 1024)
    top.rig[:, :3] = tone(V, t)
    # 侧缘与板底
    ts = np.array([1., *rings])
    x, z = pl.c[0] + (rp[:, 0] - pl.c[0]) * ts[:, None], pl.c[1] + (rp[:, 1] - pl.c[1]) * ts[:, None]
    yb = pl.h(x, z) - pl.thick(ts[:, None]) * np.where(ts == 1, .5, .9)[:, None]
    B = np.concatenate([V[None, :n], np.stack([x, yb, z], -1)])
    rep = max(1, round(per / .38))
    seg = n // rep
    f, uv = [], []
    vv = lambda i: (TOP + 1 + 316 * [1, .955, *np.asarray(rings)][i]) / 1024
    for i in range(len(B) - 1):
        for j in range(n):
            j1 = (j + 1) % n
            a, b, c_, d = i * n + j, i * n + j1, (i + 1) * n + j1, (i + 1) * n + j
            u0, u1 = (j % seg) / seg * TOP / 1024, ((j % seg) + 1) / seg * TOP / 1024
            f += [(a, b, c_), (a, c_, d)]
            uv += [((u0, vv(i)), (u1, vv(i)), (u1, vv(i + 1))), ((u0, vv(i)), (u1, vv(i + 1)), (u0, vv(i + 1)))]
    bot = Geo(B.reshape(-1, 3), np.array(f), np.array(uv))
    nn = np.cross(bot.v[bot.f[-n * 2:, 1]] - bot.v[bot.f[-n * 2:, 0]], bot.v[bot.f[-n * 2:, 2]] - bot.v[bot.f[-n * 2:, 0]])
    if nn[:, 1].mean() > 0:
        bot.f, bot.uv = bot.f[:, ::-1].copy(), bot.uv[:, ::-1].copy()
    bot.rig[:, :3] = .92
    bot.rig[:n, :3] = tone(V[:n], t[:n])
    return join(top, bot)


def twigs(pl, P, count, k, h, tone, seed, rimgap=None):
    """真实小枝：在贴图的一些莲座上原位拔起小锥；板缘另加一圈水平外伸的。k 半径倍数，h 高（米）。"""
    rng = np.random.default_rng(seed)
    T, ros = P['tile'], rosette_list(P['tile'] * 1000, P['gap'], P['seed'] * 10) / 1000
    lim = pl.R * 1.7
    lo, hi = np.floor((pl.c - lim) / T).astype(int), np.ceil((pl.c + lim) / T).astype(int)
    kk, ll = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1]), indexing='ij')
    q = (np.stack([kk.ravel(), ll.ravel()], 1)[:, None] * T + ros[None, :, :2]).reshape(-1, 2)
    rr = np.tile(ros[:, 2], kk.size)
    t = pl.t(q[:, 0], q[:, 1])
    ok = t < .985
    q, rr, t = q[ok], rr[ok], t[ok]
    w = rng.random(len(q)) ** (1 / (.75 + .6 * smoothstep(.6, 1, t)))
    i = np.argsort(w)[::-1][:count]
    q, rr, t = q[i], rr[i], t[i]
    e, y, n = .01, pl.h(q[:, 0], q[:, 1]), len(q)
    nx, nz = -(pl.h(q[:, 0] + e, q[:, 1]) - y) / e, -(pl.h(q[:, 0], q[:, 1] + e) - y) / e
    d = q - pl.c
    d = d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
    lean = smoothstep(.72, 1., t) * .9
    ax = np.stack([nx * .7 + d[:, 0] * lean, np.ones(n), nz * .7 + d[:, 1] * lean], 1) + rng.normal(0, .16, (n, 3)) * np.array([1, .2, 1])
    base = np.stack([q[:, 0], y + pl.thick(t) * .5 - .0015, q[:, 1]], 1)
    r, hh = rr * k * rng.uniform(.95, 1.2, n), h * rng.uniform(.65, 1.4, n)
    if rimgap:
        m = int(pl.rim(8)[2] / rimgap)
        th, rp, _ = pl.rim(m)
        d = np.stack([np.cos(th), np.sin(th)], 1)
        b2 = np.stack([rp[:, 0] - d[:, 0] * .010, pl.h(rp[:, 0], rp[:, 1]) + rng.uniform(-.3, .4, m) * .012, rp[:, 1] - d[:, 1] * .010], 1)
        a2 = np.stack([d[:, 0], rng.uniform(.05, .7, m), d[:, 1]], 1) + rng.normal(0, .22, (m, 3))
        base, ax, t = np.concatenate([base, b2]), np.concatenate([ax, a2]), np.r_[t, np.ones(m)]
        r, hh, n = np.r_[r, ros[:, 2].mean() * k * rng.uniform(.75, 1., m)], np.r_[hh, h * rng.uniform(1.1, 2.1, m)], n + m
    ax = ax / np.linalg.norm(ax, axis=1, keepdims=True)
    a0 = rng.random(n) * tau
    ref = np.array([1., 0, 0]) - ax * ax[:, :1]
    ref = ref / np.maximum(np.linalg.norm(ref, axis=1, keepdims=True), 1e-6)
    bi = np.cross(ref, ax)
    cell = rng.integers(0, 16, n)
    uc = np.stack([TOP + cell % 4 * 80 + 40, cell // 4 * 80 + 40], 1).astype(float)
    V, U = [], []
    for j in range(3):
        a = a0 + j * tau / 3
        V.append(base + (np.cos(a)[:, None] * ref + np.sin(a)[:, None] * bi) * r[:, None])
        U.append(uc + np.stack([np.cos(a), np.sin(a)], 1) * 38.5)
    V.append(base + ax * hh[:, None]); U.append(uc)
    V, U = np.stack(V, 1), np.stack(U, 1) / 1024
    o = np.arange(n) * 4
    F = np.concatenate([np.stack([o + j, o + 3, o + (j + 1) % 3], 1) for j in range(3)])
    UV = np.concatenate([np.stack([U[:, j], U[:, 3], U[:, (j + 1) % 3]], 1) for j in range(3)])
    g = Geo(V.reshape(-1, 3), F, UV)
    a_, b_, c_ = (g.v[g.f[:, q_]] for q_ in range(3))
    ctr = np.tile((V[:, :3].mean(1) + V[:, 3]) / 2, (3, 1))
    bad = (np.cross(b_ - a_, c_ - a_) * ((a_ + b_ + c_) / 3 - ctr)).sum(1) < 0
    g.f[bad], g.uv[bad] = g.f[bad][:, ::-1], g.uv[bad][:, ::-1]
    g.rig[:] = 1
    g.rig[:, :3] = np.repeat(np.clip(tone(base, t), 0, 1), 4, 0)
    return g


def stalk(c, y0, y1, r0, r1, n, m, seed, bend=(0, 0), tone=.9, pl=None):
    """粗柄：上端张开并进板底，下端扎进礁石；不圆，有竖棱和瘤。"""
    t = np.linspace(0, 1, m)
    a = np.arange(n) / n * tau
    rr = r0 * (1.12 - .34 * smoothstep(0, .55, t)) + (r1 - r0 * .78) * t ** 2.6
    p = np.zeros((m, n, 3))
    wob = 1 + (.13 * np.cos(2 * a + seed) + .10 * np.cos(3 * a + 2 * seed) + .07 * np.cos(5 * a + seed)) * (1 + .5 * t[:, None])
    p[..., 0] = c[0] + (rr[:, None] * wob) * np.cos(a) + bend[0] * (1 - t[:, None])
    p[..., 2] = c[1] + (rr[:, None] * wob) * np.sin(a) + bend[1] * (1 - t[:, None])
    p[..., 1] = y0 + (y1 - y0) * t[:, None]
    q = p * np.array([1, .45, 1])
    p = p + r0 * .30 * np.stack([noise(q, .11, seed), 0 * p[..., 0], noise(q, .11, seed + 1)], -1) * np.array([1, 0, 1]) * (1 - t[:, None, None] ** 6)
    if pl is not None:                                      # 上口贴着板底走，不留缝
        yb = pl.h(p[..., 0], p[..., 2]) - pl.thick(np.clip(pl.t(p[..., 0], p[..., 2]), 0, 1)) * .8 + .004
        k = t[:, None] ** 5
        p[..., 1] = np.minimum(p[..., 1] * (1 - k) + yb * k, yb)
    g = grid(p, closed_v=True, flip=True)
    if outward(g.v - np.array([c[0], (y0 + y1) / 2, c[1]]), g.f) < 0:
        g.f, g.uv = g.f[:, ::-1].copy(), g.uv[:, ::-1].copy()
    k = max(1, round(tau * r0 / .2))
    uv = g.uv.copy()
    uv[..., 1] = np.where(True, uv[..., 1] * k, 0)
    f = np.floor(uv[..., 1].min(1) + 1e-6)
    uu = np.clip(uv[..., 1] - f[:, None], 0, 1)
    g.uv = np.stack([(TOP + 2 + 316 * uu) / 1024, (324 + 696 * np.clip(uv[..., 0] * min((y1 - y0) / .44, 1), 0, 1)) / 1024], -1)
    g.rig[:] = 1; g.rig[:, :3] = tone
    return g


SETS = dict(
    a=dict(seed=5, W=1.6, tile=.32, gap=13.0, h=.0145,
           pal=dict(tip='#fdf0cf', pale='#e2bd78', live='#b08340', deep='#644823', rimc='#f2d79c', dead='#6d614a')),
    b=dict(seed=9, W=2.4, tile=.42, gap=17.0, h=.020,
           pal=dict(tip='#f8f6cf', pale='#d2cd88', live='#949148', deep='#4b4722', rimc='#e8e8ae', dead='#65604b')))


def plates(key):
    if key == 'a':
        return [Plate((.0, .0), .40, .74, (.24, .5), 51, .055, (.03, -.02)), Plate((-.17, .10), .545, .36, (.30, 2.9), 52, .035, (-.05, .03))], \
            [((0, 0), -.05, .372, .135, .42, (-.05, .03)), ((-.17, .10), .385, .533, .062, .17, (.02, -.01))]
    return [Plate((.05, .0), .60, 1.10, (.22, 3.6), 91, .075, (.02, .03)), Plate((.18, -.12), .315, .66, (.42, -.5), 92, .05, (.06, -.05)), Plate((-.22, .14), .80, .50, (.30, 2.2), 93, .045, (-.05, .04))], \
        [((.05, 0), -.07, .565, .20, .58, (.06, -.04)), ((-.22, .14), .585, .783, .085, .26, (.03, -.02))]


def make(key):
    P = SETS[key]
    pls, sts = plates(key)
    def tone(pl, gain=1.):
        def f(v, t):                                        # 板面大尺度色差：缘浅、心深偏褐，几处老斑
            n1, n2 = noise(v, .30, pl.seed + 5), noise(v, .09, pl.seed + 6)
            e = smoothstep(.55, .99, t + .06 * n2)
            k = (.70 + .30 * e + .08 * n1 + .05 * n2) * gain
            hue = np.stack([.97 + .03 * e + .05 * n1, np.ones_like(n1) * (.97 + .03 * e), .80 + .20 * e - .06 * n1], -1)
            old = smoothstep(.42, .75, noise(v, .22, pl.seed + 7)) * smoothstep(.95, .6, t) * .45
            return np.clip(k[:, None] * hue * (1 - old[:, None] * np.array([.30, .22, .40])), 0, 1)
        return f
    area = sum(p.R ** 2 for p in pls)
    def level(sub, nrim, rings, count, rg, k, h, sn, sm, gain):
        gs = []
        for i, pl in enumerate(pls):
            n = max(8, int(round(nrim * (pl.R / pls[0].R) ** .8)))
            rep = max(1, round(pl.rim(8)[2] / .38)); n = max(rep, round(n / rep) * rep)
            gs.append(plate(pl, P['tile'], sub, n, rings, tone(pl, gain)))
            if count:
                gs.append(twigs(pl, P, int(count * pl.R ** 2 / area), k, h, tone(pl, gain * (.88 if sub == 5 else .80)), pl.seed + 20, rg))
        for j, (c, y0, y1, r0, r1, bd) in enumerate(sts):
            gs.append(stalk(c, y0, y1, r0, r1, sn if j == 0 else max(sn - 5, 3), sm if j == 0 else 3, P['seed'] + j, bd, pl=pls[0] if j == 0 else pls[-1]))
        return join(*gs)
    g, h = P['gap'] / 1000, P['h']
    lods = [level(5, 64, (.78, .48, .16), P['n0'], g * 1.45, 1.15, h, 16, 8, .92),
            level(2, 32, (.6, .16), P['n1'], g * 5, 1.6, h * 1.25, 8, 5, 1.0),
            level(1, P['n2'], (.2,), 0, 0, 1, 1, 5, 3, 1.04)]
    return P, lods


SETS['a'].update(n0=1870, n1=230, n2=16)
SETS['b'].update(n0=1290, n1=110, n2=10)

if __name__ == '__main__':
    for key in [k for k in SETS if k in sys.argv] or list(SETS):
        t0 = time.time()
        P, lods = make(key)
        check(key, lods)
        if 'count' in sys.argv: continue
        tex = texture(P)
        print('贴图', round(time.time() - t0, 1), 's')
        tint = take_tint(lods, ao_lods(lods, .22, 24 if QUICK else 40), .06)
        print('遮蔽', round(time.time() - t0, 1), 's')
        name = 'coral_table_' + key
        if not QUICK:
            export(name, lods, tex, tint, rig='static', length=round(float(lods[0].v[:, 1].max()), 3), width=P['W'])
        if not NOPREV:
            Y = lods[0].v[:, 1].max()
            preview(name, lods[0], tex, tint[0], views=((30, 14), (100, 42), (200, -16), (25, 26, 7, (.30, Y * .74, .45))), size=700)
        if 'lod' in sys.argv:
            lodview(name, lods, tint, tex)
