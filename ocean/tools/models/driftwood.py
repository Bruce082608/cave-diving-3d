"""漂流木：2.2 m 晒白的树干，躺在沙滩上。根端粗、带断根，梢端劈裂，三根断枝；扭纹、纵裂、船蛆孔。沿 X 放，底面略入沙。"""
from _hardkit import *
from scipy.spatial import cKDTree

SEED = 5
# (控制点, 半径, 扭转 弧度/米, 断口长短)
LIMBS = [
    ([(-1.02, .205, .06), (-.62, .150, .02), (-.10, .125, -.05), (.40, .150, -.02), (.82, .205, .08), (1.13, .235, .13)], [.150, .138, .118, .098, .078, .058], 1.5, .060),
    ([(-.90, .20, .05), (-1.02, .30, .20), (-1.06, .36, .33), (-1.04, .38, .44)], [.085, .062, .044, .026], 2., .03),      # 断根
    ([(-.92, .20, .05), (-1.08, .33, -.10), (-1.13, .45, -.22), (-1.20, .52, -.30)], [.080, .060, .043, .024], -2., .03),
    ([(-.92, .18, .05), (-1.10, .12, -.02), (-1.19, .05, -.10), (-1.24, -.03, -.13)], [.085, .066, .052, .036], 1., .02),
    ([(-.94, .22, .06), (-1.10, .30, .06), (-1.19, .42, .09), (-1.21, .52, .13)], [.075, .050, .034, .016], 1., .02),
    ([(.12, .14, -.03), (.24, .26, -.14), (.33, .37, -.24), (.36, .45, -.30)], [.058, .044, .037, .030], 2., .035),       # 断枝
    ([(.52, .16, .0), (.62, .20, .15), (.74, .21, .30), (.90, .19, .43)], [.050, .036, .029, .018], -3., .03),
    ([(-.30, .14, -.03), (-.27, .27, .04), (-.24, .33, .07)], [.056, .046, .038], 1., .018),
]


class Limb:
    def __init__(self, pts, rad, tw, jag, i):
        pts = np.asarray(pts, float)
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
        self.L = s[-1]; q = np.linspace(0, self.L, int(self.L / .006) + 2)
        self.C = CubicSpline(s, pts)(q); self.s = q
        self.T = unit(np.gradient(self.C, axis=0))
        n = unit(np.cross(self.T[0], [0, 1, .1])); F = []
        for t in self.T:
            n = unit(n - t * (n @ t)); F.append(n)
        self.N = np.array(F); self.B = np.cross(self.T, self.N)
        self.r = PchipInterpolator(s, rad)(q); self.tw, self.jag, self.i = tw, jag, i
        self.tree = cKDTree(self.C)

    def at(self, p):
        _, k = self.tree.query(p, workers=2)
        e = p - self.C[k]
        ds = (e * self.T[k]).sum(1); s = self.s[k] + ds
        a, b = (e * self.N[k]).sum(1), (e * self.B[k]).sum(1)
        w = self.tw * s
        u, v = a * np.cos(w) + b * np.sin(w), -a * np.sin(w) + b * np.cos(w)
        rho = np.hypot(u, v)
        r = self.r[k]
        th = np.arctan2(v, u)
        c, z = np.cos(th), np.sin(th)
        rr = r * (1 + .075 * np.cos(2 * th + self.i) + .055 * np.cos(3 * th + 2 * self.i + 1.5 * s) + .03 * np.cos(5 * th + self.i * 3))
        d = rho - rr
        # 断口：木丝长短不齐
        g = np.stack([u, v, 0 * u + self.i * 3.1], 1)
        if self.jag and len(p):
            j = self.jag * (1.0 * noise(g, .30 * r.mean() + .012, SEED + self.i) + .55 * noise(g * [1, 2.2, 1], .016, SEED + 20 + self.i))
            d = np.maximum(d, (s - self.L - j + self.jag * .3) * .55)
            d = np.maximum(d, -(s + .02 + (j if self.i == 0 else 0)) * .55) if self.i == 0 else d
        return d, s, u, v, rho / np.maximum(rr, 1e-6)


LM = [Limb(*l, i) for i, l in enumerate(LIMBS)]


def grain(L, s, u, v, k, fine):
    """顺纹的棱、裂：输入去掉扭转的横截面坐标，沿长拉伸 18 倍。"""
    g = np.stack([s * .055 + L.i * 7.7, u, v], 1)
    e = .0048 * fbm(g, .030, SEED + 30, 2)
    m = noise(g * [1.3, 1, 1], .055, SEED + 31)
    cr = smoothstep(.060, .0, np.abs(m)) * smoothstep(-.05, .35, noise(g * [4, 1, 1], .12, SEED + 32))      # 纵裂
    e = e - .016 * cr
    if fine:
        e = e + .0022 * fbm(g * [.8, 1, 1], .0075, SEED + 33, 3) + .0008 * noise(g * [.7, 1, 1], .0022, SEED + 34)
    return e, cr


def field(p, fine=False, full=False):
    sh = p.shape[:-1]; p = p.reshape(-1, 3)
    d = np.full(len(p), 9.); S = np.zeros((len(p), 3)); ID = np.zeros(len(p), int); CR = np.zeros(len(p)); RO = np.ones(len(p))
    for L in LM:
        lo, hi = L.C.min(0) - .24, L.C.max(0) + .24
        ok = np.nonzero(((p > lo) & (p < hi)).all(1))[0]
        if not len(ok):
            continue
        q, s, u, v, ro = L.at(p[ok])
        n = np.abs(q) < .05
        e, cr = np.zeros(len(q)), np.zeros(len(q))
        if n.any():
            e[n], cr[n] = grain(L, s[n], u[n], v[n], 0, fine)
        q = q - e
        k = np.full(len(q), 1.)
        better = q < d[ok]
        i = ok[better]; ID[i] = L.i; S[i] = np.stack([s, u, v], 1)[better]; CR[i] = cr[better]; RO[i] = ro[better]
        d[ok] = smin(d[ok], q, .045)
    if fine or full:        # 船蛆孔
        a, _, r = worley(p, .030, SEED + 40)
        c = noise(p, .22, SEED + 41)
        hole = (r > .72) * smoothstep(.13, .09, a) * smoothstep(.05, .3, c)
        d = d + .006 * hole
        if full:
            return d.reshape(sh), S, ID, CR, RO, hole
    return d.reshape(sh)


def build():
    from shore_rock import _biggest
    g = _biggest(from_sdf(field, (-1.36, -.10, -.42), (1.24, .62, .56), .0085, smooth=1))
    tick(f'高模 {g.tris}')
    l0 = decimate(g, 5600); l1 = decimate(l0, 1300); l2 = decimate(l1, 260)
    return unwrap_all([l0, l1, l2], (1, .45, .28), 70, .003)


def shade(P, N):
    t = np.zeros(len(P))
    for _ in range(5):
        t = np.clip(t - .8 * field(P + N * t[:, None], True), -.014, .014)
    Q = P + N * t[:, None]
    d, S, ID, cr, ro, hole = field(Q, True, True)
    m = gradient(lambda X: field(X, True), Q, .0011)
    g = np.stack([S[:, 0] * .05 + ID * 7.7, S[:, 1], S[:, 2]], 1)
    a, b, c = fbm(g, .045, 60, 3), fbm(g * [.8, 1, 1], .010, 61, 3), noise(g * [.6, 1, 1], .0030, 62)
    big = fbm(Q, .5, 63, 2)
    col = ramp(.5 + .55 * a + .35 * b + .25 * big, [(0, '#8a7f70'), (.3, '#a89d8c'), (.6, '#c4baa9'), (1, '#dcd4c5')])
    col = col * (1 + .10 * c + .07 * b)[:, None]
    e = 0
    for h in (.006, .018, .045):
        e = e + np.clip(field(Q + N * h) / h, 0, 1) / 3
    col = over(col, '#9b8464', .40 * smoothstep(.1, .7, fbm(Q, .16, 64, 3)))                 # 没晒透的暖色
    end = np.array([S[i, 0] for i in range(0)])
    Ls = np.array([l.L for l in LM])[ID]
    br = smoothstep(.05, .0, Ls - S[:, 0]) * smoothstep(1.0, .85, ro)                        # 断口的木芯
    col = over(col, '#a78a62', .65 * br); col = over(col, '#6b563c', .5 * br * smoothstep(-.1, .5, b))
    col = over(col, '#4a4035', .80 * smoothstep(.25, .9, cr)); col = over(col, '#2f2820', .9 * hole)
    col = over(col, '#5c5144', .55 * smoothstep(.62, .25, e))
    un = smoothstep(.10, -.02, Q[:, 1] + .02 * noise(Q, .08, 65))                            # 贴沙面：受潮发灰绿
    col = over(col, '#6d675a', .55 * un); col = over(col, '#cdbb96', .45 * un * smoothstep(-.1, .4, noise(Q, .012, 66)))
    col = over(col, '#55554a', .35 * smoothstep(.25, .8, fbm(Q, .10, 67, 3)) * smoothstep(.2, .6, a + .3))      # 霉斑
    return col, np.clip(.86 - .08 * b + .06 * un, 0, 1), m


if __name__ == '__main__':
    lods = [Part.of(g) for g in cached('driftwood_geo', build, build, field, grain, Limb, LIMBS, unwrap_all)]
    tick('形体')
    tex = cached('driftwood_tex', lambda: bake_field(lods, 1024, shade), shade, field, grain, Limb, LIMBS, bake_field)
    tick('贴图')
    va = vert_ao(lods[0], .35, 96); tr = cKDTree(lods[0].v)
    gr = lambda g: np.interp(g.v[:, 1], [-.04, .14], [.45, 1])
    tint = tints(lods, [np.clip((va if i == 0 else va[tr.query(g.v, 6)[1]].mean(1)) ** .8 * gr(g), .15, 1) for i, g in enumerate(lods)])
    check('driftwood', lods, tint); print('朝内', round(outward(lods[0])[0], 4))
    if 'look' in ARGS:
        stage('driftwood', [(lods[0], tint[0])], tex, views=((15, 16, 1.5), (195, 14, 1.5), (-55, 18, 3.4, (-1.0, .24, .05)), (40, 22, 4.2, (.35, .2, 0))), size=720, power=3.2)
    if 'lod' in ARGS:
        stage('driftwood_lod', [(lods[i], tint[i], (0, 0, i * 1.3)) for i in range(3)], tex, views=((10, 26, 1.2),), wh=(1400, 760), lens=60)
    if 'export' in ARGS:
        export('driftwood', lods, tex, tint, rig='static', length=2.2)
