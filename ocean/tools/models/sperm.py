"""抹香鲸（Physeter macrocephalus）成年雄鲸，全长 16 米（吻端到尾叶凹口）；雌鲸用同一个模型缩到七成，约 11 米。
先按雌鲸的比例搭，最后由 stretch 把头拉长加高成雄鲸的大方头（约占全长三分之一）。
拉长前的比例（占全长 %）：方头占前 27，前端近乎垂直；下颌细窄，从 5 到 26；呼吸孔在左前角；眼 25；胸鳍 32 短而宽；背上低圆的隆起在 64，后面一串骨节；尾叶三角形，展 27，后缘平直。
头后全身布满纵向皱褶。
"""
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from _cetkit import *

L = 16.0
u = L / 100
X0 = 38
RECT = dict(body=(8, 8, 2032, 1100), fluke=(8, 1124, 1000, 440), jaw=(8, 1580, 900, 240), pr=(1024, 1124, 480, 300), pl=(1520, 1124, 480, 300), er=(1024, 1440, 128, 128), el=(1168, 1440, 128, 128))
top = prof([0, .25, .7, 1.5, 3, 6, 10, 15, 20, 25, 30, 36, 42, 48, 54, 59, 62, 64.5, 67, 70, 76, 82, 87, 91, 95, 98],
           [.6, 2.6, 4.1, 5.2, 6.0, 6.5, 6.65, 6.6, 6.55, 6.7, 7.4, 8.4, 9.0, 9.05, 8.6, 8.15, 8.25, 8.2, 7.0, 6.0, 4.9, 3.8, 2.9, 2.1, 1.1, .05], sm=.004)
bot = prof([0, .25, .7, 1.5, 3, 6, 10, 15, 20, 25, 29, 35, 41, 48, 55, 62, 70, 78, 85, 90, 94.5, 98],
           [.6, -1.6, -2.9, -3.8, -4.3, -4.5, -4.6, -4.8, -5.2, -6.3, -8.0, -9.4, -9.7, -9.1, -7.8, -6.3, -4.9, -3.8, -3.0, -2.3, -1.3, -.05], sm=.004)
wid = prof([0, .25, .7, 1.5, 3, 6, 10, 15, 20, 25, 30, 36, 43, 50, 58, 66, 74, 82, 88, 92, 95, 98],
           [0, 1.9, 3.0, 3.9, 4.6, 5.2, 5.6, 5.95, 6.3, 6.9, 7.8, 8.6, 8.7, 8.0, 6.4, 4.7, 3.3, 2.4, 1.85, 1.45, .95, .05], sm=.004)
mid = prof([0, 4, 12, 22, 30, 45, 70, 85, 98], [.6, .9, .9, .5, -.2, -.3, .3, .1, 0])
pu = prof([0, 5, 14, 24, 32, 45, 62, 78, 98], [2.5, 2.9, 3.0, 2.6, 2.2, 2.05, 1.8, 1.65, 1.8])
pl = prof([0, 5, 14, 22, 30, 45, 62, 78, 98], [2.2, 1.75, 1.6, 1.7, 2.1, 2.15, 1.95, 1.7, 1.8])
EYE = (24.6, -2.2, .34, .24)
rng = np.random.default_rng(61)


def world(q):
    q = np.asarray(q, float)
    return np.stack([(X0 - q[..., 0]) * u, q[..., 1] * u, q[..., 2] * u], -1)


# 雄鲸的头：吻端到眼后拉长，往后逐渐收回原位；头也更高更宽。S0 是原体轴位置，S1 是拉长后的
S0 = np.linspace(-5, 110, 2301)
S1 = S0 + 5.2 * np.clip(S0 / 27, 0, 1) * (1 - smoothstep(27, 88, S0))
assert (np.diff(S1) > 0).all()
tall = lambda F: 1 + .13 * smoothstep(38, 22, F)


def stretch(P):
    q = np.array(P, float); F = X0 - q[..., 0] / u; k = tall(F)
    q[..., 0] = (X0 - np.interp(F, S0, S1)) * u; q[..., 1] *= k; q[..., 2] *= 1 + (k - 1) * .8
    return q


def relax(P):
    q = np.array(P, float); F = np.interp(X0 - q[..., 0] / u, S1, S0); k = tall(F)
    q[..., 0] = (X0 - F) * u; q[..., 1] /= k; q[..., 2] /= 1 + (k - 1) * .8
    return q


def wrinkle(P, F):
    """头后的纵向皱褶：长条状的隆起与沟，互相错开。"""
    q = P * np.array([.17, 1, 1])
    a = noise(q, .040 * L, 21) + .55 * noise(q, .021 * L, 22)
    return a * smoothstep(25, 34, F) * smoothstep(93, 82, F)


def make_body():
    w, h = dims(RECT['body'])
    f = stations(w, [top, bot, wid], 98, 1, density=lambda f: 1 + .5 * smoothstep(4, 1, f) + 1.4 * gauss(f - EYE[0], 1.4))
    T = Tube('body', world(loft_tube(f, top(f), bot(f), wid(f), mid(f), pu(f), pl(f), h)), RECT['body'], 0)
    F, Y, Z = X0 - T.P[..., 0] / u, T.P[..., 1] / u, T.P[..., 2] / u
    az = np.abs(Z)
    d = .10 * fbm(T.P, .13 * L, 11, 3) * smoothstep(2, 10, F)
    d -= .35 * gauss(F - 27.5, 2.6) * gauss(Y - 1.5, 4) * (az > 2)                # 头与身体之间略收
    d += .30 * gauss(np.hypot((F - EYE[0]) / 2.0, (Y - EYE[1]) / 1.3), 1) * (az > 2)
    kn = sum(a * gauss(np.hypot((F - f0) / 1.0, Z / .8), 1) for f0, a in ((68.8, .45), (71.6, .42), (74.4, .38), (77.2, .32), (79.9, .27), (82.5, .22), (85, .16)))
    d += kn * (Y > mid(F))
    # 呼吸孔：左前角一道斜的 S 形裂缝，周围隆起
    a, b = F - 2.7, Z + 1.7
    s = np.abs(b + .35 * np.sin(a * 1.6)) ; on = (Y > 3)
    hole = smoothstep(.22, .04, s) * smoothstep(1.25, .8, np.abs(a)) * on
    d += (.35 * gauss(np.hypot(a / 1.7, b / 1.2), 1) - .42 * hole) * on
    # 喉部几道短沟
    for k in range(-4, 5):
        d -= .16 * gauss(Z - .62 * k - .12 * np.sin(F * .6 + k), .11) * bump01(F, 21.5 + abs(k) * .3, 23.5, 27.5, 30.5 - abs(k) * .4) * (Y < mid(F))
    T.push(d * u)
    T.ch['hole'] = hole
    T.eyes = []
    F, Y, Z = X0 - T.P[..., 0] / u, T.P[..., 1] / u, T.P[..., 2] / u
    for s in (1, -1):
        dd = np.where(np.sign(Z) == s, (F - EYE[0]) ** 2 + (Y - EYE[1]) ** 2, 1e9)
        i = np.unravel_index(np.argmin(dd), dd.shape)
        T.eyes.append(lid_socket(T, i, u, EYE[2], EYE[3], s, fwd=(1, -.1, 0), depth=.22, rim=.07, fold=.08, bulge=.16, sink=.05, seed=s))
    T.ch['wr'] = wrinkle(T.P, F)
    T.fine = .26 * T.ch['wr'] * u
    T.w = 1 + 1.2 * smoothstep(5, 1, F) + 5 * smoothstep(2.6, 1.0, T.ch['eye']) + 2.5 * smoothstep(.02, .5, hole)
    return T


def make_jaw():
    """细长的下颌，前端圆，后端埋进喉部。"""
    w, h = dims(RECT['jaw'])
    F = 5.2 + 22.8 * np.linspace(0, 1, w + 1) ** 1.35
    k = np.clip((F - 5.2) / 22.8, 0, 1)
    end = np.sqrt(np.clip(1 - (1 - np.clip((F - 5.2) / 1.4, 0, 1)) ** 2, 0, 1))
    roof = bot(F) + .10 - .30 * (1 - k) + 2.6 * smoothstep(.70, 1, k)        # 后端抬进喉部
    hh = (1.25 + .9 * smoothstep(.35, .7, k) - 1.0 * smoothstep(.75, 1, k)) * end
    hw = (.95 + .35 * smoothstep(.0, .3, k) + 1.7 * smoothstep(.45, .8, k)) * end
    m = roof - hh * .5
    P = loft_tube(F, m + hh * .5, m - hh * .5, hw, m, np.full(len(F), 2.6), np.full(len(F), 2.1), h)
    return Tube('jaw', world(P), RECT['jaw'], 7)


zLE = sym([0, 1.2, 3, 6, 9, 11.5, 13.4], [88.6, 89.6, 91.0, 93.8, 96.8, 99.5, 102.2], .012)
zTE0 = sym([0, 1.2, 3, 6, 9, 11.5, 13.4], [100.6, 101.4, 101.9, 102.2, 102.3, 102.6, 103.2], .012)
zTE = lambda z: zTE0(z) - 2.2 * np.exp(-(np.abs(z) / .6) ** 1.3)
zTH = sym([0, 2, 4, 8, 11, 13.4], [1.45, 1.2, .9, .5, .25, .10], .015)
JAG = lambda z: .28 * np.clip(noise(np.stack([z, 0 * z, 0 * z], -1), 1.3, 3), 0, 1) * smoothstep(13, 11, np.abs(z))


def make_fins():
    fl = fluke(RECT['fluke'], X0, u, 13.4, zLE, zTE, zTH, sym([0, 5, 10, 13.4], [0, .05, -.10, -.5]), edge=.05, jag=JAG, wave=lambda F, Z, c: .20 * noise(np.stack([F, Z, 0 * F], -1), 6, 4) * c)
    out = [fl]
    for s in (1, -1):
        out.append(paired('pr' if s > 0 else 'pl', RECT['pr' if s > 0 else 'pl'], s, ((X0 - 31.5) * u, -5.8 * u, 6.7 * u),
                          [(.4, -2.4), (.1, 0), (-.7, 2.6), (-2.0, 5.0), (-3.8, 7.2), (-5.7, 8.5), (-7.0, 8.6)],
                          [(-4.6, -2.4), (-5.2, 0), (-6.4, 1.8), (-7.6, 3.8), (-8.3, 5.8), (-8.2, 7.4), (-7.0, 8.6)],
                          lambda r: 1.15 * (1 - r) ** .8 + .14, 1 if s > 0 else 2, u, 34 + 2 * s, 8, 8.6, seed=s + 2, edge=.05))
    return out


def build():
    body = make_body(); jaw = make_jaw(); fins = make_fins(); tick('身体')
    fuse(body, jaw, lambda p: (.10 + 1.6 * smoothstep(20, 26, X0 - p[:, 0] / u)) * u, eps=.003)
    fuse(body, fins[0], lambda p: (2.0 - 1.1 * smoothstep(1.5, 5, np.abs(p[:, 2]) / u)) * u, eps=.004)
    for T in fins[1:]: fuse(body, T, lambda p: (1.9 * (1 - .75 * smoothstep(35, 38, X0 - p[:, 0] / u)) + .05) * u, eps=.004)
    tick('圆角')
    F = X0 - body.P[..., 0] / u
    body.push(-np.minimum(.14, .3 * wid(F)) * u * smoothstep(96, 97.5, F))
    eyes = [Eye('er' if s > 0 else 'el', c, e1, e2, n, EYE[2] * u, EYE[3] * u, .13 * u, RECT['er' if s > 0 else 'el'], 9, (0, 0, 9 / 255, 0), span=1.25) for c, e1, e2, n, s in body.eyes]
    tubes = [body, jaw, *fins]
    for T in tubes: T.P = stretch(T.P)
    for e in eyes: e.c = stretch(e.c)
    hi = max(T.P[..., 0].max() for T in tubes); lo = min(T.P[..., 0].min() for T in tubes)
    pid = dict(body=0, jaw=7, fluke=5, pr=1, pl=2)
    for T in tubes:
        T.rig[..., 0] = (hi - T.P[..., 0]) / (hi - lo); T.rig[..., 2] = pid[T.name] / 255
        if T.name in ('body', 'jaw'): T.rig[..., 1] = 0
    fl = fins[0]
    fl.rig[..., 1] = np.clip((np.abs(fl.ch['zz']) - 1.8) / 11.6, 0, 1) ** 1.15 * (.65 + .35 * fl.ch['c'])
    for e in eyes: e.rigv = np.array([(hi - e.c[0]) / (hi - lo), 0, 9 / 255, 0])
    if CLAY: body.push(body.fine)
    return tubes + eyes, (hi, lo)


def meshes(parts, span):
    body = parts[0]
    sh = float(np.interp((X0 - 30) * u, body.P[::-1, 0, 0], np.linspace(1, 0, len(body.P))))
    si = np.r_[np.linspace(0, sh, 300)[:-1], np.linspace(sh, 1, 220)]
    lod = [[], [], []]
    budget = dict(body=(15000, 3400, 640), jaw=(1900, 420, 90), fluke=(3000, 700, 180), pr=(1300, 300, 70), pl=(1300, 300, 70))
    for T in parts:
        if isinstance(T, Eye):
            for k, (n, r) in enumerate(((20, 5), (10, 2), (0, 0))):
                if n: lod[k].append(T.geo(n, r))
            continue
        kw = dict(si=si, tj=np.linspace(0, 1, 301)[:-1]) if T is body else dict(si=np.linspace(0, 1, 241 if T.name == 'fluke' else 151), tj=np.linspace(0, 1, 101)[:-1])
        for k, g in enumerate(simplify(T, budget[T.name], blur=(1.5, 3, 5.5), maxl=(9 * u, 18 * u, 60 * u), **kw)): lod[k].append(g)
    out = [njoin(*q) for q in lod]
    for g in out: g.rig[:, 3] = 0
    body.push(body.fine)
    return out


C = {k: rgb(v) for k, v in dict(ink='#34312f', slate='#4f4a46', haze='#6f6862', white='#d8d3ca', dusk='#1b1918', scar='#a8a29a').items()}
SCR = rake_set(rng, 34, (1, 30), (-4, 6.5), span=(.8, 4.0), wid=(.02, .045), lines=(1, 3), gap=(.3, .8), ang=(-1.3, 1.3)) + rake_set(rng, 18, (30, 92), (-6, 8), span=(.8, 2.6), wid=(.02, .04), lines=(1, 4), ang=(-1, 1))


def paint(T, d):
    P, N = relax(d['P']), d['N']
    F, Y, Z = X0 - P[:, 0] / u, P[:, 1] / u, P[:, 2] / u
    if isinstance(T, Eye):
        r = np.hypot(d['a'], d['b'])
        c = ramp(np.clip(r, 0, 1.2), [(0, '#0a0908'), (.35, '#1a1512'), (.6, '#352a22'), (1.0, '#121010'), (1.2, '#0b0a0a')])
        return c, np.full(len(r), .07)
    n1, n2, n3 = fbm(P, .12 * L, 51, 4), fbm(P * np.array([.5, 1, 1]), .030 * L, 52, 4), fbm(P * np.array([.4, 1, 1]), .009 * L, 53, 3)
    c = mix(C['ink'], C['slate'], np.clip(.45 + .5 * n1 + .35 * n2, 0, 1)[:, None])
    c = mix(c, C['haze'], (.35 * smoothstep(.05, .8, n2 + .4 * n1))[:, None])
    c = c * (1 + .08 * n3)[:, None]
    rough = .50 + .06 * n2
    if T.name == 'body':
        # 口缘与腹部的白斑，每头不同
        lip = smoothstep(-2.8, -4.2, Y) * bump01(F, 2, 5, 20, 26) * smoothstep(-.35, .25, fbm(P, .05 * L, 64, 4) + .2)
        belly = smoothstep(.12, .34, fbm(P * np.array([.5, 1, 1]), .09 * L, 65, 4) - .02 * np.maximum(Y + 6, 0) ** 2) * bump01(F, 42, 50, 66, 74) * smoothstep(-3.5, -6, Y)
        c = mix(c, C['white'] * (.92 + .12 * n2)[:, None], np.clip(.85 * lip + .7 * belly, 0, .9)[:, None])
        s = rakes(SCR, F, Y, Z)
        c = mix(c, C['scar'], (.42 * s)[:, None])
        c = c * (1 + .16 * np.clip(d['wr'], -1, 1))[:, None]
        c = mix(c, C['dusk'] * .5, smoothstep(.1, .6, d['hole'])[:, None])
        c = mix(c, C['dusk'], (.7 * smoothstep(1.6, 1.05, d['eye']))[:, None])
        c = np.where((d['eye'] < .98)[:, None], C['dusk'] * .3, c)
    elif T.name == 'jaw':
        up = smoothstep(.2, .7, N[:, 1])
        w = smoothstep(-.5, .1, fbm(P, .04 * L, 66, 4) + .25) * smoothstep(24, 15, F)
        c = mix(c, C['white'] * (.93 + .1 * n2)[:, None], (np.maximum(w * .85, up * .9 * (F < 24)))[:, None])
    return c, rough


def micro(T, d):
    if isinstance(T, Eye): return np.zeros(len(d['P']))
    P = relax(d['P'])
    F, Y, Z = X0 - P[:, 0] / u, P[:, 1] / u, P[:, 2] / u
    h = .0028 * fbm(P, .02 * L, 72, 4) + .0010 * noise(P * np.array([.45, 1, 1]), .06, 73)
    if T.name == 'body': h = h - .002 * rakes(SCR, F, Y, Z) + .010 * noise(P * np.array([.2, 1, 1]), .011 * L, 74) * smoothstep(28, 38, F) * smoothstep(92, 80, F)
    return h


HD = ((X0 - 14) * u, -.5 * u, 0)
SETS = dict(side=dict(views=((0, 0, 1.02),), size=(1500, 620), ortho=True), all=dict(views=((0, 0), (0, 89.9), (0, -89.9), (35, 18)), size=(1000, 520)),
            head=dict(views=((0, 2, 3.6, HD), (48, -20, 3.6, HD)), size=(900, 640)), swim=dict(views=((52, 8), (140, 14), (215, -10), (-20, -24)), size=(1000, 560)))
J = lambda f, y, z: [round(float(v), 4) for v in stretch(np.array([(X0 - f) * u, y * u, z * u]))]
META = lambda parts, sp: dict(rig='whale', length=L, nose=round(sp[0], 4), tail=round(sp[1], 4), speed=1.4, joints={'1': J(33, -6, 7), '2': J(33, -6, -7), '5': J(90, 0, 0), '7': J(25, -6, 0), 'blow': J(2.7, 6.3, -1.7)})

if __name__ == '__main__':
    run_model('sperm', build, meshes, paint, micro, SETS, META)
