"""指状滨珊瑚：两厘米粗的圆头指枝挤成一丛，0.5 m。整丛由距离场融成一体，枝根相连；皮上密布一毫米多的小杯，指尖浅、根部是长藻的老枝。
用法：coral_finger.py [quick|export] [lod] [clay]"""
from _hardcoral import *

W, H, STEP = .50, .30, .0031
BASE = '#f2ecc4'                # 贴图底色（指尖），其余深浅走顶点乘色
LIVE = [(0, '#f4eeca'), (.006, '#efe5b0'), (.020, '#d3c070'), (.045, '#ab9444'), (.085, '#8d7836'), (.13, '#6f6032'), (.20, '#5a5030')]
DENS, SPLIT = .164, .72         # 贴图整边对应米数；下 72% 是活皮，上面是老骨架


def rim(a, seed):
    return 1 + .10 * np.sin(2 * a + seed) + .08 * np.sin(3 * a + 1.7 * seed) + .05 * np.sin(5 * a + 2.9 * seed)


def bezier(a, b, c, d, n):
    t = np.linspace(0, 1, n)[:, None]
    return a * (1 - t) ** 3 + 3 * b * t * (1 - t) ** 2 + 3 * c * t * t * (1 - t) + d * t ** 3


def mound(x, z, seed):
    """老枝堆成的矮丘面高。"""
    r = np.hypot(x, z) / (W * .37 * rim(np.arctan2(z, x), seed))
    return H * .42 * np.sqrt(np.clip(1 - r ** 2.3, 0, 1)) - .12 * smoothstep(.88, 1.06, r)


def colony(seed):
    """先在穹顶上撒指尖，再两三根并成一支往丘里长。返回胶囊表与指尖。"""
    rng = np.random.default_rng(seed)
    # 穹顶按面积均匀撒点，间距不一
    n = 6000
    ph, a = np.arccos(rng.uniform(math.cos(1.52), 1, n)), rng.random(n) * tau
    R = W * .455 * rim(a, seed)
    c = np.stack([np.sin(ph) * np.cos(a) * R, np.cos(ph) ** .85 * H * (1 + .16 * noise(np.stack([np.cos(a) * ph, 0 * a, np.sin(a) * ph], 1), .8, seed)), np.sin(ph) * np.sin(a) * R], 1)
    gap, take = rng.uniform(.039, .055, n), []
    for i in range(n):
        if not take or np.linalg.norm(c[take] - c[i], axis=1).min() > gap[i]:
            take.append(i)
    tip, a, ph = c[take], a[take], ph[take]
    tip[:, 1] = np.maximum(tip[:, 1] + rng.normal(0, .010, len(tip)), .020)
    r = np.sin(ph)
    d = np.stack([np.cos(a) * r ** 1.8 * 1.0, 1.05 - .55 * r ** 5, np.sin(a) * r ** 1.8 * 1.0], 1) + rng.normal(0, .15, (len(a), 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    p = tip
    # 相邻的指尖并枝
    k = int(len(p) / 2.35)
    cen = tip[rng.choice(len(p), k, replace=False)]
    for _ in range(8):
        lab = cKDTree(cen).query(tip)[1]
        cen = np.stack([tip[lab == j].mean(0) if (lab == j).any() else cen[j] for j in range(k)])
    S, line = [], []
    def tube_(pts, rad):
        for i in range(len(pts) - 1):
            S.append((*pts[i], *pts[i + 1], rad[i], rad[i + 1]))
    for j in range(k):
        m = np.nonzero(lab == j)[0]
        if not len(m):
            continue
        dm = d[m].mean(0); dm /= np.linalg.norm(dm)
        node = tip[m].mean(0) - dm * rng.uniform(.050, .085)
        th = rng.uniform(.0098, .0122)
        gy = mound(node[0], node[2], seed)
        root = node - dm * np.array([1, 1, 1]) * max(.05, (node[1] - gy) + .03)
        tube_(bezier(root, root + dm * .02, node - dm * .02, node, 5), np.linspace(th * 1.15, th * 1.05, 5))
        for i in m:
            L = np.linalg.norm(tip[i] - node)
            t = th * rng.uniform(.88, 1.10)
            e = tip[i] - d[i] * t
            path = bezier(node, node + (d[i] * .4 + (tip[i] - node) / L) * L * .28, e - d[i] * L * .34, e, 6)
            path[1:-1] += rng.normal(0, .0016, (4, 3))
            rad = t * np.array([.95, .93, .97, 1.02, 1.07, 1.]) * (1 + rng.normal(0, .035, 6))
            tube_(path, rad); line.append((root, node, tip[i], t))
            u = rng.random()
            if u < .30:                                     # 正要分叉的双头指尖
                s = np.cross(d[i], rng.normal(0, 1, 3)); s /= np.linalg.norm(s)
                for q_ in (-1, 1):
                    S.append((*(e - d[i] * .004), *(e + s * q_ * t * rng.uniform(.55, .85) + d[i] * t * rng.uniform(.15, .7)), t * .9, t * rng.uniform(.72, .86)))
            elif u < .48 and L > .05:                       # 侧面冒出的小芽
                f = rng.uniform(.35, .7); c = path[int(f * 5)]
                s = np.cross(d[i], rng.normal(0, 1, 3)); s /= np.linalg.norm(s)
                h = rng.uniform(.012, .024)
                S.append((*c, *(c + (s * .8 + d[i] * .6) * h), t * .9, t * .78))
    return np.array(S), tip, line


def build(seed):
    S, tip, line = colony(seed)
    vol = Volume((-W * .66, -.034, -W * .66), (W * .66, H * 1.32, W * .66), STEP)
    P = vol.pts()
    y = mound(P[..., 0], P[..., 2], seed)
    md = (P[..., 1] - y - .010 * fbm(P, .055, seed + 3, 3)) * .62      # 丘面上是断枝似的疙瘩
    vol.d = np.minimum(vol.d, md)
    vol.cap(S, .0085)
    near = np.abs(vol.d) < .02
    vol.d[near] += (.0011 * noise(P[near], .013, seed + 5) + .0011 * noise(P[near], .030, seed + 6))
    return vol, tip, line


def colour(g, part, tip, seed):
    """顶点乘色：离指尖越远越深，整丛有黄绿深浅；接近老枝的地方压到藻垫的颜色。"""
    v, n = g.v, g.normals()
    dist = np.maximum(cKDTree(tip).query(v)[0] - .009, 0) * (1 + .25 * noise(v, .05, seed + 9))
    c = ramp(dist, LIVE)
    big = noise(v, .16, seed + 10)[:, None]
    c = c * (1 + big * np.array([.07, .10, -.10])) * (.93 + .07 * n[:, 1:2])
    t = mix(c, rgb('#4b432d'), np.maximum(smoothstep(.060, .016, above(v, seed)), g.rig[:, 0] * .45)[:, None])
    dead = np.repeat((.86 + .2 * noise(v, .04, seed + 11))[:, None], 3, 1)
    return np.where(part[:, None] == 0, tone_to(BASE, t), np.clip(dead, 0, 1))


def above(v, seed):
    return v[:, 1] - mound(v[:, 0], v[:, 2], seed) + .012 * noise(v, .03, seed + 12)


def coarse(k, line, vol, seed):
    """粗的两级：直棱柱指枝加低面丘。"""
    R, N, T, t = (np.array([q[i] for q in line]) for i in range(4))
    rng = np.random.default_rng(1)
    if k == 1:
        big = rng.random(len(T)) < .80
        g = [rods((N * .75 + R * .25)[m], T[m], t[m] * 1.2, t[m] * 1.36, n, .95) for m, n in ((big, 4), (~big, 3)) if m.any()]
        m, n = 5, 13
    else:
        # 远处：挑分布均匀的三十来根，加粗，丘面抬高补满
        i = [int(np.argmax(T[:, 1]))]
        while len(i) < 31:
            i.append(int(np.argmax(np.linalg.norm(T[:, None] - T[i], axis=-1).min(1))))
        g = [rods((N * .5 + R * .5)[i], T[i] * 1.01, t[i] * 1.9, t[i] * 2.3, 3, 1.)]
        m, n = 3, 9
    s = np.linspace(0, 1, m) ** .8
    a = np.arange(n) / n * tau
    r = s[:, None] * W * .37 * rim(a, seed) * (1.0 if k == 1 else 1.12)
    x, z = r * np.cos(a), r * np.sin(a)
    y = np.where(s[:, None] == 1, -.034, mound(x, z, seed) + (.0 if k == 1 else .055 * (1 - s[:, None] ** 2)))
    P = np.stack([x, y, z], -1); P[0] = P[0].mean(0)
    b = drop_slivers(Geo(P.reshape(-1, 3), quads(P, True)), 1e-9)
    b = outward_faces(b, np.array([[0, -.05, 0.]]))
    b.mat[:] = 1 if k == 1 else 0
    b.rig[:, 0] = 1                                         # 记号：丘面压暗
    out = join(*g, b)
    return with_normals(out, Geo.normals(out))


def texture(seed):
    K, A = 2 if QUICK else 3, Atlas(1024)
    mm = DENS * 1000 / 1024 / K
    w, h = 1024 * K, int(1024 * SPLIT) * K
    c, hh, r = pores(w, h, mm, seed, 1.62, BASE)
    A.put(0, 0, *shrink3((c, bumpmap(hh, mm, mm, 1., True, True), r), K))
    h2 = 1024 * K - h
    c, hh, r = turf(h2, w, K, seed + 50)
    A.put(0, h // K, *shrink3((c, bumpmap(hh, K, K, .8, True, True), r), K))
    return A.done(768)


if __name__ == '__main__':
    t0 = time.time(); SEED = 37
    vol, tip, line = build(SEED)
    g0 = vol.mesh()
    print('指尖', len(tip), '密网', g0.tris, round(time.time() - t0, 1), 's')
    lods, rgbs = [], []
    g0 = decimate(g0, 60000)
    for k, (n, size) in enumerate(((8600, .030), (1800, .06), (320, .14))):
        if k == 0:
            w = smoothstep(.11, .015, cKDTree(tip).query(g0.v)[0]) * smoothstep(-.02, .06, above(g0.v, SEED) + .02)
            g = finish_volume(vol, g0, n, 1.2, w, .0002)
            g, _ = cut_iso(g, .5 + (.015 - above(g.v, SEED)) * 12)
            g = with_normals(g, vol.normal(g.v, 1.2))
        else:
            g = coarse(k, line, vol, SEED)
        g, part = halves(g)
        chart_by(g, {0: (size, DENS, (.002, .002, .998, SPLIT - .004)), 1: (size * 1.2, DENS, (.002, SPLIT + .004, .998, .998))}, SEED + k)
        rgbs.append(colour(g, part, tip, SEED)); lods.append(g)
    check('finger', lods)
    print('网格', round(time.time() - t0, 1), 's')
    if 'clay' in sys.argv:
        preview('coral_finger_clay', lods[0], views=((30, 14), (75, 40), (0, 80), (20, 20, 4.2, (.05, H * .72, .12))), size=600); sys.exit()
    tex = texture(500)
    ao = ao_lods(lods, .10, 32 if QUICK else 64)
    tint = set_tint(lods, ao, rgbs, .1)
    print('贴图遮蔽', round(time.time() - t0, 1), 's')
    if not QUICK:
        export('coral_finger', lods, tex, tint, rig='static', length=round(float(lods[0].v[:, 1].max()), 3), width=W)
    if not NOPREV:
        preview('coral_finger', lods[0], tex, tint[0], views=((30, 14), (75, 40), (0, 80), (20, 20, 4.2, (.05, H * .72, .12))), size=700)
    if 'lod' in sys.argv:
        lodview('coral_finger', lods, tint, tex)
