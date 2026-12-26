"""豹纹海参（Bohadschia argus）0.34 m：粗腊肠形，背面圆拱、腹面平，两端圆钝，身子略弯；
底色乳灰到淡褐，满布眼斑：深褐圈里一圈金黄再一点深色芯。身上粘着细沙，横向有收缩的浅皱。"""
from _lump import *

L = .34
C = np.array([(-.150, .030, -.018), (-.10, .034, -.002), (-.04, .036, .008), (.03, .036, .008), (.09, .034, -.004), (.146, .029, -.026)])
RAD = np.array([.026, .034, .0375, .0385, .035, .027])


def fn(p):
    q = p * [1, 1.13, 1]
    t = np.linspace(0, 1, 6); u = np.linspace(0, 1, 15)
    c = np.stack([CubicSpline(t, C[:, k])(u) for k in range(3)], 1); r = CubicSpline(t, RAD)(u)
    d = sd_tube(q, c * [1, 1.13, 1], r)
    x = p[..., 0]
    d = d + .0012 * np.sin(x * 260 + 2.5 * noise(p, .05, 3)) * smoothstep(.16, .06, np.abs(x)) + .0024 * noise(p, .035, 4) + .0008 * noise(p, .012, 5)
    d = smax(d, -(sd_ellipsoid(p, (.170, .026, -.035), (.010, .008, .008))), .010)      # 口端凹
    return smax(d, -(p[..., 1] - .0015), .010)


SP = None


def eyes(P):
    global SP
    if SP is None:
        g = from_sdf(fn, (-.20, -.004, -.075), (.20, .085, .06), .004, 1)
        rng = np.random.default_rng(4)
        up = np.clip(g.normals()[g.f].mean(1)[:, 1] + .45, .02, 1)
        q, *_ = sprinkle(wrap(g), 300, rng, up, .0135)
        SP = (cKDTree(q), rng.uniform(.0030, .0056, len(q)))
    d, i = SP[0].query(P)
    return d / SP[1][i], i


def paint(P, N):
    n1, n2, n3 = noise(P, .040, 5), noise(P, .010, 6), noise(P, .0030, 7)
    c = mix(rgb('#a89b86'), rgb('#cdc1a8'), np.clip(.5 + .5 * n1 + .2 * n2, 0, 1)[:, None])
    c = mix(c, rgb('#8a7660'), (.45 * smoothstep(.1, .7, noise(P, .07, 8)))[:, None])
    c = mix(c, rgb('#d8cdb4'), (.7 * smoothstep(-.1, -.6, N[:, 1]))[:, None])
    d, i = eyes(P + .0006 * np.stack([n2, n3, n2], -1))
    c = mix(c, rgb('#e6dcc3'), (.7 * bell_(d - 1.55, .22))[:, None])
    c = mix(c, rgb('#3a2616'), (.92 * smoothstep(1.32, 1.12, d))[:, None])
    c = mix(c, rgb('#c98b2e'), (.95 * smoothstep(.92, .74, d))[:, None])
    c = mix(c, rgb('#4a2c12'), (.85 * smoothstep(.40, .24, d))[:, None])
    s = smoothstep(.30, .55, noise(P, .0035, 21)) * smoothstep(.2, .8, N[:, 1]) * smoothstep(-.2, .5, noise(P, .05, 22))      # 粘的沙
    c = mix(c, rgb('#e2d8c0'), (.65 * s)[:, None])
    return c * (1 + .06 * n3)[:, None], .60 + .1 * s


def bell_(d, w):
    return np.exp(-(d / w) ** 2)


def height(P, N):
    d, i = eyes(P)
    return .0011 * smoothstep(1.5, .3, d) + .0006 * noise(P, .007, 9) + .00035 * noise(P, .0030, 10)


if __name__ == '__main__':
    lods, tex = lump(fn, (-.20, -.004, -.075), (.20, .085, .06), .0026, (5000, 1000, 200), paint, height)
    ship('cucumber', lods, tex, reach=.07, gamma=.9, lo=.3, samples=32, soft=0., rig='static', length=L,
         views=((20, 26), (0, 82), (55, 22, 3., (.08, .04, .0)), (110, 14, 1.2)), size=560)
