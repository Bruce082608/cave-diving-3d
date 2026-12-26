"""生菜珊瑚（牡丹珊瑚）：两三毫米厚的薄叶直立着，弯来折去挤成迷宫，两面都长星状小杯，嫩边一圈白，0.5 m。
用法：coral_lettuce.py [quick|export] [lod] [clay]"""
from _hardcoral import *

W, H, SEED = .50, .27, 12
BASE = '#f3e7c8'
M, PAD = .20, (.020, .030)
BOX, OLD = (0, 0, 1, .765625), (.004, .77, .996, .996)


def rim(a):
    return 1 + .10 * np.sin(2 * a + 1.) + .07 * np.sin(3 * a + 3.) + .05 * np.sin(5 * a + .5)


def mound(x, z):
    r = np.hypot(x, z) / (W * .42 * rim(np.arctan2(z, x)))
    return H * .42 * np.sqrt(np.clip(1 - r ** 2.2, 0, 1)) - .09 * smoothstep(.86, 1.08, r)


def trace(gap):
    """在方向场里铺开互不相交的脚线：并行、转折、顶到别的叶子上就停。"""
    rng = np.random.default_rng(SEED)
    st, out, pts, own = .006, [], np.zeros((0, 2)), np.zeros(0, int)
    def ang(p):
        q = np.array([[p[0], 0, p[1]]])
        return 2.6 * noise(q, .15, SEED)[0] + 1.5 * noise(q, .065, SEED + 1)[0] + .8
    cand = scatter(W * 1.1, W * 1.1, .010, .012, SEED, False)[:, :2] - W * .55
    cand = cand[np.argsort(rng.random(len(cand)))]
    def free(p, me, g):
        return not len(pts) or np.sqrt(((pts - p) ** 2).sum(1))[own != me].min(initial=9) > g
    for c in cand:
        if np.hypot(*c) > W * .41 * rim(math.atan2(c[1], c[0])) or not free(c, -1, gap):
            continue
        me, arms = len(out), []
        lim = rng.uniform(.03, .13)
        for sg in (1, -1):
            p, path = c.copy(), []
            for i in range(int(lim / st)):
                a = ang(p); p = p + sg * st * np.array([math.cos(a), math.sin(a)])
                if np.hypot(*p) > W * .45 * rim(math.atan2(p[1], p[0])) or not free(p, me, gap * (.62 if i > 4 else .5)):
                    break
                path.append(p)
            arms.append(path)
        line = np.array(arms[1][::-1] + [c] + arms[0])
        if len(line) < 7:
            continue
        out.append(line); pts = np.concatenate([pts, line]); own = np.r_[own, np.full(len(line), me)]
    return out


class Leaf:
    def __init__(self, line, seed):
        rng = np.random.default_rng(seed)
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
        k = max(4, int(s[-1] / .015))
        self.f = CubicSpline(s, ndi.gaussian_filter1d(line, 1.2, axis=0, mode='nearest')); self.L = s[-1]
        self.seed, self.h = seed, rng.uniform(.085, .125)
        self.a, self.b = rng.uniform(.5, .95, 2)            # 两头高低不同

    def grid(self, n, rows):
        s = np.linspace(0, self.L, n); u = s / self.L
        b = self.f(s); r = np.hypot(b[:, 0], b[:, 1]) / (W * .45)
        d = np.gradient(b, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); nn = np.stack([-d[:, 1], d[:, 0]], 1)
        q = np.stack([b[:, 0], 0 * u + self.seed, b[:, 1]], -1)
        ea, eb = min(.35, .030 * (1 + self.a) / self.L), min(.35, .030 * (1 + self.b) / self.L)
        end = np.sqrt(np.clip(np.minimum(u / ea, (1 - u) / eb), 0, 1)); end = np.where(end < 1, 1 - (1 - end) ** 1.6, 1)      # 两头圆转落到底
        lobe = 1 + .22 * noise(q, .055, 5) + .16 * noise(q, .024, 6)
        top = self.h * (.16 + .84 * end) * lobe * (1 - .25 * r ** 2)
        y0 = np.maximum(mound(b[:, 0], b[:, 1]), -.006)
        T = np.asarray(rows)[:, None]
        # 叶面越往上越歪扭，整丛向外张
        w1, w2 = noise(q, .070, 7), noise(q, .030, 8)
        P = np.zeros((len(rows), n, 3))
        off = (.026 * w1 + .010 * w2) * T ** 1.4 + .010 * noise(np.stack([q[:, 0] + 0 * T, q[:, 1] + 3 * T, q[:, 2] + 0 * T], -1), .05, 9) * T
        out = .030 * r ** 1.5 * T ** 1.5
        P[..., 0] = b[:, 0] + nn[:, 0] * off + b[:, 0] / W * 2 * out + d[:, 0] * (u - .5) * .022 * T
        P[..., 2] = b[:, 1] + nn[:, 1] * off + b[:, 1] / W * 2 * out + d[:, 1] * (u - .5) * .022 * T
        P[..., 1] = (y0 - .016) + (top + .016) * T
        return P, r


def tones(P, seed, inset=0.):
    d = np.concatenate([np.cumsum(np.linalg.norm(np.diff(P[::-1], axis=0), axis=-1), 0)[::-1], np.zeros((1, P.shape[1]))])
    d = d + .004 * noise(P, .025, 11) * (d > .001)
    c = ramp(np.maximum(d, 0) + inset, [(0, '#f5ecd2'), (.0022, '#eadcb4'), (.008, '#ad8f5e'), (.024, '#8a6e42'), (.055, '#6d5834'), (.10, '#4a3f29')])
    big = noise(P, .16, 12)[..., None]
    return tone_to(BASE, c * (1 + big * np.array([.10, .03, -.10]) + np.random.default_rng(seed).normal(0, .03)))


def level(lines, step, rows, rk, thick=1., skip=0, inset=0.):
    gs = []
    for i, line in enumerate(lines):
        L = Leaf(line, SEED + i)
        if L.L < skip: continue
        n = max(3 if step > .03 else 4, int(round(L.L / step)) + 1)
        P, r = L.grid(n, rows)
        t = tones(P, i, inset)
        ds = np.linalg.norm(np.diff(P[len(rows) // 2 + 1 if len(rows) > 2 else 1], axis=0), axis=1)
        s = np.r_[0, np.cumsum(ds)]
        dd = np.concatenate([np.cumsum(np.linalg.norm(np.diff(P[::-1], axis=0), axis=-1), 0)[::-1], np.zeros((1, n))])
        XY = np.stack([np.repeat(s[None], len(rows), 0), -dd], -1) + np.random.default_rng(i).random(2)
        th = np.repeat((.0024 + .0050 * (1 - np.asarray(rows)) ** 1.5)[:, None], n, 1) * thick
        th[:, [0, -1]] = 0                                  # 两头合拢
        for g, X in sheet(P, XY, th, t, t, (0, 0)):
            a, b, c = (g.v[g.f[:, q]] for q in range(3))
            ok = np.linalg.norm(np.cross(b - a, c - a), axis=1) > 2e-9
            q = padtile(g, X, BOX, M, PAD)
            gs.append(pick(q, ok))
    return join(*gs, rock(*rk))


def rock(m, n):
    a, s = np.arange(n) / n * tau, np.linspace(0, 1, m) ** .75
    r = s[:, None] * W * .42 * rim(a) * 1.02
    x, z = r * np.cos(a), r * np.sin(a)
    P = np.stack([x, mound(x, z), z], -1)
    P[..., 1] += .006 * noise(P, .05, 3); P[-1, :, 1] = -.030
    P[0] = P[0].mean(0)
    g = outward_faces(drop_slivers(Geo(P.reshape(-1, 3), quads(P, True)), 1e-9), np.array([[0, -.1, 0.]]))
    vn = Geo.normals(g)
    g = charts(g, .045, 4, M, OLD)
    g.rig[:] = 1; g.rig[:, :3] = .62
    return with_normals(g, vn)


def stars(w, h, mm, seed):
    """牡丹珊瑚的面：小杯沿横行排，没有杯壁，细隔片从一个杯心连到下一个；行间有浅脊。"""
    yy = np.arange(h)[:, None] / h
    d1, d2, v = cells2((h, w), mm, mm, 4.3, seed, .40)
    # 到最近杯心的方向：对距离场求梯度
    g1 = ndi.gaussian_filter(d1, 1.0, mode='wrap')
    gx, gy = (np.roll(g1, -1, 1) - np.roll(g1, 1, 1)), (np.roll(g1, -1, 0) - np.roll(g1, 1, 0))
    a = np.arctan2(gy, gx)
    f = pnoise((h, w), .9 / mm, seed + 1, 2)
    n = 8                                                   # 粗细相间的隔片，从杯心放射出去、连到邻杯
    sep = (.65 * np.cos(2 * n * a + v * 6) + .35 * np.cos(4 * n * a + v * 12)) * smoothstep(.06, .20, d1)
    pit = smoothstep(.17, .05, d1)
    ridge = smoothstep(.45, .02, d2 - d1)
    big = pnoise((h, w), 9 / mm, seed + 2, 2)
    c = rgb(BASE) * (.76 + .24 * sep + .07 * ridge + .05 * f + .06 * big)[..., None]
    c = mix(c, c * np.array([.45, .42, .30]), (pit * .8)[..., None])
    H = ridge * .15 - smoothstep(.22, .04, d1) * .26 + sep * .15 + f * .03 + big * .12
    return np.clip(c, 0, 1), bumpmap(ndi.gaussian_filter(H, .5, mode='wrap'), mm, mm, 1., True, True), np.clip(.64 + .10 * pit - .05 * sep, .4, .95)


def texture(seed):
    K, A = 2 if QUICK else 3, Atlas(1024)
    mm = M * 1000 / 1024 / K
    p = [int(round(q / M * 1024)) for q in PAD]
    h = int(1024 * BOX[3])
    A.put(0, 0, *padded(shrink3(stars((1024 - 2 * p[0]) * K, (h - 2 * p[1]) * K, mm, seed), K), p))
    c, hh, r = turf((1024 - h) * K, 1024 * K, K, seed + 9)
    A.put(0, h, *shrink3((c, bumpmap(hh, K, K, .8, True, True), r), K))
    return A.done(768)


if __name__ == '__main__':
    t0 = time.time()
    lines = trace(.0225)
    print('叶', len(lines), '脚线总长', round(sum(np.linalg.norm(np.diff(l, axis=0), axis=1).sum() for l in lines), 2))
    lods = [level(lines, .0107, [0, .38, .72, .93, 1.], (5, 18)), level(lines, .034, [0, .62, 1.], (3, 11), 1.4, .04, .004), level(lines, .085, [0, 1.], (3, 8), 3., .092, .017)]
    check('lettuce', lods)
    print('网格', round(time.time() - t0, 1), 's')
    V = ((25, 18), (110, 40), (0, 85), (30, 38, 4, (.03, .20, .08)))
    if 'clay' in sys.argv:
        preview('coral_lettuce_clay', lods[0], views=V, size=600); sys.exit()
    tex = texture(1200)
    tint = take_tint(lods, ao_lods(lods, .085, 32 if QUICK else 64, lo=.12), .25)
    print('贴图遮蔽', round(time.time() - t0, 1), 's')
    if not QUICK:
        export('coral_lettuce', lods, tex, tint, rig='static', length=round(float(lods[0].v[:, 1].max()), 3), width=W)
    if not NOPREV:
        preview('coral_lettuce', lods[0], tex, tint[0], views=V, size=700)
    if 'lod' in sys.argv:
        lodview('coral_lettuce', lods, tint, tex)
