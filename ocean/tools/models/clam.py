"""砗磲（Tridacna squamosa / maxima）0.55 m：铰合部朝下坐在礁石里，两扇厚壳各有五道大波褶、边缘互相咬合，壳肋上翘着鳞片；
壳口翻出一圈肉质的外套膜，蓝绿褐相间、布满亮斑，中线上有圆筒形出水管和带须的入水缝。用法：clam.py [look|export] [lod] [tex]"""
from _softlife import *

LEN = .55
YB = -.035                     # 壳顶（铰合部）高度，埋在礁石里
EDGE = np.array([0, .26, .42, .57, .71, .84, 1.])        # 生长层的边线
_z = curve([0, .22, .55, .82, 1], [.012, .078, .118, .118, .098])


def layer(v):
    """在哪一层、层内位置 0..1（1 是翘起的外缘）。"""
    k = np.clip(np.searchsorted(EDGE, v, side='left') - 1, 0, len(EDGE) - 2)
    return np.clip((v - EDGE[k]) / (EDGE[k + 1] - EDGE[k]), 0, 1), k


def valve(a, v, side):
    """一扇壳。a -1..1 前后，v 0 壳顶 → 1 壳口；side +1 右 -1 左。"""
    a, v = np.broadcast_arrays(np.asarray(a, float), np.asarray(v, float))
    ph = a * 1.72
    R = 1 / np.sqrt((np.sin(ph) / .262) ** 2 + (np.cos(ph) / .245) ** 2)
    E = np.sqrt(np.clip(1 - np.abs(a) ** 2.8, 0, 1))
    w = np.cos(tau * (a * 2.45 + .06 * np.sin(3 * a)) + .5)             # 大波褶，两扇同号才咬得上
    amp = .041 * v ** 1.4 * E ** 1.7
    rv = v ** .86
    x = R * np.sin(ph) * rv + .010 * v * np.sin(2.2 * a)
    y = YB + (R * np.cos(ph) + .030) * rv + side * w * .026 * v ** 2.6 * E
    z = side * _z(v) * E + w * amp
    # 生长层：每层外缘翘起再退回，壳肋上翘得最高，成了鳞片
    t, k = layer(v)
    rib = np.clip(.5 + .5 * side * w, 0, 1)
    fine = np.cos(tau * a * 2.45 * 5 + 1.)
    up = (.0026 + .0170 * rib ** 1.5) * np.interp(v, [0, .25, .6, 1], [.1, .6, 1, .35]) * E * (1 + .18 * fine + .25 * np.sin(k * 2.3 + a * 9))
    f = up * t ** 2.2 + fine * .0016 * v * E
    return np.stack([x + f * .5 * a, y + f * .55 * v, z + side * f * .85], -1)


def mantle(a, w):
    """外套膜。a 前后，w -1 右缘翻边 → 0 中线 → 1 左缘翻边。"""
    a, w = np.broadcast_arrays(np.asarray(a, float), np.asarray(w, float))
    shp = a.shape
    a, w = a.ravel(), w.ravel()
    lim = np.clip(a, -.985, .985)
    MR, ML = valve(lim, .985, 1), valve(lim, .985, -1)
    E = np.sqrt(np.clip(1 - np.abs(a) ** 3.0, 0, 1))
    k = .10 + .90 * E
    C = (MR + ML) / 2 - np.stack([0 * a, .016 * E + .012 * np.exp(-((a - .34) / .22) ** 2), 0 * a], 1)
    out = np.zeros((len(a), 3))
    s = np.abs(w)
    q = [0, .10, .34, .62, .76, .88, 1.]
    r1 = .30 * np.sin(a * 31 + 1.3 * np.sin(a * 9)) + .5 * np.sin(a * 53 + 2) * .5
    for M, sd in ((MR, 1), (ML, -1)):
        m = (w <= 0) if sd > 0 else (w > 0)
        o = np.array([0, 0, sd * 1.]) + np.stack([.55 * a, 0 * a, 0 * a], 1)
        o = unit(o)
        up = np.array([0, 1., 0])
        kk, fr = k[:, None], (r1 * (1 if sd > 0 else -1))[:, None]
        K = [C, mix(C, M, .10) + up * .010 * kk, mix(C, M, .42) + up * .020 * kk, mix(C, M, .82) + up * .022 * kk + up * .003 * fr,
             M + (o * .012 + up * .018) * kk + (up * .005 + o * .003) * fr, M + (o * .031 + up * .002) * kk + (o * .006 + up * .006) * fr, M + (o * .029 - up * .024) * kk + (o * .008 + up * .004) * fr]
        K = np.stack(K)
        idx = np.searchsorted(q, s[m], side='right').clip(1, len(q) - 1)
        # 逐段 Catmull-Rom
        t = (s[m] - np.array(q)[idx - 1]) / (np.array(q)[idx] - np.array(q)[idx - 1])
        j = np.nonzero(m)[0]
        P0, P1, P2, P3 = K[np.maximum(idx - 2, 0), j], K[idx - 1, j], K[idx, j], K[np.minimum(idx + 1, len(q) - 1), j]
        t = t[:, None]
        out[m] = .5 * (2 * P1 + (P2 - P0) * t + (2 * P0 - 5 * P1 + 4 * P2 - P3) * t * t + (3 * P1 - P0 - 3 * P2 + P3) * t ** 3)
    n = .0045 * noise(out, .045, 3) + .002 * noise(out, .016, 4)
    out[:, 1] += n * k
    return out.reshape(*shp, 3)


# ------------------------------------------------------------------ 贴图
def mantle_tex(w, h):
    """外套膜的花：中间褐金、往外转蓝绿，亮斑连成放射的虫纹，边缘一道深线加一排眼点。"""
    a, s = np.meshgrid(np.linspace(-1, 1, w), np.linspace(-1, 1, h))
    small = mantle(np.linspace(-1, 1, w // 4)[None], np.linspace(-1, 1, h // 4)[:, None])
    P = np.stack([cv2.resize(small[..., k].astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC) for k in range(3)], -1).astype(float)
    r = np.abs(s)
    warp = P + .010 * np.stack([noise(P, .03, 21), noise(P, .03, 22), noise(P, .03, 23)], -1)
    # 花斑沿横向（朝壳缘）拉长：在 (沿缘, 横向) 坐标里取细胞噪声
    L = a * .40
    q = np.stack([L + .012 * noise(P, .035, 31), s * .115 + .008 * noise(P, .028, 32), 0 * L], -1)
    d1, d2, idv = worley(q, .0125, 5)
    e1, e2, ide = worley(q * [1, .55, 1] + 3, .0062, 7)
    big, mid = fbm(P, .09, 41, 3), fbm(P, .022, 43, 3)
    rim = smoothstep(.42, .86, r + .12 * big)
    base = mix(rgb('#54452a'), rgb('#857043'), np.clip(.5 + .8 * mid, 0, 1)[..., None])                 # 褐金
    blue = mix(rgb('#0f3f6e'), rgb('#1b6f92'), np.clip(.5 + .9 * big + .3 * mid, 0, 1)[..., None])       # 蓝
    grn = mix(rgb('#1f6b52'), rgb('#3d9a63'), np.clip(.5 + .8 * mid, 0, 1)[..., None])                   # 绿
    c = mix(base, blue, np.clip(rim * 1.05 + .30 * smoothstep(.1, .5, big), 0, 1)[..., None])
    c = mix(c, grn, (.75 * smoothstep(.05, .40, fbm(P, .07, 45, 2)) * (1 - .4 * rim))[..., None])
    vein = smoothstep(.02, .22, d2 - d1 + .10 * mid)                 # 细胞之间的暗沟
    c = c * mix(.62, 1., vein)[..., None]
    spot = smoothstep(.46, .16, d1 + .05 * mid) * (idv > .34)
    lit = mix(rgb('#38b7bd'), rgb('#7fd6a2'), smoothstep(.3, .8, idv)[..., None])
    lit = mix(lit, rgb('#c9b65a'), ((1 - rim) * (ide > .45) * .75)[..., None])
    c = mix(c, lit, (spot * (.42 + .45 * rim))[..., None])
    ring = np.exp(-((d1 - .34) / .06) ** 2) * (idv > .4)
    c = mix(c, rgb('#0b2740'), (.45 * ring)[..., None])
    fine = smoothstep(.34, .10, e1)
    c = mix(c, lit, (.55 * fine * smoothstep(.1, .8, rim + .5 * big))[..., None])
    dots = smoothstep(.36, .16, worley(q * [1, .7, 1] + 7, .0030, 9)[0]) * smoothstep(-.2, .35, mid)      # 细密的亮点
    c = mix(c, mix(rgb('#d8c47a'), rgb('#8fe0d8'), rim[..., None]), (.42 * dots)[..., None])
    c = c * (1 + .20 * noise(P, .0028, 71) + .22 * mid)[..., None]
    line = np.exp(-((r - .865) / .022) ** 2)                         # 边缘深线与眼点
    c = mix(c, rgb('#0a1c2e'), (.85 * line)[..., None])
    ex = np.abs(((a * 62 + .3 * np.sin(a * 40)) % 1) - .5) * 2
    eye = np.exp(-((r - .905) / .016) ** 2 - (ex / .42) ** 2)
    c = mix(c, rgb('#8ff0e4'), np.clip(eye * 1.1, 0, 1)[..., None])
    c = mix(c, rgb('#3a2f1c'), smoothstep(.945, 1., r)[..., None])
    # 中线与入水缝
    c = c * mix(.55, 1, smoothstep(.0, .07, r))[..., None]
    slit = smoothstep(.030, .012, r + .02 * noise(P, .01, 51)) * smoothstep(.12, .20, a) * smoothstep(.62, .54, a)
    c = mix(c, rgb('#0a0c10'), slit[..., None])
    lip = np.exp(-((r - .055) / .022) ** 2) * smoothstep(.10, .18, a) * smoothstep(.66, .58, a)
    c = mix(c, rgb('#b9a35c'), (.5 * lip)[..., None])
    H = .9 * vein + .8 * spot - 1.2 * slit + .5 * lip + .35 * mid + .25 * noise(P, .004, 61)
    c = c * mix(.72, 1.03, cavity(H, .9, (4, 12)))[..., None]
    return np.clip(c, 0, 1), relief(blur(H, 1.8), .30, .42), np.clip(.34 + .10 * (1 - vein) + .05 * mid, 0, 1)


def shell_tex(w, h):
    """壳面：灰白底，生长层横线、放射细肋，低处长满藻壳与粉紫钙藻，壳口发白。"""
    a, v = np.meshgrid(np.linspace(-1, 1, w), np.linspace(0, 1, h))
    small = valve(np.linspace(-1, 1, w // 4)[None], np.linspace(0, 1, h // 4)[:, None], 1)
    P = np.stack([cv2.resize(small[..., k].astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC) for k in range(3)], -1).astype(float)
    big, mid, fin = fbm(P, .08, 5, 3), fbm(P, .022, 6, 4), noise(P, .0032, 7)
    wv = np.cos(tau * (a * 2.45 + .06 * np.sin(3 * a)) + .5)
    t, k = layer(v)
    lay = t ** 2
    grow = np.sin(v * 150 + 6 * wv * v + 5 * mid)
    rad = np.cos(tau * a * 2.45 * 4 + 1.) 
    H = .9 * lay + .30 * grow * smoothstep(.15, .5, v) + .35 * rad * v + 1.3 * mid + .30 * fin + .5 * pnoise((h, w), 9, 81, 2)
    c = mix(rgb('#a89c84'), rgb('#e4dcc6'), np.clip(.55 + .30 * grow * .5 + .5 * mid + .2 * lay, 0, 1)[..., None])
    alg = smoothstep(-.10, .50, .72 - v + .9 * big + .45 * mid - .30 * lay)
    c = mix(c, mix(rgb('#5d5a36'), rgb('#7d7348'), np.clip(.5 + mid, 0, 1)[..., None]), (.80 * alg)[..., None])
    pk = smoothstep(.16, .40, fbm(P + 5, .05, 9, 3)) * smoothstep(1., .75, v)
    c = mix(c, mix(rgb('#a5647c'), rgb('#c792a0'), np.clip(.5 + .8 * mid, 0, 1)[..., None]), (.72 * pk)[..., None])
    c = c * mix(.62, 1.05, smoothstep(.0, .25, t))[..., None]                # 上一层鳞缘投下的暗
    c = mix(c, rgb('#f2ecda'), (.60 * smoothstep(.70, 1., t))[..., None])
    c = mix(c, rgb('#6e6a48'), (.35 * smoothstep(.1, .5, fbm(P + 9, .03, 12, 4)) * (1 - t))[..., None])
    c = c * mix(.50, 1.05, cavity(H, .8, (3, 9, 22)))[..., None]
    return np.clip(c, 0, 1), relief(blur(H, .9), .30, .8), np.clip(.78 + .08 * mid, 0, 1)


# ------------------------------------------------------------------ 网格
def build(kind, ms, ss_, tube_):
    na, nv = [(62, 0), (30, 0), (15, 3)][kind]
    ma, mw = [(92, 19), (42, 11), (15, 7)][kind]
    gs = []
    a = np.sin(np.linspace(-1, 1, na) * np.pi / 2 * .96) / math.sin(np.pi / 2 * .96)
    if kind == 2:                                       # 列放在波峰波谷上
        a = np.array([-1, -.93, -.80, -.67, -.47, -.27, -.13, 0, .14, .28, .42, .60, .78, .92, 1.])
    for sd in (1, -1):
        if kind == 0:                                   # 每层三行：退进去的沟、中段、翘起的外缘
            v = np.concatenate([[0.]] + [[EDGE[k] + (.004 if k else .10), mix(EDGE[k], EDGE[k + 1], .62), EDGE[k + 1]] for k in range(6)])
        elif kind == 1:
            v = np.array([0, .26, .30, .57, .61, .84, 1.])
        else:
            v = np.array([0, .5, 1.])
        P = valve(a[None], v[:, None], sd)
        U, V = np.meshgrid((a + 1) / 2, v)
        W = np.stack([ss_[0] + (ss_[2] - ss_[0]) * (U if sd > 0 else 1 - U), ss_[1] + (ss_[3] - ss_[1]) * V], -1)
        g = skin(P, W)
        if (g.normals()[len(g.v) // 2 - na // 2:len(g.v) // 2 + na // 2, 2] * sd).mean() < 0:
            g = g.flipped()
        g.tint = np.clip((1 + .10 * noise(g.v, .06, 8 + sd))[:, None] * mix(.70, 1, smoothstep(-.03, .10, g.v[:, 1]))[:, None] * np.array([[1, 1, 1.]]), 0, 1)
        gs.append(tidy(g))
    b = np.sin(np.linspace(-1, 1, ma) * np.pi / 2 * .94) / math.sin(np.pi / 2 * .94) if kind < 2 else a      # 最粗一级壳和膜用同一组列，壳口才不会戳出来
    w = {19: [-1, -.94, -.88, -.82, -.76, -.68, -.52, -.32, -.10, 0], 11: [-1, -.90, -.79, -.66, -.35, 0], 7: [-1, -.86, -.72, 0]}[mw]
    w = np.r_[w, -np.array(w[:-1])[::-1]]
    P = mantle(b[None], w[:, None])
    U, V = np.meshgrid((b + 1) / 2, (w + 1) / 2)
    g = skin(P, np.stack([ms[0] + (ms[2] - ms[0]) * U, ms[1] + (ms[3] - ms[1]) * V], -1))
    if g.normals()[len(w) // 2 * ma + 5:len(w) // 2 * ma + ma - 5, 1].mean() < 0:
        g = g.flipped()
    g.rig[:, 3] = .45
    gs.append(tidy(g))
    gs.append(siphon(kind, ms))
    if kind == 0:
        gs.append(fringe(ms))
    return tidy(fuse(*gs), 1e-10)


def siphon(kind, ms):
    """出水管：中线上一截圆筒，口沿薄，里面发黑。"""
    a0 = -.27
    c = mantle(np.array([a0]), np.array([0.]))[0]
    n = [14, 8, 5][kind]
    prof = [[(.030, .000), (.0215, .012), (.0175, .026), (.0165, .034), (.0125, .035), (.0100, .024), (.0085, .004)], [(.028, .0), (.017, .030), (.0115, .033), (.009, .006)], [(.026, 0), (.013, .032)]][kind]
    a = np.arange(n) / n * tau
    P = np.stack([np.stack([c[0] + r * 1.15 * np.cos(a), c[1] + y + 0 * a + .003 * np.sin(2 * a), c[2] + r * np.sin(a)], 1) for r, y in prof])
    t = np.linspace(0, 1, len(prof))
    U, V = np.meshgrid(a0 * .5 + .5 + .030 * np.cos(a), t)
    vv = .5 + np.interp(t, [0, .5, 1], [.16, .10, .04])[:, None] * np.sin(a)[None]
    W = np.stack([ms[0] + (ms[2] - ms[0]) * (a0 * .5 + .5 + np.interp(t, [0, .5, 1], [.045, .03, .012])[:, None] * np.cos(a)[None]), ms[1] + (ms[3] - ms[1]) * vv], -1)
    W = np.concatenate([W, W[:, :1]], 1)
    dark = np.interp(np.arange(len(prof)), np.arange(len(prof)), [1.] * len(prof))
    if kind < 2:
        dark = np.array([.95, 1., 1., 1., .5, .16, .05])[:len(prof)] if kind == 0 else np.array([.95, 1., .45, .05])
    g = skin(P, W, closed=True, tint=np.repeat(dark[:, None, None] * np.ones((1, n, 1)), 3, 2))
    if (g.normals()[:n] * (P[0] - c)).sum() < 0:
        g = g.flipped()
    g.rig[:, 3] = .5
    m = G(np.concatenate([P[-1], [P[-1].mean(0) - np.array([0, .002, 0])]]), np.array([(j, (j + 1) % n, n) for j in range(n)]), np.tile(np.array([[ms[0] + (ms[2] - ms[0]) * .5, ms[1] + (ms[3] - ms[1]) * .5]]), (n, 3, 1)), None, None, None, np.full((n + 1, 3), .04))
    if m.normals()[-1, 1] < 0:
        m = m.flipped()
    return fuse(g, m)


def fringe(ms):
    """入水缝两侧的短须。"""
    rng = np.random.default_rng(6)
    gs = []
    for k, a0 in enumerate(np.linspace(.17, .57, 26)):
        for sd in (-1, 1):
            p = mantle(np.array([a0 + rng.normal(0, .004)]), np.array([sd * -.045]))[0]
            d = unit(np.array([rng.normal(0, .3), 1.0, -sd * rng.uniform(-.1, .9)]))
            L, r = rng.uniform(.007, .013), .0017
            u = (a0 + 1) / 2
            g = pipe(np.stack([p - d * .002, p + d * L * .6]), [r, r * .7], 3, (ms[0] + (ms[2] - ms[0]) * u, ms[1] + (ms[3] - ms[1]) * .56, ms[0] + (ms[2] - ms[0]) * (u + .006), ms[1] + (ms[3] - ms[1]) * .60), tip=3., tint=np.array([[.8] * 3, [1.] * 3]))
            g.rig[:, 3] = .6
            gs.append(g)
    return fuse(*gs)


if __name__ == '__main__':
    A = Atlas(1024)
    ms = A.put(0, 512, *mantle_tex(2048, 1024), ss=2)
    ss_ = A.put(0, 0, *shell_tex(2048, 1008), ss=2)
    tex = A.done(1024)
    lods = [build(k, ms, ss_, None) for k in range(3)]
    print([g.tris for g in lods])
    ship('clam', lods, tex, reach=.10, gamma=.9, lo=.14, samples=40, soft=.35, rig='static', length=LEN,
         views=((20, 14), (120, 48), (88, 10), (268, 10)) if 'ends' in ARGS else ((20, 14), (120, 48), (30, 30, 3, (-.10, .25, .04)), (15, 5, 3.0, (.05, .16, .12))), size=620)
