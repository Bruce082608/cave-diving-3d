"""海羊齿（Comanthus）0.28 m：指甲盖大的中央盘上分叉出三十条腕，向外张开再往里卷，像一丛蕨叶；
每条腕两侧整齐地排着细羽枝，呈浅 V 形；盘下一圈带钩的卷枝抓住礁石。用法：crinoid.py [look|export] [lod] [rig] [tex]"""
from _softlife import *

S = .28
PAL = dict(arm='#8a5530', arm2='#d9b98a', joint='#4e2c18', pin0='#a87436', pin1='#dcb466', pin2='#f6e7b8', cir='#b98a56')


def texture():
    A = Atlas(1024)
    # 腕骨：一节节的骨板，左右交替错开；v 一个周期 = 24 节
    w, n = 512, int(2000 / 1.25)
    y, x = np.mgrid[0:n, 0:w].astype(float)
    x, y = x / w, y / n
    k = y * 24 + .22 * np.sign(np.sin(tau * x)) * np.minimum(1, np.abs(np.sin(tau * x)) * 3)
    f = k % 1
    g, m = pnoise((n, w), 7, 1, 2), pnoise((n, w), 80, 2, 3)
    H = 1.2 * np.sin(np.pi * f) ** .5 + .10 * g
    band = smoothstep(-.15, .25, np.sin(tau * y * 3 + .8 * m))
    c = mix(rgb(PAL['arm']), rgb(PAL['arm2']), np.clip(band + .20 * m, 0, 1)[..., None])
    c = mix(c, rgb(PAL['joint']), (.75 * smoothstep(.16, .02, np.minimum(f, 1 - f)))[..., None]) * (1 + .10 * g)[..., None]
    ex = lambda q: np.concatenate([q, q[:2000 - n]], 0)
    arm = A.put(4, 4, ex(np.clip(c, 0, 1)), ex(relief(blur(H, 1, True, True), .12, .5, True, True)), .55, ss=2)
    # 羽枝：v 根到梢，细节节，梢头浅
    w, n = 240, 2000
    v = np.linspace(0, 1, n)[:, None]
    g, m = pnoise((n, w), 9, 3, 2), pnoise((n, w), 70, 4, 2)
    f = (v * 26) % 1
    c = ramp(np.clip(v + .03 * m, 0, 1), [(0, PAL['pin0']), (.35, PAL['pin1']), (1, PAL['pin2'])])
    c = c * (1 - .28 * smoothstep(.20, .02, np.minimum(f, 1 - f))) [..., None] * (1 + .10 * g + .06 * m)[..., None]
    H = np.sin(np.pi * f) ** .6 * np.ones((1, w)) + .1 * g
    pin = A.put(276, 4, np.clip(c, 0, 1), relief(H, .25, .4), .5, ss=2)
    # 远处用的整条羽叶：中间腕骨，两侧羽枝，缝里压暗
    w, n = 960, 2000
    y, x = np.mgrid[0:n, 0:w].astype(float)
    s, t = np.abs(x / w - .5) * 2, y / n
    j = pnoise((n, w), 60, 6, 2)
    fr = ((t * 46 - s * 1.9 + .12 * j) % 1)
    lit = smoothstep(.62, .30, np.abs(fr - .5) * 2 + .25 * s)
    c = ramp(np.clip(s, 0, 1), [(0, PAL['pin0']), (.4, PAL['pin1']), (1, PAL['pin2'])]) * mix(.42, 1., lit)[..., None]
    rc = smoothstep(.13, .09, s)
    b2 = smoothstep(-.15, .25, np.sin(t * tau * 6 + .8))
    c = mix(c, mix(rgb(PAL['arm']), rgb(PAL['arm2']), b2[..., None]), rc[..., None])
    H = lit * .8 + rc * 1.4
    leaf_ = A.put(404, 4, np.clip(c * (1 + .08 * j)[..., None], 0, 1), relief(blur(H, 1.5), .5, .6), .55, ss=2)
    return A, arm, pin, leaf_


def curves(seed=4):
    """三十条腕：五辐各两叉，每叉再分三。返回每条的 点、相位、长度。"""
    rng = np.random.default_rng(seed)
    out = []
    cen = np.array([0, .030, 0])
    for g in range(10):
        a0 = (g + rng.uniform(-.16, .16)) / 10 * tau
        ph0 = rng.random()
        for j in range(3):
            a = a0 + (j - 1) * .20 + rng.normal(0, .05)
            L = rng.uniform(.150, .195)
            inner = (g * 3 + j) % 3                              # 里外三层：靠里的更直立
            el = [.25, .62, 1.0][inner] + rng.normal(0, .13)
            n = 40
            e0 = np.array([math.cos(a0), 0, math.sin(a0)]); e = np.array([math.cos(a), 0, math.sin(a)])
            t = np.array([-e[2], 0, e[0]])
            p = np.empty((n, 3)); p[0] = cen + e0 * .008
            curl, side = rng.uniform(1.7, 3.0), rng.normal(0, .8)
            for i in range(1, n):
                s = i / (n - 1)
                ang = el * smoothstep(-.05, .22, s) + .45 * s + curl * max(0, s - .48) ** 1.7 * 1.9      # 先展开，后往里卷
                d = mix(e0, e, smoothstep(.03, .20, s)) * math.cos(ang) + np.array([0, math.sin(ang), 0]) + t * side * .5 * (s - .3) * s
                p[i] = p[i - 1] + unit(d) * L / (n - 1)
            out.append((p, rng.random() * .5 + ph0 * .5, L))
    return out


def arms(kind, cs, arm, pin, leaf_):
    rng = np.random.default_rng(9)
    gs = []
    for k, (p, ph, L) in enumerate(cs):
        up = np.array([0, 1., 0])
        tone = rng.uniform(.86, 1.08) * (1 + rng.normal(0, .03, 3))
        f = lambda q: np.stack([ph + 0 * q, np.clip(.04 + .96 * q ** 1.15, 0, 1), 0 * q, .35 + 0 * q], 1)
        if kind < 2:
            m = [10, 5][kind]
            q = np.linspace(0, 1, m) ** .95
            x = resample(p, q)
            r = np.interp(q, [0, .1, .6, 1], [.0025, .0021, .0014, .0005]) * [1, 1.25][kind]
            g = pipe(x, r, 3, (0, 0, 1, 1), v=q * L / .055, tip=2., spin=.5, rig=f(q), tint=np.tile(tone, (m, 1)))
            gs.append(wrapv(g, arm) if kind == 0 else wrapv_long(g, arm))
            # 羽枝
            n = [56, 12][kind]
            s = np.linspace(.13, .985, n)
            T, N, B = frames(resample(p, 60), up)
            h = s * 59
            i0 = np.clip(h.astype(int), 0, 58); w = (h - i0)[:, None]
            C = resample(p, 60); C = mix(C[i0], C[i0 + 1], w)
            Tm, Nm, Bm = (unit(mix(X[i0], X[i0 + 1], w)) for X in (T, N, B))
            for sd in (-1, 1):
                ln = .0155 * np.interp(s, [0, .22, .6, .9, 1], [.45, 1.0, .92, .50, .22]) * (1 + rng.normal(0, .07, n))
                wd = [.00085, .0036][kind] * np.interp(s, [0, .5, 1], [1.15, 1, .6])
                d = unit(Bm * sd + Nm * (.42 + rng.normal(0, .07, n))[:, None] + Tm * (.42 + rng.normal(0, .07, n))[:, None])
                o = C + Bm * sd * .0006 + (Tm * L / n / 2 if sd > 0 else 0)
                tip = o + d * ln[:, None] + Tm * (ln * .16)[:, None]
                A_, B_ = o - Tm * wd[:, None], o + Tm * wd[:, None]
                V = np.stack([A_, B_, tip], 1)
                nn = unit(np.cross(d, Tm)) * sd
                nn = nn * np.sign((nn * Nm).sum(1, keepdims=True) + 1e-9)
                u0, v0, u1, v1 = pin
                U = np.array([[u0, v0], [u1, v0], [(u0 + u1) / 2, v1]])
                R = np.repeat(f(s)[:, None], 3, 1); R[:, 2, 1] = np.clip(R[:, 2, 1] + .02, 0, 1); R[..., 3] = [.5, .5, .95]
                K = tone * np.array([[.66], [.66], [1.]])
                for sg in (1, -1):
                    F = np.arange(n * 3).reshape(-1, 3)
                    cr = np.cross(V[:, 1] - V[:, 0], V[:, 2] - V[:, 0])
                    flip = (cr * nn * sg).sum(1) < 0
                    F[flip] = F[flip][:, ::-1]
                    TT = np.tile(U, (n, 1, 1)); TT[flip] = TT[flip][:, ::-1]
                    gs.append(G(V.reshape(-1, 3), F, TT, R.reshape(-1, 4), None, np.repeat(unit(nn * sg + d * .25), 3, 0), np.clip(np.tile(K, (n, 1)) * (1 if sg > 0 else .84), 0, 1)))
        else:
            q = np.array([.06, .42, .76, 1.])
            x = resample(p, q)
            T, N, B = frames(x, up)
            hw = np.array([.003, .0125, .0095, 0])
            gs.append(leaf(x, B, hw, N, leaf_, v=q, round_=.5, rig=f(q) + [0, 0, 0, .3], tint=np.tile(np.clip(tone * .95, 0, 1), (4, 1))))
    return fuse(*gs)


def wrapv_long(g, rect):
    """段长超过接缝余量时改成按整条拉伸。"""
    u, v = g.uv[..., 0], g.uv[..., 1]
    g.uv = np.stack([rect[0] + (rect[2] - rect[0]) * u, rect[1] + (rect[3] - rect[1]) * np.clip(v / max(v.max(), 1e-9), 0, 1)], -1)
    return g


def hub(kind, arm, pin):
    """中央盘与卷枝。"""
    rng = np.random.default_rng(2)
    n = [16, 8, 5][kind]
    a = np.arange(n) / n * tau
    prof = [[(.0, .0375), (.006, .0370), (.0115, .0335), (.0125, .0285), (.0095, .0215), (.006, .015), (.0, .013)], [(0, .037), (.0115, .033), (.009, .021), (0, .013)], [(0, .036), (.012, .029), (0, .013)]][kind]
    P = np.stack([np.stack([r * np.cos(a) * (1 + .10 * np.cos(5 * a)), y + 0 * a, r * np.sin(a) * (1 + .10 * np.cos(5 * a))], 1) for r, y in prof])
    U, V = np.meshgrid(np.r_[a / tau, 1], np.linspace(0, .10, len(prof)))
    g = skin(P, np.stack([arm[0] + (arm[2] - arm[0]) * U, arm[1] + (arm[3] - arm[1]) * V], -1), closed=True, tint=np.full((len(prof), n, 3), .80))
    g = tidy(g, 1e-12)
    if (g.normals() * (g.v - [0, .025, 0])).sum() < 0:
        g = g.flipped()
    g.rig[:] = [.5, .03, 0, .2]
    gs = [g]
    for k in range([18, 9, 0][kind]):
        b = (k + rng.uniform(-.3, .3)) / [18, 9, 1][kind] * tau
        e = np.array([math.cos(b), 0, math.sin(b)])
        h = rng.uniform(.016, .021)
        R = rng.uniform(.018, .034)
        p = np.stack([e * .006 + [0, h, 0], e * R * .55 + [0, h + .003, 0], e * R * .95 + [0, h - .010, 0], e * R * 1.02 + [0, -.006, 0], e * R * .86 + [0, -.013, 0]])
        q = np.linspace(0, 1, [6, 3][min(kind, 1)])
        c = pipe(resample(p, q), np.interp(q, [0, 1], [.0012, .0006]) * [1, 1.6][min(kind, 1)], 3, pin, v=q * .5, tip=2., rig=np.tile([.5, .02, 0, .25], (len(q), 1)), tint=np.tile(np.array([.92, .80, .74]), (len(q), 1)))
        gs.append(c)
    return fuse(*gs)


if __name__ == '__main__':
    A, arm, pin, leaf_ = texture()
    tex = A.done(512)
    cs = curves()
    lods = [fuse(hub(k, arm, pin), arms(k, cs, arm, pin, leaf_)) for k in range(3)]
    print([g.tris for g in lods])
    ao = ao_lods(lods, .06, 24, 0., .8, .22)
    ship('crinoid', lods, tex, ao=ao, soft=.5, rig='plant', length=S,
         views=((25, 14), (120, 50), (20, 12, 3, (.03, .05, .04)), (60, 25, 5, (.03, .12, .05))), size=620)
