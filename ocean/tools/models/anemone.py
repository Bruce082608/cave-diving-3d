"""公主海葵（Heteractis magnifica）0.5 m：紫红光滑的柱体上一张波状口盘，盘面密插一百五十来根手指粗的触手，
触手圆柱形、梢头钝圆发亮，朝同一股水流微微倒伏，边缘的往外垂。用法：anemone.py [look|export] [lod] [rig] [tex]"""
from _softlife import *

R0 = .185       # 口盘半径
PAL = dict(root='#5e4a30', mid='#94804e', up='#b9a468', ring='#a98d58', tip='#f1efb4', disc='#6f5a38', disc2='#9b8450', lip='#d9c58c', col='#94407f', col2='#602757', pale='#cf98b4')


def disc_sheet():
    na = 96
    a = np.arange(na) / na * tau
    R = R0 * (1 + .07 * np.sin(2 * a + .4) + .05 * np.sin(3 * a + 2.2))
    rng = np.random.default_rng(1)
    def force(P, k):
        r = np.hypot(P[..., 0], P[..., 2]) / R0
        d = np.zeros_like(P)
        want = .022 * smoothstep(0, .5, r) - .060 * smoothstep(.55, 1.2, r)
        d[..., 1] = (want - P[..., 1]) * .02 + (rng.normal(0, .001, P.shape[:2]) if k < .3 else 0)
        return d
    P = ruffle(16, na, R, lambda t: 1 + .26 * float(smoothstep(.35, 1.02, t)), .03, 4, .35, force, np.clip(np.linspace(-.5, 4, 17), .02, 1), 240, waves=(3, 7), kick=.03, bendr=.4)
    return Sheet(P + [0, .176 - P[0, 0, 1], 0])


def body(sh, nt, na, nc):
    """口盘 → 圆缘 → 柱体。返回网格点和每行部位（0 盘 1 柱）。"""
    a = np.arange(na) / na * tau
    t = np.linspace(0, 1, nt + 1) ** .9
    A, T = np.meshgrid(a, t)
    top = sh(T, A)
    e = np.stack([np.cos(a), 0 * a, np.sin(a)], -1)
    s = np.linspace(0, 1, nc + 1)[1:]
    edge = top[-1]
    n1 = sh.normal(np.ones(na), a)
    out = unit(edge - sh(np.full(na, .92), a))
    # 从盘缘下翻，收成柱腰，再到略宽的足盘
    rc = .092 * (1 + .05 * np.sin(2 * a + 1) + .03 * np.sin(5 * a))
    waist = e * rc[:, None] + [.004, .070, -.004]
    foot = e * (rc * 1.32 * (1 + .06 * np.sin(3 * a)))[:, None] + [0, -.028, 0]
    K = [edge, edge - n1 * .016 + out * .004, edge * .80 + waist * .20 - [0, .030, 0], waist * .62 + edge * .38 - [0, .030, 0], waist, foot * .5 + waist * .5 - e * .004, foot]
    q = np.array([0, .10, .28, .46, .66, .84, 1.])
    C = np.stack([np.stack([PchipInterpolator(q, np.stack(K)[:, j, k])(s) for k in range(3)], -1) for j in range(na)], 1)
    return np.concatenate([top, C]), np.r_[np.zeros(nt + 1), np.ones(nc)].astype(int), t, s


def texture():
    A = Atlas(1024)
    # 触手：三种深浅，v 从根到梢
    rects = []
    for i in range(3):
        w, h = 256, 1000
        n, g, m = pnoise((h, w), 12, 20 + i, 2, 6.), pnoise((h, w), 7, 30 + i, 2), pnoise((h, w), 90, 40 + i, 2)
        v = np.linspace(0, 1, h)[:, None] + .008 * m
        c = ramp(v, [(0, PAL['root']), (.25, PAL['mid']), (.62, PAL['up']), (.78, PAL['ring']), (.865, '#b4a064'), (.93, PAL['tip']), (1, '#f6f3c4')])
        c = c * (1 + .10 * n + .07 * g + .08 * m)[..., None]
        sp = smoothstep(.55, .95, pnoise((h, w), 10, 50 + i, 1)) * smoothstep(.9, .7, v)           # 共生藻的细斑
        c = c * (1 - .22 * sp)[..., None]
        H = .10 * n + .05 * g + .12 * np.sin(v * 150 + 2 * m) * smoothstep(.0, .3, v) * smoothstep(.92, .7, v) * .5
        rects.append(A.put(4 + i * 136, 4, np.clip(c, 0, 1), relief(H, .25, .7, True), np.clip(.40 + .05 * g, 0, 1), ss=2))
    # 口盘：放射的细沟，中央一道唇
    n = 1000
    y, x = np.mgrid[0:n, 0:n] / n * 2 - 1
    r, a = np.hypot(x, y), np.arctan2(y, x)
    wob = pnoise((n, n), 130, 3, 3)
    rad = np.sin(48 * a + 3 * wob) * smoothstep(.05, .25, r)
    H = .35 * rad + .25 * pnoise((n, n), 16, 4, 2) + .3 * wob
    c = mix(rgb(PAL['disc']), rgb(PAL['disc2']), np.clip(.5 + .28 * rad + .45 * wob, 0, 1)[..., None])
    lip = np.exp(-((np.hypot(x * .55, y) - .055 - .010 * np.sin(14 * a)) / .035) ** 2)
    c = mix(c, rgb(PAL['lip']), np.clip(lip + .35 * smoothstep(.20, .05, r), 0, 1)[..., None])
    slit = smoothstep(.035, .012, np.hypot(x * .40, y))
    c = c * (1 - .85 * slit)[..., None]
    H = H + 2.2 * lip - 3 * slit
    disc_ = A.put(516, 516, np.clip(c, 0, 1), relief(blur(H, 1.2), .42, .6), .5, ss=2)
    # 柱体：紫红，纵向隔膜的浅纹，上部一排排吸盘状小疣
    w, h = int(1000 / 1.25), 1000
    m, f, g = pnoise((h, w), 160, 5, 3), pnoise((h, w), 40, 6, 2, 8.), pnoise((h, w), 6, 7, 2)
    v = np.linspace(0, 1, h)[:, None]
    H = .5 * f + .06 * g + .3 * m + .10 * pnoise((h, w), 30, 8, 1, .3) * smoothstep(.3, .8, v)
    pts = disc(w * .1, h * .1, 5.4, 9, True)
    b = H.copy()
    keep = pts[np.random.default_rng(2).random(len(pts)) < smoothstep(75, 10, pts[:, 1])]
    I, T_, _ = splat(H, .1, [[*p, .1, .9, *p, .55, .7, .8] for p in keep], True)
    c = mix(rgb(PAL['col2']), rgb(PAL['col']), np.clip(.62 + .30 * f + .30 * m + .10 * g, 0, 1)[..., None])
    c = mix(c, rgb(PAL['pale']), (.35 * smoothstep(.25, .75, f) * (1 - v) + .55 * smoothstep(.10, 0, v))[..., None])
    c = np.where((I >= 0)[..., None], mix(c, rgb(PAL['pale']), .55), c)
    c = c * mix(.65, 1.04, cavity(H, .1, (3, 10), True))[..., None]
    ex = lambda q: np.pad(q, ((0, 0), (0, 1000 - w)) + ((0, 0),) * (q.ndim - 2), mode='wrap')
    col = A.put(516, 4, ex(np.clip(c, 0, 1)), ex(relief(blur(H, .8, True), .1, .45, True)), .50, ss=2)
    return A, rects, disc_, col


def trunk(sh, dim, disc_, col, turns):
    P, kind, t, s = body(sh, *dim)
    nr, na = P.shape[:2]
    g = skin(P, closed=True)
    i, j = np.divmod(np.arange(nr * na), na)
    a = np.arange(na) / na * tau
    low = kind[i[g.f].max(1)]
    tt = np.r_[t, np.ones(dim[2])]
    q = np.stack([np.outer(tt, np.cos(a)), np.outer(tt, np.sin(a))], -1).reshape(-1, 2) * .5 + .5
    uv = np.array(disc_[:2]) + q[g.f] * (np.array(disc_[2:]) - np.array(disc_[:2]))
    u = j[g.f] / na
    u = np.where((u.max(1, keepdims=True) - u) > .5, u + 1, u) * turns
    u = (u - np.floor(u.min(1, keepdims=True) + 1e-9)) / 1.25
    sv = np.r_[np.zeros(len(t)), s]
    e = np.stack([col[0] + (col[2] - col[0]) * u, col[1] + (col[3] - col[1]) * sv[i[g.f]]], -1)
    g.uv = np.where((low == 1)[:, None, None], e, uv)
    y = np.clip(g.v[:, 1] / .26, 0, 1)
    g.rig = np.stack([phase(g.v), .30 * y ** 1.4, 0 * y, np.full(len(y), .3)], 1)
    g.mat = low
    if g.normals()[:na, 1].mean() < 0:
        g = g.flipped()
    return tidy(g)


def phase(p):
    """相邻触手相位相近，一阵水流推过去成一片波。"""
    return np.clip(.5 + .35 * noise(p, .16, 3), 0, 1)


def roots(sh, n, rng):
    """盘面上均匀撒点（按真实面积），中央留出口。"""
    t, a = np.sqrt(rng.uniform(.03, 1, 6000)) * .99, rng.random(6000) * tau
    edge = rng.random(6000) < .16                    # 边上多排一圈，盖住盘缘
    t = np.where(edge, rng.uniform(.955, .995, 6000), t)
    p = sh(t, a)
    gap, keep = math.sqrt(.155 / n) * .98, []
    while True:
        keep = []
        for k in range(len(p)):
            if len(keep) == 0 or np.min(((p[keep] - p[k]) ** 2).sum(1)) > gap * gap:
                keep.append(k)
                if len(keep) >= n:
                    break
        if len(keep) >= n:
            break
        gap *= .95
    return t[keep], a[keep]


def tentacles(sh, n, kind, rects, seed=5):
    rng = np.random.default_rng(seed)
    t, a = roots(sh, 176, rng)
    if kind:
        t, a = t[:n], a[:n]
    P, N = sh(t, a), sh.normal(t, a)
    wind = np.array([.80, 0, .35])
    gs = []
    q = [np.array([0, .30, .62, .88, .968]), np.array([0, .55, .92]), np.array([0, .85])][kind]
    sides, fat = [5, 3, 3][kind], [1, 1.5, 2.6][kind]
    for k in range(len(P)):
        L = rng.uniform(.074, .106) * mix(1.0, .84, smoothstep(.7, 1, t[k])) * mix(.80, 1, smoothstep(.1, .35, t[k]))
        o = unit(np.array([math.cos(a[k]), 0, math.sin(a[k])]))
        d = unit(N[k] * .8 + [0, .45, 0] + o * .15 + rng.normal(0, .16, 3))
        c = rng.normal(0, 1, 3) * .75
        m = 16
        p = np.empty((m, 3)); p[0] = P[k] - N[k] * .006
        gust = wind * (1 + .5 * noise(P[k:k + 1], .10, 8)[0])
        for i in range(1, m):
            s = i / m
            pull = gust * 1.5 * s + o * 1.0 * s * smoothstep(.45, 1, t[k]) + [0, -.9 * s * smoothstep(.55, 1.05, t[k]) + .35 * (1 - t[k]), 0] + c * (1.2 * s - .3)
            d = unit(d + pull * (1.9 / m))
            p[i] = p[i - 1] + d * L / (m - 1)
        r0 = rng.uniform(.0053, .0067) * fat
        prof = np.interp(q, [0, .12, .5, .80, .90, .968, 1], [1.14, 1., .90, .93, 1.05, .70, .4]) if kind == 0 else np.interp(q, [0, .5, .92], [1.05, 1, .95])
        if kind == 2:                                   # 最远一级：每根一座三棱锥
            q = np.array([0, 1.])
        x = resample(p, q * .985)
        root = phase(P[k:k + 1])[0]
        own = np.clip(root + rng.normal(0, .07), 0, 1)
        y0 = .30 * np.clip(P[k, 1] / .26, 0, 1) ** 1.4
        rig = np.stack([mix(root, own, q), mix(y0, 1, q ** 1.25), 0 * q, mix(.45, 1, q)], 1)
        tone = rng.uniform(.80, 1.08) * (1 + rng.normal(0, .035, 3)) * (1 + .12 * noise(P[k:k + 1], .09, 2)[0])
        if kind == 2:
            T_, N_, B_ = frames(x)
            b = rng.random() * tau + np.arange(3) / 3 * tau
            e = np.cos(b)[:, None] * N_[0] + np.sin(b)[:, None] * B_[0]
            u0, v0, u1, v1 = rects[k % 3]
            f = np.array([(0, 1, 3), (1, 2, 3), (2, 0, 3)])
            V = np.concatenate([x[:1] + e * r0, x[1:] + T_[1:] * .004])
            if np.cross(V[1] - V[0], V[3] - V[0]) @ (e[0] + e[1]) < 0:
                f = f[:, ::-1]
            T = np.array([[u0, mix(v0, v1, .3)], [mix(u0, u1, .5), mix(v0, v1, .3)], [u1, mix(v0, v1, .3)], [mix(u0, u1, .5), v1]])
            gs.append(G(V, f, T[f], rig[[0, 0, 0, 1]], None, np.concatenate([e, unit(T_[1:] + [0, .3, 0])]), np.clip(np.tile(tone, (4, 1)), 0, 1)))
            continue
        gs.append(pipe(x, r0 * prof, sides, rects[k % 3], v=q, tip=[.45, .8, .5][kind], spin=rng.random() * tau, rig=rig, tint=np.clip(np.tile(tone, (len(q), 1)), 0, 1)))
    return fuse(*gs)


if __name__ == '__main__':
    A, rects, disc_, col = texture()
    tex = A.done(1024)
    sh = disc_sheet()
    lods = []
    for k, (dim, n) in enumerate((((5, 42, 6), 176), ((3, 24, 4), 92), ((2, 11, 2), 70))):
        b, f = trunk(sh, dim, disc_, col, [5, 5, 1][k]), tentacles(sh, n, k, rects)
        print(k, b.tris, f.tris)
        lods.append(fuse(b, f))
    H = lods[0].v[:, 1].max()
    ship('anemone', lods, tex, reach=.09, gamma=.8, lo=.16, samples=36, soft=.5, rig='plant', length=.5,
         views=((25, 10), (120, 38), (15, 3, 3.2, (0, .10, .10)), (40, 30, 5, (.06, .24, .08))), size=620)
