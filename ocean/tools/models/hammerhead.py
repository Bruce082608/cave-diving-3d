"""路氏双髻鲨（Sphyrna lewini），全长 2.8 米。
比例（占全长 %）：头翼宽 27，眼在两端，前缘中央与两侧共五处凹口；口 6.9–10.3；鳃裂 17.5–22.5；第一背鳍 28.8–38 高 13；尾鳍上叶约 33。
"""
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from _sharkkit import *

L = 2.80
u = L / 100
X0 = 42
F0 = 2.6            # 躯干的圆头藏在头翼里，从这里起
RECT = dict(body=(8, 8, 2032, 940), tail=(8, 964, 1060, 430), wing=(1084, 964, 956, 620), d1=(8, 1410, 430, 600),
            pr=(454, 1410, 300, 420), pl=(770, 1410, 300, 420), d2=(454, 1846, 170, 190), an=(640, 1846, 190, 190),
            vr=(1084, 1600, 200, 260), vl=(1300, 1600, 200, 260), er=(1516, 1600, 200, 200), el=(1732, 1600, 200, 200), teeth=(1948, 1600, 64, 64))


def pf(fs, vs, **k):
    q = prof(np.asarray(fs, float) - F0, vs, **k)
    return lambda f: q(np.asarray(f, float) - F0)


ST = [2.6, 3.2, 4, 6, 8, 11, 15, 20, 26, 31, 36, 44, 52, 60, 66, 70, 72, 75, 78, 81, 84]
top = pf(ST, [.2, 1.0, 1.35, 1.95, 2.6, 3.6, 4.95, 6.3, 7.45, 7.85, 7.7, 6.95, 5.75, 4.3, 3.2, 2.6, 2.35, 3.55, 5.55, 7.6, 9.6])
bot = pf(ST, [.2, -.8, -1.25, -1.95, -2.55, -3.5, -4.75, -5.95, -6.85, -7.05, -7.0, -6.5, -5.4, -4.1, -3.05, -2.4, -2.15, -1.55, .9, 4.8, 9.6])
wid = pf(ST, [0, 1.5, 2.3, 3.5, 4.2, 4.85, 5.3, 5.6, 5.75, 5.7, 5.55, 5.0, 4.1, 2.95, 2.15, 1.7, 1.5, 1.05, .62, .25, .02])
mid = pf([2.6, 6, 12, 20, 32, 50, 70, 73, 77, 81, 84], [.2, -.1, -.1, 0, .2, .2, .1, .3, 2.8, 6.2, 9.6])
pu = pf([2.6, 8, 20, 36, 60, 84], [2.1, 2.2, 2.05, 1.9, 2, 2])
pl = pf([2.6, 8, 20, 36, 60, 84], [2.3, 2.5, 2.25, 2.15, 2, 2])
MW, MP, MF, ML = 3.35, 2.5, 6.9, 3.3
mouth_f = lambda z: MF + ML * (np.minimum(np.abs(z), MW + .5) / MW) ** MP
GILLS = [(17.4, -4.5, .4, .32, .10), (18.8, -4.75, .75, .30, .08), (20.1, -4.65, .85, .27, .05), (21.3, -4.3, .75, .24, .02), (22.4, -3.7, .45, .2, -.03)]
EYE = (.66, .60)


def world(q):
    q = np.asarray(q, float)
    return np.stack([(X0 - q[..., 0]) * u, q[..., 1] * u, q[..., 2] * u], -1)


def sym(zs, vs, sm=.012):
    """左右对称的横向曲线 v(|z|)，中央处斜率为零。"""
    z = np.r_[-np.asarray(zs[::-1]), zs[1:]] if zs[0] == 0 else None
    f = prof(z, list(vs[::-1]) + list(vs[1:]), sm=sm, root=False)
    return f


# 头翼：前缘五处凹口、后缘、上下半厚，都是 |z| 的函数
HZ = 13.35
wLE = sym([0, .7, 1.7, 3.0, 4.2, 5.1, 6.1, 7.6, 9.0, 10.1, 10.9, 11.7, 12.6, 13.35], [1.30, 1.02, .66, .56, .82, 1.12, 1.18, 1.38, 1.98, 2.85, 3.30, 3.30, 3.70, 4.4], .010)
wTE = sym([0, 3, 5, 6.5, 8, 10, 11.6, 12.6, 13.35], [12.6, 11.9, 10.9, 9.9, 9.1, 8.35, 7.95, 7.55, 6.4], .012)
wUP = sym([0, 2.5, 5, 7.5, 10, 12, 13.35], [2.15, 2.0, 1.62, 1.32, 1.14, 1.08, 1.02], .015)
wDN = sym([0, 2.5, 5, 7.5, 10, 12, 13.35], [1.85, 1.75, 1.42, 1.12, .98, .98, .96], .015)
wY = sym([0, 4, 8, 11, 13.35], [0, -.03, -.16, -.32, -.40], .02)


def make_wing():
    w, h = dims(RECT['wing'])
    g = np.linspace(-HZ, HZ, 40001)
    e = np.sqrt(np.clip(1 - np.clip((np.abs(g) - 11.9) / (HZ - 11.9), 0, 1) ** 2.4, 0, 1))
    dl = np.hypot(np.diff(g), np.diff(e * 1.8)) + .55 * np.hypot(np.diff(wLE(g)), 0)
    dl = dl * (1 + .8 * smoothstep(9.5, 12.5, np.abs(.5 * (g[1:] + g[:-1]))))
    c = np.r_[0, np.cumsum(dl)]
    z = np.interp(np.linspace(0, 1, w + 1), c / c[-1], g)
    e = np.sqrt(np.clip(1 - np.clip((np.abs(z) - 11.9) / (HZ - 11.9), 0, 1) ** 2.4, 0, 1)); e[0] = e[-1] = 0
    fc = 5.25
    le, te = wLE(z), wTE(z)
    le, te = fc + (le - fc) * e, fc + (te - fc) * e
    t = np.linspace(0, 1, h + 1)
    cc = .6 * np.abs(1 - 2 * t) + .4 * (1 + np.cos(tau * t)) / 2
    cc[0] = cc[-1] = 1
    side = np.where(t < .5, 1., -1.)
    c0 = np.where(np.abs(z) < 6, .30, .30 + .10 * smoothstep(6, 11, np.abs(z)))[:, None]
    f1 = np.clip(1 - (np.maximum(c0 - cc, 0) / c0) ** 2.35, 0, 1) ** (1 / 2.05)
    f2 = 1 - .84 * (np.maximum(cc - c0, 0) / (1 - c0)) ** 1.65
    sh = np.where(cc < c0, f1, f2) * np.sqrt(np.clip((1 - cc) / .045, 0, 1))
    H = np.where(side > 0, wUP(z)[:, None], wDN(z)[:, None]) * e[:, None] * sh
    F = le[:, None] + (te - le)[:, None] * cc
    droop = -.22 * smoothstep(.25, 1, cc) * np.ones(len(z))[:, None]
    Y = wY(z)[:, None] + side * H + droop
    P = world(np.stack([F, Y, np.broadcast_to(z[:, None], F.shape)], -1))
    T = Tube('wing', P, RECT['wing'], 0, c=np.broadcast_to(cc, F.shape), zz=np.broadcast_to(z[:, None], F.shape))
    d = .045 * fbm(P, .06 * L, 5, 3) + .012 * fbm(P, .016 * L, 6, 3)
    T.push(d * smoothstep(0, .3, e)[:, None] * u)
    F, Y, Z = X0 - T.P[..., 0] / u, T.P[..., 1] / u, T.P[..., 2] / u
    az = np.abs(Z)
    # 鼻孔在前缘外侧，内侧连着一条前鼻沟
    fr = F - wLE(Z)
    under = smoothstep(.35, -.25, Y - wY(Z))
    q = az - 10.95
    slit = smoothstep(.62, .42, np.abs(q)) * smoothstep(.17, .05, np.abs(fr - .34 - .16 * q + .10 * q * q)) * under
    flap = gauss(q - .1, .16) * gauss(fr - .24, .12) * under
    slit = slit * (1 - .8 * flap)
    gro = bump01(az, 6.6, 7.6, 10.2, 10.6) * gauss(fr - .30, .15) * under
    T.push((-.42 * slit + .08 * flap - .11 * gro + .05 * bump01(az, 6.6, 7.6, 11.2, 11.8) * gauss(fr - .62, .22) * under) * u)
    T.ch['nose'], T.ch['groove'] = slit, gro
    T.eyes = []
    for s in (1, -1):
        d = np.where(np.sign(Z) == s, (F - 5.0) ** 2 + (Y + .28) ** 2, 1e9) + np.where(az > 12.3, 0, 1e6)
        i = np.unravel_index(np.argmin(d), d.shape)
        T.eyes.append(socket(T, i, u, EYE[0], EYE[1], s, fwd=(1, .02, 0), depth=.28, rim=.05, brow=.05, sag=.02, sink=.02, pw=(2, 2.05)))
        c, e1, e2, n, _ = T.eyes[-1]                # 翼梢收点正好在眼窝里，压平到眼球后面
        o = ((T.P - c) @ n)
        T.P -= (np.maximum(o + (.20 + .35 * smoothstep(.95, .6, T.ch['eye'])) * u, 0) * smoothstep(1.0, .90, T.ch['eye']))[..., None] * n
        T.update()
    T.w = 1 + 1.2 * smoothstep(9, 12, az) + 4 * smoothstep(2.2, 1.0, T.ch['eye']) + 2.5 * smoothstep(.02, .4, slit) + 1.0 * smoothstep(.12, 0, cc)
    return T


def make_body():
    w, h = dims(RECT['body'])
    q = stations(w, [lambda f: top(f + F0), lambda f: bot(f + F0), lambda f: wid(f + F0)], 84 - F0, 1, density=lambda f: 1 + 1.0 * smoothstep(26, 14, f + F0))
    f = q + F0
    P = loft_tube(f, top(f), bot(f), wid(f), mid(f), pu(f), pl(f), h)
    T = Tube('body', world(P), RECT['body'], 0)
    F, Y, Z = X0 - T.P[..., 0] / u, T.P[..., 1] / u, T.P[..., 2] / u
    d = .10 * fbm(T.P, .20 * L, 11, 3) + .03 * fbm(T.P, .05 * L, 12, 3) * smoothstep(8, 14, F)
    d += .16 * gauss(F - 20, 3.4) * gauss(Y + 1.4, 2.4)
    d -= .03 * smoothstep(20, 30, F) * smoothstep(72, 60, F) * gauss(Y - mid(F) - .2, .45)
    d -= .42 * gauss(F - 71.6, .55) * gauss(Z, .9) * (Y > 0) + .15 * gauss(F - 71.8, .6) * gauss(Z, .9) * (Y < 0)
    T.push(d * u)
    return T


def carve(T):
    """口与鳃：头翼并好以后再雕。"""
    F, Y, Z = X0 - T.P[..., 0] / u, T.P[..., 1] / u, T.P[..., 2] / u
    az, sg = np.abs(Z), np.sign(Z)
    under = smoothstep(.2, -.8, Y - mid(F))
    m = (Y < mid(F) - .8) & (F < 13)
    T.lip = (F[m], Z[m], T.P[m], T.N[m])
    zz = np.minimum(az, MW)
    slope = ML * MP / MW * (zz / MW) ** (MP - 1)
    dist = (F - mouth_f(Z)) / np.sqrt(1 + slope ** 2)
    k = np.clip(1 - (az / MW) ** 2, 0, 1)
    gap = .30 * k ** .55
    inz = smoothstep(MW + .05, MW - .25, az) * under
    cut = smoothstep(gap + .11, gap - .13, np.abs(dist)) * inz
    jaw = smoothstep(0, .5, dist) * np.exp(-np.maximum(dist - gap, 0) / 1.9) * smoothstep(MW + 1, MW - 1, az) * under
    T.push((-1.05 * cut - .30 * jaw + .08 * gauss(dist + gap + .28, .26) * inz + .11 * gauss(dist - gap - .27, .25) * inz) * u)
    fold = gauss((F - MF - ML - .1) - .9 * (az - MW), .11) * bump01(az, MW - .3, MW, MW + .4, MW + .8) * under
    T.push(-.12 * fold * u)
    T.ch['mouth'], T.ch['mdist'], T.ch['fold'] = cut, np.where(under > .3, dist, 9), fold
    g, dg = np.zeros(F.shape), np.zeros(F.shape)
    for i, (fg, lo, hi, cu, ti) in enumerate(GILLS):
        m = (lo + hi) / 2
        for s in (1, -1):
            xi = F - (fg + .06 * np.sin(i * 2.7 + s) - cu * ((Y - m) / 2.4) ** 2 - ti * (Y - m) + .08 * noise(T.P, .05 * L, 40 + i))
            e = smoothstep(lo, lo + .9, Y) * smoothstep(hi, hi - .9, Y) * (sg == s)
            dg += e * (.15 * np.exp(np.minimum(xi, 0) / .55) * smoothstep(.10, -.05, xi) - .34 * bump01(xi, -.04, .07, .13, .32) - .10 * np.exp(-np.maximum(xi, 0) / .5) * smoothstep(-.05, .1, xi))
            g = np.maximum(g, e * bump01(xi, -.06, .05, .13, .30))
    T.push(dg * u)
    T.ch['gill'] = g
    T.w = T.w * (1 + 1.2 * smoothstep(15, 11, F) + 3.5 * smoothstep(1.4, .4, np.abs(dist)) * inz + 3 * smoothstep(.02, .4, g))


def make_teeth(body):
    lf, lz, lp, ln = body.lip
    tree = cKDTree(np.stack([lf, lz], 1))
    v, f, rng = [], [], np.random.default_rng(5)
    for down, n, zm, w, hh, dep, lean in ((True, 24, 2.7, .13, .36, .44, .07), (False, 20, 2.4, .08, .34, .60, .05)):
        for z in np.linspace(-zm, zm, n) + rng.normal(0, .03, n):
            sl = ML * MP / MW * (abs(z) / MW) ** (MP - 1) * np.sign(z)
            gap = .30 * max(1 - (z / MW) ** 2, 0) ** .55
            fz = mouth_f(z) + (-1 if down else 1) * gap * math.sqrt(1 + sl * sl)
            i = tree.query([fz, z])[1]
            nn = ln[i]; tan = np.array([-sl, 0, 1.]); tan -= nn * (tan @ nn); tan /= np.linalg.norm(tan)
            out = np.cross(tan, nn); out *= np.sign(out[0]) * (1 if down else -1)
            base = lp[i] - nn * dep * u + out * .07 * u
            k = len(v)
            q = hh * (1 - .35 * abs(z) / zm) * rng.uniform(.85, 1.1)
            v.extend([base - tan * w * u, base + out * .07 * u, base + tan * w * u, base - out * .08 * u, base + nn * q * u - out * lean * u])
            f += [[k + a for a in t] for t in ((0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4))]
    v, f = np.array(v), np.array(f)
    c = v[f].mean(1); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    bad = ((c - np.repeat(v.reshape(-1, 5, 3).mean(1), 4, 0)) * fn).sum(1) < 0
    f[bad] = f[bad][:, ::-1]
    x0, y0, w, h = RECT['teeth']
    uv = np.zeros((len(f), 3, 2)); uv[...] = [(x0 + w / 2) / SZ, (y0 + h * .25) / SZ]
    uv[(f % 5) == 4] = [(x0 + w / 2) / SZ, (y0 + h * .85) / SZ]
    return Geo(v, f, uv, None, 10)


def make_fins():
    V = lambda n, le, te, th, m, root, **k: upright(n, RECT[n], le, te, th, m, X0, u, root, **k)
    out = [
        V('d1', [(29.4, 5.4), (28.9, 7.4), (30.2, 10.2), (32.7, 13.8), (35.8, 17.4), (38.8, 20.0), (40.7, 21.0), (41.5, 21.2)],
          [(37.6, 5.4), (38.4, 7.05), (40.6, 7.65), (42.9, 7.95), (43.1, 8.2), (41.6, 9.3), (40.2, 11.2), (39.5, 13.8), (39.5, 16.8), (40.4, 19.4), (41.3, 20.8), (41.5, 21.2)],
          lambda r: .58 * (1 - r) ** .8 + .09, 3, (7.7, 21.2), ragged=.09, seed=3, wave=.14),
        V('d2', [(62.7, 1.8), (62.3, 3.8), (63.4, 5.2), (64.9, 6.3), (66.2, 6.75)],
          [(65.8, 1.8), (66.4, 3.35), (69.0, 3.3), (71.6, 3.45), (71.7, 3.65), (69.6, 4.15), (67.6, 5.0), (66.5, 6.0), (66.2, 6.75)], lambda r: .24 * (1 - r) ** .8 + .05, 3, (3.9, 6.75), seed=5, wave=.07),
        V('an', [(60.9, -1.8), (60.5, -3.9), (61.9, -5.8), (63.9, -7.7), (65.6, -8.7), (66.4, -8.9)],
          [(65.6, -1.8), (66.2, -3.0), (68.8, -3.05), (71.2, -3.3), (71.0, -3.6), (68.6, -4.2), (66.8, -5.2), (66.0, -6.9), (66.2, -8.4), (66.4, -8.9)], lambda r: .28 * (1 - r) ** .8 + .05, 4, (3.9, 8.9), up=-1, seed=8, wave=.08)]
    A = [(83.6, -11.9), (80.6, -10.0), (77.6, -7.2), (75.0, -4.3), (73.0, -2.1), (72.3, .2), (73.1, 2.5), (76.6, 5.0), (81.5, 8.4), (87.0, 12.3), (92.4, 16.1), (96.9, 19.2), (99.4, 20.9), (100, 21.2)]
    B = [(83.6, -11.9), (83.4, -10.0), (82.2, -7.4), (81.2, -4.4), (80.9, -1.4), (81.7, 1.3), (83.9, 4.3), (87.6, 8.4), (91.6, 12.5), (94.6, 15.3), (95.3, 15.85), (95.7, 15.55), (97.6, 16.4), (99.2, 18.0), (100.1, 20.1), (100, 21.2)]
    tl = upright('tail', RECT['tail'], A, B, curve([0, .06, .2, .31, .42, .7, 1], [.05, .2, .5, .72, .46, .27, .05]), 5, X0, u, (0, 21), ragged=.09, seed=2, sm=(.008, .0035), pole=(True, True))
    q = np.hypot(tl.P[..., 0] / u - (X0 - 73), tl.P[..., 1] / u * .9)
    tl.rig[..., 1] = np.clip((q - 2.5) / 28, 0, 1) ** 1.1 * (.7 + .3 * tl.ch['c'])
    out.append(tl)
    for s in (1, -1):
        out.append(paired('pr' if s > 0 else 'pl', RECT['pr' if s > 0 else 'pl'], s, ((X0 - 22.0) * u, -4.75 * u, 4.55 * u),
                          [(.4, -2.6), (.1, 0), (-1.1, 2.9), (-3.0, 6.3), (-5.5, 9.4 + .1 * s), (-7.4, 11.1 + .1 * s), (-8.4, 11.6 + .1 * s)],
                          [(-4.6, -2.6), (-5.2, -.2), (-7.1, .5), (-8.9, 1.2), (-9.1, 1.8), (-8.3, 3.4), (-7.7, 5.8), (-7.7, 8.4), (-8.2, 10.6), (-8.4, 11.6 + .1 * s)],
                          lambda r: .66 * (1 - r) ** .85 + .08, 1 if s > 0 else 2, u, 27 + 1.5 * s, 8, 11.6, seed=3 + s, droop=.007))
        out.append(paired('vr' if s > 0 else 'vl', RECT['vr' if s > 0 else 'vl'], s, ((X0 - 45.4) * u, -5.35 * u, 2.3 * u),
                          [(.3, -1.6), (0, 0), (-1.3, 1.7), (-3.0, 3.3), (-4.6, 4.3), (-5.3, 4.5)],
                          [(-4.4, -1.6), (-5.2, -.1), (-6.8, .3), (-8.0, .6), (-8.1, 1.0), (-7.2, 1.9), (-6.3, 3.0), (-5.5, 4.0), (-5.3, 4.5)],
                          lambda r: .32 * (1 - r) ** .85 + .05, 6, u, 40 + 2 * s, 4, 4.5, seed=6 + s, droop=.012, edge=.03))
    return out


def build():
    body, wing = make_body(), make_wing(); tick('身体与头翼')
    own = (Field(body, 2)(wing.P.reshape(-1, 3), 4 * u) / u).reshape(wing.P.shape[:2])         # 负值：原本就埋在躯干里
    fuse(body, wing, lambda p: (2.5 - 1.3 * smoothstep(5, 9, np.abs(p[:, 2]) / u)) * u, eps=.001)
    F, Y, Z = X0 - wing.P[..., 0] / u, wing.P[..., 1] / u, wing.P[..., 2] / u
    m = smoothstep(-.05, -.6, own) * smoothstep(3.0, 4.5, F)       # 口与颈一带只露躯干
    wing.push(-.55 * m * u)
    wing.w = np.where(m > .6, 1e-3, wing.w)
    carve(body)
    fins = make_fins()
    ks = dict(d1=(1.05, 37, 39.4), d2=(.5, 65.2, 66.8), an=(.55, 65, 66.8), tail=(1.4, 75, 83), pr=(1.15, 26.2, 28), pl=(1.15, 26.2, 28), vr=(.65, 49.6, 51), vl=(.65, 49.6, 51))
    for T in fins:
        k0, a, b = ks[T.name]
        fuse(body, T, lambda p, k0=k0, a=a, b=b: (k0 * (1 - .92 * smoothstep(a, b, X0 - p[:, 0] / u)) + .02) * u, eps=.0009)
    tick('圆角')
    F = X0 - body.P[..., 0] / u
    body.push(-np.minimum(.11, .35 * wid(F)) * u * smoothstep(73.6, 76, F))
    eyes = [Eye('er' if s > 0 else 'el', c, e1, e2, n, EYE[0] * u, EYE[1] * u, .30 * u, RECT['er' if s > 0 else 'el'], 9, (0, 0, 9 / 255, 0), span=1.22) for c, e1, e2, n, s in wing.eyes]
    tubes = [body, wing, *fins]
    hi = max(T.P[..., 0].max() for T in tubes); lo = min(T.P[..., 0].min() for T in tubes)
    pid = dict(body=0, wing=0, d1=3, d2=3, an=4, tail=5, pr=1, pl=2, vr=6, vl=6)
    for T in tubes:
        T.rig[..., 0] = (hi - T.P[..., 0]) / (hi - lo); T.rig[..., 2] = pid[T.name] / 255
    wing.rig[..., 1] = 0
    t = fins[3]                                 # 尾鳍柔软度沿叶长连续增大，根部不出台阶
    ft, yt = X0 - t.P[..., 0] / u, t.P[..., 1] / u
    t.rig[..., 1] = np.clip((np.hypot(ft - 73, yt * .9) - 3) / 27, 0, 1) ** 1.2 * smoothstep(73.5, 81, ft + .25 * np.abs(yt - .2)) * (.7 + .3 * t.ch['c'])
    for e in eyes:
        e.rigv = np.array([(hi - e.c[0]) / (hi - lo), 0, 9 / 255, 0])
    return tubes + eyes, (hi, lo)


def meshes(parts, span):
    hi, lo = span
    body = parts[0]
    sh = float(np.interp((X0 - 24) * u, body.P[::-1, 0, 0], np.linspace(1, 0, len(body.P))))
    si = np.r_[np.linspace(0, sh, 320)[:-1], np.linspace(sh, 1, 200)]
    lod = [[], [], []]
    budget = dict(body=(10400, 2300, 420), wing=(5200, 1250, 230), tail=(2600, 650, 150), pr=(1400, 330, 64), pl=(1400, 330, 64), d1=(1700, 380, 84), d2=(520, 130, 28), an=(600, 150, 32), vr=(450, 110, 20), vl=(450, 110, 20))
    for T in parts:
        if isinstance(T, Eye):
            for k, (n, r) in enumerate(((24, 7), (12, 2), (0, 0))):
                if n: lod[k].append(T.geo(n, r))
            continue
        kw = dict(si=si, tj=np.linspace(0, 1, 301)[:-1]) if T is body else dict(si=np.linspace(0, 1, 301), tj=np.linspace(0, 1, 201)[:-1]) if T.name == 'wing' else dict(si=np.linspace(0, 1, 151), tj=np.linspace(0, 1, 121)[:-1])
        for k, g in enumerate(simplify(T, budget[T.name], blur=(1.5, 3, 5.5), maxl=(9 * u, 18 * u, 60 * u), **kw)):
            lod[k].append(g)
    t = make_teeth(body); t.rig[:, 0] = (hi - t.v[:, 0]) / (hi - lo)
    lod[0].append(t)
    out = [njoin(*q) for q in lod]
    for g in out:
        F, Y, Z = X0 - g.v[:, 0] / u, g.v[:, 1] / u, np.abs(g.v[:, 2] / u)
        jaw = (np.round(g.rig[:, 2] * 255) == 0) & (F > mouth_f(Z) + .05) & (F < 11.8) & (Y < mid(F) - 1.1) & (Z < 4)
        g.rig[jaw, 2] = 7 / 255
        g.rig[:, 3] = 0
    return out


# ------------------------------------------------------------------ 皮肤
C = {k: rgb(v) for k, v in dict(ridge='#575045', back='#6f6758', flank='#8f8570', belly='#ebe7df', dusk='#2c2a29', scar='#c9c0b0', gum='#a4776c', deep='#1a100f', gill='#332623').items()}
yb = pf([2.6, 6, 10, 14, 18, 23, 28, 34, 42, 50, 58, 66, 72, 84], [-.6, -1.1, -1.9, -2.9, -4.0, -5.1, -5.0, -4.2, -3.3, -2.5, -1.9, -1.3, -.9, 9], root=False)
rng = np.random.default_rng(21)
SCARS = [(rng.uniform(14, 68), rng.uniform(-1.5, 6.5), rng.uniform(-.8, .8), rng.uniform(.8, 3.2), rng.uniform(.014, .034), rng.choice([-1, 1]), rng.uniform(-.04, .04)) for _ in range(16)]
SPOTS = [(rng.uniform(16, 66), rng.uniform(-1, 6), rng.uniform(.05, .17), rng.choice([-1, 1]), rng.uniform(.6, 2.2)) for _ in range(11)]


def grain(P):
    q = P * np.array([.35, 1, 1])
    return 1 + .060 * noise(q, .0011, 56) * 1 + .055 * noise(q, .0030, 57) + .045 * noise(P * np.array([.16, 1, 1]), .0060, 58)


def pores(P, F, Y, Z):
    """头翼底面成片的感觉孔。"""
    return smoothstep(12, 9, F) * np.maximum(smoothstep(-.2, -.8, Y), .35) * smoothstep(-.1, .25, noise(P, .018 * L, 62))


def marks(F, Y, Z):
    s = np.zeros(F.shape)
    wob = noise(np.stack([F, Y, Z], -1), .35, 81)
    for f0, y0, a, l, w, side, cur in SCARS:
        du, dv = (F - f0) * math.cos(a) + (Y - y0) * math.sin(a), -(F - f0) * math.sin(a) + (Y - y0) * math.cos(a)
        m = (np.abs(du) < l) & (np.sign(Z) == side) & (np.abs(dv) < 1)
        s[m] = np.maximum(s[m], .5 * gauss(dv[m] - cur * du[m] ** 2, w) * smoothstep(l, l * .4, np.abs(du[m])))
    for f0, y0, r, side, asp in SPOTS:
        q = np.hypot((F - f0) / asp, Y - y0)
        m = (q < 1.2) & (np.sign(Z) == side)
        s[m] = np.maximum(s[m], .7 * smoothstep(r * 1.3, r * .4, q[m] + .08 * wob[m]))
    return s


def skin(P, N, F, Y, Z):
    n1, n2, n3 = fbm(P, .09 * L, 51, 4), fbm(P, .022 * L, 52, 4), fbm(P, .008 * L, 53, 3)
    az = np.abs(Z)
    head = smoothstep(14, 10, F)
    bnd = mix(yb(F), wY(np.clip(Z, -HZ, HZ)) - .10 - .25 * smoothstep(0, 6, az), smoothstep(11.5, 8.5, F))
    e = (.75 - .45 * head) * n1 + .25 * n2
    dark = smoothstep(-1.5 + 1.05 * head, 1.2 - .75 * head, Y - bnd + e)
    lift = np.clip((Y - bnd) / np.maximum(mix(top(F) - bnd, 2.2, head), 1), 0, 1)
    b = ramp(np.clip(lift + .12 * n1 + .06 * n2, 0, 1), [(0, C['flank'] * 1.05), (.35, C['flank']), (.68, C['back']), (1, C['ridge'])])
    c = mix(C['belly'] * (1 + .03 * n2)[:, None], b, dark[:, None])
    c = c * (1 + .11 * n1 + .09 * n2 + .07 * n3)[:, None] * grain(P)[:, None]
    m = F + 1.1 * np.abs(Y - mid(F) - .3) + .25 * n1
    c = c * (1 + .012 * np.sin(m * tau / 1.35) * np.clip(.5 + n1, 0, 1) * smoothstep(24, 32, F) * smoothstep(72, 65, F) * dark)[:, None]
    c = c * (1 - .07 * gauss(Y - mid(F) - .3 - .1 * n1, .10) * smoothstep(20, 25, F) * smoothstep(73, 67, F))[:, None]
    return mix(c, caudal(P, F, Y, n1, n2), smoothstep(73, 77.5, F + .3 * np.abs(Y - mid(F)))[:, None]), dark, n1, n2


def caudal(P, F, Y, n1, n2):
    """尾鳍与尾柄末端：上叶随背色，下叶前部发白。"""
    v = Y - .60 * np.maximum(F - 72, 0)
    dk = smoothstep(-5.6, -.4, v + 1.0 * n1 + .3 * n2)
    base = mix(C['back'], C['flank'], .3) * (1 + .11 * n1 + .08 * n2)[:, None]
    return mix(mix(C['belly'] * .84, C['flank'], .22) * (1 + .05 * n1 + .03 * n2)[:, None], base, dk[:, None]) * grain(P)[:, None]


def paint(T, d):
    P, N = d['P'], d['N']
    F, Y, Z = X0 - P[:, 0] / u, P[:, 1] / u, P[:, 2] / u
    if isinstance(T, Eye):
        a, b = d['a'], d['b']
        r, th = np.hypot(a, b), np.arctan2(b, a)
        q = np.stack([np.cos(th) * 2.2, np.sin(th) * 2.2, r * .9 + 3 * T.rect[0]], -1)
        iris = ramp(np.clip(r + .10 * fbm(q, .35, 3, 3), 0, 1.2), [(0, '#8e8566'), (.45, '#b3a57c'), (.75, '#8d8160'), (.9, '#4b4334'), (1.0, '#1f1c18'), (1.2, '#141210')])
        iris = iris * (1 + .25 * fbm(q * [1, 1, .25], .16, 5, 3))[:, None]
        pup = smoothstep(.05, -.04, np.sqrt((a / .30) ** 2 + (b / .62) ** 2) - 1)
        c = mix(iris, rgb('#050506'), pup[:, None])
        c = c * (1 - .4 * smoothstep(.1, .95, b))[:, None]
        return mix(c, rgb('#15110e'), smoothstep(.92, 1.04, r)[:, None]), np.full(len(r), .07)
    c, dark, n1, n2 = skin(P, N, F, Y, Z)
    rough = .50 + .05 * n2
    if T.name in ('body', 'wing'):
        s = marks(F, Y, Z) if T.name == 'body' else np.zeros(len(F))
        c = mix(c, C['scar'], (s * (.45 + .4 * np.clip(n2 + .5, 0, 1)) * dark * .8)[:, None])
        w1, _, idv = worley(P, .0040 * L, 61, .95)
        c = c * (1 - .45 * smoothstep(.17, .07, w1) * pores(P, F, Y, Z) * (idv > .3))[:, None]
    if T.name == 'wing':
        c = mix(c, C['ridge'] * .55, (.65 * smoothstep(1.15, 1.02, d['eye']))[:, None])
        c = mix(c, C['gill'] * .6, smoothstep(.12, .7, d['nose'])[:, None])
        c = c * (1 - .30 * smoothstep(.2, 1, d['groove']))[:, None]
        e = d['eye']
        c = np.where((e < .97)[:, None], mix(rgb('#837a5c'), rgb('#0a0908'), smoothstep(.72, .46, e)[:, None]), c)
        return c, rough
    if T.name == 'body':
        c = mix(c, C['gill'], (.96 * smoothstep(.12, .6, d['gill']))[:, None])
        c = c * (1 - .18 * smoothstep(0, .3, d['gill']))[:, None]
        m, q = d['mouth'], d['mdist']
        c = mix(c, C['gum'], (smoothstep(.10, .42, m) * .9)[:, None])
        c = mix(c, C['deep'], smoothstep(.45, .85, m)[:, None])
        c = c * (1 - .12 * gauss(np.abs(q) - .6, .2) * (np.abs(q) < 3))[:, None] * (1 - .35 * d['fold'])[:, None]
        return c, np.where(m > .5, .3, rough) + .4 * smoothstep(.1, .5, d['gill'])
    r, cc = d['r'], d['c']
    own = smoothstep(.75, 1.9, d['lift']) if T.name not in ('vr', 'vl', 'pr', 'pl') else smoothstep(.3, 1.1, d['lift']) if T.name[0] == 'p' else smoothstep(-.3, 2.0, d['b'] + .5 * n1)
    c0 = c
    ray = np.sin((F * .55 + .12 * n2 + Y * (.8 if T.name in ('d1', 'd2', 'an', 'tail') else 0) + (d['b'] if 'b' in d else 0) * .9) * tau / .30) * np.clip(.55 + n1, 0, 1)
    base = mix(C['back'], C['flank'], .15) * (1 + .10 * n1 + .08 * n2)[:, None] * grain(P)[:, None]
    j = .9 * n1 + .4 * n2
    dusk = np.zeros(len(F))
    if T.name in ('d1', 'd2'):
        c = base * (1 - .12 * smoothstep(.5, 1, r))[:, None]
        dusk = .55 * smoothstep(.93, 1, cc + .01 * j) * smoothstep(.2, .4, r) + .45 * smoothstep(19 if T.name == 'd1' else 6.2, 21.5 if T.name == 'd1' else 7, Y + .6 * j)
    elif T.name == 'an':
        c = mix(c, base, .25)
        dusk = .6 * smoothstep(7.4, 8.8, -Y + .4 * j)
    elif T.name == 'tail':
        up_ = smoothstep(-2.5, 2.5, Y + .3)
        c, own = c0, smoothstep(72.5, 75.5, F + .3 * np.abs(Y - .2))
        dusk = np.maximum(.75 * smoothstep(7.5, 11.5, -Y + .7 * j), .5 * up_ * smoothstep(.90, .985, cc + .02 * j) * smoothstep(80, 86, F))
        dusk = np.maximum(dusk, .5 * smoothstep(95.5, 99, F + .6 * j))
    else:
        pec = T.name in ('pr', 'pl')
        dn = smoothstep(.15, -.25, N[:, 1])
        c = mix(base * (1 - .10 * smoothstep(.2, 0, cc))[:, None], C['belly'] * (.97 + .03 * n2)[:, None], dn[:, None])
        t0 = 9.2 if pec else 3.9
        dusk = dn * .92 * smoothstep(t0 - .8, t0 + 1.1, d['b'] + .9 * j) + (1 - dn) * .35 * smoothstep(t0, t0 + 2, d['b'])
        dusk = np.maximum(dusk, .5 * dn * smoothstep(.93, .985, cc) * smoothstep(.4, .9, d['b'] / t0))
    c = mix(c0, c, own[:, None])
    c = mix(c, C['dusk'], (np.clip(dusk, 0, 1) * own)[:, None])
    return c * (1 + .016 * ray * smoothstep(.35, .8, cc))[:, None], rough


def micro(T, d):
    if isinstance(T, Eye):
        return np.zeros(len(d['P']))
    P = d['P']
    F, Y, Z = X0 - P[:, 0] / u, P[:, 1] / u, P[:, 2] / u
    q = P * np.array([.35, 1, 1])
    h = .000045 * noise(q, .0024, 71) + .000060 * noise(q, .0055, 73) + .00010 * fbm(P, .014 * L, 72, 3)
    if T.name in ('body', 'wing'):
        w1, _, idv = worley(P, .0040 * L, 61, .95)
        h -= .00016 * smoothstep(.2, .05, w1) * pores(P, F, Y, Z) * (idv > .3)
    if T.name == 'body':
        h -= .00016 * marks(F, Y, Z)
        m = F + 1.1 * np.abs(Y - mid(F) - .3) + .25 * fbm(P, .09 * L, 51, 4)
        h += .00007 * np.sin(m * tau / 1.35) * np.clip(.5 + fbm(P, .09 * L, 55, 2), 0, 1) * smoothstep(24, 32, F) * smoothstep(72, 65, F)
        h += .00020 * np.sin((F + .5 * noise(P, .03 * L, 77)) * tau / .55) * np.clip(noise(P, .02 * L, 78) + .4, 0, 1) * bump01(F, 13, 16, 23, 26) * bump01(Y, -5.6, -4, .6, 1.8)
    elif 'lift' in d and T.name != 'wing':
        k = F * .55 + Y * (.8 if T.name in ('d1', 'd2', 'an', 'tail') else 0) + (d['b'] if 'b' in d else 0) * .9
        h += .00006 * np.sin(k * tau / .30) * smoothstep(.35, .8, d['c'])
    return h


HD = ((X0 - 7) * u, -.5 * u, 0)
SETS = dict(
    all=dict(views=((0, 0), (0, 89.9), (0, -89.9), (35, 18)), size=(1100, 560)),
    head=dict(views=((0, 2, 3.8, HD), (90, 0, 3.0, HD), (50, -28, 3.2, HD), (0, -89, 3.2, HD)), size=(900, 640)),
    headtop=dict(views=((0, 89, 3.2, HD), (55, 25, 3.2, HD), (90, -25, 3.2, HD), (150, 20, 3.0, HD)), size=(900, 640)),
    side=dict(views=((0, 0, 1.02),), size=(1800, 760), ortho=True),
    eye=dict(views=((8, 4, 13, ((X0 - 5.2) * u, 0, 13.0 * u)), (70, -30, 7, ((X0 - 7) * u, -2 * u, 1.5 * u))), size=(900, 640)),
    fins=dict(views=((20, 12, 3.0, ((X0 - 36) * u, 12 * u, 0)), (0, 0, 2.6, ((X0 - 85) * u, 4 * u, 0)), (25, 40, 2.6, ((X0 - 25) * u, -3 * u, 9 * u)), (20, -45, 2.4, ((X0 - 27) * u, -6 * u, 8 * u))), size=(900, 640)),
    near=dict(views=((62, 6, 3.4, ((X0 - 8) * u, 0, 4 * u)), (20, -8, 3.4, ((X0 - 14) * u, -1 * u, 3 * u))), size=(1000, 760)),
    swim=dict(views=((52, 8), (140, 14), (215, -10), (-20, -24)), size=(1100, 620)))
J = lambda f, y, z: [round((X0 - f) * u, 4), round(y * u, 4), round(z * u, 4)]
META = lambda parts, sp: dict(rig='fish', length=L, nose=round(sp[0], 4), tail=round(sp[1], 4), speed=1.2,
                              joints={'1': J(24, -5.0, 4.9), '2': J(24, -5.0, -4.9), '5': J(72, 0, 0), '7': J(11.6, -1.4, 0)})

if __name__ == '__main__':
    tp = Eye('teeth', (0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1), 1, 1, .1, RECT['teeth'], 10, (0, 0, 0, 0))
    run_model('hammerhead', build, meshes, paint, micro, SETS, META, (tp, lambda d: (ramp(d['t'], [(0, '#c9b9a4'), (.3, '#e9e3d5'), (1, '#f6f4ee')]), .22)))
