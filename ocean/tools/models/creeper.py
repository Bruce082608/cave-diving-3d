"""崖壁垂挂：从原点往下长 2.5 m，贴着 z=0 的石面，叶朝 +Z。
薜荔、牵牛一类的藤一股股垂下，叶一层压一层像瓦片；石缝里探出几丛肾蕨，羽叶弯下来；梢头有嫩红新叶。"""
from _leaf import *

HEART = ([0, .06, .18, .34, .58, .82, 1], [.42, .78, 1., .96, .66, .28, .0])          # 心形
T_HEART = (np.array([(0, .06), (.62, 0), (1, .20), (.72, .56), (0, 1), (-.72, .56), (-1, .20), (-.62, 0)]), np.array([(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 5), (0, 5, 6), (0, 6, 7)]))
T_HEART4 = (np.array([(0, .03), (.92, .10), (.74, .54), (0, 1), (-.74, .54), (-.92, .10)]), np.array([(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 5)]))


def paint_pinna(w, h, seed, base, under=False, dry=0.):
    """肾蕨整片羽叶：叶轴两侧密排小羽片，缝里是暗色。用在中远两级。"""
    u, v = cellgrid(w, h)
    c2 = np.abs(u - .5) * 2
    n1, n2 = pnoise((h, w), 90, seed, 2), pnoise((h, w), 12, seed + 1, 2)
    t = (v - .035 * c2 + .003 * n2 + (u > .5) * .008) * 34
    e = np.abs((t + .5) % 1 - .5) * 2
    c = np.broadcast_to(rgb(base), (h, w, 3)) * (1 + .15 * n1 + .08 * n2)[..., None]
    c = over(c, rgb(base) * [1.4, 1.25, .95], .4 * smoothstep(.75, 1, v))
    c = over(c, '#26341a', .85 * smoothstep(.74, .95, e) * smoothstep(.05, .14, c2))
    c = over(c, rgb(base) * .72, .45 * bell(e, .10))
    c = over(c, '#8a7146', .8 * bell(c2, .045))
    return c, .0016 * (1 - e ** 2) - .001 * bell(c2, .05), .52


def paint_pair(w, h, seed, base, dry=0.):
    """一对羽片画在一片横菱形上：u 横跨左右，中间是褐色叶轴，羽片中脉横走，缘有细齿和孢子囊点。"""
    u, v = cellgrid(w, h)
    x, y = np.abs(u - .5) * 2, np.abs(v - .5) * 2
    n1, n2 = pnoise((h, w), 70, seed, 2), pnoise((h, w), 8, seed + 1, 2)
    c = np.broadcast_to(rgb(base), (h, w, 3)) * (1 + .15 * n1 + .06 * n2)[..., None]
    t = (x + .10 * y) * 13
    e = np.abs((t + .5) % 1 - .5) * 2
    c = over(c, rgb(base) * 1.35, .35 * bell(1 - e, .25))
    c = over(c, rgb(base) * [1.4, 1.3, 1.], .6 * bell(y, .10))
    c = over(c, rgb(base) * .6, .45 * smoothstep(.55, 1, y + x))
    if dry:
        c = over(c, '#96773f', smoothstep(1 - dry, 1.15 - dry, x + .25 * n1))
    c = over(c, '#7d6238', .95 * bell(x, .035))
    return c, .0003 * e - .0005 * bell(y, .12), .52


def textures(name, sp):
    T = Sheet(2048)
    s = sp['seed']
    T.put('vine', 0, 0, **look(paint_smoothbark(160, 1024, s, '#75644c', '#9c8a6d', crack=.6, ring=.5, lk=.25, mk=.35)), size=(.06, .5), wrap=(True, True))
    T.put('shoot', 160, 0, **look(paint_smoothbark(64, 1024, s + 1, '#7d8a48', '#a3a861', crack=.1, ring=.4, lk=.05, mk=.1)), size=(.02, .4), wrap=(True, False))
    kw = dict(pairs=5, slope=.34, arch=.14, quilt=.0007, ribw=.05, micro=.00003, gloss=.46, L=.1)
    cols = (('g0', '#5c8638', {}), ('g1', '#507a32', {}), ('g2', '#6d9641', {}), ('g3', '#7f983f', dict(blotch=.5, warm='#a39a42')), ('g4', '#476f2d', {}), ('n0', '#a88a4e', dict(warm='#a8633f', gloss=.36)), ('n1', '#97b552', dict(gloss=.36)), ('y0', '#b7a045', dict(warm='#9b7336', blotch=.7)))
    looks = {}
    for i, (n, b, k) in enumerate(cols + (('u0', '#8fa964', dict(under=True)), ('u1', '#86a05c', dict(under=True)))):
        c, H, r = paint_leaf(256, 320, s + 40 + i * 9, b, **{**kw, **k})
        looks[n] = (c, H)
        T.put(n, 232 + (i % 7) * 259, (i // 7) * 322, c, H, (.10, .12), r)
    gs = [looks[q] for q in ('g0', 'g1', 'g2', 'g3', 'g4', 'g0', 'g2', 'n1')]
    for i, (n, b, k) in enumerate((('p0', '#6f9a3f', {}), ('p1', '#5f8a37', {}), ('p2', '#86a848', dict(dry=.35)), ('p3', '#a5814a', dict(dry=1.2)))):
        T.put(n, 232 + 3 * 259, 322 + i * 82, **look(paint_pair(500, 78, s + 150 + i, b, **k)), size=(.09, .014))
    for i, (n, b) in enumerate((('f0', '#709a40'), ('f1', '#628c39'), ('f2', '#96954b'))):
        c, H, r = paint_pinna(200, 1000, s + 170 + i, b)
        T.put(n, 1440 + i * 203, 660, c, H, (.10, .62), r)
    for i in range(3):          # 叶瓦：叶尖朝下（v 小的一端在上）
        rng = np.random.default_rng(s + 200 + i)
        for k, (hh, m, sz) in enumerate(((440, 46, (.34, .46)), (560, 190, (.17, .25)))):
            w = 440
            c = np.broadcast_to(rgb('#2c3a1f'), (hh, w, 3)).copy(); z = np.zeros((hh, w))
            mk = leaf_mask(256, 320, HEART)
            for j in range(m):
                q = gs[rng.integers(len(gs))] if rng.random() > .04 else looks['y0']
                L = hh * rng.uniform(*sz)
                a = rng.normal(0, .55)
                stamp(c, z, q[0], q[1], mk, rng.uniform(-.05, 1.05) * w, (rng.uniform(-.28, .95) if rng.random() > j / m * .4 else rng.uniform(-.1, .75)) * hh, a, (L * .43, L), mix(.58, 1.15, (j / m) ** .7) * rng.uniform(.88, 1.08), j / m)
            T.put(f'{"tc"[k]}{i}', i * 450 + (0 if k == 0 else 0), 660 + k * 450, c, cv2.GaussianBlur(z, (0, 0), 1.5) * .03, (.30, .30) if k == 0 else (.7, .85), .52)
    return T


GREEN = ['g0', 'g1', 'g2', 'g3', 'g4']
BUMP = lambda x, y: .055 + .045 * np.sin(x * 3.1 + 1.3) * np.cos(y * 2.3) + .03 * np.sin(x * 7 + y * 4)          # 藤丛离石面的厚度


def build(name, sp, T):
    rng = np.random.default_rng(sp['seed'])
    H = sp['height']
    # 主藤：从上缘一排点垂下，长短不一，中间几股最长
    vines = []
    x0s = np.array([-.60, -.42, -.36, -.17, -.10, .02, .10, .29, .38, .60])
    ln = np.array([.42, .95, .60, .74, 1.0, .66, .86, .90, .52, .36]) * 2.42
    ytop = lambda x: .05 - .42 * (np.asarray(x) / .7) ** 2
    for i, (x, L) in enumerate(zip(x0s, ln)):
        m = 26
        t = np.linspace(0, 1, m)
        w = rng.uniform(3, 7)
        sx = x * (1 - .25 * smoothstep(0, .5, t)) + np.cumsum(np.r_[0, rng.normal(0, .020, m - 1)]) + rng.uniform(.06, .15) * np.sin(t * w + rng.uniform(0, 6)) * smoothstep(0, .25, t)
        y0 = float(ytop(x)) + rng.uniform(-.06, .03)
        y = np.maximum(y0 - (L + y0) * (t ** 1.05), -H)
        z = BUMP(sx, y) * (.75 + .5 * rng.random()) + .13 * bell(t - .07, .07) * rng.uniform(.4, 1.3) + .11 * smoothstep(.55, 1., t) * rng.uniform(.2, 1.2)
        z[0] = -.06; y[0] = y0 + .02
        vines.append(dict(P=np.stack([sx, y, z], 1), r=np.interp(t, [0, 1], [.0115, .0028]) * rng.uniform(.8, 1.2), ph=rng.random(), L=L))
    nmain = len(vines)
    for i in range(11):         # 岔出去的细藤
        v = vines[int(rng.integers(0, nmain))]
        k = int(rng.integers(2, 14))
        L = rng.uniform(.3, .8)
        t = np.linspace(0, 1, 12)
        a = rng.choice([-1, 1]) * rng.uniform(.4, 1.0)
        p0 = v['P'][k]
        x, y = p0[0] + a * L * .45 * np.sin(t * 1.5), p0[1] - L * (t * .55 + .45 * t * t)
        z = p0[2] + .10 * np.sin(t * 2.6) * rng.uniform(.4, 1.) - .02 * t
        y = np.maximum(y, -H + .02)
        vines.append(dict(P=np.stack([x, y, np.maximum(z, .015)], 1), r=np.linspace(.0045, .0020, 12), ph=0, L=L))
    soft = lambda y: np.clip(.05 + .62 * np.clip(-np.asarray(y) / H, 0, 1) ** 1.1, 0, 1)
    phase = lambda P: np.clip(.5 + .55 * noise(np.asarray(P, float) * [1.6, .5, 1.6] + 5.1, .7, 5), 0, 1)
    # 叶子落点
    LP, LD, Lr, Lt = [], [], [], []
    for v in vines:
        P = v['P']; s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        n = int(s[-1] / .0385)
        q = (np.arange(n) + rng.uniform(.2, .8, n)) / n * s[-1]
        LP.append(np.stack([np.interp(q, s, P[:, k]) for k in range(3)], 1)); Lt.append(q / s[-1])
        LD.append(np.where(np.arange(n) % 2, 1., -1.)); Lr.append(np.full(n, len(Lr)))
    LP, LD, Lt = np.concatenate(LP), np.concatenate(LD), np.concatenate(Lt)
    dens = np.clip(.72 + .5 * noise(LP * [1, 1, 0], .42, 8) + .25 * smoothstep(-.6, 0, LP[:, 1]), .25, 1)
    ok = rng.random(len(LP)) < dens
    LP, LD, Lt = LP[ok], LD[ok], Lt[ok]
    N = len(LP)
    sd = LD * rng.uniform(.4, 1.25, N)
    dd = unit(np.stack([np.sin(sd) * .85, -np.cos(sd) * np.ones(N), rng.uniform(.15, .75, N)], 1))
    nn = unit(np.stack([rng.normal(0, .30, N), rng.uniform(.05, .65, N), np.ones(N)], 1))
    sz = rng.uniform(.080, .142, N) * np.interp(Lt, [0, .75, 1], [1.05, 1, .55])
    kt = np.clip(.90 + .12 * noise(LP, .3, 4) + rng.normal(0, .05, N), .62, 1)
    B = LP + np.stack([LD * .012, 0 * LD, rng.uniform(.012, .045, N)], 1)
    # 肾蕨
    ferns = []
    for (x, y, n, sc) in ((-.30, -.10, 8, 1.), (.34, -.30, 7, .92), (-.08, -.95, 5, .72)):
        for i in range(n):
            a = mix(-1.25, 1.25, (i + .5) / n) + rng.normal(0, .12)
            L = sc * rng.uniform(.42, .66)
            t = np.linspace(0, 1, 25)
            el = rng.uniform(.35, 1.0) - (1.7 + .5 * abs(a)) * t ** 1.05 - .15
            d = np.stack([np.sin(a) * np.cos(el), np.sin(el), np.cos(a * .8) * np.cos(el)], 1)
            P = np.array([x, y, .03]) + np.concatenate([np.zeros((1, 3)), np.cumsum((d[1:] + d[:-1]) / 48, 0)]) * L
            P[:, 2] = np.maximum(P[:, 2], .02)
            ferns.append(dict(P=P, L=L, a=a, sc=sc, dry=rng.random() < .10, k=rng.uniform(.82, 1.0), c=int(rng.integers(0, 3)), ph=rng.random()))
    lods = []
    for l in range(3):
        rng = np.random.default_rng(sp['seed'] + 9)
        parts = []
        # 藤茎
        for i, v in enumerate(vines):
            if l == 2 or (l == 1 and (i >= nmain or v['L'] < 1.5)):
                continue
            P = v['P']; m = ((10 if i < nmain else 5), 5)[l]
            q = np.linspace(0, len(P) - 1, m); k = np.round(q).astype(int)
            Q, r = P[k], v['r'][k] * (1, 1.5)[l]
            parts.append(pipe(Q, r, (4 if i < nmain else 3, 3)[l], T.rect('vine' if i < nmain else 'shoot'), rig=np.stack([phase(Q), soft(Q[:, 1]), 0 * r, 0 * r], 1), tint=np.full(3, .85)))
        if l == 0:
            pk = rng.random(N)
            tipk = (Lt > .86) & (pk < .55)
            k = np.where(tipk, np.where(rng.random(N) < .5, 5, 6), np.where(pk > .965, 7, rng.integers(0, 5, N)))
            rc = T.rects(GREEN + ['n0', 'n1', 'y0'], k); bk = np.where((k == 7)[:, None], rc, T.rects(['u0', 'u1'], rng.integers(0, 2, N)))
            rg = np.stack([phase(LP), soft(LP[:, 1]), np.zeros(N), np.full(N, .6)], 1)
            tn = kt[:, None] * (1 - np.array([.10, 0, .10]) * rng.random((N, 1)))
            big = rng.random(N) < sp['fine']
            for se, tp in ((big, T_HEART), (~big, T_HEART4)):
                parts.append(leaves(tp, B[se], dd[se], nn[se], sz[se], sz[se] * .45, rc[se], bk[se], fold=rng.uniform(.05, .35, se.sum()), bend=rng.uniform(.1, .8, se.sum()), rig=rg[se], soft=.06, tint=tn[se], lift=.0008))
            cen, area = [B + dd * sz[:, None] * .5], [sz * sz * .62]
        elif l == 1:
            idx, own = fps(B * [1, .8, .5], sp['n1'], rng)
            k = len(idx)
            z = sz[idx] * 1.50
            rc = T.rects(GREEN + ['n0', 'n1', 'y0', 'u0'], np.where((Lt[idx] > .86) & (rng.random(k) < .4), 5, np.where(rng.random(k) < .06, 7, rng.integers(0, 5, k))))
            rg = np.stack([phase(LP[idx]), soft(LP[idx, 1]), np.zeros(k), np.full(k, .55)], 1)
            parts.append(leaves(tpl_kite(.34), B[idx], dd[idx], nn[idx], z, z * .43, rc, fold=rng.uniform(.05, .35, k), rig=rg, soft=.06, tint=kt[idx][:, None] * np.ones(3), lift=.002))
        else:
            # 三级：叶瓦，背面贴着石壁，只留正面
            idx, own = fps(LP * [1, .7, 0], sp['n2'], rng)
            k = len(idx)
            C = B[idx] + [0, 0, .03]
            z = .27 * rng.uniform(.75, 1.25, k) * np.interp(Lt[idx], [0, .7, 1], [1.1, 1, .55])
            d_ = unit(np.stack([rng.normal(0, .5, k), -np.ones(k), rng.uniform(.0, .3, k)], 1))
            n_ = unit(np.stack([rng.normal(0, .35, k), rng.uniform(.0, .5, k), np.ones(k)], 1))
            rg = np.stack([phase(C), soft(C[:, 1]), np.zeros(k), np.full(k, .55)], 1)
            parts.append(leaves(tpl_kite(.38), C - d_ * z[:, None] * .4, d_, n_, z, z * .38, T.rects(['t0', 't1', 't2'], rng.integers(0, 3, k)), fold=.2, rig=rg, soft=.08, tint=(kt[idx] * rng.uniform(.92, 1, k))[:, None] * np.ones(3), two=False))
        # 蕨
        for fi, f in enumerate(ferns):
            if l == 2 and fi % 2:
                continue
            P, L = f['P'], f['L']
            Tn = unit(np.gradient(P, axis=0))
            S = unit(np.cross(Tn, unit(np.array([0, .75, .8])))) * -1
            ro = f['a'] * .25 * np.linspace(0, 1, 25)
            Un = np.cross(S, Tn)
            flip = np.sign((Un @ np.array([0, .6, .8])).mean()) or 1
            S = S * flip; Un = Un * flip
            sm = np.linspace(0, 1, 25)
            wid = np.interp(sm, [0, .10, .22, .6, .85, 1], [0, .45, .95, 1, .62, 0]) * .046 * f['sc']
            r0 = phase(P[:1])[0]
            rf = lambda t: np.stack([np.full(len(t), r0), soft(P[0, 1]) + .45 * t ** 1.5, 0 * t, 0 * t + .6], 1)
            if l == 0:
                q = np.array([0, 8, 16, 24])
                parts.append(pipe(P[q], np.interp(sm[q], [0, 1], [.0032, .0010]), 3, T.rect('vine'), rig=rf(sm[q]) * [1, 1, 1, 0], tint=np.array([.75, .62, .5]) * 1.1))
                M = sp['pin']
                t = .09 + .90 * (np.arange(M) + .5) / M
                g = lambda a: np.stack([np.interp(t, sm, a[:, j]) for j in range(3)], 1)
                p_, s_, u_, t_ = g(P), unit(g(S)), unit(g(Un)), unit(g(Tn))
                w_ = np.interp(t, sm, wid)
                # 菱形：横轴沿叶片侧向，竖轴沿叶轴
                tp = (np.array([(-1, .5), (0, 0), (1, .5), (0, 1.)]), np.array([(0, 1, 3), (1, 2, 3)]))
                hgt = L * .90 / M * 1.05
                rc = T.rects(['p0', 'p1', 'p2', 'p3'], np.full(M, 3) if f['dry'] else np.where(rng.random(M) < .06, 2, np.where(rng.random(M) < .5, f['c'] % 2, 0)))
                parts.append(leaves(tp, p_ - t_ * hgt * .5, t_ + rng.normal(0, .05, (M, 3)), u_, hgt, w_ * rng.uniform(.92, 1.06, M), rc, fold=-.16, bend=0, rig=rf(t), tint=np.full((M, 3), f['k']), lift=.0006))
                cen.append(P[::3]); area.append(np.full(len(P[::3]), L * .07 * .7 / 9))
            else:
                q = np.array([0, 5, 14, 24]) if l == 1 else np.array([0, 11, 24])
                W = np.array([.012, .046, .040, 0]) * f['sc'] if l == 1 else np.array([.03, .062, 0]) * f['sc']
                rc = T.rect('f2' if f['dry'] else ('f0', 'f1')[f['c'] % 2])
                parts.append(ribbons(P[None, q], S[None, q], W[None], rc, rig=rf(sm[q])[None], tint=np.full((1, 3), f['k']), lift=.002, fold=0))
        print('  ', [p.tris for p in parts][:2], sum(p.tris for p in parts))
        lods.append(drop(merge(*parts)))
    k = H / -lods[0].v[:, 1].min()
    for g in lods:
        g.v = g.v * [1, k, 1]
    cen, area = np.concatenate(cen) * [1, k, 1], np.concatenate(area)
    # 石面本身也挡光：在 z<0 处放一层很厚的“叶”
    X, Y = np.meshgrid(np.linspace(-1.1, 1.1, 34), np.linspace(-H - .3, .4, 48))
    wall = np.stack([X.ravel(), Y.ravel(), np.full(X.size, -.05)], 1)
    lods, tint = finish(lods, np.concatenate([cen, wall]), np.concatenate([area, np.full(len(wall), .012)]), cell=.05, reach=.6, k=.55, ctr=None, ground=None, nk=.35, gain=(.06, .60))
    lods = [soften(g, (0, -H * .5, -1.6), q, (1, 1.6, 1), only=g.rig[:, 3] > .25) for g, q in zip(lods, (.22, .35, .5))]
    return lods, tint


SPEC = {'creeper': dict(height=2.5, seed=71, fine=.12, pin=23, n1=262, n2=96, tex=1)}
WALL = None


def views(name, lods):
    return ((0, 0, 1.05), (62, 6, 1.05), (20, -25, 1.3), (-35, 28, 1.7, (0, -.5, .1)))


def near(name, lods):
    return ((10, 10, 4.2, (.0, -.35, .15)), (40, 0, 6, (.05, -1.1, .15)), (-25, 5, 8, (-.3, -.3, .2)), (15, -10, 5, (.1, -2.0, .1)))


if __name__ == '__main__':
    # 预览时垫一堵灰白石墙
    _stage = stage
    def stage(name, items, tex=None, **kw):
        items = [it for it in items]
        hold = bpy.ops.render.render
        return _stage(name, items, tex, **{**kw, 'ground': None})
    import _leaf
    _leaf.stage = stage
    go(SPEC, textures, build, (paint_smoothbark, paint_leaf, paint_pinna, paint_pair, stamp, leaf_mask), views, near, lodview=lambda n, l: dict(views=((0, 0),), wh=(1500, 760), gap=1.15), meta=lambda n, l: dict(hang=1, sway=.035), cres=1024, nres=1024)
