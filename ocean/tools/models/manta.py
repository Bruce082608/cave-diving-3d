"""礁蝠鲼（Mobula alfredi）。翼展 3.6 m，盘长 1.53 m（2.35:1）。
口裂宽 0.47 m，开在头正前；头鳍右卷左半展；腹面 5 对鳃裂向后收拢；尾短鞭状，尾根有小背鳍。"""
from _giants import *

B, K = 1.8, 1 / 3.64          # 半翼展；贴图标尺（每米占贴图多少）
SM = .17                      # 口角所在站位
SNOUT, TIP = .735, -1.86      # 吻端、尾梢 x

S_ = [0, .05, .10, .14, .17, .20, .235, .27, .30, .34, .40, .50, .60, .70, .80, .88, .94, .975, .99, 1]
LEx = [.735, .735, .733, .727, .712, .675, .615, .555, .51, .475, .440, .365, .280, .180, .060, -.06, -.175, -.30, -.37, -.44]
LEz = [0, .07, .14, .195, .235, .285, .322, .340, .350, .372, .43, .60, .80, 1.0, 1.21, 1.39, 1.545, 1.68, 1.755, 1.80]
TEx = [-.80, -.795, -.785, -.78, -.78, -.782, -.78, -.772, -.76, -.74, -.70, -.615, -.525, -.455, -.405, -.385, -.385, -.402, -.42, -.442]
TEz = [0, .03, .065, .10, .13, .165, .205, .25, .29, .345, .43, .60, .80, 1.0, 1.21, 1.39, 1.545, 1.67, 1.75, 1.80]

XC = np.array([0, .0098, .0228, .0489, .088, .153, .251, .3485, .446, .544, .642, .739, .837, .922, 1])
_yt = curve(np.sqrt(XC), [.045, .078, .097, .118, .137, .155, .170, .177, .174, .160, .138, .109, .078, .053, .030])
_yb = curve(np.sqrt(XC), [.056, .080, .095, .112, .128, .143, .156, .160, .155, .142, .121, .094, .064, .041, .022])
ZH = [0, .1, .2, .3, .4, .5, .6, .8, 1, 1.2, 1.4, 1.6, 1.7, 1.8]
HT = curve(ZH, [.177, .174, .160, .136, .112, .093, .079, .060, .045, .032, .020, .011, .007, .003])
HB = curve(ZH, [.160, .157, .145, .122, .098, .079, .066, .048, .036, .025, .016, .009, .006, .003])

# 鳃裂：每道的中点 x、内端和外端 |z|
GILL = [(.445, .085, .285), (.370, .080, .278), (.297, .073, .260), (.226, .066, .232), (.160, .058, .192)]
def slit(k, az):
    x0, a, b = GILL[k]
    t = np.clip((az - a) / (b - a), -.5, 1.5) * 2 - 1
    return x0 - .026 * t ** 2 + .018 * t
RK = np.array([(.735 - g[0]) / 1.53 for g in GILL])     # 行坐标锚点

EYE = np.array([.528, -.004, .343])

# ------------------------------------------------------------------ 高密度曲面
def outline(s):
    a = np.abs(s)
    f = lambda q: ndi.gaussian_filter1d(q, len(s) * .0045, mode='nearest')
    c = [f(curve(S_, v)(a) * (np.sign(s) if k % 2 else 1)) for k, v in enumerate((LEx, LEz, TEx, TEz))]
    # 后缘小波浪与左翼一处旧伤缺口
    z = c[3]
    c[2] = c[2] + .007 * noise(np.stack([z, z * 0, z * 0 + 3], -1), .16, 2) * smoothstep(.3, .6, np.abs(z))
    return c + [.045 * bump1(z, -1.02, .032) + .018 * bump1(z, -.955, .02)]

def surfaces(ns=1101, nt=560):
    s = np.linspace(-1, 1, ns)
    s[np.argmin(abs(s - SM))], s[np.argmin(abs(s + SM))] = SM, -SM
    rho = np.unique(np.r_[np.linspace(0, .28, 90) ** 1.0 * np.linspace(0, 1, 90) ** .8, np.linspace(.12, .44, int(nt * .55)), np.linspace(.28, 1, int(nt * .4))])
    lx, lz, tx, tz, bite = outline(s)
    a = np.abs(s)
    # 鳃区的行跟着鳃裂走
    XI = np.empty((ns, len(rho)))
    for i in range(ns):
        q = RK.copy()
        for k in range(5):
            for _ in range(6):
                z = lz[i] + (tz[i] - lz[i]) * q[k]
                q[k] = (lx[i] - slit(k, abs(z))) / (lx[i] - tx[i])
        q = mix(q, RK, smoothstep(.2, .34, a[i]))
        XI[i] = np.interp(rho, np.r_[0, q, 1], np.r_[0, RK, 1]) if False else np.interp(rho, np.r_[0, RK, 1], np.r_[0, q, 1])
    out = []
    X0 = np.broadcast_to(rho[None], XI.shape)
    for top in (True, False):
        xi = X0 if top else XI
        x, z = lx[:, None] + (tx - lx)[:, None] * xi, lz[:, None] + (tz - lz)[:, None] * xi
        x = x + bite[:, None] * smoothstep(.70, 1, xi)
        az = np.abs(z)
        H, yc, h0 = (HT, _yt, .177) if top else (HB, _yb, .160)
        R = H(az) / h0
        open_ = np.sqrt(np.clip(1 - (a / SM) ** 3.4, 0, 1))[:, None]
        g = np.sqrt(open_ ** 2 + (1 - open_ ** 2) * (1 - (1 - np.minimum(xi / .075, 1)) ** 2))
        rear = mix(1, mix(.2, 1, np.exp(-(az / .062) ** 2)), smoothstep(.62, 1, xi)) * np.sqrt(np.clip(1 - np.clip((xi - .955) / .045, 0, 1) ** 2, 0, 1))
        wc = 1 - smoothstep(.25, .47, a)[:, None]
        y = wc * yc(np.sqrt(xi)) * R * g * rear + (1 - wc) * H(az) * naca(xi)
        y = (y if top else -y) - .004 + .10 * (az / B) ** 2.3 - .035 * (xi - .3) * smoothstep(.5, 1.7, az)
        y = y + .007 * np.sin(z * 8.3 + 1.1) * smoothstep(.55, 1, xi) * smoothstep(.45, .9, az)
        P = np.stack([x, y, z], -1)
        # 贴图坐标：俯视投影，头侧立面按弧长往外摊开
        j = np.searchsorted(rho, .3)
        d = np.diff(P[:, :j + 1], axis=1)
        e = np.linalg.norm(d, axis=-1) - np.linalg.norm(d[..., [0, 2]], axis=-1)
        ext = np.zeros(x.shape); ext[:, :j] = np.cumsum(e[:, ::-1], 1)[:, ::-1]
        nx, nz = np.gradient(lz), -np.gradient(lx)
        nn = np.stack([ndi.gaussian_filter1d(nx, 14), ndi.gaussian_filter1d(nz, 14)], -1); nn = unit(nn)
        uv = np.stack([(z + nn[:, None, 1] * ext + 1.82) * K, (.5 if top else 0) + (x + nn[:, None, 0] * ext + .86) * K], -1)
        out.append((P, uv, xi))
    return s, rho, out

def sink(P, n, top):
    """沿法向的起伏：眼眶、喷水孔、鳃裂、脊线。返回 (位移, 鳃裂深度 0..1)。"""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    az = np.abs(z)
    sg = np.where(z < 0, -1, 1)
    e = np.sqrt((x - EYE[0]) ** 2 + (y - EYE[1]) ** 2 + (az - EYE[2]) ** 2)
    d = .013 * np.exp(-(e / .06) ** 2) + .006 * bump1(e, .033, .008) - .016 * np.exp(-(e / .024) ** 2)
    d += .004 * fbm(P + 5, .28, 4, 2) * smoothstep(1.4, .5, az)
    dark = np.zeros(x.shape)
    if top:
        d += .006 * np.exp(-(z / .022) ** 2) * smoothstep(.15, -.2, x) * smoothstep(-.78, -.6, x)
        d -= .009 * np.exp(-(z / .13) ** 2) * bump1(x, .56, .10)
        # 喷水孔：眼后上方一道小斜口
        u, v = (x - .478) + .5 * (az - .318), (az - .318) - .4 * (x - .478)
        q = np.sqrt((u / .021) ** 2 + (v / .0075) ** 2)
        d += -.011 * np.exp(-q ** 2) + .0025 * bump1(q, 1.5, .5)
        dark = np.maximum(dark, np.exp(-q ** 4))
        # 肩部肌肉与头颈交界的浅沟
        d -= .005 * bump1(x - .33 + .25 * az, 0, .035) * smoothstep(.36, .2, az)
        d -= .004 * bump1(az, .27 - .25 * (x - .2), .035) * smoothstep(-.45, -.1, x) * smoothstep(.4, .2, x)
    else:
        for k, (x0, a, b) in enumerate(GILL):
            w = np.interp(az, [a - .004, a + .02, a + .05, b - .045, b - .015, b + .004], [0, .55, 1, 1, .55, 0])
            wob = .0035 * noise(np.stack([z, z * 0 + k, z * 0], -1), .05, 7)
            q = slit(k, az) + wob - x            # 往尾侧为正
            fold = np.where(q < 0, np.exp(q / .032), 0) * .008
            cut = smoothstep(-.0005, .0055, q) * np.exp(-np.maximum(q - .0055, 0) / .019)
            d += w * (fold - .026 * cut)
            dark = np.maximum(dark, w * smoothstep(.001, .006, q) * np.exp(-np.maximum(q - .008, 0) / .010))
        d += -.007 * bump1(x, -.60, .03) * np.exp(-(z / .006) ** 2) + .004 * bump1(x, -.60, .045) * np.exp(-(z / .03) ** 2)      # 泄殖孔
        d += .006 * np.exp(-(z / .16) ** 2) * bump1(x, -.18, .2)
        d -= .004 * bump1(x, -.44 - .25 * az, .03) * smoothstep(.34, .1, az)       # 腰带
    return d, dark

def rig_at(P, part=0):
    r = np.zeros(P.shape[:-1] + (4,))
    r[..., 0] = np.clip((SNOUT - P[..., 0]) / (SNOUT - TIP), 0, 1)
    r[..., 1] = np.clip(np.abs(P[..., 2]) / B, 0, 1)
    r[..., 2] = part / 255
    return r

def skins(quick=False):
    s, rho, sf = surfaces(*((501, 300) if quick else (1101, 560)))
    ns, nt = len(s), len(rho)
    raw = [sheet(P, uv, flip=(k == 0)) for k, (P, uv, _) in enumerate(sf)]
    v = np.concatenate([g.v for g in raw]); f = np.concatenate([raw[0].f, raw[1].f + len(raw[0].v)])
    # 后缘上下两面不合并法线
    n = weld_normals(v, f).reshape(2, ns, nt, 3)
    out = []
    for k, (P, uv, xi) in enumerate(sf):
        d, dark = sink(P, n[k], k == 0)
        fade = smoothstep(1.0, .985, xi)
        P = P + n[k] * (d * fade)[..., None]
        out.append(Skin(s, rho, P, uv, rig_at(P), np.stack([xi, dark, np.broadcast_to(s[:, None], xi.shape), xi * 0 + k], -1), k, k == 0))
    top, bot = out
    # 口腔：上唇内卷 → 腔顶 → 咽 → 腔底 → 下唇
    m = np.abs(s) <= SM + 1e-9
    U, L, sm = top.P[m, 0], bot.P[m, 0], s[m]
    q = np.linspace(0, 1, 150)
    c = np.sqrt(np.clip(1 - (np.abs(sm) / SM) ** 3.4, 0, 1))
    D = .42 * np.clip(1 - (np.abs(sm) / SM) ** 3, 0, 1)
    qq = [0, .04, .08, .13, .27, .43, .5, .57, .73, .87, .92, .96, 1]
    C = np.empty((len(sm), len(q), 3))
    for i in range(len(sm)):
        h, dd, u, l = c[i], D[i], U[i], L[i]
        my = (u[1] + l[1]) / 2
        px = [u[0], u[0] - .007 * h, u[0] - .02 * h, u[0] - .02 * h - .08 * dd, u[0] - .45 * dd, u[0] - .9 * dd, u[0] - dd, l[0] - .9 * dd, l[0] - .45 * dd, l[0] - .02 * h - .08 * dd, l[0] - .02 * h, l[0] - .007 * h, l[0]]
        py = [u[1], u[1] - .008 * h, u[1] - .010 * h, u[1] - .002 * h, u[1] + .022 * h, u[1] - .012 * h, my, l[1] + .02 * h, l[1] - .022 * h, l[1] + .002 * h, l[1] + .011 * h, l[1] + .009 * h, l[1]]
        C[i, :, 0], C[i, :, 1], C[i, :, 2] = curve(qq, px)(q), curve(qq, py)(q), u[2] * (1 - .18 * np.sin(np.pi * q) ** 2)
    ru = (.012, .33, .212, .496)
    uv = np.stack(np.broadcast_arrays(ru[0] + (ru[2] - ru[0]) * ((sm + SM) / (2 * SM))[:, None], ru[1] + (ru[3] - ru[1]) * q[None]), -1)
    dep = np.sin(np.pi * q)[None] ** 1.0 * np.ones((len(sm), 1))
    cav = Skin(sm, q, C, uv, rig_at(C), np.stack([dep, np.broadcast_to(q[None], dep.shape), np.broadcast_to(sm[:, None], dep.shape), dep * 0], -1), 2, False)
    return top, bot, cav

# ------------------------------------------------------------------ 头鳍
class Horn(Fin):
    """头鳍：一片肉质薄桨沿长轴卷起。turn 为总卷角，axis 为轴线控制点（右侧坐标，sg 镜像）。"""
    def __init__(self, sg, axis, turn, width, body, flare, squash):
        super().__init__(None, None, None, body, flare, r_in=-.12, r_out=.42, uf=.16)
        self.sg, self.axis, self.turn, self.width, self.sq = sg, axis, turn, width, squash

    def raw(self, r, v):
        r, v = np.atleast_1d(np.asarray(r, float)), np.atleast_1d(np.asarray(v, float))
        rc = np.clip(r, 0, 1)
        t0 = unit(self.axis(np.array([.03])) - self.axis(np.array([0.])))
        ln = np.linalg.norm(self.axis(np.array([.03])) - self.axis(np.array([0.]))) / .03
        c = self.axis(rc) + np.minimum(r, 0)[:, None] * t0 * ln
        T = unit(self.axis(np.clip(rc + .02, 0, 1)) - self.axis(np.clip(rc - .02, 0, 1)))
        lat = np.array([0, 0, 1.])
        e2 = unit(lat - T * (T @ lat)[:, None]); e1 = np.cross(e2, T); e1 *= np.sign(e1[:, 1:2])
        w = np.linspace(0, 1, 241)
        r2, r1 = .042, .0125
        A = np.log((r2 + (r1 - r2) * w) / r2) / np.log(r1 / r2)
        go = smoothstep(.02, .55, rc)
        beta = mix(math.radians(90), math.radians(35), go)[:, None] + (self.turn(rc) * go)[:, None] * A[None]
        W = self.width(rc) * np.sqrt(np.clip(1 - np.clip((rc - .80) / .2, 0, 1) ** 2.2, 0, 1))
        st = W[:, None] / 240
        d1, d2 = -np.sin(beta), np.cos(beta)
        cum = lambda d: np.concatenate([np.zeros((len(r), 1)), np.cumsum((d[:, 1:] + d[:, :-1]) / 2 * st, 1)], 1)
        m1, m2 = cum(d1), cum(d2)
        m1, m2 = m1 - m1.mean(1, keepdims=True), m2 - m2.mean(1, keepdims=True)
        wv = (1 + np.cos(tau * v)) / 2
        sd = np.where(v < .5, 1., -1.)
        th = curve([0, .15, .35, .6, 1], [.046, .034, .015, .0085, .005])(rc)
        pf = np.sqrt(np.clip(1 - np.abs(2 * wv - 1) ** 5, 0, 1))
        th = np.minimum(th, W * .5)
        pick = lambda M: np.stack([np.interp(wv, w, M[i]) for i in range(len(r))])
        a = pick(m1) + sd * pf * th[:, None] * np.cos(pick(beta)); b = pick(m2) + sd * pf * th[:, None] * np.sin(pick(beta))
        b = b * mix(1, self.sq, smoothstep(.1, .5, rc))[:, None]
        P = c[:, None] + e1[:, None] * a[..., None] + e2[:, None] * b[..., None]
        P[..., 2] *= self.sg
        return P

def horn_ex(sg):
    def f(P, r, x, sd):
        v = np.broadcast_to(np.linspace(0, 1, P.shape[1])[None], r.shape)
        return np.stack([r, (1 + np.cos(tau * v)) / 2, np.where(v < .5, 1., -1.), r * 0 + sg], -1)
    return f

ax_r = path([0, .22, .5, .78, 1], [(.612, -.004, .282), (.705, -.008, .297), (.815, -.024, .300), (.925, -.052, .297), (.995, -.082, .283)])
ax_l = path([0, .22, .5, .78, 1], [(.612, -.006, .282), (.705, -.020, .297), (.795, -.070, .300), (.862, -.148, .292), (.890, -.215, .272)])

# ------------------------------------------------------------------ 组装
def rowset(kind):
    if kind == 0:
        h = np.unique(np.r_[SM * np.sin(np.linspace(0, math.pi / 2, 11)), np.linspace(SM, .245, 6), np.linspace(.252, .322, 12), np.linspace(.335, .9, 23), np.linspace(.9, 1, 10)])
        top = np.r_[0, .0022, .007, .015, .027, .043, .064, .092, .128, .17, .22, .28, .345, .41, .48, .55, .62, .69, .755, .815, .865, .91, .945, .972, .99, 1]
        side = top[[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25]]
        g = np.concatenate([RK[k] + np.array([-.022, -.0065, -.0003, .0036, .0088, .0185]) / 1.53 * 1.0 for k in range(5)])
        mid = np.unique(np.r_[0, .0022, .007, .015, .027, .043, .064, .092, .125, .155, g, .42, .45, .49, .54, .59, .635, .68, .72, .76, .80, .84, .875, .91, .94, .965, .985, 1])
        return h, top, side, mid, .30, 36, 17
    if kind == 1:
        h = np.unique(np.r_[SM * np.sin(np.linspace(0, math.pi / 2, 5)), .20, .235, .27, .305, .35, .42, .5, .58, .66, .74, .81, .87, .92, .96, .985, 1])
        top = np.r_[0, .012, .045, .11, .2, .32, .46, .62, .78, .91, .985, 1]
        g = np.concatenate([RK[k] + np.array([-.004, .006]) for k in range(5)])
        mid = np.unique(np.r_[0, .012, .045, .10, .155, g, .46, .62, .78, .91, .985, 1])
        return h, top, top, mid, .31, 12, 9
    h = np.r_[0, .09, SM, .235, .31, .42, .6, .78, .91, 1]
    top = np.r_[0, .03, .13, .32, .62, 1]
    return h, top, top, top, .32, 6, 5

def build(kind, sk, parts):
    top, bot, cav = sk
    if kind < 0:
        gs = [top.mesh(), bot.mesh(), cav.mesh()]
    else:
        h, tr, side, mid, cut, _, cq = rowset(kind)
        s = np.r_[-h[::-1], h[1:]]
        gs = [top.mesh(s, tr)]
        i = np.nonzero(np.abs(s) <= cut)[0]
        gs.append(bot.blocks([(s[:i[0]], side), (s[i], mid), (s[i[-1] + 1:], side)]) if len(mid) != len(side) or (mid != side).any() else bot.mesh(s, side))
        q = (1 - np.cos(np.linspace(0, math.pi, cq))) / 2 * .55 + np.linspace(0, 1, cq) * .45
        gs.append(cav.mesh(s[np.abs(s) <= SM + 1e-9], q))
    return fuse(*gs, *parts(kind))

def extras(body):
    # 朝嘴一侧圆角收窄，免得压到口角
    FL = lambda v: .026 - .017 * smoothstep(.52, .62, v) * smoothstep(.98, .88, v)
    R = Horn(1, ax_r, curve([0, .4, .75, 1], [3.0, 7.2, 8.2, 8.6]), curve([0, .3, .6, 1], [.128, .165, .160, .120]), body, FL, .78)
    L_ = Horn(-1, ax_l, curve([0, .4, .75, 1], [2.6, 3.3, 2.7, 2.0]), curve([0, .3, .6, 1], [.128, .175, .180, .125]), body, FL, .92)
    # 小背鳍：尾根上方
    dor = Fin(path([0, .5, .85, 1], [(-.655, .046, 0), (-.700, .083, 0), (-.735, .108, 0), (-.762, .115, 0)]), path([0, .5, .85, 1], [(-.765, .030, 0), (-.772, .070, 0), (-.776, .100, 0), (-.768, .114, 0)]), curve([0, .7, 1], [.0085, .005, .0015]), body, .010, r_out=.4)
    pel = []
    for sg in (1, -1):
        q = lambda *p, sg=sg: [(a, b, c * sg) for a, b, c in p]
        pel.append(Fin(path([0, .45, .8, 1], q((-.62, -.012, .165), (-.80, -.016, .178), (-.872, -.018, .165), (-.895, -.019, .130))), path([0, .45, .8, 1], q((-.70, -.012, .035), (-.82, -.016, .062), (-.880, -.018, .085), (-.897, -.019, .122))), curve([0, .5, 1], [.020, .012, .003]), None))
    tp = path([0, .06, .2, .45, .75, 1], [(-.60, .008, 0), (-.74, .006, 0), (-.95, .002, .004), (-1.25, -.006, .018), (-1.60, -.022, .010), (TIP, -.040, -.022)])
    tr = curve([0, .08, .16, .3, .6, 1], [.036, .034, .025, .0165, .0095, .0035])
    def f(kind):
        n = {-1: (150, 260, 220, 72, 60, 90, 60), 0: (25, 33, 30, 13, 9, 15, 20), 1: (12, 17, 13, 7, 5, 9, 8), 2: (6, 9, 6, 4, 3, 5, 5)}[kind]
        z7 = lambda P, r, x: rig_at(P, 7); z0 = lambda P, r, x: rig_at(P, 0)
        gs = [R.mesh(n[0], n[1], (.004, .822, .150, .996), z7, 3, horn_ex(1), flip=False), L_.mesh(n[0], n[1], (.850, .822, .996, .996), z7, 3, horn_ex(-1), flip=True)]
        t = np.linspace(0, 1, n[2]) ** 1.15
        gs.append(pipe(tp(t), tr(t), n[3] - 1, (.004, .505, .262, .572), lambda P, S, A: rig_at(P, 5), 4, swap=True))
        gs.append(dor.mesh(n[4], n[5], (.155, .930, .225, .996), z0, 5))
        for sg, p, u0 in ((1, pel[0], .775), (-1, pel[1], .885)):
            gs.append(p.mesh(max(n[4], 4), n[5], (u0, .36, u0 + .105, .495), z0, 6, flip=sg > 0))
        for sg, u0 in ((1, .775), (-1, .845)):
            c = EYE * [1, 1, sg]
            gs.append(ball(c + np.array([.003, -.001, -.004 * sg]), .0255, (.18, -.03, sg), n[6], (u0, .425 - .13, u0 + .062, .487 - .13), rig_at(c, 9), 9, cover=.6))
        return gs
    return f

# ------------------------------------------------------------------ 上色
rng = np.random.default_rng(11)
def spots():
    """腹面斑点：鳃间几块大的，腹部一片，翼后半部散布小点。"""
    q = [(.300, .012, .024), (.262, -.030, .018), (.236, .024, .015), (.205, -.006, .030), (.168, .032, .019), (.152, -.028, .022), (.120, .004, .016), (.345, -.020, .011), (.09, .045, .012), (.075, -.05, .015)]
    for _ in range(26):
        q.append((rng.uniform(-.62, .02), rng.normal(0, .13), .006 + .016 * rng.random() ** 2))
    for _ in range(58):
        z = rng.uniform(.18, 1.15) * rng.choice([-1, 1])
        te = np.interp(abs(z), TEz, TEx); le = np.interp(abs(z), LEz, LEx)
        q.append((te + (le - te) * rng.uniform(.10, .46), z, .005 + .015 * rng.random() ** 2.2))
    return np.array(q)
SPOT = spots()
SCAR = [(rng.uniform(-.5, .3), rng.uniform(.25, 1.5) * rng.choice([-1, 1]), rng.uniform(0, math.pi), rng.uniform(.02, .10), rng.uniform(.0006, .0014)) for _ in range(46)]

def scratches(P):
    o = np.zeros(len(P))
    for x, z, a, l, w in SCAR:
        dx, dz = P[:, 0] - x, P[:, 2] - z
        m = np.nonzero(np.abs(dx) + np.abs(dz) < l * 1.6)[0]
        u, v = dx[m] * math.cos(a) + dz[m] * math.sin(a), -dx[m] * math.sin(a) + dz[m] * math.cos(a)
        v = v + 8 * w * np.sin(u / l * 2 + a * 5)
        o[m] = np.maximum(o[m], np.exp(-(v / w) ** 2) * smoothstep(l, l * .5, np.abs(u)))
    return o

def back(P, soft):
    """背面黑褐色与肩部浅斑。"""
    x, z = P[:, 0], P[:, 2]
    wx, wz = .05 * fbm(P + 1.7, .22, 21, 4), .05 * fbm(P - 2.3, .22, 22, 4)
    X, A = x + wx, np.abs(z) + wz
    c = mix(rgb('#131416'), rgb('#282a2c'), np.clip(.5 + .75 * fbm(P, .30, 5, 5), 0, 1)[:, None])
    c = c * (1 + .22 * fbm(P, .035, 9, 3))[:, None]
    d = (.445 - .66 * (A - .30)) - X
    zi = np.interp(X, [-.5, -.2, 0, .2, .32, .44], [.13, .12, .125, .165, .215, .285])
    m = smoothstep(-.005, .055, d) * np.exp(-(np.maximum(d, 0) / .30) ** 1.35) * smoothstep(zi - .035, zi + .05, A) * smoothstep(1.02, .5, A)
    # 浅斑内部顺着肌肉走向的灰纹
    fib = fbm(np.stack([x * 9, z * 1.3, z * 0], -1), .16, 31, 3)
    m = np.clip(m * (.92 + .30 * fib), 0, 1)
    c = mix(c, mix(rgb('#8f9290'), rgb('#c6c8c3'), np.clip(.5 + .8 * fbm(P, .09, 33, 3), 0, 1)[:, None]), (m * .90)[:, None])
    tip = smoothstep(1.60, 1.76, A) * smoothstep(-.10, -.36, X)
    c = mix(c, rgb('#8d908e'), (tip * .55)[:, None])
    return c

def belly(P, soft, ex):
    x, z, az = P[:, 0], P[:, 2], np.abs(P[:, 2])
    c = mix(rgb('#d8d4c9'), rgb('#efece4'), np.clip(.55 + .7 * fbm(P, .22, 41, 4), 0, 1)[:, None])
    c = c * (1 + .05 * fbm(P, .03, 42, 3))[:, None]
    # 后缘与翼尖的烟灰色
    te, le = np.interp(az, TEz, TEx), np.interp(az, LEz, LEx)
    d = x - te + .035 * fbm(P, .10, 43, 4)
    w = np.interp(az, [0, .3, .5, .9, 1.4, 1.8], [.0, .012, .05, .085, .10, .12])
    m = np.exp(-(np.maximum(d, 0) / np.maximum(w, 1e-3)) ** 1.6) * smoothstep(.22, .5, az)
    c = mix(c, mix(rgb('#33373a'), rgb('#6d7070'), np.clip(d / .10, 0, 1)[:, None]), (m * .88)[:, None])
    tip = smoothstep(1.42, 1.76, az + .06 * fbm(P, .15, 44, 3))
    c = mix(c, rgb('#5c6061'), (tip * .7)[:, None])
    # 前缘背色翻下来一窄条，边不齐
    d = le - x + .012 * fbm(P, .05, 45, 3)
    m = smoothstep(.020, .003, d) * smoothstep(.36, .46, az)
    c = mix(c, rgb('#24272a'), m[:, None])
    # 头前与下颌淡灰
    c = mix(c, rgb('#a9aaa6'), (.45 * smoothstep(.60, .73, x + .02 * fbm(P, .08, 46, 3)) * smoothstep(.34, .2, az))[:, None])
    # 斑点
    q = np.stack([x, z], -1) + .0085 * np.stack([noise(P, .034, 51), noise(P, .034, 52)], -1) + .0022 * np.stack([noise(P, .012, 53), noise(P, .012, 54)], -1)
    t = cKDTree(SPOT[:, :2]); dd, j = t.query(q, k=3, workers=-1)
    rr = SPOT[j, 2]
    s = smoothstep(.10, -.16, (dd / rr - 1).min(1) * np.clip(rr[:, 0] / .012, .6, 1.4))
    c = mix(c, mix(rgb('#1d1f22'), rgb('#3a3c3e'), np.clip(.4 + noise(P, .03, 55), 0, 1)[:, None]), (s * .94)[:, None])
    # 鳃裂里面暗红褐，裂缘有灰边
    g = ex[:, 1]
    c = mix(c, rgb('#8b7f78'), np.clip(g * 1.8, 0, .55)[:, None])
    c = mix(c, rgb('#1a1211'), smoothstep(.35, .85, g)[:, None])
    return c

def flank(P):
    """头侧深浅交界，1 为背色。"""
    y, az = P[:, 1], np.abs(P[:, 2])
    b = -.020 + .030 * fbm(P, .085, 64, 3) - .030 * bump1(P[:, 0], .60, .07) + .016 * bump1(P[:, 0], .50, .05)
    return smoothstep(b - .020, b + .020, y), smoothstep(.50, .40, az) * smoothstep(.24, .40, P[:, 0])

def common(P, ex=None):
    """头侧通用皮肤色（头鳍根部、上下两片都用它，接缝处颜色连续）。"""
    w, _ = flank(P)
    return mix(belly(P, 0, np.zeros((len(P), 4)) if ex is None else ex), back(P, 0), w[:, None])

def shade(P, N, i):
    m, ex = i['mat'], i['ex']
    x, y, z = P.T
    col, rough, h = np.zeros((len(P), 3)), np.full(len(P), .60), np.zeros(len(P))
    # 皮肤共用的细颗粒与肌理
    h += .00030 * noise(P, .0062, 61) + .00020 * fbm(P, .02, 62, 3)
    # 翼上辐射软骨的极浅条纹
    q = m <= 1
    a = np.abs(z[q])
    ribs = np.sin((x[q] + .28 * a + .03 * fbm(P[q], .25, 63, 2)) / .034 * tau) * smoothstep(.45, .8, a) * smoothstep(1.7, 1.3, a) * np.clip(.35 + .9 * noise(P[q] * [1, 1, .35], .11, 67), 0, 1)
    h[q] += .00034 * ribs
    s = m == 0
    col[s] = back(P[s], 0)
    w, H = flank(P[s])
    q = np.nonzero((H > 0) & (w < 1))[0]
    j = np.nonzero(s)[0][q]
    col[j] = mix(col[j], common(P[j]), H[q][:, None])
    k = scratches(P[s]); col[s] = mix(col[s], rgb('#9b9d9b'), (k * .5)[:, None]); h[np.nonzero(s)[0]] -= .0004 * k
    dk = ex[s, 1]; col[s] = mix(col[s], rgb('#050506'), smoothstep(.3, .8, dk)[:, None])
    s = m == 1
    col[s] = belly(P[s], 0, ex[s])
    w, H = flank(P[s])
    q = np.nonzero((H > 0) & (w > 0))[0]
    j = np.nonzero(s)[0][q]
    col[j] = mix(col[j], common(P[j], ex[j]), H[q][:, None])
    # 口腔
    s = m == 2
    dep, qv = ex[s, 0], ex[s, 1]
    rake = .5 + .5 * np.sin((x[s] + .35 * z[s] ** 2) / .055 * tau)
    cc = ramp(dep, [(0, '#8f908c'), (.10, '#d6d2c8'), (.5, '#cfc6bc'), (.8, '#a08f86'), (.95, '#5b4a46'), (1, '#3a2d2b')])
    cc = cc * (1 - .72 * smoothstep(.45, .8, rake) * smoothstep(.42, .62, dep))[:, None]
    up = (qv < .5)
    lip = smoothstep(.10, .0, dep)
    cc = np.where((up & (lip > 0))[:, None], mix(cc, rgb('#2a2c2f'), (lip * .8)[:, None]), cc)
    col[s] = cc * (1 + .12 * fbm(P[s], .03, 65, 3))[:, None]; rough[s] = .36
    h[s] += .002 * rake * smoothstep(.3, .6, dep) + .0012 * fbm(P[s], .025, 66, 3)
    # 头鳍：外侧深，内侧白，边缘渐变
    s = m == 3
    r, w, sd = ex[s, 0], ex[s, 1], ex[s, 2]
    dk = back(P[s], 0)
    ww = w + .10 * fbm(P[s], .05, 71, 3)
    outer = mix(dk, rgb('#c4c3bd'), smoothstep(.52, .86, ww)[:, None])
    inner = mix(rgb('#dcd9d0'), rgb('#c4c3bd'), smoothstep(.72, 1.0, ww)[:, None])
    inner = mix(inner, rgb('#4b4e50'), (smoothstep(.25, .0, ww) * .8)[:, None])
    side = (sd > 0).astype(float)
    col[s] = mix(mix(inner, outer, side[:, None]), common(P[s]), smoothstep(.24, .04, r)[:, None])
    h[s] += .0007 * np.sin(w * 46 + 3 * noise(P[s], .06, 72)) * smoothstep(.15, .35, r)
    # 尾、背鳍、腹鳍
    s = (m == 4) | (m == 5)
    c4 = mix(rgb('#1a1c1f'), rgb('#34373a'), np.clip(.45 + .8 * fbm(P[s], .05, 73, 4), 0, 1)[:, None])
    under = (m[s] == 4) * smoothstep(-.2, -.8, N[s, 1]) * smoothstep(-1.1, -.8, x[s])
    col[s] = mix(c4, rgb('#b5b2a9'), (under * .8)[:, None])
    s = m == 6
    dn = smoothstep(.15, -.15, N[s, 1])
    col[s] = mix(mix(rgb('#1c1e21'), rgb('#33363a'), np.clip(.5 + fbm(P[s], .06, 74, 3), 0, 1)[:, None]), rgb('#d9d5cb') * (1 + .08 * fbm(P[s], .03, 75, 3))[:, None], dn[:, None])
    # 眼：深褐虹膜，横向月牙瞳孔
    s = m == 9
    ux, uy, uz = ex[s, 0], ex[s, 1], ex[s, 2]
    rr = np.sqrt(ux ** 2 + uy ** 2)
    iris = mix(rgb('#5a4632'), rgb('#2a1f17'), smoothstep(.2, .62, rr)[:, None]) * (1 + .35 * np.sin(np.arctan2(uy, ux) * 40 + 6 * noise(P[s], .004, 76)))[:, None] ** .5
    pup = smoothstep(.06, -.02, np.sqrt((ux / 1.5) ** 2 + ((uy - .10 + .55 * ux ** 2) / .75) ** 2) - .22)
    ec = mix(iris, rgb('#030304'), pup[:, None])
    ec = mix(ec, rgb('#0b0b0c'), smoothstep(.60, .72, rr)[:, None])
    col[s] = ec; rough[s] = .06; h[s] = 0
    rough = np.where(m == 9, rough, np.clip(rough + .06 * fbm(P, .05, 77, 3), .3, .75))
    return dict(color=np.clip(col, 0, 1), rough=rough, h=h)

VIEWS = dict(
    main=[(0, 89, 1.12), (0, -89, 1.12), (90, 0, 2.2), (60, 25, 1.3), (90, -8, 5, (.7, 0, 0)), (62, 12, 5, (.7, 0, .2)), (40, -50, 3.6, (.3, 0, 0)), (120, 20, 5, (.7, 0, -.2)), (215, 25, 3.5, (-.6, 0, 0))],
    horn=[(90, 0, 12, (.8, -.02, .29)), (0, 0, 12, (.8, -.02, .29)), (0, 88, 12, (.8, -.02, .29)), (150, 15, 12, (.8, -.02, .29)), (90, 0, 11, (.8, -.08, -.29)), (180, 0, 11, (.8, -.08, -.29)), (30, 20, 11, (.8, -.08, -.29)), (130, 25, 12, (.75, 0, -.29)), (50, -30, 12, (.75, 0, .29))],
    face=[(90, -6, 7, (.7, -.02, 0)), (90, 12, 9, (.7, 0, .2)), (70, -30, 8, (.6, 0, .1)), (20, 5, 16, (.55, 0, .34)), (0, 0, 20, (.55, 0, .34)), (45, 25, 9, (.5, .05, .3))],
    lip=[(90, -10, 24, (.73, -.06, .03)), (90, 5, 24, (.73, 0, .2)), (60, 10, 14, (.8, -.02, .29)), (110, 10, 14, (.8, -.06, -.29))],
    rear=[(200, 25, 6, (-.75, 0, 0)), (200, -25, 6, (-.75, 0, 0)), (270, 10, 6, (-.75, 0, 0)), (0, -89, 3, (.2, 0, 0)), (30, -55, 7, (.3, -.1, .15)), (0, -89, 3.4, (-.35, 0, .6))],
    belly=[(0, -89, 3, (.2, 0, 0)), (30, -55, 7, (.3, -.1, .15)), (0, -89, 3, (-.4, 0, .5)), (0, -89, 4, (-.2, 0, -1.2))])

def make(clay):
    sk = skins(clay)
    mid = fuse(sk[0].mesh(np.linspace(-1, 1, 276), sk[0].t[::5]), sk[1].mesh(np.linspace(-1, 1, 276), sk[1].t[::3]))
    ex_ = extras(Body(mid))
    lods = [finish(build(k, sk, ex_)) for k in (0, 1, 2)]
    if clay:
        return lods, None, [None] * 3
    tex = bake_pair(finish(build(-1, sk, ex_)), lods[0], 2048, shade)
    tint = [shaded(g, 32, .5, .22) for g in lods]
    for g, t in zip(lods, tint):      # 口腔里保留一点亮度，看得见鳃耙
        q = np.zeros(len(g.v), bool); q[g.f[g.mat == 2].ravel()] = True
        t[q, 3] = np.maximum(t[q, 3], .62)
    return lods, tex, tint

if __name__ == '__main__':
    run('manta', make, VIEWS, dict(rig='ray', length=round(SNOUT - TIP, 3), span=2 * B, joints={'5': [-.78, .006, 0], '7R': [.705, -.008, .297], '7L': [.705, -.02, -.297]}))
