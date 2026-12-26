"""青星九棘鲈（珊瑚石斑，Cephalopholis miniata），全长 0.38 m。
要点：粗壮长卵形、体高约全长 0.30；口大而斜，上颌骨板越过眼后，下颌突出；九根硬棘接圆软鳍，尾圆形；朱红底密布镶黑边的小亮蓝斑，胸鳍橙黄无斑。"""
from _oddfish import *

L = .38
b = Body(
    top=[(-.32, .055), (-.28, .056), (-.22, .066), (-.12, .104), (0, .140), (.10, .155), (.18, .152), (.26, .133), (.33, .106), (.385, .081), (.43, .058), (.46, .040), (.485, .023), (.50, .010)],
    bot=[(-.32, -.053), (-.28, -.054), (-.22, -.062), (-.15, -.086), (-.07, -.116), (.04, -.138), (.14, -.146), (.22, -.143), (.30, -.130), (.37, -.111), (.42, -.093), (.46, -.073), (.485, -.056), (.50, -.042)],
    mid=[(-.32, .0), (.10, .0), (.21, -.008), (.285, -.045), (.330, -.066), (.365, -.060), (.42, -.040), (.46, -.024), (.50, -.013)],
    wid=[(-.32, .0035), (-.305, .0125), (-.27, .0225), (-.20, .036), (-.10, .054), (.04, .071), (.16, .079), (.25, .079), (.33, .070), (.39, .058), (.44, .046), (.475, .035), (.50, .026)],
    tail=-.32, cap=.028, p=(2.15, 2.25), q=([(-.32, 1.9), (.1, 1.75), (.3, 1.85), (.42, 2.1), (.5, 2.2)], [(-.32, 1.9), (0, 1.9), (.25, 2.0), (.5, 2.2)]), jaw=.009)

F = Fish('fish_grouper', L, b)
F.eye(.362, .060, .0258, tilt=.42, reach=1.65, rim=.09)
F.jaws(corner=.338, lip=(.0105, .0125), lift=(.0030, .0050), gap=.0050, deep=.050, side=.008, taper=.60)
F.gillcover([(.268, .094), (.216, .076), (.176, .050), (.159, .024), (.176, -.006), (.192, -.046), (.226, -.088), (.292, -.120)], h=.0050,
            pre=[(.288, .058), (.272, .030), (.264, -.010), (.270, -.050), (.292, -.082), (.340, -.098)], ph=.0030)
F.scale = dict(size=.0100, h=.52, k=.45, warp=.004)
NOSE = [(.420, .053, .0034), (.408, .060, .0036)]
# 上颌骨板：贴着口裂上缘，向后加宽，后端圆钝
MAXILLA = [(.455, -.012), (.420, -.020), (.380, -.031), (.345, -.036), (.318, -.040), (.311, -.054), (.318, -.070), (.335, -.073), (.362, -.063), (.405, -.047), (.450, -.029)]
SPINES = [((.183, .046), (.160, .043)), ((.178, .027), (.150, .023)), ((.186, .006), (.166, .001))]


def sculpt(f):
    d = polysd(f.x, f.y, MAXILLA)
    h = .0030 * smoothstep(.0022, -.0045, d) - .0016 * bell(d - .0045, .0035)
    # 鳃盖后角三根扁棘
    for p, q in SPINES:
        e, t = polyline(f.x, f.y, [p, q], False)
        h = h + .0016 * bell(e, .0024) * smoothstep(1.02, .85, t)
    # 额部两条浅棱、眼前凹
    h = h + .0016 * bell(np.abs(f.z) - .018, .007) * bell(f.x - .385, .05) * (f.y > .03)
    return h


F.sculpt = sculpt

R, T = along(b, .196, -.236, [(0, .004, .012), (.045, .012, .036), (.12, .024, .058), (.22, .032, .064), (.36, .036, .061), (.49, .038, .062), (.56, .040, .076), (.68, .048, .092), (.80, .060, .095), (.90, .068, .080), (.965, .056, .046), (1, .022, .012)])
R2, T2 = along(b, -.080, -.234, [(0, .008, .014), (.08, .020, .034), (.22, .038, .062), (.42, .052, .088), (.62, .064, .094), (.80, .068, .078), (.93, .054, .044), (1, .018, .012)], up=False)
F.fins = [
    Fin('dorsal', 3, R, T, sp=np.linspace(.014, .50, 9), sr=np.linspace(.545, .985, 15), notch=[(0, .30), (.25, .24), (.50, .10)], bend=.20, th=.0050, wave=(.007, 1.8, .3), n=((46, 6), (17, 3), (8, 2)), split=(.45, .74)),
    Fin('anal', 4, R2, T2, sp=[.016, .10, .20], sr=np.linspace(.28, .98, 9), notch=.14, bend=-.20, th=.0050, wave=(.005, 1.2, 1.2), n=((26, 6), (10, 3), (5, 2)), split=(.45, .74)),
    Fin('caudal', 5, [(0, -.284, .054), (.10, -.302, .048), (.5, -.324, 0), (.90, -.302, -.046), (1, -.284, -.052)],
        [(0, -.338, .074), (.05, -.384, .098), (.12, -.430, .108), (.22, -.468, .092), (.35, -.491, .054), (.5, -.499, .000), (.65, -.491, -.054), (.78, -.468, -.091), (.88, -.430, -.107), (.95, -.384, -.097), (1, -.338, -.073)],
        sr=np.linspace(.035, .965, 17), th=.0056, wave=(.008, .8, .6), n=((34, 7), (14, 3), (7, 2)), split=(.34, .64), sig=.010),
    Fin('pectoral', 1, [(0, 0, .030), (.5, 0, .002), (1, 0, -.028)],
        [(0, .118, .068), (.10, .160, .064), (.25, .190, .040), (.42, .198, .006), (.60, .180, -.032), (.77, .138, -.058), (.90, .088, -.062), (1, .044, -.048)],
        sr=np.linspace(.02, .98, 17), th=.0046, wave=(.007, 1.2, .5), frame=((.172, -.034, .08), (-.80, -.06, .56), (.10, 1, .05)), cup=1.1, n=((24, 6), (10, 3), (5, 2)), split=(.42, .70)),
    Fin('pelvic', 6, [(0, 0, .015), (1, 0, -.015)],
        [(0, .104, .032), (.12, .134, .024), (.32, .142, .004), (.62, .108, -.022), (.85, .060, -.030), (1, .026, -.022)],
        sp=[.02], sr=np.linspace(.17, .97, 5), th=.0056, wave=(.003, .8, 0), frame=((.160, float(b.bot(.160)) + .026, .015), (-.82, -.50, .24), (.52, -.70, .38)), cup=.3, n=((15, 6), (6, 3), (3, 2)), split=(.42, .70)),
]

RED, DARK, WARM = rgb('#cf3a17'), rgb('#96210f'), rgb('#e2683a')
CORE, HALO, RIMC = rgb('#4fc3f7'), rgb('#1f6fd0'), rgb('#2a0f1c')


def dotted(c, q, i, id_, mask=1.):
    """蓝斑：亮芯、深蓝外圈、近黑镶边。"""
    m = mask * np.ones(len(q))
    c = over(c, RIMC, .80 * smoothstep(1.62, 1.22, q) * m)
    c = over(c, HALO, smoothstep(1.12, .92, q) * m)
    return over(c, mix(CORE, rgb('#8fdcfb'), (.6 * id_[i])[:, None]), .96 * smoothstep(.92, .62, q) * m)


def coat(x, y, P, n1, n2, n3):
    """底色：背深腹橙，几道若隐若现的斜暗斑。"""
    c = mix(RED, DARK, smoothstep(.02, .15, y + .025 * n2)[:, None])
    c = over(c, WARM, .75 * smoothstep(-.015, -.120, y + .020 * n1))
    c = over(c, '#dd5526', .45 * smoothstep(.15, .34, x) * smoothstep(.05, -.04, y))
    s = x + .32 * y
    blot = np.maximum.reduce([bell(s - a, .024) for a in (-.255, -.155, -.050, .062, .170)])
    c = lum(c, 1 - .20 * blot * smoothstep(-.09, .03, y + .02 * n1) + .10 * n1 + .05 * n3)
    return over(c, '#c4442a', .25 * smoothstep(.2, .7, n2))


def paint_body(f):
    x, y, P = f.x, f.y, f.P
    n1, n2, n3 = noise(P, .045, 3), noise(P, .15, 4), noise(P, .010, 5)
    sc = scales(f.a, f.b, h=.52, jit=.14, seed=6)
    c = coat(x, y, P, n1, n2, n3)
    # 眼下、吻侧偏橙；眼周深色辐射纹
    c = over(c, '#8d2212', .30 * smoothstep(2.6, 1.1, f.de) * (.5 + .5 * np.cos(np.arctan2(f.ey, f.ex) * 5 + .6)))
    H = F.hiB.P0
    gap = .0225 - .0050 * smoothstep(.12, .30, H[:, 0]) - .003 * smoothstep(-.14, -.28, H[:, 0])
    C, id_ = scatter(H, gap, 11)
    rad = (.0045 - .0008 * smoothstep(.15, .30, C[:, 0])) * (.66 + .62 * id_)
    q, i = spots(P, C, rad, .0014, .009)
    lipw = np.where(f.up, F.mouth.lip[0], F.mouth.lip[1]) * mix(.6, 1, f.mu)
    lips = smoothstep(1.15, 1.55, f.dm / lipw)
    c = dotted(c, q, i, id_, smoothstep(1.18, 1.32, f.de) * lips * mix(1, .45, smoothstep(-.115, -.140, y)))
    # 细碎色素点、逐鳞深浅，免得大片死平
    c = lum(c, 1 - .16 * smoothstep(.25, .75, fbm(P, .006, 15, 2)) * (q > 1.5))
    c, rough, h = F.skin(f, c, sc=sc, edge=.15, vary=.12, lift=.0007, bare=(.33, .40), head=.7, nose=NOSE, line=lambda q: .70 * b.top(q) + .012, linek=.8,
                         lip=('#c9502c', .70), gape='#4a150e', gill=.60, belly=.12, grain=.00045, rough=.44)
    d = polysd(x, y, MAXILLA)
    c = lum(c, 1 - .32 * bell(d - .0020, .0024) * (f.dm > .010))
    # 唇上横向细皱
    k = smoothstep(1.2, .8, f.dm / lipw) * smoothstep(.0, .1, f.mu)
    w = noise(np.stack([f.mu * 60, f.dm * 120, 0 * x], 1), 1., 17)
    return lum(c, 1 + .10 * k * w), rough - .03 * smoothstep(1.1, .8, q), h + .0004 * k * w


FINDOT = {}


def paint_fin(g):
    x, y, r, e, s = g.x, g.y, g.r, g.e, g.s
    n = noise(g.P, .02, 31)
    if g.name == 'pectoral':
        c = mix(rgb('#c8421a'), rgb('#ef9a45'), smoothstep(.02, .55, r + .1 * n)[:, None])
        c = over(c, '#f4b765', .5 * smoothstep(.75, 1, e))
        return F.web(g, c, dark=.84, light=.24, root=.12, skinc=('#cf3f19', .06))
    if g.name == 'pelvic':
        c = mix(rgb('#cc3f1a'), rgb('#e27338'), smoothstep(.1, .8, r)[:, None])
        c = over(c, '#2f7fd6', .9 * smoothstep(.055, .025, s) * smoothstep(.1, .3, r))
        c = over(c, '#31131c', .55 * smoothstep(.93, .985, e))
        return F.web(g, c, dark=.84, light=.24, root=.15)
    n2 = noise(g.P, .10, 32)
    c = mix(RED, rgb('#a32611'), smoothstep(-.2, .8, n2 + .5 * r)[:, None])
    c = over(c, '#df6230', .35 * smoothstep(.3, .9, r))
    q = g.fin.d
    W = np.stack([q[3][..., 0], q[3][..., 1], 0 * q[0]], -1)[4:-4, 2:-1].reshape(-1, 3)
    C, id_ = scatter(W, .0215, 20 + len(g.name))
    k, i = spots(np.stack([x, y, 0 * x], 1), C, .0041 * (.66 + .62 * id_), .0012, .009)
    soft = smoothstep(.50, .56, s) if g.name == 'dorsal' else np.ones(len(x)) * (smoothstep(.2, .3, s) if g.name == 'anal' else 1)
    rimw = smoothstep(.905, .93, e) * soft
    c = dotted(c, k, i, id_, (1 - rimw) * smoothstep(.99, .95, e))
    # 软鳍外缘：黑褐带加细蓝边；硬棘膜尖橙红
    c = over(c, '#3a1016', .75 * smoothstep(.895, .925, e) * soft)
    c = over(c, '#59b9ee', .9 * smoothstep(.972, .985, e) * soft)
    c = over(c, '#f08a3c', .7 * smoothstep(.86, .97, e) * (1 - soft))
    return F.web(g, c, dark=.86, light=.20, spine='#e8804e', sk=.45, root=.22)


def paint_eye(g):
    c, r, h = iris(g, '#d8742c', '#8c2c14', ring='#f3c264', limb='#1a0807', pupil=.52, glow=.8, top=.35)
    k = smoothstep(.62, .70, g.r) * smoothstep(.95, .90, g.r)
    return over(c, '#4a1a12', .45 * k * smoothstep(.2, .9, np.cos(g.a * 6 + .4))), r, h


if __name__ == '__main__':
    F.run(paint_body, paint_fin, paint_eye, speed=.35)
