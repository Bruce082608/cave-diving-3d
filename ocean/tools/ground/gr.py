from gk import *
from gk import _pn, _wo, _samp, _env, _ao
from gs import _bits, bits, scatter, spread, finish

@njit(cache=True, fastmath=True)
def _seg(X, Y, g, jag):
    """一段变径断枝在 (X,Y) 处的上表面高、下表面高、沿轴位置、横向 -1..1。不在内返回 z=-9。"""
    ex, ey = g[4] - g[0], g[5] - g[1]
    L = np.sqrt(ex * ex + ey * ey) + 1e-9
    ex /= L; ey /= L
    u = (X - g[0]) * ex + (Y - g[1]) * ey
    d = -(X - g[0]) * ey + (Y - g[1]) * ex
    rm = 1.35 * max(g[3], g[7])
    if np.abs(d) > rm or u < -rm or u > L + rm:
        return -9., 0., 0., 0.
    t = min(1., max(0., u / L))
    s = g[8] + (g[9] - g[8]) * t
    r = (g[3] + (g[7] - g[3]) * t) * (1 + .09 * np.sin(s * 118 + jag * 40) + .07 * np.sin(s * 231 + jag * 90 + d * 160) + .035 * np.sin(s * 487 + jag * 170 - d * 420))
    za = g[2] + (g[6] - g[2]) * t
    o = -u if u < 0 else (u - L if u > L else 0.)
    q = r * r - d * d
    if q <= 0:
        return -9., 0., 0., 0.
    if o > 0:
        cut = g[10] if u < 0 else g[11]
        if cut > 0:                   # 断口：近乎平齐，边缘参差
            c = r * (.12 + .16 * np.sin(d / r * 3.1 + jag * 50) + .10 * np.sin(d / r * 7.7 + jag * 130))
            if o > c:
                return -9., 0., 0., 0.
        else:
            q -= o * o
            if q <= 0:
                return -9., 0., 0., 0.
    z = np.sqrt(q)
    return za + z, za - z, s, d / r


@njit(cache=True, fastmath=True)
def _drop(H, ID, S, T, pc, sg, px, k0, zmax):
    """逐件落下：沿主轴求支撑线（重心两侧各一个接触点），再盖到高度场。pc: x y 角 首段 段数 半长 下沉 随机。"""
    N = H.shape[0]
    NB = 31
    G = np.empty(NB)
    for k in range(pc.shape[0]):
        x, y, an, f0, ns, R, sink, jag = pc[k]
        f0, ns = int(f0), int(ns)
        c, s = np.cos(an), np.sin(an)
        rp = int(R / px) + 3
        X0, Y0 = int(np.floor(x)), int(np.floor(y))
        G[:] = -9.
        for j in range(Y0 - rp, Y0 + rp + 1):
            for i in range(X0 - rp, X0 + rp + 1):
                dx, dy = (i + .5 - x) * px, (j + .5 - y) * px
                X, Y = dx * c + dy * s, -dx * s + dy * c
                if np.abs(Y) > R or np.abs(X) > R:
                    continue
                zb = 9.
                for m in range(f0, f0 + ns):
                    a, b, _, _ = _seg(X, Y, sg[m], jag)
                    if a > -8 and b < zb:
                        zb = b
                if zb < 8:
                    v = H[j % N, i % N] - zb
                    q = int((X / R * .5 + .5) * (NB - 1) + .5)
                    if v > G[q]:
                        G[q] = v
        best, slope = -9., 0.
        h = NB // 2
        for a in range(0, h):
            if G[a] < -8:
                continue
            ua = (a / (NB - 1) - .5) * 2 * R
            for b in range(h, NB):
                if G[b] < -8:
                    continue
                ub = (b / (NB - 1) - .5) * 2 * R
                v = (G[a] * ub - G[b] * ua) / (ub - ua)
                if v > best:
                    best = v; slope = (G[b] - G[a]) / (ub - ua)
        if best < -8 or best > zmax:
            continue
        slope = max(-.6, min(.6, slope))
        for j in range(Y0 - rp, Y0 + rp + 1):
            for i in range(X0 - rp, X0 + rp + 1):
                dx, dy = (i + .5 - x) * px, (j + .5 - y) * px
                X, Y = dx * c + dy * s, -dx * s + dy * c
                if np.abs(Y) > R or np.abs(X) > R:
                    continue
                zt, ss_, tt, e = -9., 0., 0., 0.
                for m in range(f0, f0 + ns):
                    a, _, u, d = _seg(X, Y, sg[m], jag)
                    if a > zt:
                        zt = a; ss_ = u + (m - f0) * .31; tt = d
                if zt > -8:
                    z = best + slope * X + zt - sink
                    jj, ii = j % N, i % N
                    if z > H[jj, ii]:
                        H[jj, ii] = z; ID[jj, ii] = k + k0; S[jj, ii] = ss_; T[jj, ii] = tt


def sticks(rng, n, Lr, Rr, fork=.3, knob=.8):
    """鹿角珊瑚断枝骨架：主轴 2–3 段微弯、渐细，部分带侧枝。返回每件的段表。"""
    pcs, segs = [], []
    for k in range(n):
        L = Lr[0] + (Lr[1] - Lr[0]) * rng.random() ** 1.7
        r0 = rng.uniform(*Rr) * (.75 + .45 * (L - Lr[0]) / (Lr[1] - Lr[0] + 1e-9))
        r1 = r0 * rng.uniform(.55, .95)
        f0, m = len(segs), 3
        a, x, y = 0., -L / 2, 0.
        bend = rng.normal(0, .16)
        pts = [(x, y)]
        for i in range(m):
            a += bend + rng.normal(0, .06)
            x += math.cos(a) * L / m; y += math.sin(a) * L / m
            pts.append((x, y))
        p = np.array(pts); p -= p.mean(0)
        rs = np.linspace(r0, r1, m + 1)
        tip = rng.random() < .25
        for i in range(m):
            segs.append([*p[i], 0, rs[i], *p[i + 1], 0, rs[i + 1], i * L / m, (i + 1) * L / m, 1. if i == 0 else -1., (-1. if tip else 1.) if i == m - 1 else -1.])
        nb = rng.choice([1, 2, 3], p=[.62, .28, .10]) if rng.random() < fork and L > Lr[0] * 1.3 else 0
        far = np.abs(p).max()
        for q in range(nb):
            t = rng.uniform(.18, .82); i = min(int(t * m), m - 1); o = mix(p[i], p[i + 1], t * m - i)
            d = p[i + 1] - p[i]; an = math.atan2(d[1], d[0]) + rng.choice([-1, 1]) * rng.uniform(.6, 1.15)
            l = L * rng.uniform(.14, .5); rr = mix(r0, r1, t) * rng.uniform(.62, .9)
            e = o + np.array([math.cos(an), math.sin(an)]) * (l + rr)
            segs.append([*o, 0, rr, *e, rng.uniform(-.2, .55) * l, rr * rng.uniform(.6, .9), .2, .2 + l, -1., 1. if rng.random() < .7 else -1.])
            far = max(far, np.abs(e).max())
        for q in range(rng.poisson(knob * L / .05)):      # 折断的侧枝残茬
            t = rng.uniform(.06, .96); i = min(int(t * m), m - 1); o = mix(p[i], p[i + 1], t * m - i)
            an = rng.random() * tau; rr = mix(r0, r1, t) * rng.uniform(.42, .72); l = mix(r0, r1, t) * rng.uniform(.75, 1.7)
            e = o + np.array([math.cos(an), math.sin(an)]) * l
            segs.append([*o, 0, rr * 1.15, *e, rng.uniform(-.1, .9) * l, rr, .25, .25 + l, -1., 1. if rng.random() < .6 else -1.])
            far = max(far, np.abs(e).max())
        pcs.append([f0, len(segs) - f0, far + r0 * 1.4, r0])
    return np.array(pcs, float), np.array(segs, float)


def lumps(rng, n, Rr):
    """团块：几个互相咬合的球，磨圆的块状珊瑚、礁屑。"""
    pcs, segs = [], []
    for k in range(n):
        R = Rr[0] + (Rr[1] - Rr[0]) * rng.random() ** 1.8
        f0 = len(segs)
        for i in range(rng.integers(3, 6)):
            a = rng.random() * tau; d = R * rng.uniform(.1, .62); r = R * rng.uniform(.42, .72)
            o = np.array([math.cos(a) * d * 1.25, math.sin(a) * d * .8]); e = o + rng.normal(0, R * .22, 2)
            segs.append([*o, rng.normal(0, .06) * R, r, *e, 0, r * rng.uniform(.7, 1), i * .02, i * .02 + .01, -1., -1.])
        pcs.append([f0, len(segs) - f0, R * 1.75, R])
    return np.array(pcs, float), np.array(segs, float)


def drop(rng, sc, pcs, segs, pos, px, sink, cls, zmax=.030):
    """sc: 场景字典。cls 为这一批的类别号，写进 tab 供上色。"""
    n = len(pcs)
    it = np.stack([pos[:, 0], pos[:, 1], rng.random(n) * tau, pcs[:, 0], pcs[:, 1], pcs[:, 2], pcs[:, 3] * rng.uniform(*sink, n), rng.random(n)], 1)
    k0 = sum(len(t) for t in sc['tab'])
    _drop(sc['H'], sc['ID'], sc['S'], sc['T'], it, segs, px, k0, zmax)
    sc['tab'].append(np.stack([np.full(n, cls, float), rng.random(n), rng.random(n), rng.random(n), pcs[:, 3], it[:, 7]], 1))


def rubble(out):
    N, tile = 2048, 1.6
    px = tile / N
    rng = np.random.default_rng(21)
    U, V = grid(N)
    z = np.zeros((N, N), np.float32)
    bed = .006 * fb(U, V, 3, 1, 4) + .002 * fb(U, V, 14, 2, 4)
    sc = dict(H=bed.astype(np.float64), ID=np.full((N, N), -1, np.int32), S=z.copy(), T=z.copy(), tab=[])
    # 由小到大、由下到上落；越界高的跳过，避免叠成塔
    for n_, L_, R_, f_, sk, zm in ((1300, (.012, .036), (.0034, .0062), .10, (.1, .7), .02), (0, (.012, .030), 0, 0, (.2, .9), .02), (1050, (.026, .075), (.0050, .0090), .35, (.1, .7), .024),
                                   (1, (.020, .040), 0, 0, (.4, 1.), .024), (430, (.050, .120), (.0070, .0125), .60, (.05, .6), .026), (26, (.085, .150), (.0125, .0175), .75, (.3, .9), .028), (620, (.018, .068), (.0044, .0082), .30, (0, .4), .036)):
        if R_:
            p, s = sticks(rng, n_, L_, R_, f_)
        else:
            n_ = (420, 130)[n_]; p, s = lumps(rng, n_, L_)
        drop(rng, sc, p, s, spread(rng, n_, N, cand=6), px, sk, 0 if R_ else 1, zm)
    p, s = sticks(rng, 34, (.035, .070), (.0018, .0036), 0, 0); drop(rng, sc, p, s, spread(rng, 34, N), px, (0, .2), 2)      # 海胆刺
    H, ID, S, T = sc['H'], sc['ID'], sc['S'], sc['T']
    tab = np.concatenate(sc['tab'])
    timer('落枝')
    hit = ID >= 0
    q = tab[np.maximum(ID, 0)]
    cls, r1, r2, r3, rad = (q[..., i].astype(np.float32) for i in range(5))
    # 物件自身坐标：沿轴、周向（米），加每件的随机偏移
    lump = cls == 1
    a = np.where(lump, U * tile, S + r1 * 7.3); b = np.where(lump, V * tile, np.arcsin(np.clip(T, -1, 1)) * rad + r2 * 5.1)
    W = _wo((a / .0040).astype(np.float32), (b / .0036).astype(np.float32), 4096, 4096, 5, .55)
    cup = np.clip(1 - W[0] / .62, 0, 1) ** .7           # 珊瑚杯小突起
    wear = ss(-.2, .5, fb(U, V, 12, 5, 4) + (r3 - .5) * 1.4)     # 磨蚀程度
    k = hit & (cls < 1.5)
    H = H + np.where(k, (.0013 + .0005 * r1) * cup * (1 - .65 * wear) + .0007 * fb(U, V, 150, 6, 3), 0)
    timer('杯')
    Hp = H.astype(np.float32)
    # 沙填到枝条之间：水平面 + 缓起伏，贴着物件略抬高
    lev = np.percentile(Hp, 33) + .0050 * fb(U, V, 5, 8, 4) + .0012 * fb(U, V, 40, 9, 3)
    lo = blur(np.maximum(Hp - lev, 0), 9)
    lev = lev + np.minimum(lo * .55, .004)
    lev = np.where(hit, lev, np.maximum(lev, Hp + .001))
    g1 = blur(rng.standard_normal((N, N)).astype(np.float32), .8); g1 /= g1.std()
    g2 = blur(rng.standard_normal((N, N)).astype(np.float32), 2.); g2 /= g2.std()
    lev = lev + .00010 * g1 + .00026 * g2
    w = ss(-.0004, .0009, lev - Hp)            # 1 为沙
    H = np.where(lev > Hp, lev, Hp).astype(np.float64)
    sandy = w
    ID2 = np.full((N, N), -1, np.int32); P = z.copy(); Q = z.copy(); bt = []
    dens = np.clip(sandy, .02, 1)
    bits(rng, H, ID2, P, Q, bt, scatter(rng, 26000, dens, N), px, (.0007, .0034), (.45, .95), .55, [0, 0, 0, 3], .45)
    bits(rng, H, ID2, P, Q, bt, scatter(rng, 5200, dens, N), px, (.0022, .0075), (.4, .9), .42, [0, 0, 3, 4, 4], .40)
    bits(rng, H, ID2, P, Q, bt, scatter(rng, 2600, .25 + dens, N), px, (.0035, .0105), (.35, .9), .55, [0, 0, 4], .35)
    bits(rng, H, ID2, P, Q, bt, spread(rng, 80, N, .15 + dens), px, (.007, .019), (.80, .98), .42, [1], .22)
    bits(rng, H, ID2, P, Q, bt, spread(rng, 60, N, .15 + dens), px, (.007, .018), (.34, .50), .95, [2], .32)
    bt = np.concatenate(bt)
    timer('沙与碎壳')
    # ---- 颜色
    c = np.array([.585, .520, .415], np.float32) * (1 + .06 * fb(U, V, 9, 31, 5) + .05 * g1 + .05 * g2)[..., None]
    fine = fb(U, V, 90, 32, 4)
    n1 = _pn((a / .016).astype(np.float32), (b / .012).astype(np.float32), 4096, 4096, 33)
    n2 = _pn((a / .005).astype(np.float32), (b / .005).astype(np.float32), 4096, 4096, 34)
    n = .7 * n1 + .35 * n2 + .25 * fine
    weather = ramp(r1, [(0, '#b9ad95'), (.25, '#a3967e'), (.5, '#958871'), (.75, '#8b7f6a'), (1, '#b0a289')])
    white = ramp(r2, [(0, '#e2d8c4'), (1, '#cfc2a8')])
    turf = ramp(r2, [(0, '#857a60'), (.45, '#766d55'), (.8, '#7d7859'), (1, '#8a7c62')])
    cca = ramp(r2, [(0, '#a98482'), (.35, '#9e7a7b'), (.6, '#b08f88'), (.8, '#93777d'), (1, '#b09282')])
    # 底色：多数灰褐，少数新断的白；其上长草皮和壳状藻
    p = weather * (1 - (r3 < .09)[..., None]) + white * (r3 < .09)[..., None]
    p = p * (1 + .10 * fine + .13 * n2)[..., None]
    kt = ss(-.05, .35, n + (r3 - .58) * 2.0 - .55 * (1 - np.sqrt(1 - np.minimum(T * T, 1))) - .9 * (r3 < .09))
    p = mix(p, turf * (1 + .28 * n2 + .18 * fine)[..., None], (kt * .85)[..., None])
    m = n * 1.0 + (np.modf(r1 * 13.7)[0] - .82) * 1.7 - .8 * (r3 < .10)
    kc = ss(.02, .14, m)
    p = mix(p, cca * (1 + .10 * n2 + .08 * fine)[..., None], (kc * .92)[..., None])
    p = over(p, '#cdbab0', .6 * ss(.0, .05, m) * ss(.16, .07, m))
    p = p * (1 + .34 * (cup - .35) * (1 - .6 * wear))[..., None]
    # 断口发白
    p = np.where(lump[..., None], p * (1 + .10 * fb(U, V, 60, 36, 3))[..., None], p)
    sp = ramp((S * 38 + r1) % 1, [(0, '#8a5b48'), (.55, '#986a53'), (.62, '#c4ad93'), (.8, '#c4ad93'), (.9, '#8a5b48'), (1, '#8a5b48')])
    sp = np.where((r2 < .5)[..., None], sp, ramp(r1, [(0, '#7a6d70'), (1, '#8f897c')]))
    p = np.where((cls == 2)[..., None], sp, p)
    # 枝条上落的薄沙
    dust = ss(.05, .75, fb(U, V, 18, 37, 4) + .6 * ss(.012, 0, Hp - lev) - .35 * np.abs(T)) * .60
    p = mix(p, c, dust[..., None])
    c = mix(p, c, sandy[..., None])
    h2 = ID2 >= 0
    q = bt[ID2[h2]]
    kind = q[:, 7]
    sm = ramp((q[:, 10] * 7.13) % 1, [(0, '#f2ebdc'), (.30, '#e6dbc4'), (.52, '#cbb999'), (.66, '#b09d80'), (.76, '#948672'), (.84, '#746b5c'), (.89, '#cf9f90'), (.93, '#b87a6c'), (.965, '#83624f'), (1, '#55504a')])
    pp, qq = P[h2], Q[h2]
    rib = np.where(kind == 1, .84 + .12 * np.cos((pp + 1) * (10 + 14 * q[:, 11])) + .16 * np.cos(np.arctan2(qq, pp + .95) * (18 + 10 * q[:, 10])), 1.)
    rib = np.where(kind == 2, .74 + .34 * np.sin(((1 - pp).clip(0) ** .7 * (5 + 4 * q[:, 10])) % 1 * math.pi), rib)
    shell = ramp(q[:, 11], [(0, '#f2e8d6'), (.4, '#e6d2b4'), (.58, '#cfa988'), (.72, '#bd8a76'), (.86, '#8f7259'), (1, '#e3d3c9')])
    sm = np.where(((kind == 1) | (kind == 2))[:, None], shell, sm) * (rib * (1 + .05 * g2[h2]))[:, None]
    c[h2] = mix(c[h2], sm, .92)
    c = flatten(c, N / 8, .7)
    rough = mix(.86 + .08 * kt, .95, sandy)
    rough = np.where(kc * (1 - sandy) > .5, .70, rough)
    rough[h2] = np.where((kind == 1) | (kind == 2), .46, .74)
    timer('上色')
    finish('rubble', blur(H.astype(np.float32), .6), np.clip(c, 0, 1), blur(rough.astype(np.float32), .8), px, out, bump=1., aor=.05, lim=1.6)


if __name__ == '__main__':
    out, pv = sys.argv[1], sys.argv[2]
    rubble(out)
    preview(out, pv, 'rubble', 1.6, 1.15); maps_sheet(out, pv, 'rubble'); tiles4(out, pv, 'rubble', 1.15)
    timer('预览')
