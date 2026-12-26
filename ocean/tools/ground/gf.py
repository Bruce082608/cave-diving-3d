from gk import *
from gk import _wo, _pn
from gs import _bits, bits, scatter, spread, finish


def cells(x, y, seed, jit=.6):
    """任意坐标上的细胞噪声（不要求周期，坐标须对瓦片平移不变）。"""
    return _wo(x.astype(np.float32), y.astype(np.float32), 4096, 4096, seed, jit)


def frac(a, k):
    return np.modf(a * k)[0]


def pick(r, cols):
    """按 0..1 随机数从色表取色（块内同色）。"""
    t = np.array([rgb(c) for c in cols])
    return t[np.minimum((r * len(cols)).astype(int), len(cols) - 1)]


def lum(c, k):
    return c * k[..., None].astype(np.float32)


def reef(out):
    N, tile = 2048, 2.2
    px = tile / N
    rng = np.random.default_rng(31)
    U, V = grid(N)
    # ---- 骨架：反复生长，圆包之间留尖缝；缝加深，再掏出不规则的空洞
    u = U + .014 * fb(U, V, 6, 1, 4); v = V + .014 * fb(U, V, 6, 2, 4)
    h = .042 * fb(u, v, 6, 3, 2)
    h = grow(h + .046 * fb(u, v, 10, 4, 2), .070, px)
    gap = blur(h, 24) - h
    h = h - .045 * ss(.004, .018, gap)
    cav = fb(u, v, 12, 44, 4)
    h = h - .055 * ss(.60, .84, cav)
    coarse = np.clip(.75 + .75 * fb(U, V, 7, 41, 3), .15, 1.5)          # 有的地方圆滑，有的地方疙瘩密
    h = grow(h + .020 * fb(u, v, 25, 5, 2) * (.6 + .4 * coarse), .026, px)
    u2 = u + .004 * fb(U, V, 40, 42, 3); v2 = v + .004 * fb(U, V, 40, 43, 3)
    h = h + .0115 * coarse * (.6 * fb(u2, v2, 52, 6, 3) + .5 * fb(u2, v2, 40, 40, 3, kind='r'))
    h = grow(h, .009, px)
    rel = np.clip((h - blur(h, 60)) / .014, -1.5, 1.5)
    r2 = np.clip((h - blur(h, 14)) / .0035, -1.5, 1.5)
    timer('骨架')
    f1 = fb(U, V, 70, 11, 4); f2 = fb(U, V, 260, 12, 3); f0 = fb(U, V, 11, 13, 5)
    g1 = blur(rng.standard_normal((N, N)).astype(np.float32), 1.0); g1 /= g1.std()
    # ---- 底子：凸处壳状珊瑚藻，凹处与坡面草皮藻，边界呈分形
    T = -.36 * rel - .24 * r2 + .42 * fb(U, V, 8, 14, 5) + .30 * fb(U, V, 27, 50, 4) + .42 * f1 + .24 * f2 + .02
    kt = ss(-.12, .20, T)                                  # 1 草皮
    M = colony(U + .006 * fb(U, V, 20, 9, 3), V + .006 * fb(U, V, 20, 10, 3), 25, 6, rel, [(1, 0, 1)], .5, 1.4)
    ce = tile / 25
    ed = (M[1] - M[0]) * .5 * ce; id2 = M[2]
    X2, Y2 = M[6] * ce, M[7] * ce
    hue = np.clip(.5 + .28 * fb(U, V, 12, 15, 5) + .85 * (id2 - .5) + .10 * f1, 0, 1)
    a = ramp(hue, [(0, '#855f61'), (.22, '#98716f'), (.40, '#7e656e'), (.58, '#9f807a'), (.74, '#846b70'), (.88, '#ab9187'), (1, '#91736b')])
    kn = cells(X2 / .0098 + 31 * id2, Y2 / .0098, 14, .9)
    knob = np.clip(1 - kn[0] / .75, 0, 1) ** 1.3 * ss(.25, .7, frac(id2, 5.1))
    sp = cells(U * tile / .0042 % 4096, V * tile / .0042 % 4096, 15, .9) if False else _wo((U * 520).astype(np.float32), (V * 520).astype(np.float32), 520, 520, 15, .9)
    a = lum(a, 1 + .20 * f1 + .19 * f2 + .08 * g1 + .20 * knob + .10 * f0 + .12 * np.clip(r2, -1, 1))
    a = over(a, '#cdb6ae', .55 * ss(.42, .20, sp[0]) * ss(.70, .80, sp[2]) * ss(-.2, .4, f0))
    a = over(a, '#5d4247', .45 * ss(.40, .18, sp[0]) * ss(.12, .05, sp[2]))
    live = ss(.45, .75, frac(id2, 7.7)) * ss(-.5, .2, f0 + f1)           # 只有一部分片还在长，长的那边发白
    pale = 1.15 * ss(.0046, .0014, ed + .0006 * f2) * (.30 + .70 * live) * (.85 + .4 * f1) + .75 * np.exp(-((T + .10) / .055) ** 2) * ss(-.1, .5, f0)
    a = over(a, '#e0cdc4', .74 * pale)
    a = over(a, '#cdb9ae', .30 * ss(.3, .9, f1 + .6 * f2))
    timer('壳状藻')
    ang = tau * (fb(U, V, 13, 16, 3) * .9 + .15 * fb(U, V, 50, 17, 2))
    fib = lic(rng, N, ang, 4)
    tw = _wo((U * 300 + 3 * fb(U, V, 60, 48, 2)).astype(np.float32), (V * 300 + 3 * fb(U, V, 60, 49, 2)).astype(np.float32), 300, 300, 18, .95)
    tuft = np.clip(1.1 - 1.9 * tw[0], -1, 1) * .7 + .5 * fb(U, V, 95, 18, 3)
    b = ramp(np.clip(.5 + .5 * fb(U, V, 7, 19, 4), 0, 1), [(0, '#5b5038'), (.35, '#6d5f43'), (.6, '#786a4e'), (.8, '#696144'), (1, '#85775e')])
    b = b * (1 - ss(.5, -.6, tuft)[..., None] * np.array([.42, .46, .50], np.float32))
    b = over(b, '#9a8c62', .45 * ss(.25, .95, tuft + .3 * fib))
    b = lum(b, 1 + .17 * fib + .16 * tuft + .22 * f2 + .12 * f0 + .10 * g1)
    b = over(b, '#ab9a7a', .45 * ss(.30, 1., -tuft + .5 * f1 - .25 * fib + .3 * f0))
    c = mix(a, b, kt[..., None])
    rough = mix(.66 + .08 * f1, .95, kt)
    dh = (1 - kt) * (.0042 * knob + .0012 * f1 + .0005 * f2 + .0028 * ss(.0045, .0008, ed) * live - .0010 * ss(.0020, 0, ed) * (1 - live)) + kt * (.0030 * tuft + .0008 * fib)
    timer('草皮')
    # ---- 裸岩：啃食后的灰白石灰岩，零碎分布
    kb = ss(.42, .92, fb(U, V, 14, 45, 5) + .25 * rel + .2 * f1)
    a = lum(np.tile(np.array([.40, .345, .262], np.float32), (N, N, 1)), 1 + .16 * f0 + .24 * f1 + .18 * f2 + .06 * g1)
    c = mix(c, a, (kb * .66)[..., None])
    dh += kb * .0014 * f2
    h = h + dh
    # ---- 包壳珊瑚：离散的群体，杯口成排
    K = colony(U + .010 * fb(U, V, 9, 7, 3), V + .010 * fb(U, V, 9, 8, 3), 15, 5, rel, [(.80, 0, 1.15), (.20, .22, .92)], .42, 1.5)
    cell = tile / 15
    id1 = K[2]; X, Y = K[6] * cell, K[7] * cell
    e = np.where(K[3] == 1, np.where(K[5] == 1, 9, (K[1] - K[0]) * .5 * cell), -(K[1] - K[0]) * .5 * cell)
    seam = np.where((K[3] == 1) & (K[5] == 1), (K[1] - K[0]) * .5 * cell, 9.)
    e = np.minimum(e, seam * 3 + .001)
    k = ss(-.0004, .0010, e)
    fam = np.minimum((id1 * 6).astype(int), 5)
    sz = np.array([.0092, .0068, .0058, .0078, .0104, .0064])[fam]
    wob = .0011 * np.stack([fb(U, V, 60, 20, 2), fb(U, V, 60, 21, 2)])
    pc = cells((X + wob[0]) / sz + 9 * id1, (Y + wob[1]) / sz, 22, .62)
    r = pc[0]; wall = np.clip((pc[1] - pc[0]) / .5, 0, 1)
    ridge = np.where(fam % 2 == 0, 1 - ss(0, .42, wall), np.exp(-((r - .34) / .12) ** 2))      # 共壁型 / 独立杯型
    pit = ss(.30, .08, r)
    B = pick(id1, ['#8a7049', '#7d7252', '#7d6a6c', '#9a8567', '#77704f', '#8f7362'])
    Cn = pick(id1, ['#59452e', '#534d38', '#544547', '#6a563f', '#5c5a3b', '#5f463b'])
    Rm = pick(id1, ['#b0966d', '#a19672', '#a18d8d', '#bda98a', '#99936c', '#b39480'])
    a = lum(B, 1 + .14 * f1 + .05 * g1 + .12 * f0)
    a = mix(a, Rm, (.70 * ridge)[..., None]); a = mix(a, Cn, (.80 * pit)[..., None])
    a = over(a, '#cbbb9d', .55 * ss(.0060, .0010, np.where(K[5] == 1, 9, e) + .0015 * f1))
    dead = ss(.55, .8, fb(U, V, 15, 46, 5) - .15 * rel)           # 群体上局部死亡，被草皮占据
    a = mix(a, b * 1.05, (.85 * dead)[..., None])
    c = mix(c, a, k[..., None])
    dome = 1 - (1 - np.clip(e / .04, 0, 1)) ** 2
    h = mix(h, blur(h, 9), k * .8)
    h = h + k * (.0075 * ss(0, .0045, e) + .012 * dome + (.0019 * ridge - .0024 * pit) * ss(.001, .006, e) * (sz / .008) * (1 - .7 * dead))
    rough = mix(rough, .68 - .10 * pit, k * (1 - dead))
    timer('珊瑚')
    # ---- 海绵皮壳：小片，偏好凹处；出水孔带浅沿，沟纹汇向孔
    K = colony(U + .008 * fb(U, V, 12, 27, 3), V + .008 * fb(U, V, 12, 28, 3), 34, 8, rel, [(.955, 0, 1.2), (.045, -.35, .80)], .45, 1.5)
    cell = tile / 34; id1 = K[2]
    e = np.where(K[3] == 1, np.where(K[5] == 1, .02, (K[1] - K[0]) * .5 * cell), -.01)
    ks = ss(-.0003, .0009, e)
    os_ = cells(K[6] * cell / .020 + 5 * id1, K[7] * cell / .020, 23, .8)
    hole = ss(.13, .085, os_[0]); rim = np.exp(-((os_[0] - .155) / .035) ** 2)
    canal = ss(.55, .95, np.cos(np.arctan2(os_[4], os_[3]) * 5 + 2.5 * f1)) * ss(.60, .18, os_[0]) * (1 - hole)
    a = pick(id1, ['#a26a48', '#6f6176', '#96594a', '#9a8456', '#6f4b49', '#a27753', '#766a7b'])
    a = lum(a, (1 + .14 * f1 + .07 * g1 + .12 * fb(U, V, 40, 24, 2)) * (1 - .28 * canal - .80 * hole) * (1 - .35 * ss(.004, 0, e)))
    a = over(a, '#d8b795', .30 * rim)
    a = mix(a, b, (.7 * ss(.45, .8, fb(U, V, 34, 47, 4)))[..., None])
    c = mix(c, a, ks[..., None])
    h = mix(h, blur(h, 6), ks * .7) + ks * (.0048 * ss(0, .008, e) + .0022 * rim - .0065 * hole - .0008 * canal + .0011 * fb(U, V, 45, 25, 2))
    rough = mix(rough, .56, ks)
    timer('海绵')
    # ---- 钻孔：蛀孔、双壳类钥匙孔、较大的空洞
    pit = np.zeros((N, N), np.float32); rimw = np.zeros((N, N), np.float32)
    def holes(n, lo, hi, deep, dens=None, asp=1.):
        for x, y in spread(rng, n, N, dens, 10):
            R = (lo + (hi - lo) * rng.random() ** 2) / px; an = rng.random() * tau; q = rng.uniform(asp, 1)
            m = int(R * 2.4) + 2; X0, Y0 = int(x), int(y)
            jj, ii = np.mgrid[-m:m + 1, -m:m + 1].astype(np.float32)
            a_, b_ = ii * math.cos(an) + jj * math.sin(an), (-ii * math.sin(an) + jj * math.cos(an)) / q
            t_ = np.arctan2(b_, a_)
            r = np.hypot(a_, b_) / R * (1 + .14 * np.sin(2 * t_ + x) + .10 * np.sin(3 * t_ + y) + .07 * np.sin(5 * t_ + x * 2))
            ix = np.ix_((Y0 + np.arange(-m, m + 1)) % N, (X0 + np.arange(-m, m + 1)) % N)
            kk = ss(1.12, .70, r); pit[ix] = np.maximum(pit[ix], kk); h[ix] -= kk * R * px * deep
            rimw[ix] = np.maximum(rimw[ix], np.exp(-((r - 1.25) / .22) ** 2) * .8)
    low = .3 + .7 * ss(.2, -.8, rel)
    dp = pit.copy(); holes(22, .022, .040, .55, None, .30); pit[:] = dp + .35 * (pit - dp)
    holes(700, .0012, .0034, 2.6); holes(150, .0030, .0065, 1.9, None, .55); holes(74, .007, .021, 1.7, low ** 2, .5)
    # 鹦嘴鱼啃痕：成对的浅槽，露出白石
    scar = np.zeros((N, N), np.float32)
    for x, y in spread(rng, 190, N, .25 + .75 * ss(-.2, .8, rel), 10):
        an = rng.random() * tau; L = rng.uniform(.0040, .0090) / px; w = rng.uniform(.0012, .0022) / px; g = w * rng.uniform(1.15, 1.5); m = int(L + 6); X0, Y0 = int(x), int(y)
        jj, ii = np.mgrid[-m:m + 1, -m:m + 1].astype(np.float32)
        a_, b_ = ii * math.cos(an) + jj * math.sin(an), -ii * math.sin(an) + jj * math.cos(an)
        kk = np.maximum(ss(1.1, .7, np.hypot(a_ / L, (b_ - g) / w)), ss(1.1, .7, np.hypot((a_ - .15 * L) / (L * .9), (b_ + g) / w)))
        ix = np.ix_((Y0 + np.arange(-m, m + 1)) % N, (X0 + np.arange(-m, m + 1)) % N)
        scar[ix] = np.maximum(scar[ix], kk * rng.uniform(.2, .9))
    h -= .0011 * scar
    c = over(c, '#cfc3ae', .70 * scar * (1 + .3 * f1))
    c = over(c, '#bfae98', .20 * rimw)
    timer('孔与啃痕')
    # ---- 沟缝积沙；整体蒙一层薄沉积，把颜色拢在一起
    lo = blur(h, 20) - h
    silt = ss(.35, .95, ss(.004, .016, lo) + .35 * f0 + .25 * f1 - .15) * (1 - pit)
    c = over(c, '#a99a7e', .55 * silt)
    c = over(c, '#8f826c', .16 + .14 * ss(-.5, .8, f0 + .5 * f1 - .4 * r2))
    rough = mix(rough, .95, silt * .7)
    c = lum(c, 1 - .84 * pit)
    rough = mix(rough, .95, pit)
    ID = np.full((N, N), -1, np.int32); P = np.zeros((N, N), np.float32); Q = P.copy(); bt = []
    H = h.astype(np.float64)
    bits(rng, H, ID, P, Q, bt, scatter(rng, 5200, .06 + silt + .10 * kt, N), px, (.0010, .0042), (.45, .95), .5, [0, 0, 3], .4)
    n0 = sum(len(t) for t in bt)
    cl = spread(rng, 40, N, low); pos = np.concatenate([q + rng.normal(0, .011 / px, (rng.integers(9, 26), 2)) for q in cl]) % N
    bits(rng, H, ID, P, Q, bt, pos, px, (.0030, .0056), (.75, .98), .30, [3], .0, .45)
    n1 = sum(len(t) for t in bt)
    cl = spread(rng, 30, N, low * (kt + .1)); pos = np.concatenate([q + rng.normal(0, .024 / px, (rng.integers(6, 17), 2)) for q in cl]) % N
    bits(rng, H, ID, P, Q, bt, pos, px, (.0095, .0230), (.88, 1.), .42, [6], .1, .22)
    bt = np.concatenate(bt)
    m = ID >= 0; q = bt[ID[m]]; hal = ID[m] >= n0
    sm = ramp((q[:, 10] * 7.13) % 1, [(0, '#d9cfbb'), (.45, '#b8a98d'), (.7, '#94866f'), (.85, '#ab7f70'), (1, '#655b4f')])
    gr = lum(ramp(q[:, 11], [(0, '#717a4b'), (.5, '#606c43'), (.85, '#858a5c'), (1, '#b3b18e')]), 1.05 - .35 * np.hypot(P[m], Q[m]))
    rr = np.hypot(P[m], Q[m]); fan = ID[m] >= n1
    fa = ramp(q[:, 11], [(0, '#7d6440'), (.4, '#8d7550'), (.7, '#6e5a3c'), (1, '#9a865e')])
    fa = lum(fa, (.72 + .38 * rr) * (1 + .13 * np.cos(rr * 26 + q[:, 10] * 9)))
    fa = over(fa, '#cbbd98', .55 * ss(.86, .98, rr))
    gr = np.where(fan[:, None], fa, gr)
    c[m] = np.where(hal[:, None], gr, mix(c[m], sm, .85))
    rough[m] = np.where(hal, .6, .8)
    timer('碎屑')
    c = flatten(c, N / 7, .6)
    finish('reef', blur(H.astype(np.float32), .6), np.clip(c, 0, 1), blur(rough.astype(np.float32), .8), px, out, bump=1.08, aor=.13, aok=1.5, lim=2.2)


if __name__ == '__main__':
    out, pv = sys.argv[1], sys.argv[2]
    reef(out)
    preview(out, pv, 'reef', 2.2, 1.7); maps_sheet(out, pv, 'reef'); tiles4(out, pv, 'reef', 1.7)
    timer('预览')
