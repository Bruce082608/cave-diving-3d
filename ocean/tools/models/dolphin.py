"""瓶鼻海豚（Tursiops truncatus），全长 2.5 米（吻端到尾叶凹口）。
比例（占全长 %）：吻长 6，口角 12.5，眼 14，呼吸孔 15，胸鳍起点 22 长 17，背鳍 42–56 高 9.5，尾叶展 25。
"""
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from _cetkit import *

L = 2.50
u = L / 100
X0 = 43
RECT = dict(body=(8, 8, 2032, 960), fluke=(8, 984, 1180, 400), pr=(8, 1400, 640, 330), pl=(664, 1400, 640, 330), d1=(1204, 984, 460, 400),
            er=(1320, 1400, 128, 128), el=(1464, 1400, 128, 128))

top = prof([0, .4, 1, 2, 3.5, 5, 6, 6.7, 7.6, 9, 11, 14, 18, 24, 30, 38, 45, 52, 60, 68, 76, 84, 89, 93, 97],
           [-2.0, -1.12, -.70, -.38, -.12, .08, .32, 1.2, 2.5, 3.95, 5.1, 6.05, 6.9, 7.95, 8.75, 9.3, 9.35, 8.85, 7.6, 5.95, 4.35, 2.95, 2.1, 1.25, .05], sm=.006)
bot = prof([0, .4, 1, 2, 3.5, 5, 8, 11, 15, 20, 26, 32, 40, 48, 56, 64, 72, 80, 87, 92.5, 97],
           [-2.0, -2.68, -2.95, -3.2, -3.45, -3.7, -4.35, -5.15, -6.35, -7.75, -8.95, -9.6, -9.85, -9.45, -8.4, -6.95, -5.35, -3.8, -2.55, -1.35, -.05], sm=.008)
wid = prof([0, .4, 1, 2, 3.5, 5, 6.2, 7.5, 9, 11, 14, 18, 23, 29, 36, 43, 50, 58, 66, 74, 82, 88, 92.5, 97],
           [0, 1.05, 1.5, 1.82, 2.06, 2.36, 2.85, 3.85, 4.85, 5.75, 6.6, 7.35, 8.05, 8.6, 8.95, 8.9, 8.3, 7.0, 5.3, 3.65, 2.35, 1.6, 1.05, .06], sm=.008)
mid = prof([0, 2, 5, 8, 12, 20, 32, 50, 70, 85, 97], [-2.0, -1.8, -1.75, -1.2, -.6, -.4, -.3, -.2, .1, .1, 0])
pu = prof([0, 5, 8, 14, 30, 60, 80, 98.5], [2.1, 2.1, 2.2, 2.15, 2.0, 1.9, 1.75, 1.9])
pl = prof([0, 5, 9, 14, 30, 60, 80, 98.5], [2.2, 2.3, 2.2, 2.1, 2.05, 1.95, 1.75, 1.9])
ym = prof([0, 1, 3, 5.5, 8, 9.8, 11.2, 12.1, 12.9], [-1.42, -1.46, -1.62, -1.95, -2.42, -2.62, -2.42, -2.05, -1.62], root=False, sm=.01)
EYE = (14.1, -1.15, .62, .42)


def world(q):
    q = np.asarray(q, float)
    return np.stack([(X0 - q[..., 0]) * u, q[..., 1] * u, q[..., 2] * u], -1)


def make_body():
    w, h = dims(RECT['body'])
    f = stations(w, [top, bot, wid], 97, 1, density=lambda f: 1 + 1.3 * smoothstep(20, 13, f) + 1.5 * gauss(f - EYE[0], 1.6))
    P = loft_tube(f, top(f), bot(f), wid(f), mid(f), pu(f), pl(f), h, density=lambda q: 1 + 1.1 * gauss(q - .45, .09))
    T = Tube('body', world(P), RECT['body'], 0)
    F, Y, Z = X0 - T.P[..., 0] / u, T.P[..., 1] / u, T.P[..., 2] / u
    az, sg = np.abs(Z), np.sign(Z)
    d = .07 * fbm(T.P, .16 * L, 11, 3) * smoothstep(6, 16, F)
    # 吻与额隆之间的横沟：正中最深，沿两侧向后下方淡出
    cr = F - (5.95 + .55 * (az / 2.2) ** 1.7)
    up = smoothstep(-1.2, -.2, Y)
    d -= (.34 * gauss(cr, .30) - .03 * gauss(cr + .8, .45)) * up * smoothstep(3.6, 1.8, az)
    # 口：一圈细缝，下颌略宽出，口角上翘成笑纹
    m = F < 13.6
    dist = Y - ym(F)
    end = smoothstep(12.95, 12.2, F)
    cut = smoothstep(.13, .02, np.abs(dist)) * end * m
    d += (-.32 * cut + .10 * gauss(dist - .38, .30) + .09 * gauss(dist + .42, .32)) * end * m * smoothstep(-.1, .5, F + az * .6)
    d -= .05 * gauss(dist + 1.35, .6) * bump01(F, 6.0, 8.5, 10.5, 13.5) * smoothstep(1, 3, az)           # 下颌与喉的分界
    # 口角后的皮褶
    d -= .10 * gauss((F - 13.0) - .7 * (Y + 1.7), .16) * gauss(Y + 2.0, .75) * smoothstep(3, 4.5, az)
    d += .12 * gauss(np.hypot((F - 12.0) / 1.6, (Y + 1.1) / .8), 1)
    # 耳孔、颈部浅褶、体侧肌肉分界
    d -= .20 * gauss(np.hypot(F - 16.6, Y + 1.75), .11)
    for k, (f0, dep) in enumerate(((19.0, .012), (20.9, .020))):
        d -= dep * gauss(F - f0 - .10 * (Y + 2) - .22 * np.sin(Y * .9 + k), .20) * bump01(Y, -6.2, -4, -1, 2.2)
    d += (.22 * gauss(Y - 1.9, 1.3) + .20 * gauss(Y + 1.9, 1.3) - .20 * gauss(Y, .8)) * bump01(F, 56, 70, 88, 95)
    # 腹面：脐、生殖裂、肛门
    b = smoothstep(1.2, .3, az) * (Y < mid(F))
    d -= b * (.13 * gauss(np.hypot((F - 47) / 1.2, az), .34) + .30 * gauss(az, .10) * bump01(F, 63.2, 64, 68.2, 69.2) + .28 * gauss(np.hypot((F - 71.2) / 1.9, az), .20))
    d += b * .10 * gauss(az - .35, .22) * bump01(F, 62.5, 64, 68.5, 70)
    # 呼吸孔：月牙，两端朝前，略偏左
    q = Z + .18
    arc = (F - 15.0) + .42 * (q / .8) ** 2
    hole = smoothstep(.21, .02, np.abs(arc)) * smoothstep(.92, .74, np.abs(q)) * (Y > 3)
    d += (-.42 * hole + .13 * gauss(arc - .34, .30) * smoothstep(1.3, .5, np.abs(q)) - .05 * gauss(arc + .5, .45) * smoothstep(1.4, .5, np.abs(q))) * (Y > 3)
    T.push(d * u)
    T.ch.update(mouth=cut, mdist=np.where(m, dist, 9), hole=hole, crease=gauss(cr, .28) * up * smoothstep(3.6, 1.8, az))
    T.eyes = []
    for s in (1, -1):
        dd = np.where(sg == s, (F - EYE[0]) ** 2 + (Y - EYE[1]) ** 2, 1e9)
        i = np.unravel_index(np.argmin(dd), dd.shape)
        T.eyes.append(lid_socket(T, i, u, EYE[2], EYE[3], s, fwd=(1, -.16, 0), fold=.042, seed=s))
    T.w = 1 + 3.2 * smoothstep(17, 13, F) + 5 * smoothstep(2.3, 1.0, T.ch['eye']) + 2.2 * smoothstep(.9, .2, np.abs(dist)) * end * m + 6 * smoothstep(.02, .5, hole)
    return T


zLE = sym([0, 1, 2.5, 4.5, 6.5, 8.5, 10.4, 11.8, 12.7], [89.4, 90.3, 91.8, 93.6, 95.6, 97.9, 100.2, 101.8, 102.9], .012)
zTE0 = sym([0, 1.5, 3.5, 6, 8.5, 10.5, 11.9, 12.7], [100.75, 100.85, 101.15, 101.35, 101.5, 101.75, 102.35, 103.2], .012)
zTE = lambda z: zTE0(z) - 1.25 * np.exp(-(np.abs(z) / .62) ** 1.25)
zTH = sym([0, 2, 4, 7, 10, 12.7], [1.15, .95, .70, .42, .24, .08], .015)


def make_fins():
    fl = fluke(RECT['fluke'], X0, u, 12.75, zLE, zTE, zTH, sym([0, 5, 10, 12.7], [0, .05, .28, .50]), wave=lambda F, Z, c: .10 * noise(np.stack([F, Z, 0 * F], -1), 5, 4) * c)
    d1 = upright('d1', RECT['d1'], [(41.0, 7.2), (41.4, 9.5), (43.2, 11.2), (46.4, 13.9), (50.0, 16.5), (52.9, 17.6), (55.0, 18.25), (56.3, 18.4), (57.2, 18.25)],
                 [(56.2, 7.0), (55.6, 8.9), (54.3, 10.2), (53.3, 11.9), (53.05, 12.75), (52.78, 12.95), (52.95, 13.2), (53.0, 13.8), (53.4, 15.2), (54.3, 16.4), (55.6, 17.35), (56.7, 17.95), (57.2, 18.25)],
                 lambda r: .98 * (1 - r) ** .85 + .11, 3, X0, u, (9.2, 18.5), ragged=.045, seed=4, wave=.10, edge=.05)
    out = [d1, fl]
    for s in (1, -1):
        out.append(paired('pr' if s > 0 else 'pl', RECT['pr' if s > 0 else 'pl'], s, ((X0 - 22.6) * u, -5.5 * u, 6.7 * u),
                          [(.6, -3.0), (.1, 0), (-1.0, 3.4), (-3.2, 7.2), (-6.4, 10.8), (-9.4, 13.0), (-11.0, 13.8 + .15 * s)],
                          [(-5.4, -3.0), (-5.9, -.2), (-7.2, 2.4), (-8.4, 5.0), (-8.9, 7.6), (-9.4, 10.2), (-10.3, 12.6), (-11.0, 13.8 + .15 * s)],
                          lambda r: .98 * (1 - r) ** .8 + .12, 1 if s > 0 else 2, u, 41 + 2 * s, 9, 13.8, seed=5 + s, droop=.010, ragged=.03, edge=.05, camber=.14))
    return out


def build():
    body = make_body(); tick('身体')
    d1, fl, pr, pl_ = fins = make_fins()
    fuse(body, d1, lambda p: (1.7 * (1 - .75 * smoothstep(53, 57.5, X0 - p[:, 0] / u)) + .05) * u, eps=.0009)
    fuse(body, fl, lambda p: (1.7 - .9 * smoothstep(1.5, 4, np.abs(p[:, 2]) / u)) * u, eps=.0009)
    for T in (pr, pl_):
        fuse(body, T, lambda p: (1.6 * (1 - .75 * smoothstep(27, 29.5, X0 - p[:, 0] / u)) + .05) * u, eps=.0009)
    tick('圆角')
    F = X0 - body.P[..., 0] / u
    body.push(-np.minimum(.12, .3 * wid(F)) * u * smoothstep(95.5, 97.5, F))
    eyes = [Eye('er' if s > 0 else 'el', c, e1, e2, n, EYE[2] * u, EYE[3] * u, .22 * u, RECT['er' if s > 0 else 'el'], 9, (0, 0, 9 / 255, 0), span=1.25) for c, e1, e2, n, s in body.eyes]
    tubes = [body, *fins]
    hi = max(T.P[..., 0].max() for T in tubes); lo = min(T.P[..., 0].min() for T in tubes)
    pid = dict(body=0, d1=3, fluke=5, pr=1, pl=2)
    for T in tubes:
        T.rig[..., 0] = (hi - T.P[..., 0]) / (hi - lo); T.rig[..., 2] = pid[T.name] / 255
    fl.rig[..., 1] = np.clip((np.abs(fl.ch['zz']) - 1.4) / 11.3, 0, 1) ** 1.15 * (.65 + .35 * fl.ch['c'])
    d1.rig[..., 1] = 0          # 海豚的背鳍是硬的
    for T in (pr, pl_):
        T.rig[..., 1] = np.clip((T.ch['b'] - 1.2) / 12.6, 0, 1) ** 1.15 * (.75 + .25 * T.ch['c'])
    for e in eyes:
        e.rigv = np.array([(hi - e.c[0]) / (hi - lo), 0, 9 / 255, 0])
    return tubes + eyes, (hi, lo)


def meshes(parts, span):
    body = parts[0]
    sh = float(np.interp((X0 - 19) * u, body.P[::-1, 0, 0], np.linspace(1, 0, len(body.P))))
    si = np.r_[np.linspace(0, sh, 330)[:-1], np.linspace(sh, 1, 190)]
    lod = [[], [], []]
    budget = dict(body=(15600, 3500, 640), fluke=(3600, 850, 200), pr=(2000, 470, 96), pl=(2000, 470, 96), d1=(1900, 430, 90))
    for T in parts:
        if isinstance(T, Eye):
            for k, (n, r) in enumerate(((22, 6), (12, 2), (0, 0))):
                if n: lod[k].append(T.geo(n, r))
            continue
        kw = dict(si=si, tj=np.linspace(0, 1, 301)[:-1]) if T is body else dict(si=np.linspace(0, 1, 301), tj=np.linspace(0, 1, 121)[:-1]) if T.name == 'fluke' else dict(si=np.linspace(0, 1, 161), tj=np.linspace(0, 1, 121)[:-1])
        for k, g in enumerate(simplify(T, budget[T.name], blur=(1.5, 3, 5.5), maxl=(9 * u, 18 * u, 60 * u), **kw)):
            lod[k].append(g)
    out = [njoin(*q) for q in lod]
    for g in out:
        F, Y = X0 - g.v[:, 0] / u, g.v[:, 1] / u
        jaw = (np.round(g.rig[:, 2] * 255) == 0) & (F < 12.4) & (Y < ym(F) - .06)
        g.rig[jaw, 2] = 7 / 255
        g.rig[:, 3] = 0
    return out


# ------------------------------------------------------------------ 皮肤
C = {k: rgb(v) for k, v in dict(cape='#4c4f54', flank='#83888b', pale='#adaeac', belly='#ddd8d3', pink='#dcc4bb', dusk='#33373c', scar='#b9bec1', gum='#5a4a48', deep='#17191b').items()}
yc = prof([0, 4, 7, 10, 14, 18, 24, 32, 40, 47, 54, 60, 67, 75, 84, 92, 98.5], [-1.25, -.95, .2, 2.1, 3.3, 3.6, 3.3, 2.7, 2.1, 2.2, 3.2, 3.6, 2.6, .9, -.8, -2.6, -4], root=False)
yl = prof([0, 4, 7, 10, 13, 17, 21, 25, 29, 34, 41, 50, 60, 70, 80, 88, 94, 98.5], [-1.7, -2.2, -2.7, -3.3, -3.5, -4.1, -6.2, -8.1, -7.9, -6.5, -5.8, -5.5, -5.0, -4.3, -3.5, -3.1, -4.5, -6], root=False)
rng = np.random.default_rng(12)
RAKES = rake_set(rng, 15, (18, 86), (-4, 7), span=(1.2, 3.6)) + rake_set(rng, 26, (12, 92), (-6, 8), span=(.7, 3.0), wid=(.012, .026), lines=(1, 2), ang=(-1.2, 1.2))
FRAKE = rake_set(rng, 3, (44, 55), (11, 17), span=(.8, 2.0), wid=(.010, .022)) + rake_set(rng, 4, (94, 101), (-1.6, 1.6), span=(.8, 2), wid=(.010, .022), ang=(-1.4, 1.4))


def skin(P, F, Y, Z):
    n1, n2, n3 = fbm(P, .10 * L, 51, 4), fbm(P, .026 * L, 52, 4), fbm(P * np.array([.4, 1, 1]), .008 * L, 53, 3)
    az = np.abs(Z)
    head = smoothstep(16, 11, F)
    j = n1 * (1 - .6 * head) + .28 * n2
    cape = smoothstep(-1.5 + .7 * head, 1.6 - .8 * head, Y - yc(F) + 1.0 * j)
    blaze = gauss(F - 57 + 1.6 * (Y - 5), 5.0) * gauss(Y - 4.6, 2.2)          # 背鳍下方斜向后的浅色晕
    pale = smoothstep(1.3 - .7 * head, -1.5 + .8 * head, Y - yl(F) + .9 * j)
    c = mix(C['flank'] * (1 + .10 * n1)[:, None], C['cape'], (cape * (1 - .42 * blaze))[:, None])
    low = smoothstep(yl(F) + 3.6, yl(F) + .4, Y + .5 * j)
    c = mix(c, C['pale'], (.55 * low * (1 - pale))[:, None])
    bel = mix(C['belly'], C['pink'], (.45 * np.clip(.4 + n2, 0, 1) * smoothstep(-.2, .5, n1 + .3))[:, None])
    c = mix(c, bel, pale[:, None])
    # 头部条纹：吻背到呼吸孔的细带、眼周暗影、眼到胸鳍的淡纹
    br = gauss(az - (.55 + .12 * np.maximum(F - 7, 0)), .30) * bump01(F, 6.4, 7.6, 12.5, 14.8) * (Y > 0)
    c = c * (1 - .16 * br)[:, None]
    stripe = gauss(Y - np.interp(F, [15, 18, 22], [-1.6, -2.8, -4.6]) + .2 * n2, .55) * bump01(F, 14.6, 15.8, 20, 22.6)
    c = mix(c, C['cape'], (.32 * stripe)[:, None])
    ed = np.hypot((F - EYE[0] - .1) / 1.55, (Y - EYE[1]) / 1.0)
    c = mix(c, C['dusk'], (.62 * smoothstep(1.25, .55, ed + .12 * n2) * (az > 2))[:, None])
    c = mix(c, C['cape'], (.28 * gauss(Y - EYE[1] + .10 * (F - 9) + .1 * n2, .40) * bump01(F, 7.0, 9, 12.6, 13.6) * (az > 1.5))[:, None])
    c = c * (1 + .055 * n1 + .05 * n2 + .035 * n3)[:, None]
    return c, cape, pale, n1, n2


def paint(T, d):
    P, N = d['P'], d['N']
    F, Y, Z = X0 - P[:, 0] / u, P[:, 1] / u, P[:, 2] / u
    if isinstance(T, Eye):
        a, b = d['a'], d['b']
        r, th = np.hypot(a, b), np.arctan2(b, a)
        q = np.stack([np.cos(th) * 2.2, np.sin(th) * 2.2, r * .9 + 3 * T.rect[0]], -1)
        c = ramp(np.clip(r + .10 * fbm(q, .35, 3, 3), 0, 1.2), [(0, '#3d3026'), (.5, '#4a3b2e'), (.8, '#2c241e'), (1.0, '#14110f'), (1.2, '#0c0b0b')])
        pup = smoothstep(.06, -.06, np.sqrt((a / .46) ** 2 + ((b - .06) / .34) ** 2) - 1) * smoothstep(-.02, .10, .36 - (b - .24) * 1.0 - .2 + .55 * a * a)
        c = mix(c, rgb('#050506'), pup[:, None]) * (1 - .4 * smoothstep(.1, .95, b))[:, None]
        return mix(c, rgb('#0e0c0b'), smoothstep(.88, 1.0, r)[:, None]), np.full(len(r), .06)
    c, cape, pale, n1, n2 = skin(P, F, Y, Z)
    rough = .47 + .05 * n2 + .04 * n1
    if T.name == 'body':
        s = rakes(RAKES, F, Y, Z)
        c = mix(c, C['scar'], (.42 * s * (1 - pale) * (.6 + .4 * np.clip(n2 + .5, 0, 1)))[:, None])
        c = c * (1 - .10 * s * pale)[:, None]
        e = d['eye']
        c = mix(c, C['dusk'] * .55, (.8 * smoothstep(1.28, 1.02, e))[:, None])
        c = np.where((e < .98)[:, None], C['deep'] * .5, c)
        q = d['mdist']
        c = c * (1 - .16 * gauss(q, .20) * smoothstep(13, 12, F))[:, None]
        c = mix(c, C['cape'] * .9, (.38 * smoothstep(1.6, .2, F + .4 * n2) * (q < 0))[:, None])           # 下颌尖端发灰
        c = mix(c, C['gum'] * .55, (.92 * smoothstep(.25, .95, d['mouth']))[:, None])
        c = c * (1 - .22 * d['crease'])[:, None]
        c = mix(c, C['deep'], smoothstep(.1, .55, d['hole'])[:, None])
        ug = smoothstep(.9, .2, np.abs(Z)) * (Y < -3)
        c = c * (1 - .35 * ug * (gauss(np.hypot((F - 47) / 1.2, Z), .30) + gauss(Z, .09) * bump01(F, 63.4, 64.2, 68, 69) + gauss(np.hypot((F - 71.2) / 1.9, Z), .18)))[:, None]
        return c, np.where(d['mouth'] > .5, .3, rough)
    own = smoothstep(.35, 1.6, d['lift'])
    base = C['cape'] * (1 + .10 * n1 + .09 * n2)[:, None]
    cc = d['c']
    if T.name == 'fluke':
        dn = smoothstep(.2, -.3, N[:, 1])
        own = smoothstep(.6, 3.2, np.abs(Z) + .5 * n1 + .35 * np.maximum(F - 95, 0))
        f = mix(base, C['flank'] * (1 + .10 * n1 + .06 * n2)[:, None], (dn * (.45 + .35 * n1) * smoothstep(1, .3, cc))[:, None])
        f = mix(f, C['dusk'], (.40 * smoothstep(.72, 1, cc + .06 * n2))[:, None])
        f = mix(f, C['scar'], (.22 * rakes(FRAKE, F, np.abs(Z) * .28 - 1.6, Z))[:, None])
        k = noise(np.stack([Z, Z * 0, Z * 0], -1), 1.1, 9) + .5 * noise(np.stack([Z, Z * 0, Z * 0], -1), .4, 10)
        f = f * (1 + .05 * k * smoothstep(.2, .8, cc))[:, None]
    elif T.name == 'd1':
        f = mix(base * .95, C['dusk'], (.40 * smoothstep(.75, 1, cc) + .25 * smoothstep(15, 19, Y))[:, None])
        s = rakes(FRAKE, F, Y, Z)
        f = mix(f, C['scar'], (.30 * s)[:, None])
        own = smoothstep(.3, 2.2, d['lift'] + .4 * n1)
    else:
        dn = smoothstep(.2, -.3, N[:, 1])
        f = mix(base, C['flank'], (.18 + .30 * dn * smoothstep(8, 2, d['b']))[:, None])
        f = mix(f, C['dusk'], (.35 * smoothstep(.7, 1, cc) + .25 * smoothstep(9, 13.5, d['b']))[:, None])
        own = smoothstep(.10, 1.7, d['lift'] + .35 * n1 + .2 * n2)
    f = f * (1 + .03 * fbm(P, .006 * L, 57, 2))[:, None]
    return mix(c, f, own[:, None]), rough


def micro(T, d):
    if isinstance(T, Eye):
        return np.zeros(len(d['P']))
    P = d['P']
    F, Y, Z = X0 - P[:, 0] / u, P[:, 1] / u, P[:, 2] / u
    h = .00010 * fbm(P, .02 * L, 72, 3) + .00003 * noise(P * np.array([1, .35, .35]), .0045, 74)
    if T.name == 'body':
        h -= .00010 * rakes(RAKES, F, Y, Z)
        # 眼周、口角、胸鳍根的细皱
        e = d['eye']
        h -= .00022 * (.5 + .5 * np.sin(e * tau / .42 + 2 * noise(P, .01 * L, 75))) * bump01(e, 1.25, 1.5, 2.2, 3.2)
        h += .00008 * np.sin((F + .9 * noise(P, .03 * L, 77)) * tau / .75) * np.clip(noise(P, .03 * L, 78) + .3, 0, 1) * bump01(F, 13, 16, 24, 28) * bump01(Y, -7, -5, -1.5, 1)
    return h


HD = ((X0 - 8.5) * u, .2 * u, 0)
SETS = dict(
    all=dict(views=((0, 0), (0, 89.9), (0, -89.9), (35, 18)), size=(1100, 520)),
    head=dict(views=((0, 2, 4.4, HD), (90, 2, 4.4, HD), (48, -22, 4.4, HD), (30, 48, 4.2, HD)), size=(900, 640)),
    face=dict(views=((14, 4, 9, ((X0 - 11.5) * u, -1.3 * u, 5 * u)), (62, 12, 6, ((X0 - 7) * u, -.5 * u, 1 * u))), size=(1000, 720)),
    side=dict(views=((0, 0, 1.02),), size=(1800, 700), ortho=True),
    fins=dict(views=((15, 12, 3.2, ((X0 - 50) * u, 12 * u, 0)), (205, 40, 2.6, ((X0 - 96) * u, 0, 0)), (20, 35, 3.0, ((X0 - 28) * u, -8 * u, 10 * u)), (15, -40, 2.6, ((X0 - 28) * u, -7 * u, 8 * u))), size=(900, 640)),
    near=dict(views=((58, 6, 3.0, ((X0 - 10) * u, 0, 3 * u)), (22, -10, 2.4, ((X0 - 18) * u, -1 * u, 3 * u))), size=(1000, 760)),
    swim=dict(views=((52, 8), (140, 14), (215, -10), (-20, -24)), size=(1100, 620)))
J = lambda f, y, z: [round((X0 - f) * u, 4), round(y * u, 4), round(z * u, 4)]
META = lambda parts, sp: dict(rig='whale', length=L, nose=round(sp[0], 4), tail=round(sp[1], 4), speed=3,
                              joints={'1': J(25, -5.4, 6.6), '2': J(25, -5.4, -6.6), '5': J(90, 0, 0), '7': J(12.6, -1.9, 0), 'blow': J(15, 6.2, -.18)})

if __name__ == '__main__':
    run_model('dolphin', build, meshes, paint, micro, SETS, META)
