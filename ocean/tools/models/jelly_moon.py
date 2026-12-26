"""海月水母（Aurelia）伞径 0.30 m：浅碟形乳白半透明伞，缘分八瓣；四枚马蹄形紫粉生殖腺透过伞顶可见；
十六组辐管，八条直、八条分枝到缘成网；缘上几百根细短触手；四条褶边口腕。用法：jelly_moon.py [look|export] [lod] [rig] [tex]"""
from _smalllife import *

R = .15
RIM = .815          # 伞缘的 rig.x：引擎里触手根的位移正好等于伞上 0.8 处的位移，取 1 会让触手脱开
NOTCH = np.arange(8) * tau / 8


def lobe(a):
    """缘的轮廓：八个浅凹，凹处藏着平衡棒。"""
    d = np.abs((np.asarray(a)[..., None] - NOTCH + math.pi) % tau - math.pi)
    n = np.exp(-(d.min(-1) / .055) ** 2)
    return 1 - .030 * n - .007 * np.cos(8 * a) + .014 * np.sin(2 * a + .7) + .008 * np.sin(3 * a + 2.)


def wave(a):
    """缘的上下起伏，单位米。"""
    return .0042 * np.sin(2 * a + .4) + .0032 * np.sin(3 * a + 2.1) + .0030 * np.cos(8 * a + .3) + .0012 * np.sin(16 * a + 1)


TOP = curve([0, .15, .35, .55, .72, .85, .94, .985, 1.], [.0415, .0405, .0350, .0245, .0110, -.0040, -.0185, -.0290, -.0355])
BOT = curve([0, .15, .35, .55, .72, .85, .94, .985, 1.], [.0150, .0155, .0150, .0095, .0005, -.0115, -.0238, -.0325, -.0362])


def surf(prof, tuck=0.):
    def f(r, a):
        q = R * r * mix(1, lobe(a), smoothstep(.45, 1, r))
        q = q * (1 - tuck * smoothstep(.93, 1, r))
        y = prof(r) + wave(a) * smoothstep(.40, 1, r) ** 1.5
        return np.stack([q * np.cos(a), y, q * np.sin(a)], -1)
    return f


def bell_rig(r, a):
    return np.stack([RIM * r, .15 + .5 * r, 0 * r, .90 + 0 * r], 1)


# ------------------------------------------------------------------ 贴图
def canals(n):
    """辐管图：直管八条，分枝管八组，近缘处横向连成网。返回粗管、细网。"""
    rng = np.random.default_rng(4)
    P = lambda r, a: np.stack([.5 + .5 * r * np.cos(a), .5 + .5 * r * np.sin(a)], -1)
    big, net = [], []
    rs = np.linspace(.33, .972, 40)
    wob = lambda s, A: A * np.interp(rs, np.linspace(.3, .972, 9), rng.normal(0, 1, 9)) * smoothstep(.3, .5, rs)
    for k in range(16):
        a0 = k * tau / 16 + tau / 32 * 0
        if k % 2:
            big.append((P(rs, a0 + wob(0, .006)), 4, 3, .8))
            continue
        # 分枝：缘上 13 条，往里两两并拢
        m = 13
        slot = (np.arange(m) - (m - 1) / 2) / m * (tau / 16 * 1.86)
        slot = slot + rng.normal(0, .006, m)
        lv = [(.36, 1), (.52, 3), (.65, 5), (.77, 9), (.88, 13)]
        grp = {1: np.zeros(m, int), 3: np.repeat([0, 1, 2], [4, 5, 4]), 5: np.repeat([0, 1, 2, 3, 4], [2, 3, 3, 3, 2]), 9: np.repeat(range(9), [1, 1, 2, 1, 3, 1, 2, 1, 1]), 13: np.arange(m)}
        rad = {c: np.clip(rng.normal(0, .020, m), -.035, .035) for _, c in lv}
        tracks = []
        for j in range(m):
            xs, ys = [.20, .28], [0., 0.]
            for r, c in lv:
                g = grp[c]
                xs.append(r + rad[c][g[j]]); ys.append(slot[g == g[j]].mean() * (.55 if c == 3 else .85 if c == 5 else 1))
            xs.append(.99); ys.append(slot[j])
            t = PchipInterpolator(xs, ys)(rs) + .006 * np.interp(rs, np.linspace(.3, .972, 14), rng.normal(0, 1, 14)) * smoothstep(.6, .9, rs)
            tracks.append(t)
            big.append((P(rs, a0 + t), 4, 2, .8))
        for j in range(m - 1):                    # 近缘的横连
            for _ in range(3):
                r = rng.uniform(.74, .955); i = np.argmin(np.abs(rs - r))
                r2 = min(r + rng.uniform(.012, .040), .965); i2 = np.argmin(np.abs(rs - r2))
                u = np.linspace(0, 1, 6)
                net.append((P(mix(rs[i], rs[i2], u) + .008 * np.sin(u * math.pi) * rng.choice([-1, 1]), a0 + mix(tracks[j][i], tracks[j + 1][i2], u)), 2, 2, .7))
    a = np.linspace(0, tau, 400)
    big.append((P(.972 + .003 * np.sin(9 * a), a), 4, 4, .8))
    return lines(n, big), lines(n, net)


def gonads(x, y, n1, seed=0):
    """四枚马蹄环：返回 带子强度、囊内强度、沿带的褶。开口朝中心。"""
    band_, pouch, fold = np.zeros_like(x), np.zeros_like(x), np.zeros_like(x)
    for k in range(4):
        rng = np.random.default_rng(10 + k)
        a = tau / 8 + k * tau / 4 + rng.normal(0, .035)
        c = .350 + rng.normal(0, .008)
        u, v = x * math.cos(a) + y * math.sin(a) - c, -x * math.sin(a) + y * math.cos(a)
        u, v = u / (1.0 + rng.normal(0, .03)), v / (1.10 + rng.normal(0, .04))
        th = np.arctan2(v, u)
        d = np.hypot(u, v)
        r0 = .132 * (1 + .05 * np.sin(2 * th + rng.random() * 6) + .035 * np.sin(5 * th + rng.random() * 6)) - .030 * np.exp(-((np.abs(th) - math.pi) / .8) ** 2)
        w = .030 * (1 + .30 * np.sin(17 * th + 3 * n1 + rng.random() * 6) * .6 + .25 * np.sin(29 * th + 2 * n1)) * mix(1, .75, smoothstep(1.4, 2.6, np.abs(th)))
        gap = smoothstep(2.72, 2.50, np.abs(th) + .06 * n1)          # 开口
        b = smoothstep(1.05, .55, np.abs(d - r0) / w) * gap
        band_ = np.maximum(band_, b)
        pouch = np.maximum(pouch, smoothstep(r0 + .012, r0 - .02, d))
        fold += np.where(b > 0, np.sin(46 * th + 3.5 * n1 + 40 * (d - r0) * np.sign(np.sin(23 * th))), 0)
    return band_, pouch, fold


def disc_maps(n, below):
    """伞面（below=False 为外伞）的颜色、法线、粗糙度。"""
    yy, xx = np.mgrid[0:n, 0:n]
    x, y = (xx + .5) / n * 2 - 1, (yy + .5) / n * 2 - 1
    r, a = np.hypot(x, y), np.arctan2(y, x)
    x, y = x * 1.0, y * 1.0
    m, f, g = pnoise((n, n), n * .16, 1 + below, 3), pnoise((n, n), n * .02, 3 + below, 2), pnoise((n, n), n * .006, 5 + below, 1)
    big, net = canals(n)
    big, net = blur(big, 1.6 if not below else 1.0), blur(net, 1.3)
    halo = blur(big, n * .008)
    wx, wy = x + .008 * pnoise((n, n), n * .05, 31), y + .008 * pnoise((n, n), n * .05, 32)
    band_, pouch, fold = gonads(wx, wy, pnoise((n, n), n * .05, 33))
    s = (lambda q: q) if below else (lambda q: blur(q, n * .0028))
    band_, pouch = s(band_), blur(pouch, n * .004)
    # 胶质：中央厚而浊，中环清，近缘又变白
    milk = np.interp(r, [0, .22, .42, .62, .80, .93, 1], [.55, .46, .34, .26, .34, .58, .92]) + .10 * m + .04 * f
    c = mix(rgb('#8d95a0'), rgb('#dfe3e6'), np.clip(milk, 0, 1)[..., None])
    c = mix(c, rgb('#c9bdd0'), (.22 * smoothstep(.55, .1, r))[..., None])
    fade = smoothstep(.33, .46, r)
    big, net, halo = big * fade, net * fade, halo * fade
    c = mix(c, rgb('#eceaf0'), np.clip(.40 * big + .55 * halo + .24 * net, 0, .8)[..., None])
    # 口腕根部隔着伞顶透出来的淡十字
    cross = np.minimum(np.abs(x) + .10 * y * y, np.abs(y) + .10 * x * x)
    cross = blur(smoothstep(.060, .018, cross + .012 * f) * smoothstep(.34, .10, r), n * .006)
    c = mix(c, rgb('#eee6ee'), ((.12 if below else .34) * cross)[..., None])
    # 胃囊与胃丝
    c = mix(c, rgb('#b8a3bd'), ((.42 if below else .30) * pouch)[..., None])
    fil = blur((pnoise((n, n), n * .007, 41, 1) > .28).astype(float), .8) * pouch * (1 - band_)
    c = mix(c, rgb('#d9c4d6'), (.45 * fil)[..., None])
    k = band_ * (.95 if below else .74)
    gc = mix(rgb('#8d68a0'), rgb('#dcb0cc'), np.clip(.55 + .34 * s(fold) + .30 * f, 0, 1)[..., None])
    c = mix(c, gc, k[..., None])
    rim = np.clip(blur(band_, n * .006) - band_, 0, 1)
    c = mix(c, rgb('#f1e4ee'), np.clip(1.1 * rim, 0, .55)[..., None])
    H = .25 * f * .3 + .9 * k * (.6 + .4 * s(fold)) * (1.3 if below else .35) + .5 * m * .4
    if below:                                          # 内伞：环肌的细同心纹，中央口柄处发白
        ring = np.sin(r * 330 + 3 * pnoise((n, n), n * .04, 51)) * smoothstep(.48, .60, r) * smoothstep(.97, .9, r)
        c = c * (1 + .055 * ring - .05)[..., None]
        H = H + .22 * ring + .8 * big
        c = mix(c, rgb('#e6dfe6'), (.55 * smoothstep(.16, .06, r))[..., None])
    else:                                              # 外伞：刺胞疣的细点
        q = disc(n, n, n * .0125, 7)
        warts = np.zeros((n, n)); i = np.round(q).astype(int) % n; warts[i[:, 1], i[:, 0]] = 1
        warts = blur(warts, n * .0016); warts /= warts.max()
        H = H + .55 * warts - .35 * big * .6
        c = mix(c, rgb('#f0f0f2'), (.28 * warts)[..., None])
    c = c * (1 + .04 * g)[..., None]
    c = mix(c, rgb('#f2f1f4'), (.65 * smoothstep(.945, 1.0, r))[..., None])      # 缘
    nr = relief(blur(H, .8), n * .0012 / 1.6, .40)
    return np.clip(c, 0, 1), nr, np.clip(.24 + .06 * f + .10 * k + .05 * smoothstep(.9, 1, r), .12, 1)


def lace_map(w, h):
    """口腕薄片：u 0 中肋 → 1 褶边，v 根 → 梢。缘上一排细指突，面上横向细脉。"""
    u, v = np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h)
    m, f, g = pnoise((h, w), w * .5, 61, 2), pnoise((h, w), w * .09, 62, 2, .35), pnoise((h, w), w * .035, 63, 1)
    c = mix(rgb('#d2ced8'), rgb('#f6f3f7'), np.clip(.45 + .28 * m + .22 * f + .30 * smoothstep(.45, 0, u), 0, 1)[..., None])
    # 分叉的横脉
    vein = np.abs(np.sin(v * 95 + 5 * u + 3.0 * m + 1.4 * f))
    vein = smoothstep(.90, 1, vein) * smoothstep(.04, .2, u) * smoothstep(1., .75, u)
    c = mix(c, rgb('#f3eff3'), (.40 * vein)[..., None])
    pleat = np.sin(v * 330 + 5 * m + 6 * u) * smoothstep(.25, .8, u)
    c = c * (1 + .10 * pleat)[..., None]
    c = mix(c, rgb('#c79ab8'), (.32 * smoothstep(.55, .95, u + .08 * m))[..., None])
    fr = np.sin(v * 520 + 6 * m) * .5 + .5                          # 指突
    e = smoothstep(.86 + .05 * fr, .95, u)
    c = mix(c, mix(rgb('#b08aa8'), rgb('#f7eef4'), fr[..., None]), (.75 * e)[..., None])
    c = mix(c, rgb('#ece7ec'), (.7 * smoothstep(.10, .02, u))[..., None])
    H = .5 * f + .9 * pleat + .3 * vein + .8 * e * fr + .8 * smoothstep(.12, .0, u) + .12 * g
    return np.clip(c * (1 + .05 * g)[..., None], 0, 1), relief(blur(H, 1.6), .12, .16), np.clip(.38 + .06 * f, 0, 1)


def texture():
    A = Atlas(1024)
    c, n, r = disc_maps(1360, False)
    top = A.put(3, 3, c, n, r, ss=2)
    c, n, r = disc_maps(660, True)
    bot = A.put(690, 3, c, n, r, ss=2)
    c, n, r = lace_map(520, 1340)
    arm = A.put(690, 340, c, n, r, ss=2)
    h = 640
    v = np.linspace(0, 1, h)[:, None] * np.ones((1, 96))
    c = ramp(v + .05 * pnoise((h, 96), 40, 71), [(0, '#cfccd6'), (.4, '#dcdae2'), (1, '#f0ecf2')])
    b = smoothstep(.55, .95, np.sin(v * 130 + pnoise((h, 96), 60, 72)))      # 刺胞环带
    c = mix(c, rgb('#b9a3bd'), (.35 * b)[..., None])
    ten = A.put(965, 340, c, relief(.4 * b, .2, .4), .35, ss=2)
    return A, top, bot, arm, ten


# ------------------------------------------------------------------ 形体
def arms(rect, nseg, rows, nw):
    out = []
    for k in range(4):
        rng = np.random.default_rng(80 + k)
        a = k * tau / 4 + rng.normal(0, .10)
        L = rng.uniform(.150, .180)
        o, sd = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
        t = np.linspace(0, 1, 40)
        sway, tw = rng.uniform(-.030, .030), rng.uniform(-.5, .5)
        p = o * (.006 + .052 * t ** .9 - .010 * t ** 3 + .010 * np.sin(t * 5 + k))[:, None] + [0, 1, 0] * (.004 - L * (t * .92 + .08 * t * t))[:, None] + sd * (sway * t ** 1.7 + .010 * np.sin(t * 6 + 2 * k) * t)[:, None]
        mid = resample(p, nseg + 1)
        q = np.linspace(0, 1, nseg + 1)
        T = unit(np.gradient(mid, axis=0))
        wide = np.interp(q, [0, .05, .16, .40, .70, .90, 1], [.010, .016, .0255, .0270, .0190, .0095, .0020])
        amp = np.interp(q, [0, .10, .3, .7, 1], [.0010, .0060, .0112, .0092, .0020])
        ph = np.cumsum(1 + .28 * np.interp(q, np.linspace(0, 1, 7), rng.normal(0, 1, 7))) / (nseg + 1) * tau * nw
        rig = np.stack([q ** 1.05, .5 + .5 * q, np.full(nseg + 1, 1 / 255), np.full(nseg + 1, .82 + .045 * k)], 1)
        for s in (-1, 1):
            an = s * (.72 + .22 * np.sin(q * 4 + k)) + tw * q                # 两片唇夹成朝外的 V
            S0 = unit(sd - T * (T @ sd)[:, None]); N0 = np.cross(T, S0)
            N0 = N0 * np.sign((N0 @ o).mean())
            S = np.sin(an)[:, None] * S0 + np.cos(an)[:, None] * N0
            n = np.cross(T, S)
            out += list(frill(mid, S, wide * (1 + .1 * rng.normal()), amp, ph, rows, n, rect, rig, 90 + k * 2 + (s > 0), phase0=rng.random() * 6, curl=.18 * s))
    return fuse(*out)


def manubrium(rect, n, m):
    """口柄：伞底中央一小段四棱的短管，随伞心不动，把口腕根部包住。"""
    q = np.linspace(0, 1, m)
    a = np.arange(n) / n * tau
    r = np.interp(q, [0, .25, .6, 1], [.030, .0165, .0135, .0150])[:, None] * (1 + np.interp(q, [0, .3, 1], [.30, .26, .24])[:, None] * np.cos(4 * a))
    y = np.interp(q, [0, .25, 1], [.0185, .0120, -.0130])[:, None] + 0 * a
    P = np.stack([r * np.cos(a), y, r * np.sin(a)], -1)
    U = np.stack([np.broadcast_to(.05 + .30 * np.abs(((np.arange(n + 1) / n * 4) % 1) - .5) * 2, (m, n + 1)), np.broadcast_to(q[:, None] * .10, (m, n + 1))], -1)
    U = np.array(rect[:2]) + U * (np.array(rect[2:]) - np.array(rect[:2]))
    g = skin(P, U, closed=True, rig=np.array([0, .1, 0, .85]))
    nn = Geo.normals(g)
    if (nn[:, 0] * g.v[:, 0] + nn[:, 2] * g.v[:, 2]).sum() < 0:
        g = g.flipped()
    nn = unit(Geo.normals(g)); k = np.repeat(np.interp(q, [0, .25, .6, 1], [1, .75, .15, 0]), n)[:, None]      # 根部法线并进伞底
    g.nrm = unit(mix(nn, np.array([0, -1., 0]), k))
    g.tint[:] = 1
    return g


def fringe(rect, n, segs, fat, seed=3):
    """缘触手：从外伞近缘处伸出，先往外往下再随水弯。"""
    rng = np.random.default_rng(seed)
    a = (np.arange(n) + rng.uniform(-.35, .35, n)) / n * tau
    nd = np.abs((a[:, None] - NOTCH + math.pi) % tau - math.pi).min(1)
    a = a[nd > .022]
    n = len(a)
    P = surf(BOT)(rng.uniform(.984, .997, n), a)
    o = np.stack([np.cos(a), 0 * a, np.sin(a)], 1); t = np.stack([-np.sin(a), 0 * a, np.cos(a)], 1)
    ring = np.stack([np.cos(a), np.sin(a), 0 * a], 1)
    n1, n2, n3 = noise(ring, .55, 5), noise(ring, .30, 6), noise(ring, .12, 7)
    D = unit(o * (.42 + .28 * n1)[:, None] + [0, -1, 0] + t * (.35 * n2 + rng.normal(0, .10, n))[:, None])
    L = .027 * (1 + .30 * n1 + .15 * n3) * rng.uniform(.72, 1.18, n)
    bend = (-o * (.45 + .3 * n2)[:, None] + t * (.55 * n1 + .3 * n3)[:, None] + [0, -.3, 0]) * L[:, None] * .75
    # 触手短，梢头只给 0.5，免得引擎里甩出的幅度比触手还长
    rigs = np.stack([np.zeros(n), np.full(n, .5), np.full(n, 2 / 255), np.clip(.90 + .10 * n1, .8, 1)], 1)
    P = P + [0, .0005, 0]
    return spikes(P, D, L, np.full(n, .00062 * fat), rect, rigs, bend, segs, rng, np.repeat(rng.uniform(.88, 1, (n, 1)), 3, 1))


def model(k, rc):
    top, bot, arm, ten = rc
    uvp = lambda rect: lambda r, a: np.stack([mix(rect[0], rect[2], .5 + .5 * r * np.cos(a)), mix(rect[1], rect[3], .5 + .5 * r * np.sin(a))], -1)
    ro, no = [([0, .09, .22, .36, .52, .67, .80, .90, .96, 1.], [1, 16, 32, 32, 64, 64, 128, 128, 128, 128]),
              ([0, .16, .36, .60, .82, .94, 1.], [1, 12, 24, 40, 48, 48, 48]), ([0, .45, .82, 1.], [1, 9, 18, 18])][k]
    ri, ni = [([0, .15, .32, .52, .74, .90, 1.], [1, 16, 32, 48, 64, 64, 128]), ([0, .30, .62, .90, 1.], [1, 12, 24, 24, 48]), ([0, .7, 1.], [1, 8, 18])][k]
    if k == 2:
        a = disk(surf(TOP), ro, no, uvp(top), bell_rig)
    else:
        a = disk(surf(TOP), ro, no, uvp(top), bell_rig)
    b = disk(lambda r, t: np.where((r >= .999)[..., None], surf(TOP)(r, t), surf(BOT)(r, t)), ri, ni, uvp(bot), bell_rig, up=False)
    # 缘上两层共点，法线取两边平均才圆
    an, bn = Geo.normals(a), Geo.normals(b)
    e, z = slice(len(a.v) - no[-1], None), slice(len(b.v) - ni[-1], None)
    s = unit(an[e] + bn[z])
    an[e], bn[z] = unit(an[e] * .5 + s), unit(bn[z] * .5 + s)
    a.nrm, b.nrm = an, bn
    parts = [a, b, arms(arm, [52, 15, 4][k], [[0, .55, 1.], [0, 1.], [0, 1.]][k], [6.2, 3., 1.][k])]
    if k < 2:
        parts.append(manubrium(arm, [24, 8][k], [5, 3][k]))
    parts.append(fringe(ten, [400, 170, 40][k], [2, 1, 1][k], [1, 1.9, 3.6][k]))
    print(k, [p.tris for p in parts])
    return tidy(fuse(*parts))


if __name__ == '__main__':
    A, *rc = texture()
    tex = A.done(1024)
    lods = [model(k, rc) for k in range(3)]
    ao = []
    for g in lods:                                     # 透光的身体不该有重阴影，只压一点伞底和褶缝
        part = np.round(g.rig[:, 2] * 255)
        q = np.where(part == 0, mix(.74, 1, smoothstep(-.6, .3, g.normals()[:, 1])), 1.)
        m = part == 1
        q[m] = .66 + .34 * ambient(G(g.v[m], (np.cumsum(m) - 1)[g.f[m[g.f].all(1)]]), 32, .025)
        ao.append(q)
    ship('jelly_moon', lods, tex, ao=ao, soft=.55, rig='jelly', length=.30, speed=.06,
         views=((25, 4), (20, 62), (30, -28), (40, -12, 3.0, (.05, -.05, .05))), size=640)
