"""椰子树：palm_a 高 8.5 m，palm_b 高 6 m（斜得更厉害）。
要点：干灰褐、月牙形叶痕、基部膨大带气根；叶按 137.5° 盘旋，嫩叶直立、老叶下垂；小叶先平伸再垂下；
冠心有棕衣纤维、一支未展开的剑叶、两三串果；冠下挂两三片枯叶。"""
from _coast import *

TILE_W, TILE_H = 1.0, 2.0        # 树皮贴图对应的米数


# ------------------------------------------------------------------ 贴图
def paint_bark(w, h, seed):
    u, v = cellgrid(w, h)
    x, y = u * TILE_W, v * TILE_H
    rng = np.random.default_rng(seed)
    low, mid, fine = pnoise((h, w), 420, seed, 2), pnoise((h, w), 60, seed + 1, 3), pnoise((h, w), 7, seed + 2, 2)
    H = .0016 * low + .0007 * mid + .00022 * fine
    groove, lip = np.zeros((h, w)), np.zeros((h, w))
    n = 33
    for i in range(n):
        yi = (i + .5 + rng.uniform(-.24, .24)) / n * TILE_H
        ui, span = (i * .381966 + rng.uniform(-.06, .06)) % 1, rng.uniform(.30, .46)
        e, amp, a = rng.uniform(.3, 1.2), rng.uniform(.65, 1.1), rng.uniform(.8, 1.35)
        mid_row = int(yi / TILE_H * h)
        R = np.arange(mid_row - h // 14, mid_row + h // 9) % h          # 只算附近几行
        du = (u[R] - ui + .5) % 1 - .5
        line = yi + .030 * (du / span) ** 2 * e + .0045 * mid[R] + .004 * low[R]
        d = (y[R] - line + TILE_H / 2) % TILE_H - TILE_H / 2
        k = smoothstep(1.05, .62, np.abs(du) / span) * amp
        groove[R] = np.maximum(groove[R], k * bell(d + .003, .0042 * a))
        lip[R] = np.maximum(lip[R], k * bell(d - .0085, .0075 * a))
        H[R] += k * (.0030 * bell(d - .009, .009) - .0052 * bell(d + .003, .0046) - .0012 * smoothstep(0, -.05, d) * smoothstep(-.09, -.03, d))
    # 竖向裂缝：顺着纤维，断断续续
    ve = pnoise((h, w), 26, seed + 3, 2, 9.)
    gate = smoothstep(-.05, .45, pnoise((h, w), 150, seed + 4, 2, 2.))
    crack = bell(ve, .055) * gate
    ve2 = bell(pnoise((h, w), 11, seed + 5, 1, 12.), .10) * smoothstep(-.3, .4, pnoise((h, w), 90, seed + 6))
    H -= .0030 * crack + .0008 * ve2
    c = mix(rgb('#867a69'), rgb('#b0a491'), smoothstep(-.7, .8, .8 * low + .5 * mid)[..., None])
    c = over(c, '#8a7258', .55 * smoothstep(.1, .8, pnoise((h, w), 210, seed + 7, 2)))
    c = over(c, '#c2b8a5', .6 * lip * smoothstep(-.6, .5, mid))
    c = lum(c, 1 + .13 * fine + .10 * pnoise((h, w), 16, seed + 8, 2, 5.))
    c = over(c, '#3e352b', .80 * groove)
    c = over(c, '#3a3128', .82 * crack)
    c = over(c, '#5a4d3e', .35 * ve2)
    # 地衣：灰白、少量灰绿
    q = pnoise((h, w), 46, seed + 9, 3)
    lich = smoothstep(.42, .62, q + .25 * low) * (1 - .8 * groove)
    c = over(c, mix(rgb('#c9c8b8'), rgb('#a9b290'), smoothstep(-.3, .5, pnoise((h, w), 120, seed + 10))[..., None]), .62 * lich)
    H += .0005 * lich
    return c, H, .88 - .05 * lip


def paint_bole(w, h, seed):
    """基部 1.6 m × 1 m：上半和树皮同一画法，往下变粗、发暗，密布向下的不定根。"""
    c, H, _ = paint_bark(w, h * 2, seed + 50)
    c, H = c[:h].copy(), H[:h].copy()
    u, v = cellgrid(w, h)
    rng = np.random.default_rng(seed)
    low, mid, fine = pnoise((h, w), 200, seed, 2), pnoise((h, w), 40, seed + 1, 3), pnoise((h, w), 6, seed + 2, 2)
    k = smoothstep(.86, .62, v + .07 * low + .04 * mid)
    ve = bell(pnoise((h, w), 24, seed + 3, 2, 5.), .07) * smoothstep(-.4, .3, low)
    q = mix(rgb('#6a5d4e'), rgb('#96897a'), smoothstep(-.7, .8, .7 * low + .6 * mid)[..., None])
    q = over(lum(q, 1 + .15 * fine), '#352c23', .8 * ve)
    c = c + (q - c) * k[..., None]
    H = H * (1 - .6 * k) + k * (.003 * low + .0015 * mid + .0003 * fine - .004 * ve)
    for i in range(330):      # 根突：越往下越多越长
        a, b = rng.random(), .54 + .27 * rng.random() ** 1.6 if i > 120 else rng.uniform(.2, .6)
        L, r = rng.uniform(.05, .17), rng.uniform(.0045, .0085)
        bend, tone, col = rng.normal(0, .035), rng.uniform(.8, 1.25), mix(rgb('#7d5a42'), rgb('#5d473a'), rng.random())
        Y = np.arange(max(int((b - L) * h) - 14, 0), min(int(b * h) + 14, h))
        X = np.arange(int((a - .045) * w), int((a + .045) * w)) % w
        ix = np.ix_(Y, X)
        dv = b - v[ix]
        t = np.clip(dv / L, 0, 1)
        du = ((u[ix] - a - bend * t * t + .5) % 1 - .5) * 1.6
        d = np.hypot(du, dv - t * L) / r
        e = smoothstep(1.08, .8, d) * (dv > -r)
        top = r * 1.2 * np.sqrt(np.clip(1 - d * d, 0, 1)) + .002 + .003 * smoothstep(0, .3, t)
        m = e * (top > H[ix])
        q = lum(c[ix], 1 - .55 * bell(d - 1.2, .25) * (dv > 0) * (1 - e))
        c[ix] = over(q, col * (1 + .15 * fine[ix])[..., None] * tone, m * .92)
        H[ix] = np.where(m > .5, top, H[ix])
    c = over(c, '#3b3229', .35 * smoothstep(.5, .2, v))
    e = bell(v - 1, .012)
    c, H = over(c, '#4a4035', .75 * e), H - .004 * e
    return c, H, .9


def paint_leaflet(w, h, seed, base, tip='#a68a55', dry=.92, mottle=0., rib='#bcc173', pale=.35, under=False, dead=False):
    u, v = cellgrid(w, h)
    c2 = np.abs(u - .5) * 2
    n1, n2 = pnoise((h, w), 160, seed, 2, 3.), pnoise((h, w), 14, seed + 1, 2, 10.)
    c = np.broadcast_to(rgb(base), (h, w, 3)) * (1 + .13 * n1 + .10 * n2)[..., None]
    c = over(c, rgb(base) * [1.35, 1.12, .9], pale * smoothstep(.10, 0, v))
    vein = np.sin(u * w * .5 * tau / 3.3 + n1 * 1.5)
    c = lum(c, 1 + .055 * vein)
    if mottle:
        c = over(c, tip, mottle * smoothstep(.15, .75, pnoise((h, w), 90, seed + 2, 3, 3.) + .35 * (c2 - .5)))
    edge = smoothstep(dry, min(dry + .07, 1.02), v + .035 * n1 + .03 * c2)
    c = over(c, '#6d5531', .7 * bell(v + .035 * n1 + .03 * c2 - dry, .018))
    c = over(c, tip, .92 * edge)
    c = over(c, '#7b6436', .30 * smoothstep(.90, 1., c2) * smoothstep(-.2, .4, n1))
    c = over(c, rib, (.75 if under else .55) * bell(c2, .085 if under else .06) * (1 - .6 * edge))
    if dead:
        c = over(c, '#6e5b43', .5 * smoothstep(.1, .7, pnoise((h, w), 70, seed + 4, 2, 5.)))
        c = over(c, '#c9b899', .35 * smoothstep(.3, .8, pnoise((h, w), 30, seed + 5, 2, 8.)))
    H = c2 * .0275 * (.34 if not under else -.30) + .00010 * vein + (.0007 if under else -.0004) * bell(c2, .09) + (.0012 if dead else .0002) * n2
    return c, H, (.82 if dead else .52 if under else .40) + .30 * edge


def paint_rachis(w, h, seed):
    """叶轴：u=.25 上面，u=.75 下面；基部橙褐，向梢转黄绿。"""
    u, v = cellgrid(w, h)
    st, n1 = pnoise((h, w), 9, seed, 2, 14.), pnoise((h, w), 120, seed + 1, 2)
    c = ramp(v + .02 * n1, [(0, '#5f4128'), (.05, '#93683a'), (.12, '#b39148'), (.22, '#b2a852'), (.45, '#a4aa52'), (1, '#8a9c48')])
    up = smoothstep(.25, 0, np.abs(u - .25))
    c = mix(c, c * [.80, .94, .75], (up * smoothstep(.1, .3, v))[..., None])
    c = lum(c, 1 + .10 * st)
    c = over(c, '#6b4a2b', .55 * smoothstep(.45, .8, pnoise((h, w), 34, seed + 2, 3, 3.)) * smoothstep(.55, .1, v))
    c = over(c, '#3b2a1b', .6 * bell(np.abs(u - .25) - .25, .035) * smoothstep(.16, .04, v))
    H = .0006 * st - .006 * up * smoothstep(.35, .05, v)
    return c, H, .5


def paint_fibre(w, h, seed):
    """棕衣：两向交织的粗纤维。"""
    u, v = cellgrid(w, h)
    H, c = np.zeros((h, w)), np.broadcast_to(rgb('#3b2817'), (h, w, 3)).copy()
    for k, (ang, col) in enumerate(((.42, '#8d6a42'), (-.46, '#7a5733'), (.30, '#a8855a'), (-.30, '#96734a'))):
        warp = .02 * pnoise((h, w), 130, seed + k, 2)
        s = (u * w + math.tan(ang) * v * h) / (6.4 + k * 1.3) + warp * 40
        id_ = np.floor(s)
        r = np.mod(np.sin(id_ * 12.9898 + k * 7) * 43758.5453, 1)
        f = np.sqrt(np.clip(1 - ((s - id_ - .5) * 2.1) ** 2, 0, 1)) * (r > .25 + .12 * k) * smoothstep(-.8, -.2, pnoise((h, w), 60, seed + 9 + k))
        z = .0010 * k * .6 + .0016 * f
        m = (f > .05) & (z > H)
        H = np.where(m, z, H)
        c = np.where(m[..., None], rgb(col) * (.55 + .55 * f + .35 * (r - .5))[..., None], c)
    c = over(c, '#2e2014', .5 * smoothstep(.2, .8, pnoise((h, w), 90, seed + 20, 2)))
    return c, H, .95


def paint_nut(w, h, seed):
    """椰果：u 绕一周，v 从果脐到果柄。皮光滑，淡纵纹，少量褐疤。"""
    u, v = cellgrid(w, h)
    n1, n2, n3 = pnoise((h, w), 190, seed, 2), pnoise((h, w), 40, seed + 1, 3, 1.6), pnoise((h, w), 9, seed + 2, 2, 9.)
    c = mix(rgb('#a5ab4c'), rgb('#bdb458'), smoothstep(-.6, .7, n1)[..., None])
    c = over(c, '#8b9742', .55 * smoothstep(.30, .80, v + .15 * n1))
    c = lum(c, 1 + .05 * n3)
    c = over(c, '#94803e', .55 * smoothstep(.35, .9, n2 + .30 * smoothstep(.30, .0, v)))
    c = over(c, '#6b5330', .65 * smoothstep(.62, .78, n2 + .2 * n1))
    c = over(c, '#4f3a22', .8 * smoothstep(.045, .02, v + .008 * n2))
    H = .00012 * n2 + .00006 * n3
    # 萼片：几片叠着的褐色圆瓣
    for k, (r0, ph) in enumerate(((.150, 0), (.115, .5), (.075, .2))):
        e = 1 - r0 * (1 - .32 * np.abs(np.cos((u * 3 + ph) * math.pi)) ** 5) + .006 * pnoise((h, w), 30, seed + 9 + k, 2)
        m = smoothstep(-.004, .004, v - e)
        c = lum(c, 1 - .5 * bell(v - e + .008, .012))
        c = c + (rgb(('#8c6c44', '#a17f52', '#7c5d3a')[k]) * (1 + .22 * pnoise((h, w), 12, seed + 5 + k, 2, 5.))[..., None] - c) * m[..., None]
        H += .0022 * m
    return c, H, .36 + .5 * smoothstep(.85, .88, v)


def paint_wood(w, h, seed, a, b, dark):
    u, v = cellgrid(w, h)
    n1, n2 = pnoise((h, w), 12, seed, 2, 12.), pnoise((h, w), 90, seed + 1, 3, 2.)
    c = mix(rgb(a), rgb(b), smoothstep(-.7, .7, n2 + .5 * n1)[..., None])
    cr = bell(pnoise((h, w), 18, seed + 2, 2, 10.), .08)
    c = over(c, dark, .7 * cr)
    return c, .0012 * n1 - .0014 * cr, .85


GREEN = ['g0', 'g1', 'g2', 'g3', 'g4']


def textures(seed):
    T = Sheet(2048)
    T.put('bark', 0, 0, **look(paint_bark(1024, 2048, seed)), size=(TILE_W, TILE_H), wrap=(True, True), bump=1.15)
    size = (.055, .85)
    for i, (n, b, kw) in enumerate((
            ('g0', '#6f8f3c', dict(dry=.95)), ('g1', '#668738', dict(dry=.90)), ('g2', '#7a9642', dict(dry=.97)), ('g3', '#7f9546', dict(dry=.84, mottle=.25)), ('g4', '#6a8a3e', dict(dry=.985)),
            ('y0', '#a7a045', dict(dry=.80, mottle=.55, rib='#cbbd72')), ('y1', '#b89a48', dict(dry=.66, mottle=.8, rib='#d0b878')),
            ('d0', '#b89c70', dict(dry=.7, tip='#8e7853', rib='#c4ad85', dead=True)), ('d1', '#a58d68', dict(dry=.5, tip='#a08a68', rib='#bba680', dead=True)),
            ('u0', '#8ea25a', dict(dry=.93, under=True, rib='#d3cf92')), ('u1', '#97a660', dict(dry=.86, under=True, mottle=.2, rib='#d3cf92')))):
        c, H, r = paint_leaflet(64, 1024, seed + 40 + i * 7, b, **kw)
        T.put(n, 1024 + i * 64, 0, c, H, size, r)
    T.put('rachis', 1728, 0, **look(paint_rachis(128, 1024, seed + 130)), size=(.14, 3.8), wrap=(True, False))
    c, H, r = paint_rachis(64, 1024, seed + 131)
    c = over(lum(c, .9), '#8d7455', .82)
    T.put('drachis', 1856, 0, c, H, (.14, 3.8), .85, wrap=(True, False))
    T.put('stalk', 1920, 0, **look(paint_wood(128, 512, seed + 140, '#a9a052', '#8d7a45', '#5a4526')), size=(.08, .5), wrap=(True, False))
    T.put('root', 1920, 512, **look(paint_wood(128, 512, seed + 141, '#8b6547', '#6b4d3a', '#33241a')), size=(.08, .5), wrap=(True, False))
    T.put('nut', 1024, 1024, **look(paint_nut(512, 512, seed + 150)), size=(.62, .30), wrap=(True, False))
    T.put('fibre', 1536, 1024, **look(paint_fibre(512, 512, seed + 160)), size=(.45, .45))
    T.put('spathe', 1024, 1536, **look(paint_wood(256, 512, seed + 170, '#8a6a47', '#a88a62', '#3f2c1c')), size=(.16, .8))
    T.put('bole', 1280, 1536, **look(paint_bole(768, 512, seed + 180)), size=(1.6, .7), wrap=(True, False))
    return T


# ------------------------------------------------------------------ 形体
def trunk_line(length, lean0, lean1, side, n=200):
    s = np.linspace(0, 1, n)
    a = np.radians(lean0 + (lean1 - lean0) * smoothstep(-.12, .92, s) + side[2] * np.sin(s * 5.2 + side[3]))
    b = np.radians(side[0] * np.sin(s * math.pi * 1.1 + side[1]))
    d = np.stack([np.sin(a), np.cos(a) * np.cos(b), np.sin(b) * np.cos(a)], 1)
    p = np.concatenate([np.zeros((1, 3)), np.cumsum((d[1:] + d[:-1]) / 2 * length / (n - 1), 0)])
    return s, p


def frond_line(base, az, elev, L, sag, curl, n=60):
    """叶轴：重力让它越往梢越弯。"""
    ds = 1 / (n - 1)
    th, P, p = elev, [np.asarray(base, float)], np.asarray(base, float)
    for i in range(n - 1):
        s = (i + .5) * ds
        a = az + curl * s * s
        th -= sag * (.16 + 1.05 * s ** 1.25) * max(math.cos(th), .06) * ds
        p = p + np.array([math.cos(th) * math.cos(a), math.sin(th), math.cos(th) * math.sin(a)]) * L * ds
        P.append(p)
    return np.array(P)


def along(P, s):
    """折线按参数 0..1 取点。"""
    x = np.asarray(s) * (len(P) - 1)
    i = np.clip(np.floor(x).astype(int), 0, len(P) - 2)
    return P[i] + (P[i + 1] - P[i]) * (x - i)[..., None]


LEN = curve([.14, .20, .32, .46, .62, .78, .90, 1.0], [.38, .62, .92, 1.0, .93, .74, .50, .30])
ANG = curve([.14, .35, .6, .85, 1.0], [74, 66, 55, 36, 13])
RW = curve([0, .05, .12, .25, .5, .8, 1], [.088, .062, .037, .025, .016, .008, .003])        # 叶轴半宽
RH = curve([0, .05, .12, .25, .5, .8, 1], [.030, .030, .026, .020, .013, .007, .003])        # 叶轴半厚


class Palm:
    def __init__(self, name, height, seed, trunk, crown):
        self.name, self.height, self.seed = name, height, seed
        rng = np.random.default_rng(seed)
        self.s, self.line = trunk_line(**trunk)
        self.tl = trunk['length']
        self.bole = trunk_r = None
        c = crown
        self.top = self.line[-1]
        self.up = unit(self.line[-1] - self.line[-8])
        self.fronds = []
        N = c['n']
        for i in range(N):
            a = i / (N - 1)                      # 0 最嫩 1 最老
            az = i * GOLD + c['spin'] + rng.normal(0, .10)
            el = np.interp(a, [0, .10, .25, .45, .65, .85, 1], [86, 77, 60, 38, 14, -10, -34]) + rng.normal(0, 4.5)
            L = c['L'] * np.interp(a, [0, .1, .25, 1], [.70, .88, 1, .97]) * rng.uniform(.93, 1.06)
            sag = np.interp(a, [0, .10, .25, .5, 1], [.55, 1.7, 2.5, 2.7, 2.2]) * rng.uniform(.84, 1.18)
            self.fronds.append(dict(a=a, az=az, el=math.radians(el), L=L, sag=sag, curl=rng.normal(0, .16), roll=rng.normal(0, .20) + .10 * a, twist=rng.normal(0, .55) * (.3 + .7 * a),
                                    droop=np.interp(a, [0, .15, .45, 1], [.10, .55, 1.5, 2.3]) * rng.uniform(.85, 1.15), open=np.interp(a, [0, .1, .25], [.18, .62, 1.]), dihed=np.interp(a, [0, .3, 1], [.62, .42, .10]) + rng.normal(0, .06),
                                    yellow=np.interp(a, [0, .62, .86, 1], [0, .03, .22, .72]), dead=0., ph=rng.random(), seed=int(rng.integers(1 << 30)), r=.05 + .07 * a, y=.10 - .42 * a))
        for i in range(c['dead']):
            az = c['spin'] + 1.1 + i * 2.35 + rng.normal(0, .3)
            self.fronds.append(dict(a=1.1, az=az, el=math.radians(rng.uniform(-66, -52)), L=c['L'] * rng.uniform(.78, .92), sag=rng.uniform(1.6, 2.4), curl=rng.normal(0, .3), roll=rng.normal(0, .5), twist=rng.normal(0, 1.0),
                                    droop=2.4, open=.62, dihed=-.2, yellow=0., dead=1., ph=rng.random(), seed=int(rng.integers(1 << 30)), r=.10, y=-.40 - .05 * i))
        self.nuts = self.bunches(rng, c)
        self.crown = c

    def basis(self):
        x = unit(np.cross(self.up, [0, 0, 1.]))
        return np.stack([x, self.up, np.cross(x, self.up)], 1)

    def bunches(self, rng, c):
        out = []
        for b in range(c['bunch']):
            az = c['spin'] + .5 + b * tau / c['bunch'] + rng.normal(0, .25)
            h = np.array([math.cos(az), 0, math.sin(az)])
            stem = self.top - self.up * (.18 + .05 * b) + h * .10
            hub = stem + h * .20 - np.array([0, .16 + .05 * b, 0])
            m = int(rng.integers(5, 8))
            r = rng.uniform(.088, .108, m)
            q = hub + rng.normal(0, .06, (m, 3)) + h * .05
            for _ in range(160):         # 挤开，互不穿插，也不插进树干
                for i in range(m):
                    for j in range(i):
                        d = q[i] - q[j]; l = np.linalg.norm(d) + 1e-9; gap = .96 * (r[i] + r[j]) - l
                        if gap > 0:
                            q[i] += d / l * gap * .5; q[j] -= d / l * gap * .5
                    t = q[i] - self.top; w = t - self.up * (t @ self.up); l = np.linalg.norm(w) + 1e-9
                    if l < .115 + r[i]:
                        q[i] += w / l * (.115 + r[i] - l)
                    q[i] += (hub + [0, -.10, 0] - q[i]) * .02
            col = [(.80, 1, .62), (1, .94, .62), (.92, .72, .42)][int(rng.integers(3))]
            for i in range(m):
                out.append(dict(p=q[i], r=r[i], ax=unit(hub + [0, .10, 0] - q[i] + rng.normal(0, .03, 3)), col=np.array(col) * rng.uniform(.82, 1), hub=hub, stem=stem, first=i == 0, spin=rng.random() * tau))
        return out

    # -------------------------------------------------------------- 叶
    def leaves(self, lod, T):
        parts, cen, area = [], [], []
        B = self.basis()
        for fr in self.fronds:
            rng = np.random.default_rng(fr['seed'])
            h = np.array([math.cos(fr['az']), 0, math.sin(fr['az'])])
            base = self.top + B @ (h * fr['r']) + self.up * fr['y']
            P = frond_line(base, fr['az'], fr['el'], fr['L'], fr['sag'], fr['curl'])
            if fr['dead']:         # 枯叶在叶柄处折断垂下，贴着树干
                q = P - P[0]
                P = P[0] + q * [.72, 1, .72]
            Tn = unit(np.gradient(P, axis=0))
            side = unit(np.cross(Tn, np.array([0, 1, 0.]) - Tn * Tn[:, 1:2] + 1e-6))
            hs = np.array([-math.sin(fr['az']), 0, math.cos(fr['az'])])
            side = unit(side * .0 + hs - Tn * dot(np.broadcast_to(hs, Tn.shape), Tn))
            up = np.cross(side, Tn)
            sp = np.linspace(0, 1, len(P))
            ro = fr['roll'] + fr['twist'] * sp ** 1.3
            S = side * np.cos(ro)[:, None] + up * np.sin(ro)[:, None]
            U = np.cross(S, Tn)
            phase = lambda s: .5 + (fr['ph'] - .5) * smoothstep(.05, .6, s)
            soft = lambda s: .30 + .52 * np.asarray(s, float) ** 1.4
            dead = fr['dead'] > 0
            kt = 0.80 + .20 * rng.random()
            # 叶轴
            nr, ns = ((11, 4), (6, 3), (0, 0))[lod]
            if nr:
                q = np.linspace(0, 1, nr) ** 1.35
                rr = np.stack([RW(q) * (.9 if lod else 1), RH(q)], 1) * (fr['L'] / 4) ** .5
                rg = np.stack([phase(q), soft(q), np.zeros(nr), np.full(nr, .12)], 1)
                tn = np.array([1, 1, 1.]) if not fr['yellow'] else np.array([1, 1 - .12 * fr['yellow'], 1 - .35 * fr['yellow']])
                parts.append(pipe(along(P, q), rr, ns, T.rect('drachis' if dead else 'rachis'), up=along(U, q), rig=rg, tint=tn * kt, spin=math.pi / 4 if ns == 4 else math.pi / 2))
            elif not dead:       # 最粗一级：叶柄只留一片细三角
                q = along(P, np.array([0, .19]))
                w = np.array([[.05, 0]])
                parts.append(ribbons(q[None], S[:1], w, T.rect('rachis'), rig=np.array([[[.5, .30, 0, 0], [phase(.19), soft(.19), 0, 0]]]), lift=.006))
            # 小叶
            M = ((36, 16, 9)[lod] if not dead else (18, 9, 4)[lod])
            stiff = lod == 0 and fr['a'] < .27
            if stiff:
                M = 35
            s0 = .15 if not dead else .2
            for sg in (1, -1):
                js = (np.arange(M) + .5 + (0 if lod == 2 else rng.uniform(-.28, .28, M))) / M
                s = s0 + (1 - s0) * (js * .985 + .008) ** .94
                ln = LEN(s) * fr['L'] * .238 * rng.uniform(.88, 1.08, M) * (1 if lod < 2 else 1.0)
                if dead:
                    ln *= rng.uniform(.55, 1., M)
                t0, s1, u1, b0 = along(Tn, s), along(S, s), along(U, s), along(P, s)
                t0, s1, u1 = unit(t0), unit(s1), unit(u1)
                al = np.radians(ANG(s) * fr['open'] + rng.normal(0, 4.5, M) * (lod < 2))[:, None]
                be = (fr['dihed'] * (1 - .5 * s) + rng.normal(0, .09, M) * (lod < 2))[:, None]
                d0 = np.cos(al) * t0 + np.sin(al) * (sg * s1 * np.cos(be) + u1 * np.sin(be))
                b0 = b0 + sg * s1 * RW(s)[:, None] * .7 + u1 * RH(s)[:, None] * .4
                tt = np.array([0, .46, 1]) if stiff else np.array([[0, .22, .46, .72, 1], [0, .45, 1], [0, 1]][lod]) if fr['a'] > .42 or lod else np.array([0, .30, .64, 1])
                dr = fr['droop'] * (ln / .93) ** 1.1 * rng.uniform(.72, 1.3, M)
                kink = (rng.random(M) < .05) * 1.6
                fine = np.linspace(0, 1, 13)
                dv = d0[:, None] + (dr[:, None] * fine ** 1.25 + kink[:, None] * (fine > .5))[..., None] * np.array([0, -1., 0]) + (fine ** 1.5)[None, :, None] * self.crown['wind']
                dv = unit(dv)
                pt = b0[:, None] + np.concatenate([np.zeros((M, 1, 3)), np.cumsum((dv[:, 1:] + dv[:, :-1]) / 2 / 12, 1)], 1) * ln[:, None, None]
                cen.append(pt[:, 6]); area.append(ln * .042)
                if lod == 2:
                    # 锯齿叶片：底边沿叶轴，尖端在小叶梢
                    e = np.linspace(s0, 1, M + 1)
                    r0, r1 = along(P, e[:-1]), along(P, e[1:])
                    tip = b0 + (pt[:, 12] - b0) * .94
                    V = np.stack([r0, r1, tip], 1).reshape(-1, 3)
                    F = np.arange(M * 3).reshape(-1, 3)
                    n = np.cross(r1 - r0, tip - r0)
                    flip = (n * u1).sum(1) < 0
                    lift = np.repeat(unit(n) * np.where(flip, -.004, .004)[:, None], 3, 0)
                    F[flip] = F[flip][:, ::-1]
                    pick = rng.random(M) < fr['yellow']
                    rc = np.where(pick[:, None], np.array(T.rect('y0')), T.rects(['g3', 'u1', 'g2'], rng.integers(0, 3, M))) if not dead else np.repeat(np.array(T.rect('d0'))[None], M, 0)
                    uv = np.stack([np.stack([rc[:, 0], rc[:, 1] + .25 * (rc[:, 3] - rc[:, 1])], 1), np.stack([rc[:, 2], rc[:, 1] + .25 * (rc[:, 3] - rc[:, 1])], 1), np.stack([(rc[:, 0] + rc[:, 2]) / 2, rc[:, 3] * .97 + rc[:, 1] * .03], 1)], 1)
                    uv[flip] = uv[flip][:, ::-1]
                    rg = np.zeros((M, 3, 4))
                    rg[:, :2, 0], rg[:, 2, 0] = np.stack([phase(e[:-1]), phase(e[1:])], 1), phase(s)
                    rg[:, :2, 1], rg[:, 2, 1] = np.stack([soft(e[:-1]), soft(e[1:])], 1), soft(s) + .15
                    rg[..., 3] = .7
                    tn = np.repeat((np.array([1, .97, .86]) * (.6 + .4 * kt) * rng.uniform(.88, 1.02, (M, 1)))[:, None], 3, 1).reshape(-1, 3)
                    a = Part(V, F, uv, rg.reshape(-1, 4), 0, tn)
                    b = a.copy(); b.f, b.uv = b.f[:, ::-1].copy(), b.uv[:, ::-1].copy()
                    a.v, b.v = a.v + lift, b.v - lift
                    b.tint = b.tint * [.95, 1, .95]
                    parts += [a, b]
                    continue
                k = len(tt)
                Pp = pt[:, np.round(tt * 12).astype(int)]
                D = dv[:, np.round(tt * 12).astype(int)]
                sd = unit(np.cross(d0, u1))
                tw = (rng.normal(0, .28, M) + .22)[:, None] + rng.normal(0, .35, M)[:, None] * tt[None]
                sd = np.repeat(sd[:, None], k, 1)
                sd = unit(sd - D * dot(sd, D))
                nn = np.cross(sd, D)
                sd = sd * np.cos(tw)[..., None] + nn * np.sin(tw)[..., None]
                w = np.interp(tt, [0, .28, .5, .75, 1], [.5, 1, .95, .62, 0] if lod == 0 else [.7, 1, 1, .7, 0])[None] * ((.0305, .060)[lod] if not dead else (.022, .042)[lod]) * (.72 + .28 * ln / ln.max())[:, None]
                ye, pk = rng.random(M), rng.integers(0, 5, M)
                if dead:
                    rc = T.rects(['d0', 'd1'], pk % 2); bk = rc
                else:
                    rc = T.rects(GREEN + ['y0', 'y1'], np.where(ye < fr['yellow'] * .55, 6, np.where(ye < fr['yellow'], 5, pk)))
                    bk = np.where((ye < fr['yellow'])[:, None], rc, T.rects(['u0', 'u1'], (pk > 3).astype(int)))
                rg = np.zeros((M, k, 4))
                rg[..., 0] = phase(s)[:, None] + rng.uniform(-.1, .1, M)[:, None] * tt
                rg[..., 1] = soft(s)[:, None] + .16 * tt ** 1.5
                rg[..., 3] = .72 if not dead else .35
                tn = np.array([1, 1, 1.]) * (kt * rng.uniform(.80, 1.0, M))[:, None] * (1 - np.array([.10, 0, .12]) * rng.random((M, 1)))
                parts.append(ribbons(Pp, sd, w, rc, bk, np.clip(rg, 0, 1), tn, lift=.0012))
        return parts, np.concatenate(cen), np.concatenate(area)

    # -------------------------------------------------------------- 干、果、棕衣
    def wood(self, lod, T):
        parts = []
        rng = np.random.default_rng(self.seed + 5)
        n, ns = ((46, 16), (17, 8), (7, 5))[lod]
        L = self.tl
        bu = .55                                        # 埋进沙里的长度
        # 基部用单独一格贴图，以上按 2 m 一循环
        rad = lambda y: (.112 + .030 * np.exp(-np.maximum(y, 0) / 1.6) + .125 * np.exp(-(np.maximum(y + .10, 0) / .36) ** 1.35) + .012 * smoothstep(L - .6, L - .1, y)) * self.crown['girth']
        p = lambda y: np.where((y >= 0)[:, None], along(self.line, np.clip(y / L, 0, 1)), self.line[0] + (self.line[3] - self.line[0]) / np.linalg.norm(self.line[3] - self.line[0]) * y[:, None] * [.6, 1, .6])
        split = .46
        nb = (9, 4, 2)[lod]
        yb = np.linspace(-bu, split, nb + 1)
        yt = split + (L - split) * np.linspace(0, 1, n - nb) ** 1.0
        a = np.arange(ns) / ns * tau
        def wob(y):      # 基部不圆，往上渐圆；节处微微鼓
            e = np.exp(-np.maximum(y + .1, 0) / .5)[:, None]
            w = 1 + e * (.07 * np.sin(a * 3 + 1.1) + .05 * np.sin(a * 5 + y[:, None] * 5) + .03 * np.sin(a * 2 + 2)) + .010 * np.sin(a * 2 + y[:, None] * 2.1)
            return w + (.012 * np.sin(y * 23)[:, None] if lod == 0 else 0)
        rg = lambda y: np.stack([np.full(len(y), .5), .30 * np.clip(y / L, 0, 1) ** 1.25, np.zeros(len(y)), np.zeros(len(y))], 1)
        shade = lambda y: np.stack([np.interp(y, [-.2, .1, .6, 1.4, L], [.55, .72, .88, .97, 1])] * 3, 1)
        parts.append(pipe(p(yb), rad(yb), ns, T.rect('bole'), wob=wob(yb), rig=rg(yb), tint=shade(yb)))
        v = (yt - split) / TILE_H * (1 + .22 * (yt - split) / (L - split))
        parts.append(pipe(p(yt), rad(yt), ns, T.rect('bark'), tile=v, wob=wob(yt), rig=rg(yt), tint=shade(yt), caps=(0, .5)))
        if lod == 2:
            for q in self.nuts[::3]:
                parts.append(self.nut(q, 4, 2, T, 1.5))
            return parts
        top, B = self.top, self.basis()
        rs = np.array([.5, .30, 0, 0])
        # 冠心：棕衣裹着的锥体
        pr = np.array([[.105, -.62], [.135, -.45], [.165, -.22], [.150, .0], [.105, .20], [.055, .42], [.012, .60]])
        m = lathe(pr, (12, 7)[lod], T.rect('fibre'))
        m.v = m.v @ B.T + top; m.rig[:] = rs
        parts.append(m)
        if lod == 0:           # 翻起的破棕片
            for i in range(9):
                az = i * GOLD + 2; h = np.array([math.cos(az), 0, math.sin(az)])
                y0 = -.12 - .035 * i
                pts = np.array([[.12, y0, 0], [.19, y0 + .12, 0], [.235, y0 + .20, 0], [.25, y0 + .23, 0]])
                P = top + (B @ (h[:, None] * pts[:, 0] + np.array([0, 1, 0.])[:, None] * pts[:, 1])).T
                S = B @ np.array([-h[2], 0, h[0]])
                w = np.array([.10, .085, .05, 0]) * rng.uniform(.7, 1.1)
                parts.append(ribbons(P[None], S[None], w[None], T.rect('fibre'), rig=np.broadcast_to(rs, (1, 4, 4)), tint=np.full((1, 3), rng.uniform(.6, .95))))
        # 未展开的剑叶
        sp = frond_line(top + self.up * .1, self.crown['spin'] + 2, math.radians(84), self.crown['L'] * .50, .35, .2, 30)
        q = np.linspace(0, 1, (7, 4)[lod])
        parts.append(pipe(along(sp, q), np.interp(q, [0, .15, .6, 1], [.030, .036, .022, .003]), (6, 4)[lod], T.rect('g2'), rig=np.stack([np.full(len(q), .5), .30 + .4 * q ** 1.4, 0 * q, 0 * q + .2], 1), tint=(1, 1, .9)))
        # 果串
        for q in self.nuts:
            parts.append(self.nut(q, (8, 5)[lod], (4, 3)[lod], T))
            if q['first'] and lod == 0:
                c = np.array([q['stem'], q['stem'] * .5 + q['hub'] * .5 + [0, .10, 0], q['hub'] + [0, .05, 0], q['hub'] + [0, -.12, 0]])
                parts.append(pipe(CubicSpline(np.arange(4), c)(np.linspace(0, 3, 8)), np.linspace(.024, .010, 8), 5, T.rect('stalk'), rig=rs))
            if lod == 0:
                a_, b_ = q['hub'] + [0, .02, 0], q['p'] + q['ax'] * q['r'] * .9
                parts.append(pipe(np.linspace(a_, b_, 3), .008, 3, T.rect('stalk'), rig=rs))
        # 干佛焰苞、去年的花序梗
        for i in range((3, 1)[lod]):
            az = self.crown['spin'] + 1.7 + i * 2.2; h = np.array([math.cos(az), 0, math.sin(az)])
            pts = np.array([[.12, -.30, 0], [.26, -.30, 0], [.34, -.48, 0], [.33, -.78, 0], [.28, -1.02, 0]]) * [1, rng.uniform(.8, 1.1), 1]
            P = top + (B @ (h[:, None] * pts[:, 0] + np.array([0, 1, 0.])[:, None] * pts[:, 1])).T
            S = B @ np.array([-h[2], 0, h[0]])
            parts.append(ribbons(P[None], S[None], (np.array([.02, .045, .06, .045, 0]))[None], T.rect('spathe'), rig=np.broadcast_to(rs, (1, 5, 4)), fold=.8 if lod == 0 else 0, tint=np.full((1, 3), .85)))
        # 基部露出的气根
        if lod == 0:
            for i in range(26):
                az = i * GOLD + rng.normal(0, .2); h = np.array([math.cos(az), 0, math.sin(az)])
                t_ = np.array([-h[2], 0, h[0]]) * rng.normal(0, .035)
                y0 = rng.uniform(.03, .13)
                f = lambda y, o: h * (float(rad(np.array([y]))[0]) * 1.03 + o) + [0, y, 0]
                l = rng.uniform(.010, .045)
                pts = np.array([f(y0, -.012), f(y0 - .02, .006), f(y0 * .45, l * .7) + t_ * .6, f(-.02, l) + t_, f(-.10, l + .01) + t_ * 1.3])
                pts[:, 0] += math.tan(math.radians(17)) * pts[:, 1]
                parts.append(pipe(pts, np.array([.009, .010, .009, .0075, .006]) * rng.uniform(.8, 1.2), 3, T.rect('root'), tint=np.full(3, rng.uniform(.6, .95))))
        return parts

    def nut(self, q, n, m, T, big=1.):
        t = np.linspace(0, 1, m + 2)
        r = q['r'] * big
        a = np.arange(n) / n * tau
        ph = (t * .97 + .015) * math.pi
        pr = np.stack([np.sin(ph) ** .92 * r * (1 - .10 * np.cos(ph)), -np.cos(ph) * r * 1.28], 1)
        pr[0, 0] = pr[-1, 0] = 0
        g = lathe(pr, n, T.rect('nut'), tint=q['col'], wob=(1 + .055 * np.cos(3 * a))[None, :, None] ** np.array([1, 0, 1.]))
        x = unit(np.cross(q['ax'], [math.cos(q['spin']), .2, math.sin(q['spin'])]))
        g.v = g.v @ np.stack([x, q['ax'], np.cross(x, q['ax'])], 1).T + q['p']
        g.rig[:] = (.5, .30, 0, 0)
        return g

    def build(self, T):
        lods, cen, area = [], None, None
        for l in range(3):
            leaf, c, a = self.leaves(l, T)
            if l == 0:
                cen, area = c, a
            g = merge(*self.wood(l, T), *leaf)
            lods.append(g)
        k = self.height / lods[0].v[:, 1].max()
        self.k = k
        for g in lods:
            g.v *= k
        cen, area = cen * k, area * k * k
        ctr = self.top * k + [0, .2, 0]
        ao = []
        for i, g in enumerate(lods):
            N = g.normals()
            a = leaf_ao(g.v, cen, area, cell=.22, dirs=26, reach=3.2, k=.72, N=N, nk=.35)
            ground = np.interp(g.v[:, 1], [-.1, 0, .35], [.55, .72, 1])
            a = np.clip((a - .10) / .80, 0, 1) ** .9 * ground
            ao.append(np.clip(a, .06, 1))
        lods[2] = soften(lods[2], ctr - [0, 1.2, 0], .45, (1, .8, 1), only=lods[2].rig[:, 3] > .3)
        return lods, tints(lods, ao)


WIND = np.array([.13, .02, -.07])
SPEC = {
    'palm_a': dict(height=8.5, seed=11, trunk=dict(length=6.35, lean0=24, lean1=-3, side=(5, .4, 1.6, 0)), crown=dict(n=21, dead=3, L=4.1, spin=.6, bunch=3, girth=1., wind=WIND)),
    'palm_b': dict(height=6.0, seed=29, trunk=dict(length=4.3, lean0=46, lean1=9, side=(7, 2.2, 2.2, 1)), crown=dict(n=18, dead=2, L=3.5, spin=2.4, bunch=2, girth=.95, wind=WIND * [1.1, 1, -1])),
}

if __name__ == '__main__':
    names = [a for a in ARGS if a in SPEC] or list(SPEC)
    for name in names:
        sp = SPEC[name]
        T, tex = cached(name + '_tex', lambda: (lambda t: (t, t.done()))(textures(sp['seed'])), textures, paint_bark, paint_bole, paint_leaflet, paint_rachis, paint_fibre, paint_nut, paint_wood, sp['seed'])
        tick('贴图')
        tree = Palm(name, **sp)
        lods, tint = tree.build(T)
        tick('形体')
        check(name, lods, tint)
        if 'tex' in ARGS:
            texsheet(name, tex)
        top = tree.top * tree.k
        if 'look' in ARGS:
            stage(name, [(lods[0], tint[0])], tex, views=((0, 3, 1.5), (90, 3, 1.5), (35, -4, 1.9, top + [0, -.2, 0]), dict(eye=(4.6, 1.6, 4.8), at=top + [-.4, -1.3, 0], lens=22)), size=640)
        if 'near' in ARGS:
            stage(name + '_near', [(lods[0], tint[0])], tex, views=((20, -28, 5.2, top + [0, -.2, 0]), (150, 5, 5.5, top + [0, -.1, 0]), (10, 8, 7, (.45, 1.2, 0)), (60, 14, 9, (.1, .22, 0))), size=640)
        if 'lod' in ARGS:
            w = 8.5
            stage(name + '_lod', [(lods[i], tint[i], (i * w, 0, 0)) for i in range(3)], tex, views=((0, 3),), wh=(1500, 620), lens=60)
        if 'export' in ARGS:
            export(name, lods, tex, tint, rig='plant', length=sp['height'], sway=.045, top=[round(float(q), 3) for q in top], solid=round(.16 * tree.k, 3))
