"""伞软珊瑚（Sarcophyton glaucum）0.4 m：粗短的肉柄顶着一张厚伞，伞缘像揉皱的布一样来回翻折；
伞面密生细柄水螅体，张开八根羽状触手，像一层绒毯；伞底和柄光滑发白，有放射细褶。用法：leather.py [look|export] [lod] [rig] [tex]"""
from _softlife import *

W = .205        # 伞半径
PAL = dict(skin='#a98a55', pit='#6f5831', tent='#c0a25c', tip='#f0e3b4', root='#a98d55', mouth='#e6d6a4', stalk='#e3d3ae', stalk2='#b39b6c')
PER = .080      # 伞面贴图周期


def cap_sheet():
    """伞的中面：边缘多长出六成，自己揉出褶来，再受一点下坠和托举。"""
    a = np.arange(132) / 132 * tau
    R = W * .98 * (1 + .09 * np.sin(2 * a + .7) + .06 * np.sin(3 * a + 1.9))
    def force(P, k):
        r = np.hypot(P[..., 0], P[..., 2]) / W
        d = np.zeros_like(P)
        want = .018 * smoothstep(.0, .55, r) - .055 * smoothstep(.6, 1.3, r)
        d[..., 1] = (want - P[..., 1]) * .010 + (rng.normal(0, .0012, P.shape[:2]) if k < .3 else 0)
        return d
    rng = np.random.default_rng(3)
    P = ruffle(20, 132, R, lambda t: 1 + .74 * float(smoothstep(.30, 1.02, t)) ** 1.4, .030, 11, .30, force, np.clip(np.linspace(-.5, 4, 21), .02, 1), 320, waves=(5, 11), kick=.030, bendr=.42)
    P = P * [1, 1, 1] + [0, .232 - P[0, 0, 1], 0]
    return Sheet(P)


def body(sh, nt, na, nr, nb, ns):
    """伞面、圆缘、伞底、柄连成一整张。返回 网格点 (rows, na, 3) 与各行的部位。"""
    a = np.arange(na) / na * tau
    def off(t):
        A, T = np.meshgrid(a, t)
        return sh(T, A), sh.normal(T, A)
    tt = np.linspace(.0, 1, nt + 1) ** .82
    P, n = off(tt)
    th = lambda t: mix(.016, .0072, smoothstep(.2, 1, t))
    top = P + n * th(tt)[:, None, None]
    ph = np.linspace(0, np.pi, nr + 2)[1:-1]
    Pe, ne = off(np.array([1.]))
    out = unit(Pe - off(np.array([.96]))[0])
    k = th(1.)
    rim = Pe + ne * (np.cos(ph) * k)[:, None, None] + out * (np.sin(ph) * k * 1.15)[:, None, None]
    tb = np.linspace(1, .52, nb + 1)
    Pb, nbm = off(tb)
    bot = Pb - nbm * th(tb)[:, None, None]
    # 柄：从伞底圆滑接下来
    rs = .058 * (1 + .07 * np.sin(2 * a + 1) + .05 * np.sin(5 * a))
    e = np.stack([np.cos(a), 0 * a, np.sin(a)], -1)
    s = np.linspace(0, 1, ns + 1)[1:]
    y = mix(.165, -.030, s)
    flare = 1 + .34 * smoothstep(.50, 1.15, s) + .42 * smoothstep(.30, 0, s) ** 1.6
    stem = e[None] * (rs * flare[:, None])[..., None]
    stem[..., 1] = y[:, None] + .012 * np.sin(2 * a + .4) * (1 - s[:, None])
    stem[..., 0] += .016 * np.sin(s * 2.2)[:, None] - .012
    R = [top, rim, bot, stem]
    kind = np.concatenate([np.full(len(q), i) for i, q in enumerate(R)])
    return np.concatenate(R), kind, np.concatenate([tt, np.ones(nr), tb, .5 * (1 - s)])


def texture():
    A = Atlas(1024)
    # 伞面：密布的小水螅体，有的张开有的半收
    w = 640; n = int(w * 2 / 1.3); sc = PER * 1000 / n
    rng = np.random.default_rng(4)
    m1, m2 = pnoise((n, n), 260, 1, 3), pnoise((n, n), 9, 2, 2)
    H = .5 * m1 + .05 * m2
    base = H.copy()
    pts = disc(PER * 1000, PER * 1000, 5.6, 3, True, True)
    caps, kind, tt = [], [], []
    def add(a, b, k, t):
        caps.append([*a, *b]); kind.append(k); tt.append(t)
    for p in pts:
        i, j = min(int(p[1] / sc), n - 1), min(int(p[0] / sc), n - 1)
        z = H[i, j]
        R, ph = rng.uniform(2.8, 4.3), rng.random() * tau
        add([*p, z - .3, 1.0], [*p, z + .25, .75], 0, 0)
        for k in range(8):
            a = ph + (k + rng.normal(0, .08)) / 8 * tau
            e, f = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)])
            add([*(p + e * .3), z + .9, .42], [*(p + e * R), z + .7, .18], 1, 0)
            for u in (.3, .45, .6, .74, .87, .98):
                for sd in (-1, 1):
                    q = p + e * R * u
                    add([*q, z + .85, .13], [*(q + (f * sd * .85 + e * .35) * (1.2 - .6 * u)), z + .6, .08], 2, u)
        add([*p, z + 1.0, .3], [*p, z + 1.2, .22], 3, 0)
    I, T, S = splat(H, sc, caps, True, True)
    hit = I >= 0
    k, t = np.where(hit, np.array(kind)[I], -1), np.where(hit, np.array(tt)[I] + T * .9, 0)
    col = mix(rgb(PAL['pit']), rgb(PAL['skin']), np.clip(.45 + .5 * m1 + .2 * m2, 0, 1)[..., None])
    lay = lambda m, c: np.where(m[..., None], c, col)
    col = lay(k == 0, mix(rgb(PAL['skin']), rgb(PAL['root']), .5))
    col = lay(k == 1, mix(rgb(PAL['root']), rgb(PAL['tent']), np.clip(t * 1.3, 0, 1)[..., None]))
    col = lay(k == 2, mix(rgb(PAL['tent']), rgb(PAL['tip']), np.clip(t * .8, 0, 1)[..., None]))
    col = lay(k == 3, rgb(PAL['mouth']))
    col = np.clip(col * mix(.50, 1.06, cavity(H, sc, (3, 9, 24), True, True))[..., None], 0, 1)
    ext = lambda q, h, v: np.pad(q, ((0, h - q.shape[0]), (0, v - q.shape[1])) + ((0, 0),) * (q.ndim - 2), mode='wrap')
    E = lambda q: ext(q, w * 2, w * 2)
    cap = A.put(0, 0, E(col), E(relief(blur(H, .7, True, True), sc, .55, True, True)), E(np.full((n, n), .6)), ss=2)
    # 远处两级用的伞面：同一张重复三遍缩小
    f3 = lambda q: (lambda b: np.pad(b, ((0, 78), (0, 78)) + ((0, 0),) * (b.ndim - 2), mode='wrap'))(farther(q, 3, 260))
    fa = A.put(300, 660, f3(col), unit(f3(relief(blur(H, .7, True, True), sc, .55, True, True))), .6)
    # 柄和伞底：横向一圈无缝，纵向从伞缘到柄根；细褶顺着柄走，靠近伞底越来越深
    h, v = 640, 368
    N = (h * 2, int(v * 2 / 1.25))
    y = np.linspace(0, 1, N[0])[:, None]
    fold = pnoise(N, 26, 7, 2, 9.); fine = pnoise(N, 7, 8, 2); mot = pnoise(N, 170, 9, 3)
    wart = pnoise(N, 13, 10, 1)
    k = mix(1., .35, smoothstep(.35, .75, y))
    Hs = fold * .9 * k + .07 * fine + .25 * mot + .16 * np.maximum(wart, 0)
    c = mix(rgb(PAL['stalk2']), rgb(PAL['stalk']), np.clip(.62 + .35 * fold * k + .30 * mot + .12 * fine, 0, 1)[..., None])
    c = mix(c, rgb(PAL['skin']), (.75 * smoothstep(.16, .0, y) + .25 * smoothstep(.85, 1., y))[..., None])
    c = c * mix(.70, 1.04, cavity(Hs, .25, (4, 14), True, False))[..., None]
    ex = lambda q: np.pad(q, ((0, 0), (0, v * 2 - N[1])) + ((0, 0),) * (q.ndim - 2), mode='wrap')
    side = A.put(648, 0, ex(np.clip(c, 0, 1)), ex(relief(blur(Hs, .8, True), .25, .6, True)), ex(np.clip(.48 + .06 * mot, 0, 1)), ss=2)
    tent = A.put(8, 660, *tentacle_tile(192, 640, dict(root=PAL['root'], arm=PAL['tent'], tip=PAL['tip']), 3, 15), ss=2)
    return A, cap, fa, side, tent


def mesh(sh, dim, scale, cap, side, margin=.3):
    P, kind, t = body(sh, *dim)
    nr, na = P.shape[:2]
    a = np.arange(na) / na * tau
    g = skin(P, closed=True)
    i, j = np.divmod(np.arange(nr * na), na)
    # 伞面按放射线弧长展开，整张落在平面上再折进周期贴图；其余按 (方位, 沿程)
    s = np.concatenate([np.zeros((1, na)), np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=-1), 0)])
    q = np.stack([s * np.cos(a), s * np.sin(a)], -1).reshape(-1, 2) / (PER * scale)
    low = i[g.f].max(1)
    topf = kind[low] <= 1
    first = np.nonzero(kind == 1)[0].max()
    uv = np.zeros((len(g.f), 3, 2))
    uv[topf] = tiled(q[g.f[topf]], cap, margin)
    sv = (s - s[first]) / (s[-1] - s[first])
    u = j[g.f] / na
    u = np.where((u.max(1, keepdims=True) - u) > .5, u + 1, u) * 3        # 一圈重复三次
    u = (u - np.floor(u.min(1, keepdims=True))) / 1.25
    vv = sv.reshape(-1)[g.f]
    e = np.stack([side[0] + (side[2] - side[0]) * u, side[1] + (side[3] - side[1]) * np.clip(vv, 0, 1)], -1)
    uv[~topf] = e[~topf]
    g.uv = uv
    y = np.clip(g.v[:, 1] / .27, 0, 1)
    rad = np.hypot(g.v[:, 0], g.v[:, 2]) / W
    flex = np.clip(.12 * y + .60 * y ** 1.5 * (.55 + .45 * np.clip(rad, 0, 1)), 0, 1)
    g.rig = np.stack([np.full(len(y), .35) + .1 * np.sin(j / na * tau), flex, 0 * y, .30 + .35 * smoothstep(.5, 1, rad)], 1)
    g.mat = np.where(topf, 0, 1)
    if (g.normals()[:na, 1]).mean() < 0:
        g = g.flipped()
    return tidy(g)


def polyps(g, n, rng, tent, kind):
    m = g.mat == 0
    y = g.v[g.f].mean(1)
    P, N, R, T, _ = sprinkle(g, n, rng, weight=m * (.75 + .5 * smoothstep(.05, .2, np.hypot(y[:, 0], y[:, 2]))), gap=[.0118, .021, .05][kind])
    k = len(P)
    rad = np.hypot(P[:, 0], P[:, 2]) / W
    s = rng.uniform(.0052, .0078, k) * [1, 1.5, 1][kind]
    M = turned(basis(N + rng.normal(0, .16, N.shape)), rng.random(k) * tau)
    H = rng.uniform(.75, 1.15, k)
    P = P + M[..., 2] * (s * H * .92)[:, None]
    if kind == 0:
        pr = [bloom(tent, 8, .48, .16, 1.15, False, i, .10, foot=.17) for i in range(6)]
        w = rng.integers(0, 6, k)
    else:
        pr = [bloom(tent, 6, .30, .26, 0, False, i, .09) for i in range(3)]
        w = rng.integers(0, 3, k)
        P = P - M[..., 2] * (s * H * .6)[:, None]
    tone = (rng.uniform(.80, 1.06, k) * (1 + .10 * noise(P, .07, 3)))[:, None] * (1 + rng.normal(0, .03, (k, 3)))
    g = plant_(pr, P, M, s, R, rng, tone, .09, .8, w)
    g.mat[:] = 5
    return g


if __name__ == '__main__':
    A, cap, fa, side, tent = texture()
    tex = A.done(1024)
    sh = cap_sheet()
    lods = []
    for k, (dim, sc) in enumerate((((8, 84, 1, 3, 5), 1.), ((5, 40, 1, 2, 4), 3.), ((2, 22, 1, 1, 2), 3.))):
        g = mesh(sh, dim, sc, fa if k else cap, side)
        p = polyps(g, [510, 140, 0][k], np.random.default_rng(5), tent, k) if k < 2 else None
        print(k, g.tris, 0 if p is None else p.tris)
        lods.append(fuse(g, p))
    ao = ao_lods(lods, .10, 32, 0., .9, .22)
    for g, q in zip(lods, ao):
        q[np.unique(g.f[g.mat == 5])] = q[np.unique(g.f[g.mat == 5])] * .45 + .55
    ship('leather', lods, tex, ao=ao, soft=.4, rig='plant', length=.4,
         views=((25, 12), (110, 35), (20, 4, 3, (.08, .17, .12)), (40, 38, 5, (.08, .24, .10))), size=620)
