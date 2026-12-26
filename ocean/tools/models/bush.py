"""海边灌丛。bush_a 高 1.3 m：草海桐，枝梢一簇簇匙形厚叶，叶缘微卷，夹着半边白花和白果；
bush_b 高 2.4 m：露兜树，斜撑的支柱根，几个头各顶一丛螺旋排列的剑叶，叶中段折垂，挂菠萝样的聚合果。"""
from _leaf import *

SPOON = ([0, .10, .30, .52, .74, .90, 1], [.10, .16, .42, .80, 1., .86, .0])
SPOON_F = (np.array([(0, 0), (.50, .32), (1, .70), (.62, .95), (0, 1), (-.62, .95), (-1, .70), (-.50, .32)]), np.array([(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 5), (0, 5, 6), (0, 6, 7)]))


def textures(name, sp):
    return (tex_a if name == 'bush_a' else tex_b)(sp['seed'])


# ------------------------------------------------------------------ 草海桐
def tex_a(s):
    T = Sheet(2048)
    T.put('bark', 0, 0, **look(paint_smoothbark(256, 1024, s, '#8d8170', '#b1a690', crack=.35, ring=.8, lk=.35, mk=.25)), size=(.12, .5), wrap=(True, True))
    T.put('twig', 256, 0, **look(paint_smoothbark(96, 1024, s + 1, '#8c9360', '#b3ae7c', crack=.2, ring=.7, lk=.1, mk=.1)), size=(.05, .4), wrap=(True, False))
    kw = dict(pairs=6, slope=.30, arch=.16, quilt=.0007, ribw=.075, light=.05, net=.05, gloss=.43, micro=.00003)
    greens = (('g0', '#7fa043', {}), ('g1', '#74973e', {}), ('g2', '#8bab4a', {}), ('g3', '#92a94a', dict(blotch=.45, warm='#a8a652')), ('g4', '#6b8f3a', {}), ('n0', '#a5c062', dict(gloss=.30)), ('y0', '#c0ae4b', dict(warm='#a9853f', blotch=.7)), ('d0', '#8f7449', dict(warm='#6f5436', rib='#b39a6b', gloss=.75, blotch=.5)))
    looks = {}
    for i, (n, b, k) in enumerate(greens + (('u0', '#a5b974', dict(under=True)), ('u1', '#9db26a', dict(under=True)))):
        c, H, r = paint_leaf(224, 512, s + 40 + i * 9, b, **{**kw, 'rib': '#d5dc9c', **k})
        looks[n] = (c, H)
        T.put(n, 360 + (i % 7) * 236, (i // 7) * 516, c, H, (.085, .19), r)
    gs = [looks[q] for q in ('g0', 'g1', 'g2', 'g3', 'g4', 'n0')]
    for i in range(3):
        c, H, r = paint_fan(380, 480, s + 200 + i, gs, SPOON, n=(3, 4, 3)[i], spread=(.66, .85, .5)[i], ratio=.27, dark='#3f5228')
        T.put(f'f{i}', i * 390, 1040, c, H, (.28, .34), r)
        c, H, r = paint_clump(400, 480, s + 300 + i, gs, SPOON, n=170, size=(.26, .38), ratio=.27, dark='#33451f', bright=(.62, 1.15))
        T.put(f'c{i}', i * 410, 1540, c, H, (.5, .6), r)
    # 花瓣：白，中脉淡紫；果：蜡白
    u, v = cellgrid(128, 256)
    c = np.broadcast_to(rgb('#ece8dc'), (256, 128, 3)) * (1 + .05 * pnoise((256, 128), 12, s + 5, 2, 4.))[..., None]
    c = over(over(c, '#a47f9c', .5 * bell(np.abs(u - .5), .07) * smoothstep(1, .3, v)), '#b9b46a', .7 * smoothstep(.2, .0, v))
    T.put('petal', 1300, 1040, c, .0004 * bell(u - .5, .1), (.007, .018), .5)
    c = np.broadcast_to(rgb('#e4e6d3'), (256, 128, 3)) * (1 + .06 * pnoise((256, 128), 30, s + 6, 2))[..., None]
    c = over(c, '#7d8a4b', .8 * smoothstep(.86, .95, v)); c = over(c, '#8c8a5a', .5 * smoothstep(.06, .0, v))
    T.put('berry', 1440, 1040, c, None, (.03, .015), .35, wrap=(True, False))
    return T


def build_a(name, sp, T):
    rng = np.random.default_rng(sp['seed'])
    trunks = [(None, np.array([[0, -.14, 0], [.01, 0, 0], [.05, .14, .02], [.07, .30, .0]]))]
    for i in range(6):          # 贴地就分枝，枝条先铺开再立起
        a = i * tau / 6 + rng.normal(0, .25)
        h = np.array([math.cos(a), 0, math.sin(a)])
        l = rng.uniform(.28, .5)
        trunks.append((2 + i % 2, np.array([[.02, .02, 0], h * l * .5 + [0, .08, 0], h * l + [0, .20 + rng.uniform(0, .06), 0], h * l * 1.35 + [0, .40, 0]])))
    # 叶丛落在不规则的穹面上
    n = 140
    i = np.arange(n) + .5
    y = 1 - i / n * 1.02
    r = np.sqrt(np.clip(1 - y * y, 0, 1))
    d = np.stack([r * np.cos(i * GOLD), y, r * np.sin(i * GOLD)], 1) + rng.normal(0, .05, (n, 3))
    b = 1 + .24 * noise(d, .75, 3) + .08 * noise(d, .33, 4)
    R = np.where(rng.random(n) < .82, rng.uniform(.93, 1.03, n), rng.uniform(.62, .88, n)) * b
    at = d * R[:, None] * [.76, .92, .70] + [.05, .13, 0]
    tr = Tree(trunks, at, rng, step=.075, kill=.13, trop=(0, .10, 0), wild=.22, tipr=.0042, baser=.034, smooth=2)
    tip = tr.tips
    P, D, s = tr.P[tip], tr.T[tip], tr.s[tip]
    ctr = np.array([.05, .10, 0])
    out = unit((P - ctr) * [1, 1.15, 1])
    nt = len(tip)
    kt = np.clip(.88 + .12 * noise(P, .5, 3) + rng.normal(0, .05, nt), .6, 1)
    ph, so = tr.phase(P), tr.soft(s, .05, .6)
    lods = []
    for l in range(3):
        rng = np.random.default_rng(sp['seed'] + 50)
        parts = tr.wood(T, [(.016, 6), (.010, 4), (0, 3)] if l == 0 else [(.012, 5), (0, 3)] if l == 1 else [(0, 3)], (.20, .32, .6)[l], rmin=(0, .0100, .022)[l], thick=.010, tile=.5, shade=lambda p, r: np.interp(p[:, 1], [-.05, .1, .5], [.55, .75, 1])[:, None] * np.ones(3))
        up = unit(out * .75 + D * .3 + [0, .42, 0])
        if l < 2:
            m = ((5, 7), (2, 3))[l]
            cnt = rng.integers(m[0], m[1] + 1, nt)
            i = np.repeat(np.arange(nt), cnt); j = np.concatenate([np.arange(c) for c in cnt])
            N = len(i); q = (j + .5) / cnt[i]
            a = unit(np.cross(up, [.3, .1, .9])); b = np.cross(up, a)
            az = j * GOLD + rng.uniform(0, tau, nt)[i] + rng.normal(0, .12, N)
            el = mix(-.10, 1.12, q ** 1.15) + rng.normal(0, .12, N)
            h = np.cos(az)[:, None] * a[i] + np.sin(az)[:, None] * b[i]
            d_ = h * np.cos(el)[:, None] + up[i] * np.sin(el)[:, None]
            nn = unit(up[i] * np.cos(el)[:, None] - h * np.sin(el)[:, None] + rng.normal(0, .12, (N, 3)))
            L = .182 * rng.uniform(.82, 1.12, N) * mix(1.08, .62, q ** 2) * (1, 1.32)[l]
            W = L * .215 * rng.uniform(.9, 1.1, N) * (1, 1.6)[l]
            B = P[i] - up[i] * ((1 - q) * .045)[:, None] + d_ * (.006 if l == 0 else -.03)
            if l == 0:
                pk = rng.random(N)
                k = np.where((q < .3) & (pk < .10), 6, np.where((q < .3) & (pk < .14), 7, np.where((q > .8) & (pk < .5), 5, rng.integers(0, 5, N))))
                rc = T.rects(['g0', 'g1', 'g2', 'g3', 'g4', 'n0', 'y0', 'd0'], k)
                bk = np.where((k > 5)[:, None], rc, T.rects(['u0', 'u1'], rng.integers(0, 2, N)))
            else:
                rc = bk = T.rects(['f0', 'f1', 'f2'], rng.integers(0, 3, N))
            tn = (kt[i] * rng.uniform(.88, 1, N))[:, None] * (1 - np.array([.08, 0, .10]) * rng.random((N, 1)))
            rg = np.stack([ph[i], so[i], 0 * q, 0 * q + .5], 1)
            sel = (rng.random(N) < sp['fine']) if l == 0 else np.zeros(N, bool)
            for se, tp in ((sel, SPOON_F), (~sel, tpl_hex(.40, .66, .78, .98) if l == 0 else tpl_kite(.60, 1.))):
                if se.any():
                    parts.append(leaves(tp, B[se], d_[se], nn[se], L[se], W[se], rc[se], bk[se], fold=rng.uniform(-.12, .22, se.sum()), bend=rng.uniform(.15, .75, se.sum()), rig=rg[se], soft=.06, tint=tn[se], lift=.0016))
            if l == 0:
                cen, area = B + d_ * (L * .5)[:, None], L * W * 1.35
                # 半边花：五瓣朝一侧展开；果三两粒
                fl = rng.permutation(np.nonzero(out[:, 1] > .1)[0])[:16]
                for z, q_ in enumerate(fl):
                    c = P[q_] + up[q_] * .02 + a[q_] * rng.uniform(-.03, .03) + b[q_] * rng.uniform(-.03, .03)
                    f0, rr = (.5, .5, 0, .5), [ph[q_], so[q_], 0, .5]
                    if z < 10:
                        e = rng.uniform(0, tau) + np.linspace(-1.25, 1.25, 5)
                        dd = np.cos(e)[:, None] * a[q_] + np.sin(e)[:, None] * b[q_] + up[q_] * .55
                        parts.append(leaves(tpl_kite(.6), np.repeat((c + up[q_] * .035)[None], 5, 0), dd, up[q_], .020, .0042, T.rect('petal'), fold=.2, bend=.5, rig=rr, lift=.0006))
                    else:
                        for w in range(3):
                            t_ = np.linspace(0, math.pi, 5)
                            g = lathe(np.stack([np.sin(t_) * .0065, -np.cos(t_) * .0075], 1), 5, T.rect('berry'), axis=up[q_] + rng.normal(0, .3, 3), at=c + up[q_] * .012 + rng.normal(0, .010, 3))
                            g.rig[:] = rr
                            parts.append(g)
        if l < 2:       # 冠内一层暗叶丛，挡住透光的空洞
            k = (46, 30)[l]
            e = np.arange(k) + .5
            y_ = 1 - e / k * .95; r_ = np.sqrt(1 - y_ * y_)
            o = np.stack([r_ * np.cos(e * GOLD), y_, r_ * np.sin(e * GOLD)], 1)
            C = o * np.array([.76, .92, .70]) * rng.uniform(.66, .80, k)[:, None] * (1 + .24 * noise(o, .75, 3))[:, None] + [.05, .10, 0]
            d_ = unit(np.cross(o, rng.normal(0, 1, (k, 3))))
            z = .36 * rng.uniform(.8, 1.2, k)
            parts.append(leaves(tpl_kite(.5), C - d_ * z[:, None] * .5, d_, unit(o + rng.normal(0, .25, (k, 3))), z, z * .46, T.rects(['c0', 'c1', 'c2'], rng.integers(0, 3, k)), fold=-.3, rig=np.stack([tr.phase(C), np.full(k, .28), np.zeros(k), np.full(k, .3)], 1), tint=np.full((k, 3), .50) * [.95, 1, .9]))
        else:
            k = nt
            C = P + out * .02
            nn = unit(out * .75 + [0, .5, 0] + rng.normal(0, .36, (k, 3)))
            d_ = unit(np.cross(nn, rng.normal(0, 1, (k, 3))))
            s2 = .30 * rng.uniform(.75, 1.25, k)
            rg = np.stack([ph, so, 0 * ph, 0 * ph + .5], 1)
            parts.append(leaves((np.array([(-1, .06), (.96, .0), (.08, 1)]), np.array([(0, 1, 2)])), C - d_ * (s2 * .36)[:, None], d_, nn, s2, s2 * .56, T.rects(['c0', 'c1', 'c2'], rng.integers(0, 3, k)), rig=rg, tint=(kt * rng.uniform(.9, 1, k))[:, None] * np.ones(3), lift=.006, fold=0))
        print('  ', [p.tris for p in parts][-3:], sum(p.tris for p in parts))
        lods.append(drop(merge(*parts)))
    k = sp['height'] / lods[0].v[:, 1].max()
    for g in lods:
        g.v = g.v * k
    return finish(lods, cen * k, area * k * k, cell=.07, reach=.8, k=.40, ctr=ctr * k - [0, .1, 0], soft=(.28, .40, .55), ground=((-.05, 0, .12), (.5, .66, 1)), nk=.35)


# ------------------------------------------------------------------ 露兜树
def paint_sword(w, h, seed, base, tip='#a88e5c', dry=.86, pale=.4, under=False, dead=False, mottle=0.):
    """剑叶：M 形槽，平行脉，两缘和背脊有白刺。"""
    u, v = cellgrid(w, h)
    c2 = np.abs(u - .5) * 2
    n1, n2 = pnoise((h, w), 200, seed, 2, 3.), pnoise((h, w), 10, seed + 1, 2, 12.)
    c = np.broadcast_to(rgb(base), (h, w, 3)) * (1 + .12 * n1 + .07 * n2)[..., None]
    vein = np.sin(u * w * tau / 7.5)
    c = lum(c, 1 + .05 * vein)
    c = over(c, '#c9cf9a', (.35 if not under else .6) * bell(c2, .07))
    c = over(c, rgb(base) * [1.3, 1.2, 1.1], .35 * bell(c2 - .5, .16))
    c = over(c, '#e0ddb4', pale * smoothstep(.07, .0, v))
    if mottle:
        c = over(c, tip, mottle * smoothstep(.2, .8, pnoise((h, w), 80, seed + 2, 3, 3.) + .4 * (c2 - .5)))
    e = v + .04 * n1 + .05 * c2
    c = over(over(c, '#6b5330', .7 * bell(e - dry, .014)), tip, .9 * smoothstep(dry, dry + .05, e))
    if dead:
        c = over(c, '#6b5a44', .55 * smoothstep(.0, .7, pnoise((h, w), 60, seed + 4, 2, 6.)))
        c = over(c, '#d0c2a2', .4 * smoothstep(.3, .8, pnoise((h, w), 24, seed + 5, 2, 9.)))
    th = (np.mod(v * 90 + .15 * n1, 1) < .45) & (c2 > .93)
    c = over(c, '#d9d2ae', .8 * th)
    c = over(c, '#55642f', .35 * bell(c2 - .90, .05) * (not dead))
    H = (.0045 * np.abs(c2 - .5) * 2 - .0045) * (1 if not under else -1) * -1 + .00012 * vein + (.001 if dead else .0002) * n2
    return c, H, .80 if dead else (.50 if under else .40)


def paint_pstem(w, h, seed):
    """茎：密密的环状叶痕，散生白色瘤突。"""
    u, v = cellgrid(w, h)
    low, mid, fine = pnoise((h, w), 120, seed, 2), pnoise((h, w), 26, seed + 1, 3), pnoise((h, w), 5, seed + 2, 2)
    c = mix(rgb('#85796a'), rgb('#b5a993'), smoothstep(-.8, .8, low + .6 * mid)[..., None]) * (1 + .1 * fine)[..., None]
    t = (v * 26 + .10 * low + .05 * mid + .04 * np.sin(u * tau)) % 1
    g = bell(np.minimum(t, 1 - t), .085)
    c = over(c, '#40362b', .75 * g)
    c = over(c, '#8a6b45', .35 * smoothstep(.1, .8, mid))
    H = .003 * smoothstep(0, .35, t) * smoothstep(1, .7, t) - .003 * g + .0010 * mid + .0002 * fine
    f1, _, id_ = worley(np.stack([u * 14, v * 28, 0 * u], -1), 1., seed)
    wt = smoothstep(.26, .14, f1) * (id_ > .55)
    c = over(c, '#cdc6b3', .75 * wt)
    return c, H + .004 * wt, .88


def paint_prop(w, h, seed):
    """支柱根：纵纹、成行的白瘤，末端偏深。"""
    u, v = cellgrid(w, h)
    n1, n2 = pnoise((h, w), 14, seed, 2, 12.), pnoise((h, w), 90, seed + 1, 3, 2.)
    c = mix(rgb('#8f7b61'), rgb('#bba784'), smoothstep(-.7, .7, n2 + .5 * n1)[..., None])
    c = over(c, '#4a3c2d', .6 * bell(pnoise((h, w), 18, seed + 2, 2, 12.), .08))
    H = .0008 * n1
    for k in range(7):
        x = (k + .5) / 7 + .012 * np.sin(v * 9 + k)
        y = (v * 46 + (k % 2) * .5 + .2 * n2) % 1 - .5
        d = np.hypot((u - x) * 7, y * 1.0) / .22
        m = smoothstep(1, .7, d) * (np.sin(np.floor(v * 46 + (k % 2) * .5) * 7.7 + k * 3.1) > -.3)
        c = over(c, '#d3c8aa', .7 * m); H = H + .0022 * m
    return c, H, .85


def paint_pine(w, h, seed):
    """聚合果：一块块多角的核果挤在一起，根部橙红，顶面青黄，各有几粒暗褐的小尖。"""
    u, v = cellgrid(w, h)
    R = 1.62
    P = np.stack([np.cos(u * tau) * R, v * 6.4, np.sin(u * tau) * R], -1)
    f1, f2, idv = worley(P, 1., seed, .55)
    e = f2 - f1
    n1, n2 = pnoise((h, w), 60, seed, 2), pnoise((h, w), 9, seed + 1, 2)
    top = smoothstep(.05, .42, e)
    c = mix(rgb('#b06a2a'), rgb('#b7a04a'), top[..., None])
    c = over(c, '#8f9a45', .55 * smoothstep(.45, .9, idv + .3 * n1) * top)
    c = over(c, '#c98a35', .5 * smoothstep(.5, .1, idv) * top)
    c = lum(c, 1 + .10 * n2 + .08 * n1)
    c = over(c, '#3a2713', .85 * smoothstep(.09, .02, e))
    g1, _, gi = worley(P, .27, seed + 5, .7)
    c = over(c, '#4a3318', .75 * smoothstep(.30, .16, g1) * smoothstep(.34, .55, e))
    H = .009 * smoothstep(0, .55, e) ** .8 + .0012 * smoothstep(.45, .1, g1) * smoothstep(.3, .5, e)
    return c, H, .52


def tex_b(s):
    T = Sheet(2048)
    T.put('stem', 0, 0, **look(paint_pstem(512, 1024, s)), size=(.40, .80), wrap=(True, True))
    T.put('prop', 512, 0, **look(paint_prop(256, 1024, s + 1)), size=(.14, .7), wrap=(True, False))
    for i, (n, b, kw) in enumerate((('g0', '#76954a', {}), ('g1', '#6c8d44', {}), ('g2', '#829f52', dict(dry=.92)), ('g3', '#8b9f50', dict(dry=.74, mottle=.35)), ('g4', '#66873f', dict(dry=.95)),
                                    ('y0', '#b3a352', dict(dry=.62, mottle=.7)), ('d0', '#b39b72', dict(dry=.7, tip='#94805a', dead=True, pale=.1)), ('d1', '#a08a68', dict(dry=.5, tip='#a08a68', dead=True, pale=.1)), ('u0', '#9bae70', dict(under=True)), ('u1', '#92a566', dict(under=True, mottle=.2)))):
        c, H, r = paint_sword(96, 1024, s + 30 + i * 7, b, **kw)
        T.put(n, 780 + i * 100, 0, c, H, (.062, 1.15), r)
    T.put('pine', 0, 1040, **look(paint_pine(768, 512, s + 9)), size=(.5, .22), wrap=(True, False))
    # 远处的叶丛：几片剑叶并成一片
    for i in range(3):
        rng = np.random.default_rng(s + 90 + i)
        c = np.broadcast_to(rgb('#4d6632'), (900, 380, 3)).copy(); z = np.zeros((900, 380))
        m = leaf_mask(96, 1024, ([0, .1, .6, .9, 1], [.9, 1, .9, .4, 0]))
        for j in range(11):
            k = ('g0', 'g1', 'g2', 'g3', 'g4', 'y0' if i == 1 else 'g2')[rng.integers(6)]
            x0, y0, x1, y1 = [int(round(q * 2048)) for q in T.rect(k)]
            stamp(c, z, T.c[y0:y1, x0:x1], np.zeros((y1 - y0, x1 - x0)), cv2.resize(m, (x1 - x0, y1 - y0)), 190 + rng.normal(0, 40), -10, rng.uniform(-.24, .24) if j < 8 else (j - 9) * .12, (30, 900 * rng.uniform(.8, 1.0)), mix(.72, 1.15, j / 10), j / 11)
        T.put(f'f{i}', 800 + i * 390, 1040, c, cv2.GaussianBlur(z, (0, 0), 1.2) * .01, (.3, .9), .5)
    return T


def build_b(name, sp, T):
    rng = np.random.default_rng(sp['seed'])
    # 茎：离地斜出，二歧分枝
    main = CubicSpline([0, 1, 2, 3], np.array([[-.03, -.16, 0], [.05, .34, .02], [.02, .76, -.03], [.08, 1.10, .02]]))(np.linspace(0, 3, 12))
    heads, stems = [], [(main, .060, .052)]
    top = main[-1]
    for i, (az, l, rise, r) in enumerate(((.5, .42, .50, .044), (2.7, .46, .34, .042), (4.5, .40, .62, .042))):
        h = np.array([math.cos(az), 0, math.sin(az)])
        c = CubicSpline([0, 1, 2], np.array([top - [0, .03, 0], top + h * l * .62 + [0, rise * .30, 0], top + h * l + [0, rise, 0]]))(np.linspace(0, 2, 8))
        stems.append((c, r, r * .92))
        heads.append((c[-1], unit(unit(c[-1] - c[-3]) + [0, .8, 0]), 1.0 - .06 * i))
    c = CubicSpline([0, 1, 2], np.array([main[6], main[6] + [-.12, .02, .20], main[6] + [-.20, .16, .32]]))(np.linspace(0, 2, 6))        # 低处一个小侧芽
    stems.append((c, .030, .028)); heads.append((c[-1], unit(np.array([-.35, .8, .5])), .62))
    hmax = 2.3
    phase = lambda P: np.clip(.5 + .6 * noise(np.atleast_2d(P) + 3.1, .8, 7), 0, 1)
    soft = lambda y: .04 + .34 * np.clip(np.asarray(y) / 1.7, 0, 1) ** 1.3
    lods, cen, area = [], [], []
    for l in range(3):
        rng = np.random.default_rng(sp['seed'] + 3)
        parts = []
        for P, r0, r1 in stems:
            m = (len(P), 5, 2)[l]
            Q = P[np.round(np.linspace(0, len(P) - 1, m)).astype(int)]
            r = np.linspace(r0, r1, m) * (1 + (.03 * np.sin(np.arange(m) * 2.4) if l == 0 else 0)) * (1 if l < 2 else 1.1)
            rg = np.stack([phase(Q), soft(Q[:, 1]), 0 * r, 0 * r], 1)
            parts.append(pipe(Q, r, (10, 6, 3)[l], T.rect('stem'), tile=.8 if l < 2 else None, v0=.1, rig=rg, tint=np.interp(Q[:, 1], [0, .3, 1], [.7, .85, 1])[:, None] * np.ones(3), caps=(0, .9)))
        # 支柱根
        np_ = (13, 9, 5)[l]
        for i in range(np_):
            az = i * GOLD + .7 + rng.normal(0, .15)
            y0 = .12 + .62 * ((i * .618) % 1)
            h = np.array([math.cos(az), 0, math.sin(az)])
            q0 = np.array([np.interp(y0, main[:, 1], main[:, 0]), y0, np.interp(y0, main[:, 1], main[:, 2])])
            out = .13 + y0 * rng.uniform(.52, .72)
            pts = np.array([q0, q0 + h * .075 + [0, -.015, 0], q0 * [.4, 0, .4] + h * out * .72 + [0, y0 * .42, 0], h * out + [0, .0, 0], h * (out + .035) + [0, -.17, 0]])
            m = (8, 4, 2)[l]
            Q = CubicSpline(np.arange(5), pts)(np.linspace(0, 4, m)) if l < 2 else pts[[0, 4]]
            r = np.linspace(.0185, .0145, m) * rng.uniform(.85, 1.2)
            if l == 0:
                r = r * np.r_[1.25, np.ones(m - 1)]
            parts.append(pipe(Q, r * (1, 1.05, 1.3)[l], (6, 4, 3)[l], T.rect('prop'), rig=(.5, .05, 0, 0), tint=np.interp(Q[:, 1], [-.02, .05, .4], [.62, .8, 1])[:, None] * np.ones(3)))
        # 叶：每头三列螺旋，新叶立、老叶折垂
        for hi, (p, ax, sc) in enumerate(heads):
            a = unit(np.cross(ax, [.3, .1, .9])); b = np.cross(ax, a)
            n = int(round((sp['n0'], sp['n1'], sp['n2'])[l] * (1 if hi < 3 else .62)))
            t = (np.arange(n) + .5) / n             # 0 最老 1 最嫩
            az = np.arange(n) * (GOLD if l else tau / 3 + .115) + rng.normal(0, .07, n) + hi
            L = 1.02 * sc * np.interp(t, [0, .25, .75, 1], [.88, 1., .92, .55]) * rng.uniform(.88, 1.08, n)
            el = np.interp(t, [0, .2, .5, .8, 1], [-.35, .12, .62, 1.08, 1.42]) + rng.normal(0, .07, n)
            sag = np.interp(t, [0, .3, .7, 1], [1.2, 1.9, 1.25, .35]) * rng.uniform(.7, 1.3, n)
            h = np.cos(az)[:, None] * a + np.sin(az)[:, None] * b
            fine = np.linspace(0, 1, 13)
            kink = (rng.random(n) < .30 * (1 - t)) * rng.uniform(.5, 1.1, n)
            th = el[:, None] - sag[:, None] * (.15 * fine + .85 * fine ** 1.8) - kink[:, None] * smoothstep(.42, .58, fine)
            d = np.cos(th)[..., None] * h[:, None] + np.sin(th)[..., None] * ax
            d[..., 1] -= .25 * fine ** 2          # 世界重力
            d = unit(d)
            B = p + ax * (.13 * (t - .55))[:, None] * sc + h * .030
            pt = B[:, None] + np.concatenate([np.zeros((n, 1, 3)), np.cumsum((d[:, 1:] + d[:, :-1]) / 24, 1)], 1) * L[:, None, None]
            S = np.cross(d[:, 0], unit(np.cos(el)[:, None] * ax - np.sin(el)[:, None] * h))
            idx = ([0, 1, 3, 5, 7, 9, 12], [0, 4, 8, 12], [0, 6, 12])[l]
            tt = fine[idx]
            w = np.interp(tt, [0, .08, .3, .65, .9, 1], [.044, .032, .030, .024, .011, 0]) * sc ** .5 * (1, 1.45, 2.6)[l]
            W = w[None] * rng.uniform(.88, 1.1, n)[:, None]
            tw = rng.normal(0, .35, n)[:, None] * tt
            Sx = np.repeat(S[:, None], len(idx), 1); Dx = d[:, idx]
            Sx = unit(Sx - Dx * dot(Sx, Dx)); Nx = np.cross(Sx, Dx)
            Sx = Sx * np.cos(tw)[..., None] + Nx * np.sin(tw)[..., None]
            pk = rng.random(n)
            names = ['g0', 'g1', 'g2', 'g3', 'g4', 'y0']
            if l < 2:
                k = np.where((t < .3) & (pk < .35), 5, np.where((t < .5) & (pk < .4), 3, rng.integers(0, 5, n)))
                rc = T.rects(names, k); bk = np.where((k == 5)[:, None], rc, T.rects(['u0', 'u1'], rng.integers(0, 2, n)))
            else:
                rc = bk = T.rects(['f0', 'f1', 'f2'], rng.integers(0, 3, n))
            rg = np.zeros((n, len(idx), 4))
            rg[..., 0] = phase(p[None])[0]
            rg[..., 0] += rng.uniform(-.12, .12, n)[:, None] * tt
            rg[..., 1] = soft(p[1]) + .52 * tt ** 1.5 * (.6 + .4 * sc)
            rg[..., 3] = .45
            tn = rng.uniform(.82, 1, n)[:, None] * (1 - np.array([.10, 0, .10]) * rng.random((n, 1)))
            shade = np.interp(tt, [0, .18, .45], [.62, .85, 1])
            parts.append(ribbons(pt[:, idx], Sx, W, rc, bk, np.clip(rg, 0, 1), tn[:, None] * shade[None, :, None], fold=(.42, 0, 0)[l], lift=(.0022, .003, .005)[l], tip=True))
            if l == 0:
                cen.append(pt[:, 6]); area.append(L * .045)
            # 枯叶：贴着茎垂下
            nd = int(((10, 4, 0)[l]) * (1 if hi < 3 else .5))
            if nd:
                az = np.arange(nd) * GOLD + hi * 2
                h = np.cos(az)[:, None] * a + np.sin(az)[:, None] * b
                q = np.linspace(0, 1, 5)
                Ld = rng.uniform(.45, .8, nd) * sc
                B = p - ax * rng.uniform(.06, .17, nd)[:, None] * (1 if hi < 3 else .2)
                pt = B[:, None] + h[:, None] * (.045 + .13 * np.sin(q * 2.4) * rng.uniform(.6, 1.3, nd)[:, None])[..., None] - np.array([0, 1, 0]) * (np.clip(q - .08, 0, 1) * Ld[:, None])[..., None]
                S = np.stack([-h[:, 2], 0 * h[:, 0], h[:, 0]], 1) + h * rng.normal(0, .5, (nd, 1))
                rg = np.zeros((nd, 5, 4)); rg[..., 0] = phase(p[None])[0]; rg[..., 1] = soft(p[1]) + .25 * q; rg[..., 3] = .2
                rc = T.rects(['d0', 'd1'], rng.integers(0, 2, nd))
                ii = [0, 1, 2, 3, 4] if l == 0 else [0, 2, 4]
                parts.append(ribbons(pt[:, ii], S, (np.array([.030, .028, .024, .015, 0]) * (1, 1.6)[l])[ii], rc, rc, rg[:, ii], np.repeat(rng.uniform(.6, .95, nd)[:, None], 3, 1), fold=.7 if l == 0 else 0, lift=.002))
        # 聚合果
        for q, r, (p, ax, sc) in ((np.array([.12, -.16, .10]), .098, heads[0]), (np.array([-.13, -.12, .06]), .082, heads[1])):
            c = p + q
            if l == 2 and q[0] < 0:
                continue
            n, m = ((14, 9), (7, 5), (4, 3))[l]
            t = np.linspace(.02, .98, m) * math.pi
            ang = np.arange(n) / n * tau
            wob = 1 + (.035 * np.sin(ang * 9)[None] * np.sin(t * 7)[:, None])[..., None] if l == 0 else None
            g = lathe(np.stack([np.sin(t) * r, -np.cos(t) * r * 1.12], 1), n, T.rect('pine'), axis=(q[0] * -.8, 1, q[2] * -.8), at=c, wob=wob)
            rr = [phase(p[None])[0], soft(p[1]), 0, 0]
            g.rig[:] = rr; parts.append(g)
            if l == 0:
                parts.append(pipe(CubicSpline([0, 1, 2], np.array([p - ax * .03, p + q * [.7, .1, .7], c + [0, r * .9, 0]]))(np.linspace(0, 2, 5)), .012, 5, T.rect('prop'), rig=rr))
        print('  ', sum(p.tris for p in parts))
        lods.append(drop(merge(*parts)))
    k = sp['height'] / lods[0].v[:, 1].max()
    print('  放大', round(k, 3))
    for g in lods:
        g.v = g.v * k
    cen, area = np.concatenate(cen) * k, np.concatenate(area) * k * k
    return finish(lods, cen, area, cell=.10, reach=1.3, k=.55, ctr=None, ground=((-.05, 0, .15), (.5, .68, 1)), nk=.35)


SPEC = {
    'bush_a': dict(height=1.3, seed=41, fine=.10, tex=1),
    'bush_b': dict(height=2.4, seed=57, n0=36, n1=26, n2=11, tex=1),
}


def build(name, sp, T):
    return (build_a if name == 'bush_a' else build_b)(name, sp, T)


def views(name, lods):
    h = SPEC[name]['height']
    return ((0, 6, 1.25), (90, 6, 1.25), (30, 62, 1.25), dict(eye=(h * .75, 1.5, h * .95), at=(0, h * .48, 0), lens=26))


def near(name, lods):
    h = SPEC[name]['height']
    if name == 'bush_a':
        return ((20, 30, 5, (.25, 1.0, .45)), (60, 15, 9, (.72, .72, .35)), (10, 12, 4.5, (0, .15, .5)), (200, 8, 3, (0, .6, -.3)))
    top = lods[0].v[:, 1].max()
    return ((20, 10, 5.5, (.35, 1.55, .15)), (30, 45, 5, (.30, 1.75, .1)), (10, 8, 4.5, (0, .35, 0)), (150, -10, 4.5, (-.2, 1.5, .1)))


if __name__ == '__main__':
    go(SPEC, textures, build, (tex_a, tex_b, paint_smoothbark, paint_leaf, paint_fan, paint_clump, stamp, leaf_mask, paint_sword, paint_pstem, paint_prop, paint_pine), views, near, meta=lambda n, l: dict(sway=.035), cres=1024, nres=1024)
