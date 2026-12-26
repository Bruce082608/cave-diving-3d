"""岩岛上的树冠丛：一团团挤在一起的冠层，宽约 6.5 m、高 4.5 m，根部埋进坡里。用来把石灰岩峰披满，不单看一棵树。
要点：由十几个大小不一的叶团拼成，团与团之间是深缝；表面是密密的叶簇，顶上受光的发亮、底下和缝里近黑绿；
几处探出浅色的新叶和细藤。两个变体：a 圆而密，b 高低错落、一侧下垂。用法：jungle.py [look|export]"""
from _lump import *

SETS = {
    'jungle_a': dict(seed=3, n=13, r=3.0, h=2.9, lean=0.),
    'jungle_b': dict(seed=8, n=15, r=3.1, h=3.7, lean=.9),
}


def blobs(o):
    g = np.random.default_rng(o['seed']); out = []
    for i in range(o['n']):
        a, q = i * 2.399963 + g.normal(0, .25), math.sqrt((i + .4) / o['n'])
        x, z = o['r'] * q * math.cos(a) * .82, o['r'] * q * math.sin(a) * .82
        y = o['h'] * (1 - .72 * q ** 1.6) * g.uniform(.72, 1.12) - o['lean'] * max(0, x) * .55
        out.append((np.array([x, y, z]), g.uniform(.78, 1.28) * (1.12 - .32 * q)))
    return out


def field(o):
    B = blobs(o)

    def fn(p):
        d = None
        for c, r in B:
            t = sd_ellipsoid(p, c, (r, r * .74, r)); d = t if d is None else smin(d, t, .16)
            d = smin(d, sd_capsule(p, c, (c[0] * .5, -1.2, c[2] * .5), r * .62, r * .5), .35)
        q, _, i = worley(p, .52, 5, 1.); d = d - .17 * smoothstep(.75, .1, q) * (.5 + i)
        return d + .10 * noise(p, .36, 3) + .05 * noise(p, .17, 4)
    return fn, B


def paint_for(o, B):
    C, R = np.array([b[0] for b in B]), np.array([b[1] for b in B])

    def crown(P):
        d = np.linalg.norm((P[:, None] - C[None]) / R[None, :, None], axis=2); s = np.sort(d, 1); return s[:, 0], s[:, 1] - s[:, 0], d.argmin(1)

    def leaf(P):
        q, e, i = worley(P + .05 * np.stack([noise(P, .2, 11), noise(P, .2, 12), noise(P, .2, 13)], -1), .17, 21, 1.); q2, _, i2 = worley(P, .085, 22, 1.)
        return q, e - q, i, q2, i2

    def paint(P, N):
        q, gap, k = crown(P); l, le, li, l2, li2 = leaf(P); tone = np.random.default_rng(o['seed'] + 9).random(len(B))[k]
        c = mix(rgb('#23401a'), rgb('#4d7430'), np.clip(.35 + .5 * tone + .3 * noise(P, .9, 31), 0, 1)[:, None])
        c = mix(c, rgb('#7f9a45'), (.55 * smoothstep(.45, .9, li) * smoothstep(.5, .15, l))[:, None]); c = mix(c, rgb('#a9b56a'), (.5 * smoothstep(.86, .97, li2) * smoothstep(.45, .1, l2))[:, None])
        shade = smoothstep(.02, .42, gap) * (.42 + .58 * smoothstep(-.35, .75, N[:, 1])) * (.50 + .50 * smoothstep(.02, .26, le)) * (.62 + .38 * smoothstep(-.6, 1.6, P[:, 1]))
        c = mix(c * .12, c, np.clip(shade, 0, 1)[:, None]); return c * (1 + .22 * (li2 - .5))[:, None], .62 + .15 * li

    def height(P, N):
        l, le, li, l2, li2 = leaf(P); return .075 * smoothstep(.55, .05, l) * (.5 + li) + .022 * smoothstep(.5, .05, l2)
    return paint, height


def leaf_tile(w, h):
    """一片阔叶：v 柄 → 尖，中脉浅，叶缘深。"""
    u, v = np.meshgrid((np.arange(w) + .5) / w * 2 - 1, (np.arange(h) + .5) / h); f = pnoise((h, w), 18, 4, 2)
    c = mix(rgb('#3d6a28'), rgb('#7ea644'), np.clip(.35 + .5 * v + .25 * f, 0, 1)[..., None])
    vein = np.abs(np.sin((v * 1.4 - np.abs(u) * .5) * 34)) ** 14 * .6 + np.exp(-(u / .07) ** 2)
    c = mix(c, rgb('#b9cc7c'), (.45 * np.clip(vein, 0, 1))[..., None]); c = c * (1 - .45 * smoothstep(.5, 1., np.abs(u)))[..., None]
    return c, relief(blur(.8 * np.clip(vein, 0, 1) - .6 * u * u, 1.), .3, .3), .42


def sprigs(g, n, size, rect, seed, y0):
    """从冠层表面探出的叶片，折成浅 V，尖端下垂。正反两面。"""
    rng = np.random.default_rng(seed); up = np.clip(g.normals()[g.f].mean(1)[:, 1] * .5 + .72, .30, 1) * (g.v[g.f].mean(1)[:, 1] > -.95)
    P, N, *_ = sprinkle(g, n, rng, up); k = len(P)
    D = unit(N * .8 + rng.normal(0, .55, (k, 3)) + [0, .28, 0]); S = unit(np.cross(D, unit(N + rng.normal(0, .3, (k, 3))) + [1e-3, 0, 0])); U = np.cross(S, D); L = size * rng.uniform(.6, 1.35, k)[:, None]
    q = [P - N * .05, P + D * L * .45 + S * L * .27 + U * L * .05, P + D * L * .45 - S * L * .27 + U * L * .05, P + D * L - np.array([0, 1, 0]) * L * .22, P + D * L * .5 - U * L * .03]
    V = np.stack(q, 1).reshape(-1, 3); uv = np.array([[.5, 0], [1, .45], [0, .45], [.5, 1], [.5, .5]]); uv = np.array(rect[:2]) + uv * (np.array(rect[2:]) - np.array(rect[:2]))
    f = np.array([[0, 3, 1], [0, 2, 3]]); f = np.concatenate([f, f[:, ::-1]]); F = (f[None] + np.arange(k)[:, None, None] * 5).reshape(-1, 3)
    nn = np.repeat(unit(N * .7 + U * .5 + [0, .35, 0]), 5, 0); t = np.repeat(rng.uniform(.72, 1., (k, 1)) * np.clip(.72 + .28 * N[:, 1:2], .4, 1), 5, 0) * np.array([1, 1, .92])
    o = G(V, F, np.tile(uv[f], (k, 1, 1)), np.zeros((len(V), 4)), 0, nn, np.clip(t, 0, 1)); o.fresh = True
    return o


if __name__ == '__main__':
    for name in pick(SETS):
        o = SETS[name]; fn, B = field(o); paint, height = paint_for(o, B); r = o['r'] + 1.9
        hi = from_sdf(fn, (-r, -1.4, -r), (r, o['h'] + 1.9, r), .115, 1); a = unwrap(decimate(hi, 2300), 70, .006); base = [wrap(a)]
        for n in (400, 64):
            base.append(tidy(wrap(decimate(Geo(base[-1].v, base[-1].f, base[-1].uv, base[-1].rig), n))))
        S = 896; t = bake(a, S, lambda P, N, i: paint(P, N), lambda P, N, i: height(P, N), 1.15); lin = lambda q: np.where(q <= .04045, q / 12.92, ((q + .055) / 1.055) ** 2.4)
        A = Atlas(1024); A.put(0, 0, lin(t['color'][::-1] / 255.) * .98, t['normal'][::-1] / 127.5 - 1, t['rough'][::-1] / 255.); rl = A.put(904, 4, *leaf_tile(224, 440), ss=2); tex = A.done(1024)
        lods = []
        for k, (n, z) in enumerate(((2300, .27), (560, .53), (52, 1.35))):
            b = base[k]; b.uv = b.uv * S / 1024; g = tidy(fuse(b, sprigs(wrap(hi) if k == 0 else base[0], n, z, rl, 30 + k, 0)))
            g.rig[:, 0] = np.clip((np.arctan2(g.v[:, 2], g.v[:, 0]) / tau) % 1, 0, 1); g.rig[:, 1] = np.clip((g.v[:, 1] + .3) / (o['h'] + 1.5), 0, 1) ** 1.4 * .55; g.rig[:, 3] = .7; lods.append(g)
        ship(name, lods, tex, reach=1.3, floor=-.4, gamma=.8, lo=.30, samples=24, soft=0., rig='plant', length=o['h'] + 1.6, views=((20, 16), (110, 40), (0, 80), (40, 12, 3., (1.2, 1.8, 1.2))), size=560)
