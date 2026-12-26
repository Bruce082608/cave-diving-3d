"""鲸鲨（Rhincodon typus）9 m。头宽扁、口在最前端、口宽约 1 m；眼小、紧贴口角后；5 道大鳃裂；
每侧 3 条纵脊，最下一条接到尾柄侧棱；第一背鳍起点在体长 45%；尾上叶长约体长 1/4。"""
from _giants import *

TL, CG = 9.0, .42
X = lambda t: (CG - np.asarray(t, float)) * TL      # 体长分数 → x
T = lambda x: CG - np.asarray(x, float) / TL
K = .1290                                           # 贴图标尺：每米

# 各站上缘、下缘、半宽（米），t 为离吻端的体长分数
_t = np.array([0, .002, .006, .012, .022, .035, .05, .08, .12, .17, .22, .28, .34, .40, .46, .52, .58, .64, .70, .75, .785, .81, .835, .862])
_q = np.sqrt(_t)
f_ = lambda y: (lambda g: lambda t: g(np.sqrt(np.clip(t, 0, None))))(curve(_q, y))
TOP = f_([.098, .152, .190, .224, .260, .293, .327, .392, .474, .562, .632, .692, .728, .738, .716, .655, .565, .462, .356, .276, .232, .170, .088, .036])
BOT = f_([.118, .168, .208, .248, .294, .336, .376, .446, .526, .600, .650, .680, .682, .656, .612, .546, .464, .372, .272, .192, .148, .098, .042, .010])
WID = f_([.485, .512, .531, .545, .559, .571, .583, .608, .644, .684, .708, .716, .700, .664, .606, .530, .440, .350, .262, .204, .168, .124, .078, .030])
POW = curve([0, .03, .1, .2, .4, .7, .85], [2.5, 2.75, 2.7, 2.4, 2.2, 2.05, 2.0])

# 纵脊：角度（0 背 → 180 腹）与高度随 t 变化；列坐标 c 的锚点固定，网格列始终压在脊上
CR = np.array([.085, .165, .25])
PHI = [curve([0, .15, .3, .45, .6, .68, .85], [36, 35, 31, 27, 22, 17, 14]), curve([0, .15, .3, .5, .65, .75, .85], [63, 61, 57, 54, 55, 60, 62]), curve([0, .06, .16, .3, .5, .7, .79, .85], [91, 92, 88, 84, 85, 88, 90, 90])]
AMP = [curve([.13, .20, .30, .55, .66, .70], [0, .032, .046, .040, .016, 0]), curve([.17, .24, .34, .60, .72, .76], [0, .032, .048, .042, .020, 0]), curve([.215, .28, .38, .60, .70, .765, .80, .86], [0, .030, .044, .044, .054, .090, .074, .010])]

GT = np.array([.150, .1655, .181, .1965, .2115])        # 鳃裂中心 t
GA = [(56, 117), (55, 118), (56, 117), (58, 114), (63, 107)]
def slit(k, ph):
    q = (ph - 88) / 30
    return GT[k] - .0042 * q - .0030 * q ** 2

ET, EPH = .060, 92.        # 眼

def section(t, ph):
    """站位 t、角度 ph（度，可正可负，右侧为正）→ 坐标。"""
    a = np.radians(np.abs(ph)); sg = np.where(ph < 0, -1., 1.)
    c, s = np.cos(a), np.sin(a)
    e = 2 / POW(t)
    y = np.where(c > 0, TOP(t), BOT(t)) * np.sign(c) * np.abs(c) ** e
    z = WID(t) * np.abs(s) ** e
    k = 1 - smoothstep(0, .10, t)
    w = z / WID(t)
    x = X(t) - .235 * w ** 2.7 * k - .055 * smoothstep(0, .8, -c) * k
    y = y - .032 * w ** 4 * k
    # 腹部压平一点，两脊之间略平
    y = y + .05 * BOT(t) * smoothstep(-.80, -1, c) * smoothstep(.1, .25, t) * smoothstep(.7, .5, t)
    return np.stack(np.broadcast_arrays(x, y, z * sg), -1)

def angle(c, t):
    """列坐标 c∈[-.5,.5] → 角度，锚在三条脊上。c (n,)，t (m,n)。"""
    a = np.abs(c)
    k = [np.zeros_like(t), PHI[0](t), PHI[1](t), PHI[2](t), np.full_like(t, 180.)]
    b = np.r_[0, CR, .5]
    i = np.clip(np.searchsorted(b, a, 'right') - 1, 0, 3)
    J = np.arange(len(c))[None]
    A = np.stack(k, 0)
    w = (a - b[i]) / (b[i + 1] - b[i])
    # 脊以下按平滑过渡，不留折角
    return np.sign(c) * (A[i[None], np.arange(t.shape[0])[:, None], J] * (1 - w) + A[i[None] + 1, np.arange(t.shape[0])[:, None], J] * w)

TEND = .862
def body(nu, nc):
    tau_ = np.unique(np.r_[np.linspace(0, 1, 60) ** 2.2 * .05, np.linspace(.05, .24, int(nu * .42)), np.linspace(.24, TEND, int(nu * .5))])
    c = np.linspace(-.5, .5, nc)
    c[np.argmin(np.abs(c))] = 0
    t = np.broadcast_to(tau_[:, None], (len(tau_), nc)).copy()
    # 行跟着鳃裂走
    ph = angle(c, t)
    for j in range(nc):
        a = abs(np.interp(.18, tau_, ph[:, j]))
        w = smoothstep(30, 48, a) * smoothstep(140, 124, a)
        q = np.array([mix(GT[k], slit(k, a), w) for k in range(5)])
        t[:, j] = np.interp(tau_, np.r_[0, .115, GT, .255, TEND], np.r_[0, .115, q, .255, TEND])
    ph = angle(c, t)
    P = section(t, ph)
    return tau_, c, t, ph, P

def relief(t, ph, P):
    """脊、鳃裂、眼眶、喷水孔、鼻沟。返回 (大形, 细节, 暗度)。"""
    a = np.abs(ph)
    R = np.sqrt(P[..., 1] ** 2 + P[..., 2] ** 2)
    d = np.zeros(t.shape); f = np.zeros(t.shape); dark = np.zeros(t.shape)
    for k in range(3):
        q = np.abs(np.radians(a - PHI[k](t))) * R
        A = AMP[k](t)
        w = .040 + .012 * (k == 2)
        d += A * (np.exp(-(q / w) ** 1.5) - .16 * np.exp(-((q - .16) / .10) ** 2))
    d += .018 * np.exp(-(np.radians(a) * R / .045) ** 1.6) * smoothstep(.17, .24, t) * smoothstep(.70, .62, t)      # 背中线
    # 最下一条脊前段向下分出一支
    q = np.abs(np.radians(a - PHI[2](t) - np.interp(t, [.24, .34, .5, .62], [17, 15, 9, 2]))) * R
    d += .014 * np.exp(-(q / .045) ** 1.6) * smoothstep(.25, .31, t) * smoothstep(.60, .5, t)
    for k in range(5):
        a0, a1 = GA[k]
        w = np.interp(a, [a0 - 1.5, a0 + 4, a0 + 12, a1 - 10, a1 - 4, a1 + 1.5], [0, .55, 1, 1, .55, 0])
        q = (t - slit(k, a)) * TL + .008 * noise(np.stack([a / 9, a * 0 + k, np.sign(ph)], -1), 1., 7)
        d += w * (np.where(q < 0, np.exp(q / .075), 0) * .015 - .046 * smoothstep(-.0015, .014, q) * np.exp(-np.maximum(q - .014, 0) / .042))
        dark = np.maximum(dark, w * smoothstep(.002, .013, q) * np.exp(-np.maximum(q - .016, 0) / .017))
    # 眼：小，周围皮肤略鼓
    E = section(np.array([ET]), np.array([EPH]))[0]
    e = np.sqrt((P[..., 0] - E[0]) ** 2 + (P[..., 1] - E[1]) ** 2 + (np.abs(P[..., 2]) - E[2]) ** 2)
    d += .020 * np.exp(-(e / .080) ** 2) - .024 * np.exp(-(e / .026) ** 4) + .004 * bump1(e, .037, .010) * smoothstep(-.012, .02, P[..., 1] - E[1])
    f += .0012 * np.sin(e / .013 * tau + 2.2 * noise(P, .03, 12)) * bump1(e, .058, .014) * np.clip(.4 + noise(P, .045, 13), 0, 1)
    S = section(np.array([ET + .0165]), np.array([EPH - 7.]))[0]          # 喷水孔
    u, v = P[..., 0] - S[0], P[..., 1] - S[1]; u, v = .90 * u + .43 * v, -.43 * u + .90 * v - 9 * u ** 2
    q = np.sqrt((u / .021) ** 2 + (v / .0052) ** 2 + ((np.abs(P[..., 2]) - S[2]) / .08) ** 2)
    f += -.012 * np.exp(-q ** 2) + .003 * np.exp(-(u / .02) ** 2 - ((v - .010) / .006) ** 2); dark = np.maximum(dark, .80 * np.exp(-(q / .95) ** 4))
    # 鼻沟：上唇近口角处，外侧带短须
    x0 = a - 61 - (t - .003) * 900; q = np.sqrt((x0 / 1.5) ** 2 + ((t - .0022) / .0032) ** 2)
    f += -.012 * np.exp(-q ** 2) + .007 * np.exp(-((x0 - 3.2) / 1.6) ** 2 - ((t - .003) / .0035) ** 2) + .004 * np.exp(-((x0 + 3.0) / 1.6) ** 2 - ((t - .003) / .0035) ** 2)
    dark = np.maximum(dark, .62 * np.exp(-q ** 4))
    # 口角后的皱褶、鳃区和胸鳍前的浅皱
    f += .0035 * np.sin((t * TL + .10 * np.radians(a)) / .055 * tau + 2 * noise(P, .3, 8)) * bump1(a, 100, 16) * smoothstep(.02, .032, t) * smoothstep(.055, .042, t)
    f += .0022 * noise(P * [2.6, .7, .7], .09, 9) * smoothstep(.12, .15, t) * smoothstep(.26, .22, t) * smoothstep(40, 60, a)
    d += .010 * fbm(P + 4, .8, 10, 2) * smoothstep(.02, .08, t)
    return d, f, dark

def rig_at(P, part=0, y=0.):
    r = np.zeros(P.shape[:-1] + (4,))
    r[..., 0] = np.clip((X(0) - P[..., 0]) / TL, 0, 1); r[..., 1] = y; r[..., 2] = part / 255
    return r

def skins(quick=False):
    tu, c, t, ph, P = body(*((260, 241) if quick else (900, 801)))
    # 贴图坐标：长度方向取经线弧长，横向取自背中线起的弧长（腹中线剪开）
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=-1).mean(1))]
    m = len(c) // 2
    d = np.linalg.norm(np.diff(P, axis=1), axis=-1)
    A = np.concatenate([-np.cumsum(d[:, :m][:, ::-1], 1)[:, ::-1], np.zeros((len(tu), 1)), np.cumsum(d[:, m:], 1)], 1)
    uv = np.stack([.992 - L[:, None] * K + 0 * A, .312 + A * K], -1)
    g = sheet(P, uv)
    n = weld_normals(g.v, g.f).reshape(P.shape)
    if (n[len(tu) // 2, m] @ np.array([0, 1, 0])) < 0:
        n = -n
    lo, fi, dark = relief(t, ph, P)
    lip = smoothstep(0, .0012, t)
    Pm = P + n * (lo * lip)[..., None]
    ex = np.stack([L[:, None] + 0 * A, A, t, dark], -1)
    skin = Skin(tu, c, Pm, uv, rig_at(Pm), ex, 0, fine=Pm + n * (fi * lip)[..., None])
    # 口腔
    R = Pm[0]; q = np.linspace(0, 1, 140)
    cy = -.012
    key = [0, .05, .10, .16, .30, .50, .72, .90, 1]
    sy, sz, dx = curve(key, [1, .92, .87, .93, 1.25, 1.55, 1.25, .60, .0]), curve(key, [1, .988, .975, .965, .93, .86, .68, .38, .0]), curve(key, [0, -.007, -.028, -.075, -.22, -.52, -.86, -1.06, -1.10])
    C = np.stack([R[None, :, 0] * (1 - smoothstep(.1, .8, q))[:, None] + (X(0) - .10) * smoothstep(.1, .8, q)[:, None] + dx(q)[:, None], cy + (R[None, :, 1] - cy) * sy(q)[:, None], R[None, :, 2] * sz(q)[:, None]], -1)
    U = (c + .5)
    cuv = np.stack(np.broadcast_arrays(.655 + .335 * U[None], .905 + .09 * q[:, None]), -1)
    cav = Skin(q, c, C, cuv, rig_at(C), np.stack(np.broadcast_arrays(q[:, None], np.abs(c)[None] * 360, C[..., 2], C[..., 0]), -1), 2)
    return skin, cav

# ------------------------------------------------------------------ 鳍
def fins(bd):
    F = {}
    p = lambda ts, q: path(ts, q)
    F['dor'] = (Fin(p([0, .3, .6, .82, .94, 1], [(-.24, .655, 0), (-.475, .965, 0), (-.700, 1.215, 0), (-.862, 1.345, 0), (-.955, 1.385, 0), (-1.02, 1.378, 0)]),
                    p([0, .07, .16, .35, .6, .82, .94, 1], [(-1.02, .56, 0), (-1.165, .655, 0), (-1.085, .765, 0), (-1.005, .935, 0), (-1.012, 1.125, 0), (-1.050, 1.275, 0), (-1.062, 1.345, 0), (-1.04, 1.372, 0)]),
                    curve([0, .4, .85, 1], [.050, .034, .015, .006]), bd, .055, r_out=.45, uf=.14), 3, (.665, .630, .855, .790))
    F['dor2'] = (Fin(p([0, .4, .75, .93, 1], [(-2.06, .33, 0), (-2.22, .52, 0), (-2.345, .635, 0), (-2.415, .672, 0), (-2.455, .668, 0)]),
                     p([0, .1, .22, .5, .8, .94, 1], [(-2.42, .26, 0), (-2.525, .335, 0), (-2.455, .400, 0), (-2.430, .505, 0), (-2.455, .610, 0), (-2.475, .650, 0), (-2.465, .664, 0)]),
                     curve([0, .5, 1], [.024, .015, .004]), bd, .026, r_out=.5, uf=.16), 3, (.865, .630, .925, .705))
    F['ana'] = (Fin(p([0, .4, .75, .93, 1], [(-2.22, -.27, 0), (-2.40, -.47, 0), (-2.52, -.585, 0), (-2.585, -.622, 0), (-2.625, -.618, 0)]),
                    p([0, .1, .22, .5, .8, .94, 1], [(-2.56, -.17, 0), (-2.665, -.262, 0), (-2.60, -.335, 0), (-2.58, -.455, 0), (-2.612, -.560, 0), (-2.640, -.602, 0), (-2.634, -.615, 0)]),
                    curve([0, .5, 1], [.024, .015, .004]), bd, .026, r_out=.5, uf=.16), 4, (.930, .630, .990, .705))
    for g, i, nm in ((1, 1, 'R'), (-1, 2, 'L')):
        m = lambda q, g=g: [(a, b, c * g) for a, b, c in q]
        k = 0 if g > 0 else .012
        F['pec' + nm] = (Fin(p([0, .25, .5, .72, .88, .96, 1], m([(1.98, -.36, .52), (1.835, -.475, .86), (1.585, -.610, 1.175), (1.255, -.730, 1.440), (.955, -.810, 1.605), (.780, -.842, 1.672), (.655, -.858, 1.692)])),
                             p([0, .09, .20, .4, .65, .86, .96, 1], m([(1.33, -.47, .46), (1.135, -.525, .64), (1.165, -.560, .80), (1.090 + k, -.625, 1.035), (.915, -.735, 1.335), (.735, -.826, 1.572), (.665, -.853, 1.665), (.645, -.858, 1.688)])),
                             curve([0, .3, .7, 1], [.075, .050, .024, .007]), bd, .075, r_out=.33, uf=.13, up=(0, 1, 0), bend=lambda r, x: -.05 * np.sin(np.clip(r, 0, 1) * math.pi) * (x - .4)), i, (.005 + .165 * (i - 1), .630, .160 + .165 * (i - 1), .868))
        F['pel' + nm] = (Fin(p([0, .4, .75, .93, 1], m([(-.90, -.46, .27), (-1.06, -.585, .425), (-1.205, -.665, .53), (-1.29, -.695, .572), (-1.345, -.702, .580)])),
                             p([0, .12, .3, .6, .85, 1], m([(-1.30, -.40, .17), (-1.44, -.485, .265), (-1.375, -.550, .360), (-1.345, -.620, .465), (-1.355, -.680, .548), (-1.352, -.702, .578)])),
                             curve([0, .5, 1], [.034, .020, .005]), bd, .035, r_out=.42, uf=.16, up=(0, 1, 0)), 6, (.665 + .085 * (i - 1), .800, .742 + .085 * (i - 1), .895))
    # 尾鳍：上下两叶从尾柄内部的同一截面长出
    c0, c1 = (X(.772), .035, 0), (X(.868), .045, 0)
    F['cau'] = (Fin(p([0, .08, .2, .4, .6, .78, .9, .97, 1], [c0, (X(.788), .20, 0), (X(.815), .46, 0), (X(.862), .86, 0), (X(.908), 1.225, 0), (X(.950), 1.52, 0), (X(.977), 1.685, 0), (X(.992), 1.762, 0), (X(.9995), 1.788, 0)]),
                    p([0, .08, .2, .4, .6, .78, .9, .97, 1], [c1, (X(.8735), .185, 0), (X(.8820), .405, 0), (X(.9040), .775, 0), (X(.9335), 1.115, 0), (X(.9645), 1.400, 0), (X(.9850), 1.585, 0), (X(.9965), 1.715, 0), (X(1.), 1.775, 0)]),
                    curve([0, .15, .4, .75, 1], [.085, .062, .044, .022, .005]), None, pw=1.6), 5, (.005, .880, .400, .996))
    F['cal'] = (Fin(p([0, .1, .3, .55, .8, .94, 1], [c0, (X(.783), -.115, 0), (X(.805), -.375, 0), (X(.834), -.665, 0), (X(.866), -.925, 0), (X(.887), -1.055, 0), (X(.8985), -1.085, 0)]),
                    p([0, .1, .3, .55, .8, .94, 1], [c1, (X(.8655), -.075, 0), (X(.8650), -.275, 0), (X(.8715), -.545, 0), (X(.8865), -.830, 0), (X(.8990), -1.010, 0), (X(.9005), -1.075, 0)]),
                    curve([0, .15, .4, .75, 1], [.085, .055, .038, .020, .005]), None, pw=1.6), 5, (.410, .905, .650, .996))
    return F

def build(kind, sk, F):
    skin, cav = sk
    if kind < 0:
        gs, n = [skin.mesh(), cav.mesh()], dict(dor=(110, 130), dor2=(60, 70), ana=(60, 70), pec=(170, 160), pel=(80, 90), cau=(200, 130), cal=(130, 110), eye=48)
    else:
        if kind == 0:
            h = np.r_[0, .012, .035, .060, .074, .085, .096, .110, .130, .152, .165, .178, .195, .218, .232, .239, .2445, .25, .2555, .261, .268, .280, .296, .314, .334, .356, .380, .405, .43, .455, .478, .5]
            g = np.concatenate([GT[k] + np.array([-.055, -.013, -.0012, .0075, .021, .045]) / TL for k in range(5)])
            t = np.unique(np.r_[0, .0009, .0025, .005, .009, .014, .020, .027, .035, .043, .050, ET + np.array([-.0075, -.0052, -.0037, -.0024, -.0012, 0, .0012, .0024, .0037, .0052, .0075]), .072, .083, .094, .105, .117, .129, .138, g, .2235, .233, .245, np.arange(.26, .80, .0140), .80, .812, .824, .836, .849, TEND])
            q, n = np.r_[0, .03, .06, .11, .18, .30, .46, .64, .82, .94, 1], dict(dor=(22, 25), dor2=(12, 17), ana=(12, 17), pec=(32, 29), pel=(16, 19), cau=(38, 23), cal=(24, 21), eye=18)
        elif kind == 1:
            h = np.r_[0, .035, .066, .085, .104, .135, .165, .19, .222, .25, .28, .32, .37, .43, .5]
            g = np.concatenate([GT[k] + np.array([-.0009, .0045]) for k in range(5)])
            t = np.unique(np.r_[0, .003, .010, .022, .040, .060, .082, .11, .137, g, .235, .27, .30, .335, .37, .41, .45, .49, .53, .57, .61, .65, .69, .725, .755, .785, .815, .84, TEND])
            q, n = np.r_[0, .08, .25, .55, .85, 1], dict(dor=(10, 13), dor2=(6, 9), ana=(6, 9), pec=(14, 15), pel=(7, 9), cau=(17, 13), cal=(11, 11), eye=8)
        else:
            h, t = np.r_[0, .085, .165, .25, .34, .43, .5], np.r_[0, .006, .025, .06, .12, .20, .30, .41, .52, .62, .71, .77, .82, TEND]
            q, n = np.r_[0, .3, 1], dict(dor=(6, 7), dor2=(3, 5), ana=(3, 5), pec=(7, 7), pel=(4, 5), cau=(9, 7), cal=(6, 7), eye=0)
        c = np.r_[-h[::-1], h[1:]]
        gs = [skin.mesh(t, c), cav.mesh(q, c)]
    # 朝向：脊背法线朝上、口腔朝内
    a = gs[0]; j = np.argmax(a.v[a.f].mean(1)[:, 1] * (np.abs(a.v[a.f].mean(1)[:, 0]) < 1)); w = a.v[a.f[j]]
    if np.cross(w[1] - w[0], w[2] - w[0])[1] < 0:
        for g in gs[:1]:
            g.f, g.uv = g.f[:, ::-1], g.uv[:, ::-1]
    a = gs[1]; m = a.v[a.f].mean(1); j = np.argmax(m[:, 1]); w = a.v[a.f[j]]
    if np.cross(w[1] - w[0], w[2] - w[0])[1] > 0:
        a.f, a.uv = a.f[:, ::-1], a.uv[:, ::-1]
    for k, (F_, part, rect) in F.items():
        nu, nv = n[k[:3]] if k not in n else n[k]
        gs.append(F_.mesh(nu, nv, rect, (lambda P, r, x, part=part: rig_at(P, part, r if part != 5 else np.clip(r * .85 + .25 * x * smoothstep(0, .3, r), 0, 1))), 10 + part, lambda P, r, x, sd, k=k: np.stack([r, x, sd, r * 0 + (k == 'dor2') + 2 * (k == 'cal')], -1)))
    if n['eye']:
        for g in (1, -1):
            E = section(np.array([ET]), np.array([EPH]))[0] * [1, 1, g]
            gs.append(ball(E + np.array([0, 0, -.0065 * g]), .0275, (.12, .02, g), n['eye'], (.93 + .032 * (g < 0), .72, .958 + .032 * (g < 0), .748), rig_at(E, 9), 9, cover=.55))
    return fuse(*gs)

VIEWS = dict(
    main=[(0, 4, .80), (180, 18, .80), (90, 2, 4.6, (3, 0, 0)), (55, 12, 3.2, (2.6, 0, 0)), (0, 88, .80), (30, -30, .95), (20, 5, 5, (2.6, 0, .5)), (65, 25, 5, (3.2, 0, 0)), (200, 15, 3, (-3.6, .3, 0))],
    head=[(90, 0, 6, (3.5, 0, 0)), (60, 5, 6, (3.4, 0, .3)), (0, 0, 7, (3.0, 0, .5)), (0, 88, 5, (2.9, 0, 0)), (90, -35, 6, (3.4, 0, 0)), (0, 2, 22, (3.24, -.02, .55))],
    fins=[(10, 25, 4, (1.3, -.6, 1.1)), (0, 10, 5, (-.6, .9, 0)), (0, 0, 3, (-3.9, .3, 0)), (10, -20, 4, (-1.4, -.4, 0)), (150, 30, 4, (1.3, -.3, -.9)), (40, -40, 4, (1.5, -.5, .8))],
    trunk=[(0, 8, 2.2, (.2, 0, 0)), (180, 30, 2.2, (.2, 0, 0)), (0, 88, 1.8, (0, 0, 0)), (30, 25, 3, (.8, .3, .4))],
    lod=[(0, 4, .80), (55, 12, 3.0, (2.6, 0, 0)), (0, 88, .80), (215, 15, 1.0)])

# ------------------------------------------------------------------ 花纹（S 沿身长弧长，A 自背中线起的弧长，米）
rng = np.random.default_rng(5)
S_T = lambda t: np.asarray(t) * TL * 1.012
def columns():
    """躯干的竖条位置：间距先大后小，各有抖动。"""
    x, out = S_T(.198), []
    while x < S_T(.83):
        t = x / S_T(1.)
        out.append(x); x += np.interp(t, [.2, .28, .5, .66, .82], [.19, .27, .275, .20, .13]) * rng.uniform(.90, 1.10)
    return np.array(out)
BAR = columns()
def half_girth(t):
    return np.pi * np.sqrt((((TOP(t) + BOT(t)) / 2) ** 2 + WID(t) ** 2) / 2) * 1.03
def body_spots():
    q, out = np.empty((0, 3)), []
    # 头部：密而小，随机
    for _ in range(26000):
        t = rng.uniform(.0025, .215); a = rng.uniform(-1, 1) * half_girth(max(t, .02)) * .66
        g = np.interp(t, [0, .05, .12, .17, .215], [.050, .060, .070, .088, .110])
        x = S_T(t)
        if len(q) and (np.hypot(q[:, 0] - x, q[:, 1] - a) < .5 * (q[:, 2] + g)).any():
            continue
        q = np.concatenate([q, [[x, a, g]]])
        out.append((x, a, g * rng.uniform(.13, .225), rng.uniform(0, 3.1), rng.uniform(1, 1.35), rng.uniform(.7, 1)))
    # 躯干：竖条之间成列，隔列错半格
    for k in range(len(BAR) - 1):
        w = BAR[k + 1] - BAR[k]; t = BAR[k] / S_T(1.)
        n = 2 if w > .235 and rng.random() < .55 else 1
        for m in range(n):
            x0 = BAR[k] + w * ((m + 1) / (n + 1) if n > 1 else .5)
            step = np.interp(t, [.2, .3, .55, .7, .82], [.105, .135, .135, .095, .062]) * (1 if n == 1 else 1.04)
            a = -half_girth(t) * .72 + step * ((k + m) % 2) * .5
            while a < half_girth(t) * .72:
                if rng.random() < .94:
                    r = step * rng.uniform(.155, .262) * (.80 if n > 1 else 1)
                    out.append((x0 + rng.normal(0, .017), a + rng.normal(0, .016), r, rng.uniform(0, 3.1), rng.uniform(1, 1.45), rng.uniform(.72, 1)))
                a += step * rng.uniform(.92, 1.08)
    return np.array(out)
SPOT = body_spots()
NICK = [(rng.uniform(1.0, 6.6), rng.uniform(-1.5, 1.5), rng.uniform(0, 3.1), rng.uniform(.05, .30), rng.uniform(.0025, .005)) for _ in range(34)]

def hide(P, S, A, t, ph):
    """背侧花纹，返回（底色加斑纹, 花纹强度）。"""
    c = mix(rgb('#2c353c'), rgb('#46515a'), np.clip(.45 + .8 * fbm(P, .75, 5, 5), 0, 1)[:, None])
    c = mix(c, rgb('#5a6267'), (.62 * smoothstep(55, 108, np.abs(ph)))[:, None])
    c = mix(c, rgb('#4d4a45'), (.28 * np.clip(.35 + fbm(P + 7, 1.3, 6, 3), 0, 1))[:, None])
    c = c * (1 + .13 * fbm(P, .055, 9, 4))[:, None]
    q = np.stack([S, A], -1) + .010 * np.stack([noise(P, .07, 51), noise(P, .07, 52)], -1) + .0035 * np.stack([noise(P, .022, 53), noise(P, .022, 54)], -1)
    T_ = cKDTree(SPOT[:, :2]); dd, j = T_.query(q, k=2, workers=-1)
    s = np.zeros(len(P))
    for k in range(2):
        w = SPOT[j[:, k]]
        u, v = q[:, 0] - w[:, 0], q[:, 1] - w[:, 1]
        a, b = u * np.cos(w[:, 3]) + v * np.sin(w[:, 3]), -u * np.sin(w[:, 3]) + v * np.cos(w[:, 3])
        d = np.sqrt((a / w[:, 4]) ** 2 + b ** 2 * w[:, 4])
        s = np.maximum(s, smoothstep(w[:, 2] + .0045, w[:, 2] - .0045, d) * w[:, 5])
    # 竖条：粗细不匀、时断时续，过脊处常断开
    wob = S + .085 * noise(np.stack([A / .38, S / .45, np.sign(A)], -1), 1., 55) + .022 * noise(P, .12, 56)
    i = np.clip(np.searchsorted(BAR, wob), 1, len(BAR) - 1)
    d = np.minimum(np.abs(wob - BAR[i - 1]), np.abs(BAR[i] - wob))
    wd = np.interp(t, [.2, .3, .55, .8], [.0070, .0105, .0105, .0062]) * (1 + .75 * noise(P, .13, 57))
    gap = smoothstep(-.12, .16, fbm(np.stack([S / .16, A / .21, np.sign(A)], -1), 1., 58, 3) + .10 * noise(np.stack([i * 1.7, A / .6, i * .3], -1), 1., 69))
    bar = smoothstep(wd + .005, wd - .004, d) * gap * smoothstep(S_T(.185), S_T(.215), S) * np.clip(.42 + .38 * noise(np.stack([S / .30, A / .35, np.sign(A)], -1), 1., 68), .10, .8)
    # 脊上的浅色细线，断续
    R = np.maximum(half_girth(np.clip(t, .02, .86)) / np.pi, .05)
    ln = np.zeros(len(P))
    for k in range(3):
        e = np.abs(np.radians(np.abs(ph) - PHI[k](t))) * R
        ln = np.maximum(ln, smoothstep(.0125, .004, e) * np.clip(AMP[k](t) / .03, 0, 1) * smoothstep(-.02, .26, fbm(np.stack([S / .24, S * 0 + k, np.sign(A)], -1), 1., 59, 2)) * .46)
    # 鳃区短乱纹
    m = smoothstep(.135, .15, t) * smoothstep(.235, .215, t) * smoothstep(40, 58, np.abs(ph))
    sq = np.abs(noise(np.stack([S / .075, A / .21, S * 0], -1), 1., 60))
    ln = np.maximum(ln, smoothstep(.055, .02, sq) * m * .55)
    s = np.maximum(s, np.maximum(bar, ln)) * np.clip(.90 + .35 * fbm(P, .03, 61, 3), 0, 1)
    pale = mix(rgb('#a9b0ae'), rgb('#dfe2dc'), np.clip(.5 + .7 * noise(P, .16, 62), 0, 1)[:, None])
    return mix(c * (1 - .16 * (1 - s) * smoothstep(.05, .0, dd[:, 0] - SPOT[j[:, 0], 2]))[:, None], pale, (s * .90)[:, None]), s

def under(P):
    c = mix(rgb('#cfcdc3'), rgb('#efede5'), np.clip(.55 + .7 * fbm(P, .5, 41, 4), 0, 1)[:, None])
    return c * (1 + .06 * fbm(P, .06, 42, 3))[:, None]

def finspots(u, v, side, cell, r, seed):
    """鳍面散布的浅点：细胞噪声取一层，点的大小自然不等。"""
    q = np.stack([u, v, side * 7.3 + .5 * cell], -1)
    q = q + .06 * cell * np.stack([noise(q, cell * .6, seed), noise(q, cell * .6, seed + 1), 0 * u], -1)
    d, _, k = worley(q, cell, seed, .62)
    rr = r * (.72 + .5 * k)
    return smoothstep(rr + .055, rr - .055, d)

def shade(P, N, i):
    m, ex = i['mat'], i['ex']
    col, rough, h = np.zeros((len(P), 3)), np.full(len(P), .62), np.zeros(len(P))
    h += .00045 * noise(P, .013, 63) + .0009 * fbm(P, .06, 64, 3)
    s = np.nonzero(m == 0)[0]
    p, S, A, t, dk = P[s], ex[s, 0], ex[s, 1], ex[s, 2], ex[s, 3]
    ph = np.degrees(np.arctan2(p[:, 2], p[:, 1] + 1e-9))
    a = np.abs(ph)
    c, sp = hide(p, S, A, t, ph)
    # 背腹交界：深色先碎成斑块再消失
    edge = np.interp(t, [0, .02, .06, .12, .2, .3, .5, .65, .76, .86], [84, 97, 106, 108, 104, 105, 110, 122, 140, 150])
    n = 17 * fbm(p * [.6, 1, 1], .30, 43, 4) + 9 * fbm(p * [1, .6, .6], .085, 44, 3)
    w = smoothstep(edge + 13, edge - 9, a + n)
    u = under(p)
    u = mix(u, rgb('#8c9193'), (.35 * smoothstep(edge + 34, edge + 4, a))[:, None])
    c = mix(u, c, w[:, None])
    # 上唇一线深色，下唇灰白
    lip = smoothstep(.0045, .0008, t)
    c = mix(c, np.where((a < 90)[:, None], rgb('#39434a'), rgb('#b7b7b0')), (lip * .8)[:, None])
    c = mix(c, rgb('#7a6f69'), np.clip(dk * 1.3, 0, .55)[:, None]); c = mix(c, rgb('#140f0f'), smoothstep(.35, .85, dk)[:, None])
    # 擦痕
    k = np.zeros(len(s))
    for x0, a0, an, l, wd in NICK:
        dx, dy = S - x0, A - a0
        j = np.nonzero(np.abs(dx) + np.abs(dy) < l * 1.5)[0]
        uu, vv = dx[j] * math.cos(an) + dy[j] * math.sin(an), -dx[j] * math.sin(an) + dy[j] * math.cos(an)
        k[j] = np.maximum(k[j], np.exp(-((vv + 5 * wd * np.sin(uu / l * 3 + an)) / wd) ** 2) * smoothstep(l, l * .4, np.abs(uu)))
    c = mix(c, rgb('#9da3a3'), (k * .42)[:, None]); h[s] -= .0012 * k
    rough[s] = mix(rough[s], 1., smoothstep(.3, .8, dk))
    col[s] = c
    # 口腔：唇内灰白，往里是一排排黑色滤片
    s = np.nonzero(m == 2)[0]
    q, an, z = ex[s, 0], ex[s, 1], ex[s, 2]
    cc = ramp(q, [(0, '#8d918f'), (.07, '#a7a59d'), (.18, '#b9b2a8'), (.45, '#b3a99f'), (.75, '#857873'), (1, '#3a302f')])
    cc = np.where((an < 90)[:, None], mix(cc, rgb('#39434a'), (smoothstep(.06, .01, q) * .8)[:, None]), cc)
    pad = smoothstep(.34, .44, q) * smoothstep(.90, .74, q)
    slat = smoothstep(-.25, .35, np.sin(q * 92)) * smoothstep(.97, .80, np.abs(np.sin(z * 9.5)))
    cc = mix(cc, rgb('#1d1a1b'), (pad * slat * .85)[:, None])
    teeth = bump1(q, .105, .016) * (.5 + .5 * np.sin(an * 7.5) * np.sin(q * 900))
    cc = mix(cc, rgb('#d6d2c6'), (teeth * .55)[:, None])
    col[s] = cc * (1 + .12 * fbm(P[s], .08, 65, 3))[:, None]; rough[s] = .42
    h[s] += .006 * pad * slat + .003 * teeth + .003 * fbm(P[s], .07, 66, 3)
    # 鳍
    for part in range(1, 7):
        s = np.nonzero(m == 10 + part)[0]
        if not len(s):
            continue
        p, r, xx, kind = P[s], ex[s, 0], ex[s, 1], ex[s, 3]
        base = mix(rgb('#313b42'), rgb('#4a555d'), np.clip(.45 + .8 * fbm(p, .4, 71, 4), 0, 1)[:, None]) * (1 + .12 * fbm(p, .05, 72, 3))[:, None]
        pale = mix(rgb('#a9b0ae'), rgb('#dcdfd9'), np.clip(.5 + noise(p, .1, 73), 0, 1)[:, None])
        if part in (1, 2, 6):
            sp = finspots(p[:, 0], p[:, 2], np.sign(p[:, 2]), .082 if part < 3 else .068, .285, 74) * smoothstep(.95, .70, r) * smoothstep(1.0, .86, xx)
            top = mix(base, pale, (sp * .86)[:, None])
            top = mix(top, rgb('#7d8688'), (.55 * smoothstep(.80, .98, xx))[:, None])
            low = mix(under(p), rgb('#6f7779'), np.clip(.75 * smoothstep(.72, 1., xx + .08 * fbm(p, .12, 75, 3)) + .6 * smoothstep(.72, 1.02, r), 0, .85)[:, None])
            w = smoothstep(-.12, .12, N[s, 1] + .10 * fbm(p, .10, 76, 3))
            c = mix(low, top, w[:, None])
        else:
            sg = np.where(N[s, 2] > 0, 1., -1.)
            cell = {3: .086, 4: .066, 5: .078}[part]
            sp = finspots(p[:, 0], p[:, 1], sg, cell, .275, 77 + part) * smoothstep(1.02, .85, xx + .1 * r)
            c = mix(base, pale, (sp * .84)[:, None])
            if part == 3:       # 背鳍上几道斜的浅条
                b = np.abs(np.sin((p[:, 0] + .42 * p[:, 1] + .03 * noise(p, .2, 78)) / .235 * math.pi))
                c = mix(c, pale, (smoothstep(.12, .03, b) * smoothstep(-.25, .1, fbm(p, .2, 79, 2)) * .55 * (1 - sp))[:, None])
            c = mix(c, rgb('#79827f'), (.45 * smoothstep(.84, 1., xx))[:, None])
            if part == 4:
                c = mix(c, under(p), (.55 * smoothstep(.5, .0, r))[:, None])
        # 根部与身体同色
        col[s] = c
        h[s] += .0003 * np.sin((xx + .05 * noise(p, .25, 80)) * 46) * smoothstep(.2, .5, r)
    s = np.nonzero(m == 9)[0]
    ux, uy = ex[s, 0], ex[s, 1]
    r = np.sqrt(ux ** 2 + uy ** 2); an = np.arctan2(uy, ux)
    iris = mix(rgb('#37332c'), rgb('#1b1d1f'), np.clip(.4 + .7 * noise(np.stack([an * 3, r * 4, r * 0], -1), .7, 81), 0, 1)[:, None])
    e = mix(iris, rgb('#030304'), smoothstep(.10, -.08, r - .50)[:, None])
    col[s] = mix(e, rgb('#15181b'), smoothstep(.56, .70, r)[:, None]); rough[s] = .07; h[s] = 0
    return dict(color=np.clip(col, 0, 1), rough=np.where(m == 9, rough, np.clip(rough + .06 * fbm(P, .2, 82, 3), .35, 1)), h=h)

def make(clay):
    sk = skins(clay)
    mid = fuse(sk[0].mesh(sk[0].s[::3 if clay else 8], np.linspace(-.5, .5, 121)))
    mid.f = mid.f if weld_normals(mid.v, mid.f)[len(mid.v) // 2] @ np.array([0, 1, 0]) > 0 else mid.f[:, ::-1]
    F = fins(Body(mid))
    lods = [finish(build(k, sk, F)) for k in (0, 1, 2)]
    if clay:
        return lods, None, [None] * 3
    tex = bake_pair(finish(build(-1, sk, F)), lods[0], 2048, shade)
    return lods, tex, [shaded(g, 32, 1.2, .3) for g in lods]

if __name__ == '__main__':
    run('whaleshark', make, VIEWS, dict(rig='fish', length=TL))
