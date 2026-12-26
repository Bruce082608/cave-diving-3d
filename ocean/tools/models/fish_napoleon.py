"""苏眉（隆头鹦鲷，Cheilinus undulatus）成年雄鱼，全长 1.35 m。
要点：体高厚重、体高约全长 0.37；额头高高隆起探到吻的上方；厚肉唇外翻；眼小而突，眼后两条黑线；头部蓝绿底密布橙黄迷宫纹；
体鳞极大（一列约 24 片），每片一道深色竖纹；背、臀鳍后端拖成尖角，尾圆形镶黄边。"""
from _oddfish import *

L = 1.35
b = Body(
    top=[(-.31, .062), (-.27, .064), (-.21, .078), (-.12, .117), (0, .160), (.10, .183), (.18, .194), (.25, .202), (.31, .205), (.355, .198), (.390, .181), (.415, .157), (.435, .126), (.452, .090), (.467, .060), (.483, .038), (.50, .018)],
    bot=[(-.31, -.060), (-.27, -.062), (-.21, -.074), (-.12, -.110), (0, -.150), (.10, -.170), (.20, -.170), (.30, -.152), (.37, -.125), (.42, -.099), (.455, -.077), (.48, -.060), (.50, -.046)],
    mid=[(-.31, .0), (.1, .0), (.30, -.006), (.42, -.018), (.465, -.020), (.50, -.014)],
    wid=[(-.31, .004), (-.295, .0145), (-.26, .027), (-.19, .046), (-.08, .070), (.05, .089), (.18, .097), (.28, .095), (.36, .083), (.42, .067), (.455, .055), (.48, .045), (.50, .035)],
    tail=-.31, cap=.030, p=([(-.31, 2.2), (.15, 2.2), (.36, 2.15), (.44, 2.3), (.5, 2.3)], 2.3), q=([(-.31, 1.9), (.1, 1.85), (.3, 1.95), (.42, 2.0), (.5, 2.2)], [(-.31, 1.9), (0, 1.9), (.25, 2.05), (.5, 2.2)]), jaw=.004)

F = Fish('fish_napoleon', L, b, hi=(560, 300))
F.budget = (14000, 2800, 500)
F.eye(.352, .044, .0150, tilt=.40, reach=2.7, rim=.16, lid=.32, up=.10)
F.jaws(corner=.428, lip=(.0200, .0200), lift=(.0095, .0100), gap=.0038, deep=.036, side=.010, taper=.55, crease=.42)
F.gillcover([(.268, .108), (.216, .072), (.186, .024), (.183, -.024), (.202, -.078), (.250, -.126), (.312, -.150)], h=.0060,
            pre=[(.312, .028), (.296, -.006), (.296, -.046), (.318, -.084), (.366, -.104)], ph=.0024)
F.scale = dict(size=.0315, h=.50, k=.45, warp=.004)
F.dens = lambda x: 1 + 1.7 * smoothstep(.1, .22, x) + 2.2 * bell(x - .352, .026)
F.focus = lambda x: 1 + .75 * smoothstep(.12, .34, x)
F.weight = lambda f: 1 + 4 * smoothstep(.16, .3, f.x) + 5 * smoothstep(.38, .47, f.x)
NOSE = [(.420, .044, .0032), (.410, .052, .0026)]


def sculpt(f):
    x, y = f.x, f.y
    # 额隆：前缘再往前上方鼓出，眼前下方收一点，唇后有褶
    h = .020 * bell(x - .400, .052) * bell(y - .150, .052) - .0065 * bell(np.hypot((x - .425) * 1.0, (y - .050) * .9), .030)
    h = h + .0040 * bell(np.hypot(x - .33, (y + .055) * .8), .050)
    k = f.dm / np.where(f.up, .0200, .0200)
    return h - .0022 * bell(k - 1.75, .22) * smoothstep(.1, .5, f.mu)


F.sculpt = sculpt

R, T = along(b, .205, -.232, [(0, .006, .014), (.06, .018, .032), (.16, .026, .042), (.30, .032, .048), (.46, .038, .052), (.58, .048, .062), (.70, .066, .080), (.80, .090, .096), (.865, .116, .106), (.905, .126, .098), (.945, .088, .062), (1, .020, .014)], inset=.012)
R2, T2 = along(b, -.060, -.228, [(0, .008, .016), (.10, .020, .034), (.25, .034, .050), (.45, .054, .066), (.62, .080, .086), (.74, .108, .104), (.81, .120, .104), (.88, .092, .074), (1, .018, .014)], up=False, inset=.012)
F.fins = [
    Fin('dorsal', 3, R, T, sp=np.linspace(.012, .50, 9), sr=np.linspace(.55, .985, 10), notch=[(0, .10), (.5, .04)], bend=.16, th=.0052, wave=(.008, 1.6, .3), n=((52, 6), (18, 3), (9, 2)), split=(.34, .62)),
    Fin('anal', 4, R2, T2, sp=[.016, .10, .20], sr=np.linspace(.29, .98, 8), notch=.05, bend=-.16, th=.0052, wave=(.006, 1.1, 1.2), n=((30, 6), (11, 3), (6, 2)), split=(.34, .62)),
    Fin('caudal', 5, [(0, -.272, .062), (.10, -.290, .055), (.5, -.314, 0), (.90, -.290, -.053), (1, -.272, -.060)],
        [(0, -.330, .083), (.05, -.386, .108), (.11, -.440, .122), (.17, -.468, .114), (.28, -.488, .080), (.40, -.498, .036), (.5, -.500, .000), (.60, -.498, -.036), (.72, -.488, -.079), (.83, -.468, -.113), (.89, -.440, -.121), (.95, -.386, -.107), (1, -.330, -.082)],
        sr=np.linspace(.035, .965, 13), th=.0060, wave=(.009, .8, .6), n=((36, 7), (15, 3), (8, 2)), split=(.22, .50), sig=.008),
    Fin('pectoral', 1, [(0, 0, .030), (.5, 0, .002), (1, 0, -.028)],
        [(0, .124, .072), (.08, .150, .070), (.22, .166, .046), (.40, .164, .010), (.60, .140, -.028), (.78, .100, -.052), (.90, .066, -.054), (1, .036, -.044)],
        sr=np.linspace(.02, .98, 12), th=.0050, wave=(.007, 1.1, .5), frame=((.182, -.030, .09), (-.80, -.04, .54), (.16, 1, .05)), cup=1.2, n=((26, 6), (10, 3), (5, 2)), split=(.26, .54)),
    Fin('pelvic', 6, [(0, 0, .016), (1, 0, -.015)],
        [(0, .140, .022), (.09, .172, .010), (.20, .160, -.004), (.42, .112, -.020), (.72, .064, -.028), (1, .026, -.020)],
        sp=[.02], sr=np.linspace(.15, .97, 5), th=.0058, wave=(.003, .8, 0), frame=((.158, float(b.bot(.158)) + .030, .016), (-.86, -.42, .20), (.45, -.78, .38)), cup=.3, n=((16, 6), (7, 3), (3, 2)), split=(.30, .58)),
]


# 犬齿：上下颌正中各一对，露出唇缝
def tooth(x, y0, y1, z, r):
    def make(k):
        if k:
            return Geo(np.zeros((0, 3)), np.zeros((0, 3), int))
        out = []
        for sg in (1, -1):
            t = np.linspace(0, 1, 4)
            g = tube(np.stack([x + .0030 * t ** 2, mix(y0, y1, t), sg * (z + .0006 * t)], 1), r * np.array([1, .97, .78, .22]), 6, cap=True)
            fn = np.cross(g.v[g.f[:, 1]] - g.v[g.f[:, 0]], g.v[g.f[:, 2]] - g.v[g.f[:, 0]])
            g.f = g.f[np.linalg.norm(fn, axis=1) > 1e-11]
            n = Geo(g.v, g.f).normals()
            rig = np.zeros((len(g.v), 4)); rig[:, 0] = np.clip(.5 - g.v[:, 0], 0, 1)
            uv = np.repeat(F.uvmap[-1](np.array([[F.eyebox[2][0] * .5, F.eyebox[2][1] * 1.0]]) * [1, 1.045]), len(g.v), 0)
            out.append(NGeo(g.v, g.f, uv[g.f], rig, 3, n))
        return weave(*out)
    return make


HEAD, BODY, BACK, BELLY, LINE = rgb('#3d8391'), rgb('#6f9a72'), rgb('#4b6b4c'), rgb('#a9bf9f'), rgb('#c39a56')
INK = rgb('#0d1213')
STREAK = [([(.341, .050), (.318, .052), (.292, .051), (.264, .053), (.236, .051)], .0027), ([(.341, .038), (.318, .035), (.292, .031), (.264, .029), (.238, .024)], .0027),
          ([(.364, .043), (.380, .037), (.396, .029), (.410, .020)], .0017), ([(.360, .034), (.374, .026), (.388, .017), (.402, .008)], .0017)]


def face():
    """头部迷宫纹：以眼为心放射，直接在曲面上生成，越靠鳃盖越碎成点。"""
    H = F.hiB.P0
    H = H[H[:, 0] > .13]
    e = F.eyes
    g = lambda C: 1.5 * np.sin(np.arctan2(C[:, 1] - e.y, C[:, 0] - e.x) * 46 + 80 * np.hypot(C[:, 0] - e.x, C[:, 1] - e.y) + 25 * noise(C, .10, 3))
    q = lambda C: -.10 - .30 * smoothstep(.30, .20, C[:, 0]) + .22 * noise(C, .05, 8)
    return Maze(H, .0104, g, q, seed=4, mess=1.1)


FACE = []


def paint_body(f):
    x, y, P = f.x, f.y, f.P
    n1, n2, n3 = noise(P, .05, 3), noise(P, .16, 4), noise(P, .012, 5)
    sc = scales(f.a, f.b, h=.50, ra=.95, rb=.60, jit=.08, seed=6)
    hd = smoothstep(-.010, .030, f.dg + .010 * n1)
    nape = smoothstep(.17, .30, x - .25 * np.maximum(y - .06, 0) + .02 * n1) * smoothstep(.02, .09, y)
    head = np.maximum(hd, nape)
    # 身体：背橄榄绿、侧蓝绿、腹浅；五道宽而淡的暗横带
    c = mix(BODY, BACK, smoothstep(.02, .17, y + .03 * n2)[:, None])
    c = over(c, BELLY, .8 * smoothstep(-.05, -.155, y + .02 * n1))
    c = over(c, '#3f8d96', .42 * smoothstep(-.1, .7, n2))
    s = x + .10 * y + .008 * n1
    bars = np.maximum.reduce([bell(s - a, .024) for a in (-.262, -.170, -.076, .020, .112)])
    c = lum(c, 1 - .30 * bars * smoothstep(-.14, -.04, y) + .07 * n1)
    # 每片大鳞：中央一道深色竖纹，后缘浅
    body = (1 - head)
    u = sc.u + .10 * sc.w ** 2 + .12 * noise(P, .012, 12)
    dash = body * bell(u - .48 - .10 * (sc.id - .5), .085) * smoothstep(.80, .55, np.abs(sc.w)) * smoothstep(.08, .16, sc.e)
    c = over(c, '#16302a', dash * .97 * (.72 + .5 * (sc.id - .3)) * mix(.45, 1, smoothstep(-.15, -.05, y)))
    c = over(c, '#54895f', body * .35 * bell(u - .74, .10))
    c = over(c, '#b4c79c', body * .30 * smoothstep(.24, .08, sc.e))
    c = over(c, '#c8b25a', body * .20 * bell(u + .05, .14) * smoothstep(.6, .1, np.abs(sc.w)))
    # 头：蓝绿底，橙黄迷宫细纹
    if not FACE:
        FACE.append(face())
    m = FACE[0](P + .0012 * np.stack([noise(P, .016, 21), noise(P, .016, 22), 0 * x], 1)) + .10 * n3
    h = mix(HEAD, rgb('#418678'), smoothstep(-.4, .6, n2)[:, None])
    h = over(h, '#4aa58f', .55 * smoothstep(-.03, -.13, y))
    h = over(h, '#3f8f74', .45 * smoothstep(.12, .20, y) * smoothstep(.40, .26, x))
    h = lum(h, 1 + .06 * n1)
    wgt = smoothstep(.25, 1, head) * mix(1, .55, smoothstep(.30, .22, x)) * smoothstep(1.3, 1.7, f.de)
    h = over(h, '#1f6072', .45 * wgt * bell(m - .02, .28))
    h = over(h, mix(LINE, rgb('#b9b25c'), smoothstep(-.3, .6, n1)[:, None]), .86 * wgt * smoothstep(.08, .62, m) * (.78 + .35 * n1))
    c = mix(c, h, head[:, None])
    # 唇：灰绿，带细纹
    lw = np.where(f.up, F.mouth.lip[0], F.mouth.lip[1]) * mix(.55, 1, f.mu)
    k = smoothstep(1.15, .85, f.dm / lw) * smoothstep(0, .10, f.mu)
    w = noise(np.stack([f.mu * 46, f.dm * 70, 0 * x], 1), 1., 17)
    c = over(c, mix(rgb('#5b9a92'), rgb('#86ad93'), smoothstep(-.6, .6, w)[:, None]), .66 * k)
    # 眼后两条黑线、眼前两条细线
    for q, (pts, wd) in enumerate(STREAK):
        d, t = polyline(x + .0012 * n3, y + .0024 * n1, pts)
        a = wd * (1 + .25 * noise(P, .02, 40 + q)) * smoothstep(1.0, .72, t) * smoothstep(-.02, .06, t)
        c = over(c, INK, (.92 if q < 2 else .75) * smoothstep(.0011, -.0008, np.abs(d) - a) * (a > .0004) * (f.de > 1.0))
    c, rough, hh = F.skin(f, c, sc=sc, edge=.18, vary=.10, lift=.0018, bare=(.26, .33), head=.55, nose=NOSE, gape='#2c2320', gill=.5, belly=.12, grain=.00032, rough=.46,
                          line=lambda q: .60 * b.top(q) + .012, linek=.4)
    # 鳞面放射沟与环纹；额隆皮肤细皱
    hh += body * (.00022 * np.sin(np.arctan2(sc.w, sc.u + 1.2) * 70) + .00012 * np.sin(sc.e * 60)) * smoothstep(.1, .3, sc.e)
    hh += .0005 * head * fbm(P * [1, 1.6, 1], .018, 23, 3) + .00045 * k * w - .00018 * wgt * smoothstep(.10, .42, m)
    return lum(c, 1 + .08 * k * w), rough, hh


FMAZE = {}


def paint_fin(g):
    x, y, r, e, s = g.x, g.y, g.r, g.e, g.s
    n, n2 = noise(g.P, .02, 31), noise(g.P, .09, 32)
    if g.name == 'pectoral':
        c = mix(rgb('#5f957a'), rgb('#a5ab74'), smoothstep(.05, .75, r + .1 * n)[:, None])
        c = over(c, '#c98f4c', .35 * smoothstep(.55, 1, e))
        return F.web(g, c, dark=.84, light=.24, root=.2)
    if g.name == 'pelvic':
        c = mix(rgb('#5d9a86'), rgb('#8fae7c'), smoothstep(.1, .8, r + .1 * n2)[:, None])
        c = over(c, '#2d5f6b', .5 * smoothstep(.10, .03, s))
    elif g.name == 'caudal':
        c = mix(rgb('#46897a'), rgb('#3b8b92'), smoothstep(.1, .9, r)[:, None])
    else:
        c = mix(rgb('#4a8a78'), rgb('#3c8f98'), smoothstep(.1, .9, r + .1 * n2)[:, None])
    # 与鳍条交叉的细波纹
    if g.name not in FMAZE:
        q = g.fin.dense(420, 120)      # 点要比纹路密得多，否则成阶梯
        W = np.stack([q[3][..., 0], q[3][..., 1], 0 * q[0]], -1).reshape(-1, 3)
        A = np.stack([(q[2] * np.linalg.norm(q[4][:, -1:] - q[4][:, :1], axis=-1)), 0 * q[0]], -1).reshape(-1, 2)[:, 0]
        near = cKDTree(W)
        FMAZE[g.name] = Maze(W, .0125, lambda C: 1.8 * np.sin(A[near.query(C)[1]] / .0125 * tau + 2 * noise(C, .05, 5)), seed=9, mess=.7)
    m = FMAZE[g.name](np.stack([x, y, 0 * x], 1))
    m = m + .1 * n
    c = over(c, '#1f4f58', .42 * bell(m, .30))
    c = over(c, '#b5a062', .50 * smoothstep(.10, .50, m) * smoothstep(.02, .15, r))
    if g.name == 'caudal':
        c = over(c, '#1f3f47', .55 * bell(e - .930, .022))
        c = over(c, '#e3cf74', .90 * smoothstep(.955, .975, e))
    else:
        c = over(c, '#2f9fc0', .7 * smoothstep(.93, .97, e))
        c = over(c, '#1a2f38', .5 * smoothstep(.985, .998, e))
    return F.web(g, c, dark=.86, light=.20, root=.22, skinc=('#4a8a7a', .07))


def paint_eye(g):
    c, r, h = iris(g, '#c98a3a', '#3f7d74', ring='#e8c25a', limb='#0c1615', pupil=.42, glow=.8, top=.35, edge=(1.25, 1.75))
    k = smoothstep(.66, .74, g.r) * smoothstep(.95, .88, g.r)
    c = over(c, '#c98f45', .55 * k * smoothstep(.1, .8, np.cos(g.a * 14 + 2 * np.sin(g.a * 3))))
    # 眼图边缘留一条牙色，给犬齿用
    return over(c, '#d8cba6', (g.k >= 1) * 1.), np.where(g.k >= 1, .3, r), h


F.extra += [tooth(.4890, -.0050, -.0150, .0034, .0026), tooth(.4900, -.0290, -.0190, .0029, .0024)]

if __name__ == '__main__':
    F.run(paint_body, paint_fin, paint_eye, speed=.6)
