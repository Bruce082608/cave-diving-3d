"""主刺盖鱼（皇帝神仙鱼，Pomacanthus imperator）成鱼，全长 0.30 m。
要点：体高约半个体长；小口前突；眼带蓝边黑罩；鳃后黑斑；体侧斜升的黄蓝细纹会分叉；颊部一枚长棘；背鳍后角尖出。"""
from fishlib import *

L = .30
b = Body(
    top=[(-.33, .044), (-.30, .049), (-.26, .074), (-.18, .146), (-.05, .214), (.08, .238), (.18, .224), (.27, .184), (.34, .138), (.40, .091), (.44, .054), (.468, .024), (.485, .008), (.50, -.004)],
    bot=[(-.33, -.042), (-.30, -.047), (-.26, -.070), (-.18, -.148), (-.05, -.216), (.08, -.236), (.18, -.219), (.27, -.180), (.34, -.144), (.40, -.112), (.44, -.088), (.468, -.069), (.485, -.060), (.50, -.054)],
    mid=[(-.33, .0), (.1, .0), (.28, .004), (.36, -.004), (.43, -.020), (.47, -.030), (.50, -.032)],
    wid=[(-.33, .0035), (-.315, .0075), (-.29, .0145), (-.26, .020), (-.18, .037), (-.05, .060), (.10, .077), (.21, .080), (.30, .070), (.38, .052), (.44, .035), (.475, .0235), (.50, .019)],
    cap=.024, p=(2.1, 2.1), q=([(-.33, 1.7), (.1, 1.45), (.25, 1.6), (.35, 1.95), (.42, 2.15), (.5, 2.2)], [(-.33, 1.7), (0, 1.5), (.25, 1.7), (.40, 2.1), (.5, 2.2)]), jaw=.004)

F = Fish('fish_angel', L, b)
F.eye(.371, .056, .0265)
F.jaws(corner=.474, lip=(.0105, .0115), lift=(.0036, .0040), gap=.0022, deep=.018)
F.gillcover([(.292, .098), (.268, .060), (.253, .010), (.256, -.045), (.280, -.100), (.325, -.143)], h=.0052,
            pre=[(.325, .050), (.313, .005), (.309, -.040), (.318, -.076), (.345, -.098), (.385, -.096)], ph=.0024)
F.scale = dict(size=.0125, h=.52, k=.45)
NOSE = [(.420, .036, .0042), (.410, .043, .0034)]
SPINE = [(.340, -.076), (.316, -.0815), (.290, -.083), (.256, -.079)]
F.horn([(*p, h) for p, h in zip(SPINE, (-.004, .001, .003, .0075))], (.0050, .0052, .0036, .0006), flat=.75)


def sculpt(f):
    # 吻侧上颌骨片
    d, t = polyline(f.x, f.y, [(.466, -.012), (.457, -.034), (.450, -.054)])
    return .0018 * bell(d, .008)
F.sculpt = sculpt

T = lambda x: float(b.top(x))
B = lambda x: float(b.bot(x))
F.fins = [
    Fin('dorsal', 3, [(s, .222 - .506 * s, T(.222 - .506 * s) - .010) for s in np.linspace(0, 1, 15)],
        [(0, .200, .222), (.05, .165, .262), (.15, .100, .287), (.32, .012, .306), (.5, -.085, .309), (.66, -.180, .296), (.78, -.268, .272), (.855, -.338, .240), (.895, -.352, .205), (.93, -.337, .160), (.965, -.316, .108), (1, -.296, .056)],
        sp=np.linspace(.012, .50, 14), sr=np.linspace(.53, .985, 20), notch=[(0, .22), (.25, .13), (.5, .05)], bend=.22, th=.0042, wave=(.006, 1.7, .4), n=((60, 5), (18, 3), (8, 2))),
    Fin('anal', 4, [(s, .045 - .332 * s, B(.045 - .332 * s) + .010) for s in np.linspace(0, 1, 13)],
        [(0, .020, -.247), (.06, -.005, -.272), (.2, -.062, -.306), (.4, -.140, -.322), (.6, -.212, -.312), (.76, -.268, -.280), (.88, -.305, -.225), (.95, -.312, -.150), (1, -.296, -.056)],
        sp=np.linspace(.014, .16, 3), sr=np.linspace(.21, .985, 20), notch=.10, bend=-.22, th=.0042, wave=(.006, 1.5, 1.9), n=((36, 5), (13, 3), (6, 2))),
    Fin('caudal', 5, [(0, -.296, .047), (.12, -.312, .040), (.5, -.332, 0), (.88, -.312, -.040), (1, -.296, -.047)],
        [(0, -.345, .066), (.05, -.415, .102), (.10, -.462, .121), (.2, -.486, .098), (.35, -.497, .052), (.5, -.500, 0), (.65, -.497, -.050), (.8, -.487, -.095), (.90, -.464, -.118), (.95, -.417, -.100), (1, -.345, -.064)],
        sr=np.linspace(.04, .96, 17), th=.0046, wave=(.007, .8, .7), n=((30, 6), (13, 3), (6, 2)), split=(.30, .62)),
    Fin('pectoral', 1, [(0, -.004, .027), (.5, 0, .002), (1, -.002, -.025)],
        [(0, .108, .064), (.1, .131, .060), (.3, .143, .030), (.5, .137, -.004), (.7, .114, -.035), (.88, .076, -.052), (1, .036, -.046)],
        sr=np.linspace(.02, .98, 17), th=.0034, wave=(.004, 1.1, .5), frame=((.247, -.040, .072), (-.80, -.10, .58), (.10, 1, .05)), cup=1.1, n=((20, 5), (8, 2), (4, 2)), split=(.3, .6)),
    Fin('pelvic', 6, [(0, 0, .016), (1, 0, -.014)],
        [(0, .120, .030), (.10, .158, .020), (.18, .170, .010), (.35, .138, -.014), (.7, .080, -.034), (1, .028, -.026)],
        sp=[.02], sr=np.linspace(.12, .97, 6), th=.0040, wave=(.003, .8, 0), frame=((.200, B(.200) + .026, .010), (-.74, -.64, .20), (.60, -.62, .42)), cup=.3, n=((11, 5), (6, 2), (3, 2))),
]

NAVY, ELEC, BLUE, YEL, PALE = rgb('#0b1026'), rgb('#2f86ee'), rgb('#2c4fa6'), rgb('#eebc22'), rgb('#c4d0d8')
MASK = [(.280, .186), (.330, .122), (.371, .052), (.369, -.012), (.346, -.072), (.300, -.140), (.270, -.180)]
FORKS = [(-.02, .10, 1), (-.155, .035, -1), (.05, -.11, 1), (-.10, -.10, -1)]


def stripes(x, y, P, side=1):
    """黄蓝纹：返回黄 0..1。相位里放几处错位，纹路自然分叉。"""
    w = y + .34 * x + .42 * (x - .02) ** 2 * smoothstep(.05, -.3, x) - .10 * (y + .05) * smoothstep(0, -.3, x)
    ph = (w + .0045 * noise(P, .06, 3) + .010 * noise(P, .25, 4)) / .0235 * tau
    for k, (a, c, s) in enumerate(FORKS):
        j = .03 * np.where(side > 0, 1, -1) * (1 if k % 2 else -1)
        ph = ph + s * np.arctan2(y - c - j * .6, x - a - j)
    return smoothstep(-.32, .42, np.sin(ph) + .12 * noise(P, .012, 8))


def body_color(x, y, P, side):
    yel = stripes(x, y, P, side)
    c = mix(BLUE * (1 + .25 * noise(P, .03, 5))[:, None], YEL * (1 + .10 * noise(P, .02, 6))[:, None], yel[:, None])
    c = over(c, NAVY * 1.6, .45 * bell(yel - .5, .28))
    return c


def paint_body(f):
    x, y, P = f.x, f.y, f.P
    c = body_color(x, y, P, f.sg)
    n1 = noise(P, .035, 11)
    # 尾柄末端条纹化进尾鳍的黄；腹部、胸部变暗蓝
    c = over(c, '#efb31f', .85 * smoothstep(-.300, -.338, x + .006 * n1))
    c = over(c, '#10183c', smoothstep(-.135, -.205, y + .25 * (x - .05) + .012 * n1) * smoothstep(-.12, .05, x))
    # 头后：鳃盖到背鳍前，灰蓝带黄绿，留淡纹
    head = smoothstep(-.004, .008, polyline(x, y, [(.190, .235), (.225, .150), (.250, .085), (.253, .010), (.256, -.045), (.280, -.095), (.330, -.150), (.36, -.2)])[0] + .003 * n1)
    op = mix(rgb('#43648f'), rgb('#7d8a58'), smoothstep(.02, .15, y + .03 * n1)[:, None])
    op = mix(op, BLUE * .8, smoothstep(-.04, -.12, y)[:, None])
    fl = np.sin((y * .8 + x * .7 + .006 * noise(P, .05, 13)) / .0125 * tau)
    op = over(op, ELEC, .55 * smoothstep(.35, .95, fl) * smoothstep(-.10, 0, y))
    c = mix(c, op, head[:, None])
    # 鳃后黑斑，前后镶电蓝边；胸部暗蓝
    d, t = polyline(x, y, [(.236, .092), (.230, .050), (.219, -.005), (.206, -.060), (.190, -.125), (.160, -.225)])
    w = np.interp(t, [0, .12, .3, .5, .7, 1], [.003, .017, .028, .036, .044, .062]) + .004 * n1
    c = over(c, '#16224f', smoothstep(0, .012, d) * smoothstep(.0, .05, t) * (1 - head) * smoothstep(.13, .06, y))
    c = over(c, ELEC, .9 * bell(np.abs(d) - w - .004, .0034) * smoothstep(.95, .65, t) * smoothstep(0, .05, t) * np.where(d > 0, 1 - head, 1))
    c = over(c, NAVY * .55, band(d, w, .003) * (1 - .9 * head))
    # 眼罩
    d, t = polyline(x, y, MASK)
    w = np.interp(t, [0, .25, .42, .55, .75, 1], [.016, .026, .035, .030, .020, .013]) + .0018 * n1
    c = over(c, PALE * (1 + .05 * n1)[:, None], smoothstep(.0, .010, d - w) * smoothstep(.27, .34, x + .3 * np.maximum(y, 0)))
    snout = smoothstep(0, .06, d - w)
    c = over(c, '#aebfcb', .5 * snout * smoothstep(-.02, .06, y))
    c = over(c, '#8fa6bd', .55 * smoothstep(-.055, -.10, y) * smoothstep(0, .01, d - w))
    rim = bell(np.abs(d) - w - .0042, .0034)
    c = over(c, ELEC * 1.05, rim * np.interp(t, [0, .1, .85, 1], [.5, 1, 1, .4]))
    c = over(c, NAVY * .45, band(d, w, .0026))
    # 颊棘亮蓝白
    d, t = polyline(x, y, SPINE)
    c = over(c, '#9cc4ea', band(d, mix(.0070, .0030, t), .0015) * smoothstep(0, .12, t) * (t < .999))
    # 唇、口腔、鼻孔
    lip = smoothstep(.0165, .012, f.dm)
    c = over(c, '#b9b4a6', .55 * lip)
    c = over(c, '#241a1c', smoothstep(.0036, .0016, f.dm - .0012 * f.mu))
    nos, rimn = np.zeros(len(x)), np.zeros(len(x))
    for a, q, r in NOSE:
        d = np.hypot(x - a, (y - q) * 1.25) / r
        nos, rimn = np.maximum(nos, smoothstep(.95, .45, d)), rimn + bell(d - 1.25, .3)
    c = over(c, '#1a1d24', .85 * nos)
    # 缝隙阴影
    c = lum(c, 1 - .60 * bell(f.dg + .0022, .0030) * smoothstep(0, .1, f.tg) * smoothstep(1, .9, f.tg))
    c = lum(c, 1 - .28 * bell(f.dp + .0025, .0030) * smoothstep(0, .1, f.tp) * smoothstep(1, .8, f.tp))
    c = lum(c, 1 - .5 * bell(f.de - 1., .10))
    c = lum(c, 1 - .16 * smoothstep(-.3, -1, f.N[:, 1]))
    # 鳞：头前段无鳞
    s = scales(f.a, f.b, h=.5, seed=3)
    k = smoothstep(.47, .40, x) * smoothstep(1.3, 1.9, f.de) * mix(1, .38, head) * (.35 + .65 * smoothstep(0, .05, np.minimum(f.v, 1 - f.v)))
    edge = smoothstep(.20, .02, s.e)
    c = lum(c, 1 + k * (.09 * (s.id - .5) - .17 * edge + .05 * s.u))
    h = k * .0010 * (smoothstep(0, .2, s.e) * (.45 + .55 * np.clip(s.u, -.2, 1)))
    # 侧线：沿背弧的一列小管
    ll = y - (.62 * b.top(x) + .004)
    tube_ = bell(ll, .0022) * smoothstep(.26, .24, x) * smoothstep(-.31, -.28, x) * (.4 + .6 * (np.sin(f.a * tau) > -.4))
    h += .0010 * tube_
    c = lum(c, 1 - .22 * tube_)
    h += .0009 * rimn - .0016 * nos
    h += .00035 * noise(P, .006, 21) * smoothstep(.36, .45, x) + .0004 * fbm(P, .02, 22, 3)
    rough = .40 + .06 * edge * k - .06 * lip
    return c, rough, h


def paint_fin(g):
    x, y, r, e = g.x, g.y, g.r, g.e
    P, edge = g.P, 1 - g.e
    fine = .10 * noise(P, .010, 31)
    if g.name == 'dorsal':
        c = body_color(x, y, P + [0, 0, 3], np.ones(len(x)))
        m = smoothstep(.40, .58, r + .10 * smoothstep(.55, .9, g.s) + fine)
        out = mix(rgb('#1a2a66'), rgb('#e09a2a'), (smoothstep(.62, .95, g.s) * smoothstep(.98, .6, r))[:, None])
        c = mix(c, out, m[:, None])
        c = over(c, '#0d1430', .7 * band(e - .90, .05, .02))
        c = over(c, ELEC, smoothstep(.945, .975, e))
        ray = 1 - .20 * (1 - g.any) + .22 * g.any
        sp = '#c9c08a'
    elif g.name == 'anal':
        q = np.sin((e * 7.2 + .9 * g.s + .25 * noise(P, .05, 33)) * tau)
        c = over(np.tile(rgb('#0e1536'), (len(x), 1)), '#2a66cf', smoothstep(.1, .7, q) * smoothstep(.02, .12, e))
        c = over(c, ELEC * 1.1, smoothstep(.945, .975, e))
        ray = .84 + .30 * g.any
        sp = '#3a63b8'
    elif g.name == 'caudal':
        c = mix(rgb('#f0b51e'), rgb('#ef951a'), smoothstep(.1, .9, r + fine)[:, None])
        c = over(c, '#f6cf5a', .5 * smoothstep(.93, 1, e))
        ray = .80 + .28 * g.any
        c = lum(c, 1 - .14 * smoothstep(.75, 1, g.joint) * g.ray)
        sq = scales(-x / .0115, y / .0115, seed=5)
        c = lum(c, 1 - .16 * smoothstep(.2, .02, sq.e) * smoothstep(.22, .08, r))
        sp = '#f0b51e'
    elif g.name == 'pectoral':
        c = mix(rgb('#1c2a52'), rgb('#6f8fbd'), smoothstep(.05, .8, r + fine)[:, None])
        c = over(c, '#a9bfd6', .5 * smoothstep(.6, 1, r))
        c = over(c, NAVY * .6, smoothstep(.20, .05, r))
        ray = .82 + .32 * g.any
        sp = '#6f8fbd'
    else:
        c = np.tile(rgb('#131c48'), (len(x), 1))
        c = over(c, ELEC, .9 * smoothstep(.10, .03, g.s) + .5 * smoothstep(.4, .9, np.sin(g.s * 26 + r * 5)) * smoothstep(.1, .4, r))
        ray = .82 + .30 * g.any
        sp = '#4f8be0'
    c = lum(c, ray * (1 - .35 * smoothstep(.10, 0, r)))
    c = over(c, sp, .28 * g.spine)
    h = .0011 * g.spine + .0008 * g.ray * (1 - .12 * g.joint) + .00025 * noise(P, .012, 35)
    return c, .46, h


def paint_eye(g):
    r, a = g.r, g.a
    fib = noise(np.stack([np.cos(a) * 9, np.sin(a) * 9, r * 3], 1), 1., 41)
    pup = np.hypot(g.x - .03, g.y) / (.50 + .035 * np.cos(a))
    c = mix(rgb('#c98a2c'), rgb('#3a2a1c'), smoothstep(1.12, 1.45, pup + .06 * fib)[:, None])
    c = lum(c, 1 + .20 * fib)
    c = over(c, '#e9b64a', .8 * bell(pup - 1.10, .07))
    c = over(c, '#2b5fae', .55 * bell(r - .84, .05))
    c = over(c, '#070a14', smoothstep(.86, .95, r))
    c = lum(c, 1 - .25 * smoothstep(.1, .9, g.y))
    c = over(c, '#040507', smoothstep(1.04, .96, pup))
    return c, .07, np.zeros(len(r))


if __name__ == '__main__':
    F.run(paint_body, paint_fin, paint_eye, speed=.5)
