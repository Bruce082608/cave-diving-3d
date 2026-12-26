"""蓝指海星（Linckia laevigata）展幅 0.26 m：五条等粗的圆柱腕，梢头圆钝，中央盘很小；腕随地面起伏，有一条梢头微翘。
皮面细颗粒，钴蓝底上深浅不匀，盘心略紫；腕间略有弯曲，长短不一。趴在 y=0 的地面上。"""
from _lump import *

R0 = .0155
ARMS = [(8, .134, .30), (82, .126, -.22), (152, .130, .16), (226, .118, -.38), (296, .136, .24)]


def curves():
    out = []
    for k, (a, l, c) in enumerate(ARMS):
        q = np.linspace(0, 1, 9)
        an = math.radians(a) + c * q ** 1.4
        s = l / 8
        x = np.r_[0, np.cumsum(np.cos(an[1:]) * s)]; z = np.r_[0, np.cumsum(np.sin(an[1:]) * s)]
        y = .0125 + .0022 * np.sin(q * 5 + k * 2) * q + (.017 * smoothstep(.62, 1, q) if k == 2 else 0)
        out.append((np.stack([x, y, z], 1), np.interp(q, [0, .12, .5, .85, 1], [1.12, 1.06, 1., .86, .72]) * R0))
    return out


CV = curves()


def fn(p):
    q = p * [1, 1.12, 1]
    d = None
    for c, r in CV:
        t = sd_tube(q, c * [1, 1.12, 1], r)
        d = t if d is None else smin(d, t, .012)
    d = smin(d, sd_ellipsoid(q, (0, .0135, 0), (.0225, .0165, .0225)), .010)
    d = d + .0009 * noise(p, .016, 3) + .0005 * noise(p, .007, 4)
    return smax(d, -(p[..., 1] - .0012), .004)      # 贴地的一面压平


def along_arm(P):
    """每点到腕中线的位置（0 盘心 1 梢）。"""
    best, s = np.full(len(P), 9.), np.zeros(len(P))
    for c, r in CV:
        f = resample(c, 40)
        d, i = cKDTree(f).query(P)
        k = d < best
        best[k], s[k] = d[k], i[k] / 39
    return s


def paint(P, N):
    s = along_arm(P)
    n1, n2, n3 = noise(P, .030, 5), noise(P, .009, 6), noise(P, .0032, 7)
    c = mix(rgb('#2f63c8'), rgb('#4f8be0'), np.clip(.5 + .45 * n1 + .22 * n2, 0, 1)[:, None])
    c = mix(c, rgb('#6a5fc0'), (.45 * smoothstep(.22, .0, s) + .20 * smoothstep(.3, .9, n1))[:, None])
    c = mix(c, rgb('#8fb4ea'), (.55 * smoothstep(.90, 1., s))[:, None])
    d, _, i = worley(P, .0030, 8, .9)
    c = c * (1 + .16 * smoothstep(.45, .15, d) - .14 * smoothstep(.45, .7, d))[:, None]
    d2, _, i2 = worley(P, .011, 9, 1.)                       # 稀疏的深色细斑
    c = mix(c, rgb('#1d3a86'), (.6 * smoothstep(.22, .10, d2) * (i2 > .45))[:, None])
    under = smoothstep(-.35, -.8, N[:, 1])
    c = mix(c, rgb('#c9b98f'), (.8 * under)[:, None])
    mad = smoothstep(.0052, .0034, np.hypot(P[:, 0] - .011, P[:, 2] + .009)) * (N[:, 1] > .5)      # 筛板
    c = mix(c, rgb('#b9c6e6'), (.8 * mad)[:, None])
    return c * (1 + .05 * n3)[:, None], .62 + .08 * n2


def height(P, N):
    d, _, _ = worley(P, .0030, 8, .9)
    return .00055 * smoothstep(.55, .10, d) + .0004 * noise(P, .009, 6)


if __name__ == '__main__':
    lods, tex = lump(fn, (-.16, -.004, -.16), (.16, .052, .16), .0023, (5200, 1100, 220), paint, height)
    ship('starfish', lods, tex, reach=.05, gamma=.9, lo=.3, samples=32, soft=0., rig='static', length=.26,
         views=((20, 34), (0, 86), (40, 18, 3.4, (.05, .012, .03)), (150, 14, 1.2)), size=560)
