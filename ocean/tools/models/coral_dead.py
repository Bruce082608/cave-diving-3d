"""死珊瑚碎枝堆：断掉的鹿角枝横七竖八铺成 0.8 m 的薄堆，裹着粉色壳状藻、藻垫，断口露白。用来填礁石间的空地。
用法：coral_dead.py [quick|export] [lod] [clay]"""
from _hardcoral import *

W, SEED = .80, 63
M, PAD = .20, (.030, .0085)                     # 贴图整边米数、无缝留边（横为枝长方向）
BOX = [(.5, 0, 1, .5), (0, .5, 1, .765625), (0, .765625, 1, 1), (0, 0, .5, .5)]     # 粉壳、藻垫、露骨、细碎枝铺底
MG = .58                                       # 铺底一块对应 .29 米
CELL = .005


class Heap:
    """高度场堆放：每根枝找到能搁住的两点，再把自己的背加进高度场。"""
    def __init__(self, seed):
        self.n = int(W * 1.3 / CELL)
        x = (np.arange(self.n) - self.n / 2) * CELL
        X, Z = np.meshgrid(x, x, indexing='ij')
        self.X, self.Z = X, Z
        self.h = bed(X, Z, seed)

    def at(self, x, z):
        i = np.clip(np.stack([np.ravel(x), np.ravel(z)]) / CELL + self.n / 2, 0, self.n - 1.01)
        return ndi.map_coordinates(self.h, i, order=1, mode='nearest').reshape(np.shape(x))

    def rest(self, c, d, L, r):
        """中心 c、水平方向 d、长 L 的直枝，返回搁稳后两端高度。"""
        s = np.linspace(-.5, .5, 25) * L
        y = self.at(c[0] + d[0] * s, c[1] + d[1] * s) + r * .80
        best = None                                         # 过重心两侧各一点、又压不进地形的最低直线
        for i in np.nonzero(s < -.02 * L)[0]:
            for j in np.nonzero(s > .02 * L)[0]:
                k = (y[j] - y[i]) / (s[j] - s[i])
                if abs(k) < .75 and (y[i] + k * (s - s[i]) >= y - r * .22).all():
                    m = y[i] - k * s[i]
                    if best is None or m < best[0]: best = (m, k)
        return best if best else (y.max(), 0.)

    def add(self, a, b, r):
        d = b - a; L2 = d[0] ** 2 + d[2] ** 2 + 1e-9
        t = np.clip(((self.X - a[0]) * d[0] + (self.Z - a[2]) * d[2]) / L2, 0, 1)
        q = (self.X - a[0] - t * d[0]) ** 2 + (self.Z - a[2] - t * d[2]) ** 2
        m = q < r * r
        self.h[m] = np.maximum(self.h[m], (a[1] + t * d[1])[m] + np.sqrt(r * r - q[m]))


def outline(a):
    return 1 + .10 * np.sin(2 * a + .7) + .09 * np.sin(3 * a + 2.) + .05 * np.sin(5 * a + 4.)


def bed(x, z, seed):
    r = np.hypot(x, z) / (W * .425 * outline(np.arctan2(z, x)))
    p = np.stack([x, 0 * x, z], -1)
    return .030 * (1 - r ** 2) * (r < 1) + (.012 * noise(p, .16, seed) + .007 * noise(p, .06, seed + 1)) * smoothstep(1.15, .7, r) - .06 * smoothstep(.84, 1.08, r)


def pieces(seed, count):
    rng = np.random.default_rng(seed)
    H, out = Heap(seed), []
    for k in range(count):
        big = 1 - k / count
        L = rng.uniform(.055, .122) * (.65 + .95 * big ** 1.2) * (1.25 if rng.random() < .12 else 1)
        r = rng.uniform(.0062, .0108) * (.80 + .42 * big)
        best = None
        for _ in range(5 if k > 25 else 2):                 # 往低处填，不堆成塔
            rho = rng.random() ** .46 * .99
            a = rng.random() * tau
            c = np.array([math.cos(a), math.sin(a)]) * rho * W * .47 * outline(a) * (1 - .22 * L / .15)
            yw = rng.random() * tau
            d = np.array([math.cos(yw), math.sin(yw)])
            y, sl = H.rest(c, d, L, r)
            if best is None or y + abs(sl) * L * .3 < best[0]: best = (y + abs(sl) * L * .3, c, d, y, sl)
        _, c, d, y, sl = best
        ax = np.array([d[0], sl, d[1]]); ax /= np.linalg.norm(ax)
        mid = np.array([c[0], y, c[1]])
        side = np.cross(ax, [0, 1, 0]); side /= np.linalg.norm(side); up = np.cross(side, ax)
        bow = rng.normal(0, .05) * L
        n = 4 if L > .11 else 3
        t = np.linspace(-.5, .5, n)
        path = mid + ax * (t * L)[:, None] + side * (bow * (1 - 4 * t ** 2))[:, None] + rng.normal(0, r * .20, (n, 3))
        taper = np.linspace(1.22, rng.uniform(.42, .85), n) * (1 + rng.normal(0, .08, n))
        subs = []
        for _ in range(int(rng.choice([0, 1, 2, 3], p=[.20, .38, .28, .14]))):  # 残留的侧枝茬
            f = rng.uniform(.15, .85); q = path[0] * (1 - f) + path[-1] * f
            w = side * rng.choice([-1, 1]) * rng.uniform(.5, 1) + up * rng.uniform(-.1, .75) + ax * rng.uniform(.3, .9)
            w /= np.linalg.norm(w)
            subs.append((q, q + w * rng.uniform(.014, .042) * (.7 + .6 * big), r * rng.uniform(.62, .85)))
        H.add(path[0], path[-1], r)
        for q0, q1, rr in subs: H.add(q0, q1, rr)
        out.append(dict(path=path, r=r * taper, subs=subs, kind=int(rng.choice(3, p=[.27, .35, .38])), seed=int(rng.integers(1 << 30)), low=k / count, L=L))
    return out


def rod(path, rad, n, box, rng, tone, cap=(0, 1), blunt=.35, wob=.08):
    """一截断枝：多边管，两端是不平的断口。"""
    m = len(path)
    T, N, B = frames(path) if m > 2 else frames(np.stack([path[0], (path[0] + path[1]) / 2, path[1]]))
    if m == 2: T, N, B = T[[0, 2]], N[[0, 2]], B[[0, 2]]
    a = np.arange(n) / n * tau + rng.random() * tau
    rr = rad[:, None] * (1 + rng.normal(0, wob, (m, n)))
    e = np.cos(a)[None, :, None] * N[:, None] + np.sin(a)[None, :, None] * B[:, None]
    P = path[:, None] + e * rr[..., None]
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    u = np.arange(n + 1) / n * tau * rad.mean()
    V, vn = [P.reshape(-1, 3)], [e.reshape(-1, 3)]
    f = quads(P, True)
    X = np.stack([np.repeat(s[:, None], n, 1), np.repeat(u[None, :n], m, 0)], -1).reshape(-1, 2)[f]
    # 绕回第一列的面用 u 的末端
    j = f % n
    wrapf = (j.max(1) == n - 1) & (j.min(1) == 0) & (n > 2)
    X[..., 1] = np.where(wrapf[:, None] & (j == 0), u[-1], X[..., 1])
    F, XY = [f], [X]
    tint = np.repeat(tone[None], m * n, 0)
    if cap:
        for q, sg in [((0, -1), (m - 1, 1))[i] for i in cap]:
            o = sum(len(x) for x in V)
            c = path[q] + T[q] * sg * rad[q] * blunt * rng.uniform(-.4, 1.)
            V += [P[q], c[None]]; vn += [e[q] * .45 + T[q] * sg, (T[q] * sg)[None]]
            k = np.arange(n); k1 = (k + 1) % n
            ff = np.stack([o + k, o + k1, o + n + 0 * k], 1)
            pl = np.stack([np.cos(a) * rad[q], np.sin(a) * rad[q]], 1)
            F.append(ff); XY.append(np.stack([pl[k], pl[k1], 0 * pl], 1))
            tint = np.concatenate([tint, np.repeat(np.clip(tone * 1.06, 0, 1)[None], n + 1, 0)])
    V = np.concatenate(V); vn = np.concatenate(vn); F = np.concatenate(F); XY = np.concatenate(XY) + rng.random(2) * 3
    g = NGeo(V, F); g.vn = vn / np.linalg.norm(vn, axis=1, keepdims=True)
    x, y, z = (V[F[:, i]] for i in range(3))
    bad = (np.cross(y - x, z - x) * g.vn[F].sum(1)).sum(1) < 0
    F[bad] = F[bad][:, ::-1]; XY[bad] = XY[bad][:, ::-1]
    g.f = F
    g.rig[:, :3] = tint; g.rig[:, 3] = 1
    tmp = Geo(np.zeros((len(F) * 3, 3)), np.arange(len(F) * 3).reshape(-1, 3))
    g.uv = padtile(tmp, XY.reshape(-1, 2), BOX[box], M, PAD).uv
    return g


def lump(c, r, seed, box, tone, sub):
    """滚圆的碎块。"""
    v, f = ico(sub)
    k = r * (1 + .45 * noise(v, .9, seed) + .22 * noise(v, .45, seed + 1))
    p = v * k[:, None] * np.array([1.2, .72, 1.]) @ rot([0, 1, 0], seed) + c
    g = Geo(p, f); g.rig[:, :3] = tone; g.rig[:, 3] = 1
    g = charts(g, .04, seed, M, (BOX[box][0] + .004, BOX[box][1] + .004, BOX[box][2] - .004, BOX[box][3] - .004), 1.)
    return with_normals(g, Geo.normals(g))


def ico(sub):
    v = np.array([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1.]])
    f = np.array([[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]])
    for _ in range(sub):
        V, F, cut = [p for p in v], [], {}
        def mid(a, b):
            k = (min(a, b), max(a, b))
            if k not in cut:
                m = V[a] + V[b]; cut[k] = len(V); V.append(m / np.linalg.norm(m))
            return cut[k]
        for a, b, c in f:
            x, y, z = mid(a, b), mid(b, c), mid(c, a)
            F += [(a, x, z), (x, b, y), (z, y, c), (x, y, z)]
        v, f = np.array(V), np.array(F)
    return v, f


def ground(m, n, seed, k):
    a, s = np.arange(n) / n * tau, np.linspace(0, 1, m) ** .7
    r = s[:, None] * W * .425 * outline(a)
    x, z = r * np.cos(a), r * np.sin(a)
    P = np.stack([x, bed(x, z, seed) + (.004 if k < 2 else .030 * (1 - s[:, None] ** 2)), z], -1)
    P[-1, :, 1] = -.045
    if k == 0: P[1:-1] += np.random.default_rng(3).normal(0, .006, P[1:-1].shape)
    P[0] = P[0].mean(0)
    g = outward_faces(drop_slivers(Geo(P.reshape(-1, 3), quads(P, True)), 1e-9), np.array([[0, -.6, 0.]]))
    g = with_normals(g, Geo.normals(g))
    g.rig[:] = 1; g.rig[:, :3] = .85 if k < 2 else .95
    return lattice(g, g.v[:, [0, 2]] + .11, BOX[3], MG)


TONES = [('#f6efe2', '#e2d8c6', '#d6c6b4', '#f3e2d4'), ('#ece6cf', '#c9c3a4', '#b9ac90', '#dcd6b4'), ('#efe6d4', '#d6cbb2', '#c2b698', '#e4d9c0')]


def build(level, ps, lumps):
    gs = []
    if level == 2:
        w = np.array([p['L'] * (1.3 - .5 * (p['path'][:, 1].mean() < .05)) for p in ps])
        keep = set(np.argsort(-w)[:33].tolist())
    for i, p in enumerate(ps):
        rng = np.random.default_rng(p['seed'])
        tone = rgb(TONES[p['kind']][int(rng.integers(0, 4))]) * (.66 + .34 * smoothstep(-.01, .07, p['path'][:, 1].mean())) * rng.uniform(.82, 1.0)
        if level == 0:
            gs.append(rod(p['path'], p['r'], 6 if p['r'][0] > .0125 else 5, p['kind'], rng, tone))
            for a, b, r in p['subs']:
                gs.append(rod(np.stack([a, b]), np.array([r * 1.1, r * .82]), 4, p['kind'], rng, tone, (1,), .6))
        elif level == 1:
            if p['L'] < .072: continue
            gs.append(rod(p['path'][[0, -1]], p['r'][[0, -1]] * 1.25, 3, p['kind'], rng, tone, (0, 1) if p['L'] > .1 else (), 0, 0))
            for a, b, r in p['subs'][:1 if p['L'] > .11 else 0]:
                gs.append(rod(np.stack([a, b]), np.array([r, r * .8]) * 1.2, 3, p['kind'], rng, tone, (), 0, 0))
        elif i in keep:
            gs.append(rod(p['path'][[0, -1]], p['r'][[0, -1]] * 1.6, 3, p['kind'], rng, tone, (), 0, 0))
    for c, r, s, b in lumps:
        if level < 1: gs.append(lump(c, r, s, b, np.array([.85, .83, .8]), 1 if level == 0 else 0))
    gs.append(ground(*((5, 22), (3, 13), (3, 10))[level], SEED, level))
    return join(*gs)


def texture(seed):
    K, A = 2 if QUICK else 3, Atlas(1024)
    mm = M * 1000 / 1024 / K
    def bone(w, h, sd):
        """磨蚀的珊瑚骨架：杯口磨平成浅窝，表面是细孔。"""
        q = scatter(w * mm, h * mm, 2.6, 4.4, sd, True, True)
        d = np.full((h, w), 9.)
        for x, y, g in q:
            k = int(3 / mm); cy, cx = int(y / mm), int(x / mm); rr = g * .26
            yy, xx = np.mgrid[cy - k:cy + k + 1, cx - k:cx + k + 1]
            e = np.hypot(xx - x / mm, yy - y / mm) * mm / rr
            d[yy % h, xx % w] = np.minimum(d[yy % h, xx % w], e)
        f = pnoise((h, w), 1.1 / mm, sd + 1, 2)
        big = pnoise((h, w), 11 / mm, sd + 2, 3)
        return smoothstep(.75, .45, d), np.exp(-((d - 1.05) / .3) ** 2), f, big
    def make(kind):
        def fn(w, h, sd):
            hole, ring, f, big = bone(w, h, sd)
            wear = smoothstep(-.5, .6, big)                 # 磨蚀程度不一
            if kind == 0:                                   # 粉色壳状珊瑚藻：一层厚漆，边缘发白，斑驳
                b, c2 = pnoise((h, w), 9 / mm, sd + 3, 3), pnoise((h, w), 20 / mm, sd + 4, 2)
                c = mix(rgb('#8f6a69'), rgb('#b58f8a'), np.clip(.5 + .8 * b + .1 * f, 0, 1)[..., None])
                c = mix(c, rgb('#cfb3a6'), (smoothstep(.35, .8, b + .15 * f) * .7)[..., None])
                g = smoothstep(-.12, .22, c2 + .16 * f + .25 * b)
                c = mix(c, ramp(f * .5 + .5, [(0, '#5a5337'), (1, '#8a8060')]), (g * .85)[..., None])
                lip = np.exp(-((g - .3) / .2) ** 2) * (g > .02)
                c = mix(c, rgb('#dccabb'), (lip * .4)[..., None])
                H = ring * .20 * wear - hole * .55 * wear + b * .35 + f * .05 - g * .25
            elif kind == 1:                                 # 藻垫：褐绿短绒，夹沙
                b, t = pnoise((h, w), 7 / mm, sd + 3, 3), pnoise((h, w), .7 / mm, sd + 4, 1, .35)
                c = ramp(np.clip(.5 + .55 * b + .22 * t + .1 * f, 0, 1), [(0, '#3b3722'), (.4, '#665d3b'), (.7, '#877c55'), (1, '#b0a47d')])
                c = mix(c, rgb('#5c6b30'), (smoothstep(.2, .7, pnoise((h, w), 14 / mm, sd + 5, 2)) * .55)[..., None])
                c = mix(c, rgb('#b27a86'), (smoothstep(.45, .8, pnoise((h, w), 12 / mm, sd + 6, 2)) * .7)[..., None])
                H = b * .5 + t * .16 + f * .10 - hole * .25 * wear
            else:                                           # 露白的骨头：奶白灰，孔里积藻
                b = pnoise((h, w), 10 / mm, sd + 3, 3)
                c = ramp(np.clip(.55 + .5 * b + .1 * f, 0, 1), [(0, '#948b70'), (.5, '#c4baa0'), (1, '#e8e0cc')])
                c = mix(c, rgb('#7f8453'), (smoothstep(.1, .6, pnoise((h, w), 16 / mm, sd + 5, 2)) * .5)[..., None])
                H = ring * .30 - hole * .75 + b * .25 + f * .08
            c = c * (1 - hole * wear * (.62 if kind != 1 else .3))[..., None] * (1 + .10 * ring + .07 * f)[..., None]
            return np.clip(c, 0, 1), bumpmap(H, mm, mm, 1., True, True), np.clip(.84 - (.14 if kind == 0 else 0) + .06 * f, .5, .97)
        return fn
    def grit(w, h, sd):                                     # 铺底：指节长的细碎枝，一根压一根
        mm = MG * 1000 / 1024 / K
        rng = np.random.default_rng(sd)
        H, own, sh = np.full((h, w), -2.), np.full((h, w), -1), np.zeros((h, w))
        n = int(w * h * mm * mm / 60)
        col = np.stack([ramp(rng.random(n), [(0, '#5c5438'), (.4, '#8b8060'), (.75, '#b3a888'), (1, '#d8cdb2')]), np.repeat(rgb('#a87c7c')[None], n, 0)], 0)[(rng.random(n) < .2).astype(int), np.arange(n)]
        for i in range(n):
            L, r, a = rng.uniform(7, 30), rng.uniform(2.0, 4.4), rng.random() * math.pi
            cx, cy, z = rng.random() * w, rng.random() * h, i / n * 2.6
            k = int((L / 2 + r) / mm) + 2
            yy, xx = np.mgrid[int(cy) - k:int(cy) + k + 1, int(cx) - k:int(cx) + k + 1]
            x, y = (xx - cx) * mm, (yy - cy) * mm
            t, d = x * math.cos(a) + y * math.sin(a), -x * math.sin(a) + y * math.cos(a)
            rr = r * (1 - .25 * t / L + .10 * np.sin(t * 1.7 + i))
            q = np.where(np.abs(t) < L / 2, np.abs(d) / rr, 9)
            v = np.where(q < 1, z + np.sqrt(np.clip(1 - q * q, 0, 1)) * r * .9, -9)
            Y, X = yy % h, xx % w; m = v > H[Y, X]
            H[Y[m], X[m]] = v[m]; own[Y[m], X[m]] = i; sh[Y[m], X[m]] = q[m]
        f, hole = pnoise((h, w), 1.6 / mm, sd + 3, 2), 0 * H
        t = pnoise((h, w), 6 / mm, sd + 4, 2)
        c = np.where(own[..., None] >= 0, col[own], rgb('#3a3524')) * (1 + .12 * f + .16 * t)[..., None] * (1 - .4 * hole)[..., None]
        c = mix(c, rgb('#625c39'), (smoothstep(.1, .7, t) * .5)[..., None])
        cav = H - ndi.gaussian_filter(H, 2.2 / mm, mode='wrap')
        c = c * np.clip(.92 + cav * .28, .28, 1.1)[..., None]
        return np.clip(c, 0, 1), bumpmap(ndi.gaussian_filter(H, .8, mode='wrap') - hole * .3 + f * .06, mm, mm, .85, True, True), np.full((h, w), .9)
    for k, (x0, y0, x1, y1) in enumerate(BOX):
        x, y, w, h = (int(round(q * 1024)) for q in (x0, y0, x1 - x0, y1 - y0))
        p = [0, 0] if k == 3 else [int(round(q / M * 1024)) for q in PAD]
        A.put(x, y, *padded(shrink3((grit if k == 3 else make(k))((w - 2 * p[0]) * K, (h - 2 * p[1]) * K, seed + 10 * k), K), p))
    return A.done(768)


if __name__ == '__main__':
    t0 = time.time()
    ps = pieces(SEED, 162)
    rng = np.random.default_rng(8)
    lumps = []
    for k in range(7):
        a, q = rng.random() * tau, math.sqrt(rng.random()) * .8
        x, z = np.cos(a) * q * W * .45, np.sin(a) * q * W * .45
        r = rng.uniform(.014, .028)
        lumps.append((np.array([x, bed(np.array([x]), np.array([z]), SEED)[0] + r * .9 + .018, z]), r, k * 7 + 3, int(rng.integers(0, 2))))
    lods = [build(k, ps, lumps) for k in range(3)]
    check('dead', lods)
    print('网格', round(time.time() - t0, 1), 's')
    V = ((25, 20), (110, 45), (0, 85), (30, 32, 4, (.08, .06, .16)))
    if 'clay' in sys.argv:
        preview('coral_dead_clay', lods[0], views=V, size=600); sys.exit()
    tex = texture(300)
    tint = take_tint(lods, ao_lods(lods, .06, 32 if QUICK else 64, lo=.15), 0.)
    print('贴图遮蔽', round(time.time() - t0, 1), 's')
    if not QUICK:
        export('coral_dead', lods, tex, tint, rig='static', length=round(float(lods[0].v[:, 1].max()), 3), width=W)
    if not NOPREV:
        preview('coral_dead', lods[0], tex, tint[0], views=V, size=700)
    if 'lod' in sys.argv:
        lodview('coral_dead', lods, tint, tex, el=28)
