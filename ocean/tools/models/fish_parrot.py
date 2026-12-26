"""鹦嘴鱼终期雄鱼（Scarus，绿鳞粉缘），全长 0.45 m。
要点：粗壮长卵形、钝圆头、愈合成喙的齿板半露在唇外；大圆鳞（侧线约 24 片），每片绿底粉红后缘；脸上蓝绿不规则纹；新月形尾；胸鳍如翼。"""
from fishlib import *

L = .45
b = Body(
    top=[(-.32, .050), (-.29, .055), (-.24, .064), (-.14, .102), (-.02, .141), (.10, .164), (.20, .167), (.30, .154), (.37, .129), (.42, .100), (.455, .071), (.478, .046), (.49, .032), (.50, .022)],
    bot=[(-.32, -.048), (-.29, -.054), (-.24, -.064), (-.14, -.105), (-.02, -.144), (.10, -.161), (.20, -.158), (.30, -.141), (.37, -.119), (.42, -.095), (.455, -.073), (.478, -.057), (.49, -.049), (.50, -.043)],
    mid=[(-.32, .0), (.1, .0), (.30, .0), (.42, -.008), (.465, -.013), (.50, -.012)],
    wid=[(-.32, .004), (-.305, .012), (-.27, .023), (-.20, .037), (-.10, .057), (.04, .075), (.18, .083), (.29, .079), (.37, .067), (.42, .054), (.455, .042), (.48, .032), (.50, .025)],
    tail=-.32, cap=.030, p=(2.25, 2.3), q=([(-.32, 1.9), (.1, 1.8), (.3, 2.0), (.42, 2.2), (.5, 2.2)], [(-.32, 1.9), (0, 1.9), (.25, 2.1), (.5, 2.2)]), jaw=-.003)

F = Fish('fish_parrot', L, b)
F.eye(.373, .061, .0190, tilt=.40, reach=1.9)
F.jaws(corner=.462, lip=(.0110, .0120), lift=(.0034, .0040), gap=.0062, deep=.030, side=.008, taper=.6)
F.gillcover([(.283, .083), (.256, .046), (.243, .000), (.247, -.048), (.270, -.096), (.318, -.130)], h=.0046,
            pre=[(.318, .034), (.306, -.004), (.310, -.046), (.334, -.080), (.376, -.090)], ph=.0018)
F.scale = dict(size=.0268, h=.52, k=.45, warp=.004)
NOSE = [(.428, .054, .0030), (.420, .060, .0024)]


class Beak(Fin):
    """齿板：沿口裂弯成弧形的壳，r=0 藏在唇里，r=1 是切缘。"""
    def __init__(s, name, up):
        z = [(0, 0, 0), (1, 0, 0)]
        super().__init__(name, 0, z, z, th=.0024, n=((15, 5), (7, 2), (3, 2)), fat=0, rigid=True)
        s.up = up

    def plane(s, q, r, flat=False):
        q, r = np.broadcast_arrays(np.asarray(q, float), np.asarray(r, float))
        return np.stack([q * .085, r * .026], -1), r

    def samples(s, n, lod):
        return np.linspace(0, 1, n)

    def lift(s, W, q, r):
        m, t = F.mouth, np.abs(2 * q - 1)
        k = np.clip(1 - .86 * t ** 1.25, 0, 1)
        S = np.stack([np.interp(k, m.mu, m.line[:, j]) for j in range(3)], -1)
        sg = np.where(q >= .5, 1., -1.)
        o = np.array([.452, 0, 0])
        d = S - o
        d[..., 1] = 0
        d /= np.maximum(np.linalg.norm(d, axis=-1, keepdims=True), 1e-9)
        c = np.sqrt(np.clip(1 - t ** 2, 0, 1))
        nick = .0009 * bell(2 * q - 1, .035)
        if s.up:
            y = mix(.0150, -.0008 * (.35 + .65 * c) + nick, r)
            out = -.0085 + .0118 * np.sin(np.clip(r, 0, 1) * 1.75) * (.55 + .45 * c)
        else:
            y = mix(-.0165, -.0030 + .0024 * (1 - c) - nick, r)
            out = -.0108 + .0112 * np.sin(np.clip(r, 0, 1) * 1.65) * (.55 + .45 * c)
        out = out - .0008 * bell(2 * q - 1, .03)
        P = S + d * out[..., None]
        P[..., 1] += y
        P[..., 2] *= sg
        return P


R, T = along(b, .258, -.238, [(0, .006, .012), (.05, .018, .036), (.14, .030, .050), (.35, .036, .052), (.6, .040, .054), (.8, .046, .058), (.91, .052, .056), (.97, .042, .034), (1, .016, .012)], inset=.009)
R2, T2 = along(b, -.040, -.240, [(0, .008, .014), (.10, .022, .038), (.3, .032, .048), (.6, .040, .052), (.82, .050, .054), (.93, .048, .042), (1, .014, .012)], up=False, inset=.009)
F.fins = [
    Fin('dorsal', 3, R, T, sp=np.linspace(.010, .48, 9), sr=np.linspace(.53, .985, 11), notch=[(0, .10), (.48, .03)], bend=.22, th=.0040, wave=(.006, 2.2, .3), n=((46, 5), (16, 3), (8, 2))),
    Fin('anal', 4, R2, T2, sp=[.014, .07, .13], sr=np.linspace(.20, .985, 10), notch=.05, bend=-.22, th=.0040, wave=(.005, 1.3, 1.3), n=((26, 5), (10, 3), (5, 2))),
    Fin('caudal', 5, [(0, -.284, .055), (.10, -.300, .047), (.5, -.324, 0), (.90, -.300, -.045), (1, -.284, -.053)],
        [(0, -.332, .068), (.035, -.398, .096), (.07, -.468, .124), (.10, -.500, .134), (.135, -.474, .110), (.22, -.452, .072), (.36, -.440, .032), (.5, -.437, -.001), (.64, -.440, -.034), (.78, -.451, -.073), (.865, -.471, -.108), (.90, -.494, -.130), (.93, -.464, -.120), (.965, -.396, -.093), (1, -.332, -.065)],
        sr=np.linspace(.04, .96, 15), th=.0050, wave=(.008, .8, .6), n=((36, 6), (15, 3), (8, 2)), split=(.26, .56), sig=.008),
    Fin('pectoral', 1, [(0, 0, .027), (.5, 0, .002), (1, 0, -.025)],
        [(0, .172, .066), (.07, .182, .056), (.22, .170, .026), (.42, .142, -.008), (.62, .108, -.034), (.82, .070, -.048), (1, .032, -.040)],
        sr=np.linspace(.02, .98, 14), th=.0038, wave=(.006, 1.1, .5), frame=((.234, -.024, .08), (-.74, .02, .67), (.22, 1, .05)), cup=1.3, n=((21, 5), (9, 2), (4, 2)), split=(.28, .58)),
    Fin('pelvic', 6, [(0, 0, .015), (1, 0, -.013)],
        [(0, .112, .024), (.12, .126, .012), (.35, .110, -.012), (.7, .066, -.028), (1, .024, -.020)],
        sp=[.02], sr=np.linspace(.15, .97, 5), th=.0042, wave=(.003, .8, 0), frame=((.205, float(b.bot(.205)) + .026, .012), (-.80, -.56, .22), (.55, -.68, .38)), cup=.3, n=((11, 5), (5, 2), (3, 2))),
    Beak('beak_up', True), Beak('beak_lo', False),
]

TEAL, GREEN, PINK, SALMON, BLUE = rgb('#1f9f98'), rgb('#3f9a63'), rgb('#dd6f78'), rgb('#e98d62'), rgb('#2b78c4')
# 脸纹：从唇带长出来，每条 (折线, 半宽)
FACE = [([(.476, .010), (.452, .004), (.422, .009), (.392, .024), (.364, .031), (.334, .026), (.300, .017), (.258, .022)], .0062),
        ([(.486, -.032), (.462, -.036), (.440, -.045), (.414, -.044), (.380, -.032), (.344, -.030), (.306, -.040), (.268, -.056)], .0056),
        ([(.356, .063), (.330, .067), (.300, .078), (.270, .092)], .0050),
        ([(.392, .063), (.420, .052), (.444, .040), (.462, .024), (.474, .012)], .0044)]


def tone(x, y, P, n1, n2):
    """身体底色：背绿、体侧蓝绿、腹粉。"""
    c = mix(TEAL, GREEN, smoothstep(-.02, .11, y + .03 * n2)[:, None])
    c = over(c, '#d97f86', .75 * smoothstep(-.050, -.125, y + .02 * n1) * smoothstep(-.30, -.12, x))
    c = over(c, '#1d8fa6', .55 * smoothstep(-.14, -.28, x))
    return lum(c, 1 + .10 * n1)


def paint_body(f):
    x, y, P = f.x, f.y, f.P
    n1, n2 = noise(P, .05, 3), noise(P, .16, 4)
    c = tone(x, y, P, n1, n2)
    sc = scales(f.a, f.b, h=.5, ra=.94, rb=.60, jit=.07, seed=4)
    hd = smoothstep(-.004, .012, f.dg + .004 * n1)
    nape = smoothstep(.20, .30, x - .55 * np.maximum(y - .06, 0))
    body = (1 - np.maximum(hd, .8 * nape * (y > .05))) * smoothstep(-.335, -.30, x)
    # 每片鳞：粉红后缘，内侧一线深绿，片心亮
    e = sc.e + .05 * noise(P, .008, 12)
    amt = mix(.92, .55, smoothstep(.06, .15, y)) * (.75 + .5 * (sc.id - .3)) * smoothstep(-.33, -.22, x)
    c = over(c, mix(PINK, SALMON, smoothstep(-.4, .5, n2)[:, None]), np.clip(amt, 0, 1) * body * smoothstep(.36, .20, e))
    c = over(c, '#155f5c', .35 * body * bell(e - .40, .07))
    c = lum(c, 1 + body * .16 * bell(e - .72, .22))
    # 腹侧两道蓝绿纵带
    for k, (y0, w) in enumerate(((-.100, .0075), (-.128, .0065))):
        c = over(c, '#2aa7a2', .7 * (1 - hd) * band(y - y0 - .10 * (x - .1) ** 2 + .003 * n1, w, .003) * smoothstep(-.14, -.05, x))
    # 头：上绿下粉橙，向鳃盖后缘渐回体色；蓝绿纹从唇带伸出，边缘弯曲
    h = mix(rgb('#d08468'), rgb('#3a8c70'), smoothstep(.004, .088, y + .012 * n1 + .02 * n2)[:, None])
    h = over(h, '#dd9478', .5 * smoothstep(-.03, -.10, y))
    rear = smoothstep(.055, .0, f.dg) * smoothstep(-.12, -.05, y)
    h = over(h, c, .62 * rear)
    qx, qy = x + .0040 * noise(P, .020, 23) + .0014 * noise(P, .008, 24), y + .0045 * noise(P, .022, 25) + .0014 * noise(P, .008, 26)
    line = np.zeros(len(x))
    for k, (pts, w) in enumerate(FACE):
        d, t = polyline(qx, qy, pts)
        w = w * (1 + .30 * noise(P, .03, 30 + k)) * (smoothstep(-.05, .10, t) if k > 1 else 1) * smoothstep(1.04, .55 if k < 3 else .25, t)
        line = np.maximum(line, smoothstep(.0024, -.0020, np.abs(d) - w) * (w > .0004))
    ln = mix(rgb('#1b8f8e'), rgb('#2aa58c'), smoothstep(-.5, .5, n2)[:, None])
    h = over(h, '#b5644f', .35 * bell(line - .5, .25))
    h = over(h, ln, .90 * line)
    lipu = np.where(f.up, F.mouth.lip[0], F.mouth.lip[1]) * mix(.6, 1, f.mu)
    h = over(h, ln, .92 * smoothstep(.0050, .0018, np.abs(f.dm + .3 * (qy - y) - lipu * 1.8) - .0016) * smoothstep(.0, .3, f.mu))
    c = mix(c, h, np.maximum(hd, .0)[:, None])
    c = over(c, '#4a9a7c', .6 * nape * (1 - hd) * (y > .05))
    c = over(c, '#1f8f90', .55 * bell(f.de - 1.25, .16))
    c, rough, hh = F.skin(f, c, sc=sc, edge=.12, vary=.05, lift=.0016, bare=(.33, .40), head=.5, nose=NOSE, lip=('#e79a84', .85), gape='#3a1f22', belly=.10, grain=.00030, rough=.38,
                          line=lambda q: .52 * b.top(q) + .008, linek=.5)
    # 鳞面放射细沟
    hh += .00022 * np.sin(np.arctan2(sc.w, sc.u + 1.2) * 60) * smoothstep(.1, .3, sc.e) * (1 - hd) * smoothstep(.36, .28, x)
    # 尾柄末端鳞列化进尾鳍
    c = over(c, '#2493a0', .5 * smoothstep(-.298, -.325, x))
    return c, rough, hh


def paint_fin(g):
    x, y, r, e = g.x, g.y, g.r, g.e
    n = noise(g.P, .02, 31)
    if g.name.startswith('beak'):
        c = mix(rgb('#7fb3a6'), rgb('#e9e4d0'), smoothstep(.30, .85, r + .10 * n)[:, None])
        d1, d2, i = worley(np.stack([g.s * .085 / .0034, r * .026 / .0026, 0 * r], 1), 1., 3, .6)
        c = lum(c, 1 - .10 * smoothstep(.16, .03, d2 - d1) + .04 * (i - .5))
        c = over(c, '#5b7a70', .55 * bell(g.s - .5, .007) + .45 * smoothstep(.30, .05, r))
        c = over(c, '#4a4038', .75 * smoothstep(.955, .99, e))
        return c, .28, -.00005 * smoothstep(.2, .02, d2 - d1) - .0004 * bell(g.s - .5, .008)
    if g.name in ('dorsal', 'anal'):
        c = mix(rgb('#de7480'), rgb('#ea9a68'), smoothstep(.2, .8, r + .1 * n)[:, None])
        c = over(c, '#1f9aa2', smoothstep(.20, .12, r + .02 * n) * .9)
        c = over(c, '#2aa39c', .75 * bell(r - .52 - .03 * np.sin(g.s * 40), .06))
        c = over(c, BLUE, smoothstep(.86, .92, e))
        c = over(c, '#8fd0dc', .6 * smoothstep(.975, .99, e))
    elif g.name == 'caudal':
        c = mix(rgb('#1f9b9f'), rgb('#2a86bd'), smoothstep(.2, .9, r)[:, None])
        c = over(c, '#e08478', .75 * smoothstep(.25, .8, np.sin(g.s * tau * 7.5 + .6)) * smoothstep(.15, .35, r) * smoothstep(.92, .8, e))
        side = np.minimum(g.s, 1 - g.s)
        c = over(c, '#dd7a78', .8 * bell(side - .105, .020) * smoothstep(.1, .3, r))
        c = over(c, BLUE, np.maximum(smoothstep(.075, .055, side + .02 * (1 - r)), smoothstep(.90, .94, e)))
        c = over(c, '#8fd0dc', .55 * smoothstep(.975, .99, e))
    elif g.name == 'pectoral':
        c = mix(rgb('#2c8fa0'), rgb('#c9d3c4'), smoothstep(.10, .50, r + .3 * smoothstep(.1, .5, g.s))[:, None])
        c = over(c, '#dd8a7c', .45 * bell(g.s - .22, .10) * smoothstep(.1, .4, r))
        c = over(c, BLUE, .9 * smoothstep(.10, .055, g.s))
    else:
        c = np.tile(rgb('#e2867c'), (len(x), 1))
        c = over(c, BLUE, .95 * smoothstep(.10, .04, g.s))
    return F.web(g, c, dark=.86, light=.22, spine=None, root=.2)


def paint_eye(g):
    return iris(g, '#d9843a', '#7b4a2a', ring='#efc27a', rim='#2a9a98', limb='#0c1412', pupil=.44, glow=.75, top=.3)


if __name__ == '__main__':
    F.run(paint_body, paint_fin, paint_eye, speed=.6)
