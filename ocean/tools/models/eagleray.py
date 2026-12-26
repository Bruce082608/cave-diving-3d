"""斑点鹞鲼（Aetobatus ocellatus）。翼展 1.8 m，盘长 0.95 m，尾长约 2.3 m。
头高出体盘、两侧有大眼和喷水孔；吻前伸成扁平的鸭嘴状吻叶；翼尖尖锐后掠；尾根小背鳍后有 2–3 根锯齿尾刺。"""
from _giants import *

B, K = .9, .49
SNOUT, TIP = .550, -2.72

S_ = [0, .04, .08, .12, .155, .185, .215, .25, .285, .32, .355, .39, .44, .52, .60, .68, .76, .84, .91, .96, .985, 1]
LEx = [.550, .547, .535, .510, .476, .443, .410, .368, .318, .266, .226, .208, .198, .178, .145, .100, .043, -.022, -.090, -.142, -.178, -.210]
LEz = [0, .025, .045, .0595, .0675, .0705, .0785, .092, .107, .123, .143, .175, .235, .345, .455, .560, .660, .750, .825, .870, .891, .900]
TEx = [-.425, -.425, -.424, -.423, -.421, -.419, -.416, -.409, -.399, -.383, -.362, -.338, -.300, -.232, -.186, -.160, -.151, -.155, -.168, -.186, -.198, -.212]
TEz = [0, .018, .035, .052, .066, .078, .090, .104, .119, .136, .154, .180, .225, .34, .455, .562, .66, .75, .825, .868, .890, .900]

# 中线侧影：吻叶低而薄，额部陡起
YT = curve([-.425, -.38, -.30, -.20, -.10, 0, .10, .20, .28, .35, .39, .413, .432, .448, .463, .480, .50, .525, .55], [.017, .030, .052, .079, .096, .103, .100, .090, .081, .073, .065, .057, .045, .030, .015, .004, -.003, -.009, -.020], 'pchip')
YB = curve([-.425, -.38, -.30, -.20, -.10, 0, .10, .20, .30, .38, .43, .47, .50, .53, .55], [-.012, -.022, -.043, -.064, -.078, -.085, -.085, -.077, -.066, -.056, -.050, -.045, -.041, -.036, -.029], 'pchip')
ZH = [0, .05, .1, .15, .2, .3, .45, .6, .75, .85, .9]
HT = curve(ZH, [.103, .099, .083, .064, .051, .036, .024, .0148, .0082, .0046, .002])
HB = curve(ZH, [.085, .082, .069, .052, .040, .027, .018, .0112, .0064, .0036, .002])
EYE = np.array([.287, .014, .110])
SPI = np.array([.232, .046, .112])       # 喷水孔
GILL = [(.150, .050, .088), (.118, .049, .085), (.086, .047, .081), (.055, .045, .076), (.026, .043, .070)]

def outline(s):
    a = np.abs(s)
    f = lambda q: ndi.gaussian_filter1d(q, len(s) * .0045, mode='nearest')
    c = [f(curve(S_, v)(a) * (np.sign(s) if k % 2 else 1)) for k, v in enumerate((LEx, LEz, TEx, TEz))]
    z = c[3]
    c[2] = c[2] + .0035 * noise(np.stack([z, z * 0, z * 0 + 8], -1), .08, 2) * smoothstep(.15, .3, np.abs(z))
    return c

def rig_at(P, part=0):
    r = np.zeros(P.shape[:-1] + (4,))
    r[..., 0] = np.clip((SNOUT - P[..., 0]) / (SNOUT - TIP), 0, 1)
    r[..., 1] = np.clip(np.abs(P[..., 2]) / B, 0, 1)
    r[..., 2] = part / 255
    return r

def surfaces(ns, nt):
    s = np.linspace(-1, 1, ns)
    a = np.abs(s)
    lx, lz, tx, tz = outline(s)
    xi = np.linspace(0, 1, nt)
    xi = .55 * xi + .45 * xi ** 2.2
    ym = np.interp(a, [0, .10, .16, .20, .25, .30, .36, .45], [-.024, -.022, -.017, -.010, .000, .007, .004, 0])[:, None]     # 上下片交线的高度
    ym = ndi.gaussian_filter1d(ym, len(s) * .006, axis=0)
    out = []
    for top in (True, False):
        x, z = lx[:, None] + (tx - lx)[:, None] * xi, lz[:, None] + (tz - lz)[:, None] * xi
        az = np.abs(z)
        H = HT if top else HB
        hd = smoothstep(.24, .36, x) * smoothstep(.40, .33, a)[:, None]
        wide = np.interp(x, [.20, .25, .30, .35, .40, .45, .50, .55], [.140, .130, .112, .097, .083, .072, .062, .040])
        prof = (YT if top else YB)(x + (8.5 * az ** 2 * hd if top else 0))
        R = H(az) / H(0) * (1 - hd * (.30 if top else .16) * np.clip(az / wide, 0, 1) ** 2.4)
        rim = np.interp(a, [0, .13, .175, .22, .30, .40], [.014, .016, .024, .048, .060, .070])[:, None] / (lx - tx)[:, None]
        g = np.sqrt(np.clip(1 - (1 - np.minimum(xi / rim, 1)) ** 2, 0, 1))
        rear = mix(1, mix(.22, 1, np.exp(-(az / .030) ** 2)), smoothstep(.70, 1, xi)) * np.sqrt(np.clip(1 - np.clip((xi - .965) / .035, 0, 1) ** 2, 0, 1))
        wc = 1 - smoothstep(.36, .52, a)[:, None]
        body = ym + (prof * R - ym) * g * rear + ym * 0
        body = np.where(xi > .5, mix(body, prof * R * rear, smoothstep(.5, .7, xi)), body)
        wing = (1 if top else -1) * H(az) * naca(xi)
        y = wc * body + (1 - wc) * wing + .055 * (az / B) ** 2.2 - .020 * (xi - .3) * smoothstep(.25, .85, az)
        y = y + .0035 * np.sin(z * 17 + .7) * smoothstep(.55, 1, xi) * smoothstep(.2, .45, az)
        P = np.stack([x, y, z], -1)
        j = np.searchsorted(xi, .3)
        d = np.diff(P[:, :j + 1], axis=1)
        e = np.linalg.norm(d, axis=-1) - np.linalg.norm(d[..., [0, 2]], axis=-1)
        ext = np.zeros(x.shape); ext[:, :j] = np.cumsum(e[:, ::-1], 1)[:, ::-1]
        nn = unit(np.stack([ndi.gaussian_filter1d(np.gradient(lz), ns * .012), ndi.gaussian_filter1d(-np.gradient(lx), ns * .012)], -1))
        uv = np.stack([.004 + (z + nn[:, None, 1] * ext + .905) * K, (.5 if top else 0) + (x + nn[:, None, 0] * ext + .435) * K], -1)
        out.append((P, uv, np.broadcast_to(xi[None], x.shape)))
    return s, xi, out

def slit(k, az):
    x0, a, b = GILL[k]
    t = np.clip((az - a) / (b - a), -.5, 1.5) * 2 - 1
    return x0 - .0045 * t ** 2 + .004 * t

def sink(P, top, X):
    """返回 (大形起伏, 细节起伏, 孔洞暗度)。"""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    az = np.abs(z)
    e = np.sqrt((x - EYE[0]) ** 2 + (y - EYE[1]) ** 2 + (az - EYE[2]) ** 2)
    d = .012 * np.exp(-(e / .040) ** 2) - .010 * np.exp(-(e / .017) ** 2)
    f = .0028 * bump1(e, .0225, .0045)
    dark = np.zeros(x.shape)
    d += .0022 * fbm(P + 5, .15, 4, 2) * smoothstep(.7, .3, az)
    # 喷水孔：眼后上方的大椭圆孔
    u, v = (x - SPI[0]) * .93 + (y - SPI[1]) * .37, (y - SPI[1]) * .93 - (x - SPI[0]) * .37
    q = np.sqrt((u / .021) ** 2 + (v / .0115) ** 2 + ((az - SPI[2]) / .05) ** 2)
    f += -.013 * np.exp(-q ** 4) + .0028 * bump1(q, 1.45, .4)
    d += -.004 * np.exp(-(q / 1.3) ** 2)
    dark = np.maximum(dark, np.exp(-(q / 1.02) ** 7))
    d0, f0, seam = d.copy(), f.copy(), smoothstep(.004, .035, X)
    if top:
        d -= .006 * np.exp(-(z / .035) ** 2) * bump1(x, .30, .055)           # 两眼之间略凹
        d += .0035 * np.exp(-(z / .010) ** 2) * smoothstep(.12, -.1, x) * smoothstep(-.42, -.33, x)
        d -= .0035 * bump1(az, .150 - .10 * (x - .1), .02) * smoothstep(-.25, 0, x) * smoothstep(.20, .10, x)
    else:
        # 吻叶与头底之间的沟、鼻瓣、口裂
        d -= .0050 * bump1(x, .442 - 1.6 * z ** 2, .010) * smoothstep(.085, .05, az)
        d += .0040 * bump1(x, .405, .016) * smoothstep(.07, .045, az)
        mouth = x - (.380 + 1.1 * z ** 2 - .0007 * np.cos(az * 190))
        w = smoothstep(.050, .036, az)
        f += w * (-.0060 * np.exp(-(mouth / .0026) ** 2) - .0030 * np.exp(-(mouth / .008) ** 2) + .0030 * bump1(mouth, -.0125, .007))
        dark = np.maximum(dark, w * .92 * np.exp(-(mouth / .0019) ** 2))
        # 鼻帘：从两鼻孔间垂下的宽瓣，后缘有细流苏
        edge = .3885 + .9 * z ** 2 + .0016 * np.cos(z * 150) + .0005 * np.sin(z * 1150)
        c = smoothstep(.040, .034, az) * smoothstep(.424, .408, x)
        f += c * .0026 * smoothstep(-.0004, .0009, x - edge)
        dark = np.maximum(dark, c * .42 * np.exp(-((x - edge + .0008) / .0012) ** 2))
        nos = np.sqrt(((x - .409 - .5 * (az - .034)) / .0068) ** 2 + ((az - .0355) / .0036) ** 2)
        f += -.0045 * np.exp(-nos ** 2) + .0012 * bump1(nos, 1.7, .4); dark = np.maximum(dark, .85 * np.exp(-nos ** 4))
        for k, (x0, a, b) in enumerate(GILL):
            w = np.interp(az, [a - .002, a + .008, b - .008, b + .002], [0, 1, 1, 0])
            q = slit(k, az) + .0008 * noise(np.stack([z, z * 0 + k, z * 0], -1), .012, 7) - x
            f += w * (np.where(q < 0, np.exp(q / .008), 0) * .0022 - .0065 * smoothstep(-.0002, .0014, q) * np.exp(-np.maximum(q - .0014, 0) / .0042))
            dark = np.maximum(dark, w * smoothstep(.0002, .0014, q) * np.exp(-np.maximum(q - .0018, 0) / .0026))
        f += -.0035 * bump1(x, -.315, .014) * np.exp(-(z / .0028) ** 2); d += .003 * bump1(x, -.315, .02) * np.exp(-(z / .014) ** 2)
        dark = np.maximum(dark, .7 * bump1(x, -.315, .011) * np.exp(-(z / .0022) ** 2))
        d -= .0025 * bump1(x, -.235 - .2 * az, .015) * smoothstep(.17, .08, az)
    return d0 + (d - d0) * seam, f0 + (f - f0) * seam, dark

def skins(quick=False):
    s, xi, sf = surfaces(*((501, 260) if quick else (1201, 720)))
    ns, nt = len(s), len(xi)
    raw = [sheet(P, uv, flip=(k == 0)) for k, (P, uv, _) in enumerate(sf)]
    n = weld_normals(np.concatenate([g.v for g in raw]), np.concatenate([raw[0].f, raw[1].f + ns * nt])).reshape(2, ns, nt, 3)
    out = []
    for k, (P, uv, X) in enumerate(sf):
        d, f, dark = sink(P, k == 0, X)
        fade = smoothstep(1.0, .985, X)
        lo = P + n[k] * (d * fade)[..., None]
        out.append(Skin(s, xi, lo, uv, rig_at(P), np.stack([X, dark, np.broadcast_to(s[:, None], X.shape), X * 0 + k], -1), k, k == 0, fine=lo + n[k] * (f * fade)[..., None]))
    return out

def rowset(kind):
    if kind == 0:
        return np.unique(np.r_[np.linspace(0, .16, 10), np.linspace(.16, .26, 6), np.linspace(.265, .335, 11), np.linspace(.35, .52, 10), np.linspace(.52, .9, 15), np.linspace(.9, 1, 9)]), \
            np.r_[0, .0018, .005, .010, .017, .026, .037, .050, .064, .079, .095, .113, .133, .156, .182, .212, .248, .29, .34, .395, .455, .515, .575, .635, .695, .752, .805, .853, .896, .932, .962, .984, 1]
    if kind == 1:
        return np.r_[0, .04, .08, .12, .16, .20, .24, .27, .295, .32, .355, .40, .46, .53, .61, .69, .77, .84, .90, .95, .985, 1], np.r_[0, .008, .03, .065, .11, .17, .26, .38, .52, .67, .81, .92, .985, 1]
    return np.r_[0, .08, .16, .27, .36, .48, .64, .80, .92, 1], np.r_[0, .03, .10, .22, .45, .75, 1]

def spine(x0, y0, z0, dx, dy, dz, l, n, rect):
    """尾刺：扁平、两侧倒齿、尖端细。"""
    t = np.linspace(0, 1, n)
    pts = np.stack([x0 + dx * l * t, y0 + dy * l * t - .010 * t ** 2, z0 + dz * l * t], -1)
    w = .0042 * (1 - t) ** .55 * (1 + .16 * (np.arange(n) % 2) * (t > .1)) + .0003
    return pipe(pts, w, 6, rect, lambda P, S, A: rig_at(P, 5), 8, squash=.42)

def extras(body):
    dor = Fin(path([0, .5, .85, 1], [(-.405, .024, 0), (-.437, .047, 0), (-.468, .064, 0), (-.486, .068, 0)]), path([0, .5, .85, 1], [(-.478, .014, 0), (-.488, .038, 0), (-.498, .058, 0), (-.492, .067, 0)]), curve([0, .7, 1], [.0055, .003, .0008]), None)
    pel = [Fin(path([0, .4, .75, 1], [(-.35, -.001, .088 * g), (-.435, -.008, .101 * g), (-.488, -.012, .096 * g), (-.512, -.013, .074 * g)]), path([0, .4, .75, 1], [(-.39, -.001, .016 * g), (-.455, -.008, .027 * g), (-.500, -.012, .040 * g), (-.514, -.013, .064 * g)]), curve([0, .5, 1], [.007, .0055, .0012]), None) for g in (1, -1)]
    tp = path([0, .04, .1, .25, .45, .7, .88, 1], [(-.30, .010, 0), (-.42, .006, 0), (-.56, .001, .002), (-.95, -.006, .022), (-1.45, -.018, .018), (-2.05, -.034, -.030), (-2.48, -.040, -.022), (TIP, -.038, .012)], 'cubic')
    tr = curve([0, .05, .09, .13, .25, .5, 1], [.021, .0195, .0148, .0112, .0072, .0045, .0016])
    def f(kind):
        n = {-1: (900, 72, 60, 130, 60, 46), 0: (62, 9, 10, 15, 20, 24), 1: (26, 5, 5, 9, 8, 9), 2: (11, 3, 3, 5, 5, 0)}[kind]
        t = np.linspace(0, 1, n[0]) ** 1.25
        gs = [pipe(tp(t), tr(t), n[1] - 1, (.912, .008, .955, .992), lambda P, S, A: rig_at(P, 5), 4)]
        z0 = lambda P, r, x: rig_at(P, 0)
        gs.append(dor.mesh(n[2], n[3], (.965, .02, .996, .12), lambda P, r, x: rig_at(P, 5), 5))
        for j, p in enumerate(pel):
            gs.append(p.mesh(max(n[2], 4), n[3], (.60 + .15 * j, .37, .74 + .15 * j, .495), z0, 6, flip=j == 0))
        for j, g in enumerate((1, -1)):
            gs.append(ball(EYE * [1, 1, g] + np.array([.001, .001, .0005 * g]), .0180, (.12, .10, g), n[4], (.02 + .11 * j, .385, .12 + .11 * j, .485), rig_at(EYE, 9), 9, cover=.6))
        if n[5]:
            for j, a in enumerate(((-.484, .018, .002, -.985, .17, .05, .095), (-.492, .013, -.003, -.99, .10, -.09, .078), (-.480, .022, -.001, -.97, .24, -.01, .052))):
                gs.append(spine(*a, n[5], (.966 + .010 * j, .15, .974 + .010 * j, .33)))
        return gs
    return f

def build(kind, sk, parts):
    if kind < 0:
        gs = [g.mesh() for g in sk]
    else:
        h, t = rowset(kind)
        s = np.r_[-h[::-1], h[1:]]
        gs = [g.mesh(s, t) for g in sk]
    return fuse(*gs, *parts(kind))

# ------------------------------------------------------------------ 花纹
def scatter_spots():
    """背面白斑：前半稀而小，后半密而大，间距随位置变；带环的主要在后半。"""
    rng = np.random.default_rng(7)
    q = np.empty((0, 2)); R = np.empty(0)
    def gap(x, z):
        az = abs(z)
        te, le = np.interp(az, TEz, TEx), np.interp(az, LEz[4:], LEx[4:]) if az > LEz[4] else .45
        t = np.clip((le - x) / max(le - te, .03), 0, 1)
        g = np.interp(t, [0, .15, .4, .7, 1], [.052, .046, .040, .036, .026]) * np.interp(az, [0, .2, .55, .8, .9], [1, 1.05, 1, .72, .5])
        ok = (t > .045 and (le - x) > .012 and x - te > .007 and not (x > .16 and az > .062 + .10 * (.42 - x))) or (-.505 < x < -.43 and .030 < az < .088)
        return g, ok, t
    out = []
    for _ in range(42000):
        x, z = rng.uniform(-.51, .42), rng.uniform(-.9, .9)
        g, ok, t = gap(x, z)
        if not ok or (x > .18 and rng.random() > .35):
            continue
        if len(q) and (np.hypot(q[:, 0] - x, q[:, 1] - z) < .5 * (R + g)).any():
            continue
        q = np.concatenate([q, [[x, z]]]); R = np.r_[R, g]
        r = g * (.15 + .16 * rng.random() ** 1.3) * np.interp(t, [0, .3, 1], [.62, .9, 1.12])
        ring = rng.random() < np.interp(t, [0, .3, .6, 1], [0, .10, .42, .30]) and r > .0068
        out.append((x, z, r * (1.28 if ring else 1), 1. if ring else 0., rng.uniform(0, math.pi), rng.uniform(1, 1.5) if rng.random() < .6 else 1., rng.uniform(.62, 1)))
    return np.array(out)
SPOT = scatter_spots()

def back(P, N=None):
    x, z = P[:, 0], P[:, 2]
    c = mix(rgb('#1d2126'), rgb('#363a3d'), np.clip(.45 + .8 * fbm(P, .16, 5, 5), 0, 1)[:, None])
    c = mix(c, rgb('#3b3a35'), (.35 * np.clip(.4 + fbm(P + 9, .3, 6, 3), 0, 1))[:, None])
    c = c * (1 + .16 * fbm(P, .014, 9, 3))[:, None]
    # 斑点：边缘带一圈更深的底色
    q = np.stack([x, z], -1) + .0032 * np.stack([noise(P, .017, 51), noise(P, .017, 52)], -1)
    t = cKDTree(SPOT[:, :2]); dd, j = t.query(q, k=3, workers=-1)
    s = np.zeros(len(P)); halo = np.zeros(len(P))
    for k in range(3):
        w = SPOT[j[:, k]]
        u, v = q[:, 0] - w[:, 0], q[:, 1] - w[:, 1]
        a, b = u * np.cos(w[:, 4]) + v * np.sin(w[:, 4]), -u * np.sin(w[:, 4]) + v * np.cos(w[:, 4])
        d = np.sqrt((a / w[:, 5]) ** 2 + (b * np.sqrt(w[:, 5])) ** 2)
        e = .0017
        disc = smoothstep(w[:, 2] + e, w[:, 2] - e, d)
        hole = smoothstep(w[:, 2] * .52 + e, w[:, 2] * .52 - e, d + .0012 * noise(P, .006, 55)) * w[:, 3]
        s = np.maximum(s, disc * (1 - .90 * hole) * w[:, 6]); halo = np.maximum(halo, smoothstep(w[:, 2] * 1.9, w[:, 2], d))
    if N is not None:
        s = s * smoothstep(.40, .68, N[:, 1])
    s = s * np.clip(.93 + .30 * fbm(P, .009, 58, 3), 0, 1)
    c = c * (1 - .28 * halo * (1 - s))[:, None]
    white = mix(rgb('#c9ccc6'), rgb('#eceae1'), np.clip(.55 + .8 * noise(P, .02, 57), 0, 1)[:, None])
    c = mix(c, white, (s * .94)[:, None])
    # 翼缘和翼尖转深
    az = np.abs(z)
    te = np.interp(az, TEz, TEx)
    return c * (1 - .35 * smoothstep(.012, .002, x - te))[:, None]

def belly(P):
    x, z, az = P[:, 0], P[:, 2], np.abs(P[:, 2])
    c = mix(rgb('#dcdad0'), rgb('#f1efe8'), np.clip(.55 + .7 * fbm(P, .12, 41, 4), 0, 1)[:, None])
    te, le = np.interp(az, TEz, TEx), np.interp(az, LEz[4:], LEx[4:])
    d = x - te + .012 * fbm(P, .05, 43, 4)
    w = np.interp(az, [0, .16, .3, .6, .9], [.004, .010, .020, .028, .040])
    c = mix(c, rgb('#4d4f50'), (np.exp(-(np.maximum(d, 0) / w) ** 1.5) * smoothstep(.10, .22, az) * .85)[:, None])
    c = mix(c, rgb('#56595a'), (smoothstep(.70, .88, az + .03 * fbm(P, .07, 44, 3)) * .8)[:, None])
    d = le - x + .005 * fbm(P, .025, 45, 3)
    c = mix(c, rgb('#2b2f33'), (smoothstep(.010, .002, d) * smoothstep(.15, .20, az))[:, None])
    c = mix(c, rgb('#b9b2a8'), (.5 * smoothstep(.36, .48, x))[:, None])
    # 稀疏的灰色小斑
    n = fbm(P + 3, .035, 46, 3)
    return mix(c, rgb('#8c8a84'), (.35 * smoothstep(.34, .5, n))[:, None])

def side(P):
    """头侧深浅交界：1 为背色。"""
    b = np.interp(P[:, 0], [.10, .22, .30, .40, .46, .52], [-.004, -.012, -.018, -.026, -.030, -.031]) + .010 * fbm(P, .035, 64, 3)
    return smoothstep(b - .008, b + .008, P[:, 1]), smoothstep(.24, .19, np.abs(P[:, 2])) * smoothstep(.06, .16, P[:, 0])

def shade(P, N, i):
    m, ex = i['mat'], i['ex']
    x, y, z = P.T
    col, rough, h = np.zeros((len(P), 3)), np.full(len(P), .46), np.zeros(len(P))
    h += .00009 * noise(P, .0035, 61) + .00010 * fbm(P, .012, 62, 3)
    for k in (0, 1):
        s = np.nonzero(m == k)[0]
        a, H = side(P[s])
        w = mix(1. - k, a, H)
        c = np.empty((len(s), 3))
        q = w > 0; c[q] = back(P[s[q]], N[s[q]]) * w[q][:, None]; c[~q] = 0
        q = w < 1; c[q] += belly(P[s[q]]) * (1 - w[q])[:, None]
        dk = ex[s, 1]
        c = mix(c, rgb('#8d7a70') if k else rgb('#0f1012'), np.clip(dk * 1.5, 0, .55)[:, None])
        col[s] = mix(c, rgb('#241b19') if k else rgb('#08080a'), smoothstep(.40, .95, dk)[:, None])
        rough[s] = mix(rough[s], 1., smoothstep(.3, .8, dk))
        az = np.abs(z[s])
        h[s] += .00016 * np.sin((x[s] + .25 * az + .012 * fbm(P[s], .12, 63, 2)) / .015 * tau) * smoothstep(.22, .4, az) * smoothstep(.85, .6, az) * np.clip(.4 + noise(P[s], .05, 67), 0, 1)
    s = m == 4
    c = mix(rgb('#17191c'), rgb('#2c2f32'), np.clip(.5 + fbm(P[s] * [.3, 1, 1], .02, 73, 3), 0, 1)[:, None])
    col[s] = c; rough[s] = .5
    h[s] += .0002 * np.sin(x[s] / .006 * tau) * smoothstep(-.6, -.9, x[s])
    s = m == 5
    col[s] = mix(rgb('#22262a'), rgb('#34383b'), np.clip(.5 + fbm(P[s], .02, 74, 3), 0, 1)[:, None])
    s = m == 6
    top = smoothstep(-.15, .15, N[s, 1])
    col[s] = mix(rgb('#dcd9d0'), back(P[s]), top[:, None])
    s = m == 8
    col[s] = mix(rgb('#b9a98a'), rgb('#7a6a54'), np.clip(.3 + 1.2 * ex[s, 0] + .3 * noise(P[s], .004, 75), 0, 1)[:, None]); rough[s] = .4
    # 眼：深色大瞳孔，虹膜金褐带暗斑
    s = m == 9
    ux, uy = ex[s, 0], ex[s, 1]
    r = np.sqrt(ux ** 2 + uy ** 2); an = np.arctan2(uy, ux)
    iris = mix(rgb('#8a744c'), rgb('#3a3021'), np.clip(.4 + .6 * noise(np.stack([an * 3, r * 5, r * 0], -1), .6, 76), 0, 1)[:, None])
    e = mix(iris, rgb('#030304'), smoothstep(.04, -.04, np.sqrt((ux / 1.12) ** 2 + ((uy + .02) / .92) ** 2) - .34 + .05 * np.cos(an - math.pi / 2))[:, None])
    e = mix(e, rgb('#141414'), smoothstep(.62, .74, r)[:, None])
    col[s] = e; rough[s] = .06; h[s] = 0
    rough = np.where(m == 9, rough, np.clip(rough + .05 * fbm(P, .03, 77, 3), .3, 1))
    return dict(color=np.clip(col, 0, 1), rough=rough, h=h)

VIEWS = dict(
    main=[(0, 89, 2.0, (.02, 0, 0)), (0, -89, 2.0, (.02, 0, 0)), (90, 4, 4, (.3, 0, 0)), (55, 25, 2.2, (.05, 0, 0)), (20, 10, 7, (.3, 0, .05)), (0, 89, 7, (.33, 0, 0)), (0, -89, 7, (.28, 0, 0)), (60, -25, 6, (.35, 0, 0)), (205, 25, 6, (-.42, 0, 0))],
    face=[(0, 3, 10, (.33, .02, .1)), (45, 15, 9, (.36, .01, .05)), (90, 0, 9, (.4, 0, 0)), (0, -80, 9, (.36, 0, 0)), (20, 40, 10, (.27, .03, .11)), (0, 0, 22, (.27, .02, .11))],
    lod=[(0, 70, 2.0, (.02, 0, 0)), (35, 18, 2.4, (0, 0, 0)), (0, -70, 2.0, (0, 0, 0)), (75, 5, 4.4, (.25, 0, 0))])

def make(clay):
    sk = skins(clay)
    ex_ = extras(None)
    lods = [finish(build(k, sk, ex_)) for k in (0, 1, 2)]
    if clay:
        return lods, None, [None] * 3
    tex = bake_pair(finish(build(-1, sk, ex_)), lods[0], 2048, shade)
    return lods, tex, [shaded(g, 32, .22, .35) for g in lods]

if __name__ == '__main__':
    run('eagleray', make, VIEWS, dict(rig='ray', length=round(SNOUT - TIP, 3), span=2 * B, joints={'5': [-.42, .006, 0]}))
