"""银鸥一类的海鸥，翼展 1.15 m、体长 0.5 m：滑翔的姿态。白身子、灰背灰翼，初级飞羽黑梢带小白点，黄嘴带红点，脚收在尾下。
翅膀中段在腕关节处往前折一下再向后收尖，翼面带弧，翼梢微翘；尾羽张成小扇。动作借用 ray：中轴 0 → 翼尖 1。"""
from _lump import *

SPAN = .575
AX = curve([-.25, -.15, 0, .10, .16, .20, .25], [.010, .006, .0, .012, .024, .026, .020])


def loft_body(k):
    n, m = [(16, 22), (10, 12), (6, 7)][k]
    x = np.interp(np.linspace(0, 1, m), [0, .12, .5, .8, 1], [-.205, -.17, .02, .15, .196])
    rx = lambda q, a: np.interp(x, q, a)
    hh = rx([-.205, -.17, -.10, 0, .07, .115, .15, .178, .196], [.004, .018, .040, .056, .050, .036, .0335, .027, .010])
    hw = rx([-.205, -.17, -.10, 0, .07, .115, .15, .178, .196], [.010, .026, .044, .058, .052, .036, .0300, .023, .008])
    g = grid(loft(x, AX(x), hh, hw, n), closed_v=True)
    return wrap(g)


def wing_curve():
    s = np.array([0, .10, .24, .40, .50, .66, .82, .93, 1.])
    lead = np.array([.085, .088, .100, .135, .142, .108, .040, -.030, -.092])       # 前缘 x
    trail = np.array([-.075, -.070, -.062, -.050, -.056, -.074, -.098, -.112, -.106])
    y = np.array([.030, .042, .062, .078, .080, .074, .066, .066, .072])
    return s, lead, trail, y


def wing(k, sd):
    s0, le, te, y0 = wing_curve()
    m, c = [(26, 7), (11, 4), (6, 3)][k]
    s = np.linspace(0, 1, m) ** .92
    f = lambda a: PchipInterpolator(s0, a)(s)
    L, T, Y = f(le), f(te), f(y0)
    q = (np.linspace(0, 1, c)) ** 1.25
    X = L[:, None] + (T - L)[:, None] * q
    if k == 0:          # 翼梢后缘的飞羽尖
        X[:, -1] -= .010 * np.abs(np.sin(s * math.pi * 13)) * smoothstep(.05, .2, s)
    camber = .16 * (L - T)[:, None] * (np.sin(np.clip(q * 1.15, 0, 1) * math.pi) * (1 - .35 * q)) * mix(1, .45, s)[:, None]
    P = np.stack([X, Y[:, None] + camber, np.broadcast_to((.012 + s * (SPAN - .012))[:, None], X.shape)], -1)
    th = (.0085 * (1 - s) + .0022)[:, None] * np.sin(np.clip(q * .9 + .10, 0, 1) * math.pi) ** .7 + .0006
    U = np.stack([np.broadcast_to(s[:, None], X.shape), np.broadcast_to(q[None], X.shape)], -1)
    out = []
    for up in (1, -1):
        Q = P + np.stack([0 * th, up * th, 0 * th], -1)
        rig = np.zeros(Q.shape[:2] + (4,)); rig[..., 0] = .4; rig[..., 1] = s[:, None]
        r = (.02, .52, .98, .74) if up > 0 else (.02, .76, .98, .98)
        g = skin(Q, np.array(r[:2]) + U * (np.array(r[2:]) - np.array(r[:2])), rig=rig)
        g.nrm = Geo.normals(g)
        if g.nrm[:, 1].sum() * up < 0:
            g = g.flipped(); g.nrm = Geo.normals(g)
        out.append(g if sd > 0 else g.mirrored())
    return out


def tail(k):
    u = np.linspace(-1, 1, [9, 5, 3][k]); q = np.linspace(0, 1, [4, 3, 2][k])
    X = -.165 - (.125 - .012 * u[None] ** 2) * q[:, None]
    Z = u[None] * (.022 + .050 * q[:, None])
    P = np.stack([X, AX(-.165) + .004 - .004 * u[None] ** 2 + 0 * X, Z], -1)
    U = np.stack([np.broadcast_to(u * .5 + .5, X.shape), np.broadcast_to(q[:, None], X.shape)], -1)
    a = skin(P, np.array([.70, .30]) + U * np.array([.26, .18])); a.nrm = Geo.normals(a)
    if a.nrm[:, 1].sum() < 0:
        a = a.flipped(); a.nrm = Geo.normals(a)
    b = a.flipped()
    a.v, b.v = a.v + [0, .0012, 0], b.v - [0, .0012, 0]
    return [a, b]


def bill(k, rect):
    n = [8, 5, 3][k]
    p = np.array([(.186, .024, 0), (.210, .021, 0), (.232, .0155, 0), (.243, .0080, 0)])
    return [pipe(p, [.0135, .0100, .0068, .0012], n, rect, v=np.linspace(0, 1, 4), tip=1., oval=np.tile([1.15, .72], (4, 1)), up=(0, 1, 0), rig=np.zeros((4, 4)))]


def body_tile(w, h):
    """u 绕一圈（0 背脊），v 尾 → 吻。"""
    u, v = np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h)
    m, f = pnoise((h, w), w * .2, 3, 2, 2.), pnoise((h, w), w * .03, 4, 2, 2.5)
    back = np.minimum(u, 1 - u) * 2
    c = np.broadcast_to(rgb('#f1efe9'), (h, w, 3)) * (1 + .04 * m + .05 * f)[..., None]
    g = smoothstep(.42, .30, back + .04 * m) * smoothstep(.10, .20, v) * smoothstep(.74, .64, v)
    c = mix(c, rgb('#8f989f'), (.95 * g)[..., None])
    c = mix(c, rgb('#c9c4ba'), (.45 * smoothstep(.75, 1., back) * smoothstep(.6, .3, v))[..., None])
    e = np.hypot((np.minimum(u, 1 - u) - .185) * 3.0, (v - .925) * 2.2)      # 眼
    c = mix(c, rgb('#d9d2c4'), (.5 * smoothstep(.10, .05, e))[..., None]); c = mix(c, rgb('#d8b24a'), (.95 * smoothstep(.040, .034, e))[..., None]); c = mix(c, rgb('#0c0a08'), smoothstep(.024, .019, e)[..., None])
    return np.clip(c, 0, 1), relief(blur(f, 1.), .3, .2), .8


def wing_tile(w, h, top):
    """u 根 → 梢，v 前缘 → 后缘。"""
    s, q = np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h)
    m, f = pnoise((h, w), w * .08, 5 + top, 2), pnoise((h, w), w * .012, 6 + top, 2)
    base = rgb('#8a939b') if top else rgb('#eceae4')
    c = np.broadcast_to(base, (h, w, 3)) * (1 + .05 * m + .04 * f)[..., None]
    # 羽片：覆羽几行、飞羽一排
    n = 26
    fe = np.abs((s * n + .55 * q * smoothstep(.4, 1, s) * 3) % 1 - .5) * 2
    fly = smoothstep(.42, .50, q)
    c = c * (1 - .20 * fly * smoothstep(.80, 1., fe))[..., None]
    for r in (.14, .27, .42):
        sc = np.abs((s * 38 + r * 50) % 1 - .5) * 2
        c = c * (1 - .16 * bell_(q - r - .022 * sc ** 2, .010))[..., None]
    c = mix(c, rgb('#f4f2ec'), (.95 * smoothstep(.90, .95, q + .02 * fe) * smoothstep(.80, .70, s))[..., None])      # 后缘白边
    c = mix(c, rgb('#f0eee8'), (.8 * smoothstep(.05, .02, q))[..., None])
    tip = smoothstep(.735, .80, s + .10 * (q - .5) + .012 * f)
    c = mix(c, rgb('#121316') if top else rgb('#3a3b3e'), (.97 * tip)[..., None])
    for a, b in ((.955, .62), (.90, .80), (.845, .90)):       # 梢上的白点
        c = mix(c, rgb('#efede7'), (.95 * smoothstep(.022, .014, np.hypot(s - a, (q - b) * .30)))[..., None])
    return np.clip(c, 0, 1), relief(blur(-.7 * fly * smoothstep(.75, 1, fe) + .2 * f, 1.), .35, .25), .78


def bell_(d, w):
    return np.exp(-(d / w) ** 2)


if __name__ == '__main__':
    A = Atlas(512)
    rb = A.put(8, 8, *body_tile(660, 470), ss=2)
    c = ramp(np.linspace(0, 1, 60)[:, None] * np.ones((1, 40)), [(0, '#e0b33c'), (.60, '#e8bd48'), (.72, '#d0402a'), (.82, '#e6b83e'), (1, '#e9d08a')])
    rbill = A.put(360, 8, c, np.broadcast_to([0, 0, 1.], c.shape), .4)
    A.put(int(.70 * 512) - 2, int(.30 * 512) - 2, np.broadcast_to(rgb('#f2f0ea'), (100, 142, 3)) * (1 - .12 * smoothstep(.75, 1, np.abs((np.linspace(0, 6, 142) % 1) - .5) * 2))[None, :, None], np.broadcast_to([0, 0, 1.], (100, 142, 3)), .8)
    A.put(int(.02 * 512) - 2, int(.52 * 512) - 2, *wing_tile(996, 232, 1), ss=2)
    A.put(int(.02 * 512) - 2, int(.76 * 512) - 2, *wing_tile(996, 232, 0), ss=2)
    tex = A.done(512)
    lods = []
    for k in range(3):
        b = loft_body(k); b.uv = np.array(rb[:2]) + b.uv[..., ::-1] * (np.array(rb[2:]) - np.array(rb[:2])); b.rig[:] = 0; b.nrm = Geo.normals(b)
        if (b.nrm * (b.v - [0, .0, 0]))[:, 1:].sum() < 0:
            b = b.flipped(); b.nrm = Geo.normals(b)
        g = tidy(fuse(b, *wing(k, 1), *wing(k, -1), *tail(k), *bill(k, rbill)))
        lods.append(g)
    ao = [np.clip(.80 + .20 * g.normals()[:, 1], .6, 1) for g in lods]
    ship('gull', lods, tex, ao=ao, soft=.1, rig='ray', length=.50, speed=9, views=((30, 24, 1.2), (0, 82, 1.2), (90, 6, 1.4), (30, -30, 1.2), (20, 14, 4, (.16, .02, 0)), (150, 40, 2.2, (0, .05, .28))), size=520)
