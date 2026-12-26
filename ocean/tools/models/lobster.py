"""锦绣龙虾（Panulirus ornatus）体长 0.34 m（不算触角）：没有大螯。头胸甲近圆筒，满是朝前的短棘，眼上两根弯角；
两根粗硬的长触角比身子还长，基部三节带刺；腹部六节互相搭着，侧缘有尖，尾扇五片。
蓝绿底，头胸甲散布橙斑，腹节中央一道深带、两侧奶黄眼斑；步足黑蓝相间奶黄条。五对步足撑在 y=0 的石面上，尾部略收。"""
from _lump import *

YB = .058                    # 身体中轴离地高度
SEG = np.linspace(.004, -.142, 7)      # 腹节分界
AX = curve([-.20, -.142, -.09, -.03, .02, .09, .150], [.020, .036, .050, .057, .058, .060, .062])       # 中轴高
RY = curve([-.17, -.142, -.10, -.05, .00, .03, .07, .11, .135, .152, .165], [.010, .018, .0245, .0290, .0325, .0370, .0405, .0370, .0300, .0200, .008])
RZ = curve([-.17, -.142, -.10, -.05, .00, .03, .07, .11, .135, .152, .165], [.013, .0225, .0300, .0345, .0370, .0400, .0425, .0385, .0320, .0230, .009])


def fn(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    ry, rz = RY(x), RZ(x)
    # 腹节：每节前低后高，像瓦片一样搭着
    k = np.clip((SEG[0] - x) / (SEG[0] - SEG[-1]) * 6, 0, 5.999)
    f = k - np.floor(k); ab = smoothstep(.006, -.002, x)
    s = 1 + ab * (.075 * f ** 1.6 - .035)
    dy = (y - AX(x)) / (ry * s); dz = z / (rz * s)
    dy = np.where(dy < 0, dy * mix(1.25, 1.75, ab), dy)           # 腹面平
    d = (np.sqrt(dy ** 2 + dz ** 2) - 1) * np.minimum(ry, rz) * s * .82
    # 腹节侧尖
    for i in range(6):
        c = mix(SEG[i], SEG[i + 1], .70)
        a = np.array([c + .004, AX(c) - RY(c) * .15, RZ(c) * .90]); b = np.array([c - .010, AX(c) - RY(c) * 1.02 - .004, RZ(c) * 1.02])
        d = smin(d, sd_capsule(p * [1, 1, 1] if False else np.stack([x, y, np.abs(z)], -1), a, b, .0085 * (1 - .06 * i), .0014), .008)
    # 颈沟、背中线
    g = np.abs(x - (.078 - 9 * np.clip(np.abs(z) - .0, 0, .05) ** 2 * 1.0 + .10 * np.clip(AX(x) + ry - y, 0, .05)))
    d = d + .0042 * np.exp(-(g / .0045) ** 2) * (x > .03)
    d = d + .0016 * np.exp(-(z / .0024) ** 2) * (x < .075) * (x > .006) * (y > .07)
    d = d + (.0010 * noise(p, .010, 3) + .0006 * noise(p, .005, 4)) * (1 - .7 * ab)
    # 眼窝平台、触角座
    q = np.stack([x, y, np.abs(z)], -1)
    d = smin(d, sd_capsule(q, (.128, .058, .020), (.166, .064, .024), .0155, .0120), .010)
    d = smin(d, sd_capsule(q, (.138, .066, .000), (.162, .069, .000), .0100, .0065), .008)
    d = smin(d, sd_capsule(q, (.060, .030, .0), (-.002, .036, .0), .016, .012), .016)      # 胸板
    return d


def spots(P, scale, seed, r):
    d, _, i = worley(P, scale, seed, 1.)
    return smoothstep(r + .06, r - .05, d) * (i > .25), i


def bell_(d, w):
    return np.exp(-(d / w) ** 2)


def paint(P, N):
    x, y, z = P.T
    n1, n2, n3 = noise(P, .030, 5), noise(P, .009, 6), noise(P, .003, 7)
    ab = smoothstep(.006, -.002, x)
    k = np.clip((SEG[0] - x) / (SEG[0] - SEG[-1]) * 6, 0, 5.999); f = k - np.floor(k)
    up = smoothstep(-.2, .5, N[:, 1])
    # 头胸甲
    c = mix(rgb('#1d3d42'), rgb('#3f7a68'), np.clip(.45 + .4 * n1 + .25 * n2, 0, 1)[:, None])
    c = mix(c, rgb('#101f2c'), (.55 * smoothstep(.15, .6, noise(P, .022, 12)))[:, None])
    s, i = spots(P + .002 * n2[:, None], .015, 8, .30)
    c = mix(c, mix(rgb('#d8742c'), rgb('#e9b25a'), i[:, None]), (.85 * s * up)[:, None])
    g = np.abs(x - (.078 - 9 * np.clip(np.abs(z), 0, .05) ** 2 + .10 * np.clip(AX(x) + RY(x) - y, 0, .05)))
    c = mix(c, rgb('#0b1418'), (.7 * bell_(g, .0035) * (x > .03))[:, None])
    # 腹部
    a = mix(rgb('#5a5a34'), rgb('#8a7a44'), np.clip(.5 + .45 * n1 + .25 * n2, 0, 1)[:, None])
    a = mix(a, rgb('#1a2c33'), (.80 * smoothstep(.22, .34, f) * smoothstep(.66, .52, f))[:, None])
    a = mix(a, rgb('#d9b469'), (.45 * smoothstep(.90, .98, f))[:, None])
    cx = mix(SEG[0], SEG[-1], (np.floor(k) + .46) / 6)
    e = np.hypot(x - cx, (np.abs(z) - RZ(x) * .80) * .8) / .0052
    a = mix(a, rgb('#131c20'), (.8 * smoothstep(1.7, 1.3, e))[:, None]); a = mix(a, rgb('#efdc9a'), (.95 * smoothstep(1.05, .75, e))[:, None])
    d2, i2 = spots(P, .0060, 9, .26); a = mix(a, rgb('#e2cf96'), (.55 * d2 * (1 - smoothstep(.2, .34, f) * smoothstep(.68, .5, f)))[:, None])
    a = mix(a, rgb('#e8d7a4'), (.8 * smoothstep(-.55, -.85, (y - AX(x)) / RY(x)) * (np.abs(z) > RZ(x) * .75))[:, None])
    c = mix(c, a, ab[:, None])
    c = mix(c, rgb('#b9a884'), (.75 * smoothstep(-.35, -.8, N[:, 1]) * (np.abs(z) < .03))[:, None])
    return c * (1 + .06 * n3)[:, None], .40 + .10 * n2 - .06 * ab


def height(P, N):
    ab = smoothstep(.006, -.002, P[:, 0])
    d, _, _ = worley(P, .0055, 21, 1.)
    return .0009 * smoothstep(.5, .1, d) * (1 - .75 * ab) + .00045 * noise(P, .004, 10)


# ------------------------------------------------------------------ 长条零件的贴图
def leg_tile(w, h):
    u, v = np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h)
    m, f = pnoise((h, w), w * .5, 3, 2), pnoise((h, w), w * .12, 4, 2)
    c = mix(rgb('#152636'), rgb('#2f5668'), np.clip(.45 + .4 * m + .25 * f, 0, 1)[..., None])
    st = np.maximum(bell_((u - .25 + .02 * f), .055), bell_((u - .72 + .02 * m), .045))
    c = mix(c, rgb('#e6cf90'), (.85 * smoothstep(.35, .6, st) * (np.sin(v * tau * 5 + 1) > -.55))[..., None])
    c = mix(c, rgb('#d8843c'), (.8 * smoothstep(.965, 1, np.abs(np.cos(v * math.pi * 3))))[..., None])      # 关节
    H = .4 * f + .5 * st
    return c, relief(blur(H, 1.2), .3, .25), .38


def whip_tile(w, h):
    u, v = np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h)
    f = pnoise((h, w), w * .3, 5, 2)
    c = ramp(v + .02 * f, [(0, '#7a3f3a'), (.2, '#9c5a4a'), (.6, '#6d4a4a'), (1, '#3d3036')])
    b = smoothstep(.0, .6, np.sin(v * tau * 9)); c = mix(c, rgb('#d9a98a'), (.45 * b)[..., None])
    r = np.sin(v * tau * 90)
    return c * (1 + .08 * r + .06 * f)[..., None], relief(.35 * r, .4, .25), .42


def fan_tile(w, h):
    """尾扇一片：v 根 → 缘。"""
    u, v = np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h)
    m, f = pnoise((h, w), w * .3, 6, 2), pnoise((h, w), w * .06, 7, 2)
    c = mix(rgb('#22363a'), rgb('#4f5f3c'), np.clip(.5 + .4 * m, 0, 1)[..., None])
    c = mix(c, rgb('#d07a34'), (.75 * smoothstep(.50, .66, v + .04 * m) * smoothstep(.90, .80, v))[..., None])
    c = mix(c, rgb('#14202a'), (.8 * bell_(v - .86, .03))[..., None]); c = mix(c, rgb('#efe0b6'), (.9 * smoothstep(.93, .97, v))[..., None])
    ray = np.sin(u * tau * 16 + .6 * m); c = c * (1 + .12 * ray * smoothstep(.2, .5, v) + .06 * f)[..., None]
    return c, relief(.45 * ray * smoothstep(.15, .5, v) + .2 * f, .3, .3), .42


def spine_tile(w, h):
    v = np.linspace(0, 1, h)[:, None] * np.ones((1, w)); f = pnoise((h, w), 14, 8, 2)
    c = ramp(v + .06 * f, [(0, '#31584f'), (.35, '#c06a2c'), (.7, '#e8a24c'), (1, '#f4dda6')])
    return c, relief(.2 * f, .5, .3), .36


# ------------------------------------------------------------------ 零件
def limb(pts, rad, n, m, rect, part, soft=1., tip=.0, oval=None):
    q = np.linspace(0, 1, m)
    p = resample(CubicSpline(np.linspace(0, 1, len(pts)), np.array(pts, float))(np.linspace(0, 1, 60)), m) if len(pts) > 2 else resample(np.array(pts, float), m)
    r = np.interp(q, np.linspace(0, 1, len(rad)), rad)
    rig = np.stack([q, soft * q, np.full(m, part / 255), 0 * q], 1)
    return pipe(p, r, n, rect, v=q, tip=tip, rig=rig, oval=oval)


def legs(k, rect):
    n, m = [(7, 11), (4, 6), (3, 3)][k]
    out = []
    for i in range(5):
        x0 = .098 - i * .021
        yaw = math.radians((38, 16, -6, -30, -54)[i]); L = (.150, .165, .160, .150, .130)[i]
        for sd in (1, -1):
            rng = np.random.default_rng(10 * i + (sd > 0))
            a = yaw + rng.normal(0, .07); d = np.array([math.sin(a), 0, math.cos(a) * sd]); l = L * rng.uniform(.94, 1.06)
            b = np.array([x0, .036, .026 * sd])
            rise = .046 + .010 * rng.random()
            P = [b, b + d * l * .22 + [0, .004, 0], b + d * l * .50 + [0, rise * .75, 0], b + d * l * .62 + [0, rise * .62, 0], b + d * l * .86 + [0, -.010, 0], b + d * l * 1.02 + [0, -.0365, 0]]
            out.append(limb(P, [.0088, .0074, .0066, .0070, .0050, .0036, .0016], n, m, rect, 2 + (i % 2), 1., tip=1.5))
    return out


def horns(k, rect):
    if k == 2:
        return []
    out = []
    for sd in (1, -1):
        out.append(limb([(.136, .083, .0125 * sd), (.156, .096, .0150 * sd), (.176, .100, .0160 * sd), (.196, .097, .0150 * sd)], [.0066, .0052, .0036, .0010], [7, 4][k], [7, 4][k], rect, 0, 0., tip=1.))
    return out


def feelers(k, rect, rleg):
    n, m = [(7, 20), (4, 9), (3, 5)][k]
    out = []
    for sd in (1, -1):
        base = [(.150, .058, .026 * sd), (.176, .066, .036 * sd), (.200, .078, .046 * sd)]
        out.append(limb(base, [.0135, .0118, .0100], [8, 5, 3][k], [5, 3, 2][k], rleg, 0, 0.))
        q = np.linspace(0, 1, 7)
        c = np.array([.198, .077, .045 * sd]) + np.stack([.30 * q - .10 * q ** 2, .175 * q - .05 * q ** 2.4, sd * (.075 * q + .17 * q ** 2.2) + .02 * np.sin(q * 5 + sd)], 1)
        out.append(limb(c, [.0072, .0052, .0040, .0030, .0021, .0013, .0006], n, m, rect, 1, 1., tip=2.))
        if k < 2:           # 小触角，分两叉
            b = np.array([.166, .066, .009 * sd])
            j = b + [.050, .020, .008 * sd]
            out.append(limb([b, (b + j) / 2 + [0, .006, 0], j], [.0034, .0028, .0024], [5, 3][k], [4, 2][k], rleg, 0, 0.))
            for w in (-1, 1):
                out.append(limb([j, j + [.030, .018 + .006 * w, .010 * sd], j + [.058, .022 + .020 * w, .026 * sd]], [.0016, .0012, .0005], 3, [5, 3][k], rect, 1, .5, tip=2.))
    return out


def spinelets(k, body, rect):
    """头胸甲和触角座上朝前的短棘。"""
    if k == 2:
        return []
    rng = np.random.default_rng(5)
    c = body.v[body.f].mean(1); nn = body.normals()[body.f].mean(1)
    w = ((c[:, 0] > .012) & (c[:, 0] < .165) & (nn[:, 1] > -.15) & (c[:, 1] > .045)).astype(float)
    P, N, *_ = sprinkle(body, [74, 26][k], rng, w, [.0098, .016][k])
    D = unit(N * .75 + np.array([.85, .10, 0]))
    L = rng.uniform(.0050, .0105, len(P)) * np.interp(P[:, 0], [.02, .15], [.8, 1.25])
    s = spikes(P - N * .0012, D, L, L * .27, rect, np.zeros((len(P), 4)), N * (L * .25)[:, None], 1, rng)
    s.rig[:] = 0
    return [s]


def fan(k, rect):
    """尾扇：中间一片，两侧各两片，末端略下垂。"""
    out = []
    nu, nv = [(7, 6), (4, 4), (3, 3)][k]
    for ang, L, W, lift in ((0, .064, .0190, .002), (24, .062, .0185, .000), (-24, .062, .0185, .000), (50, .056, .0175, -.002), (-50, .056, .0175, -.002)):
        q = np.linspace(0, 1, nv); u = np.linspace(-1, 1, nu)
        a = math.radians(ang)
        d, s = np.array([-math.cos(a), 0, math.sin(a)]), np.array([math.sin(a), 0, math.cos(a)])
        o = np.array([-.146, .034 + lift, .006 * np.sign(ang)])
        wd = W * np.interp(q, [0, .3, .7, 1], [.42, .82, 1., .86])
        ln = L * q[:, None] * (1 - .14 * u[None] ** 2 * q[:, None])
        P = o + ln[..., None] * d + (wd[:, None] * u)[..., None] * s + np.stack([0 * ln, -.020 * q[:, None] ** 1.6 - .004 * u ** 2, 0 * ln], -1)
        U = np.stack([np.broadcast_to(u * .5 + .5, ln.shape), np.broadcast_to(q[:, None], ln.shape)], -1)
        U = np.array(rect[:2]) + U * (np.array(rect[2:]) - np.array(rect[:2]))
        g = skin(P, U); g.nrm = Geo.normals(g)
        if g.nrm[:, 1].sum() < 0:
            g = g.flipped(); g.nrm = Geo.normals(g)
        b = g.flipped()
        g.v, b.v = g.v + g.nrm * .0006, b.v + b.nrm * .0006
        out += [g, b]
    return out


def eyes(k, spot):
    out = []
    n, m = [(10, 7), (6, 4), (4, 3)][k]
    for sd in (1, -1):
        q = np.linspace(0, 1, m); a = np.arange(n) / n * tau
        r, z = np.sin(q * math.pi), np.cos(q * math.pi)
        P = np.stack([r[:, None] * np.cos(a), np.broadcast_to(z[:, None], (m, n)), r[:, None] * np.sin(a)], -1) * [.0072, .0074, .0072] + [.156, .084, .0250 * sd]
        g = skin(P, (spot[0], spot[1], spot[2], spot[3]), closed=True)
        c = np.array([.156, .084, .0250 * sd])
        if (Geo.normals(g) * (g.v - c)).sum() < 0:
            g = g.flipped()
        g.nrm = unit(g.v - c); g.rig[:, 2] = 9 / 255
        out.append(tidy(g))
    return out


if __name__ == '__main__':
    t0 = time.time()
    S = 744
    hi = from_sdf(fn, (-.175, .005, -.062), (.185, .112, .062), .0021, 2)
    print('原型', hi.tris, round(time.time() - t0, 1))
    body = [unwrap(decimate(hi, 5600), 70, .008)]
    for n in (1050, 170):
        body.append(decimate(body[-1], n))
    t = bake(body[0], S, lambda P, N, i: paint(P, N), lambda P, N, i: height(P, N))
    lin = lambda q: np.where(q <= .04045, q / 12.92, ((q + .055) / 1.055) ** 2.4)
    A = Atlas(1024)
    A.put(0, 0, lin(t['color'][::-1] / 255.), t['normal'][::-1] / 127.5 - 1, t['rough'][::-1] / 255.)
    k0 = S / 1024
    rl = A.put(750, 0, *leg_tile(248, 1400), ss=2)
    rw = A.put(882, 0, *whip_tile(130, 2040), ss=2)
    rs = A.put(955, 0, *spine_tile(130, 700), ss=2)
    rf = A.put(0, 752, *fan_tile(640, 540), ss=2)
    ec = np.zeros((60, 60, 3)); vv = np.linspace(0, 1, 60)[:, None, None]
    re = A.put(340, 752, mix(rgb('#0b0c10'), rgb('#3a3328'), vv ** 3) * np.ones((60, 60, 1)), np.broadcast_to([0, 0, 1.], (60, 60, 3)), .12)
    tex = A.done(1024)
    lods = []
    for k in range(3):
        b = wrap(body[k]); b.uv = b.uv * k0; b.rig = np.zeros((len(b.v), 4))
        parts = [b, *legs(k, rl), *horns(k, rs), *feelers(k, rw, rl), *spinelets(k, b, rs), *fan(k, rf), *eyes(k, re)]
        g = tidy(fuse(*parts))
        print(k, b.tris, g.tris)
        lods.append(g)
    ship('lobster', lods, tex, reach=.06, floor=0., gamma=.85, lo=.22, samples=32, soft=0., rig='crawl', length=.34, speed=0,
         views=((25, 20, 1.3), (0, 80, 1.3), (55, 16, 3.6, (.13, .07, .01)), (205, 22, 3., (-.09, .05, 0)), (90, 10, 1.6), (0, 6, 2.2, (.03, .05, 0))), size=560)
