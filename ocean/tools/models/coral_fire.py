"""火珊瑚（多孔螅）：一厘米厚的直立板，板缘长成指状的疙瘩，芥末黄、梢头发白；表面光滑，只有针尖大的孔，0.6 m。
用法：coral_fire.py [quick|export] [lod] [clay]"""
from _hardcoral import *

W, H, SEED = .60, .36, 33
BASE = '#f8f0da'
M, PAD = .17, (.022, .030)
BOX, OLD = (0, 0, 1, .78125), (.004, .787, .996, .996)


def rim(a):
    return 1 + .12 * np.sin(2 * a + .4) + .07 * np.sin(3 * a + 5.) + .04 * np.sin(5 * a + 2.)


def mound(x, z):
    r = np.hypot(x, z) / (W * .38 * rim(np.arctan2(z, x)))
    return H * .20 * np.sqrt(np.clip(1 - r ** 2.2, 0, 1)) - .07 * smoothstep(.86, 1.08, r)


class Blade:
    def __init__(self, line, seed, tall):
        rng = np.random.default_rng(seed)
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
        self.f, self.L, self.seed = CubicSpline(s, ndi.gaussian_filter1d(line, 1.5, axis=0, mode='nearest')), s[-1], seed
        self.h = tall * rng.uniform(.78, 1.12)
        self.a = rng.uniform(.03, .06, 2)
        self.lean = rng.normal(0, .022)
        # 板缘的指状突：位置、宽、高各不相同，彼此挨着
        x, F = rng.uniform(-.01, .01), []
        while x < s[-1] + .01:
            w = rng.uniform(.009, .019)
            F.append((x + w, w, rng.uniform(.25, 1.) ** 1.4 * .060)); x += w * rng.uniform(1.6, 2.1)
        self.F = F

    def edge(self, s):
        """指突轮廓：圆头，之间是尖一点的缺口。"""
        e = np.zeros_like(s)
        for c, w, h in self.F:
            e = np.maximum(e, h * np.sqrt(np.clip(1 - ((s - c) / w) ** 2, 0, 1)) ** .8)
        return e

    def stations(self, step, kind):
        """沿板长取列：细级别卡在每个指突的两肩和缺口上，圆头才圆。"""
        if kind == 2:
            return np.linspace(0, self.L, max(3, int(round(self.L / step)) + 1))
        q = [0, self.L]
        for i, (c, w, h) in enumerate(self.F):
            q += [c - w * .62, c, c + w * .62] if kind == 0 and w > .013 else [c - w * .5, c + w * .5] if kind == 0 else [c]
            if i + 1 < len(self.F): q.append((c + w + self.F[i + 1][0] - self.F[i + 1][1]) / 2)
        q = np.sort(np.array([x for x in q if 0 <= x <= self.L]))
        keep = [0]
        for i in range(1, len(q)):
            if q[i] - q[keep[-1]] > step * .42: keep.append(i)
        q = q[keep]; q[-1] = self.L
        return q

    def grid(self, s, rows, knob=1.):
        n = len(s); u = s / self.L
        b = self.f(s); r = np.hypot(b[:, 0], b[:, 1]) / (W * .42)
        d = np.gradient(b, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); nn = np.stack([-d[:, 1], d[:, 0]], 1)
        q = np.stack([b[:, 0], 0 * u + self.seed, b[:, 1]], -1)
        end = np.sqrt(np.clip(np.minimum(s / self.a[0], (self.L - s) / self.a[1]), 0, 1)); end = np.where(end < 1, 1 - (1 - end) ** 1.7, 1)
        body = self.h * (.20 + .80 * end) * (1 + .20 * noise(q, .10, 5)) * (1 - .34 * r ** 2.2)
        k = self.edge(s) * knob * (.35 + .65 * end)
        y0 = np.maximum(mound(b[:, 0], b[:, 1]), -.008) - .018
        T = np.asarray(rows)[:, None]
        w1, w2 = noise(q, .11, 7), noise(q, .045, 8)
        off = (.020 * w1 + .006 * w2) * T ** 1.3 + self.lean * T + .008 * noise(np.stack([q[:, 0] + 0 * T, q[:, 1] + 2 * T, q[:, 2] + 0 * T], -1), .06, 9) * T
        out = .050 * r ** 1.6 * T ** 1.4
        P = np.zeros((len(rows), n, 3))
        P[..., 0] = b[:, 0] + nn[:, 0] * off + b[:, 0] / W * 2 * out + d[:, 0] * (u - .5) * .05 * T
        P[..., 2] = b[:, 1] + nn[:, 1] * off + b[:, 1] / W * 2 * out + d[:, 1] * (u - .5) * .05 * T
        P[..., 1] = y0 + (body + .018) * T + k * smoothstep(.55, 1., T)
        return P


def tones(P, seed, inset=0.):
    d = np.concatenate([np.cumsum(np.linalg.norm(np.diff(P[::-1], axis=0), axis=-1), 0)[::-1], np.zeros((1, P.shape[1]))])
    d = d + .006 * noise(P, .03, 11) * (d > .002)
    c = ramp(np.maximum(d, 0) + inset, [(0, '#fbf6e6'), (.004, '#f3e6bd'), (.013, '#d9b258'), (.032, '#bd8a30'), (.10, '#a07026'), (.17, '#7a5522'), (.26, '#54401f')])
    big = noise(P, .20, 12)[..., None]
    return tone_to(BASE, c * (1 + big * np.array([.06, .08, -.10]) + np.random.default_rng(seed).normal(0, .025)))


def level(blades, kind, step, rows, rk, thick=1., skip=0., inset=0., knob=1.):
    gs = []
    for i, B in enumerate(blades):
        if B.L < skip: continue
        q = B.stations(step, kind); n = len(q)
        P, P0 = B.grid(q, rows, knob), B.grid(q, rows, 0.)
        t = tones(P, i, inset)
        k = max(1, len(rows) * 2 // 3)
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P0[k], axis=0), axis=1))]
        dd = ((P0[-1:] - P0)[..., 1] * .9 + (P0[-1:, :, 1] - P0[-1, :, 1].mean()) * -.9)
        XY = np.stack([np.repeat(s[None], len(rows), 0), -dd], -1) + np.random.default_rng(i).random(2)
        T = np.asarray(rows)[:, None]
        th = (.0112 + .0080 * (1 - T) ** 1.6) * (1 - .34 * smoothstep(.74, 1., T)) * (1 + .22 * noise(P, .05, 21)) * thick      # 板不是匀厚的
        th[:, [0, -1]] = 0
        for g, X in sheet(P, XY, th, t, t, (0, 0), 1.):
            a, b, c = (g.v[g.f[:, q]] for q in range(3))
            gs.append(pick(padtile(g, X, BOX, M, PAD), np.linalg.norm(np.cross(b - a, c - a), axis=1) > 2e-9))
    return join(*gs, rock(*rk))


def rock(m, n):
    a, s = np.arange(n) / n * tau, np.linspace(0, 1, m) ** .75
    r = s[:, None] * W * .38 * rim(a) * 1.02
    x, z = r * np.cos(a), r * np.sin(a)
    P = np.stack([x, mound(x, z), z], -1)
    P[..., 1] += .010 * noise(P, .07, 3); P[-1, :, 1] = -.035
    P[0] = P[0].mean(0)
    g = outward_faces(drop_slivers(Geo(P.reshape(-1, 3), quads(P, True)), 1e-9), np.array([[0, -.1, 0.]]))
    vn = Geo.normals(g)
    g = charts(g, .034, 4, M, OLD)
    g.rig[:] = 1; g.rig[:, :3] = .78
    return with_normals(g, vn)


def skin(w, h, mm, seed):
    """多孔螅的皮：平滑，散着针孔——一个大孔周围绕五到七个小孔；细绒似的颗粒，隐约竖向起伏。"""
    rng = np.random.default_rng(seed)
    p = scatter(w * mm, h * mm, 1.35, 2.3, seed, True, True)
    hole = np.zeros((h, w)); halo = np.zeros((h, w))
    def dot(x, y, r, a, img, soft=.5):
        k = int(r * 1.8 / mm) + 2
        yy, xx = np.mgrid[int(y / mm) - k:int(y / mm) + k + 1, int(x / mm) - k:int(x / mm) + k + 1]
        d = np.hypot(xx - x / mm, yy - y / mm) * mm / r
        v = smoothstep(1 + soft, 1 - soft, d) * a
        Y, X = yy % h, xx % w
        img[Y, X] = np.maximum(img[Y, X], v)
    for x, y, g in p:
        dot(x, y, .21 * rng.uniform(.85, 1.2), 1, hole)
        dot(x, y, .85, .8, halo, .9)
        m = int(rng.integers(5, 8)); a0 = rng.random() * tau
        for j in range(m):
            a = a0 + j / m * tau + rng.normal(0, .2); q = rng.uniform(.52, .78)
            dot(x + math.cos(a) * q, y + math.sin(a) * q, .10, .62, hole)
    f, g_ = pnoise((h, w), .55 / mm, seed + 1, 2), pnoise((h, w), 2.2 / mm, seed + 2, 2)
    big = pnoise((h, w), 14 / mm, seed + 3, 2)
    c = rgb(BASE) * (.93 + .05 * f + .03 * g_ + .04 * big + .04 * halo)[..., None]
    c = mix(c, c * np.array([.46, .36, .24]), (hole * .85)[..., None])
    H = -hole * .20 + halo * .05 + f * .030 + g_ * .045 + big * .16
    return np.clip(c, 0, 1), bumpmap(H, mm, mm, 1.1, True, True), np.clip(.58 + .14 * hole + .05 * f, .4, .95)


def texture(seed):
    K, A = 2 if QUICK else 3, Atlas(1024)
    mm = M * 1000 / 1024 / K
    p = [int(round(q / M * 1024)) for q in PAD]
    h = int(1024 * BOX[3])
    A.put(0, 0, *padded(shrink3(skin((1024 - 2 * p[0]) * K, (h - 2 * p[1]) * K, mm, seed), K), p))
    c, hh, r = turf((1024 - h) * K, 1024 * K, K, seed + 9)
    A.put(0, h, *shrink3((c, bumpmap(hh, K, K, .8, True, True), r), K))
    return A.done(768)


def colony():
    ls = trace_lines(W * .40, rim, .041, SEED, (1.6, 1.1), (.26, .10), .5, (.06, .15), .008, .70, 9)
    rng = np.random.default_rng(SEED)
    out = [Blade(l, SEED + i, .20) for i, l in enumerate(ls)]
    # 横插的短板，把几片板连成格子
    for k in range(7):
        l = ls[int(rng.integers(0, len(ls)))]; i = int(rng.integers(2, len(l) - 2))
        d = l[i + 1] - l[i - 1]; n = np.array([-d[1], d[0]]) / np.linalg.norm(d) * rng.choice([-1, 1])
        t = np.linspace(-.004, rng.uniform(.045, .075), 9)[:, None]
        q = l[i] + n * t + d / np.linalg.norm(d) * rng.uniform(-6, 6) * t * t
        if np.hypot(*q[-1]) < W * .42: out.append(Blade(q, SEED + 50 + k, .15))
    return out


if __name__ == '__main__':
    t0 = time.time()
    bl = colony()
    print('板', len(bl), '总长', round(sum(b.L for b in bl), 2))
    lods = [level(bl, 0, .012, [0, .42, .74, .93, 1.], (4, 18)), level(bl, 1, .040, [0, .72, 1.], (3, 10), 1.1, 0, .003), level(bl, 2, .062, [0, 1.], (3, 8), 1.7, .07, .016, .5)]
    check('fire', lods)
    print('网格', round(time.time() - t0, 1), 's')
    V = ((25, 14), (110, 38), (0, 85), (30, 28, 4, (.03, .24, .08)))
    if 'clay' in sys.argv:
        preview('coral_fire_clay', lods[0], views=V, size=600); sys.exit()
    tex = texture(1500)
    tint = take_tint(lods, ao_lods(lods, .11, 32 if QUICK else 64, lo=.14), .15)
    print('贴图遮蔽', round(time.time() - t0, 1), 's')
    if not QUICK:
        export('coral_fire', lods, tex, tint, rig='static', length=round(float(lods[0].v[:, 1].max()), 3), width=W)
    if not NOPREV:
        preview('coral_fire', lods[0], tex, tint[0], views=V, size=700)
    if 'lod' in sys.argv:
        lodview('coral_fire', lods, tint, tex)
