from gk import *

# ------------------------------------------------------------------ 图章：小碎片、贝壳（沙、碎屑层共用）
@njit(cache=True, fastmath=True)
def _bits(H, ID, P, Q, it, px, k0):
    """逐个盖上小物件，按高度遮挡。it 每行：x y（像素）角 半长 半宽（像素）厚（米）下沉（米）种类 倾斜x 倾斜y 随机1 随机2。
    种类 0 碎片 1 双壳 2 螺 3 仙掌藻片 4 短枝 5 沙粒团。P Q 记下物件内坐标 -1..1。"""
    N = H.shape[0]
    for k in range(it.shape[0]):
        x, y, an, a, b, th, sink, kind, tx, ty, r1, r2 = it[k]
        c, s = np.cos(an), np.sin(an)
        R = int(np.ceil(max(a, b) * 1.25)) + 1
        X, Y = int(np.floor(x)), int(np.floor(y))
        # 落点高度：中心与四周取平均
        e = max(1, int(.6 * min(a, b)))
        z0 = (H[Y % N, X % N] * 2 + H[(Y + e) % N, X % N] + H[(Y - e) % N, X % N] + H[Y % N, (X + e) % N] + H[Y % N, (X - e) % N]) / 6 - sink
        for j in range(Y - R, Y + R + 1):
            for i in range(X - R, X + R + 1):
                dx, dy = i + .5 - x, j + .5 - y
                p, q = (dx * c + dy * s) / a, (-dx * s + dy * c) / b
                r = np.sqrt(p * p + q * q)
                if r > 1.3:
                    continue
                t = np.arctan2(q, p)
                z = -1.
                if kind == 0:      # 棱角碎片
                    m = 1 + .20 * np.sin(2 * t + r1 * 9) + .13 * np.sin(3 * t + r2 * 17) + .08 * np.sin(5 * t + r1 * 31)
                    r /= m * .82
                    if r < 1:
                        z = th * (1 - r ** 6) ** .5 * (1 + .25 * p * (r1 - .5) * 2)
                elif kind == 1:    # 扇形贝：壳顶在 p=-1，放射肋
                    m = .80 + .20 * np.cos(t) - .12 * np.exp(-((np.abs(t) - 2.55) / .35) ** 2)
                    r /= m
                    if r < 1:
                        g = np.arctan2(q, p + .95)
                        z = th * (1 - r * r) ** .55 * (1 + .10 * np.cos(g * (18 + 10 * r1))) + .06 * th * np.cos((p + 1) * (14 + 10 * r2))
                elif kind == 2:    # 螺：尖端 p=1
                    w = .95 * (1 - p) * .5 + .08 if p > -.55 else .82 * np.sqrt(max(0., 1 - ((p + .55) / .45) ** 2))
                    n = 5 + 4 * r1
                    ph = (1 - p) ** .7 * n + .12 * q
                    f = ph - np.floor(ph)
                    w *= .86 + .16 * np.sin(f * 3.1416)
                    if np.abs(p) < 1 and np.abs(q) < w:
                        z = th * w * np.sqrt(1 - (q / w) ** 2) * (.86 + .14 * np.sin(f * 3.1416))
                elif kind == 3:    # 肾形钙质藻片
                    m = .9 + .14 * np.cos(3 * t + .4) - .28 * np.exp(-((np.abs(t) - 3.1416) / .4) ** 2)
                    r /= m
                    if r < 1:
                        z = th * (1 - r ** 8) ** .5 * (.8 + .2 * r)
                elif kind == 4:    # 断枝
                    if np.abs(p) < 1:
                        bend = .5 * (r1 - .5) * (p * p - .4)
                        w = (.82 + .12 * np.sin(p * 9 + r2 * 20) - .18 * p * (r2 - .3)) * min(1., (1 - np.abs(p)) * a / b * 1.6 + .25) ** .5
                        d = (q - bend) / w
                        if np.abs(d) < 1:
                            z = th * w * np.sqrt(1 - d * d)
                elif kind == 6:    # 团扇藻：扇形薄片，外缘翘起，有波折
                    if np.abs(t) < 1.75 + .25 * np.sin(r1 * 40):
                        r /= .86 + .10 * np.sin(t * 3 + r1 * 20) + .05 * np.sin(t * 7 + r2 * 30)
                        if r < 1:
                            z = th * (.12 + .88 * r ** 1.4) * (1 + .22 * np.sin(t * 5 + r2 * 20) * r)
                else:
                    if r < 1:
                        z = th * (1 - r * r)
                if z > 0:
                    z = z0 + z + (tx * dx + ty * dy) * px
                    jj, ii = j % N, i % N
                    if z > H[jj, ii]:
                        H[jj, ii] = z; ID[jj, ii] = k + k0; P[jj, ii] = p; Q[jj, ii] = q


def scatter(rng, n, dens, N, tries=6):
    """按密度图撒点（像素坐标）。"""
    o = []
    m = dens / dens.max()
    while sum(len(a) for a in o) < n:
        x, y = rng.random(n * 3) * N, rng.random(n * 3) * N
        k = rng.random(n * 3) < m[(y).astype(int), (x).astype(int)]
        o.append(np.stack([x[k], y[k]], 1))
    return np.concatenate(o)[:n]


def spread(rng, n, N, dens=None, cand=14):
    """最佳候选法撒点（环面距离），分布均匀，不扎堆。"""
    p = np.empty((0, 2))
    for _ in range(n):
        c = rng.random((cand, 2)) * N
        if dens is not None:
            w = dens[c[:, 1].astype(int), c[:, 0].astype(int)]
        else:
            w = np.ones(cand)
        if len(p):
            d = np.abs(c[:, None] - p[None]); d = np.minimum(d, N - d)
            w = w * np.sqrt((d ** 2).sum(-1).min(1))
        p = np.concatenate([p, c[[np.argmax(w)]]])
    return p


def bits(rng, H, ID, P, Q, tab, pos, px, size, asp, th, kinds, sink=.25, tilt=.12):
    """往场景里撒一批小物件；tab 累积每件的参数，供上色。size 米（半长）范围，按平方偏小。"""
    n = len(pos)
    a = size[0] + (size[1] - size[0]) * rng.random(n) ** 2.2
    b = a * rng.uniform(*asp, n)
    k = rng.choice(np.array(kinds, float), n)
    t = np.minimum(b * th, a)
    it = np.stack([pos[:, 0], pos[:, 1], rng.random(n) * tau, a / px, b / px, t, t * sink * rng.uniform(.4, 1.8, n), k, rng.normal(0, tilt, n), rng.normal(0, tilt, n), rng.random(n), rng.random(n)], 1)
    k0 = sum(len(q) for q in tab)
    _bits(H, ID, P, Q, it, px, k0)
    tab.append(it)


# ------------------------------------------------------------------ 沙
def ripple(n, k, ang, steps, seed, spread_=.8, aniso=.2):
    """各向异性 Swift–Hohenberg 条纹：自带真实沙纹的错位与分叉。返回相位、振幅。"""
    rng = np.random.default_rng(seed)
    f = sfft.fftfreq(n, 1 / n)
    kx, ky = np.meshgrid(f, f)
    a, b = kx * math.cos(ang) + ky * math.sin(ang), -kx * math.sin(ang) + ky * math.cos(ang)
    k2 = (kx * kx + ky * ky) / k ** 2
    L = .32 - (k2 - 1) ** 2 - aniso * (b / k) ** 2
    q = sfft.fft2(rng.standard_normal((n, n))) * np.exp(-((np.sqrt(k2) - 1) / .22) ** 2 - (np.arctan2(b, np.abs(a) + 1e-9) / spread_) ** 2)
    u = sfft.ifft2(q).real
    u *= .25 / u.std()
    q = sfft.fft2(u)
    for _ in range(steps):
        q = (q + .6 * sfft.fft2(-u ** 3)) / (1 - .6 * L)
        u = sfft.ifft2(q).real
    z = sfft.ifft2(q * 2 / (1 + np.exp(np.clip(-a / k / .06, -50, 50))))
    return z


def up(a, N):
    """频域放大（周期、无接缝）。"""
    n = a.shape[0]
    u, v = grid(N)
    from scipy.ndimage import map_coordinates
    c = np.stack([v * n - .5, u * n - .5])
    return map_coordinates(a, c, order=3, mode='grid-wrap').astype(np.float32)


def finish(id, h, c, rough, px, out, bump=1., aor=.12, aok=1., q=(90, 'x4', 92), lim=1e9):
    """收尾：缩到 1024，算法线与遮蔽，写三张 webp。h 米，c 线性颜色，2048 分辨率。"""
    out = pathlib.Path(out); out.mkdir(parents=True, exist_ok=True)
    sx, sy = slopes(h, px, lim)
    sx, sy = half(sx) * bump, half(sy) * bump
    l = np.sqrt(1 + sx * sx + sy * sy)
    nx, ny = -sx / l, -sy / l
    h1 = half(h)
    A = ao(h1, px * 2, 16, aor) ** aok
    lo, hi = np.percentile(h1, (.15, 99.85))
    r = np.clip((h1 - lo) / (hi - lo), 0, 1)
    c1 = np.stack([half(c[..., i]) for i in range(3)], -1)
    rg = np.clip(half(rough), 0, 1)
    b8 = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
    nb = .337 * nx + .663 * ny        # 蓝通道不用，取这个值让色度抽样损失最小
    ims = dict(c=b8(srgb(c1)), n=b8(np.stack([nx, ny, nb], -1) * .5 + .5), m=b8(np.stack([r, rg, A], -1)))
    if os.environ.get('SEA_RAW'):          # 另存无损原图，查压缩误差
        for k, im in ims.items():
            Image.fromarray(im).save(pathlib.Path(os.environ['SEA_RAW']) / f'{id}_{k}.png')
    size = []
    for (k, im), qq in zip(ims.items(), q):
        if isinstance(qq, str):     # 'x4'：量化到 4 级再无损存。有损 webp 的色度减半，会糊掉法线的 x；要省体积就改成数字
            st = int(qq[1:]); im = (np.round((im.astype(int) - 128) / st) * st + 128).clip(0, 255).astype(np.uint8); im[..., 2] = 128
            Image.fromarray(im).save(out / f'{id}_{k}.webp', lossless=True, quality=90, method=6)
        else:
            Image.fromarray(im).save(out / f'{id}_{k}.webp', quality=qq, method=6)
        size.append((out / f'{id}_{k}.webp').stat().st_size // 1024)
    m = c1.mean((0, 1))
    print(f"{id}: 平均色 线性 {np.round(m, 3)} sRGB {np.round(srgb(m) * 255).astype(int)}  坡度均方 {np.sqrt((sx**2 + sy**2).mean()):.3f}  遮蔽 {A.mean():.3f}  起伏 {hi - lo:.4f} m  文件 {size} KB")


def sand(out):
    N, tile = 2048, 2.4
    px = tile / N
    rng = np.random.default_rng(11)
    U, V = grid(N)
    z = ripple(192, 17, .36, 45, 8, .6, .3)
    zr, zi = up(z.real, N), up(z.imag, N)
    # 小尺度弯曲：波脊不能太顺
    wx = .0085 * fb(U, V, 7, 1, 3) + .0034 * fb(U, V, 22, 2, 4)
    wy = .0085 * fb(U, V, 7, 3, 3) + .0034 * fb(U, V, 22, 4, 4)
    zr, zi = samp(zr, U + wx, V + wy), samp(zi, U + wx, V + wy)
    A = np.sqrt(zr * zr + zi * zi); A = A / np.median(A)
    ph = np.arctan2(zi, zr) / tau
    # 不对称尖脊：缓坡占 0.62，陡坡 0.38
    lee = ph > 0
    p = np.where(ph > .38, ph - 1, ph)
    t = np.where(p > 0, p / .38, -p / .62)
    prof = (1 - np.clip(t, 0, 1)) ** 1.55
    amp = np.clip(ss(.12, .95, A), 0, 1) * (1 + .20 * fb(U, V, 8, 7, 4))
    crest = prof * amp
    trough = ss(.42, .08, prof) * amp + .35 * (1 - amp).clip(0, 1)
    h = .0215 * blur(crest, 3.2)
    timer('沙纹')
    # 槽底横向小沙纹、中尺度起伏
    z2 = ripple(384, 46, .36 + math.pi / 2, 50, 9, .5, .3)
    s2 = up(z2.real, N); s2 /= s2.std()
    lad = ss(.05, .8, fb(U, V, 5, 12, 3)) * trough
    h += .0011 * lad * blur(np.maximum(s2, -.6), 1.5)
    h += .0019 * fb(U, V, 16, 13, 4) + .0011 * fb(U, V, 64, 14, 3) * (.5 + trough)
    # 虾虎、玻璃虾的小丘与洞口：火山形小丘（新翻的沙更白）与成对小洞
    mound = np.zeros_like(h); hole = np.zeros_like(h); fresh = np.zeros_like(h)
    for k, (x, y) in enumerate(spread(rng, 34, N)):
        big = k % 3 == 0
        R = (rng.uniform(.026, .040) if big else rng.uniform(.009, .016)) / px
        dx = (np.arange(N) - x + N / 2) % N - N / 2; dy = (np.arange(N) - y + N / 2) % N - N / 2
        i, j = np.nonzero(np.abs(dx) < R * 2.6)[0], np.nonzero(np.abs(dy) < R * 2.6)[0]
        gx, gy = np.meshgrid(dx[i], dy[j])
        t_ = np.arctan2(gy, gx)
        r = np.hypot(gx, gy) / R * (1 + .09 * np.sin(t_ * 2 + k) + .07 * np.sin(t_ * 3 + 2 * k) + .05 * np.sin(t_ * 7 + 3 * k))
        ix = np.ix_(j, i)
        if big:
            m = np.maximum(1 - r / 1.5, 0) ** 1.25 - 1.15 * np.exp(-(r / .24) ** 2)
            mound[ix] += m * R * px * .50; fresh[ix] = np.maximum(fresh[ix], ss(1.5, .7, r))
            hole[ix] = np.maximum(hole[ix], np.exp(-(r / .17) ** 4))
        else:
            mound[ix] += (np.exp(-r ** 2) * .3 - np.exp(-(r / .45) ** 2) * .55) * R * px
            hole[ix] = np.maximum(hole[ix], np.exp(-(r / .33) ** 4))
    h += mound - .004 * hole
    # 沙面颗粒
    g1 = blur(rng.standard_normal((N, N)).astype(np.float32), .8); g1 /= g1.std()
    g2 = blur(rng.standard_normal((N, N)).astype(np.float32), 1.8); g2 /= g2.std()
    coarse = np.clip(.45 + .75 * trough + .25 * fb(U, V, 9, 21, 3), .2, 1.4)
    h += (.00016 * g1 + .00030 * g2) * coarse
    timer('沙面')
    ID = np.full((N, N), -1, np.int32); P = np.zeros((N, N), np.float32); Q = P.copy(); tab = []
    H = h.astype(np.float64)
    dens = np.clip(.05 + trough ** 1.5 * (.7 + .8 * fb(U, V, 8, 22, 3)), .03, 2)
    bits(rng, H, ID, P, Q, tab, scatter(rng, 34000, dens, N), px, (.0010, .0040), (.45, .95), .55, [0, 0, 0, 3], .45)
    bits(rng, H, ID, P, Q, tab, scatter(rng, 7000, dens, N), px, (.0026, .0072), (.4, .9), .42, [0, 0, 3, 3, 4], .40)
    bits(rng, H, ID, P, Q, tab, scatter(rng, 420, dens, N), px, (.005, .015), (.16, .3), .9, [4], .6)
    bits(rng, H, ID, P, Q, tab, spread(rng, 60, N, .3 + dens), px, (.0065, .0135), (.80, .98), .46, [1], .22)
    bits(rng, H, ID, P, Q, tab, spread(rng, 46, N, .3 + dens), px, (.0075, .0155), (.36, .50), .95, [2], .32)
    tab = np.concatenate(tab)
    timer('碎壳')
    # 颜色
    base = np.array([.735, .672, .558], np.float32)
    tone_ = 1 + .040 * fb(U, V, 7, 31, 5) + .040 * g1 + .042 * g2
    c = base * tone_[..., None]
    warm = fb(U, V, 40, 33, 3)
    c = c * (1 + np.array([.018, 0, -.030], np.float32) * warm[..., None])
    film = np.clip(trough * (.75 + .5 * fb(U, V, 7, 34, 4)), 0, 1.2)
    c = c * (1 - film[..., None] * np.array([.185, .210, .250], np.float32))
    # 深浅粗粒
    k = rng.random((N // 2, N // 2)).repeat(2, 0).repeat(2, 1); k2 = rng.random((N // 2, N // 2)).repeat(2, 0).repeat(2, 1)
    dark = blur((k < .010 + .035 * film).astype(np.float32), .7)
    grain = ramp(k2, [(0, '#4d463d'), (.45, '#7f7363'), (.7, '#94745c'), (.85, '#a8604c'), (1, '#6a6d62')])
    c = c * (1 - .75 * dark[..., None]) + grain * .75 * dark[..., None]
    lite = blur((k > .982).astype(np.float32), .7)
    c = over(c, '#fbf7ec', .6 * lite)
    # 碎壳颜色
    hit = ID >= 0
    q = tab[ID[hit]]
    r1, r2, kind = q[:, 10], q[:, 11], q[:, 7]
    sm = ramp((r1 * 7.13) % 1, [(0, '#f7f1e4'), (.38, '#efe6d3'), (.56, '#d9c9ac'), (.68, '#bfa988'), (.77, '#a0917c'), (.84, '#7d7467'), (.89, '#d8a896'), (.93, '#c9806a'), (.965, '#8d6a58'), (1, '#57514a')])
    big = q[:, 3] * px > .0045
    pp, qq = P[hit], Q[hit]
    sh = np.where(kind == 1, .86 + .10 * np.cos((pp + 1) * (8 + 10 * r2)) + .12 * np.cos(np.arctan2(qq, pp + .95) * (12 + 5 * r1)), 1.)
    sh = np.where(kind == 2, .72 + .36 * np.sin(((1 - pp).clip(0) ** .7 * (5 + 4 * r1)) % 1 * math.pi), sh)
    shell = ramp(r2, [(0, '#fbf3e4'), (.45, '#f0dfc4'), (.62, '#e2bf9c'), (.76, '#d7a48c'), (.88, '#b98f6c'), (1, '#f1e4dc')])
    sm = np.where(((kind == 1) | (kind == 2))[:, None], shell, sm) * sh[:, None]
    sm = sm * (1 + .05 * g2[hit])[:, None]
    c[hit] = mix(c[hit], sm, np.where(big, .93, .80)[:, None])
    c = over(c, '#e9e2d0', .55 * fresh * (ID < 0))
    c = c * (1 - .72 * hole[..., None])
    c = flatten(c, N / 9, .75)
    rough = .93 + .03 * trough
    rough[hit] = np.where((kind == 1) | (kind == 2), .48, .72)
    rough = blur(rough.astype(np.float32), .8)
    timer('上色')
    finish('sand', blur(H.astype(np.float32), .6), c, rough, px, out, bump=1.05, aor=.12)


if __name__ == '__main__':
    out, pv = sys.argv[1], sys.argv[2]
    sand(out)
    preview(out, pv, 'sand', 2.4, .92); maps_sheet(out, pv, 'sand'); tiles4(out, pv, 'sand', .92)
    timer('预览')
