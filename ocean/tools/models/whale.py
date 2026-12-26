"""座头鲸（Megaptera novaeangliae），全长 13 米（吻端到尾叶凹口）。
比例（占全长 %）：呼吸孔 18，眼 21，胸鳍起点 29 长 32，背鳍 58–68 低矮骑在隆起上，尾叶展 31.5，喉腹褶从颏到脐 54。
"""
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from _cetkit import *

L = 13.0
u = L / 100
X0 = 40
RECT = dict(body=(8, 8, 2032, 1000), fluke=(8, 1024, 1180, 470), pr=(8, 1510, 1400, 260), pl=(8, 1786, 1400, 254), d1=(1204, 1024, 420, 300),
            er=(1640, 1024, 128, 128), el=(1784, 1024, 128, 128))

top = prof([0, .4, 1, 2, 4, 7, 10, 13.5, 16.5, 18.5, 20.5, 23, 28, 34, 40, 46, 52, 58, 63, 68, 74, 80, 86, 91, 95, 98],
           [-2.7, -1.55, -.95, -.35, .40, 1.20, 2.05, 3.15, 4.35, 4.85, 4.95, 5.4, 6.9, 8.35, 9.15, 9.25, 8.75, 7.85, 7.0, 5.95, 4.8, 3.9, 3.15, 2.35, 1.3, .05], sm=.006)
bot = prof([0, .4, 1, 2, 4, 7, 10, 14, 18, 24, 30, 36, 42, 48, 55, 62, 70, 78, 85, 90, 94.5, 98],
           [-2.7, -3.75, -4.35, -5.05, -6.0, -7.1, -8.0, -9.05, -9.9, -10.8, -11.2, -11.0, -10.35, -9.45, -8.1, -6.6, -5.1, -4.0, -3.2, -2.5, -1.4, -.05], sm=.006)
wid = prof([0, .4, 1, 2, 4, 7, 10, 14, 18, 23, 30, 36, 42, 50, 58, 66, 74, 82, 88, 92, 95, 98],
           [0, 1.65, 2.55, 3.55, 4.9, 6.2, 7.1, 8.0, 8.65, 9.25, 9.85, 9.95, 9.55, 8.3, 6.45, 4.7, 3.3, 2.4, 1.9, 1.5, .95, .05], sm=.006)
mid = prof([0, 4, 10, 20, 35, 50, 70, 85, 98], [-2.7, -2.9, -2.6, -2.1, -1.3, -.4, .3, .1, 0])
pu = prof([0, 5, 14, 24, 40, 60, 78, 90, 98], [2.1, 2.3, 2.25, 2.05, 2.0, 1.85, 1.6, 1.6, 1.8])
pl = prof([0, 5, 14, 24, 40, 60, 78, 90, 98], [2.2, 2.25, 2.2, 2.15, 2.1, 1.95, 1.65, 1.6, 1.8])
ym = prof([0, 1.5, 4, 8, 11.5, 14.5, 16.8, 18.6, 20.0, 21.2, 22.2], [-2.05, -2.05, -1.80, -1.20, -.75, -.90, -1.70, -2.95, -4.10, -4.85, -5.2], root=False, sm=.012)
EYE = (20.9, -2.35, .44, .31)
NG = 27                     # 半周折算的褶数
rng = np.random.default_rng(33)


def world(q):
    q = np.asarray(q, float)
    return np.stack([(X0 - q[..., 0]) * u, q[..., 1] * u, q[..., 2] * u], -1)


def tubercles(T, F, Y, Z):
    """头部的瘤：中脊一列、上颌两侧各一列半、下颌唇下一列。每个瘤大小不一。"""
    az, sg = np.abs(Z), np.sign(Z)
    want = [(f, None, rng.normal(0, .12), 0) for f in (2.7, 4.7, 6.9, 8.8, 11.0, 13.1, 15.0)]
    for s in (1, -1):
        for f in (1.5, 2.9, 4.5, 6.2, 8.0, 9.7, 11.6, 13.4, 15.3):
            want.append((f + rng.normal(0, .18), 1.15 + rng.normal(0, .14), None, s))
        for f in (4.0, 7.2, 10.4, 13.0):
            want.append((f + rng.normal(0, .35), 2.35 + rng.normal(0, .18), None, s))
        for f in (1.1, 2.6, 4.4, 6.3, 8.4, 10.6, 12.7, 14.9, 16.9):
            want.append((f + rng.normal(0, .2), -1.55 + rng.normal(0, .16), None, s))
        for f in (2.2, 5.6, 9.3):
            want.append((f + rng.normal(0, .3), -2.75 + rng.normal(0, .2), None, s))
    out = []
    for f, dy, z, s in want:
        if dy is None:
            c = (F - f) ** 2 + (Z - z) ** 2 + np.where(Y > mid(F), 0, 1e3)
        else:
            c = (F - f) ** 2 + (Y - ym(f) - dy) ** 2 + np.where(sg == s, 0, 1e3)
        i = np.unravel_index(np.argmin(c), c.shape)
        out.append((i, rng.uniform(.36, .56), rng.uniform(.26, .42)))
    return out


def make_body():
    w, h = dims(RECT['body'])
    f = stations(w, [top, bot, wid], 98, 1, density=lambda f: 1 + .9 * smoothstep(26, 18, f) + 1.6 * gauss(f - EYE[0], 1.4))
    P = loft_tube(f, top(f), bot(f), wid(f), mid(f), pu(f), pl(f), h, density=lambda q: 1 + .55 * gauss(q - .42, .12) + 1.0 * gauss(q - 1, .05))
    T = Tube('body', world(P), RECT['body'], 0)
    t = np.linspace(0, 1, h + 1)[None, :]
    tt = np.minimum(t, 1 - t) * np.ones((len(f), 1))            # 0 腹中线 → .5 背中线
    F, Y, Z = X0 - T.P[..., 0] / u, T.P[..., 1] / u, T.P[..., 2] / u
    az, sg = np.abs(Z), np.sign(Z)
    d = .10 * fbm(T.P, .15 * L, 11, 3) * smoothstep(4, 20, F)
    # 上颌比下唇窄一圈：口线以上往里收，下唇像簸箕沿一样托在外面
    m = F < 23
    dist = Y - ym(F)
    end = smoothstep(22.0, 20.4, F)
    slope = np.sqrt(1 + ((ym(F + .05) - ym(F - .05)) / .1) ** 2)
    dist = dist / slope
    n_up = smoothstep(-.1, .7, dist) * np.exp(-np.maximum(Y - ym(F), 0) / 3.6)
    d -= n_up * (.35 * smoothstep(.1, 1.2, F) + .85 * smoothstep(.8, 7, F)) * smoothstep(21.5, 12.5, F + .25 * np.maximum(Y - ym(F), 0)) * smoothstep(0, 1.6, az)
    lip = gauss(dist + .42, .42) * m * end * smoothstep(.1, 1.5, F)
    d += .30 * lip - .12 * gauss(dist + 1.25, .45) * m * end * smoothstep(1, 4, F)
    T.push(d * u)
    F, Y, Z = X0 - T.P[..., 0] / u, T.P[..., 1] / u, T.P[..., 2] / u
    az = np.abs(Z); dist = (Y - ym(F)) / slope
    cut = smoothstep(.22, .02, np.abs(dist - .06)) * end * m
    d = -.42 * cut
    # 上颌中脊与呼吸孔：前方一道挡水脊，后面两条外八字裂缝
    up = Y > mid(F) + 1
    d += .20 * gauss(Z, .85) * bump01(F, 1.5, 5, 12.5, 16.5) * up
    d += (.62 * gauss(np.hypot((F - 17.0) / 1.5, Z / 1.35), 1) + .30 * gauss(np.hypot((F - 19.6) / 1.4, Z / 1.1), 1)) * up
    zc = .40 + .19 * (F - 17.2) + .05 * np.sin((F - 17.2) * 2.2)
    slit = np.abs(az - zc)
    lens = np.sqrt(np.clip(1 - ((F - 18.25) / 1.05) ** 2, 0, 1))
    hole = smoothstep(.27, .04, slit + .16 * (1 - lens)) * (np.abs(F - 18.25) < 1.05) * up
    d += (-.40 * hole + .17 * gauss(az - zc - .42, .30) * gauss(F - 18.25, 1.1) + .10 * gauss(Z, .22) * gauss(F - 17.9, .9)) * up
    # 眼窝四周的隆起与口角的褶
    q = np.hypot((F - EYE[0]) / 1.9, (Y - EYE[1]) / 1.25)
    d += .30 * gauss(q, .95) * (az > 3)
    d -= .14 * gauss((Y + 4.9) + .9 * (F - 21.6), .20) * bump01(F, 20.8, 21.4, 22.6, 24) * (az > 3)
    # 背鳍之后脊上的一串骨节、体侧肌肉分界
    kn = sum(a * gauss(np.hypot((F - f0) / .95, Z / .75), 1) for f0, a in ((71.2, .20), (74.0, .30), (76.7, .24), (79.6, .30), (82.3, .22), (85.0, .18), (87.4, .12)))
    d += kn * (Y > mid(F))
    d += (.26 * gauss(Y - 2.4, 1.5) + .22 * gauss(Y + 2.0, 1.4) - .22 * gauss(Y - .2, .8)) * bump01(F, 60, 72, 86, 93)
    b = smoothstep(1.0, .3, az) * (Y < mid(F))
    d -= b * (.22 * gauss(np.hypot((F - 55.5) / 1.3, az), .4) + .34 * gauss(az, .13) * bump01(F, 68.5, 69.5, 73, 74.5) + .30 * gauss(np.hypot((F - 77) / 1.8, az), .22))
    d += b * .14 * gauss(az - .42, .26) * bump01(F, 67.5, 69.5, 73.5, 75)
    T.push(d * u)
    F, Y, Z = X0 - T.P[..., 0] / u, T.P[..., 1] / u, T.P[..., 2] / u
    tb = np.zeros(F.shape); d = np.zeros(F.shape)
    T.knobs = []
    for i, r, a in tubercles(T, F, Y, Z):
        c = T.P[i]
        q = np.linalg.norm(T.P - c, axis=-1) / (r * u)
        k = np.exp(-np.minimum(q, 4) ** 2.6)
        d += a * k - .05 * gauss(q, .16); tb = np.maximum(tb, k)
        T.knobs.append((c + T.N[i] * a * u * .7, r))
    T.push(d * u)
    T.eyes = []
    F, Y, Z = X0 - T.P[..., 0] / u, T.P[..., 1] / u, T.P[..., 2] / u
    for s in (1, -1):
        dd = np.where(np.sign(Z) == s, (F - EYE[0]) ** 2 + (Y - EYE[1]) ** 2, 1e9)
        i = np.unravel_index(np.argmin(dd), dd.shape)
        T.eyes.append(lid_socket(T, i, u, EYE[2], EYE[3], s, fwd=(1, -.12, 0), depth=.24, rim=.07, fold=.085, bulge=.16, sink=.05, seed=s))
    # 喉腹褶：一条褶一个编号，各在不同位置收尾，偶有并合
    nx = np.stack([F / 14, tt * 9, 0 * F + 3 * np.sign(Z)], -1)
    g = tt * NG * 2 + .30 * noise(nx, 1, 5) + .10 * noise(nx, .3, 6)
    k = np.floor(g); fr = np.abs(g - k - .5) * 2                  # 0 褶背，1 沟底
    side = np.where(Z >= 0, 0, 40)
    tab = rng.uniform(-1, 1, 200)
    kk = (k.astype(int) + side) % 200
    lim = np.interp(F, [0, 3, 8, 14, 20, 26, 32, 40, 48, 56], [.10, .150, .172, .182, .190, .215, .225, .20, .15, .08])
    fend = 54.5 - 34 * np.maximum(tt - .03, 0) - 0 * F + 2.6 * tab[kk] - 26 * np.maximum(tt - .15, 0)
    f0 = 1.8 + 2.4 * np.abs(tab[(kk + 71) % 200]) + 30 * np.maximum(tt - .165, 0)
    on = smoothstep(lim + .012, lim - .008, tt) * smoothstep(fend + 1.6, fend - 1.4, F) * smoothstep(f0, f0 + 1.4, F) * (.35 + .65 * smoothstep(3, 11, F))
    groove = smoothstep(.60, .97, fr) * on
    T.ch.update(gid=g, groove=groove, pleat=on * (1 - fr), mouth=cut, mdist=np.where(m, dist, 99) * 1., hole=hole, tub=tb, tt=tt)
    T.fine = (-.24 * groove + .05 * on * (1 - fr ** 2)) * u        # 留到减面之后再压上去，由法线贴图表现
    T.w = 1 + 1.8 * smoothstep(23, 17, F) + 5 * smoothstep(2.6, 1.0, T.ch['eye']) + 2.4 * smoothstep(.9, .2, np.abs(dist)) * end * m + 3.0 * tb + 5 * smoothstep(.02, .5, hole)
    T.w *= 1 - .45 * smoothstep(.18, .1, tt) * smoothstep(6, 12, F)
    return T


# ------------------------------------------------------------------ 尾叶
_z = np.linspace(-17, 17, 6001)
_r = np.random.default_rng(8)
_jag = np.zeros(6001)
for c in np.cumsum(_r.uniform(.30, 1.15, 60)) - 17:                 # 后缘的缺刻：间距、深浅都不同
    _jag += _r.uniform(.10, .55) ** 1.3 * np.exp(-np.abs((_z - c) / _r.uniform(.10, .30)) ** 1.4)
_jag += .16 * noise(np.stack([_z, 0 * _z, 0 * _z], -1), 1.6, 3)
zLE = sym([0, 1.2, 3, 6, 9, 11.8, 14.0, 15.8], [88.3, 89.7, 91.2, 93.2, 95.3, 97.7, 100.3, 103.0], .012)
zTE0 = sym([0, 1.2, 3, 5.5, 8, 10.5, 12.8, 14.6, 15.8], [100.0, 100.35, 100.95, 101.15, 100.95, 101.05, 101.85, 102.9, 103.9], .012)
zTE = lambda z: zTE0(z) - 2.3 * np.exp(-(np.abs(z) / .75) ** 1.2)
JAG = lambda z: np.interp(z, _z, _jag) * smoothstep(15.6, 13.5, np.abs(z)) * smoothstep(.3, 1.5, np.abs(z))
zTH = sym([0, 2, 4, 8, 12, 15.8], [1.45, 1.25, .95, .55, .30, .10], .015)


# ------------------------------------------------------------------ 胸鳍：长 32，前缘十来个瘤突，第一、第四个最大
KNOB = [(3.4, .95, 1.10), (6.6, .55, .85), (9.4, .50, .80), (12.6, .85, 1.0), (15.6, .45, .75), (18.2, .50, .75), (20.7, .38, .65), (23.0, .42, .62), (25.2, .34, .55), (27.1, .32, .50), (28.8, .28, .42), (30.2, .22, .36)]


def flipper(name, side):
    rect = RECT[name]
    rg = np.random.default_rng(5 + side)
    kn = [(b + rg.normal(0, .22), a * rg.uniform(.85, 1.15), w) for b, a, w in KNOB]
    te = [(b, a, w) for b, a, w in zip(np.cumsum(rg.uniform(1.6, 3.0, 13)) + 2.5, rg.uniform(.12, .42, 13), rg.uniform(.35, .7, 13))]
    A = path([(-.3, -3.2), (0, 0), (.25, 3.5), (.3, 8), (.1, 13), (-.35, 18), (-1.0, 23), (-2.0, 27.5), (-3.2, 30.8), (-4.4, 32.4 + .3 * side)], .015)
    B = path([(-6.0, -3.2), (-6.6, 0), (-7.35, 3.5), (-7.6, 7), (-7.3, 11), (-6.9, 15), (-6.6, 19), (-6.4, 23), (-6.2, 27), (-5.8, 30.2), (-5.1, 32.0), (-4.4, 32.4 + .3 * side)], .010)
    ph = math.radians(33 + 2 * side)
    R_ = np.array([[math.cos(ph), math.sin(ph)], [-math.sin(ph), math.cos(ph)]])
    def LE(r):
        return A(r) @ R_
    def TE(r):
        return B(r) @ R_
    w, h = dims(rect)
    di, ao = math.radians(24 + 2 * side), math.radians(9)
    A_ = np.array([math.cos(ao), math.sin(ao), 0]); B_ = np.array([0, -math.sin(di), math.cos(di)])
    B_ -= A_ * (A_ @ B_); B_ /= np.linalg.norm(B_)
    N_ = np.cross(B_, A_); N_ *= np.sign(N_[1])
    O = np.array([(X0 - 28.6) * u, -5.2 * u, 7.7 * u])
    def place(a, b, n):
        bb = np.maximum(b, 0)
        off = n - .0042 * bb ** 2 + .0009 * bb ** 2 * np.sin(bb * .22 + side) - .012 * bb * (a + .6 * b)
        p = O + (a * u)[..., None] * A_ + (b * u)[..., None] * B_ + (off * u)[..., None] * N_
        p[..., 2] *= side
        return p
    cam = lambda R, C, a, b: .16 * np.sin(math.pi * C) + .10 * noise(np.stack([a, b, 0 * a + 9 * side], -1), 5, 33) * R
    thick = curve([0, .1, .3, .6, .85, 1], [1.55, 1.42, 1.12, .78, .42, .10])
    P, R, C = fin_tube(LE, TE, thick, w, h, place, edge=.05, camber=cam)
    rr = np.linspace(0, 1, w + 1)
    sp = A(rr)[:, 1][:, None] * (1 - C) + B(rr)[:, 1][:, None] * C
    ch = np.linalg.norm(B(rr) - A(rr), axis=1)[:, None]
    ea = (math.cos(ph) * A_ + math.sin(ph) * B_) * np.array([1, 1, side])
    front = sum(a * np.exp(-np.abs((sp - b) / w_) ** 2.2) for b, a, w_ in kn) * np.exp(-(C * ch / 1.25) ** 2)
    back = sum(a * np.exp(-np.abs((sp - b) / w_) ** 1.6) for b, a, w_ in te) * np.exp(-((1 - C) * ch / .8) ** 2)
    P = P + ((front + back) * smoothstep(1, .95, R) * u)[..., None] * ea        # 瘤突与后缘缺刻只动边缘
    T = Tube(name, P, rect, 1 if side > 0 else 2, pole=(False, True), r=R, c=C)
    T.ch['b'] = sp
    k = sum(a * np.exp(-np.abs((sp - b) / (w_ * 1.05)) ** 2.2) for b, a, w_ in kn)
    T.push(.34 * k * gauss(C, .13) * smoothstep(1, .95, R) * u)
    T.ch['knob'] = k * gauss(C, .16)
    T.tips = [T.P[np.argmin(np.abs(A(rr)[:, 1] - b)), h // 2] for b, a, w_ in kn]
    return T


def make_fins():
    fl = fluke(RECT['fluke'], X0, u, 15.8, zLE, zTE, zTH, sym([0, 5, 10, 15.8], [0, .05, -.12, -.75]), edge=.04, jag=JAG, wave=lambda F, Z, c: .22 * noise(np.stack([F, Z, 0 * F], -1), 7, 4) * c)
    d1 = upright('d1', RECT['d1'], [(56.5, 5.6), (57.8, 7.9), (60.2, 8.8), (62.8, 9.7), (65.0, 10.45), (66.5, 10.6), (67.3, 10.25)],
                 [(71.0, 4.6), (70.2, 6.2), (68.6, 7.2), (67.4, 7.9), (66.9, 8.7), (67.0, 9.6), (67.3, 10.25)],
                 lambda r: 1.35 * (1 - r) ** .9 + .14, 3, X0, u, (8, 10.5), ragged=.10, seed=4, wave=.05, edge=.05)
    return [d1, fl, flipper('pr', 1), flipper('pl', -1)]


def build():
    body = make_body(); tick('身体')
    d1, fl, pr, pl_ = fins = make_fins()
    fuse(body, d1, lambda p: (2.3 * (1 - .5 * smoothstep(66, 71, X0 - p[:, 0] / u)) + .05) * u, eps=.004, step=1)
    fuse(body, fl, lambda p: (2.2 - 1.2 * smoothstep(1.5, 5, np.abs(p[:, 2]) / u)) * u, eps=.004)
    for T in (pr, pl_):
        fuse(body, T, lambda p: (2.6 * (1 - .75 * smoothstep(35, 39, X0 - p[:, 0] / u)) + .05) * u, eps=.004)
    q = np.concatenate([T.P[T.ch['b'] > 1.8] for T in (pr, pl_)])                # 腹褶到胸鳍根部时收平
    dq = cKDTree(q).query(body.P.reshape(-1, 3), distance_upper_bound=4 * u, workers=-1)[0].reshape(body.P.shape[:2])
    ease = smoothstep(.25, 2.0, np.minimum(dq / u, 9))
    body.fine = body.fine * ease; body.ch['groove'] *= ease; body.ch['pleat'] *= ease
    tick('圆角')
    F = X0 - body.P[..., 0] / u
    body.push(-np.minimum(.14, .3 * wid(F)) * u * smoothstep(96, 97.5, F))
    eyes = [Eye('er' if s > 0 else 'el', c, e1, e2, n, EYE[2] * u, EYE[3] * u, .17 * u, RECT['er' if s > 0 else 'el'], 9, (0, 0, 9 / 255, 0), span=1.25) for c, e1, e2, n, s in body.eyes]
    tubes = [body, *fins]
    hi = max(T.P[..., 0].max() for T in tubes); lo = min(T.P[..., 0].min() for T in tubes)
    pid = dict(body=0, d1=3, fluke=5, pr=1, pl=2)
    for T in tubes:
        T.rig[..., 0] = (hi - T.P[..., 0]) / (hi - lo); T.rig[..., 2] = pid[T.name] / 255
    fl.rig[..., 1] = np.clip((np.abs(fl.ch['zz']) - 1.8) / 14, 0, 1) ** 1.15 * (.65 + .35 * fl.ch['c'])
    d1.rig[..., 1] = 0
    for T in (pr, pl_):
        T.rig[..., 1] = np.clip((T.ch['b'] - 2.6) / 29.6, 0, 1) ** 1.1 * (.85 + .15 * T.ch['c'])
    for e in eyes:
        e.rigv = np.array([(hi - e.c[0]) / (hi - lo), 0, 9 / 255, 0])
    barnacles(body, pr, pl_, fl)
    if CLAY:
        body.push(body.fine)
    return tubes + eyes, (hi, lo)


BARN = {}


def barnacles(body, pr, pl_, fl):
    """藤壶成簇：颏、唇、喉褶前端、胸鳍瘤突、尾叶梢。"""
    rg = np.random.default_rng(77)
    F, Y, Z = X0 - body.P[..., 0] / u, body.P[..., 1] / u, body.P[..., 2] / u
    pts = []
    def cluster(T, c, n, spread, r=(.09, .27)):
        n = int(n * 1.6)
        q = T.P.reshape(-1, 3)
        near = np.nonzero(np.linalg.norm(q - c, axis=1) < spread * 2.2 * u)[0]
        if not len(near): return
        p = np.exp(-(np.linalg.norm(q[near] - c, axis=1) / (spread * u)) ** 2); p /= p.sum()
        got = []
        for i in rg.choice(near, min(n * 10, len(near)), p=p, replace=False):
            ri = (r[0] + (r[1] - r[0]) * rg.random() ** 1.7) * u
            if all(np.linalg.norm(q[i] - a) > .80 * (ri + b) for a, b in got):
                got.append((q[i], ri))
            if len(got) >= n: break
        pts.extend(got)
    def at(f, y, s):
        d = (F - f) ** 2 + (Y - y) ** 2 + np.where(np.sign(Z) == s, 0, 1e3)
        return body.P[np.unravel_index(np.argmin(d), d.shape)]
    for f, y, s, n, sp in ((.5, -3.6, 1, 26, 1.0), (.9, -4.1, -1, 22, .9), (2.3, -4.9, 1, 14, .9), (3.6, -3.6, -1, 9, .7), (6.8, -2.9, 1, 8, .6), (11, -6.9, -1, 8, .9), (14.5, -5.5, 1, 6, .8), (18, -7.4, -1, 6, .9), (24, -9.4, 1, 5, 1.0)):
        cluster(body, at(f, y, s), n, sp)
    for c, r in body.knobs:
        if rg.random() < .30: cluster(body, c, rg.integers(1, 4), .32, (.12, .2))
    for T in (pr, pl_):
        for i, c in enumerate(T.tips):
            if rg.random() < .8: cluster(T, c, rg.integers(3, 11), .55, (.12, .25))
    az = np.abs(fl.ch['zz'])
    for s in (1, -1):
        for f in (14.6, 13.4):
            c = fl.P[np.argmin(np.abs(fl.ch['zz'][:, 0] - s * f)), fl.P.shape[1] // 2]
            cluster(fl, c, 7, .7, (.11, .2))
    BARN['p'] = np.array([a for a, _ in pts]); BARN['r'] = np.array([b for _, b in pts])
    BARN['tree'] = cKDTree(BARN['p'])


def barn(P):
    """到最近藤壶的归一距离与编号。"""
    d, i = BARN['tree'].query(P, distance_upper_bound=.45 * u, workers=-1)
    i = np.minimum(i, len(BARN['r']) - 1)
    return np.minimum(np.where(np.isfinite(d), d, 9) / BARN['r'][i], 9), i


def meshes(parts, span):
    body = parts[0]
    sh = float(np.interp((X0 - 25) * u, body.P[::-1, 0, 0], np.linspace(1, 0, len(body.P))))
    si = np.r_[np.linspace(0, sh, 400)[:-1], np.linspace(sh, 1, 180)]
    lod = [[], [], []]
    budget = dict(body=(17200, 3700, 640), fluke=(4200, 900, 200), pr=(3200, 640, 150), pl=(3200, 640, 150), d1=(1100, 200, 40))
    for T in parts:
        if isinstance(T, Eye):
            for k, (n, r) in enumerate(((20, 5), (10, 2), (0, 0))):
                if n: lod[k].append(T.geo(n, r))
            continue
        kw = dict(si=si, tj=np.linspace(0, 1, 341)[:-1]) if T is body else dict(si=np.linspace(0, 1, 361), tj=np.linspace(0, 1, 121)[:-1]) if T.name == 'fluke' else dict(si=np.linspace(0, 1, 241 if T.name[0] == 'p' else 121), tj=np.linspace(0, 1, 101)[:-1])
        for k, g in enumerate(simplify(T, budget[T.name], blur=(1.5, 3, 5.5), maxl=(9 * u, 18 * u, 60 * u), **kw)):
            lod[k].append(g)
    out = [njoin(*q) for q in lod]
    for g in out:
        F, Y = X0 - g.v[:, 0] / u, g.v[:, 1] / u
        jaw = (np.round(g.rig[:, 2] * 255) == 0) & (F < 20.2) & (Y < ym(F) - .05)
        g.rig[jaw, 2] = 7 / 255
        g.rig[:, 3] = 0
    body.push(body.fine)
    return out


# ------------------------------------------------------------------ 皮肤
C = {k: rgb(v) for k, v in dict(ink='#2a2c30', slate='#44474c', haze='#62666a', white='#dcdad3', cream='#cfc9bb', pink='#a98f86', dusk='#17181b', scar='#b4b5b3', barn='#bdb7a6', bdark='#6b6252').items()}
SCR = rake_set(rng, 30, (27, 94), (-8, 9), span=(.8, 3.4), wid=(.022, .055), lines=(1, 3), gap=(.3, .9), ang=(-1.3, 1.3)) + rake_set(rng, 6, (4, 18), (-6, 4), span=(.6, 1.8), wid=(.02, .035), lines=(1, 2), ang=(-1, 1)) + rake_set(rng, 8, (34, 92), (-5, 7), span=(1.0, 2.8), wid=(.022, .040), lines=(3, 6), gap=(.22, .36), ang=(-1, 1))
RING = [(rng.uniform(3, 92), rng.uniform(-9, 8), rng.uniform(.14, .34), rng.choice([-1, 1]), rng.uniform(.15, .8)) for _ in range(38)]
OVAL = [(rng.uniform(26, 90), rng.uniform(-7, 5), rng.uniform(.18, .32), rng.choice([-1, 1]), rng.uniform(.5, 1)) for _ in range(16)]


def spots(F, Y, Z):
    """藤壶脱落留下的圆环，和达摩鲨咬过的椭圆疤。"""
    s = np.zeros(F.shape)
    for f0, y0, r, side, k in RING:
        q = np.hypot(F - f0, Y - y0) / r
        m = (q < 1.6) & (np.sign(Z) == side)
        s[m] = np.maximum(s[m], k * (.75 * gauss(q[m] - 1, .24) * np.clip(.55 + .8 * np.sin(np.arctan2(Y[m] - y0, F[m] - f0) + f0 * 7), 0, 1) + .22 * smoothstep(1, .7, q[m])))
    for f0, y0, r, side, k in OVAL:
        q = np.hypot((F - f0) / 1.5, Y - y0) / r
        m = (q < 1.4) & (np.sign(Z) == side)
        s[m] = np.maximum(s[m], k * smoothstep(1.15, .7, q[m]) * .8)
    return s


def coat(P, F, Y, Z):
    """深灰近黑的底，云雾状深浅。"""
    n1, n2, n3 = fbm(P, .12 * L, 51, 4), fbm(P * np.array([.55, 1, 1]), .030 * L, 52, 4), fbm(P * np.array([.4, 1, 1]), .009 * L, 53, 3)
    c = mix(C['ink'], C['slate'], np.clip(.42 + .55 * n1 + .30 * n2, 0, 1)[:, None])
    c = mix(c, C['haze'], (.30 * smoothstep(.1, .8, n2 + .4 * n1))[:, None])
    return c * (1 + .07 * n3)[:, None], n1, n2, n3


def paint(T, d):
    P, N = d['P'], d['N']
    F, Y, Z = X0 - P[:, 0] / u, P[:, 1] / u, P[:, 2] / u
    if isinstance(T, Eye):
        a, b = d['a'], d['b']
        r = np.hypot(a, b)
        c = ramp(np.clip(r, 0, 1.2), [(0, '#3a2e25'), (.5, '#46382c'), (.8, '#2a231d'), (1.0, '#121010'), (1.2, '#0b0a0a')])
        pup = smoothstep(.08, -.06, np.sqrt((a / .42) ** 2 + (b / .26) ** 2) - 1)
        c = mix(c, rgb('#040405'), pup[:, None]) * (1 - .4 * smoothstep(.1, .95, b))[:, None]
        return mix(c, rgb('#0d0c0c'), smoothstep(.86, 1.0, r)[:, None]), np.full(len(r), .07)
    c, n1, n2, n3 = coat(P, F, Y, Z)
    rough = .52 + .06 * n2
    bq, bi = barn(P)
    if T.name == 'body':
        tt = d['tt']
        # 腹面白斑：每头不同，边缘带顺流的拖丝
        p1 = P * np.array([.5, 1, 1])
        pat = fbm(p1, .085 * L, 64, 5) + .42 * fbm(P * np.array([.22, 1, 1]), .012 * L, 62, 4)
        kid = np.floor(d['gid']).astype(int) + np.where(Z >= 0, 0, 40)
        pat = pat + .17 * np.random.default_rng(3).uniform(-1, 1, 400)[kid % 400] * smoothstep(.02, .3, d['pleat'] + d['groove'])
        bias = np.interp(F, [0, 6, 14, 24, 34, 46, 54, 62, 72, 84, 98], [-.50, -.30, .02, .22, .20, .30, .38, .18, .05, -.12, -.5]) - 7.5 * np.maximum(tt - .06, 0)
        w = smoothstep(-.05, .16, pat + bias)
        wc = mix(C['white'], C['cream'], np.clip(.35 + .7 * n2, 0, 1)[:, None]) * (1 + .05 * n3)[:, None]
        wc = mix(wc, C['haze'], (.22 * smoothstep(-.1, .5, n1 + .5 * n2))[:, None])
        c = mix(c, wc, w[:, None])
        gr = d['groove']
        c = mix(c, mix(C['dusk'], C['pink'] * .55, (w * .75)[:, None]), (.78 * gr)[:, None])
        c = c * (1 + .10 * d['pleat'])[:, None]
        s = np.maximum(rakes(SCR, F, Y, Z), spots(F, Y, Z))
        c = mix(c, C['scar'], (.36 * s * (1 - w) * (.5 + .5 * np.clip(n2 + .6, 0, 1)))[:, None])
        c = c * (1 - .22 * s * w)[:, None]
        c = mix(c, C['haze'], (.42 * d['tub'] * smoothstep(-.4, .5, n2 + n1))[:, None])
        c = mix(c, C['dusk'], (.55 * gauss(d['mdist'], .30) + .0)[:, None])
        c = mix(c, C['dusk'] * .6, smoothstep(.15, .7, d['mouth'])[:, None])
        lipw = gauss(d['mdist'] + .55, .30) * smoothstep(-.1, .5, noise(P * np.array([.4, 1, 1]), .03 * L, 66)) * (F < 20)
        c = mix(c, C['scar'], (.38 * lipw)[:, None])
        c = mix(c, C['dusk'] * .5, smoothstep(.1, .6, d['hole'])[:, None])
        c = mix(c, C['dusk'], (.75 * smoothstep(1.6, 1.05, d['eye']))[:, None])
        c = np.where((d['eye'] < .98)[:, None], C['dusk'] * .3, c)
    elif T.name == 'fluke':
        cc, z = d['c'], d['zz']
        az = np.abs(z)
        dn = smoothstep(.12, -.12, N[:, 1] - .02) * smoothstep(.4, 2.6, az + .4 * n1)
        qz = np.stack([z + 40 * (z < 0), F * .55, 0 * F], -1)
        pat = fbm(qz, 5.0, 81, 5) + .30 * fbm(np.stack([z * 2.4 + 9 * (z < 0), F * .35, 0 * F], -1), 1.6, 82, 3)
        bias = .42 - .95 * smoothstep(3.6, .8, az) - .85 * smoothstep(.78, .97, cc + .10 * n2 + .06 * noise(qz, .8, 85)) - .45 * smoothstep(.14, .02, cc) - .35 * smoothstep(12.5, 15.5, az) + .12 * np.sign(z)
        blot = smoothstep(.20, .34, fbm(qz, 1.7, 84, 4) + .10 * np.sign(z)) * .55
        w = smoothstep(-.03, .10, 1.45 * pat + bias - blot) * dn
        wc = mix(C['white'], C['cream'], np.clip(.3 + .6 * n2, 0, 1)[:, None])
        c = mix(c, wc, w[:, None])
        # 白底黑划、黑底白划，大致顺着叶弦
        st = np.zeros(len(F))
        rg = np.random.default_rng(4)
        for _ in range(60):
            z0, f0, a, l, wd, k = rg.uniform(-14.5, 14.5), rg.uniform(92, 100), rg.normal(0, .55), rg.uniform(.6, 3.4), rg.uniform(.022, .06), rg.uniform(.3, 1)
            x, y = F - f0, z - z0
            m = (np.abs(x) < l + .3) & (np.abs(y) < l + .3)
            du, dv = x[m] * math.cos(a) + y[m] * math.sin(a), -x[m] * math.sin(a) + y[m] * math.cos(a)
            st[m] = np.maximum(st[m], k * gauss(dv, wd) * smoothstep(l, l * .5, np.abs(du)))
        st = st * dn + .25 * st * (1 - dn)
        c = mix(c, C['scar'], (.55 * st * (1 - w))[:, None]); c = mix(c, C['slate'], (.6 * st * w)[:, None])
    elif T.name == 'd1':
        c = mix(c, C['scar'], (.35 * smoothstep(.93, 1, d['c']) * smoothstep(0, .6, n2 + .3))[:, None])
    else:
        b, cc = d['b'], d['c']
        sd = 1 if T.name == 'pr' else -1
        dn = smoothstep(.10, -.10, N[:, 1])
        q = np.stack([b, cc * 5, 0 * b + 7 * sd], -1)
        pat = fbm(q, 6.0, 91, 5) + .3 * fbm(q * np.array([.4, 1.6, 1]), .9, 92, 3)
        lo_ = .85 * smoothstep(1.5, 5.5, b + 1.2 * n1) + .15 - .55 * smoothstep(.90, 1.0, cc)
        hi_ = -.62 + .75 * smoothstep(.22, .02, cc) + .42 * smoothstep(22, 31, b) - .5 * smoothstep(7, 2, b)
        w = smoothstep(-.04, .12, pat * .75 + mix(hi_, lo_, dn))
        wc = mix(C['white'], C['cream'], np.clip(.3 + .7 * n2, 0, 1)[:, None]) * (1 + .04 * n3)[:, None]
        c = mix(c, wc, w[:, None])
        fleck = smoothstep(.30, .16, worley(q * np.array([1, 1.4, 1]), .85, 7, 1)[0]) * smoothstep(.1, .6, noise(q, 3, 8) + .35)
        c = mix(c, C['slate'], (.6 * fleck * w)[:, None])
        c = c * (1 - .12 * smoothstep(.35, .05, np.abs(cc - .22)) * 0)[:, None]
        st = np.zeros(len(F)); rg = np.random.default_rng(14 + sd)
        for _ in range(22):
            b0, c0, a, l, wd, k = rg.uniform(3, 31), rg.uniform(.1, .95) * 6.5, rg.uniform(-1.5, 1.5), rg.uniform(.4, 1.9), rg.uniform(.02, .042), rg.uniform(.3, 1)
            x, y = b - b0, cc * 6.5 - c0
            m = (np.abs(x) < l + .3) & (np.abs(y) < l + .3)
            du, dv = x[m] * math.cos(a) + y[m] * math.sin(a), -x[m] * math.sin(a) + y[m] * math.cos(a)
            st[m] = np.maximum(st[m], k * gauss(dv, wd) * smoothstep(l, l * .5, np.abs(du)))
        c = mix(c, C['scar'], (.32 * st * (1 - w))[:, None]); c = mix(c, C['haze'], (.5 * st * w)[:, None])
    # 藤壶：外壁有棱，顶口发暗
    a = np.arctan2(P[:, 1] - BARN['p'][bi, 1], P[:, 0] + P[:, 2] - BARN['p'][bi, 0] - BARN['p'][bi, 2])
    rag = bq * (1 + .10 * np.sin(a * 5 + bi * 1.7))                 # 轮廓不圆
    bc = C['barn'] * (.88 + .16 * np.sin(a * 7 + bi) * smoothstep(.35, .7, rag))[:, None] * (.62 + .5 * ((bi * 37) % 11) / 11)[:, None]
    bc = mix(bc, C['haze'], (.35 * smoothstep(.75, 1.0, rag))[:, None])
    bc = mix(bc, C['bdark'] * (.5 + .5 * ((bi * 13) % 7) / 7)[:, None], smoothstep(.36, .18, rag)[:, None])
    c = c * (1 - .40 * smoothstep(1.45, 1.0, rag))[:, None]
    c = mix(c, bc, smoothstep(1.04, .86, rag)[:, None])
    return c, np.where(bq < 1, .85, rough)


def micro(T, d):
    if isinstance(T, Eye):
        return np.zeros(len(d['P']))
    P = d['P']
    F, Y, Z = X0 - P[:, 0] / u, P[:, 1] / u, P[:, 2] / u
    h = .0030 * fbm(P, .02 * L, 72, 4) + .0011 * noise(P * np.array([.45, 1, 1]), .06, 73)
    bq, bi = barn(P)
    rr = BARN['r'][bi]
    h += rr * .60 * np.sqrt(np.clip(1 - (bq / 1.04) ** 2, 0, 1)) - rr * .30 * smoothstep(.36, .16, bq)
    if T.name == 'body':
        h -= .0022 * rakes(SCR, F, Y, Z) + .003 * spots(F, Y, Z)
        h += .0008 * np.sin((F + 1.1 * noise(P, .05 * L, 77)) * tau / .62) * np.clip(noise(P, .04 * L, 78) + .25, 0, 1) * bump01(F, 18, 23, 32, 38) * smoothstep(-7, -4, Y) * smoothstep(5, 2, Y)
        h += .0015 * noise(P * np.array([.3, 1, 1]), .045, 79) * d['pleat']
    return h


HD = ((X0 - 11) * u, -2.6 * u, 0)
SETS = dict(
    all=dict(views=((0, 0), (0, 89.9), (0, -89.9), (35, 18)), size=(1100, 640)),
    head=dict(views=((0, 2, 4.0, HD), (90, 2, 4.0, HD), (48, -24, 4.0, HD), (35, 42, 4.0, HD)), size=(900, 640)),
    face=dict(views=((14, 4, 11, ((X0 - 19.5) * u, -2.8 * u, 8 * u)), (62, 10, 5.5, ((X0 - 6) * u, -2.5 * u, 2 * u))), size=(1000, 720)),
    belly=dict(views=((0, -88, 2.2, ((X0 - 26) * u, -5 * u, 0)), (30, -40, 2.4, ((X0 - 26) * u, -5 * u, 4 * u))), size=(1000, 720)),
    fins=dict(views=((10, 10, 3.6, ((X0 - 64) * u, 8 * u, 0)), (205, 42, 2.8, ((X0 - 96) * u, 0, 0)), (12, 48, 2.7, ((X0 - 38) * u, -11 * u, 20 * u)), (8, -48, 2.7, ((X0 - 38) * u, -11 * u, 20 * u)), (180, -62, 2.8, ((X0 - 96) * u, 0, 0)), (90, 0, 1.6, ((X0 - 20) * u, -4 * u, 0))), size=(900, 640)),
    near=dict(views=((58, 4, 2.6, ((X0 - 13) * u, -3 * u, 4 * u)), (25, -14, 2.0, ((X0 - 24) * u, -4 * u, 6 * u))), size=(1000, 760)),
    swim=dict(views=((52, 8), (140, 14), (215, -10), (-20, -24)), size=(1100, 620)))
J = lambda f, y, z: [round((X0 - f) * u, 4), round(y * u, 4), round(z * u, 4)]
META = lambda parts, sp: dict(rig='whale', length=L, nose=round(sp[0], 4), tail=round(sp[1], 4), speed=1.7,
                              joints={'1': J(31, -5.4, 8.6), '2': J(31, -5.4, -8.6), '5': J(90, 0, 0), '7': J(21, -4.7, 0), 'blow': J(18.2, 5.3, 0), 'eye': J(EYE[0], EYE[1], 8.6)})

if __name__ == '__main__':
    run_model('whale', build, meshes, paint, micro, SETS, META)
