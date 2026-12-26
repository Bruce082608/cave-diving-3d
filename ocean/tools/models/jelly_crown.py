"""皇冠水母（Cephea cephea）伞径 0.34 m：伞心隆起一个小丘，上面立着一圈圈疣突，像顶皇冠；小丘外一道深沟，再外是平滑的宽伞缘；
伞蓝紫半透明，沟里色深；伞下八条粗短口腕，褶成一团紫褐色的花椰菜，从里面垂下几十根细长鞭丝。伞缘没有触手。"""
from _smalllife import *

R = .17
RIM = .815


def scallop(a):
    """缘瓣：八组，每组八小片，组间深凹。"""
    return 1 - .022 * np.abs(np.sin(32 * a)) ** 3 - .045 * np.exp(-(((a * 8 / tau) % 1 - .5) / .055) ** 2) + .012 * np.sin(2 * a + .4)


TOP = curve([0, .12, .26, .36, .43, .50, .60, .74, .87, .95, 1.], [.0660, .0640, .0540, .0370, .0245, .0210, .0225, .0145, -.0060, -.0260, -.0400])
BOT = curve([0, .20, .40, .55, .72, .86, .95, 1.], [.0060, .0050, .0040, .0045, -.0010, -.0160, -.0310, -.0410])


def surf(prof):
    def f(r, a):
        q = R * r * mix(1, scallop(a), smoothstep(.80, 1, r))
        y = prof(r) + (.0050 * np.sin(2 * a + .5) + .0035 * np.sin(3 * a + 2.)) * smoothstep(.5, 1, r) ** 1.5
        return np.stack([q * np.cos(a), y, q * np.sin(a)], -1)
    return f


def bell_rig(r, a):
    return np.stack([RIM * r, .15 + .5 * r, 0 * r, .80 + 0 * r], 1)


def disc_maps(n, below):
    yy, xx = np.mgrid[0:n, 0:n]
    x, y = (xx + .5) / n * 2 - 1, (yy + .5) / n * 2 - 1
    r, a = np.hypot(x, y), np.arctan2(y, x)
    m, f, g = pnoise((n, n), n * .16, 1 + below, 3), pnoise((n, n), n * .025, 3 + below, 2), pnoise((n, n), n * .006, 5 + below, 1)
    c = ramp(r + .02 * m, [(0, '#b9a7d8'), (.28, '#9a86c8'), (.42, '#5a4a98'), (.50, '#3f3a86'), (.60, '#6d78bd'), (.78, '#93a6d6'), (.93, '#a9b9e2'), (1, '#d3d7f0')])
    # 辐射肌理：伞缘外圈细密的放射线
    ray = np.sin(a * 128 + 2.2 * f + 1.5 * np.sin(a * 8)) * smoothstep(.50, .66, r)
    big = np.abs(np.sin(a * 8 + math.pi / 2)) ** 24 * smoothstep(.45, .6, r) * smoothstep(1., .9, r)
    c = c * (1 + .09 * ray)[..., None]
    c = mix(c, rgb('#d9def5'), (.35 * big)[..., None])
    net = smoothstep(.62, .92, np.abs(np.sin(r * 60 + 3 * m)) * (.5 + .5 * np.sin(a * 64 + 4 * f))) * smoothstep(.7, .85, r)
    c = mix(c, rgb('#c9d2f0'), (.35 * net)[..., None])
    q = disc(n, n, n * .012, 7)
    w = np.zeros((n, n)); i = np.round(q).astype(int) % n; w[i[:, 1], i[:, 0]] = 1
    w = blur(w, n * .0018); w /= w.max()
    c = mix(c, rgb('#ece6fa'), (.40 * w * smoothstep(.98, .5, r))[..., None])
    if below:
        c = c * .82
        c = mix(c, rgb('#4b3a6d'), (.55 * smoothstep(.42, .15, r))[..., None])
    c = mix(c, rgb('#e9ecfa'), (.55 * smoothstep(.955, 1., r))[..., None])
    H = .7 * w + .22 * ray + .5 * big + .3 * f
    return np.clip(c * (1 + .04 * g)[..., None], 0, 1), relief(blur(H, .9), n * .0012 / 1.6, .40), np.clip(.27 + .06 * f, .12, 1)


def frond(w, h):
    """口腕褶片：u 根 → 缘，缘上密密的白点（刺胞疣）。"""
    u, v = np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h)
    m, f, g = pnoise((h, w), w * .4, 61, 2), pnoise((h, w), w * .10, 62, 2), pnoise((h, w), w * .035, 63, 1)
    c = mix(rgb('#4a3358'), rgb('#8a6a86'), np.clip(.4 + .4 * m + .3 * f + .2 * u, 0, 1)[..., None])
    c = mix(c, rgb('#a98a78'), (.45 * smoothstep(.1, .7, pnoise((h, w), w * .8, 64, 1)))[..., None])
    lace_ = smoothstep(.35, .75, g) * smoothstep(.55, .95, u)
    c = mix(c, rgb('#efe2ee'), (.75 * lace_)[..., None])
    return c * (1 + .10 * f)[..., None], relief(blur(f + 1.0 * lace_, 1.2), .12, .20), .45


def thread(w, h):
    u, v = np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h)
    f = pnoise((h, w), 30, 9, 2)
    c = ramp(v, [(0, '#6b4f78'), (.4, '#a58fb8'), (1, '#e6dcf0')])
    b = smoothstep(.6, .95, np.sin(v * 160 + 2 * f))
    return mix(c, rgb('#f4eefa'), (.4 * b)[..., None]), relief(.4 * b, .2, .4), .35


def papilla(nu, nv, rect):
    """疣突：基部宽、上端圆钝的小锥，+Z 朝外，高 1、基半径 .5。贴图借伞心的一小块。"""
    q = np.linspace(0, 1, nv)
    a = np.arange(nu) / nu * tau
    r = np.interp(q, [0, .15, .5, .85, 1], [.56, .40, .27, .17, .0])
    P = np.stack([r[:, None] * np.cos(a), r[:, None] * np.sin(a), np.broadcast_to(q[:, None], (nv, nu))], -1)
    c = [(rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2]; k = (rect[2] - rect[0]) * .10
    aa = np.arange(nu + 1) / nu * tau
    U = np.stack([c[0] + k * (1.6 - 1.5 * q[:, None]) * np.cos(aa), c[1] + k * (1.6 - 1.5 * q[:, None]) * np.sin(aa)], -1)
    g = skin(P, U, closed=True)
    n = np.stack([np.cos(a)[None] * np.interp(q, [0, .85, 1], [1, .9, .05])[:, None], np.sin(a)[None] * np.interp(q, [0, .85, 1], [1, .9, .05])[:, None], np.broadcast_to(np.interp(q, [0, .85, 1], [.35, .5, 1.])[:, None], (nv, nu))], -1).reshape(-1, 3)
    if (Geo.normals(g) * n).sum() < 0:
        g = g.flipped()
    g.nrm = unit(n)
    return tidy(g)


def crown(k, rect):
    rng = np.random.default_rng(21)
    rr, aa, hh = [0.], [0.], [.036]
    for ring, (r, n, h) in enumerate([(.13, 6, .036), (.24, 11, .030), (.335, 16, .020), (.41, 20, .011)]):
        a = np.arange(n) / n * tau + ring * .37 + rng.normal(0, .07, n)
        rr += list(r + rng.normal(0, .010, n)); aa += list(a); hh += list(h * rng.uniform(.62, 1.2, n))
    rr, aa, hh = map(np.array, (rr, aa, hh))
    if k:
        i = np.arange(len(rr))[(rr < .38)][::k]; rr, aa, hh = rr[i], aa[i], hh[i] * (1, 1.1)[k - 1]
    P = surf(TOP)(rr, aa); e = .01
    out = np.stack([np.cos(aa), 0 * aa, np.sin(aa)], 1)
    sl = (TOP(np.minimum(rr + e, 1)) - TOP(np.maximum(rr - e, 0))) / (R * 2 * e)
    N = unit(np.stack([-sl * np.cos(aa), np.ones_like(aa), -sl * np.sin(aa)], 1) + out * .15 + rng.normal(0, .07, (len(rr), 3)))
    w = hh * rng.uniform(.42, .60, len(rr)) + .003
    rig = np.stack([RIM * rr, .15 + .5 * rr, 0 * rr, .75 + 0 * rr], 1)
    t = np.repeat(rng.uniform(.88, 1, (len(rr), 1)), 3, 1)
    return stamp(papilla(*[(8, 5), (5, 4), (4, 3)][k], rect), basis(N), P - N * .0015, np.stack([w * 2, w * 2, hh], 1) * (1, 1.15, 1.5)[k], rig=rig, tint=t)


def arms(k, rect):
    """八条口腕：每条一根短粗主轴，两侧各出几片大褶。"""
    out = []
    nseg, rows, nw = [(20, [0, .55, 1.], 3.4), (8, [0, 1.], 1.6), (3, [0, 1.], .8)][k]
    for j in range(8):
        rng = np.random.default_rng(80 + j)
        a = j * tau / 8 + rng.normal(0, .08)
        o, sd = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
        for s in range([3, 2, 1][k]):
            L = rng.uniform(.070, .095) * (1, .85, 1.1)[s]
            q = np.linspace(0, 1, nseg + 1)
            lean = (.55, .20, .85)[s]
            p = o * (.010 + (.018 + lean * L) * q ** 1.2)[:, None] + [0, 1, 0] * (.004 - L * (q * (1 - .25 * lean)))[:, None] + sd * (rng.uniform(-.02, .02) * q + (0, .018, -.018)[s] * q)[:, None]
            T = unit(np.gradient(p, axis=0))
            S0 = unit(sd - T * (T @ sd)[:, None]); N0 = np.cross(T, S0)
            wide = np.interp(q, [0, .15, .45, .8, 1], [.006, .017, .026, .022, .006]) * (1, 1, 1.5)[k]
            amp = np.interp(q, [0, .2, .6, 1], [.001, .008, .011, .003])
            ph = q * tau * nw + rng.random() * 6
            rig = np.stack([.30 * q, .5 + .3 * q, np.full(nseg + 1, 1 / 255), np.full(nseg + 1, .4 + .05 * j)], 1)
            for sg in (-1, 1) if k < 2 else (1,):
                an = sg * (1.0 + .3 * np.sin(q * 5 + s)) + rng.uniform(-.5, .5)
                S = np.sin(an)[:, None] * S0 + np.cos(an)[:, None] * N0
                out += list(frill(p, S, wide, amp, ph, rows, np.cross(T, S), rect, rig, 100 + j * 6 + s * 2 + (sg > 0), phase0=rng.random() * 6, curl=.2 * sg))
    return fuse(*out)


def threads(k, rect):
    rng = np.random.default_rng(33)
    n = [64, 26, 8][k]
    a = np.arange(n) * 2.399963 + rng.normal(0, .1, n); r = .018 + .048 * np.sqrt((np.arange(n) + .5) / n)
    P = np.stack([r * np.cos(a), -.045 - .020 * rng.random(n), r * np.sin(a)], 1)
    D = unit(np.stack([.28 * np.cos(a), -np.ones(n), .28 * np.sin(a)], 1) + rng.normal(0, .10, (n, 3)))
    L = rng.uniform(.10, .30, n)
    bend = rng.normal(0, .30, (n, 3)) * L[:, None] * [1, .1, 1]
    rigs = np.stack([np.full(n, .25), np.full(n, 1.), np.full(n, 2 / 255), rng.uniform(.3, .9, n)], 1)
    return spikes(P, D, L, np.full(n, [.0013, .0022, .0045][k]), rect, rigs, bend, [6, 3, 1][k], rng)


def model(k, rc):
    top, bot, fr, th = rc
    uvp = lambda rect: lambda r, a: np.stack([mix(rect[0], rect[2], .5 + .5 * r * np.cos(a)), mix(rect[1], rect[3], .5 + .5 * r * np.sin(a))], -1)
    ro, no = [([0, .12, .26, .36, .43, .50, .60, .74, .87, .95, 1.], [1, 12, 20, 28, 32, 36, 48, 64, 96, 128, 128]), ([0, .26, .43, .52, .74, .92, 1.], [1, 10, 16, 20, 28, 40, 40]), ([0, .40, .55, .85, 1.], [1, 8, 10, 14, 14])][k]
    ri, ni = [([0, .30, .60, .86, 1.], [1, 16, 32, 64, 128]), ([0, .55, .88, 1.], [1, 14, 24, 40]), ([0, .7, 1.], [1, 8, 14])][k]
    a = disk(surf(TOP), ro, no, uvp(top), bell_rig)
    b = disk(lambda r, t: np.where((r >= .999)[..., None], surf(TOP)(r, t), surf(BOT)(r, t)), ri, ni, uvp(bot), bell_rig, up=False)
    an, bn = Geo.normals(a), Geo.normals(b)
    e, z = slice(len(a.v) - no[-1], None), slice(len(b.v) - ni[-1], None)
    s = unit(an[e] + bn[z]); an[e], bn[z] = unit(an[e] * .5 + s), unit(bn[z] * .5 + s)
    a.nrm, b.nrm = an, bn
    parts = [a, b, crown(k, top), arms(k, fr), threads(k, th)]
    print(k, [p.tris for p in parts])
    return tidy(fuse(*parts))


if __name__ == '__main__':
    A = Atlas(1024)
    c, n, r = disc_maps(1240, False); top = A.put(3, 3, c, n, r, ss=2)
    c, n, r = disc_maps(700, True); bot = A.put(630, 3, c, n, r, ss=2)
    fr = A.put(630, 360, *frond(560, 1300), ss=2)
    th = A.put(3, 640, *thread(80, 740), ss=2)
    tex = A.done(1024)
    lods = [model(k, (top, bot, fr, th)) for k in range(3)]
    ao = []
    for g in lods:
        part = np.round(g.rig[:, 2] * 255); q = np.where(part == 0, mix(.72, 1, smoothstep(-.6, .3, g.normals()[:, 1])), 1.)
        d = np.hypot(g.v[:, 0], g.v[:, 2])
        q = np.where(part == 1, np.interp(d, [.01, .07], [.45, 1.]), q)
        ao.append(q)
    ship('jelly_crown', lods, tex, ao=ao, soft=.5, rig='jelly', length=.34, speed=.07, views=((25, 8), (20, 62), (30, -26), (40, 26, 2.6, (.0, .05, .0))), size=640)
