"""花园鳗（哈氏异康吉鳗，Heteroconger hassi），露出沙面的一截 0.40 m，粗 1.3 cm。竖着立在沙里，头折向来流的一边。
要点：几乎是一根等粗的细柱，头不比身体粗；眼很大，口短而朝上翘；乳白底密布细黑点，鳃孔、身中段各有一块大黑斑。
模型立着放：根在原点，朝 +Y，脸朝 +X。"""
from _eelkit import *

L = .42
b = Body(
    top=[(-.49, .0135), (-.30, .0145), (.0, .0150), (.30, .0155), (.40, .0160), (.44, .0165), (.462, .0165), (.480, .0140), (.492, .0095), (.50, .0045)],
    bot=[(-.49, -.0135), (-.30, -.0145), (.0, -.0150), (.30, -.0155), (.40, -.0160), (.44, -.0160), (.462, -.0145), (.480, -.0115), (.492, -.0075), (.50, -.0025)],
    mid=[(-.49, 0), (.2, 0), (.42, -.0005), (.455, -.0035), (.475, -.0010), (.490, .0015), (.50, .0020)],
    wid=[(-.49, .0125), (-.30, .0135), (.0, .0140), (.30, .0145), (.40, .0150), (.44, .0150), (.462, .0140), (.480, .0110), (.492, .0075), (.50, .0040)],
    tail=-.49, cap=.010, p=(2.0, 2.0), q=(1.95, 1.95), tcap=.003, bulge=0, jaw=.001, sig=.005)

F = Fish('gardeneel', L, b, solo=False, res=1024, nres=512, hi=(620, 110))
F.eye(.4660, .0050, .0072, tilt=.45, reach=1.35, rim=.05, out=.70, sink=.42)
F.jaws(corner=.4640, lip=(.0030, .0034), lift=(.0006, .0010), gap=.0012, deep=.008, side=.0020, taper=.6)
F.dens = lambda x: 1 + 6 * smoothstep(.36, .45, x) + 2.2 * bell(x - .33, .07)
F.focus = lambda x: 1 + 1.6 * smoothstep(.36, .45, x)
F.weight = lambda f: 1 + 5 * smoothstep(.36, .44, f.x) + 3 * bell(f.x - .33, .09)
F.scale = dict(size=.02, h=.5, k=.2)
R, T = along(b, .405, -.47, [(0, .003, .002), (.06, .006, .0085), (.5, .008, .0100), (1, .008, .0095)], inset=.003)
F.fins = [
    Fin('dorsal', 3, R, T, sr=np.linspace(.004, .996, 70), bend=.10, th=.0016, wave=(.0024, 9., .3), n=((26, 3), (9, 2), (4, 2))),
    Fin('pectoral', 1, [(0, 0, .0045), (1, 0, -.0045)], [(0, .012, .0075), (.4, .0165, .001), (1, .009, -.0065)], sr=np.linspace(.05, .95, 6), th=.0016, wave=(.001, 1., 0),
        frame=((.400, -.001, .014), (-.85, -.1, .5), (.1, 1, .05)), n=((5, 3), (3, 2), (2, 2))),
]
C0 = None


def coat(P, x, n1, fine):
    c = np.broadcast_to(rgb('#ddd5bf'), P.shape)
    c = over(c, '#cfc39f', .5 * smoothstep(-.3, .7, n1))
    d, _, i = worley(P + .0006 * np.stack([fine, n1, fine], -1), .0088, 3, .9)
    r = .30 + .20 * i
    return over(c, '#15110e', .94 * smoothstep(r + .07, r - .07, d))


def paint_body(f):
    x, y, P = f.x, f.y, f.P
    n1, n2, n3 = noise(P, .030, 3), noise(P, .012, 4), noise(P, .003, 5)
    c = coat(P, x, n1, n2)
    # 三块大黑斑：鳃孔胸鳍处、前身、身中段，边上一圈亮晕
    for a, rr in ((.392, .0165), (.270, .0125), (.020, .0135)):
        q = np.hypot((x - a) * .72, np.arctan2(f.y, np.abs(f.z)) * .0145) + .0012 * n2
        c = over(c, '#f1ead6', .9 * smoothstep(rr + .0058, rr + .0030, q))
        c = over(c, '#0d0a09', .97 * smoothstep(rr + .0012, rr - .0012, q))
    c = over(c, '#c9b98c', .45 * smoothstep(.455, .49, x))
    c = lum(c, 1 + .06 * n1 + .05 * n3)
    c, rough, h = F.skin(f, c, edge=0, vary=0, lift=0, nose=((.4880, .0052, .0011),), gape='#4a3d33', gill=0, belly=.08, grain=.0001, rough=.38)
    return c, rough, h


def paint_fin(g):
    c = np.broadcast_to(rgb('#e6dcc0'), g.P.shape)
    if g.name == 'pectoral':
        return F.web(g, over(c, '#1c1613', .85), dark=.9, light=.15)
    c = over(c, '#2a221b', .8 * smoothstep(.22, .10, np.abs((g.s * 46) % 1 - .5)) * smoothstep(.9, .5, g.r))
    c = over(c, '#d8ab4a', .6 * smoothstep(.72, .95, g.e))
    return F.web(g, c, dark=.9, light=.14, root=.12)


def paint_eye(g):
    return iris(g, '#e8dfc4', '#b9a878', ring='#fff6da', limb='#16120f', pupil=.54, glow=.7, top=.2)


def path(t):
    """立着：先直直向上，略带一点弯，最上面 0.07 m 折向 +X。"""
    s = t * L
    a = 1.50 * smoothstep(.76, 1.0, t) ** 1.1 + .10 * np.sin(t * 5.2) * smoothstep(0, .4, t)      # 偏离竖直的角度
    x = np.r_[0, np.cumsum((np.sin(a[1:]) + np.sin(a[:-1])) / 2 * np.diff(s))]
    y = np.r_[0, np.cumsum((np.cos(a[1:]) + np.cos(a[:-1])) / 2 * np.diff(s))]
    return np.stack([x, y, .006 * np.sin(t * 6.) * t], 1)


bend(F, path, up=(-1, 0, 0))
as_eel()
if __name__ == '__main__':
    F.run(paint_body, paint_fin, paint_eye, speed=0, views=((14, 10, .9), (90, 4, .9), (30, 10, 7, (.14, .88, 0)), (90, 6, 7, (.14, .88, 0)), (0, 40, 4, (.05, .8, 0)), (200, 5, 4, (.05, .8, 0))))
