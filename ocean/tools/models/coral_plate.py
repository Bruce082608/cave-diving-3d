"""叶状陀螺珊瑚：一张薄板绕着中心卷成几层玫瑰似的涡卷，外层平展、里层直立，边缘起皱有缺口，0.9 m。
板面散布两三毫米高的小杯，嫩边一圈黄白；背面褐色、有放射细棱。
用法：coral_plate.py [quick|export] [lod] [clay]"""
from _hardcoral import *

W = .90
BASE, BACK = '#f3e9a4', '#c9b98a'
UP, DN = (0, 0, 1, .5625), (0, .5625, 1, .8125)     # 贴图：正面、背面；其上是老骨架
M, PAD, PADB = .27, .030, .016                  # 整边对应的米数；无缝留边


def smooth1(x, xs, ys):
    return PchipInterpolator(xs, ys)(np.clip(x, xs[0], xs[-1]))


class Whorl:
    """一座涡卷。c 中心，R 外缘半径，H 高，turns 圈数，hand 旋向。"""
    def __init__(self, c, R, H, turns, hand, phase, seed, tilt=(0, 0)):
        self.__dict__.update(c=np.array(c, float), R=R, H=H, turns=turns, hand=hand, phase=phase, seed=seed, tilt=tilt)
        rng = np.random.default_rng(seed)
        # 沿卷长散布的缺口：把整张卷板切成一片片裂瓣
        x, cut = .05, []
        while x < turns:
            per = tau * R * (1 - .72 * x / turns)           # 这一圈的边长
            x += rng.uniform(.15, .36) / per; cut.append((x, rng.uniform(.018, .036) / per, rng.uniform(.25, .60)))
        self.cut = cut

    def mid(self, q, t):
        """q 沿卷长（圈数，0 在最外），t 0 根 → 1 缘。返回世界坐标。"""
        u, S = q / self.turns, self.seed
        th = self.phase + self.hand * q * tau
        z = np.stack([np.cos(th) * (1 + q), 0 * q + S * 3.1, np.sin(th) * (1 + q)], -1)
        n1, n2 = noise(z, .70, S), noise(z, .42, S + 1)
        Rr = self.R * smooth1(u, [0, .25, .55, .8, 1], [1, .88, .66, .48, .32]) * (1 + .20 * n1 + .12 * n2)
        # 皱褶按真实尺寸取：里外几层波长一样
        e = np.stack([Rr * np.cos(th), q * .37 + S, Rr * np.sin(th)], -1)
        m1, m2 = noise(e, .125, S + 2), noise(e, .055, S + 3)
        for x, w, dep in self.cut:
            Rr = Rr * (1 - dep * np.exp(-np.abs((q - x) / w) ** 1.15) * (.6 + .4 * (1 - u)))
        Rr = Rr + .004 * m2 + .012 * m1
        Yr = self.H * smooth1(u, [0, .25, .55, .8, 1], [.18, .42, .72, .92, 1.]) * (1 + .20 * n2) + self.R * .05 * n1
        r0, y0 = self.R * .07 * (1 - .5 * u), -.03 + .12 * self.H * u
        k = .30 + .38 * u + .12 * n1                        # 剖面：先陡后平，边缘再翘；里层更直
        r1, y1 = r0 + (Rr - r0) * (.50 - .22 * u), y0 + (Yr - y0) * (.62 + .35 * k)
        r = r0 * (1 - t) ** 2 + 2 * r1 * t * (1 - t) + Rr * t * t
        y = y0 * (1 - t) ** 2 + 2 * y1 * t * (1 - t) + Yr * t * t
        y = y + (.030 * m1 * (1 - .45 * u) + .006 * m2) * t ** 2 + self.R * .06 * smoothstep(.6, 1, t) * (1 - u) * (1 + n1)
        w = (.020 * noise(e + 5., .11, S + 5)) * t * t      # 沿切向与径向也扭一点，褶子才不像扇子
        r = r + (.014 * noise(e + 9., .10, S + 6)) * t * t
        p = np.stack([r * np.cos(th) - w * np.sin(th), y, r * np.sin(th) + w * np.cos(th)], -1)
        p[..., 1] += self.tilt[0] * p[..., 0] + self.tilt[1] * p[..., 2]
        return p + self.c

    def lay(self, cols, rows, amp=1.):
        """按边缘弧长匀布列。"""
        q = np.linspace(0, self.turns, 1500)
        e = self.mid(q, 0 * q + 1.)
        d = np.diff(e, axis=0); ds = np.linalg.norm(d, axis=1)
        T = d / ds[:, None]                                 # 边缘拐弯的地方多放几列
        bend = ndi.gaussian_filter1d(np.r_[np.linalg.norm(np.diff(T, axis=0), axis=1), 0], 4)
        s = np.r_[0, np.cumsum(ds + np.minimum(bend * .011, ds * 2.5))]
        q = np.interp(np.linspace(0, s[-1], cols), s, q)
        rows = np.asarray(rows)
        Q, T = np.meshgrid(q, rows)
        P = self.mid(Q, T)
        L = np.concatenate([np.zeros((1, cols)), np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=-1), 0)])
        k = int(np.searchsorted(rows, .75))                 # 平面角按七成半处的真实弧长走，杯子不变形
        ds = np.r_[0, np.linalg.norm(np.diff(P[k], axis=0), axis=1)] / (L[k] + .02)
        ph = np.cumsum(ds)[None] * self.hand
        XY = np.stack([(L + .02) * np.cos(ph), (L + .02) * np.sin(ph)], -1) + self.seed * .37
        # 两头收尖，厚度往边缘变薄
        end = smoothstep(0, .05, Q) * smoothstep(self.turns, self.turns - .05, Q)
        th = (.0050 + .012 * (1 - T) ** 1.5) * (.25 + .75 * end) * (self.R / .4) ** .5
        return P, XY, th, L, Q


WH = [Whorl((-.10, 0, -.02), .345, .30, 3.0, 1, .6, 3, (.05, -.03)), Whorl((.215, 0, .11), .235, .215, 2.1, -1, 2.4, 14, (-.10, .06)), Whorl((.05, .0, -.27), .185, .17, 1.45, 1, 4.6, 25, (.02, .12))]


def tones(P, L, seed):
    """正反两面的乘色：边缘一圈嫩黄，往里转橄榄褐，根部暗。"""
    d = L[-1][None] - L + .012 * noise(P, .05, seed + 7) * (L > 0)
    big = noise(P, .22, seed + 8)[..., None]
    c = ramp(np.maximum(d, 0), [(0, '#f3e9a4'), (.005, '#efe39c'), (.016, '#c2b262'), (.05, '#968a48'), (.14, '#7b7040'), (.26, '#57502f')])
    c = c * (1 + big * np.array([.10, .06, -.12]) + .05 * noise(P, .06, seed + 9)[..., None])
    b = ramp(np.maximum(d, 0), [(0, '#eadf9c'), (.005, '#c2b170'), (.025, '#8f7b4b'), (.09, '#6d5a3c'), (.22, '#4b402e')])
    return tone_to(BASE, c), tone_to(BACK, b * (1 + .12 * big))


def rock(m, n, seed):
    a, s = np.arange(n) / n * tau, np.linspace(0, 1, m) ** .8
    r = s[:, None] * .23 * (1 + .15 * np.sin(2 * a + 1) + .10 * np.sin(3 * a + 4))
    P = np.stack([r * np.cos(a) + .03, .035 * (1 - s[:, None] ** 2.5) - .045 * s[:, None] ** 4 + 0 * a, r * np.sin(a)], -1)
    P[..., 1] += .018 * fbm(P, .1, seed, 2) * (1 - s[:, None] ** 3)
    P[0] = P[0].mean(0)
    g = outward_faces(drop_slivers(Geo(P.reshape(-1, 3), quads(P, True), None, None, 2), 1e-9), np.array([[0, -.3, 0.]]))
    g = charts(g, .08, seed, .20, (.004, .817, .996, .996))
    g.rig[:] = 1; g.rig[:, :3] = .75
    return with_normals(g, Geo.normals(g))


def level(cols, rows, rk):
    gs = []
    for i, w in enumerate(WH):
        if not cols[i]: continue
        P, XY, th, L, Q = w.lay(cols[i], rows)
        tf, tb = tones(P, L, w.seed)
        if w.hand < 0:                                      # 旋向相反时正反面对调
            fs = sheet(P, XY, th, tb, tf, (1, 0))[::-1]
        else:
            fs = sheet(P, XY, th, tf, tb)
        for (g, X), box in zip(fs, (UP, DN)):
            gs.append(padtile(g, X, box, M, PAD if box is UP else PADB))
    return join(*gs, rock(*rk, 5))


def cupskin(w, h, mm, seed, gap, base, cup=(1.25, 1.75), dens=1., rib=False):
    """散布小杯的皮：杯口一圈亮沿、中间暗、外坡有细纹；两方向无缝。"""
    p = scatter(w * mm, h * mm, gap * .8, gap * 1.45, seed, True, True)
    rng = np.random.default_rng(seed)
    p = p[rng.random(len(p)) < dens]
    n = len(p)
    r = rng.uniform(*cup, n)
    H, own = np.zeros((h, w)), np.full((h, w), -1)
    D = np.full((h, w), 9.)
    for i in range(n):
        k = int(r[i] * 2.1 / mm) + 2
        cx, cy = p[i, 0] / mm, p[i, 1] / mm
        yy, xx = np.mgrid[int(cy) - k:int(cy) + k + 1, int(cx) - k:int(cx) + k + 1]
        a = np.arctan2(yy - cy, xx - cx)
        d = np.hypot(xx + .5 - cx, yy + .5 - cy) * mm / (r[i] * (1 + .07 * np.sin(2 * a + i) + .05 * np.sin(3 * a + 2 * i)))
        Y, X = yy % h, xx % w
        m = d < D[Y, X]
        D[Y[m], X[m]] = d[m]; own[Y[m], X[m]] = i
    f, g = pnoise((h, w), 3.2 / mm * .28, seed + 1, 2), pnoise((h, w), 14 / mm, seed + 2, 2)
    cone, hole = smoothstep(2.0, .95, D), smoothstep(.80, .50, D)
    ring, dot = np.exp(-((D - .92) / .17) ** 2), smoothstep(.34, .10, D)
    H = cone * 1.15 * np.where(own >= 0, r[own] / 1.5, 1) - hole * .95 + dot * .35 + f * .06 + g * .10
    tone = 1 + rng.normal(0, .06, n + 1)[own] * (cone > 0)
    c = rgb(base) * (.80 + .05 * f + .05 * g)[..., None] * tone[..., None]
    c = mix(c, rgb(base) * .90, (cone * .4)[..., None]); c = mix(c, rgb(base) * 1.06, (ring * .85)[..., None])
    c = mix(c, c * np.array([.42, .33, .25]), (hole * (1 - .6 * dot))[..., None])
    return np.clip(c, 0, 1), H, np.clip(.60 + .12 * hole + .04 * f, .4, .95)


def texture(seed):
    K, A = 2 if QUICK else 3, Atlas(1024)
    mm = M * 1000 / 1024 / K
    def tile(x, y, w, h, pad, fn):
        p = int(round(pad / M * 1024))
        A.put(x, y, *padded(shrink3(fn((w - 2 * p) * K, (h - 2 * p) * K), K), p))
    def up(w, h):
        c, H, r = cupskin(w, h, mm, seed, 4.6, BASE)
        return c, bumpmap(H, mm, mm, .9, True, True), r
    def down(w, h):                                         # 背面：细棱、稀疏的小杯
        c, H, r = cupskin(w, h, mm, seed + 5, 9, BACK, (.7, 1.0), .7)
        v = pnoise((h, w), 2.2 / mm, seed + 6, 2, 1.)
        return np.clip(c * (1 + .12 * v)[..., None], 0, 1), bumpmap(H * .7 + v * .22, mm, mm, 1., True, True), np.clip(r + .12, 0, .95)
    tile(0, 0, 1024, 576, PAD, up)
    tile(0, 576, 1024, 256, PADB, down)
    c, hh, r = turf(192 * K, 1024 * K, K, seed + 9)
    A.put(0, 832, *shrink3((c, bumpmap(hh, K, K, .8, True, True), r), K))
    return A.done(768)


if __name__ == '__main__':
    t0 = time.time()
    R0 = [0, .32, .58, .79, .93, 1.]
    lods = [level((200, 102, 62), R0, (4, 14)), level((62, 32, 22), [0, .42, .82, 1.], (3, 9)), level((18, 11, 0), [0, .70, 1.], (2, 7))]
    check('plate', lods)
    print('网格', round(time.time() - t0, 1), 's')
    V = ((25, 22), (110, 38), (0, 85), (30, 34, 3.6, (-.05, .22, .12)))
    if 'clay' in sys.argv:
        preview('coral_plate_clay', lods[0], views=V, size=600); sys.exit()
    tex = texture(700)
    tint = take_tint(lods, ao_lods(lods, .22, 32 if QUICK else 64, lo=.18), .15)
    print('贴图遮蔽', round(time.time() - t0, 1), 's')
    if not QUICK:
        export('coral_plate', lods, tex, tint, rig='static', length=round(float(lods[0].v[:, 1].max()), 3), width=W)
    if not NOPREV:
        preview('coral_plate', lods[0], tex, tint[0], views=V, size=700)
    if 'lod' in sys.argv:
        lodview('coral_plate', lods, tint, tex)
