"""黑鳍礁鲨（Carcharhinus melanopterus），全长 1.6 米。
比例（占全长 %）：眼 8，口 5.7–10，鳃裂 17–22.5，胸鳍起点 21，第一背鳍 30.5–40.5 高 10.5，腹鳍 47，第二背鳍与臀鳍 62，尾柄 74。
"""
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from _sharkkit import *

L = 1.60
u = L / 100         # 1% 全长
X0 = 44             # 重心在 44% 处

# ------------------------------------------------------------------ 身体轮廓（f 为距吻端 %）
top = prof([0, .5, 1, 2, 4, 7, 10, 14, 18, 23, 28, 33, 38, 45, 52, 60, 66, 70, 74, 78, 82, 86],
           [-.55, .72, 1.22, 1.95, 2.98, 4.05, 4.82, 5.65, 6.3, 6.9, 7.35, 7.5, 7.35, 6.7, 5.7, 4.35, 3.3, 2.65, 2.2, 3.8, 5.9, 7.9])
bot = prof([0, .5, 1, 2, 4, 6, 9, 12, 16, 21, 27, 33, 40, 47, 54, 60, 66, 70, 73.5, 75.5, 77.5, 80, 83, 86],
           [-.55, -1.6, -1.93, -2.32, -2.75, -3.08, -3.75, -4.55, -5.4, -6.15, -6.7, -6.9, -6.7, -6.05, -4.95, -3.85, -2.85, -2.3, -1.9, -1.6, -.1, 2.5, 5.4, 7.9])
wid = prof([0, .5, 1, 2, 4, 7, 10, 14, 20, 26, 32, 40, 48, 56, 64, 70, 74, 77, 80, 83, 86],
           [0, 1.95, 2.75, 3.75, 4.85, 5.65, 5.92, 6.0, 6.08, 6.1, 6.0, 5.5, 4.7, 3.6, 2.45, 1.75, 1.38, .98, .52, .20, .02])
mid = prof([0, 2, 5, 10, 20, 30, 45, 70, 74, 78, 82, 86], [-.55, -.65, -.65, -.55, -.35, -.1, .1, .2, .2, 1.9, 4.7, 7.9])
pu = prof([0, 3, 8, 16, 30, 60, 75, 86], [2.0, 2.05, 2.1, 2.05, 1.95, 2.0, 2.0, 2.0])
pl = prof([0, 2, 6, 11, 18, 30, 50, 75, 86], [2.2, 2.6, 2.7, 2.4, 2.25, 2.25, 2.1, 2.0, 2.0])

MW, MP = 4.6, 2.7        # 口角处半宽、弧线指数
mouth_f = lambda z: 5.7 + 4.4 * (np.minimum(np.abs(z), MW + .6) / MW) ** MP
GILLS = [(16.9, -3.75, .75, .32, .13), (18.45, -3.95, 1.05, .30, .10), (19.85, -3.80, 1.15, .27, .08), (21.0, -3.45, 1.10, .24, .03), (22.0, -2.95, .80, .20, -.02)]     # f, 下端, 上端, 弯度, 倾角
EYE = (8.1, 1.15, .94, .72)     # f, y, 半长轴, 半短轴


def world(q):
    q = np.asarray(q, float)
    return np.stack([(X0 - q[..., 0]) * u, q[..., 1] * u, q[..., 2] * u], -1)


def make_body():
    w, h = dims(RECT['body'])
    f = stations(w, [top, bot, wid], 86, 1, density=lambda f: 1 + 1.25 * smoothstep(27, 12, f) + .5 * smoothstep(12, 5, f))
    P = loft_tube(f, top(f), bot(f), wid(f), mid(f), pu(f), pl(f), h)
    T = Tube('body', world(P), RECT['body'], 0)
    F, Y, Z = X0 - T.P[..., 0] / u, T.P[..., 1] / u, T.P[..., 2] / u
    sg = np.sign(Z)
    az = np.abs(Z)
    under = smoothstep(.2, -.6, Y - mid(F))
    # 大形：眉脊、眼后浅窝、颌肌、鳃区鼓起、体侧肌肉
    d = .16 * gauss(F - 7.6, 2.2) * gauss(Y - 2.6, .8) - .16 * gauss(F - 11.6, 2) * gauss(Y - 1.0, 1.1)
    d += .22 * gauss(F - 11.8, 2.2) * gauss(Y + 2.6, 1.1) + .14 * gauss(F - 19.6, 3) * gauss(Y + 1.2, 2)
    d -= .03 * smoothstep(20, 30, F) * smoothstep(74, 62, F) * gauss(Y - mid(F) - .2, .45)
    d += .10 * fbm(T.P, .20 * L, 11, 3) * smoothstep(3, 12, F) + .035 * fbm(T.P, .05 * L, 12, 3) * smoothstep(3, 9, F)
    d -= .42 * gauss(F - 73.4, .55) * gauss(Z, .9)         # 尾柄上下的凹窝
    T.push(d * u)
    # 眼窝与眼睑
    T.eyes = []
    for s in (1, -1):
        i = np.argmin(np.where(sg == s, (F - EYE[0]) ** 2 + (Y - EYE[1] - .03 * s) ** 2, 1e9)); i = np.unravel_index(i, F.shape)
        c, n = T.P[i].copy(), T.N[i].copy()
        e1 = np.array([1, .04, 0]); e1 -= n * (e1 @ n); e1 /= np.linalg.norm(e1)
        e2 = np.cross(n, e1); e2 *= np.sign(e2[1])
        T.eyes.append((c, e1, e2, n, s))
        q = T.P - c
        a, b = (q @ e1) / (EYE[2] * u), (q @ e2) / (EYE[3] * u)
        r = np.where(sg == s, (np.abs(a) ** 1.85 + np.abs(b) ** 2.1 + .10 * np.abs(a) ** 6) ** .5, 9)
        r = np.where(np.abs(q @ n) < 3 * u, r, 9)
        ring = float(np.median((q @ n)[np.abs(r - 1.02) < .03]))
        lid = -.30 * smoothstep(1.05, .93, r) + .030 * gauss(r - 1.13, .12) + .085 * smoothstep(2.1, 1.1, r) * smoothstep(-.1, 1, b) - .03 * gauss(np.hypot(a + .1, b + 1.25), .55)
        T.eyes[-1] = (c + n * (ring - .035 * u), e1, e2, n, s)
        T.push(lid * u)
        T.ch.setdefault('eye', np.full(F.shape, 9.)); T.ch['eye'] = np.minimum(T.ch['eye'], r)
    # 口：底面的弧形开口，下颌略靠里
    m = (Y < mid(F) - 1) & (F < 13)
    T.lip = (F[m], Z[m], T.P[m], T.N[m])
    zz = np.minimum(az, MW)
    slope = 4.4 * MP / MW * (zz / MW) ** (MP - 1)
    dist = (F - mouth_f(Z)) / np.sqrt(1 + slope ** 2)
    k = np.clip(1 - (az / MW) ** 2, 0, 1)
    gap = .40 * k ** .55
    inz = smoothstep(MW + .05, MW - .25, az) * under
    cut = smoothstep(gap + .13, gap - .17, np.abs(dist)) * inz
    jaw = smoothstep(0, .5, dist) * np.exp(-np.maximum(dist - gap, 0) / 2.3) * smoothstep(MW + 1, MW - 1.2, az) * under
    lip = gauss(dist + gap + .32, .30) * inz
    lip2 = gauss(dist - gap - .30, .28) * inz
    T.push((-1.35 * cut - .34 * jaw + .09 * lip + .12 * lip2) * u)
    fold = gauss((F - 10.35) - .9 * (az - 4.55), .12) * bump01(az, 4.2, 4.45, 5.1, 5.6) * under      # 口角褶
    T.push(-.14 * fold * u)
    T.ch['mouth'], T.ch['mdist'], T.ch['fold'] = cut, np.where(under > .3, dist, 9), fold
    # 鼻孔：斜裂口加前鼻瓣
    nx, nz = F - 4.1, az - 2.95
    a = nz * .80 - nx * .60; b = nx * .80 + nz * .60 + .22 * a * a - .05     # a 朝外前方，b 朝后内方
    hw = .15 * np.clip(1 - (np.abs(a + .05) / .82) ** 2.2, 0, 1) ** .7 * (1 + .55 * a)
    slit = smoothstep(.07, -.07, np.abs(b) - hw) * (np.abs(a) < .9) * under
    flap = gauss(a + .18, .20) * gauss(b + .10, .15) * under              # 前鼻瓣搭在裂口中段
    slit = slit * (1 - .85 * flap)
    T.push((-.50 * slit + .12 * flap + .07 * gauss(np.hypot(a / 1.25, b) - .48, .2) * under) * u)
    T.ch['nose'] = slit
    # 鳃裂：前片后缘搭在后片上
    g, dg = np.zeros(F.shape), np.zeros(F.shape)
    for i, (fg, lo, hi, cu, ti) in enumerate(GILLS):
        m = (lo + hi) / 2
        for s in (1, -1):
            j = .06 * np.sin(i * 2.1 + s)
            xi = F - (fg + j - cu * ((Y - m) / 2.2) ** 2 - ti * (Y - m) + .09 * noise(T.P, .05 * L, 40 + i))
            e = smoothstep(lo, lo + .8, Y) * smoothstep(hi, hi - .8, Y) * (sg == s)
            dg += e * (.15 * np.exp(np.minimum(xi, 0) / .55) * smoothstep(.10, -.05, xi) - .36 * bump01(xi, -.04, .08, .16, .36) - .10 * np.exp(-np.maximum(xi, 0) / .5) * smoothstep(-.05, .1, xi))
            g = np.maximum(g, e * bump01(xi, -.06, .05, .16, .34))
    T.push(dg * u)
    T.ch['gill'] = g
    face = smoothstep(14, 9, F)
    T.w = 1 + 2.5 * face + 5 * smoothstep(2.2, 1.0, T.ch['eye']) + 3.5 * smoothstep(1.6, .4, np.abs(dist)) * inz + 3 * smoothstep(.02, .4, g) + 2 * smoothstep(1.2, .6, np.hypot(nx, nz)) * under
    return T


# ------------------------------------------------------------------ 鳍
def upright(name, le, te, thick, mat, rough_te=.0, seed=0, wave=.12, sm=.01, root=(0, 1), up=1):
    """直立鳍，控制点写体轴坐标 (f, y)。"""
    A, B = path([(-a, b) for a, b in le], sm), path([(-a, b) for a, b in te], sm)
    w, h = dims(RECT[name])
    def TE(r):
        q = B(r)
        if rough_te:
            j = noise(np.stack([q[:, 0], q[:, 1], np.full(len(r), seed * 3.1)], 1), 1.1, seed) + .6 * noise(np.stack([q[:, 0], q[:, 1], np.full(len(r), seed * 1.7)], 1), .42, seed + 1)
            q = q + np.array([rough_te, 0]) * (j * smoothstep(0, .15, r) * smoothstep(1, .9, r))[:, None]
        return q
    def cam(R, C, a, b):
        return wave * R ** 1.6 * np.sin(1.1 + seed + 2.2 * C) * (.3 + C) + .05 * noise(np.stack([a, b, 0 * a + seed], -1), 3.5, seed + 7) * R
    P, R, C = fin_tube(A, TE, thick, w, h, lambda a, b, n: np.stack([(X0 + a) * u, b * u, n * u], -1), edge=.035, camber=cam)
    T = Tube(name, P, RECT[name], mat, pole=(False, True), r=R, c=C)
    lo, hi = root
    y = np.clip((up * (P[..., 1] / u) - lo) / (hi - lo), 0, 1)
    T.rig[..., 1] = y ** 1.15 * (.55 + .45 * C)
    return T


def make_fins(body):
    out = []
    D1 = upright('d1', [(31.3, 5.0), (30.9, 6.8), (32.3, 9.0), (34.4, 11.4), (37.1, 14.1), (39.6, 16.2), (41.2, 17.2), (42.1, 17.45)],
                 [(40.2, 5.0), (41.0, 6.6), (43.0, 7.25), (45.3, 7.5), (45.5, 7.75), (43.9, 8.75), (42.3, 10.2), (41.5, 12.1), (41.25, 14.2), (41.6, 15.9), (42.15, 17.0), (42.1, 17.45)],
                 lambda r: .62 * (1 - r) ** .8 + .10, 3, rough_te=.10, seed=3, root=(7.4, 17.5))
    D2 = upright('d2', [(62.3, 1.8), (61.9, 3.9), (62.9, 5.0), (64.4, 6.5), (66.2, 7.7), (67.2, 8.15)],
                 [(66.2, 1.8), (66.9, 3.45), (68.6, 3.55), (70.3, 3.65), (70.0, 4.1), (68.2, 4.9), (67.0, 5.9), (66.8, 7.1), (67.2, 8.15)],
                 lambda r: .30 * (1 - r) ** .8 + .06, 3, rough_te=.06, seed=5, wave=.08, root=(4.0, 8.15))
    AN = upright('an', [(62.6, -1.6), (62.2, -3.4), (63.3, -4.8), (65.0, -6.3), (66.6, -7.5), (67.5, -8.0)],
                 [(66.6, -1.6), (67.3, -2.75), (69.2, -2.85), (71.0, -3.0), (70.6, -3.5), (68.4, -4.1), (67.0, -5.0), (66.8, -6.4), (67.5, -8.0)],
                 lambda r: .32 * (1 - r) ** .8 + .06, 4, rough_te=.06, seed=8, wave=.08, root=(3.5, 8.0), up=-1)
    # 尾鳍：下叶尖 → 上叶尖
    A = path([(-84.6, -11.6), (-81.9, -9.9), (-79.2, -7.3), (-76.8, -4.4), (-75.0, -2.0), (-74.3, .2), (-75.2, 2.4), (-78.6, 4.5), (-83.0, 7.1), (-88.0, 10.1), (-93.0, 13.1), (-96.8, 15.4), (-98.4, 16.6)], .008)
    B = path([(-84.6, -11.6), (-84.7, -9.9), (-83.9, -7.4), (-83.1, -4.4), (-82.9, -1.6), (-83.5, .8), (-85.2, 3.2), (-88.2, 6.3), (-91.4, 9.3), (-93.7, 11.3), (-94.25, 11.75), (-94.6, 11.45), (-96.4, 11.9), (-98.1, 13.2), (-98.9, 15.0), (-98.4, 16.6)], .0035)
    w, h = dims(RECT['tail'])
    def TE(r):
        q = B(r)
        z = np.zeros(len(r))
        j = noise(np.stack([q[:, 0], q[:, 1], z], 1), 1.2, 21) + .6 * noise(np.stack([q[:, 0], q[:, 1], z], 1), .45, 22)
        return q + np.array([.09, 0]) * (j * smoothstep(0, .08, r) * smoothstep(1, .92, r))[:, None]
    thick = curve([0, .06, .2, .33, .45, .7, 1], [.05, .22, .55, .8, .5, .3, .05])
    P, R, C = fin_tube(A, TE, thick, w, h, lambda a, b, n: np.stack([(X0 + a) * u, b * u, n * u], -1), edge=.035,
                       camber=lambda R, C, a, b: .10 * np.sin(a * .5 + 1) * C + .05 * noise(np.stack([a, b, 0 * a + 4], -1), 4, 9))
    TL = Tube('tail', P, RECT['tail'], 5, pole=(True, True), r=R, c=C)
    q = np.hypot(P[..., 0] / u - (X0 - 75), (P[..., 1] / u) * .9)
    TL.rig[..., 1] = np.clip((q - 2.5) / 23, 0, 1) ** 1.1 * (.7 + .3 * C)
    out += [D1, D2, AN, TL]
    # 胸鳍、腹鳍成对：鳍平面 (前后 a, 展向 b)
    for s in (1, -1):
        nm = 'pr' if s > 0 else 'pl'
        jit = .12 * s
        LE = path([(.4, -2.6), (.1, 0), (-1.2, 3.0), (-3.1, 6.2), (-5.7, 9.6), (-9.0, 13.0 + jit), (-11.6, 15.0 + jit), (-12.6, 15.6 + jit)], .012)
        TEc = path([(-4.6, -2.6), (-5.4, -.2), (-7.4, .55), (-9.3, 1.15), (-9.75, 1.9), (-9.35, 3.4), (-9.2, 6.0), (-9.7, 9.0), (-10.9, 12.3), (-12.1, 14.7 + jit), (-12.6, 15.6 + jit)], .006)
        w, h = dims(RECT[nm])
        def TE2(r, s=s, TEc=TEc):
            q = TEc(r); z = np.full(len(r), 5. * s)
            return q + np.array([.10, 0]) * ((noise(np.stack([q[:, 0], q[:, 1], z], 1), 1.3, 31) + .5 * noise(np.stack([q[:, 0], q[:, 1], z], 1), .45, 32)) * smoothstep(.05, .2, r) * smoothstep(1, .93, r))[:, None]
        dih, aoa = math.radians(24 + 1.5 * s), math.radians(9)
        A_ = np.array([math.cos(aoa), math.sin(aoa), 0]); B_ = np.array([0, -math.sin(dih), math.cos(dih)]); B_ -= A_ * (A_ @ B_); B_ /= np.linalg.norm(B_)
        N_ = np.cross(B_, A_)       # 朝上
        N_ *= np.sign(N_[1])
        O = np.array([(X0 - 21.6) * u, -4.35 * u, 5.35 * u])
        def place(a, b, n, s=s, O=O, A_=A_, B_=B_, N_=N_):
            bb = np.maximum(b, 0)
            p = O + (a * u)[..., None] * A_ + (b * u)[..., None] * B_ + ((n - .0065 * bb ** 2 + .0012 * bb ** 2 * np.maximum(-a - 6, 0) * .12) * u)[..., None] * N_
            p[..., 2] *= s
            return p
        P, R, C = fin_tube(LE, TE2, lambda r: .78 * (1 - r) ** .85 + .09, w, h, place, edge=.035, camber=lambda R, C, a, b: .10 * np.sin(math.pi * C) + .06 * noise(np.stack([a, b, 0 * a + 9 * s], -1), 3.5, 33) * R)
        T = Tube(nm, P, RECT[nm], 1 if s > 0 else 2, pole=(False, True), r=R, c=C, b=np.broadcast_to(0., R.shape))
        b = LE(np.linspace(0, 1, w + 1))[:, 1][:, None] * (1 - C) + TE2(np.linspace(0, 1, w + 1))[:, 1][:, None] * C
        T.ch['b'] = b
        T.rig[..., 1] = np.clip((b - .6) / 15, 0, 1) ** 1.15 * (.6 + .4 * C)
        out.append(T)
    for s in (1, -1):
        nm = 'vr' if s > 0 else 'vl'
        LE = path([(.3, -1.6), (0, 0), (-1.0, 1.7), (-2.6, 3.6), (-4.5, 5.2), (-5.5, 5.85)], .012)
        TEc = path([(-3.6, -1.6), (-4.4, -.1), (-6.0, .35), (-7.4, .7), (-7.5, 1.25), (-6.7, 2.2), (-5.9, 3.6), (-5.5, 5.0), (-5.5, 5.85)], .006)
        w, h = dims(RECT[nm])
        dih, aoa = math.radians(38 + 2 * s), math.radians(4)
        A_ = np.array([math.cos(aoa), math.sin(aoa), 0]); B_ = np.array([0, -math.sin(dih), math.cos(dih)]); B_ -= A_ * (A_ @ B_); B_ /= np.linalg.norm(B_)
        N_ = np.cross(B_, A_); N_ *= np.sign(N_[1])
        O = np.array([(X0 - 46.6) * u, -5.35 * u, 2.6 * u])
        def place(a, b, n, s=s, O=O, A_=A_, B_=B_, N_=N_):
            p = O + (a * u)[..., None] * A_ + (b * u)[..., None] * B_ + ((n - .012 * np.maximum(b, 0) ** 2) * u)[..., None] * N_
            p[..., 2] *= s
            return p
        P, R, C = fin_tube(LE, TEc, lambda r: .36 * (1 - r) ** .85 + .06, w, h, place, edge=.03)
        T = Tube(nm, P, RECT[nm], 6, pole=(False, True), r=R, c=C)
        rr = np.linspace(0, 1, w + 1)
        T.ch['b'] = LE(rr)[:, 1][:, None] * (1 - C) + TEc(rr)[:, 1][:, None] * C
        T.rig[..., 1] = np.clip((T.ch['b'] - .5) / 5.4, 0, 1) ** 1.15 * (.6 + .4 * C)
        out.append(T)
    return out


RECT = dict(body=(8, 8, 2032, 1080), tail=(8, 1104, 1096, 420), pr=(1120, 1104, 450, 420), pl=(1584, 1104, 450, 420),
             d1=(8, 1540, 400, 496), d2=(424, 1540, 170, 300), an=(608, 1540, 180, 300), vr=(800, 1540, 190, 280), vl=(1004, 1540, 190, 280),
             er=(1210, 1540, 200, 200), el=(1424, 1540, 200, 200), teeth=(1640, 1540, 64, 64))


# ------------------------------------------------------------------ 牙齿：开口里一排小三角
def make_teeth(body):
    lf, lz, lp, ln = body.lip
    tree = cKDTree(np.stack([lf, lz], 1))
    v, f, rng = [], [], np.random.default_rng(4)
    def tooth(z, edge, down, w, h, lean):
        sl = 4.4 * MP / MW * (abs(z) / MW) ** (MP - 1) * np.sign(z)
        gap = .40 * max(1 - (z / MW) ** 2, 0) ** .55
        fz = mouth_f(z) + edge * gap * math.sqrt(1 + sl * sl)
        i = tree.query([fz, z])[1]
        n = ln[i]                       # 朝外（朝下）
        tan = np.array([-sl, 0, 1.]) ; tan /= np.linalg.norm(tan); tan -= n * (tan @ n); tan /= np.linalg.norm(tan)
        out = np.cross(tan, n); out *= np.sign(out[0]) * -edge * -1       # 指向开口外侧
        base = lp[i] - n * (.62 if down else .80) * u + out * (.10 * u)
        tip = base + n * h * u - out * lean * u + tan * rng.normal(0, .05) * u
        k = len(v)
        v.extend([base - tan * w * u, base + out * .10 * u, base + tan * w * u, base - out * .12 * u, tip])
        for q in ((0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)):
            f.append([k + a for a in q])
    for i, z in enumerate(np.linspace(-3.75, 3.75, 25)):
        tooth(z + rng.normal(0, .04), -1, True, .185 * (1 - .25 * abs(z) / 4), .50 * (1 - .35 * abs(z) / 4) * rng.uniform(.85, 1.1), .10)
    for i, z in enumerate(np.linspace(-3.4, 3.4, 22)):
        tooth(z + rng.normal(0, .04), 1, False, .115, .46 * (1 - .35 * abs(z) / 4) * rng.uniform(.8, 1.1), .06)
    v, f = np.array(v), np.array(f)
    c = v[f].mean(1); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    ax = np.repeat(v.reshape(-1, 5, 3).mean(1), 4, 0)
    bad = ((c - ax) * fn).sum(1) < 0
    f[bad] = f[bad][:, ::-1]
    x0, y0, w, h = RECT['teeth']
    uv = np.zeros((len(f), 3, 2)); uv[...] = [(x0 + w / 2) / SZ, (y0 + h * .25) / SZ]
    uv[(f % 5) == 4] = [(x0 + w / 2) / SZ, (y0 + h * .85) / SZ]
    return Geo(v, f, uv, None, 10)


def build():
    body = make_body(); tick('身体')
    fins = make_fins(body); tick('鳍')
    ks = dict(d1=1.15, d2=.65, an=.6, tail=1.6, pr=1.25, pl=1.25, vr=.75, vl=.75)
    for T in fins:
        k0 = ks[T.name]
        rear = {'d1': (39.5, 42.0), 'd2': (65.6, 67.2), 'an': (66.0, 67.6), 'pr': (25.8, 27.8), 'pl': (25.8, 27.8), 'vr': (50, 51.4), 'vl': (50, 51.4), 'tail': (77, 88)}[T.name]
        # 鳍基后端圆角收小，留出游离的后角
        k = lambda p, k0=k0, r=rear: (k0 * (1 - .92 * smoothstep(r[0], r[1], X0 - p[:, 0] / u)) + .02) * u
        fuse(body, T, k)
    tick('圆角')
    F = X0 - body.P[..., 0] / u
    body.push(-np.minimum(.13, .35 * wid(F)) * u * smoothstep(75.6, 78.0, F))
    eyes = []
    for (c, e1, e2, n, s) in body.eyes:
        eyes.append(Eye('er' if s > 0 else 'el', c, e1, e2, n, EYE[2] * u, EYE[3] * u, .24 * u, RECT['er' if s > 0 else 'el'], 9, (0, 0, 9 / 255, 0), span=1.22))
    parts = [body, *fins, *eyes]
    hi = max(T.P[..., 0].max() for T in [body, *fins]); lo = min(T.P[..., 0].min() for T in [body, *fins])
    pid = dict(body=0, d1=3, d2=3, an=4, tail=5, pr=1, pl=2, vr=6, vl=6)
    for T in [body, *fins]:
        T.rig[..., 0] = (hi - T.P[..., 0]) / (hi - lo); T.rig[..., 2] = pid[T.name] / 255
    for e in eyes:
        e.rigv = np.array([(hi - e.c[0]) / (hi - lo), 0, 9 / 255, 0])
    return parts, (hi, lo)


def meshes(parts, span):
    """三级细节。"""
    hi, lo = span
    P = {T.name: T for T in parts}
    sh = float(np.interp(X0 * u - 24 * u, P['body'].P[::-1, 0, 0], np.linspace(1, 0, len(P['body'].P))))      # 头颈段多取样
    si = np.r_[np.linspace(0, sh, 360)[:-1], np.linspace(sh, 1, 190)]
    lod = [[], [], []]
    budget = dict(body=(14300, 3300, 620), tail=(2600, 640, 150), pr=(1900, 440, 90), pl=(1900, 440, 90), d1=(1600, 360, 80), d2=(620, 150, 32), an=(620, 150, 32), vr=(520, 120, 24), vl=(520, 120, 24))
    for T in parts:
        if isinstance(T, Eye):
            for k, (n, r) in enumerate(((24, 7), (12, 2), (0, 0))):
                if n: lod[k].append(T.geo(n, r))
            continue
        kw = dict(si=si, tj=np.linspace(0, 1, 301)[:-1]) if T.name == 'body' else dict(si=np.linspace(0, 1, 151), tj=np.linspace(0, 1, 121)[:-1])
        for k, g in enumerate(simplify(T, budget[T.name], blur=(1.5, 3, 5.5), maxl=(9 * u, 18 * u, 60 * u), **kw)):
            lod[k].append(g)
    t = make_teeth(P['body']); t.rig[:, 0] = (hi - t.v[:, 0]) / (hi - lo)
    lod[0].append(t)
    out = [njoin(*q) for q in lod]
    for g in out:           # 下颌编号：开口后方、铰点之前的底面
        F, Y, Z = X0 - g.v[:, 0] / u, g.v[:, 1] / u, np.abs(g.v[:, 2] / u)
        jaw = (np.round(g.rig[:, 2] * 255) == 0) & (F > mouth_f(Z) + .05) & (F < 12.4) & (Y < mid(F) - 1.2) & (Z < 5.2)
        g.rig[jaw, 2] = 7 / 255
        g.rig[:, 3] = 0
    return out


# ------------------------------------------------------------------ 皮肤
C = {k: rgb(v) for k, v in dict(ridge='#625b4e', back='#7f7665', flank='#9b907a', belly='#ebe8e0', black='#17171a', pale='#dcd6c8', gum='#a4776c', deep='#1a100f', gill='#3b2c28').items()}
yb = curve([0, 3, 6, 9, 13, 17, 21, 24, 28, 34, 42, 47, 50, 54, 58, 62, 68, 74, 90], [-1.3, -1.5, -1.9, -2.0, -2.5, -3.5, -4.9, -5.7, -5.5, -4.7, -4.2, -3.3, -1.9, -1.0, -.8, -1.1, -1.0, -.7, 10])
wedge_y = curve([26, 30, 36, 42, 47, 52], [-.25, -.45, -.85, -1.35, -1.9, -2.3])
wedge_h = curve([26, 29, 34, 40, 46, 52], [0, .18, .5, .85, 1.35, 2.2])
rng = np.random.default_rng(12)
SCARS = [(rng.uniform(16, 70), rng.uniform(-2.5, 6), rng.uniform(-.7, .7), rng.uniform(1.0, 3.2), rng.uniform(.018, .035), rng.choice([-1, 1]), rng.uniform(-.03, .03)) for _ in range(9)]


def skin(P, N, F, Y, Z):
    """躯干底色：反荫蔽、向前扫的白带、暗斑、细纹。"""
    n1, n2 = fbm(P, .09 * L, 51, 4), fbm(P, .022 * L, 52, 4)
    e = (.55 - .25 * smoothstep(20, 14, F)) * n1 + .22 * n2
    dark = smoothstep(-.75, .55, Y - yb(F) + e)
    wy, wh = wedge_y(F), wedge_h(F)
    w = smoothstep(1.25, .55, np.abs(Y - wy + .45 * e) / np.maximum(wh, 1e-3)) * smoothstep(27, 33, F) * smoothstep(53, 50, F) * (wh > .02)
    dark = dark * (1 - .93 * w)
    lift = np.clip((Y - yb(F)) / np.maximum(top(F) - yb(F), 1), 0, 1)
    b = ramp(np.clip(lift + .10 * n1 + .05 * n2, 0, 1), [(0, C['flank'] * 1.06), (.35, C['flank']), (.68, C['back']), (1, C['ridge'])])
    c = mix(C['belly'] * (1 + .03 * n2)[:, None], b, dark[:, None])
    n3 = fbm(P, .008 * L, 53, 3)
    c = c * (1 + .10 * n1 + .09 * n2 + .07 * n3)[:, None]
    c = c * grain(P)[:, None]
    fw, _, fi = worley(P, .011 * L, 54, 1.)
    c = c * (1 - .16 * smoothstep(.16, .05, fw) * (fi > .72) * dark)[:, None]          # 零星小斑
    # 肌节的浅影与侧线
    m = F + 1.1 * np.abs(Y - mid(F) - .3) + .25 * n1
    c = c * (1 + .012 * np.sin(m * tau / 1.35) * np.clip(.5 + n1, 0, 1) * smoothstep(24, 32, F) * smoothstep(75, 68, F) * dark)[:, None]
    c = c * (1 - .07 * gauss(Y - mid(F) - .35 - .1 * n1, .10) * smoothstep(20, 25, F) * smoothstep(76, 70, F))[:, None]
    return c, dark, n1, n2


def grain(P):
    """盾鳞：毫米级颗粒，顺着体轴略拉长。"""
    q = P * np.array([.35, 1, 1])
    return 1 + .060 * noise(q, .00095 * L, 56) + .050 * noise(q, .0021 * L, 57) + .035 * noise(P * np.array([.16, 1, 1]), .0034 * L, 58)


def scratches(F, Y, Z):
    s = np.zeros(F.shape)
    for f0, y0, a, l, w, side, cur in SCARS:
        du, dv = (F - f0) * math.cos(a) + (Y - y0) * math.sin(a), -(F - f0) * math.sin(a) + (Y - y0) * math.cos(a)
        m = (np.abs(du) < l) & (np.sign(Z) == side) & (np.abs(dv) < 1)
        s[m] = np.maximum(s[m], gauss(dv[m] - cur * du[m] ** 2, w) * smoothstep(l, l * .4, np.abs(du[m])))
    return s


def pores(P, F, Y):
    """吻部感觉孔的成片分布。"""
    return smoothstep(11, 7, F) * np.maximum(smoothstep(-.8, -1.8, Y), .6 * smoothstep(7, 3.5, F)) * smoothstep(-.05, .25, noise(P, .022 * L, 62))


def paint(T, d):
    P, N = d['P'], d['N']
    F, Y, Z = X0 - P[:, 0] / u, P[:, 1] / u, P[:, 2] / u
    if isinstance(T, Eye):
        a, b = d['a'], d['b']
        r = np.hypot(a, b)
        px, py = a * EYE[2], b * EYE[3]
        th = np.arctan2(py, px)
        q = np.stack([np.cos(th) * 2.2, np.sin(th) * 2.2, r * .9 + 3 * T.rect[0]], -1)
        iris = ramp(np.clip(r + .10 * fbm(q, .35, 3, 3), 0, 1.2), [(0, '#6d6853'), (.35, '#8d866c'), (.7, '#7f785f'), (.88, '#544e3f'), (1.0, '#24211d'), (1.2, '#171513')])
        iris = iris * (1 + .22 * fbm(q * [1, 1, .25], .16, 5, 3))[:, None]
        hw = .17 * np.clip(1 - (np.abs(py) / .62) ** 1.7, 0, 1)           # 竖直裂缝瞳孔
        pup = smoothstep(.03, -.02, np.abs(px) - hw) * (np.abs(py) < .60)
        c = mix(iris, rgb('#050506'), pup[:, None])
        c = c * (1 - .45 * smoothstep(.1, .95, b))[:, None]         # 上眼睑投下的暗
        c = mix(c, rgb('#15110e'), smoothstep(.93, 1.04, r)[:, None])
        return c, np.full(len(r), .07)
    c, dark, n1, n2 = skin(P, N, F, Y, Z)
    rough = .50 + .05 * n2
    if T.name == 'body':
        sc = scratches(F, Y, Z)
        c = mix(c, mix(C['belly'] * .8, C['pale'], dark[:, None]), (.24 * sc * np.clip(.6 + .8 * n2, 0, 1))[:, None])
        # 吻部的感觉孔
        w1, _, idv = worley(P, .0046 * L, 61, .95)
        zone = pores(P, F, Y) * (idv > .35)
        c = c * (1 - .42 * smoothstep(.17, .07, w1) * zone)[:, None]
        # 眼周、鳃、口、鼻
        c = mix(c, C['black'] * 1.6, (.62 * smoothstep(1.13, 1.01, d['eye']))[:, None])
        c = c * (1 - .10 * gauss(d['eye'] - 1.3, .3))[:, None]
        c = mix(c, C['gill'], (.96 * smoothstep(.12, .6, d['gill']))[:, None])
        c = c * (1 - .18 * smoothstep(.0, .3, d['gill']))[:, None]
        m, q = d['mouth'], d['mdist']
        c = mix(c, C['gum'], (smoothstep(.10, .42, m) * .9)[:, None])
        c = mix(c, C['deep'], smoothstep(.45, .85, m)[:, None])
        c = c * (1 - .12 * gauss(np.abs(q) - .75, .22) * (np.abs(q) < 3))[:, None]
        c = c * (1 - .35 * d['fold'])[:, None]
        c = mix(c, C['gill'] * .5, smoothstep(.12, .7, d['nose'])[:, None])
        # 眼窝底：远处一级没有眼球，画出瞳仁
        e = d['eye']
        c = np.where((e < .97)[:, None], mix(rgb('#6f6852'), rgb('#0a0908'), smoothstep(.62, .36, e)[:, None]), c)
        rough = np.where(m > .5, .3, rough) + .4 * smoothstep(.1, .5, d['gill'])
        return c, rough
    if T.name == 'teeth':
        return np.broadcast_to(C['belly'], (len(P), 3)), .25
    # 鳍：靠近身体处沿用躯干颜色，往外过渡到鳍色与黑尖
    r, cc = d['r'], d['c']
    own = smoothstep(.75, 1.9, d['lift']) if T.name not in ('vr', 'vl') else smoothstep(.4, 5.5, d['lift'] + .8 * n1)         # 0 用躯干颜色 → 1 用鳍色
    c0 = c
    ray = np.sin((F * .55 + .12 * n2 + Y * (.8 if T.name in ('d1', 'd2', 'an', 'tail') else 0) + (d['b'] if 'b' in d else 0) * .9) * tau / .30) * np.clip(.55 + n1, 0, 1)
    thin = smoothstep(.35, .8, cc)
    j = .45 * n1 + .22 * n2
    base = mix(C['back'], C['flank'], .22)
    w0 = lambda q: np.sin(q * 1.9 + 1) * .5 + np.sin(q * 3.7) * .3
    if T.name in ('d1', 'd2'):
        z0, z1, tip = (8.2, 11.2, 13.6) if T.name == 'd1' else (4.3, 5.4, 6.55)
        w = .5 if T.name == 'd1' else .28
        h = Y + (.16 if T.name == 'd1' else .10) * (F - (40 if T.name == 'd1' else 66)) + (.9 if T.name == 'd1' else .45) * j + .25 * w0(F)
        c = mix(c, base * (1 + .08 * n1 + .07 * n2)[:, None], np.ones(len(Y))[:, None])
        c = mix(c, C['pale'], (.80 * smoothstep(tip - 3.6 * w, tip - .5 * w, h))[:, None])
        blk = smoothstep(tip - .45 * w, tip + .55 * w, h)
    elif T.name == 'an':
        h = -Y + .10 * (F - 66) + .5 * j
        c = mix(c, C['pale'], (.7 * smoothstep(3.6, 5.6, -Y))[:, None])
        blk = smoothstep(6.25, 6.75, h)
    elif T.name == 'tail':
        up_ = smoothstep(-1.5, 1.5, Y - .2)
        c = mix(c, base * (1 + .08 * n1 + .07 * n2)[:, None], smoothstep(77, 82, F + .3 * np.abs(Y))[:, None])
        lowtip = -Y + .35 * (F - 82) + .9 * j + .2 * w0(F)
        c = mix(c, C['pale'], ((1 - up_) * .85 * smoothstep(3.4, 6.2, lowtip))[:, None])
        c = mix(c, C['pale'], (up_ * .55 * smoothstep(.40, .85, cc) * smoothstep(80, 86, F))[:, None])
        c = mix(c, C['pale'], (.75 * up_ * smoothstep(89.5, 92.5, F + .3 * j) * smoothstep(.12, .42, cc))[:, None])
        blk = np.maximum(smoothstep(6.55, 7.45, lowtip), up_ * smoothstep(.90, .955, cc + .02 * j) * smoothstep(82, 85, F))
        blk = np.maximum(blk, smoothstep(93.6, 94.4, F + .22 * (Y - 12) + .5 * j) * smoothstep(-.1, .55, cc * 2 + .3 * n2))
    else:
        lowside = N[:, 1] < 0
        pec = T.name in ('pr', 'pl')
        b = d['b']
        upc = mix(c, base * (1 + .08 * n1 + .07 * n2)[:, None], np.ones(len(b))[:, None])
        upc = upc * (1 - .10 * smoothstep(.2, .0, cc))[:, None]
        loc = C['belly'] * (.97 + .03 * n2)[:, None] * np.array([1, .99, .97])
        dn = smoothstep(.15, -.25, N[:, 1])
        c = mix(upc, loc, dn[:, None])
        t0 = (12.7 if pec else 4.55) - (.9 if pec else .3) * dn
        h = b + (.9 if pec else .45) * j + (.22 if pec else .1) * (cc - .5) * 4 + (.25 if pec else .1) * w0(F)
        c = mix(c, C['pale'], (.5 * smoothstep(t0 - (2.2 if pec else .9), t0 - .2, h))[:, None])
        blk = smoothstep(t0 - (.4 if pec else .2), t0 + (.5 if pec else .3), h)
        edge = smoothstep(.93, .985, cc + .015 * j) * smoothstep(.45, .9, b / t0) * (.75 if pec else .5)
        blk = np.maximum(blk, edge)
    c = mix(c0, c, own[:, None])
    c = mix(c, C['black'] * (1 + .5 * smoothstep(.1, 0, cc) + .25 * n2)[:, None], (np.clip(blk, 0, 1) * .97)[:, None])
    c = c * (1 + .016 * ray * thin * (1 - .5 * blk))[:, None]
    return c, rough


def micro(T, d):
    if isinstance(T, Eye):
        return np.zeros(len(d['P']))
    P = d['P']
    F, Y, Z = X0 - P[:, 0] / u, P[:, 1] / u, P[:, 2] / u
    q = P * np.array([.35, 1, 1])
    h = .000030 * noise(q, .0014 * L, 71) + .000030 * noise(q, .0030 * L, 73) + .00005 * fbm(P, .014 * L, 72, 3)
    if T.name == 'body':
        h -= .00010 * scratches(F, Y, Z)
        w1, _, idv = worley(P, .0046 * L, 61, .95)
        h -= .00010 * smoothstep(.2, .05, w1) * pores(P, F, Y) * (idv > .35)
        m = F + 1.1 * np.abs(Y - mid(F) - .3) + .25 * fbm(P, .09 * L, 51, 4)
        h += .00004 * np.sin(m * tau / 1.35) * np.clip(.5 + fbm(P, .09 * L, 55, 2), 0, 1) * smoothstep(24, 32, F) * smoothstep(75, 68, F)
        # 鳃后与颈侧细皱
        h += .00012 * np.sin((F + .5 * noise(P, .03 * L, 77)) * tau / .55) * np.clip(noise(P, .02 * L, 78) + .4, 0, 1) * bump01(F, 14, 16.5, 23, 26) * bump01(Y, -4.6, -3, .6, 1.8)
    elif 'c' in d:
        k = (F * .55 + Y * (.8 if T.name in ('d1', 'd2', 'an', 'tail') else 0) + (d['b'] if 'b' in d else 0) * .9)
        h += .000035 * np.sin(k * tau / .30) * smoothstep(.35, .8, d['c'])
    return h


class Patch(Eye):
    """一小块纯色贴图（牙）。"""


head = ((X0 - 9) * u, -.5 * u, 0)
SETS = dict(
    all=dict(views=((0, 0), (0, 89.9), (0, -89.9), (35, 18)), size=(1100, 520)),
    head=dict(views=((0, 2, 4.6, head), (90, 0, 6, head), (50, -28, 4.6, head), (0, -89, 4.6, head)), size=(900, 640)),
    side=dict(views=((0, 0, 1.02),), size=(1800, 760), ortho=True),
    eye=dict(views=((20, 6, 16, ((X0 - 8.2) * u, 1 * u, 5 * u)), (60, -30, 9, ((X0 - 6) * u, -2.5 * u, 0))), size=(900, 640)),
    fins=dict(views=((20, 12, 3.4, ((X0 - 38) * u, 11 * u, 0)), (0, 0, 2.9, ((X0 - 86) * u, 3 * u, 0)), (25, 40, 2.6, ((X0 - 28) * u, -3 * u, 10 * u)), (20, -45, 2.4, ((X0 - 30) * u, -6 * u, 8 * u))), size=(900, 640)),
    near=dict(views=((32, 4, 6.5, ((X0 - 10) * u, 0, 2 * u)), (68, -12, 5.5, ((X0 - 8) * u, -1 * u, 0))), size=(1000, 760)),
    skin=dict(views=((10, 10, 9, ((X0 - 22) * u, 1 * u, 6 * u)), (-15, 5, 7, ((X0 - 48) * u, 0, 4 * u))), size=(1000, 760)),
    swim=dict(views=((52, 8), (140, 14), (215, -10), (-20, -24)), size=(1100, 620)))


def main():
    if VIEW:
        lods, tex, doc = load_model('reefshark')
        return review('reefshark', lods, tex, SETS, SHOTS or ['all', 'head'])
    parts, span = build(); tick('高模')
    if CLAY:
        g = clay_mesh(parts, 1)
        for k in SHOTS or ['all', 'head']:
            shoot('reefshark_clay_' + k, g, None, **SETS[k])
        return
    lods = meshes(parts, span); tick('减面')
    patch = Eye('teeth', (0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1), 1, 1, .1, RECT['teeth'], 10, (0, 0, 0, 0))
    pt = lambda T, d: (ramp(d['t'], [(0, '#c9b9a4'), (.3, '#e9e3d5'), (1, '#f6f4ee')]), .22) if T is patch else paint(T, d)
    mi = lambda T, d: np.zeros(len(d['P'])) if T is patch else micro(T, d)
    tex = bake_atlas(parts + [patch], lods[0], 1024 if FAST else SZ, pt, mi, nres=1024); tick('贴图')
    audit('reefshark', lods)
    if EXPORT:
        hi, lo = span
        J = lambda f, y, z: [round((X0 - f) * u, 4), round(y * u, 4), round(z * u, 4)]
        export('reefshark', lods, tex, rig='fish', length=L, nose=round(hi, 4), tail=round(lo, 4), speed=1.0,
               joints={'1': J(23.5, -4.6, 5.6), '2': J(23.5, -4.6, -5.6), '5': J(74, 0, 0), '7': J(12.2, -1.6, 0)})
    review('reefshark', lods, tex, SETS, SHOTS)
    tick('完')


if __name__ == '__main__':
    main()
