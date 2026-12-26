"""崖顶阔叶树。tree_a 高 7 m：榄仁树一类，枝条分层平展，大叶成簇长在枝梢，零星老叶转红；
tree_b 高 4.5 m：岩榕一类，多干扭曲、被海风吹偏，小叶密成垫状，根沿石头往下爬。"""
from _leaf import *

OBOV = ([0, .12, .35, .55, .70, .88, 1], [.05, .20, .66, .96, 1., .70, .0])      # 榄仁：倒卵
ELLI = ([0, .10, .30, .50, .72, .88, 1], [.05, .42, .88, 1., .82, .42, .0])      # 榕：椭圆，短尖


def textures(name, sp):
    T = Sheet(2048)
    s = sp['seed']
    big = name == 'tree_a'
    if big:
        T.put('bark', 0, 0, **look(paint_smoothbark(640, 1024, s, '#7d7365', '#a2988a', crack=.75, ring=.3, lk=.45, mk=.35)), size=(.62, 1.1), wrap=(True, True), bump=1.1)
    else:
        T.put('bark', 0, 0, **look(paint_smoothbark(640, 1024, s, '#8f897c', '#b7b0a2', crack=.28, ring=.65, lk=.6, mk=.3)), size=(.62, 1.1), wrap=(True, True), bump=1.0)
    T.put('twig', 640, 0, **look(paint_smoothbark(128, 1024, s + 20, '#74674f', '#968a72', crack=.5, ring=.6, lk=.25, mk=.2)), size=(.12, .6), wrap=(True, False))
    L = .24 if big else .13
    W = .080 if big else .036
    pairs, prof = (8, OBOV) if big else (11, ELLI)
    kw = dict(pairs=pairs, slope=.20 if big else .13, arch=.10 if big else .05, quilt=.0011 if big else .0004, ribw=.045 if big else .06)
    greens = (('g0', '#5d8436', {}), ('g1', '#537a31', {}), ('g2', '#6b9040', dict(blotch=.35)), ('g3', '#7a983f', dict(blotch=.6, warm='#9a9a40')), ('g4', '#4e732f', {}), ('n0', '#8fae4a', dict(gloss=.32))) if big else \
             (('g0', '#4d7434', {}), ('g1', '#456b30', {}), ('g2', '#587f39', {}), ('g3', '#6d8a3b', dict(blotch=.45)), ('g4', '#3f632d', {}), ('n0', '#93b04e', dict(gloss=.30)))
    olds = (('r0', '#a8482a', dict(warm='#c4702f', rib='#d9a35c', blotch=.5)), ('r1', '#b98a35', dict(warm='#b4582c', rib='#dcc377', blotch=.6))) if big else \
           (('r0', '#b39a42', dict(warm='#97933c', rib='#d9c983', blotch=.5)), ('r1', '#9b7b42', dict(warm='#7c5c36', rib='#c0a571', blotch=.7)))
    under = (('u0', '#8ea35c', dict(under=True)), ('u1', '#97a55f', dict(under=True, blotch=.35)))
    looks = {}
    for i, (n, b, k) in enumerate(greens + olds + under):
        c, H, r = paint_leaf(192, 512, s + 40 + i * 9, b, **{**kw, **k})
        looks[n] = (c, H)
        T.put(n, 768 + (i % 6) * 213, (i // 6) * 512, c, H, (W * 2, L), r)
    gs = [looks[q] for q in (('g0', 'g1', 'g2', 'g3', 'g4', 'n0') if big else ('g0', 'g1', 'g2', 'g3', 'g4', 'g0', 'g1', 'n0'))]
    ratio = .33 if big else .28
    for i in range(3):
        c, H, r = paint_fan(384, 512, s + 200 + i, gs, prof, n=(3, 4, 3)[i] if big else (5, 6, 7)[i], spread=(.62, .85, .5)[i], ratio=ratio * (.95 if big else .72), dark='#34472a')
        T.put(f'f{i}', i * 392, 1024, c, H, (.35, .45), r)
        c, H, r = paint_clump(400, 500, s + 300 + i, gs + ([looks['r1']] if big and i == 1 else []), prof, n=150 if big else 330, bright=(.66, 1.25), size=(.26, .38) if big else (.15, .22), ratio=ratio, dark='#2c3a20')
        T.put(f'c{i}', i * 408, 1540, c, H, (.9, 1.1), r)
    return T


GREEN = ['g0', 'g1', 'g2', 'g3', 'g4']
HEX = dict(tree_a=tpl_hex(.40, .74, .72, .94), tree_b=tpl_hex(.30, .90, .70, .86))
TRI = (np.array([(-1, .06), (.96, .0), (.08, 1)]), np.array([(0, 1, 2)]))
KITE = dict(tree_a=tpl_kite(.60, .96), tree_b=tpl_kite(.50, 1.))


class A:
    """榄仁：主干斜出再立直，枝层平展。"""
    def skeleton(self, sp):
        rng = np.random.default_rng(sp['seed'])
        trunk = [(None, np.array([[-.12, -.62, 0], [0, 0, 0], [.24, .60, .08], [.47, 1.15, .02], [.50, 1.75, -.12], [.36, 2.35, -.10], [.42, 3.1, .02]]))]
        at = lobes([((2.10, 3.10, .60), (1.45, .55, 1.20)), ((-1.60, 3.45, 1.10), (1.40, .55, 1.20)), ((-.05, 3.65, -2.05), (1.45, .55, 1.05)), ((2.05, 4.45, -1.00), (1.25, .55, 1.15)),
                    ((-1.45, 4.70, -.65), (1.40, .60, 1.25)), ((.75, 4.45, 1.80), (1.40, .55, 1.10)), ((.85, 5.55, .00), (1.45, .65, 1.35)), ((-.35, 6.25, .45), (1.05, .50, 1.00)), ((.40, 4.55, .10), (1.10, .50, 1.10), .8)], 305, rng, shell=2.6, top=.45) - [0, .80, 0]
        return Tree(trunk, at, rng, step=.17, kill=.30, trop=(0, .10, 0), wild=.24, tipr=.0068, baser=.145)


class B:
    """岩榕：三股主干扭着往海风的下风侧倒。"""
    def skeleton(self, sp):
        rng = np.random.default_rng(sp['seed'])
        trunks = [(None, np.array([[0, -.5, 0], [.02, 0, 0], [.20, .34, .10], [.30, .72, .02], [.62, 1.05, .10], [.95, 1.45, -.02]])),
                  (5, np.array([[.10, .18, .04], [-.16, .50, -.18], [-.30, .88, -.42], [-.15, 1.28, -.72], [.10, 1.62, -.85]])),
                  (6, np.array([[.14, .28, .06], [.44, .50, .46], [.64, .84, .82], [.98, 1.12, 1.02]]))]
        at = lobes([((1.75, 1.90, .15), (1.00, .40, .90)), ((.45, 2.35, -1.05), (1.05, .42, .90)), ((1.55, 1.60, 1.40), (.95, .36, .80)), ((-.80, 1.90, -.65), (.80, .36, .80)),
                    ((1.15, 2.75, -.10), (1.10, .44, 1.00)), ((.10, 2.25, .75), (.90, .38, .80)), ((2.60, 2.25, -.65), (.85, .34, .80)), ((.45, 3.10, -.45), (.85, .32, .75))], 292, rng, shell=2.4, top=.5)
        return Tree(trunks, at, rng, step=.115, kill=.20, trop=(.05, .10, 0), wild=.34, tipr=.0042, baser=.110, smooth=2)


def roots(name, tr, sp, T, lod):
    """根盘：从板根处分出，贴石面蜿蜒，再扎下去。大小不一。"""
    rng = np.random.default_rng(sp['seed'] + 9)
    big = name == 'tree_a'
    parts = []
    n = ((9, 5, 0) if big else (11, 6, 0))[lod]
    R = tr.r[0]
    for i in range(n):
        az = i * GOLD + rng.normal(0, .35) + .4
        h, t = np.array([math.cos(az), 0, math.sin(az)]), np.array([-math.sin(az), 0, math.cos(az)])
        L = rng.uniform(.5, 1.0) * (1 - .4 * i / n) * (1.25 if big else 1.15)
        k = rng.uniform(.75, 1.1) * mix(.42, .20, i / n) * R
        w = np.cumsum(rng.normal(0, .075, 6))
        y0 = rng.uniform(.12, .32) * (1 - .5 * i / n)
        pts = np.array([h * R * .12 + [0, y0 * 1.1, 0], h * R * 1.12 + t * w[0] * .4 + [0, y0 * .45, 0], h * (R * 1.2 + L * .30) + t * w[1] + [0, .015 + rng.uniform(-.01, .02), 0],
                        h * (R + L * .62) + t * w[2] + [0, rng.uniform(-.06, .0), 0], h * (R + L * .92) + t * w[3] + [0, -.22, 0], h * (R + L * 1.05) + t * w[4] + [0, -.60, 0]])
        m = (10, 6, 4)[lod]
        q = np.linspace(0, 5, m)
        P = CubicSpline(np.arange(6), pts)(q)
        r = np.interp(q, [0, 1, 2, 3, 4, 5], [.45, 1.2, .82, .60, .42, .2]) * k * (1 + .12 * np.sin(q * 3 + i))
        parts.append(pipe(P, np.stack([r * .92, r * 1.2], 1), (6, 4, 3)[lod], T.rect('bark'), tint=np.interp(P[:, 1], [-.1, .1, .4], [.62, .8, .95])[:, None] * np.ones(3), rig=(.5, .05, 0, 0), up=(0, 1, 0)))
    return parts


def foliage(name, tr, sp, T, lod):
    rng = np.random.default_rng(sp['seed'] + 31)
    big = name == 'tree_a'
    tip = tr.tips
    P, D, s = tr.P[tip], tr.T[tip], tr.s[tip]
    n = len(tip)
    ctr = P.mean(0) - [0, .5, 0]
    kt = np.clip(.86 + .13 * noise(P * 1., 1.1, 3) + rng.normal(0, .05, n), .6, 1)          # 每簇的明暗
    old = np.clip(noise(P, 1.3, 9) * .5 + .5 + rng.normal(0, .2, n), 0, 1)
    parts, cen, area = [], [], []
    ph, so = tr.phase(P), tr.soft(s)
    if lod < 2:
        m = (sp['per'], sp['per1'])[lod]
        cnt = rng.integers(m[0], m[1] + 1, n)
        i = np.repeat(np.arange(n), cnt)
        j = np.concatenate([np.arange(c) for c in cnt])
        q = (j + .5) / cnt[i]
        N_ = len(i)
        up = unit(D[i] * (.55 if big else .5) + np.array([0, .75, 0]) + unit(P[i] - ctr) * .45)
        a = np.cross(up, [.3, .1, .9]); a = unit(a); b = np.cross(up, a)
        az = j * GOLD + rng.uniform(0, tau, n)[i] + rng.normal(0, .15, N_)
        el = (mix(-.30, 1.0, q ** 1.3) if big else mix(-.35, 1.15, q)) + rng.normal(0, .16, N_)
        h = np.cos(az)[:, None] * a + np.sin(az)[:, None] * b
        d = h * np.cos(el)[:, None] + up * np.sin(el)[:, None]
        nn = up * np.cos(el)[:, None] - h * np.sin(el)[:, None]
        nn = unit(nn + rng.normal(0, .22, (N_, 3)))
        L = sp['L'] * rng.uniform(.72, 1.15, N_) * mix(1.05, .70, q ** 2) * (1, sp['k1'])[lod]
        W = L * sp['W'] * rng.uniform(.88, 1.1, N_) * (1, 1.35 if big else 1.5)[lod]
        off = .02 if big else .0
        if lod == 1:
            off = -.22 * L[:, None]
        base = P[i] + d * off - up * ((1 - q) * (.05 if big else .15))[:, None] * (1 if lod == 0 else .8)
        if not big:         # 小叶沿枝梢错开
            base = base + h * .02
        pick = rng.random(N_)
        if lod == 0:
            red = pick < sp['old'] * (old[i] > .55) * 2.2 * (1 - q)
            new = (q > .80) & (rng.random(N_) < sp['new'])
            rc = T.rects(GREEN + ['r0', 'r1', 'n0'], np.where(red, 5 + (rng.random(N_) < .5), np.where(new, 7, rng.integers(0, 5, N_))))
            bk = np.where(red[:, None], rc, T.rects(['u0', 'u1'], rng.integers(0, 2, N_)))
        else:
            rc = T.rects(['f0', 'f1', 'f2'], rng.integers(0, 3, N_))
            bk = rc
            red = np.zeros(N_, bool)
        tn = (kt[i] * rng.uniform(.84, 1.0, N_))[:, None] * (1 - np.array([.10, .0, .10]) * rng.random((N_, 1)))
        if lod == 1:        # 叶丛贴图里已有暗缝，正反略作区分
            tn = tn * [1.0, 1.0, .96]
        rg = np.stack([ph[i], so[i], np.zeros(N_), np.full(N_, .62)], 1)
        full = rng.random(N_) < sp['hex'] if lod == 0 else np.zeros(N_, bool)
        for sel, tp in ((full, HEX[name]), (~full, KITE[name])):
            if sel.any():
                parts.append(leaves(tp, base[sel], d[sel], nn[sel], L[sel], W[sel], rc[sel], bk[sel], fold=rng.uniform(.12, .42, sel.sum()), bend=rng.uniform(.15, .75, sel.sum()), rig=rg[sel], soft=.05, tint=tn[sel], lift=.001))
        cen.append(base + d * (L * .5)[:, None]); area.append(L * W * 1.25)
    else:
        # 每个枝梢一片三角的叶丛，正反各一面：碎，树冠才蓬松
        k = min(sp['n2'], n)
        idx = np.arange(n) if k == n else fps(P, k, rng)[0]
        C = P[idx] + unit(P[idx] - ctr) * .03
        o = unit(C - ctr)
        nn = unit(o * .6 + np.array([0, .75, 0]) + rng.normal(0, .42, (k, 3)))
        d = unit(np.cross(nn, rng.normal(0, 1, (k, 3))))
        s2 = sp['s2'] * rng.uniform(.68, 1.28, k) * math.sqrt(n / k)
        rg = np.stack([ph[idx], so[idx], np.zeros(k), np.full(k, .6)], 1)
        tn = (kt[idx] * rng.uniform(.88, 1.0, k))[:, None] * np.array([1, 1, .95])
        parts.append(leaves(TRI, C - d * (s2 * .36)[:, None], d, nn, s2, s2 * .56, T.rects(['c0', 'c1', 'c2'], rng.integers(0, 3, k)), rig=rg, tint=tn, lift=.01, fold=0))
    return parts, (np.concatenate(cen) if cen else None), (np.concatenate(area) if area else None), ctr


def build(name, sp, T):
    big = name == 'tree_a'
    tr = (A if big else B)().skeleton(sp)
    tr.P -= [0, 0, 0]
    print('  节点', len(tr.P), '枝梢', len(tr.tips), '主干半径', round(tr.r[0], 3))
    def wob(q, a, r):
        w = 1 + (.07 * np.sin(a * 3 + q[:, None] * 1.4) + .05 * np.sin(a * 5 - q[:, None] * 2.3)) * np.clip(r / .12, .3, 1)[:, None]
        return w + .05 * np.sin(a * 2 + q[:, None] * 5) * (.6 if big else 1.4)
    shade = lambda p, r: np.interp(p[:, 1], [-.2, .15, .8], [.6, .82, 1])[:, None] * np.ones(3)
    lods, ctr = [], None
    for l in range(3):
        sides = ([(.075, 11), (.04, 8), (.018, 5), (.010, 4), (0, 3)], [(.075, 7), (.035, 5), (0, 3)], [(.07, 5), (0, 3)])[l]
        w = tr.wood(T, sides, (.24, .50, 1.1)[l] * (1 if big else .75), rmin=sp['rmin'][l], thick=(.022, .022, .0)[l], wob=wob if l < 2 else None, shade=shade, rk=(1, 1, 1.15)[l], flare=.55, fh=.22)
        lf, c, a, ctr = foliage(name, tr, sp, T, l)
        if l == 0:
            cen, area = c, a
        r = roots(name, tr, sp, T, l)
        print('  枝干', sum(p.tris for p in w), '根', sum(p.tris for p in r), '叶', sum(p.tris for p in lf))
        lods.append(drop(merge(*w, *r, *lf)))
    y1 = lods[0].v[:, 1].max()
    k = sp['height'] / y1
    print('  放大', round(k, 3))
    for g in lods:
        g.v = g.v * k
    self_top = ctr * k
    return finish(lods, cen * k, area * k * k, cell=.24 if big else .15, reach=3.0 if big else 2.0, k=sp['ao'], ctr=self_top - [0, .6, 0], soft=(.30, .42, .62), nk=.35)


SPEC = {
    'tree_a': dict(height=7., seed=17, per=(7, 9), per1=(2, 3), L=.30, W=.32, k1=1.50, old=.05, new=.25, hex=.36, n2=300, s2=.58, rmin=(0, .0125, .036), ao=.45, tex=1),
    'tree_b': dict(height=4.5, seed=23, per=(10, 12), per1=(2, 3), L=.156, W=.33, k1=1.8, old=.04, new=.35, hex=.12, n2=300, s2=.40, rmin=(0, .0075, .024), ao=.50, tex=1),
}


def views(name, lods):
    h = SPEC[name]['height']
    return ((0, 4), (90, 4), (215, 2), dict(eye=(h * .62, 1.6, h * .75), at=(0, h * .55, 0), lens=22))


def near(name, lods):
    h = SPEC[name]['height']
    v = lods[0].v
    return ((30, 12, 4.2, (v[:, 0].max() * .55, h * .62, .6)), (0, 20, 7, (v[:, 0].max() * .5, h * .60, .8)), (20, 10, 4.5, (.1, .5, 0)), dict(eye=(1.0, 1.5, 1.6), at=(.2, h * .7, -.2), lens=24))


if __name__ == '__main__':
    go(SPEC, textures, build, (paint_smoothbark, paint_leaf, paint_fan, paint_clump, stamp, leaf_mask), views, near, meta=lambda n, l: dict(sway=.035, solid=SPEC[n].get('solid', .14)))
