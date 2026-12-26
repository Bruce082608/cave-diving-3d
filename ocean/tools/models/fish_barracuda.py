"""斑条鲟（锯齿金梭鱼，Sphyraena putnamae），全长 1.00 m。
要点：细长近圆柱、体高约为体长八分之一；头长而尖、头顶平，下颌突出，口裂大，露尖牙；两片小背鳍隔得很远；尾鳍叉形发黑；银色体侧约二十道尖端朝前的暗色人字纹。"""
from fishlib import *

L = 1.0
b = Body(
    top=[(-.350, .0260), (-.325, .0268), (-.28, .0315), (-.20, .0430), (-.08, .0545), (.06, .0605), (.16, .0605), (.24, .0565), (.31, .0490), (.37, .0400), (.42, .0290), (.455, .0202), (.478, .0135), (.491, .0080), (.50, .0030)],
    bot=[(-.350, -.0255), (-.325, -.0263), (-.28, -.0315), (-.20, -.0440), (-.08, -.0575), (.06, -.0635), (.16, -.0625), (.24, -.0580), (.31, -.0525), (.37, -.0465), (.42, -.0395), (.455, -.0330), (.478, -.0280), (.491, -.0240), (.50, -.0190)],
    mid=[(-.350, .0), (.1, .0), (.26, -.004), (.34, -.014), (.392, -.0215), (.430, -.0195), (.470, -.0135), (.50, -.0085)],
    wid=[(-.350, .0040), (-.340, .0092), (-.31, .0135), (-.23, .0220), (-.09, .0365), (.08, .0440), (.20, .0440), (.29, .0395), (.36, .0325), (.41, .0255), (.45, .0195), (.478, .0145), (.491, .0118), (.50, .0088)],
    tail=-.350, cap=.018, p=(2.2, 2.2), q=([(-.350, 2.0), (.1, 2.0), (.28, 2.2), (.40, 2.5), (.5, 2.3)], [(-.350, 2.0), (0, 1.95), (.25, 2.0), (.5, 2.2)]), jaw=.013, sig=.007)

F = Fish('fish_barracuda', L, b, solo=False, res=1024, nres=512)
F.budget = (6000, 800, 150)
F.eye(.366, .0115, .0178, tilt=.18, up=.05, reach=1.45, out=.66, sink=.42, rim=.05)
F.jaws(corner=.388, lip=(.0046, .0050), lift=(.0010, .0014), gap=.0030, deep=.030, side=.005, taper=.7)
F.gillcover([(.262, .0370), (.236, .0220), (.225, .0000), (.232, -.0240), (.258, -.0410), (.300, -.0480)], h=.0024,
            pre=[(.304, .0040), (.291, -.0110), (.293, -.0280), (.314, -.0400), (.350, -.0420)], ph=.0010)
F.eyen = ((5, 20), (2, 10), (1, 6))
F.scale = dict(size=.0070, h=.5, k=.45, warp=.003)
NOSE = [(.408, .0190, .0018), (.403, .0215, .0014)]
LINE = smooth([(-.35, .000), (-.10, .002), (.08, .010), (.20, .020), (.27, .024)], .01)


class Teeth(Fin):
    """尖牙：每颗四棱锥，根埋在唇内。(口裂位置 0 口角~1 吻端, 长, 粗)。"""
    UP = [(.975, .0082, .0015), (.925, .0098, .0017), (.865, .0056, .0012), (.80, .0088, .0016), (.735, .0054, .0011), (.665, .0072, .0014), (.59, .0050, .0011), (.52, .0060, .0012), (.43, .0046, .0010), (.33, .0044, .0010)]
    LO = [(.945, .0088, .0015), (.89, .0060, .0012), (.835, .0080, .0013), (.77, .0066, .0011), (.70, .0082, .0013), (.62, .0066, .0011), (.55, .0074, .0012), (.46, .0060, .0011), (.36, .0056, .0010)]

    def __init__(s):
        z = [(0, 0, 0), (1, 0, 0)]
        super().__init__('teeth', 0, z, z, th=.001, fat=0, rigid=True)

    def plane(s, q, r, flat=False):
        q, r = np.broadcast_arrays(np.asarray(q, float), np.asarray(r, float))
        return np.stack([q * .030, r * .020], -1), r

    def mesh(s, lod, uvmap, side=1):
        m, V, Fc, U, N = F.mouth, [], [], [], []
        rng = np.random.default_rng(5)
        for row, sg in ((s.UP, -1.), (s.LO, 1.)):
            for i, (k, ln, w) in enumerate(row):
                if lod and not (lod == 1 and ln > .0087):
                    continue
                for sd in (1, -1):
                    j = rng.uniform(-1, 1, 4)
                    S = np.array([np.interp(np.clip(k + .008 * j[0], 0, .995), m.mu, m.line[:, c]) for c in range(3)])
                    o = np.array([S[0] - .455, 0, S[2] * 1.6]); o /= np.linalg.norm(o)
                    S = S - o * (.0026 + .0010 * (1 - k))
                    g = mix(.0012, m.gap, smoothstep(.05, .8, k))
                    if sg > 0:
                        S[0] += .5 * b.jaw * float(smoothstep(b.nose - b.capw - .06, b.nose - b.capw * .5, S[0]))
                    root = S - [0, sg * (g + (.0036 if sg > 0 else .0020)), 0]
                    ln = ln * (1 + .22 * j[1])
                    tip = root + np.array([-.16 * ln + .0004 * j[2], sg * ln, 0]) - o * .06 * ln
                    t = np.cross(o, [0, 1., 0])
                    for c in (root, tip):
                        c[2] = c[2]
                    base = [root + t * w, root + o * w * .75, root - t * w, root - o * w * .75]
                    n0 = len(V) * 5
                    v = np.array(base + [tip]) * [1, 1, sd]
                    f = np.array([(a, (a + 1) % 4, 4) for a in range(4)])
                    c = v.mean(0)
                    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
                    f = np.where(((fn * (v[f].mean(1) - c)).sum(1) < 0)[:, None], f[:, ::-1], f)
                    n = v - (root + (tip - root) * .1) * [1, 1, sd]; n[4] = (tip - root) * [1, 1, sd]
                    V.append(v); Fc.append(f + n0); N.append(n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9))
                    U.append([(.006 + .004 * a, .002) for a in range(4)] + [(.012, .0185)])
        if not V:
            return NGeo(np.zeros((0, 3)), np.zeros((0, 3), int), np.zeros((0, 3, 2)), None, 1, np.zeros((0, 3)))
        V, Fc, N, U = np.concatenate(V), np.concatenate(Fc), np.concatenate(N), np.concatenate(U)
        rig = np.zeros((len(V), 4)); rig[:, 0] = np.clip(.5 - V[:, 0], 0, 1)
        return NGeo(V, Fc, uvmap(U)[Fc], rig, 1, N)


R0, T0 = along(b, .098, .040, [(0, .004, .010), (.10, .014, .046), (.22, .022, .056), (.45, .028, .042), (.70, .028, .024), (.90, .024, .010), (1, .010, .004)], inset=.005)
R, T = along(b, -.128, -.206, [(0, .008, .010), (.10, .026, .042), (.20, .046, .066), (.27, .054, .064), (.42, .046, .038), (.62, .040, .023), (.82, .042, .017), (.93, .050, .018), (1, .024, .006)], inset=.005)
R2, T2 = along(b, -.142, -.212, [(0, .008, .010), (.10, .026, .040), (.21, .046, .060), (.29, .052, .056), (.44, .045, .034), (.64, .040, .021), (.83, .042, .016), (.93, .050, .017), (1, .024, .006)], up=False, inset=.005)
F.fins = [
    Fin('dorsal1', 3, R0, T0, sp=[.02, .22, .45, .68, .90], notch=[(0, .18), (1, .22)], bend=.06, th=.0020, wave=(.002, 1.1, .3), n=((15, 3), (6, 2), (3, 2)), sig=.008),
    Fin('dorsal', 3, R, T, sp=[.012], sr=np.linspace(.08, .98, 9), bend=.10, th=.0020, wave=(.003, 1.2, .5), n=((15, 4), (7, 2), (4, 2)), sig=.008),
    Fin('anal', 4, R2, T2, sp=[.012], sr=np.linspace(.08, .98, 9), bend=-.10, th=.0020, wave=(.003, 1.2, 1.4), n=((14, 4), (6, 2), (4, 2)), sig=.008),
    Fin('caudal', 5, [(0, -.322, .0262), (.10, -.338, .0215), (.5, -.352, 0), (.90, -.338, -.0210), (1, -.322, -.0258)],
        [(0, -.360, .036), (.035, -.402, .058), (.075, -.462, .086), (.105, -.494, .099), (.14, -.488, .090), (.24, -.454, .056), (.37, -.426, .022), (.45, -.419, .008), (.5, -.421, .000), (.55, -.419, -.008), (.63, -.426, -.022), (.76, -.455, -.055), (.865, -.492, -.088), (.90, -.500, -.098), (.93, -.462, -.084), (.965, -.402, -.057), (1, -.360, -.035)],
        sr=np.linspace(.04, .96, 17), th=.0030, wave=(.005, .8, .5), n=((25, 5), (11, 2), (8, 2)), split=(.30, .60), sig=.006),
    Fin('pectoral', 1, [(0, 0, .0085), (.5, 0, .0005), (1, 0, -.0075)],
        [(0, .078, .012), (.10, .086, .006), (.26, .078, -.003), (.48, .060, -.011), (.70, .042, -.015), (.87, .027, -.014), (1, .012, -.010)],
        sr=np.linspace(.02, .98, 13), th=.0018, wave=(.002, 1.0, .5), frame=((.214, -.0130, .04), (-.88, -.10, .42), (.14, 1, .05)), cup=1.6, n=((9, 3), (5, 2), (3, 2)), split=(.30, .60), sig=.008),
    Fin('pelvic', 6, [(0, 0, .0060), (1, 0, -.0055)],
        [(0, .050, .010), (.14, .058, .005), (.36, .050, -.004), (.68, .032, -.011), (1, .011, -.008)],
        sp=[.02], sr=np.linspace(.15, .97, 5), th=.0020, wave=(.002, .8, 0), frame=((.118, float(b.bot(.118)) + .010, .010), (-.88, -.40, .20), (.42, -.78, .34)), cup=.4, n=((7, 3), (4, 2), (3, 2)), sig=.008),
    Teeth(),
]


def chevron(x, y, P):
    """人字纹：尖端在侧线、朝前，上臂长、下臂短，间距和粗细随处不一。返回遮罩。"""
    n1, n2 = noise(P, .050, 11), noise(P, .014, 12)
    d = y - LINE(x) + .002
    s_ = (.202 - x + .0022 * n1 - np.where(d > 0, .62 * d, -.80 * d) + .10 * np.clip(d, 0, 1) ** 1.2) / .0258
    i = np.round(s_)
    h = np.sin(i * 12.99) * 43758.5453
    h = h - np.floor(h)
    off = np.abs(s_ - i + .10 * (h - .5)) * .0258
    w = (.0050 + .0014 * (h - .5)) * mix(1., .50, smoothstep(.0, -.026, d)) * (1 + .18 * n2)
    low = -.020 - .014 * h
    h2 = np.sin(i * 78.23) * 9631.77; h2 = h2 - np.floor(h2)
    fade = (.72 + .28 * h2) * mix(1., .74, smoothstep(.0, .5, noise(P, .030, 13)))
    return smoothstep(w + .0024, w - .0018, off) * smoothstep(low - .008, low + .008, d) * (i >= 0) * (i <= 20) * fade


def paint_body(f):
    x, y, P = f.x, f.y, f.P
    n1, n2, n3 = noise(P, .05, 5), noise(P, .16, 6), noise(P, .008, 7)
    sc = scales(f.a, f.b, h=.5, jit=.12, seed=28)
    hd = smoothstep(-.003, .008, f.dg)
    top, bot = b.top(x), b.bot(x)
    t = (y - bot) / np.maximum(top - bot, 1e-4) + .022 * n1 + .010 * (sc.id - .5) * (1 - hd)
    c = ramp(t, [(.0, '#eff0ee'), (.25, '#e2e6e6'), (.48, '#cbd4d6'), (.64, '#a4b2b6'), (.78, '#6f8186'), (.90, '#4b5c62'), (1., '#38474d')])
    fl = smoothstep(.85, .65, t)
    c = silver(f, c, sc, fl * (1 - .5 * hd), plate=.13, streak=.13, tint=.40, seed=68)
    k = chevron(x, y, P) * (1 - hd) * smoothstep(-.352, -.335, x)
    c = over(c, '#3a464b', k * mix(.84, .66, smoothstep(.55, .25, t)) * (.88 + .25 * (sc.id - .5)))
    # 头：头顶暗橄榄灰，颊银，颌缘暗
    h = ramp(t + .02 * n1, [(.0, '#ecece8'), (.35, '#dadddb'), (.55, '#bcc4c3'), (.70, '#8a9797'), (.82, '#586668'), (1., '#3c484b')])
    c = over(c, h, .95 * hd)
    c = over(c, '#f3f3ee', .40 * hd * smoothstep(.0, .5, noise(P * [.45, 1, 1], .020, 15)) * smoothstep(.65, .45, t))
    c = over(c, '#aeb08f', .25 * hd * smoothstep(.0, .6, noise(P, .035, 16)) * bell(t - .58, .16))
    c = over(c, '#4b585a', .55 * smoothstep(.455, .497, x) + .35 * smoothstep(.40, .46, x) * f.up * smoothstep(.0105, .004, f.dm))
    c = over(c, '#667274', .40 * bell(f.de - 1.22, .14))
    c = over(c, '#555c58', .88 * smoothstep(-.318, -.343, x + .004 * n1))
    c, rough, hh = F.skin(f, c, sc=sc, seed=28, edge=.10, vary=.03, lift=.00036, bare=(.30, .35), head=.25, nose=NOSE, line=LINE, linek=.45, lip=('#7d8988', .55), gape='#5a3032', gill=.55, belly=.04, grain=.00012, rough=.33, socket=.40)
    # 吻侧与下颌的长纹
    st = noise(P * [.12, 1, 1], .0028, 33) * smoothstep(.36, .42, x)
    c, hh = lum(c, 1 + .06 * st), hh + .00010 * st
    return c, rough - .07 * fl * (1 - hd) + .05 * smoothstep(.75, .95, t), hh


def paint_fin(g):
    x, y, r, e = g.x, g.y, g.r, g.e
    n = noise(g.P, .014, 31)
    if g.name == 'teeth':
        c = mix(rgb('#cdbfa2'), rgb('#f6f3e8'), smoothstep(.10, .50, r)[:, None])
        return c, .22, 0 * x
    if g.name == 'dorsal1':
        c = mix(rgb('#8b9592'), rgb('#5c6665'), smoothstep(.2, .9, r + .1 * n)[:, None])
        return F.web(g, c, dark=.84, light=.26, spine='#c9cec8', sk=.5, root=.2)
    if g.name == 'dorsal':
        c = mix(rgb('#5f6a6a'), rgb('#2f383a'), smoothstep(.05, .7, r + .12 * n)[:, None])
        c = over(c, '#c9d0cd', .45 * smoothstep(.94, .985, e) * smoothstep(.20, .30, g.s))
    elif g.name == 'anal':
        c = mix(rgb('#a9b0aa'), rgb('#59625f'), smoothstep(.1, .8, r + .1 * n)[:, None])
        c = over(c, '#eceeea', .80 * smoothstep(.12, .04, g.s) + .35 * smoothstep(.94, .985, e))
    elif g.name == 'caudal':
        c = mix(rgb('#606660'), rgb('#363d3d'), smoothstep(.05, .7, r + .12 * n)[:, None])
        side = np.minimum(g.s, 1 - g.s)
        c = over(c, '#8a8b68', .45 * bell(side - .30, .13) * smoothstep(.85, .4, r))
        c = over(c, '#1b2022', .70 * smoothstep(.84, .97, e) + .40 * smoothstep(.08, .02, side))
    elif g.name == 'pectoral':
        c = mix(rgb('#8f9891'), rgb('#bcc3bb'), smoothstep(.1, .7, r)[:, None])
        c = over(c, '#4a5453', .45 * smoothstep(.14, .03, g.s))
    else:
        c = mix(rgb('#dfe2de'), rgb('#f0f1ee'), smoothstep(.1, .7, r)[:, None])
    return F.web(g, c, dark=.86, light=.24, root=.14, rough=.42)


def paint_eye(g):
    c, r, h = iris(g, '#ddd6b0', '#9a9a86', ring='#f5f0cf', limb='#121617', pupil=.50, glow=.75, top=.35)
    return over(c, '#4d5a5b', .60 * smoothstep(.35, .75, g.y) * smoothstep(.56, .66, g.r)), r, h


VIEWS_ = ((14, 8, .82), (180, 4, .82), (62, 8, 6, (.41, -.005, 0)), (90, 2, 7, (.44, -.005, 0)), (0, 84, .82), (6, 4, 4.6, (.40, -.005, 0)))

if __name__ == '__main__':
    F.run(paint_body, paint_fin, paint_eye, views=VIEWS_, speed=1.1)
