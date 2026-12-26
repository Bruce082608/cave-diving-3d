from gk import *
from gk import _n2
from gs import _bits, scatter, spread, finish

# 林下地面：褐土与碎屑、半埋的石灰岩块长苔、落叶、细枝、匍匐藤、蕨、短草。逐件落下，按高度遮挡。


@njit(cache=True, fastmath=True)
def _w(kind, t):
    """叶片半宽轮廓，t 0 叶基 → 1 叶尖。"""
    if t <= 0 or t >= 1:
        return 0.
    if kind == 0:      # 卵形带滴水尖
        return max(np.sin(np.pi * t ** .72) ** .85 * (1 - .25 * t), .10 * (1 - t) ** .5 * (t > .8))
    if kind == 1:      # 披针
        return np.sin(np.pi * t ** .85) ** 1.1
    if kind == 2:      # 倒卵（榄仁）
        return np.sin(np.pi * t ** 1.55) ** .75
    if kind == 3:      # 心形
        return (1 - t) ** .62 * min(1., (t / .10) ** .5) * 1.12
    if kind == 4:      # 圆小叶
        return np.sqrt(max(0., 1 - (2 * t - 1) ** 2))
    return min(1., t * 9) ** .5 * (1 - t ** 3) ** .6      # 带状（竹叶、羽片）


@njit(cache=True, fastmath=True)
def _leaves(H, ID, P, Q, it, px, k0):
    """it: 0 x 1 y 2 角 3 半长 4 半宽（像素） 5 种类 6 抬高 7 横向卷 8 纵向拱（米） 9 弯 10 r1 11 r2 12 残破 13 可陷深度（米） 14 叶柄长（占半长） 15 褶皱（米）"""
    N = H.shape[0]
    for k in range(it.shape[0]):
        x, y, an, a, b, kind, lift, curl, arch, bend, r1, r2, tear, sink, pet, crump = it[k]
        kind = int(kind)
        c, s = np.cos(an), np.sin(an)
        X, Y = int(np.floor(x)), int(np.floor(y))
        def_h = np.empty(5)
        for q in range(5):
            p_, q_ = ((0., 0.), (.65, 0.), (-.65, 0.), (0., .65), (0., -.65))[q]
            u, v = x + p_ * a * c - q_ * b * s, y + p_ * a * s + q_ * b * c
            z = 0.
            for m in range(4):
                z += H[int(np.floor(v + (m // 2) * 2 - 1)) % N, int(np.floor(u + (m % 2) * 2 - 1)) % N]
            def_h[q] = z * .25
        gp = max(-.45 * a * px, min(.45 * a * px, (def_h[1] - def_h[2]) / 1.3))
        gq = max(-.5 * b * px, min(.5 * b * px, (def_h[3] - def_h[4]) / 1.3))
        z0 = (def_h.sum() + def_h.max()) / 6 + lift
        R = int(np.ceil(a * (1.25 + pet) + b * .3)) + 1
        for j in range(Y - R, Y + R + 1):
            for i in range(X - R, X + R + 1):
                dx, dy = i + .5 - x, j + .5 - y
                p, q = (dx * c + dy * s) / a, (-dx * s + dy * c) / b
                if p < -1 - pet or p > 1.02 or np.abs(q) > 1.4 + np.abs(bend):
                    continue
                q -= bend * (p * p - .33)
                t = (p + 1) * .5
                if p < -1:            # 叶柄
                    w = .9 / b
                    if np.abs(q) > w:
                        continue
                    f = 0.
                else:
                    w = _w(kind, t)
                    if tear > 0:
                        n = _n2(p * 3.1 + r1 * 57, q * 1.9 + r2 * 91, 5) + .6 * _n2(p * 8 + r1 * 31, q * 5 + r2 * 17, 6)
                        w *= 1 - tear * max(0., n) * .9
                        if n < -.95 + tear * .35 and np.abs(q) > .1:      # 虫洞
                            continue
                    if np.abs(q) > w or w < .02:
                        continue
                    f = q / w
                z = z0 + gp * p + gq * q + curl * (q * q - .25) + arch * (.45 - p * p)
                if crump != 0:
                    z += crump * _n2(p * 2.2 + r2 * 37, q * 1.6 + r1 * 41, 7)
                jj, ii = j % N, i % N
                if z < H[jj, ii] - sink:
                    continue
                z = max(z, H[jj, ii] + .0005)
                H[jj, ii] = z; ID[jj, ii] = k + k0; P[jj, ii] = p; Q[jj, ii] = f


@njit(cache=True, fastmath=True)
def _blades(H, ID, P, Q, it, px, k0):
    """草叶：0 x 1 y 2 角 3 长 4 半宽（像素） 5 拱高（米） 6 总弯角 7 折痕深（米） 8 随机"""
    N = H.shape[0]
    for k in range(it.shape[0]):
        x, y, an, L, w0, rise, bend, fold, r = it[k]
        z0 = H[int(np.floor(y)) % N, int(np.floor(x)) % N]
        m = int(L * 2)
        for q in range(m):
            t = q / m
            a = an + bend * t * t
            ux, uy = np.cos(a), np.sin(a)
            x += ux * .5; y += uy * .5
            w = w0 * min(1., .55 + 2.2 * t) * (1 - t ** 2.2) ** .8
            zc = z0 + rise * (1 - (1 - t / .68) ** 2)
            R = int(np.ceil(w)) + 1
            X, Y = int(np.floor(x)), int(np.floor(y))
            for j in range(Y - R, Y + R + 1):
                for i in range(X - R, X + R + 1):
                    dx, dy = i + .5 - x, j + .5 - y
                    if np.abs(dx * ux + dy * uy) > .8:
                        continue
                    d = -dx * uy + dy * ux
                    if np.abs(d) > max(w, .45):
                        continue
                    f = d / max(w, .45)
                    z = zc + fold * np.abs(f)
                    jj, ii = j % N, i % N
                    if z > H[jj, ii]:
                        H[jj, ii] = z; ID[jj, ii] = k + k0; P[jj, ii] = t; Q[jj, ii] = f


@njit(parallel=True, fastmath=True, cache=True)
def _slope_id(h, ID, solo, px, lim):
    """坡度只在同一件物体内部取：草叶、羽片只有一两个像素宽，跨到地面会变成锯齿亮边。"""
    H, W = h.shape
    sx = np.empty((H, W), np.float32); sy = np.empty((H, W), np.float32)
    for jp in prange(H):
        j = np.int64(jp)
        for i in range(W):
            c = h[j, i]
            for ax in range(2):
                if ax == 0:
                    j1, i1, j0, i0 = j, (i + 1) % W, j, (i - 1) % W
                else:
                    j1, i1, j0, i0 = (j + 1) % H, i, (j - 1) % H, i
                f, b = (h[j1, i1] - c) / px, (c - h[j0, i0]) / px
                kf, kb = 0., 0.
                if solo[j, i] > 0:
                    if ID[j1, i1] == ID[j, i]: kf = 1.
                    if ID[j0, i0] == ID[j, i]: kb = 1.
                else:
                    if solo[j1, i1] == 0 and np.abs(f) <= lim: kf = 1.
                    if solo[j0, i0] == 0 and np.abs(b) <= lim: kb = 1.
                s = (kf * f + kb * b) / max(kf + kb, 1.)
                s = max(-lim, min(lim, s))
                if ax == 0:
                    sx[j, i] = s
                else:
                    sy[j, i] = s
    return sx, sy


class Scene:
    def __init__(self, H, px, rng):
        N = H.shape[0]
        self.H, self.px, self.rng = H.astype(np.float64), px, rng
        self.ID = np.full((N, N), -1, np.int32); self.P = np.zeros((N, N), np.float32); self.Q = self.P.copy()
        self.cat, self.col, self.r = [], [], []
        self.n = 0

    def add(self, cat, col, n):
        self.cat.append(np.broadcast_to(cat, (n,))); self.col.append(np.broadcast_to(col, (n, 3)).astype(np.float32)); self.r.append(self.rng.random((n, 2))); self.n += n

    def leaves(self, cat, col, pos, ang, a, b, kind, lift=.001, curl=0., arch=0., bend=0., tear=0., sink=.004, pet=.0, crump=0.):
        n = len(pos); B = lambda v: np.broadcast_to(np.asarray(v, float), (n,))
        it = np.stack([pos[:, 0], pos[:, 1], B(ang), B(a) / self.px, B(b) / self.px, B(kind), B(lift), B(curl), B(arch), B(bend), self.rng.random(n), self.rng.random(n), B(tear), B(sink), B(pet), B(crump)], 1)
        _leaves(self.H, self.ID, self.P, self.Q, it, self.px, self.n); self.add(cat, col, n)

    def blades(self, cat, col, pos, ang, L, w, rise, bend, fold):
        n = len(pos); B = lambda v: np.broadcast_to(np.asarray(v, float), (n,))
        it = np.stack([pos[:, 0], pos[:, 1], B(ang), B(L) / self.px, B(w) / self.px, B(rise), B(bend), B(fold), self.rng.random(n)], 1)
        _blades(self.H, self.ID, self.P, self.Q, it, self.px, self.n); self.add(cat, col, n)

    def bits(self, cat, col, pos, size, asp, th, kinds, sink=.25, tilt=.12):
        rng, n = self.rng, len(pos)
        a = size[0] + (size[1] - size[0]) * rng.random(n) ** 2.2; b = a * rng.uniform(*asp, n); t = np.minimum(b * th, a)
        it = np.stack([pos[:, 0], pos[:, 1], rng.random(n) * tau, a / self.px, b / self.px, t, t * sink * rng.uniform(.4, 1.8, n), rng.choice(np.array(kinds, float), n), rng.normal(0, tilt, n), rng.normal(0, tilt, n), rng.random(n), rng.random(n)], 1)
        _bits(self.H, self.ID, self.P, self.Q, it, self.px, self.n); self.add(cat, col, n)


EARTH, STONE, LITTER, TWIG, GREEN, FERN, GRASS, DEAD = range(8)


def lum(c, k):
    return c * np.asarray(k)[..., None].astype(np.float32)


def turf(out):
    N, tile = 2048, 2.5
    px = tile / N
    rng = np.random.default_rng(61)
    U, V = grid(N)
    M = lambda m: m / px
    f0 = fb(U, V, 8, 1, 5); f1 = fb(U, V, 60, 2, 5); f2 = fb(U, V, 250, 3, 3)
    g1 = blur(rng.standard_normal((N, N)).astype(np.float32), .9); g1 /= g1.std()
    g2 = blur(rng.standard_normal((N, N)).astype(np.float32), 2.); g2 /= g2.std()
    zg = fb(U + .02 * f0, V, 7, 4, 4)             # 草多的地方（正）与落叶多的地方（负）
    # ---- 土
    h = .020 * fb(U, V, 5, 5, 4) + .0040 * fb(U, V, 30, 6, 4) + .0022 * fb(U, V, 90, 7, 3, kind='b') + .0008 * f2 + .0002 * g1
    S = Scene(h, px, rng)
    S.bits(EARTH, ramp(rng.random(16000), [(0, '#4a3a2b'), (.5, '#64503a'), (.85, '#7c674c'), (1, '#8f8570')]), scatter(rng, 16000, 1. + .5 * f0.clip(-1, 1), N), (.0012, .0058), (.6, .98), .7, [0, 5], .35)
    # ---- 石灰岩块：半埋，顶上长苔
    st = np.zeros((N, N), np.float32); H = S.H
    pos = spread(rng, 64, N, None, 20)
    for k, (x, y) in enumerate(pos):
        R = (rng.uniform(.040, .078) if k % 4 == 0 else rng.uniform(.012, .032)) / px
        an, q = rng.random() * tau, rng.uniform(.62, .95); m = int(R * 1.5) + 2; X0, Y0 = int(x), int(y)
        jj, ii = np.mgrid[-m:m + 1, -m:m + 1].astype(np.float32)
        a_, b_ = ii * math.cos(an) + jj * math.sin(an), (-ii * math.sin(an) + jj * math.cos(an)) / q
        t_ = np.arctan2(b_, a_)
        ix = np.ix_((Y0 + np.arange(-m, m + 1)) % N, (X0 + np.arange(-m, m + 1)) % N)
        r = np.hypot(a_, b_) / R / (1 + .12 * np.sin(2 * t_ + k) + .09 * np.sin(3 * t_ + 2 * k) + .05 * np.sin(5 * t_ + 3 * k)) * (1 + .10 * f1[ix])
        z = H[ix].mean() - .04 * R * px + R * px * (.58 * np.clip(1 - r ** 3, 0, 1) ** .55 + .08 * f1[ix] + .10 * fb(U, V, 34, 8, 2)[ix]) * (r < 1)
        w = (r < 1) & (z > H[ix])
        H[ix] = np.where(w, z, H[ix]); S.ID[ix] = np.where(w, S.n + k, S.ID[ix]); st[ix] = np.where(w, 1, st[ix])
    S.add(STONE, ramp(rng.random(64), [(0, '#807d72'), (.5, '#969183'), (1, '#a69d88')]), 64)
    timer('土石')
    # ---- 苔：石块背上、裸土低处
    mo = ss(.05, .35, .8 * f0 + .55 * f1 + .60 * st + .30 * ss(-.2, .5, zg) + .04)
    mb = fb(U, V, 105, 9, 3, kind='b'); mf = wo(U, V, 430, 10, .95)
    H += mo * (.0062 * (1 - mb) + .0026 * (1 - mf[0]) + .0010)
    mossed = mo.copy()
    timer('苔')
    # ---- 落叶：先是陈年碎烂的一层，再是较完整、卷起的
    litter = lambda n: ramp(rng.random(n), [(0, '#4b3a2b'), (.18, '#6b5139'), (.38, '#846746'), (.55, '#9a7e58'), (.70, '#ab9672'), (.82, '#918875'), (.92, '#835a40'), (.97, '#977d4c'), (1, '#6e4a34')]) * rng.uniform(.58, .90, (n, 1))
    free = 1 - .93 * ss(.05, .5, blur(st, 6))
    dl = np.clip(.60 - .42 * zg, .15, 1.4) * free
    n = 5200; a = rng.uniform(.006, .020, n)
    S.leaves(LITTER, litter(n) * .80, scatter(rng, n, dl, N), rng.random(n) * tau, a, a * rng.uniform(.35, .85, n), rng.choice([0, 1, 2, 5], n), .0004, 0, 0, rng.normal(0, .3, n), .95, .002, 0, .0010)
    n = 1350; a = .5 * (.040 + .085 * rng.random(n) ** 1.6)
    kd = rng.choice([0, 1, 2, 5], n, p=[.46, .26, .20, .08]); asp = np.choose([0, 1, 2, 3][0] + np.searchsorted([0, 1, 2, 5], kd), [rng.uniform(.42, .58, n), rng.uniform(.22, .34, n), rng.uniform(.48, .62, n), rng.uniform(.10, .15, n)])
    S.leaves(LITTER, litter(n) * .92, scatter(rng, n, dl, N), rng.random(n) * tau, a, a * asp, kd, .0008, rng.uniform(-.002, .004, n), rng.normal(0, .002, n), rng.normal(0, .22, n), rng.uniform(.1, .8, n), .004, rng.choice([0, .25], n), .0016)
    n = 170; S.bits(TWIG, ramp(rng.random(n), [(0, '#4d3e30'), (.5, '#75614a'), (1, '#9b8c74')]), scatter(rng, n, dl, N), (.018, .085), (.030, .060), 1.1, [4], .35, .04)
    n = 430; a = .5 * (.050 + .100 * rng.random(n) ** 1.5)
    kd = rng.choice([0, 1, 2], n, p=[.50, .24, .26]); asp = np.choose(kd, [rng.uniform(.42, .56, n), rng.uniform(.24, .34, n), rng.uniform(.48, .60, n)])
    S.leaves(LITTER, litter(n), spread(rng, n, N, dl, 6), rng.random(n) * tau, a, a * asp, kd, .0018, a * asp * rng.uniform(-.15, .75, n), a * rng.normal(.02, .10, n), rng.normal(0, .25, n), rng.uniform(0, .45, n), .006, rng.uniform(.1, .5, n), .0022)
    timer('落叶')
    # ---- 匍匐藤：弯曲的茎，两侧交替长叶
    green = lambda n, r=None: ramp(rng.random(n) if r is None else r, [(0, '#3f5a26'), (.35, '#4f6f2d'), (.65, '#638238'), (.88, '#7d9646'), (1, '#97a04e')]) * rng.uniform(.88, 1.12, (n, 1))
    for q, (x, y) in enumerate(spread(rng, 84, N, np.clip(.7 + .5 * zg, .2, 2), 10)):
        L = int(M(rng.uniform(.22, .62))); t = np.arange(L)
        hd = rng.random() * tau + ndi.gaussian_filter1d(rng.normal(0, 1, L + 400), 60)[200:200 + L] * 13 * .30
        xs, ys = x + np.cumsum(np.cos(hd)), y + np.cumsum(np.sin(hd))
        sp = M(rng.uniform(.014, .024)); ks = np.arange(sp * .5, L - 1, sp).astype(int); big = rng.uniform(.0065, .0125); kind = rng.choice([3, 4, 0], p=[.45, .30, .25])
        seg = np.arange(0, L - 12, 10)
        S.leaves(TWIG, rgb('#6d6a3e') * rng.uniform(.7, 1.1), np.stack([xs[seg + 5], ys[seg + 5]], 1), hd[seg + 5], 6.2 * px, .0011, 4, .0022, -.0006, 0, 0, 0, .006)
        n = len(ks); sd = np.where(np.arange(n) % 2 == 0, 1, -1); a = big * rng.uniform(.65, 1.15, n) * np.clip(1.15 - .8 * (ks / L) ** 3, .3, 1)
        an = hd[ks] + sd * rng.uniform(.8, 1.5, n)
        ps = np.stack([xs[ks] + np.cos(an) * (a / px * 1.25), ys[ks] + np.sin(an) * (a / px * 1.25)], 1)
        S.leaves(GREEN, green(n, np.clip(rng.normal(rng.uniform(.05, .60), .12, n), 0, .8)), ps, an, a, a * {3: .92, 4: .86, 0: .58}[kind], kind, .0045, a * rng.uniform(-.10, .35, n), a * rng.normal(.10, .08, n), rng.normal(0, .15, n), .12, .02, .35, .0008)
    # 矮小草本：莲座状
    for x, y in spread(rng, 150, N, None, 10):
        n = rng.integers(4, 9); a = rng.uniform(.009, .021) * rng.uniform(.7, 1.1, n); an = np.arange(n) / n * tau + rng.normal(0, .25, n) + rng.random() * 6
        S.leaves(GREEN, green(n, np.clip(rng.normal(rng.uniform(.05, .70), .08, n), 0, .85)), np.stack([x + np.cos(an) * a / px, y + np.sin(an) * a / px], 1), an, a, a * rng.uniform(.36, .52), rng.choice([0, 1]), .0060, a * .22, a * .20, rng.normal(0, .15, n), .08, .03, 0, .0006)
    # 蕨：几片一丛，羽片成对
    for x, y in spread(rng, 15, N, None, 16):
        for w in range(rng.integers(1, 4)):
            L = rng.uniform(.09, .20); a0 = rng.random() * tau; bd = rng.normal(0, .8); m = int(L / .0078); t = (np.arange(m) + .5) / m
            hd = a0 + bd * t; xs, ys = x + np.cumsum(np.cos(hd)) * M(L / m), y + np.cumsum(np.sin(hd)) * M(L / m)
            a = .5 * L * .23 * np.sin(np.pi * np.clip(t * .80 + .18, 0, 1)) ** .8 * rng.uniform(.85, 1.12, m); cg = green(1, np.array([rng.uniform(.1, .7)])) * .92
            for sd in (1, -1):
                an = hd + sd * (1.25 - .35 * t)
                S.leaves(FERN, cg * rng.uniform(.9, 1.1, (m, 1)), np.stack([xs + np.cos(an) * a / px, ys + np.sin(an) * a / px], 1), an, a, np.minimum(.0033, a * .34), 1, .010 + .012 * np.sin(np.pi * t), .0006, a * .10, sd * .3, 0, .05)
            S.leaves(TWIG, rgb('#5d5a34'), np.stack([xs, ys], 1), hd, L / m * .75, .0009, 4, .012 + .012 * np.sin(np.pi * t), 0, 0, 0, 0, .05)
    timer('藤蕨')
    # ---- 草：成丛，夹少量枯叶
    dg = np.clip(.50 + .78 * zg + .25 * f1, .04, 1.6) * free
    tf = np.concatenate([spread(rng, 860, N, dg + .05, 8), scatter(rng, 1700, dg, N)])
    n_ = np.concatenate([rng.integers(9, 22, 860), rng.integers(2, 7, 1700)])
    Lt = np.repeat(rng.uniform(.6, 1.15, len(n_)), n_); hue = np.repeat(rng.random(len(n_)), n_); ps = np.repeat(tf, n_, 0); n = len(ps)
    ps = ps + rng.normal(0, M(.0075), (n, 2))
    dead = rng.random(n) < .13
    cg = np.where(dead[:, None], ramp(rng.random(n), [(0, '#8d7c52'), (.6, '#a8966a'), (1, '#756443')]), ramp(np.clip(hue * .7 + rng.random(n) * .3, 0, 1), [(0, '#3c5626'), (.35, '#4d692b'), (.7, '#637d35'), (1, '#808f46')]) * rng.uniform(.85, 1.15, (n, 1)))
    o = rng.permutation(n)
    L = (.022 + .068 * rng.random(n) ** 1.4) * Lt
    S.blades(np.where(dead, DEAD, GRASS)[o], cg[o], ps[o], rng.random(n) * tau, L[o], rng.uniform(.0016, .0031, n), L[o] * rng.uniform(.15, .42, n), rng.normal(0, .75, n), rng.uniform(.0002, .0012, n))
    # 最上面零星新落的叶
    n = 60; a = .5 * rng.uniform(.045, .105, n); kd = rng.choice([0, 1, 2], n)
    S.leaves(LITTER, litter(n) * .98, spread(rng, n, N, None, 14), rng.random(n) * tau, a, a * np.choose(kd, [.50, .28, .55]), kd, .010, a * rng.uniform(-.1, .4, n), a * rng.normal(.02, .10, n), rng.normal(0, .25, n), .15, .03, .3, .002)
    timer('草')
    # ---- 上色
    H, ID, P, Q = S.H, S.ID, S.P, S.Q
    cat, col, rr = np.concatenate(S.cat), np.concatenate(S.col), np.concatenate(S.r).astype(np.float32)
    hit = ID >= 0; K = np.where(hit, cat[np.maximum(ID, 0)], EARTH); R1, R2 = rr[np.maximum(ID, 0), 0], rr[np.maximum(ID, 0), 1]
    c = ramp(np.clip(.5 + .45 * f0 + .15 * f1, 0, 1), [(0, '#4b3a2a'), (.4, '#5e4a35'), (.75, '#715b41'), (1, '#837055')])
    c = lum(c, 1 + .16 * f1 + .14 * f2 + .08 * g1 + .08 * g2)
    own = col[np.maximum(ID, 0)]
    m = hit & (K == EARTH); c[m] = own[m] * (1 + .08 * g2[m])[:, None]
    m = K == STONE; m &= hit
    a = lum(own, 1 + .16 * f1 + .14 * f2 + .06 * g1); a = over(a, '#5f5c50', .5 * ss(.1, .7, f0 + .6 * f1)); c[m] = a[m]
    # 苔
    base = (~hit) | (K == EARTH) | (K == STONE)
    ms = ramp(np.clip(.5 + .45 * fb(U, V, 12, 30, 4) + .22 * (1 - mb * 2) + .16 * f2, 0, 1), [(0, '#333f1d'), (.4, '#4a5825'), (.75, '#637030'), (1, '#7d853f')])
    ms = lum(ms, (1.18 - .50 * mf[0]) * (1 + .10 * f1))
    c = np.where(base[..., None], mix(c, ms, (.92 * mossed)[..., None]), c)
    # 落叶：主脉与侧脉、斑点、边缘发暗
    m = hit & (K == LITTER); p, q, r1, r2 = P[m], Q[m], R1[m], R2[m]
    v = np.exp(-(q / .055) ** 2) * (p > -1); sv = np.exp(-(((p * 5.5 - np.abs(q) * 1.6 + r1 * 3) % 1 - .5) / .12) ** 2) * (np.abs(q) < .92)
    sp = ss(.25, .8, f1[m] + .5 * f2[m] + .7 * (r2 - .5))
    a = own[m] * (1 + .24 * v + .10 * sv + .10 * f1[m] + .08 * g2[m] - .16 * ss(.72, 1., np.abs(q)) + .10 * (r2 - .5) * p)[:, None]
    a = a * (1 - sp[:, None] * np.array([.36, .42, .46], np.float32) * .85)
    c[m] = a
    m = hit & (K == TWIG); c[m] = own[m] * (1 + .20 * np.cos(P[m] * 23 + R1[m] * 9) * .5 - .22 * np.abs(Q[m]) + .10 * f2[m])[:, None]
    # 绿叶
    m = hit & ((K == GREEN) | (K == FERN)); p, q = P[m], Q[m]
    v = np.exp(-(q / .09) ** 2); sv = np.exp(-(((p * 3.2 - np.abs(q) * 1.1) % 1 - .5) / .16) ** 2)
    a = own[m] * (1 + .30 * v + .10 * sv + .10 * p + .08 * f1[m] + .05 * g2[m] - .10 * ss(.7, 1, np.abs(q)))[:, None]
    a = mix(a, rgb('#a59a52')[None], (.55 * ss(.55, 1.1, f1[m] + f2[m] * .4 + .5 * R1[m]))[:, None]); c[m] = a
    # 草：叶基浅、叶尖偏黄
    m = hit & (K == GRASS) | hit & (K == DEAD); p, q = P[m], Q[m]
    a = own[m] * (.78 + .42 * p + .14 * (1 - np.abs(q)) + .06 * g2[m])[:, None]
    a = mix(a, rgb('#a89c5c')[None], (.50 * ss(.80, 1., p) * (R1[m] > .5))[:, None]); c[m] = a
    c = flatten(np.clip(c, 0, 1), N / 8, .7)
    rough = np.full((N, N), .95, np.float32)
    rough[hit & (K == STONE)] = .88
    m = hit & (K == LITTER); rough[m] = .66 + .16 * R2[m]
    rough[hit & (K == TWIG)] = .80; rough[hit & ((K == GREEN) | (K == FERN))] = .52; rough[hit & (K >= GRASS)] = .60
    rough = np.where(base, mix(rough, .97, mossed), rough)
    print('  覆盖：枯草 %.2f 草 %.2f 绿叶 %.2f 蕨 %.2f 落叶 %.2f 枝 %.2f 石 %.2f 苔 %.2f 土 %.2f' % tuple([float((hit & (K == q)).mean()) for q in (DEAD, GRASS, GREEN, FERN, LITTER, TWIG, STONE)] + [float((base * mossed).mean()), float((base * (1 - mossed)).mean())]))
    timer('上色')
    solo = hit & (K >= LITTER)
    sx, sy = _slope_id(blur(H.astype(np.float32), .35), ID, solo.astype(np.uint8), px, 1.5)
    import gs
    old = gs.slopes; gs.slopes = lambda *a: (blur(sx, .45), blur(sy, .45))          # finish 里直接用这份坡度
    finish('turf', H.astype(np.float32), np.clip(c, 0, 1), blur(rough, .8), px, out, bump=1.05, aor=.06, aok=1.2)
    gs.slopes = old


if __name__ == '__main__':
    out, pv = sys.argv[1], sys.argv[2]
    turf(out)
    preview(out, pv, 'turf', 2.5, 1.9, light=(-.6, -.45, .62)); maps_sheet(out, pv, 'turf'); tiles4(out, pv, 'turf', 1.9)
    timer('预览')
