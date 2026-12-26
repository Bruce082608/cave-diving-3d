"""刺冠海胆（Diadema setosum）：壳径 7 cm 的扁黑球，三百来根细长黑刺四下张开，最长 13 cm，顶上长、四周长、底下短；
壳顶五枚蓝白亮点，正中肛囊泡泡带一圈橙红；大刺之间夹着一层短毛刺。底部贴着礁石。"""
from _lump import *

R = .034


def test_tile(n):
    """壳面：u 绕一圈（五个周期），v 底 → 顶。"""
    v, u = np.meshgrid((np.arange(n) + .5) / n, (np.arange(n) + .5) / n, indexing='ij')
    m, f = pnoise((n, n), n * .10, 3, 2), pnoise((n, n), n * .015, 4, 1)
    c = mix(rgb('#0c0a10'), rgb('#241a2c'), np.clip(.4 + .4 * m, 0, 1)[..., None])
    p = (u * 5) % 1 - .5
    H = .3 * f
    for off in (-.30, -.14, .14, .30):          # 大疣排成列
        q = np.hypot((p - off) * 1.9, ((v * 11) % 1 - .5) * .62)
        k = smoothstep(.26, .10, q)
        c = mix(c, rgb('#3a2f45'), (.7 * k)[..., None]); H = H + 1.4 * k
    lat = smoothstep(.80, .93, v)
    d = np.hypot(p * tau / 5 * np.cos((v - .5) * math.pi) * 4.2, (v - .865) * 13)
    c = mix(c, rgb('#8fd8f4'), (.95 * smoothstep(.52, .34, d))[..., None])       # 五点亮斑
    c = mix(c, rgb('#2a63c0'), (.7 * bell_(d - .60, .12))[..., None])
    c = mix(c, rgb('#2f7fd0'), (.55 * bell_(p, .03) * smoothstep(.45, .6, v) * smoothstep(.84, .74, v))[..., None])
    c = mix(c, rgb('#d8622a'), (.9 * bell_(v - .955, .012))[..., None])
    return c * (1 + .1 * f)[..., None], relief(blur(H, 1.2), .3, .30), .45


def bell_(d, w):
    return np.exp(-(d / w) ** 2)


def spine_tile(w, h):
    u, v = np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h)
    f = pnoise((h, w), 26, 7, 2)
    c = mix(rgb('#0d0b12'), rgb('#2b2136'), np.clip(.25 + .55 * smoothstep(.3, 1., v) + .3 * f, 0, 1)[..., None])
    ring = smoothstep(.55, .95, np.sin(v * 210 + 2 * f))
    c = mix(c, rgb('#4c4058'), (.35 * ring)[..., None])
    return c, relief(.5 * ring, .4, .3), .38


def model(k, rt, rs):
    a = np.arange([25, 15, 9][k] + 1); n = len(a) - 1
    q = np.linspace(-.98, .985, [13, 8, 5][k])
    lat = np.arcsin(q)
    r = R * np.cos(lat)[:, None] * (1 + .02 * np.cos(5 * a[None, :n] / n * tau))
    y = R * .72 * q[:, None] * np.ones((1, n)) + R * .60 + .004 * smoothstep(.9, 1, q)[:, None]
    P = np.stack([r * np.cos(a[:n] / n * tau), y, r * np.sin(a[:n] / n * tau)], -1)
    U = np.stack(np.broadcast_arrays(a[None] / n, ((lat / math.pi) + .5)[:, None]), -1)
    U = np.array(rt[:2]) + U * (np.array(rt[2:]) - np.array(rt[:2]))
    g = skin(P, U, closed=True)
    if (Geo.normals(g) * (g.v - [0, R * .6, 0])).sum() < 0:
        g = g.flipped()
    # 刺：按黄金角铺满壳面，低处短
    rng = np.random.default_rng(12)
    N = [330, 150, 52][k]
    i = np.arange(N) + .5
    s = 1 - 1.72 * i / N; ph = i * 2.399963
    D0 = np.stack([np.sqrt(1 - s * s) * np.cos(ph), s, np.sqrt(1 - s * s) * np.sin(ph)], 1)
    D = unit(D0 + rng.normal(0, .13, (N, 3)) + [0, .10, 0])
    root = np.stack([R * D0[:, 0], R * .72 * D0[:, 1] + R * .6, R * D0[:, 2]], 1) * .97
    L = np.interp(s, [-.72, -.4, 0, .5, 1], [.030, .062, .105, .125, .110]) * rng.uniform(.62, 1.12, N)
    # 向下的刺碰到礁面就短掉
    low = D[:, 1] < -.02
    L[low] = np.minimum(L[low], np.maximum((root[low, 1] + .004) / -D[low, 1], .012))
    b = rng.normal(0, .06, (N, 3)) * L[:, None] - [0, .0, 0]
    sp = spikes(root, D, L, np.full(N, [.00105, .0016, .0030][k]), rs, np.zeros((N, 4)), b, [2, 1, 1][k], rng, np.repeat(rng.uniform(.7, 1.25, (N, 1)), 3, 1).clip(0, 1))
    parts = [g, sp]
    if k == 0:
        M = 420                                     # 夹在中间的短毛刺
        s = rng.uniform(-.6, .93, M); ph = rng.random(M) * tau
        d = np.stack([np.sqrt(1 - s * s) * np.cos(ph), s, np.sqrt(1 - s * s) * np.sin(ph)], 1)
        root = np.stack([R * d[:, 0], R * .72 * d[:, 1] + R * .6, R * d[:, 2]], 1) * .98
        parts.append(spikes(root, unit(d + rng.normal(0, .25, (M, 3))), rng.uniform(.010, .024, M), np.full(M, .0006), rs, np.zeros((M, 4)), None, 1, rng))
    out = tidy(fuse(*parts)); out.rig[:] = 0
    return out


if __name__ == '__main__':
    A = Atlas(512)
    rt = A.put(2, 2, *test_tile(700), ss=2)
    rs = A.put(360, 2, *spine_tile(96, 960), ss=2)
    tex = A.done(512)
    lods = [model(k, rt, rs) for k in range(3)]
    ao = []
    for g in lods:      # 刺根暗、刺梢亮
        d = np.linalg.norm(g.v - [0, R * .6, 0], axis=1)
        ao.append(np.interp(d, [R * .7, R * 1.3, .09], [.42, .62, 1]))
    ship('urchin', lods, tex, ao=ao, soft=0., rig='static', length=.22, views=((25, 16), (0, 80), (30, 28, 3.6, (0, .03, 0)), (100, 4)), size=560)
