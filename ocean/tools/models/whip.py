"""海鞭丛（Ellisella）1.2 m：十几根细长软鞭从一片附着基上长出，近根处有的分一次叉，向上外弯，梢头钝圆。
橙红表皮，两侧密生白色八触手水螅体，边缘毛茸茸。用法：whip.py [look|export] [lod] [rig] [tex]"""
from _softlife import *

H = 1.2
PAL = dict(body='#ea5a28', dark='#b43818', calyx='#f27a42', polyp='#fff0da')
PER = .050          # 贴图一个周期的长度（米）


def grow(seed=8):
    """每根：折线、半径、相位、柔软度起点。"""
    rng = np.random.default_rng(seed)
    out = []

    def whip(p, d, L, r, ph, y0, wind, of=-1):
        n = max(5, int(L / .075) + 1)
        s = np.linspace(0, 1, n)
        q = np.empty((n, 3)); q[0] = p
        d = unit(d)
        curl = np.array([rng.normal(0, .5), 0, rng.normal(0, .5)]) + wind
        a, f = rng.random(3) * tau, rng.uniform(.8, 1.6)
        for i in range(1, n):
            h = L / (n - 1)
            up = np.array([0, 1.35 * (1 - s[i]) - .15, 0])
            wob = np.array([math.sin(f * s[i] * tau + a[0]), 0, math.sin(f * s[i] * tau + a[1])]) * .9
            d = unit(d + (up * 1.5 + curl * s[i] * 1.4 + wob) * h)
            q[i] = q[i - 1] + d * h
        rad = r * (1 + .30 * np.exp(-s * L / .05)) * mix(1, .72, s ** 1.5)
        rad[-1] *= .92
        y = np.clip(y0 + (1 - y0) * s * L / (H * 1.0), 0, 1)
        out.append(dict(p=q, r=rad, ph=np.full(n, ph), flex=y, of=of))
        return q, d, y

    wind = np.array([.42, 0, .16])
    N = 14
    for k in range(N):
        f = math.sqrt((k + .5) / N)
        a = k * 2.39996 + rng.normal(0, .3)
        b = np.array([math.cos(a), 0, math.sin(a)])
        p = b * .055 * f + [0, -.03, 0]
        lean = .10 + .55 * f + rng.normal(0, .07)
        d = b * math.sin(lean) + np.array([0, math.cos(lean), 0])
        L = H * rng.uniform(.50, .92) * mix(1.12, .82, f)
        ph, r = rng.random(), rng.uniform(.0044, .0056)
        me = len(out)
        q, _, y = whip(p, d, L, r, ph, 0, wind)
        if rng.random() < .42:                          # 近根分叉
            i = rng.integers(2, 4)
            t = unit(q[i + 1] - q[i])
            e = unit(np.cross(t, rng.normal(0, 1, 3)))
            whip(q[i], unit(t + e * .55), (L * (1 - i / (len(q) - 1))) * rng.uniform(.6, .95), r * .88, ph, y[i], wind, me)
    top = max(w['p'][:, 1].max() for w in out)
    for w in out:
        w['p'] = w['p'] * [1, H / top, 1]
    return out


def texture():
    rng = np.random.default_rng(3)
    A = Atlas(1024)
    # 鞭皮：横向一圈、纵向一个周期（多存 25%）
    w, per = 1024, int(2048 / 1.25)
    sc = 30. / w                                         # 毫米/像素，一圈约 30 毫米
    h = per
    grain, lump, rib = pnoise((h, w), 6, 1, 2), pnoise((h, w), 90, 2, 2), pnoise((h, w), 40, 3, 2, 4.)
    Hm = lump * .30 + rib * .16 + grain * .04
    base = Hm.copy()
    ml = h * sc
    pts = disc(30., ml, 1.55, 5, True, True, 40)
    # 前后两条窄的光面，其余密生水螅体
    band = np.abs(((pts[:, 0] / 30. * 2) % 1) - .5) * 2
    pts = pts[rng.random(len(pts)) < .12 + .80 * smoothstep(.12, .46, band)]
    caps, kind = [], []
    for p in pts:
        i, j = min(int(p[1] / sc), h - 1), min(int(p[0] / sc), w - 1)
        z, R = Hm[i, j], rng.uniform(.42, .58)
        caps.append([*p, z - .1, R * 1.2, *p, z + .28, R * .92]); kind.append(0)
        if rng.random() < .80:
            q, T = rng.random() * tau, rng.uniform(.75, 1.25)
            for k in range(8):
                e = np.array([math.cos(q + k / 8 * tau), math.sin(q + k / 8 * tau)])
                m = p + e * T * .55
                caps.append([*(p + e * .14), z + .62, .13, *m, z + .74, .125]); kind.append(1)
                caps.append([*m, z + .74, .125, *(p + e * T), z + .45, .06]); kind.append(2)
    I, _, _ = splat(Hm, sc, caps, True, True)
    k = np.where(I >= 0, np.array(kind)[I], -1)
    col = mix(rgb(PAL['dark']), rgb(PAL['body']), np.clip(.66 + .30 * lump + .25 * grain, 0, 1)[..., None])
    col = np.where((k == 0)[..., None], mix(rgb(PAL['body']), rgb(PAL['calyx']), .6), col)
    col = np.where((k == 1)[..., None], mix(rgb(PAL['calyx']), rgb(PAL['polyp']), .65), col)
    col = np.where((k == 2)[..., None], rgb(PAL['polyp']), col)
    cav = cavity(Hm - base, sc, (3, 9), True, True)
    col = np.clip(col * mix(.55, 1.06, cav)[..., None], 0, 1)
    N, R = relief(blur(Hm, .8, True, True), sc, .7, True, True), np.clip(.60 + .1 * grain, 0, 1)
    ext = lambda a: np.concatenate([a, a[:2048 - h]], 0)
    rect = A.put(0, 0, ext(col), ext(N), ext(R), ss=2)
    c, n, r = star(1024, dict(base='#f0a878', arm='#ffe6cc', tip='#fffaf0', mouth='#d8743c', back='#e8895a'), 4)
    A.put(512, 0, c, n, r, ss=2)
    # 附着基：没有水螅体的结壳皮，疙疙瘩瘩，夹着褪色的旧皮和钙藻斑
    n = 1024
    q = np.stack(np.meshgrid(np.arange(n), np.arange(n), indexing='ij'), -1) / n * .09
    q = np.concatenate([q, 0 * q[..., :1]], -1)
    d1, d2, idv = worley(q + .0015 * noise(q, .006, 5)[..., None], .0042, 3)
    a, b, f = fbm(q, .022, 21, 4), fbm(q, .010, 31, 3), noise(q, .0016, 41)
    Hf = (.9 * np.clip(1 - d1 ** 2, 0, 1) + 1.2 * a + .25 * f) * (.6 + .5 * smoothstep(-.3, .3, b))
    c = mix(rgb('#8e3524'), rgb('#cf5a34'), np.clip(.5 + .8 * a + .25 * f, 0, 1)[..., None])
    c = mix(c, rgb('#b98a78'), (.55 * smoothstep(.12, .45, b))[..., None])
    c = mix(c, rgb('#8a5468'), (.6 * smoothstep(.20, .42, fbm(q, .03, 51, 3)))[..., None])
    sf = 90. / n
    foot_ = A.put(512, 512, np.clip(c * mix(.55, 1.05, cavity(Hf, sf, (4, 12)))[..., None], 0, 1), relief(blur(Hf, 1), sf, .6), np.full((n, n), .75), ss=2)
    m = np.broadcast_to(np.clip(col, 0, 1).mean((0, 1)), (64, 64, 3)) * mix(.80, 1.12, .5 + .5 * pnoise((64, 64), 20, 9))[..., None]
    far = A.put(512 + 4, 4, m, np.broadcast_to([0, 0, 1.], (64, 64, 3)), .6)
    return A, rect, (768 / 1024, 256 / 1024, 246 / 1024), foot_, far


def tubes(ws, kind, rect, far):
    gs, line = [], []
    for w in ws:
        L = arc(w['p'])[-1]
        m = [None, max(4, int(L / .10) + 1), 3][kind]
        s = np.linspace(0, 1, len(w['p']))
        q = s if m is None else np.linspace(0, 1, m)
        p = w['p'] if m is None else resample(w['p'], q)
        if w['of'] >= 0:                                # 粗级别里母枝变直了，分枝的根跟着贴过去
            a = line[w['of']]
            k = np.linspace(0, 1, 60)[:, None, None]
            c = (a[:-1] + (a[1:] - a[:-1]) * k).reshape(-1, 3)
            p = p.copy(); p[0] = c[np.linalg.norm(c - p[0], axis=1).argmin()]
        line.append(p)
        r = np.interp(q, s, w['r']) * [1, 1.18, 1.7][kind]
        rig = np.stack([np.interp(q, s, w['ph']), np.interp(q, s, w['flex']), 0 * q, 0 * q + .30], 1)
        tint = mix(np.array([.80, .74, .74]), np.ones(3), smoothstep(.02, .22, q * L)[:, None])
        g = pipe(p, r, [6, 4, 3][kind], (0, 0, 1, 1), v=arc(p) / PER, tip=[1., .8, 0.][kind], spin=w['ph'][0] * tau, rig=rig, tint=tint)
        if kind < 2:
            wrapv(g, rect)
        else:
            g.uv = np.array(far[:2]) + np.stack([g.uv[..., 0] * .95, np.clip(g.uv[..., 1] * PER / L, 0, 1)], -1) * (np.array(far[2:]) - np.array(far[:2]))
        gs.append(g)
    return gs


def foot(kind, rect):
    """附着基：贴着岩面铺开的一片薄壳，边上伸出几个趾，边缘没入地面。"""
    n, m = [(30, 8), (12, 4), (6, 2)][kind]
    a, t = np.arange(n) / n * tau, np.linspace(0, 1, m) ** .85
    R = .118 * (1 + .14 * np.sin(2 * a + 1) + .13 * np.sin(3 * a + 2) + .10 * np.sin(5 * a) + .07 * np.sin(8 * a + 1))
    P = np.zeros((m, n, 3))
    P[..., 0], P[..., 2] = t[:, None] * R * np.cos(a), t[:, None] * R * np.sin(a)
    e = t[:, None]
    P[..., 1] = .014 * np.sqrt(np.clip(1 - e ** 2, 0, 1)) - .058 * smoothstep(.60, 1.05, e)
    P[..., 1] += (.012 * noise(P * [1, 0, 1], .040, 4) + .006 * noise(P * [1, 0, 1], .017, 6)) * (1 - e ** 3)
    g = skin(P, closed=True)
    if g.normals()[:, 1].mean() < 0:
        g = g.flipped()
    r0, r1 = np.array(rect[:2]), np.array(rect[2:])
    s = np.concatenate([np.zeros((1, n)), np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=-1), 0)])   # 按坡面长度展开，边上不拉花
    q = np.stack([s * np.cos(a), s * np.sin(a)], -1).reshape(-1, 2)
    g.uv = r0 + np.clip(q[g.f] / .34 + .5, 0, 1) * (r1 - r0)
    g.tint[:] = .95 + .12 * noise(g.v, .03, 7)[:, None]
    g.rig[:, 3] = .1
    return tidy(g)


def bristle(disc_, seed):
    """一个张开的水螅体：根部并拢、外端散开的三片细尖，双面。局部 +Z 朝外，高 1。"""
    rng = np.random.default_rng(seed)
    cx, cy, cr = disc_
    V, F, N, T = [], [], [], []
    for k in range(2):
        a = k / 2 * tau + rng.uniform(-.4, .4)
        e, s = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0])
        tip = e * rng.uniform(.55, .85) + [0, 0, rng.uniform(.8, 1.1)]
        for sg in (1, -1):
            o = len(V)
            V += [e * .06 - s * .22, e * .06 + s * .22, tip]
            nn = unit(e * sg * .8 + np.array([0, 0, .7]))
            N += [nn] * 3
            q = np.array([[cx + .3 * cr, cy - .10 * cr], [cx + .3 * cr, cy + .10 * cr], [cx + .85 * cr, cy]])
            f = [o, o + 1, o + 2] if np.cross(V[o + 1] - V[o], V[o + 2] - V[o]) @ (e * sg) > 0 else [o + 1, o, o + 2]
            F.append(f); T.append(q[np.array(f) - o])
    return G(np.array(V), np.array(F), np.array(T), None, None, np.array(N), np.tile([[.80] * 3, [.80] * 3, [1.] * 3], (len(V) // 3, 1)))


def fuzz(body, n, disc_, rng):
    """边缘的绒毛：真几何的小水螅体。"""
    y = body.v[body.f].mean(1)[:, 1]
    P, N, R, T, _ = sprinkle(body, n, rng, weight=.15 + smoothstep(.02, .15, y), gap=.0022)
    M = turned(basis(N + rng.normal(0, .15, N.shape) + [0, .12, 0]), rng.random(len(P)) * tau)
    w = rng.integers(0, 3, len(P))
    s = rng.uniform(.0026, .0042, len(P))
    return fuse(*[stamp(bristle(disc_, k), M[w == k], P[w == k], s[w == k], R[w == k] + [0, 0, 0, .4], None) for k in range(3)])


if __name__ == '__main__':
    ws = grow()
    print('鞭', len(ws), '总长', round(sum(arc(w['p'])[-1] for w in ws), 1))
    A, rect, disc_, froot, far = texture()
    tex = A.done(768)
    lods = []
    for k in range(3):
        body = fuse(*tubes(ws, k, rect, far))
        lods.append(fuse(body, foot(k, froot), fuzz(body, 1650, disc_, np.random.default_rng(5)) if k == 0 else None))
    ship('whip', lods, tex, reach=.12, gamma=.8, lo=.35, samples=24, rig='plant', length=H,
         views=((20, 6), (110, 20), (15, 8, 4, (0, .10, 0)), (30, 8, 12, tuple(ws[0]['p'][-4]))), size=620)
