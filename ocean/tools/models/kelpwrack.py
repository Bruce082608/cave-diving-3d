"""潮线漂积物：2 m 长一条晒干的马尾藻，黄褐到黑褐，带气囊；混着枯海草叶、小树枝、贝壳碎片、珊瑚砾和半个椰壳。贴着沙面，static。"""
from _leaf import *


def paint_mat(w, h, seed):
    """压实的干藻垫：一层层细枝叶盖出来，缝里近黑。"""
    rng = np.random.default_rng(seed)
    n1, n2 = pnoise((h, w), 120, seed, 3), pnoise((h, w), 8, seed + 1, 2)
    c = mix(rgb('#33241a'), rgb('#4d3622'), smoothstep(-.6, .7, n1)[..., None]) * (1 + .2 * n2)[..., None]
    z = .002 * n1
    img = np.zeros((h, w, 3), np.float32); cv = c.astype(np.float32)
    zz = z.astype(np.float32)
    cols = [rgb(q).astype(float) for q in ('#6b4a28', '#7f5c30', '#573c22', '#94703c', '#44301e', '#a5834c', '#5f5230')]
    for i in range(5200):
        t = i / 5200
        x, y, a = rng.random() * w, rng.random() * h, rng.normal(0, .9) if rng.random() < .7 else rng.uniform(0, math.pi)
        L = rng.uniform(8, 34) * (1.6 if i % 9 == 0 else 1)
        b = a + rng.normal(0, .5)
        p = np.array([[x, y], [x + math.cos(a) * L * .5, y + math.sin(a) * L * .5], [x + math.cos(a) * L * .5 + math.cos(b) * L * .5, y + math.sin(a) * L * .5 + math.sin(b) * L * .5]])
        k = cols[rng.integers(len(cols))] * rng.uniform(.6, 1.15) * mix(.55, 1.1, t)
        th = int(rng.integers(1, 5))
        for ox in (-w, 0, w):        # 沿长度方向无缝
            if p[:, 0].max() + ox < -6 or p[:, 0].min() + ox > w + 6:
                continue
            q = np.round((p + [ox, 0]) * 8).astype(np.int32)[None]
            cv2.polylines(cv, q + np.array([8, -14]), False, (k * .28).tolist(), th, cv2.LINE_AA, 3)
            cv2.polylines(cv, q, False, k.tolist(), th, cv2.LINE_AA, 3)
            cv2.polylines(zz, q, False, float(.0015 + .004 * t), th, cv2.LINE_AA, 3)
        if i % 14 == 0:             # 气囊
            r = int(rng.integers(3, 6))
            cv2.circle(cv, (int(x), int(y)), r, (rgb('#a07a42') * rng.uniform(.7, 1.1)).tolist(), -1, cv2.LINE_AA)
            cv2.circle(cv, (int(x - r * .3), int(y + r * .3)), max(r // 3, 1), (rgb('#c9a566')).tolist(), -1, cv2.LINE_AA)
            cv2.circle(zz, (int(x), int(y)), r, .0065, -1, cv2.LINE_AA)
    sand = smoothstep(.35, .8, pnoise((h, w), 60, seed + 5, 3))
    c = over(cv, '#cbb891', .45 * sand * smoothstep(-.2, .5, pnoise((h, w), 5, seed + 6)))
    return np.clip(c, 0, 1), cv2.GaussianBlur(zz, (0, 0), .8).astype(float), .88


def paint_dryleaf(w, h, seed, a, b, saw=9):
    """马尾藻的干叶片：窄，缘有锯齿，中脉深，布满毛窝小点。"""
    u, v = cellgrid(w, h)
    c2 = np.abs(u - .5) * 2
    n1, n2 = pnoise((h, w), 60, seed, 2, 2.), pnoise((h, w), 7, seed + 1, 2, 3.)
    c = mix(rgb(a), rgb(b), smoothstep(-.7, .7, n1 + .4 * n2)[..., None])
    c = over(c, '#2f2115', .7 * bell(c2, .10) + .5 * smoothstep(.9, 1.3, n2 + .4))
    c = over(c, rgb(b) * 1.35, .5 * smoothstep(.7, 1, c2) * ((v * saw) % 1 > .5))
    c = over(c, '#cdbb94', .25 * smoothstep(.5, 1., pnoise((h, w), 24, seed + 2, 3)))
    return c, .0006 * n1 - .0004 * bell(c2, .1), .80


def paint_shell(w, h, seed, a, b, ribs=22, rings=5):
    """蛤壳：放射肋和生长环。u 横跨扇面，v 从壳顶到缘。"""
    u, v = cellgrid(w, h)
    n1 = pnoise((h, w), 70, seed, 2)
    rb = np.cos(u * tau * ribs)
    g = (v * rings + .06 * n1) % 1
    c = mix(rgb(a), rgb(b), smoothstep(.2, .9, v + .25 * n1)[..., None]) * (1 + .06 * rb)[..., None]
    c = over(c, rgb(b) * .62, .55 * bell(g - .92, .10))
    return c, .0005 * rb * smoothstep(.05, .4, v) - .0006 * bell(g - .95, .06), .45


def paint_husk(w, h, seed):
    """椰棕：顺着纵向的粗纤维，灰褐，局部磨光。"""
    u, v = cellgrid(w, h)
    n1, n2, n3 = pnoise((h, w), 9, seed, 2, 12.), pnoise((h, w), 100, seed + 1, 3), pnoise((h, w), 24, seed + 2, 2, 7.)
    c = mix(rgb('#6d533a'), rgb('#a58b68'), smoothstep(-.8, .8, n2 + .6 * n1)[..., None])
    c = over(c, '#33261a', .7 * bell(n3, .10))
    c = over(c, '#c3ab85', .45 * smoothstep(.4, 1., n1))
    return c, .0016 * n1 - .002 * bell(n3, .1), .92


def paint_meat(w, h, seed):
    """剖开的椰子：v=0 碗底，往上是发黄的残肉、黑褐硬壳口、断开的棕纤维边。"""
    u, v = cellgrid(w, h)
    n1, n2 = pnoise((h, w), 60, seed, 3), pnoise((h, w), 6, seed + 1, 2, .3)
    c = mix(rgb('#8d7a5c'), rgb('#c9bb98'), smoothstep(-.6, .7, n1)[..., None])
    c = over(c, '#4b3a26', .65 * smoothstep(.3, .9, pnoise((h, w), 34, seed + 2, 3)))
    k = smoothstep(.60, .63, v + .02 * n1)
    c = c + (rgb('#33241a') * (1 + .3 * n2)[..., None] - c) * k[..., None]
    k = smoothstep(.72, .75, v + .02 * n1)
    f = pnoise((h, w), 10, seed + 3, 2)
    c = c + (mix(rgb('#7a5d3f'), rgb('#b99d74'), smoothstep(-.6, .7, f)[..., None]) - c) * k[..., None]
    return c, .0010 * f * k + .0004 * n1, .85


def textures(name, sp):
    s = sp['seed']
    T = Sheet(2048)
    T.put('mat', 0, 0, **look(paint_mat(2048, 640, s)), size=(2.0, .62), wrap=(True, False))
    for i, (a, b) in enumerate((('#6f4d2a', '#93703c'), ('#553a22', '#7a5a32'), ('#8a6836', '#b18f54'), ('#3f2c1d', '#5c4329'), ('#7d7040', '#a3965c'))):
        T.put(f'l{i}', i * 132, 650, **look(paint_dryleaf(128, 512, s + 9 + i * 5, a, b)), size=(.012, .05))
    T.put('stem', 670, 650, **look(paint_smoothbark(64, 512, s + 40, '#4e3823', '#7b5c37', crack=.4, ring=.3, lk=0, mk=0)), size=(.01, .1), wrap=(True, False), bump=.3)
    u, v = cellgrid(64, 64)
    T.put('ball', 742, 650, mix(rgb('#8a6532'), rgb('#c39c58'), smoothstep(-.6, .7, pnoise((64, 64), 26, s + 41, 2))[..., None]) * (1 - .4 * smoothstep(.2, 0, v))[..., None], None, (.02, .01), .55, wrap=(True, False))
    for i, (a, b) in enumerate((('#b9a67c', '#93835a'), ('#7d6d47', '#5e5136'))):       # 枯海草
        c, H, r = paint_dryleaf(64, 512, s + 50 + i, b, a, 0)
        T.put(f'g{i}', 820 + i * 70, 650, c, H, (.012, .3), .8)
    for i, (a, b) in enumerate((('#e6d3c0', '#cfa189'), ('#ece6d8', '#c9bda4'), ('#d9b7a6', '#a8786a'))):
        T.put(f's{i}', 970 + i * 260, 650, **look(paint_shell(256, 256, s + 60 + i, a, b)), size=(.05, .035))
    T.put('nacre', 970, 910, over(mix(rgb('#e9e2d6'), rgb('#d8c3bb'), smoothstep(0, 1, cellgrid(256, 256)[1])[..., None]), '#b59a86', .4 * smoothstep(.2, .9, pnoise((256, 256), 40, s + 66, 3))), None, (.05, .035), .30)
    u, v = cellgrid(256, 256)
    r_ = (v * 7 + u) % 1
    T.put('spire', 1230, 910, over(mix(rgb('#cdb596'), rgb('#a5815f'), smoothstep(-.4, .6, pnoise((256, 256), 30, s + 67, 3))[..., None]), '#5d4430', .7 * bell(np.minimum(r_, 1 - r_), .10)), .0012 * np.sin(r_ * math.pi), (.03, .05), .5, wrap=(True, False))
    c = mix(rgb('#cfc6b2'), rgb('#ece6d8'), smoothstep(-.5, .6, pnoise((256, 256), 30, s + 68, 3))[..., None])
    f1, _, _ = worley(np.stack([u * 14, v * 14, 0 * u], -1), 1., s)
    T.put('coral', 1490, 910, over(c, '#8d8068', .6 * smoothstep(.32, .18, f1)), -.0012 * smoothstep(.35, .15, f1), (.05, .05), .9, wrap=(True, False))
    T.put('husk', 0, 1200, **look(paint_husk(700, 460, s + 70)), size=(.55, .16), wrap=(True, False))
    T.put('meat', 710, 1200, **look(paint_meat(700, 460, s + 71)), size=(.5, .13), wrap=(True, False))
    T.put('twig', 1420, 1200, **look(paint_smoothbark(128, 512, s + 72, '#8b8172', '#b9b0a0', crack=.7, ring=.3, lk=0, mk=.1)), size=(.05, .3), wrap=(True, False))
    # 远处的藻团
    m = leaf_mask(128, 512, ([0, .15, .5, .85, 1], [.2, .8, 1, .7, 0]))
    lk = []
    for i in range(5):
        x0, y0, x1, y1 = [int(round(q * 2048)) for q in T.rect(f'l{i}')]
        lk.append((T.c[y0:y1, x0:x1], np.zeros((y1 - y0, x1 - x0))))
    for i in range(2):
        c, H, r = paint_clump(300, 300, s + 80 + i, lk, ([0, .15, .5, .85, 1], [.2, .8, 1, .7, 0]), n=230, size=(.20, .38), ratio=.12, dark='#2b1f15', bright=(.6, 1.2))
        T.put(f'c{i}', 1560 + i * 0, 1200 + i * 310, c, H, (.2, .2), .85)
    return T


def dome(c, r, ax, n, m, rect, squash=1., lip=0.):
    pr = np.array([[math.sin(t) * r, -math.cos(t) * r * squash] for t in np.linspace(.0, math.pi / 2, m)])
    return lathe(pr, n, rect, axis=ax, at=c)


def build(name, sp, T):
    rng0 = np.random.default_rng(sp['seed'])
    # 垫子的平面形状：沿 x 的一条，宽窄不一、略弯，几处断续
    half = 1.0
    zc = lambda x: .075 * np.sin(np.asarray(x) * 2.6 + .6) + .03 * np.sin(np.asarray(x) * 6.5)
    wd = lambda x: (.155 + .055 * np.sin(np.asarray(x) * 4.1 + 1.2) + .035 * np.sin(np.asarray(x) * 9.7)) * smoothstep(1.02, .72, np.abs(x)) ** .7 + .004
    def top(x, z):
        x, z = np.asarray(x, float), np.asarray(z, float)
        q = np.abs(z - zc(x)) / np.maximum(wd(x), 1e-3)
        b = .5 + .5 * noise(np.stack([x, 0 * x, z], -1), .11, 3) + .35 * noise(np.stack([x, 0 * x, z], -1), .045, 4)
        return np.maximum(1 - q ** 2.2, -.5) * (.020 + .026 * np.clip(b, 0, 1.4)) - .006
    lods = []
    cx = np.array([.52, 0, .05])            # 椰壳的位置
    # 散落的干藻：先定好一组，二三级从里面挑
    N = 210; M = 260      # 另有一圈铺在垫子边上，把边缘打碎
    x = np.clip(rng0.normal(0, .55, N) * 1.15, -1.0, 1.0)
    z = zc(x) + wd(x) * np.clip(rng0.normal(0, .55, N), -1.35, 1.35)
    a = rng0.normal(0, .8, N) + (rng0.random(N) < .5) * math.pi
    ex = rng0.uniform(-1.02, 1.02, M); es = np.where(rng0.random(M) < .5, -1, 1.)
    x = np.concatenate([x, ex]); z = np.concatenate([z, zc(ex) + es * (wd(ex) * rng0.uniform(.86, 1.10, M) + rng0.uniform(-.004, .012, M))])
    a = np.concatenate([a, rng0.uniform(0, 2 * math.pi, M)]); N += M
    y = np.maximum(top(x, z), 0) + .004
    B = np.stack([x, y, z], 1)
    D = np.stack([np.cos(a), rng0.uniform(-.05, .50, N), np.sin(a)], 1)
    U = unit(np.stack([rng0.normal(0, .55, N), np.ones(N), rng0.normal(0, .55, N)], 1))
    flat = (top(x, z) < .006) | (np.arange(N) >= N - M)      # 垫子外的叶子平贴在沙上，不悬空
    D[flat, 1] = rng0.uniform(-.03, .06, flat.sum()); U[flat] = unit(np.stack([rng0.normal(0, .16, flat.sum()), np.ones(flat.sum()), rng0.normal(0, .16, flat.sum())], 1)); B[flat, 1] = np.maximum(top(x[flat], z[flat]), 0) + .003
    D = unit(D)
    L = rng0.uniform(.045, .10, N); k = rng0.integers(0, 5, N); tn = rng0.uniform(.7, 1.1, N)
    far = np.hypot(B[:, 0] - cx[0], B[:, 2] - cx[2]) > .085
    B, D, U, L, k, tn = (q[far] for q in (B, D, U, L, k, tn)); N = len(B)
    for l in range(3):
        rng = np.random.default_rng(sp['seed'] + 4)
        parts = []
        # 垫子
        nx, nz = ((30, 7), (14, 5), (8, 3))[l]
        X = np.linspace(-half, half, nx)
        V = np.linspace(-1.12, 1.12, nz)
        jag = 1 + .16 * noise(np.stack([X * 7, 0 * X, 0 * X], -1), 1., 6)
        Z = zc(X)[:, None] + wd(X)[:, None] * V[None] * np.where(np.abs(V) > .9, jag[:, None], 1)
        P = np.stack([np.repeat(X[:, None], nz, 1), top(np.repeat(X[:, None], nz, 1), Z), Z], -1)
        P[:, [0, -1], 1] = -.022
        g = grid(P, uv=T.rect('mat'), flip=False)
        uvv = P.reshape(-1, 3)[g.f][..., [0, 2]]
        r = T.rect('mat')
        g.uv = np.stack([r[0] + (r[2] - r[0]) * (uvv[..., 0] + 1) / 2, r[1] + (r[3] - r[1]) * np.clip((uvv[..., 1] + .31) / .62, 0, 1)], -1)
        g = Part.of(g)
        if g.normals()[:, 1].mean() < 0:
            g.f, g.uv = g.f[:, ::-1].copy(), g.uv[:, ::-1].copy()
        g.tint[:] = np.interp(P[..., 1].reshape(-1), [-.005, .004, .03], [.62, .82, 1.])[:, None]
        parts.append(g)
        # 翘起的藻叶
        if l < 2:
            o = np.arange(N) if l == 0 else np.arange(0, N, 4)
            parts.append(leaves(tpl_kite(.45), B[o], D[o], U[o], L[o] * (1, 1.7)[l], L[o] * (.105, .24)[l], T.rects([f'l{i}' for i in range(5)], k[o]), fold=.35, bend=np.where(flat[far][o], rng.uniform(-.25, .1, len(o)), rng.uniform(-.5, 1.1, len(o))), twist=rng.uniform(-1, 1, len(o)), tint=tn[o][:, None] * np.ones(3), lift=.0008))
        else:
            o = np.arange(0, N, 16)
            parts.append(leaves(tpl_kite(.5), B[o] - D[o] * [.09, 0, .09], D[o] * [1, .2, 1], U[o] * [.6, 1, .6], .19, .06, T.rects(['c0', 'c1'], k[o] % 2), fold=-.1, tint=np.ones((len(o), 3)), lift=.003))
        # 枝和气囊
        for i in range((13, 4, 0)[l]):
            x0 = rng.uniform(-.88, .82); z0 = float(zc(x0) + wd(x0) * rng.uniform(-1.1, 1.1))
            a = rng.normal(0, .7) + (i % 2) * math.pi
            q = np.linspace(0, 1, (6, 3)[l]); Ls = rng.uniform(.14, .30)
            ang = a + rng.uniform(-1.2, 1.2) * q
            C = np.stack([x0 + np.cumsum(np.cos(ang)) * Ls / len(q), 0 * q, z0 + np.cumsum(np.sin(ang)) * Ls / len(q)], 1)
            C[:, 0] = np.clip(C[:, 0], -1.02, 1.02)
            C[:, 1] = np.maximum(top(C[:, 0], C[:, 2]), 0) + .004 + .022 * np.sin(q * math.pi) * rng.uniform(.2, 1.2)
            if np.min(np.hypot(C[:, 0] - cx[0], C[:, 2] - cx[2])) < .095:
                continue
            parts.append(pipe(C, np.interp(q, [0, 1], [.0032, .0014]) * (1, 1.6)[l], 3, T.rect('stem'), tint=np.full(3, rng.uniform(.7, 1.1))))
            if l == 0:
                for j in range(3):
                    w = C[rng.integers(1, len(C))] + np.array([rng.normal(0, .012), rng.uniform(.002, .010), rng.normal(0, .012)])
                    rr = rng.uniform(.0035, .0055)
                    b = lathe(np.array([[0, -1], [.87, -.45], [.87, .45], [0, 1]]) * rr, 4, T.rect('ball'), axis=unit(rng.normal(0, 1, 3)), at=w, tint=np.full(3, rng.uniform(.75, 1.1)))
                    parts.append(b)
        # 枯海草叶
        m = (16, 6, 0)[l]
        if m:
            x0 = rng.uniform(-.9, .9, 16)[:m]; a = rng.normal(0, .6, 16)[:m] + (np.arange(m) % 2) * math.pi
            z0 = zc(x0) + wd(x0) * rng.uniform(-1, 1, 16)[:m]
            q = np.linspace(0, 1, (5, 3)[l])
            bend = rng.uniform(-2, 2, 16)[:m, None]; Ls = rng.uniform(.12, .28, 16)[:m, None]
            ang = a[:, None] + bend * q
            C = np.stack([x0[:, None] + np.cumsum(np.cos(ang), 1) * Ls / len(q), 0 * ang, z0[:, None] + np.cumsum(np.sin(ang), 1) * Ls / len(q)], -1)
            C[..., 0] = np.clip(C[..., 0], -1.03, 1.03)
            C[..., 1] = np.maximum(top(C[..., 0], C[..., 2]), 0) + .006 + .012 * np.abs(np.sin(q * 5 + np.arange(m)[:, None]))
            S = np.stack([-np.sin(ang), rng.normal(0, .5, (m, 1)) * np.ones_like(ang), np.cos(ang)], -1)
            keep = np.min(np.hypot(C[..., 0] - cx[0], C[..., 2] - cx[2]), 1) > .09
            w = np.interp(q, [0, .5, 1], [.0045, .005, 0]) * (1, 1.6)[l]
            parts.append(ribbons(C[keep], S[keep], np.broadcast_to(w, (keep.sum(), len(q))), T.rects(['g0', 'g1'], np.arange(m)[keep] % 2), lift=.0006, tint=np.repeat(rng.uniform(.8, 1.05, 16)[:m][keep][:, None], 3, 1)))
        # 半个椰壳：口斜朝上，外面是棕，里面是残肉
        ax = unit(np.array([-.34, 1, .42])); R = .078
        n, m = ((18, 5), (10, 3), (6, 2))[l]
        c0 = cx + [0, float(top(cx[0], cx[2])) + R * .74, 0]
        t = np.linspace(0, math.pi / 2, m)
        if l == 2:
            t = np.array([.55, math.pi / 2])
        rim = 1 + .035 * np.sin(np.arange(n) / n * tau * 3) + .02 * np.sin(np.arange(n) / n * tau * 7 + 1)
        def bowl(r, sq, rect, wob=True):
            pr = np.stack([np.sin(t) * r, -np.cos(t) * r * sq], 1)
            w = np.ones((len(t), n, 3))
            e = (np.arange(len(t)) / (len(t) - 1))[:, None] ** 3
            w[..., 0] = w[..., 2] = 1 + (rim[None] - 1) * e
            return lathe(pr, n, rect, axis=ax, at=c0, wob=w if wob else None)
        out = bowl(R, 1.12, T.rect('husk'))
        r = T.rect('meat')
        inn = bowl(R * .74, 1.02, (r[0], r[1], r[2], r[1] + (r[3] - r[1]) * .70))
        inn.f, inn.uv = inn.f[:, ::-1].copy(), inn.uv[:, ::-1].copy()
        # 口沿一圈
        an = np.arange(n) / n * tau
        q = lathe(np.array([[R * .74, 0], [R * .88, .004], [R, 0]]) if l == 0 else np.array([[R * .74, 0], [R, 0]]), n, (r[0], r[1] + (r[3] - r[1]) * .70, r[2], r[3]), axis=ax, at=c0, wob=np.stack([rim, np.ones(n), rim], -1)[None] ** np.linspace(0, 1, 3 if l == 0 else 2)[:, None, None])
        if (q.normals() @ ax).mean() < 0:
            q.f, q.uv = q.f[:, ::-1].copy(), q.uv[:, ::-1].copy()
        out.tint[:] = np.interp(out.v[:, 1], [0, .03, .1], [.55, .8, 1])[:, None]
        inn.tint[:] = np.interp((inn.v - c0) @ ax, [-R, 0], [.55, .95])[:, None]
        parts += [out, inn, q]
        # 贝壳：扇形半壳，仰着的露出珠光
        SH = [(-.62, .13, .034, 0, 1, .4), (-.20, -.155, .026, 1, 0, 2.2), (.14, .175, .030, 2, 1, 4.0), (.86, -.05, .022, 1, 1, 1.1), (-.86, .10, .020, 2, 0, 5.2)][:(5, 3, 0)[l]]
        for (x0, z0, r_, kk, up, a) in SH:
            nu, nv = ((7, 4), (4, 2))[l]
            th = np.linspace(-1.22, 1.22, nu); rv = np.linspace(0, 1, nv)
            fx = np.sin(th)[None] * rv[:, None]; fz = (np.cos(th) * 1.05)[None] * rv[:, None]
            hh = .42 * (1 - (rv[:, None] - .30) ** 2 / .49 * 1.0) * (1 - .45 * np.abs(th)[None] ** 2 / 1.5) * np.minimum(rv[:, None] * 4 + .15, 1)
            S = np.stack([fx, hh, fz - .5], -1) * r_
            g = Part.of(grid(S, uv=T.rect(f's{kk}')))
            r = T.rect(f's{kk}'); v0, u0 = np.meshgrid(rv, np.linspace(0, 1, nu), indexing='ij')
            uvp = np.stack([u0, v0], -1).reshape(-1, 2)[g.f]
            mk = lambda r: np.stack([r[0] + (r[2] - r[0]) * uvp[..., 0], r[1] + (r[3] - r[1]) * uvp[..., 1]], -1)
            g.uv = mk(r)
            if (g.normals()[:, 1]).mean() < 0:
                g.f, g.uv = g.f[:, ::-1].copy(), g.uv[:, ::-1].copy()
            h = g.copy(); h.uv = mk(T.rect('nacre'))[:, ::1] if False else h.uv
            uvp2 = np.stack([u0, v0], -1).reshape(-1, 2)[h.f]
            rn = T.rect('nacre'); h.uv = np.stack([rn[0] + (rn[2] - rn[0]) * uvp2[..., 0], rn[1] + (rn[3] - rn[1]) * uvp2[..., 1]], -1)
            h.f, h.uv = h.f[:, ::-1].copy(), h.uv[:, ::-1].copy(); h.v = h.v - [0, .0012, 0]
            q = merge(g, h)
            M = rot([0, 1, 0], a) @ rot([1, 0, 0], .25) @ (rot([1, 0, 0], math.pi) if up else np.eye(3))
            q.v = q.v @ M.T
            q.v = q.v - [0, q.v[:, 1].min(), 0] + [x0, max(float(top(x0, z0)), 0) - .002, z0]
            parts.append(q)
        if l == 0:          # 塔螺、珊瑚断枝
            q = np.linspace(0, 1, 7)
            for (x0, z0, a, Lk) in ((-.40, .16, .5, .052), (.30, -.15, 2.4, .036)):
                h = np.array([math.cos(a), .10, math.sin(a)])
                c = np.array([x0, max(float(top(x0, z0)), 0) + Lk * .16, z0]) + h * (q[:, None] - .5) * Lk
                parts.append(pipe(c, Lk * .20 * np.interp(q, [0, .12, .3, 1], [.55, 1, .95, .06]) * (1 + .10 * np.cos(q * tau * 3)), 6, T.rect('spire'), caps=(.3, 0)))
        for (x0, z0, a, Lk) in ((.02, -.13, 1.0, .085), (-.72, -.11, 2.6, .07), (.70, .17, .2, .06))[:(3, 1, 0)[l]]:
            q = np.linspace(0, 1, (5, 2)[l])
            h = np.array([math.cos(a), 0, math.sin(a)]); s_ = np.array([-h[2], 0, h[0]])
            c = np.array([x0, max(float(top(x0, z0)), 0) + .006, z0]) + h * ((q[:, None] - .5) * Lk) + s_ * (.010 * np.sin(q * 4))[:, None]
            parts.append(pipe(c, .0085 * np.interp(q, [0, .5, 1], [1.05, .95, .8]), (6, 4)[l], T.rect('coral'), caps=(.5, .6)))
            if l == 0:
                w = c[2]
                parts.append(pipe(np.array([w, w + h * .018 + s_ * .020 + [0, .004, 0], w + h * .026 + s_ * .034 + [0, .004, 0]]), np.array([.0072, .0066, .005]), 5, T.rect('coral'), caps=(0, .6)))
        for (x0, z0, a, Lk, r_) in ((-.30, .02, .35, .46, .0085), (.66, -.10, 2.75, .30, .0060))[:(2, 1, 1)[l]]:          # 小树枝
            q = np.linspace(0, 1, (6, 3, 2)[l])
            h = np.array([math.cos(a), 0, math.sin(a)]); s_ = np.array([-h[2], 0, h[0]])
            c = np.array([x0, 0, z0]) + h * ((q[:, None] - .5) * Lk) + s_ * (.018 * np.sin(q * 4.5))[:, None]
            c[:, 1] = np.maximum(top(c[:, 0], c[:, 2]), 0) + r_ * .8 + .012 * q
            parts.append(pipe(c, r_ * np.interp(q, [0, 1], [1, .55]), (6, 4, 3)[l], T.rect('twig'), caps=(.2, .4)))
        print('  ', [p.tris for p in parts][:4], sum(p.tris for p in parts))
        g = drop(merge(*parts), 1e-12)
        g.rig[:] = 0
        lods.append(g)
    cen, area = B + unit(D) * L[:, None] * .5, L * .012
    X, Z = np.meshgrid(np.linspace(-1, 1, 60), np.linspace(-.3, .3, 20))
    H = top(X, Z); ok = H.ravel() > .003
    mt = np.stack([X.ravel(), H.ravel() * .4, Z.ravel()], 1)[ok]
    ao = []
    for g in lods:
        a = leaf_ao(g.v + g.normals() * .006, np.concatenate([cen, mt]), np.concatenate([area, np.full(len(mt), .0011)]), cell=.022, dirs=26, reach=.16, k=.55, N=g.normals(), nk=.35)
        ao.append(np.clip(np.clip((a - .10) / .62, 0, 1) ** .9 * np.interp(g.v[:, 1], [-.01, .004, .04], [.5, .72, 1]), .15, 1))
    return lods, tints(lods, ao)


SPEC = {'kelpwrack': dict(height=.09, seed=21, tex=1)}


def views(name, lods):
    return ((0, 26, 1.1), (20, 72, 1.1), (15, 22, 5.5, (.50, .05, .05)), (-10, 26, 5.5, (-.42, .02, .08)))


if __name__ == '__main__':
    go(SPEC, textures, build, (paint_mat, paint_dryleaf, paint_shell, paint_husk, paint_meat, paint_smoothbark, paint_clump, stamp, leaf_mask), views, lambda n, l: ((40, 30, 7, (-.62, .02, .12)), (10, 40, 7, (.1, .02, -.1))),
       lodview=lambda n, l: dict(views=((0, 28),), gap=1.12, wh=(1500, 520)), meta=lambda n, l: dict(rig='static', length=2.0, thick=.09), cres=1024, nres=1024)
