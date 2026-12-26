"""玳瑁（Eretmochelys imbricata），背甲长 0.85 m、宽 0.63 m。头窄长，喙尖下钩，前额鳞两对；
椎盾 5、肋盾 4 对、缘盾 12 对，前压后像叠瓦，后缘锯齿；前肢长约背甲 0.55，前缘两枚爪；腹甲奶黄，有纵棱。"""
from _giants import *
from scipy.spatial import Delaunay
from scipy.interpolate import RegularGridInterpolator

rng = np.random.default_rng(23)
SNOUT, TAIL = .620, -.505
XC = -.02                     # 背甲中心（极坐标原点）
R2D = 180 / math.pi

# ------------------------------------------------------------------ 背甲外形
_rt = np.array([(.378, 0), (.379, .028), (.374, .062), (.360, .104), (.333, .152), (.290, .202), (.218, .256), (.115, .296), (.0, .3125), (-.10, .308), (-.20, .283), (-.29, .238), (-.365, .176), (-.415, .110), (-.445, .052), (-.452, 0)])
_a = np.arctan2(_rt[:, 1], _rt[:, 0] - XC)
_r = np.hypot(_rt[:, 1], _rt[:, 0] - XC)
_ro = CubicSpline(np.r_[-_a[1:4][::-1], _a, 2 * math.pi - _a[-4:-1][::-1]], np.r_[_r[1:4][::-1], _r, _r[-4:-1][::-1]])
def RO(th):
    """平滑外缘半径，th 弧度，0 朝前，正为右侧。左侧略窄一点。"""
    a = np.abs((np.asarray(th, float) + math.pi) % tau - math.pi)
    return _ro(a) * (1 + .006 * np.sin(3 * np.asarray(th) + .6))
# 缘盾分界（右 12、左 12，各自抖动）
def _bounds(sd):
    w = np.array([.72, .86, .96, 1, 1.04, 1.08, 1.1, 1.08, 1.06, 1.02, .96, .84]) * (1 + .05 * rng.normal(size=12))
    a = np.linspace(0, math.pi, 1500); q = np.stack([np.cos(a), np.sin(a)], 1) * _ro(a)[:, None]
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    s0 = np.interp(.150, a, L)
    return sd * np.interp(s0 + (L[-1] - s0) * np.r_[0, np.cumsum(w)] / w.sum(), L, a)
MB = {1: _bounds(1), -1: _bounds(-1)}
SAW = np.array([.001, .0015, .002, .003, .005, .0075, .0105, .0135, .016, .0175, .0165, .0135])
def saw(th):
    """后缘锯齿：每块缘盾后角外凸。"""
    th = (np.asarray(th, float) + math.pi) % tau - math.pi
    e = np.zeros(th.shape)
    for sd in (1, -1):
        b = np.abs(MB[sd]); a = np.where(th * sd >= 0, np.abs(th), -1)
        i = np.clip(np.searchsorted(b, a, 'right') - 1, 0, 11)
        q = (a - b[i]) / (b[i + 1] - b[i])
        k = np.array([1, 1.1, .9, 1, .95, 1.05, 1, 1.1, .82, 1.08, 1, .9])[(i * 5 + (sd < 0) * 3) % 12]
        e += np.where(a >= b[0], SAW[i] * k * (np.clip(q, 0, 1) ** 1.7 * smoothstep(1.0, .90, q) * 1.35 - .25), 0)
    return e
TIPQ = .915
TIPS = np.concatenate([MB[k][:-1] + TIPQ * np.diff(MB[k]) for k in (1, -1)])
RS = lambda th: RO(th) + saw(th)

# 三个方向的高度剖面（沿半径 0 中心 → 1 外缘）
_k = [0, .25, .45, .65, .8, .9, 1, 1.08]
_f, _s, _b = (curve(_k, y) for y in ([.168, .163, .150, .125, .096, .067, .031, .006], [.168, .162, .146, .116, .082, .053, .020, .002], [.168, .160, .140, .108, .075, .049, .022, .010]))
def base(x, z):
    x, z = np.asarray(x, float), np.asarray(z, float)
    th = np.arctan2(z, x - XC); r = np.hypot(z, x - XC)
    p = np.clip(r / RO(th), 0, 1.08)
    c, s2 = np.cos(th), np.sin(th) ** 2
    y = np.where(c > 0, _f(p), _b(p)) * c * c + _s(p) * s2
    y = y + .0055 * np.exp(-(z / .013) ** 2) * smoothstep(.30, .05, x) * smoothstep(-.44, -.36, x)      # 中脊
    return y + .0022 * noise(np.stack([x, x * 0, z], -1), .22, 3)

# ------------------------------------------------------------------ 盾片：平面多边形
def ring(th):
    """缘盾内圈。"""
    th = np.asarray(th, float)
    m = np.interp(np.abs(th) * R2D, [0, 20, 60, 110, 150, 180], [.054, .054, .058, .064, .070, .074])
    m = m + .0035 * np.sin(th * 12.5 + 1) * smoothstep(.2, .6, np.abs(th))
    r = RO(th) - m
    return np.stack([XC + r * np.cos(th), r * np.sin(th)], -1)
rim = lambda th: np.stack([XC + RS(th) * np.cos(th), RS(th) * np.sin(th)], -1)

def seg(a, b, bulge=0., n=60, via=None):
    """两点间的弧线，bulge 向后（-x）拱。"""
    t = np.linspace(0, 1, n)[:, None]
    a, b = np.asarray(a, float), np.asarray(b, float)
    if via is not None:         # 尖拱：经过中点的二次曲线
        c = 2 * np.asarray(via, float) - (a + b) / 2
        p = (1 - t) ** 2 * a + 2 * t * (1 - t) * c + t ** 2 * b
        q = np.where(t < .5, a + (np.asarray(via) - a) * 2 * t, np.asarray(via) + (b - np.asarray(via)) * (2 * t - 1))
        return p * .55 + q * .45
    d = b - a; m = np.array([-d[1], d[0]]) / np.linalg.norm(d); m = m if m[0] < 0 else -m
    return a + d * t + m * bulge * 4 * t * (1 - t)

def scutes():
    """返回列表：dict(name, front=[折线], rear=[折线], free=[折线], loop, focus)。"""
    j = lambda p, s=.0035: np.asarray(p, float) + rng.normal(0, s, 2)
    Q, Lc, RG = {}, {}, {}
    for sd in (1, -1):
        m = np.array([1, sd])
        Q[sd] = [j(p) * m for p in ((.206, .047), (.041, .046), (-.118, .042), (-.262, .035))]
        Lc[sd] = [j(p) * m for p in ((.112, .100), (-.045, .099), (-.196, .086))]
        RG[sd] = sd * (np.radians([12.9, 66.5, 104.0, 138.0, 164.5]) + rng.normal(0, .012, 5))
    ap = [np.array(p) + np.array([0, rng.normal(0, .003)]) for p in ((.180, 0), (.016, 0), (-.144, 0), (-.286, 0))]
    E = {}
    arc = lambda a, b, n=80: ring(np.linspace(a, b, n))
    for sd in (1, -1):
        q, l, g = Q[sd], Lc[sd], RG[sd]
        E['v1c1', sd] = seg(ring(g[0]), q[0], .004)
        for i in range(3):      # 椎盾 i+2 的前侧边、后侧边，肋盾横缝
            E['vf', i, sd] = seg(q[i], l[i], .005)
            E['cc', i, sd] = seg(l[i], ring(g[i + 1]), .013)
            E['vr', i, sd] = seg(l[i], q[i + 1], .004)
        E['v5c4', sd] = seg(q[3], ring(g[4]), .006)
    E['vv'] = [seg(Q[1][i], Q[-1][i], via=ap[i], n=90) for i in range(4)]
    S = []
    add = lambda name, front, rear, free, loop, focus: S.append(dict(name=name, front=front, rear=rear, free=free, loop=loop, focus=np.asarray(focus, float)))
    rv = lambda a: a[::-1]
    # 椎盾
    f = arc(RG[-1][0], RG[1][0])
    add('v0', [f], [E['v1c1', 1], E['vv'][0], E['v1c1', -1]], [], [f, E['v1c1', 1], E['vv'][0], rv(E['v1c1', -1])], (.190, 0))
    for i in range(3):
        r = {sd: E['vr', i, sd] for sd in (1, -1)}
        add(f'v{i + 1}', [E['vv'][i], E['vf', i, 1], E['vf', i, -1]], [r[1], r[-1], E['vv'][i + 1]], [], [rv(E['vv'][i]), E['vf', i, 1], r[1], E['vv'][i + 1], rv(r[-1]), rv(E['vf', i, -1])], ap[i + 1] + [.012, 0])
    b = arc(RG[1][4], tau + RG[-1][4])
    add('v4', [E['vv'][3], E['v5c4', 1], E['v5c4', -1]], [b], [], [rv(E['vv'][3]), E['v5c4', 1], b, rv(E['v5c4', -1])], (-.378, 0))
    for sd in (1, -1):
        g = RG[sd]
        a = [arc(g[i], g[i + 1]) for i in range(4)]
        fr = [[E['v1c1', sd]]] + [[E['vr', i, sd], E['cc', i, sd]] for i in range(3)]
        re = [[E['vf', i, sd], E['cc', i, sd], a[i]] for i in range(3)] + [[E['v5c4', sd], a[3]]]
        lp = [[a[0], rv(E['cc', 0, sd]), rv(E['vf', 0, sd]), rv(E['v1c1', sd])]] + [[E['cc', i, sd], a[i + 1], rv(E['cc', i + 1, sd]), rv(E['vf', i + 1, sd]), rv(E['vr', i, sd])] for i in range(2)] + [[E['cc', 2, sd], a[3], rv(E['v5c4', sd]), rv(E['vr', 2, sd])]]
        fo = [mix(Lc[sd][0], ring(g[1]), .10) + [.004, 0], mix(Lc[sd][1], ring(g[2]), .12) + [.003, 0], mix(Lc[sd][2], ring(g[3]), .12) + [.004, 0], mix(Q[sd][3], ring(g[4]), .30) + [.004, .004 * sd]]
        for i in range(4):
            add(f'c{i}{"RL"[sd < 0]}', fr[i], re[i], [], lp[i], fo[i])
    # 缘盾与颈盾
    n0, n1 = MB[-1][0], MB[1][0]
    seam = {}
    for sd in (1, -1):
        for i in range(13):
            t = MB[sd][i]
            seam[sd, i] = seg(ring(t - sd * .012 * (i < 12)), rim(t), .0035 * (1 < i < 12), 30)
    t = np.linspace(n0, n1, 60)
    add('n', [], [ring(np.linspace(n0 + .012, n1 - .012, 60)), seam[1, 0], seam[-1, 0]], [rim(t)], [rim(t), rv(seam[1, 0]), ring(np.linspace(n1 - .012, n0 + .012, 60)), seam[-1, 0]], (.345, 0))
    for sd in (1, -1):
        for i in range(12):
            a, b = MB[sd][i], MB[sd][i + 1]
            o, o2 = rim(np.linspace(a, mix(a, b, TIPQ), 60)), rim(np.linspace(mix(a, b, TIPQ), b, 12))
            r = ring(np.linspace(a - sd * .012, b - sd * .012 * (i < 11), 50))
            fo = mix(rim(b - sd * .006), ring(b - sd * .006), .30)
            add(f'm{i:02d}{"RL"[sd < 0]}', [r] + ([seam[sd, i]] if i else []), [seam[sd, i + 1]], [o, o2], [seam[sd, i], o, o2, rv(seam[sd, i + 1]), rv(r)], fo)
    return S
SC = scutes()
def worn(e):
    """盾缘磨损：同一位置的偏移一致，两片共边仍然相接。"""
    q = np.stack([e[:, 0], e[:, 0] * 0, e[:, 1]], -1)
    return e + np.stack([noise(q, .024, 91) * .0016 + noise(q, .007, 92) * .0005, noise(q, .024, 93) * .0013 + noise(q, .007, 94) * .0005], -1)
for s in SC:
    for k in ('front', 'rear', 'free', 'loop'):
        s[k] = [worn(e) for e in s[k]]
THICK = lambda name: {'v': .0040, 'c': .0045, 'm': .0036, 'n': .0034}[name[0]]
for s in SC:
    s['tf'] = cKDTree(np.concatenate(s['front'])) if s['front'] else None
    s['tr'] = cKDTree(np.concatenate(s['rear']))
    s['to'] = cKDTree(np.concatenate(s['free'])) if s['free'] else None
    lp = np.concatenate([e[:-1] for e in s['loop']])
    a = np.sum(lp[:, 0] * np.roll(lp[:, 1], -1) - np.roll(lp[:, 0], -1) * lp[:, 1])
    s['ccw'] = a > 0
    s['c'] = lp.mean(0)

def tile(s, x, z):
    """盾片面相对基面的抬高：前缘压在下面，后缘翘起，边口略圆。"""
    p = np.stack([x, z], -1)
    dr = s['tr'].query(p, workers=-1)[0]
    df = s['tf'].query(p, workers=-1)[0] if s['tf'] is not None else np.full(len(p), .05) + dr * 0
    T = THICK(s['name'])
    o = T * (df / (df + dr + 1e-6)) ** .75 - .0013 * np.exp(-(dr / .0022) ** 1.5)
    o += .0028 * smoothstep(0, .05, np.minimum(df, dr))        # 每片自己微微鼓起
    if s['to'] is not None:
        q = s['to'].query(p, workers=-1)[0]
        o -= .0020 * np.exp(-(q / .003) ** 1.5)
        if s['name'][0] == 'm':
            o += .0045 * smoothstep(.05, .0, q) * smoothstep(.5, 1, int(s['name'][1:3]) / 9)     # 后缘缘盾外翻
    return o

# ------------------------------------------------------------------ 贴图坐标：沿横截面弧长展开
KC = .600
_gx, _gz = np.linspace(-.50, .41, 183), np.linspace(-.36, .36, 289)
_Y = base(*np.meshgrid(_gx, _gz, indexing='ij'))
_dz = np.sqrt(1 + np.gradient(_Y, _gz, axis=1) ** 2)
_A = np.cumsum(_dz, 1) * (_gz[1] - _gz[0]); _A -= _A[:, 144:145]
ARC = RegularGridInterpolator((_gx, _gz), _A, bounds_error=False, fill_value=None)
cuv = lambda x, z: np.stack([.006 + (np.asarray(x) + .482) * KC, .748 + ARC(np.stack([x, z], -1)) * KC], -1)

def resample(e, d):
    """折线按间距重采样，端点保留。"""
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(e, axis=0), axis=1))]
    n = max(int(round(L[-1] / d)), 1)
    q = np.linspace(0, L[-1], n + 1)
    return np.stack([np.interp(q, L, e[:, k]) for k in range(2)], 1)

def inside(poly, p):
    return measure.points_in_poly(p, poly)

def shell(d, skirt=.0075, step=1., mats=100):
    """背甲：逐片三角化，边上挂一圈向下的裙边。d 为顶点间距。"""
    gs = []
    for k, s in enumerate(SC):
        lp = np.concatenate([resample(e, d)[:-1] for e in s['loop']])
        if not s['ccw']:
            lp = lp[::-1]
        lo, hi = lp.min(0), lp.max(0)
        gx = np.arange(lo[0] + d * .3, hi[0], d); gz = np.arange(lo[1] + d * .3, hi[1], d * .866)
        q = np.stack([(gx[:, None] + (np.arange(len(gz)) % 2) * d * .5).ravel(), np.broadcast_to(gz, (len(gx), len(gz))).ravel()], 1)
        fine = np.concatenate([resample(e, .004) for e in s['loop']])
        q = q[inside(lp, q)] if len(q) else q
        q = q[cKDTree(fine).query(q)[0] > d * .52] if len(q) else q
        if not len(q) and d > .02:
            q = s['c'][None]
        p = np.concatenate([lp, q])
        f = Delaunay(p).simplices
        f = f[inside(lp, p[f].mean(1))]
        a, b, c = p[f[:, 0]], p[f[:, 1]], p[f[:, 2]]
        cr = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
        f = f[np.abs(cr) > 1e-9]; cr = cr[np.abs(cr) > 1e-9]
        f = np.where((cr > 0)[:, None], f[:, ::-1], f)          # 朝上
        x, z = p[:, 0], p[:, 1]
        y = base(x, z) + tile(s, x, z) * step
        n = len(lp)
        uv = cuv(x, z); c = cuv(s['c'][None, 0], s['c'][None, 1])[0]
        R = np.linalg.norm(uv[:n] - c, axis=1).mean() * 2048
        t = uv[:, :]; uv = c + (uv - c) * (1 - 4. / R)
        V = np.stack([x, y, z], 1)
        g = G(V, f, uv[f], None, mats + k, np.zeros((len(V), 4)))
        gs.append(g)
        if skirt:
            i = np.arange(n); jn = (i + 1) % n
            out = np.stack([np.roll(lp, -1, 0) - np.roll(lp, 1, 0)], 0)[0]
            nm = unit(np.stack([out[:, 1], -out[:, 0]], 1))
            top, bot = V[:n], V[:n] + np.stack([-nm[:, 0] * .0012, np.full(n, -skirt), -nm[:, 1] * .0012], 1)
            VV = np.concatenate([top, bot]); ub = c + (t[:n] - c) * (1 - .8 / R)
            UU = np.concatenate([uv[:n], ub])
            ff = np.concatenate([np.stack([i, i + n, jn + n], 1), np.stack([i, jn + n, jn], 1)])[:, ::-1]
            h = G(VV, ff, UU[ff], None, mats + k, np.full((len(VV), 4), 1.)); gs.append(h)
    g = fuse(*gs)
    g.rig[:, 0] = np.clip((SNOUT - g.v[:, 0]) / (SNOUT - TAIL), 0, 1)
    return g

def dome():
    """最粗一级的背甲：整块曲面，不分片。"""
    th = np.unique(np.r_[np.linspace(-math.pi, math.pi, 17), TIPS[[7, 9, 11, 19, 21, 23]], MB[1][[8, 10]], MB[-1][[8, 10]]])
    q = np.array([0, .30, .55, .78, 1.])
    r = (RO(th)[:, None] + saw(th)[:, None] * smoothstep(.8, 1, q)[None]) * q[None]
    x, z = XC + r * np.cos(th)[:, None], r * np.sin(th)[:, None]
    P = np.stack([x, base(x, z) + .002, z], -1)
    P = np.concatenate([P, P[:, -1:] - np.array([0, .010, 0])], 1)         # 边厚
    uv = cuv(x.ravel(), z.ravel()).reshape(x.shape + (2,)); uv = np.concatenate([uv, uv[:, -1:]], 1)
    g = sheet(P, uv, rig_at(P), None, 100)
    w = g.v[g.f]
    if np.cross(w[:, 1] - w[:, 0], w[:, 2] - w[:, 0])[:, 1].sum() < 0:
        g.f, g.uv = g.f[:, ::-1], g.uv[:, ::-1]
    return g

def rig_at(P, part=0, y=0.):
    r = np.zeros(P.shape[:-1] + (4,))
    r[..., 0] = np.clip((SNOUT - P[..., 0]) / (SNOUT - TAIL), 0, 1); r[..., 1] = y; r[..., 2] = part / 255
    return r

# ------------------------------------------------------------------ 腹面
_ph = np.array([(.268, 0), (.262, .04), (.245, .075), (.21, .108), (.165, .150), (.12, .205), (.06, .236), (-.04, .243), (-.11, .228), (-.16, .175), (-.205, .128), (-.27, .096), (-.325, .066), (-.350, .032), (-.356, 0)])
_pt = np.r_[0, np.cumsum(np.linalg.norm(np.diff(_ph, axis=0), axis=1))]
_pp = path(_pt / _pt[-1], _ph)(np.linspace(0, 1, 500))
PLAS = np.concatenate([_pp, _pp[::-1] * [1, -1]])
_pk = cKDTree(PLAS)
def plas_sd(x, z):
    p = np.stack([x, z], -1); s = p.shape[:-1]; p = p.reshape(-1, 2)
    d = _pk.query(p, workers=-1)[0]
    return np.where(inside(PLAS, p), -d, d).reshape(s)
def belly(nth, nrh):
    th = np.linspace(-math.pi, math.pi, nth)
    th = np.unique(np.r_[th, MB[1], MB[-1], TIPS])
    q = np.linspace(0, 1, nrh)
    rho = 1 - q ** 1.15
    dr = np.stack([np.cos(th), np.sin(th)], -1)
    R = RO(th)[:, None] + saw(th)[:, None] * smoothstep(.80, 1, rho)[None] - .0012 * smoothstep(.97, 1, rho)[None]
    r = R * rho[None]
    x, z = XC + r * dr[:, :1], r * dr[:, 1:]
    wo = worn(np.stack([x[:, 0], z[:, 0]], 1)) - np.stack([x[:, 0], z[:, 0]], 1); wk = smoothstep(.86, 1, rho)[None]
    x, z = x + wo[:, :1] * wk, z + wo[:, 1:] * wk
    ex_, ez_ = XC + RS(th) * .998 * dr[:, 0], RS(th) * .998 * dr[:, 1]
    own = np.zeros(nth_ := len(th)); a_ = np.abs(th)
    for k_, s_ in enumerate(SC):
        if s_['name'][0] in 'mn':
            if s_['name'] == 'n':
                w_ = (th >= MB[-1][0]) & (th <= MB[1][0])
            else:
                sd_ = 1 if s_['name'][3] == 'R' else -1; i_ = int(s_['name'][1:3]); b_ = np.abs(MB[sd_]); w_ = (th * sd_ > 0) & (a_ >= b_[i_]) & (a_ <= b_[i_ + 1])
            own[w_] = tile(s_, ex_[w_], ez_[w_])
    yr = (base(ex_, ez_) + ndi.minimum_filter1d(own, max(nth // 200, 1)) - .0060)[:, None]
    sd = plas_sd(x, z)
    dm = (R[:, :1] - r)
    b = smoothstep(-.185, -.10, x) * smoothstep(.185, .10, x)
    k = np.clip((dm - .040 * (1 - .55 * b)) / np.maximum(dm - .040 * (1 - .55 * b) + np.maximum(sd, 0), 1e-6), 0, 1)
    k = np.where(dm < .040 * (1 - .55 * b), 0, k)
    S = mix(k ** 1.25 * (1.25 - .25 * k), 1 - (1 - k) ** 1.9, b)
    S = ndi.gaussian_filter1d(S, nrh * .010, axis=1, mode='nearest')
    yp = -.103 + .20 * z ** 2 + .030 * smoothstep(.14, .27, x) + .026 * smoothstep(-.18, -.36, x)
    # 缘盾底面略凹，窝里的皮松垂
    y = mix(yr + .008 * bump1(dm, .024, .016) * (1 - b) + .010 * smoothstep(0, .04, dm) * (1 - b), yp, S)
    y -= .0060 * bump1(np.abs(z) + .10 * (x - .02) ** 2, .098, .013) * smoothstep(.225, .15, x) * smoothstep(-.33, -.24, x)       # 两条纵棱
    y += .0030 * np.exp(-(z / .010) ** 2) * smoothstep(.0, -.02, sd)
    y += .0035 * fbm(np.stack([x, x * 0 + 2, z], -1), .10, 6, 3) * smoothstep(.0, .03, sd) * (1 - b)
    P = np.stack([x, y, z], -1)
    K = .405
    uv = np.stack([.628 + (x + .482) * K, .134 + z * K], -1)
    ex = np.stack([dm, sd, np.broadcast_to(th[:, None], x.shape), b], -1)
    return Skin(th, q, P, uv, rig_at(P), ex, 1)

# ------------------------------------------------------------------ 头颈
HX = np.array([.620, .6188, .616, .611, .603, .592, .575, .552, .522, .492, .462, .432, .402, .372, .335, .290])
_hs = np.sqrt(HX[0] - HX)
hc = lambda y: (lambda g: lambda x: g(np.sqrt(np.clip(HX[0] - x, 0, None))))(curve(_hs, y))
HT = hc([-.043, -.0325, -.0245, -.0165, -.0090, -.0020, .0085, .0195, .0290, .0325, .0300, .0245, .0205, .0190, .0200, .0210])
HB = hc([-.047, -.0590, -.0660, -.0700, -.0725, -.0745, -.0765, -.0785, -.0815, -.0845, -.0865, -.0885, -.0890, -.0860, -.0750, -.0520])
HW = hc([.000, .0056, .0100, .0148, .0206, .0266, .0346, .0434, .0520, .0562, .0552, .0522, .0520, .0560, .0625, .0670])
HP = curve([.29, .40, .47, .52, .57, .61, .62], [2.0, 2.0, 2.15, 2.3, 2.3, 2.1, 2.0])
# 嘴线：钩尖 → 上颌缘 → 口角（在眼后下方）
MX = [.29, .44, .495, .510, .530, .555, .580, .597, .607, .613, .620]
_my = curve(MX, [-.045, -.052, -.0590, -.0565, -.0505, -.0482, -.0510, -.0578, -.0640, -.0668, -.0540])
def section(x, a):
    """x 站位、a 有符号角度（弧度，0 背 → ±π 腹）。"""
    s, c = np.sin(np.abs(a)), np.cos(a)
    t, b, w = HT(x), HB(x), HW(x)
    m = (t + b) / 2; h = (t - b) / 2
    e = 2 / HP(x)
    y = m + np.sign(c) * np.abs(c) ** e * h
    z = np.sign(a) * w * s ** e
    # 上宽下窄：下颌收成 V 形
    z = z * (1 - .20 * smoothstep(.1, -1, c) * smoothstep(.44, .52, x) - .16 * smoothstep(.0, -1, c) * smoothstep(.56, .61, x))
    return np.stack([np.broadcast_to(x, y.shape), y, z], -1)
def mouth_a(x):
    """嘴线对应的角度。"""
    t, b = HT(x), HB(x); m, h = (t + b) / 2, np.maximum((t - b) / 2, 1e-5)
    q = np.clip((_my(x) - m) / h, -.995, .995)
    return np.arccos(np.sign(q) * np.abs(q) ** (HP(x) / 2))
CM = .305
def head_grid(x, c):
    """c∈[-.5,.5]，|c|=CM 压在嘴线上。"""
    am = mouth_a(x)[:, None]; q = np.abs(c)[None]
    a = np.where(q < CM, am * q / CM, am + (math.pi - am) * (q - CM) / (.5 - CM))
    a = np.sign(c)[None] * a
    return section(np.broadcast_to(x[:, None], a.shape), a), a
EX, EA = .5510, np.radians(74.)
EYE = section(np.array([EX]), np.array([EA]))[0]
_en = unit(np.array([.20, .16, 1.]))
_ex = unit(np.cross(np.array([0, 1., 0]), _en)); _ey = np.cross(_en, _ex)
_q = math.radians(24)          # 眼裂前低后高
_eu, _ev = _ex * math.cos(_q) - _ey * math.sin(_q), _ex * math.sin(_q) + _ey * math.cos(_q)
def eye_uv(P):
    """眼部局部坐标（u 朝前下, v 朝上），左右对称。"""
    d = P * [1, 1, 0] + np.abs(P * [0, 0, 1]) - EYE
    return d @ _eu, d @ _ev, d @ _en
if _eu[0] < 0:
    _eu = -_eu
def lids(P):
    u, v, w = eye_uv(P)
    rr = np.sqrt(u * u + v * v + (w * .5) ** 2)
    near = smoothstep(.034, .020, rr)
    b = np.where(v > 0, .0088, .0074) * (1 + .12 * np.clip(u / .0135, -1, 1) * np.sign(v))
    d = (np.sqrt((u / .0136) ** 2 + (v / b) ** 2) - 1) * .0096          # <0 在眼裂内
    return u, v, d, near
def head_relief(P, a, x):
    y, z = P[..., 1], P[..., 2]; az = np.abs(z)
    d, f = np.zeros(x.shape), np.zeros(x.shape)
    # 嘴：下颌内收，嘴线一道窄沟
    my = _my(x); front = smoothstep(.494, .512, x)
    q = my - y                                    # >0 在嘴线以下
    ins = np.interp(x, [.495, .52, .56, .595, .607, .612, .616], [0, .0022, .0040, .0066, .0074, .0045, 0])
    d -= ins * smoothstep(-.0004, .0010, q) * smoothstep(.040, .020, q)
    d -= .0042 * front * np.exp(-((q - .0012) / .0016) ** 2) * smoothstep(.617, .611, x)
    d += .0011 * front * np.exp(-((q + .0035) / .0028) ** 2)           # 上颌缘唇
    # 眉棱、颊部咬肌、耳后收窄
    R = np.degrees(np.abs(a))
    d += .0042 * bump1(x, .548, .026) * bump1(R, 47, 13)
    d -= .0030 * bump1(x, .582, .014) * bump1(R, 62, 22)
    d += .0042 * bump1(x, .492, .024) * bump1(R, 100, 28)
    d -= .0045 * bump1(x, .444, .016) * smoothstep(30, 80, R)
    d -= .0016 * bump1(x, .600, .006) * bump1(R, 0, 26)
    # 眼
    u, v, e, near = lids(P)
    d += near * (.0036 * np.exp(-((e - .0042) / .0040) ** 2) * (1 + .40 * smoothstep(-.004, .008, v)) - .0022 * np.exp(-((e - .0120) / .0028) ** 2) - .0085 * smoothstep(.0012, -.0026, e))
    f += near * .0005 * np.sin((e - .0012) / .0026 * tau + 1.5 * noise(P, .006, 36)) * smoothstep(.0005, .002, e) * smoothstep(.0095, .006, e)
    # 鼻孔
    q = np.sqrt(((x - .6135) / .0021) ** 2 + ((y + .0205) / .0017) ** 2 + ((az - .0055) / .004) ** 2)
    f += -.0032 * np.exp(-q ** 4) + .0006 * bump1(q, 1.5, .4)
    # 颈部的皮褶：横向，断续，越靠根越松
    n = noise(np.stack([a * 1.1, x * 0 + 1, np.sign(a) * 3.], -1), 1., 31) * .011 + .006 * noise(P, .035, 32)
    w = smoothstep(.462, .430, x)
    q = np.sin((x + n) / .0215 * tau) * .5 + .5
    d += w * (.0050 * (1 - (1 - q) ** 2.2) - .003) * (1 + .5 * noise(P, .06, 33)) * mix(1, .55, smoothstep(1.6, 2.8, np.abs(a)))
    f += w * .0011 * (1 - 2 * np.abs(noise(np.stack([x * 2.6, a * .05, np.sign(a) * 5.], -1), .012, 34))) * .6
    d += w * .0030 * np.cos(np.abs(a) * 7 + 5 * noise(P, .05, 35)) * smoothstep(1.7, 2.6, np.abs(a))        # 喉下纵褶
    return d, f, w * (1 - q)

def head(quick):
    x = HX[0] - np.linspace(0, math.sqrt(HX[0] - .292), 260 if quick else 560) ** 2
    c = np.unique(np.r_[np.linspace(-.5, .5, 301 if quick else 561), 0, CM, -CM, CM + .002, -CM - .002])
    P, a = head_grid(x, c)
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=-1).mean(1))]
    m = np.argmin(np.abs(c)); dd = np.linalg.norm(np.diff(P, axis=1), axis=-1)
    A = np.concatenate([-np.cumsum(dd[:, :m][:, ::-1], 1)[:, ::-1], np.zeros((len(x), 1)), np.cumsum(dd[:, m:], 1)], 1)
    # 头部贴图密，颈部渐疏
    K = np.interp(x, [.29, .42, .47, .62], [.78, .85, 1.26, 1.26]); S = np.r_[0, np.cumsum(np.diff(L) * (K[1:] + K[:-1]) / 2)]
    uv = np.stack([.992 - S[:, None] + 0 * A, .755 + A * K[:, None]], -1)
    g = sheet(P, uv); n = weld_normals(g.v, g.f).reshape(P.shape)
    if n[len(x) // 2, m, 1] < 0:
        n = -n
    n[0] = [1, 0, 0]
    X = np.broadcast_to(x[:, None], a.shape)
    lo, fi, fold = head_relief(P, a, X)
    lip = smoothstep(.6199, .6170, X)
    Pm = P + n * (lo * lip)[..., None]
    y = smoothstep(.315, .600, X) * .92 + .08 * smoothstep(.55, .62, X)
    ex = np.stack([X, a, A, fold], -1)
    return Skin(np.arange(len(x)) / (len(x) - 1.), c, Pm, uv, rig_at(Pm, 5, y), ex, 2, fine=Pm + n * (fi * lip)[..., None]), x

# ------------------------------------------------------------------ 四肢
class Limb(Fin):
    """鳍肢：根部是椭圆的胳膊，往外渐变成前厚后薄的桨叶。"""
    fx = staticmethod(lambda v: .5 * (1 - np.cos(np.pi * np.abs(1 - 2 * np.asarray(v, float)))))

    def raw(self, r, v):
        r, v = np.atleast_1d(np.asarray(r, float)), np.atleast_1d(np.asarray(v, float))
        le, te = self._edge(self.le, r), self._edge(self.te, r)
        e = 1e-3
        mid = lambda q: self._edge(self.le, q) * .5 + self._edge(self.te, q) * .5
        q = np.clip(r, None, .97)
        sp = unit(mid(q + e) - mid(q - e)); cq = self._edge(self.te, q) - self._edge(self.le, q)
        n = unit(np.cross(cq, sp)); n = n * np.sign(n[:, 1])[:, None]
        x, sd = self.fx(v), np.where(v < .5, 1., -1.)
        w = smoothstep(.02, .42, r)[:, None]
        ell = np.sqrt(np.clip(1 - (2 * x - 1) ** 2, 0, 1))
        # 桨叶：前缘钝圆，后缘薄而不尖
        bl = np.clip(x / .06, 0, 1) ** .5 * (1 - .84 * smoothstep(.10, 1, x)) * np.sqrt(np.clip((1 - x) / .03, 0, 1))
        pr = ell[None] * (1 - w) + bl[None] * w
        dg = .0011 * np.cos((x[None] * 4.2 + .35 * r[:, None]) * tau) * smoothstep(.40, .62, r)[:, None] * smoothstep(1.0, .9, r)[:, None] * smoothstep(.08, .2, x)[None] * smoothstep(1, .8, x)[None] + .0016 * bump1(x, .34, .10)[None] * smoothstep(.12, .3, r)[:, None] * smoothstep(.62, .42, r)[:, None]
        P = le[:, None] + (te - le)[:, None] * x[None, :, None] + n[:, None] * (sd[None] * dg)[..., None] + n[:, None] * (sd[None] * pr * self.th(np.clip(r, 0, 1))[:, None])[..., None]
        if self.bend is not None:
            P = P + n[:, None] * self.bend(np.clip(r, 0, 1)[:, None], x[None])[..., None]
        return P

def limbs(bd):
    F = {}
    for g, i, nm in ((1, 1, 'R'), (-1, 2, 'L')):
        o = 0 if g > 0 else 1.
        m = lambda q, g=g: [(a, b, c * g) for a, b, c in q]
        le = [(.322, -.040, .150), (.334, -.044, .225), (.338, -.047, .300), (.327 - .004 * o, -.050, .378), (.296 - .003 * o, -.053, .447), (.246, -.057, .512), (.180, -.062, .570 + .003 * o), (.112, -.066, .611 + .004 * o), (.062, -.069, .634 + .004 * o), (.030, -.070, .640 + .004 * o)]
        te = [(.186, -.052, .118), (.192, -.052, .196), (.204, -.053, .262), (.197, -.056, .322), (.166, -.060, .383 + .003 * o), (.128, -.064, .450), (.088, -.067, .517), (.052, -.069, .578), (.030, -.0702, .622 + .002 * o), (.0245, -.0705, .637 + .004 * o)]
        t = [0, .14, .28, .42, .55, .68, .81, .91, .975, 1]
        F['fore' + nm] = (Limb(path(t, m(le)), path(t, m(te)), curve([0, .14, .28, .42, .6, .8, 1], [.0385, .0360, .0285, .0215, .0145, .0090, .0040]), bd, lambda v: .010 + .020 * smoothstep(0, .30, np.minimum(v, 1 - v)), r_in=-.5, r_out=.20, uf=.12, up=(0, 1, 0),
                               bend=lambda r, x, o=o: -.012 * smoothstep(.35, 1, x) * smoothstep(.25, .6, r) * (1 - .4 * r) + .0040 * np.sin(r * 9 + 2 * o) * smoothstep(.4, 1, x) + .010 * np.sin(np.clip(r, 0, 1) * math.pi) - .013 * r ** 2), i)
        le = [(-.212, -.046, .118), (-.226, -.050, .172), (-.262, -.054, .222), (-.314, -.058, .262), (-.372, -.061, .288), (-.424, -.063, .299), (-.458, -.0645, .297), (-.478, -.065, .286)]
        te = [(-.318, -.050, .072), (-.342, -.054, .106), (-.372, -.057, .142), (-.408, -.060, .172), (-.444, -.062, .200), (-.472, -.064, .232), (-.486, -.0648, .258), (-.484, -.065, .278)]
        t = [0, .18, .36, .54, .72, .87, .96, 1]
        F['hind' + nm] = (Limb(path(t, m(le)), path(t, m(te)), curve([0, .18, .36, .6, .85, 1], [.0330, .0280, .0200, .0115, .0070, .0035]), bd, lambda v: .008 + .016 * smoothstep(0, .30, np.minimum(v, 1 - v)), r_in=-.5, r_out=.24, uf=.14, up=(0, 1, 0),
                               bend=lambda r, x, o=o: -.008 * smoothstep(.4, 1, x) * smoothstep(.2, .6, r) + .003 * np.sin(r * 8 + 1 + 2 * o) * smoothstep(.3, 1, x)), i + 2)
    return F
RECT = dict(foreR=(.004, .226, .214, .486), foreL=(.004, .004, .214, .222), hindR=(0, 0, 0, 0))
RECT = dict(foreR=(.004, .004, .206, .420), foreL=(.212, .004, .414, .420), hindR=(.420, .004, .520, .212), hindL=(.420, .218, .520, .426))
JOINT = {'1': [.252, -.046, .172], '2': [.252, -.046, -.172], '3': [-.270, -.049, .108], '4': [-.270, -.049, -.108], '5': [.345, -.040, 0.], '6': [-.375, -.040, 0.]}

def claw(F, r, part, sd, size, k):
    """前缘的爪：短锥，略弯向梢端。"""
    p = F.raw([r], [.5])[0][0]; q = F.raw([r + .05], [.5])[0][0]; b = F.raw([r], [0.])[0][0]
    t, o = unit(q - p), unit(p - b)
    o = unit(o - t * (o @ t))
    s = np.linspace(0, 1, 7)[:, None]
    c = p - o * size * .45 + o * size * .95 * s + t * size * (.25 * s + .85 * s ** 2) + np.array([0, -1, 0]) * size * .15 * s ** 2
    x = .424 + .024 * k
    return pipe(c, size * .27 * (1 - s[:, 0]) ** .7 + .0004, 8, (x, .432, x + .020, .470), lambda P, S, A: rig_at(P, part, r), 8, squash=.8)

def tail(n, m):
    s = np.linspace(0, 1, n); p = np.stack([-.315 - .150 * s, -.050 + .004 * s - .016 * s ** 2, .005 * np.sin(s * 3)], -1)
    r = np.interp(s, [0, .3, .7, 1], [.036, .027, .014, .003])
    return pipe(p, r, m, (.530, .432, .615, .486), lambda P, S, A: rig_at(P, 6, S), 7)

EC = EYE - _en * .0108
def build(kind, hd, bl, F):
    (H, hx) = hd
    if kind < 0:
        gs = [shell(.0022), bl.mesh(), H.mesh()]; n = dict(fore=(190, 170), hind=(110, 130), eye=40, tail=(40, 40))
    else:
        gs = [shell((.0140, .032)[kind], .0085) if kind < 2 else dome()]
        if kind == 0:
            th = np.unique(np.r_[np.linspace(-math.pi, math.pi, 73), MB[1], MB[-1], TIPS])
            q = [0, .06, .11, .16, .22, .29, .36, .44, .53, .64, .78, 1]
            hs = np.r_[.620, .6194, .6180, .6155, .6135, .6115, .6085, .605, .600, .595, .589, .583, .577, np.arange(.572, .531, -.0026), .527, .521, .514, .507, .500, .493, .485, .476, .467, .459, .4525, np.arange(.447, .33, -.0054), .322, .312, .30, .292]
            q0 = np.r_[0, .028, .055, .08, .102, .12, .134, .146, .157, .168, .179, .19, .202, .214, .227, .243, .262, .282, .299, CM, CM + .004, .325, .35, .385, .42, .46, .5]
            n = dict(fore=(30, 35), hind=(17, 23), eye=14, tail=(7, 12))
        elif kind == 1:
            th = np.unique(np.r_[np.linspace(-math.pi, math.pi, 25), MB[1][4:], MB[-1][4:], TIPS]); q = [0, .12, .26, .42, .62, 1]
            hs = np.r_[.620, .6175, .611, .600, .585, .568, .555, .540, .52, .495, .47, .45, .42, .385, .345, .292]
            q0 = np.r_[0, .06, .115, .16, .21, .262, CM, .325, .40, .5]
            n = dict(fore=(13, 15), hind=(8, 11), eye=8, tail=(4, 6))
        else:
            th = np.linspace(-math.pi, math.pi, 13); q = [0, .3, .62, 1]
            hs = np.r_[.620, .609, .575, .53, .49, .44, .36, .292]; q0 = np.r_[0, .12, .22, CM, .5]
            n = dict(fore=(8, 7), hind=(6, 7), eye=0, tail=(0, 0))
        r = np.interp(-hs, -hx, H.s)
        gs += [bl.mesh(th, q), H.mesh(np.unique(r), np.unique(np.r_[-q0, q0]))]
    # 朝向
    a = gs[1]; j = len(a.f) // 2; w = a.v[a.f]; s = np.cross(w[:, 1] - w[:, 0], w[:, 2] - w[:, 0])[:, 1].sum()
    if s > 0:
        a.f, a.uv = a.f[:, ::-1], a.uv[:, ::-1]
    outward(gs[2])
    # 盾片裙边保留硬边
    hard = [np.where(gs[0].ex[:, 0] > .5, 1, 0)] + [np.full(len(g.v), 2) for g in gs[1:]]
    for k, (L, part) in F.items():
        nu, nv = n[k[:4]]
        rg = lambda P, r, x, part=part: rig_at(P, part, np.clip(r, 0, 1))
        gs.append(L.mesh(nu, nv, RECT[k], rg, 10 + part, lambda P, r, x, sd: np.stack([r, .5 * (1 - np.cos(np.pi * x ** (1 / 1.7))), sd, r * 0], -1), tip=1.25))
        hard.append(np.full(len(gs[-1].v), 2))
        if kind < 2:
            for j, (r, z) in enumerate(((.47, .019), (.62, .016)) if part < 3 else ((.50, .014),)):
                c = claw(L, r, part, 1, z, j + 2 * (part - 1) if part < 3 else 4 + part - 3)
                if kind == 1:
                    c = decimate_pipe(c)
                gs.append(c); hard.append(np.full(len(c.v), 2))
    if n['tail'][0]:
        gs.append(tail(*n['tail'])); hard.append(np.full(len(gs[-1].v), 2))
    if n['eye']:
        for g in (1, -1):
            m = np.array([1, 1, g]); u = .550 + .03 * (g < 0)
            e = ball(EC * m, .0150, _en * m, n['eye'], (.624 + .036 * (g < 0), .444, .656 + .036 * (g < 0), .476), rig_at(EC, 5, float(smoothstep(.315, .600, EC[0]) * .92)), 9, cover=.60)
            e.rig = rig_at(e.v, 5, smoothstep(.315, .600, e.v[:, 0]) * .92)
            gs.append(e); hard.append(np.full(len(e.v), 2))
    return fuse(*gs), np.concatenate(hard)

def decimate_pipe(g):
    return g

# ------------------------------------------------------------------ 鳞片
class Cells:
    """带权的鳞片场：sites (n,3) 中心，w 半径差，tone 每片的取值。"""
    def __init__(self, sites, w, tone, side=None):
        self.s, self.w, self.tone = np.asarray(sites, float), np.asarray(w, float), np.asarray(tone, float)
        self.t = cKDTree(self.s)
    def __call__(self, P, warp=.0010, k=7):
        q = P + warp * np.stack([noise(P, .009, 101), noise(P, .009, 102), noise(P, .009, 103)], -1)
        d, j = self.t.query(q, k=k, workers=-1)
        d = d - self.w[j]
        o = np.argsort(d, 1)[:, :2]; I = np.arange(len(P))
        a, b = o[:, 0], o[:, 1]
        i0, i1 = j[I, a], j[I, b]
        g = np.linalg.norm(self.s[i0] - self.s[i1], axis=1)
        e = (d[I, b] - d[I, a]) * .5 * (1 + .25 * (d[I, a] + d[I, b] + self.w[i0] + self.w[i1]) / np.maximum(g, 1e-6) - .25)
        return e, d[I, a] + self.w[i0], i0          # 到边的距离、到中心的距离、片号

def darts(cand, r, fixed=None, fr=None):
    """按优先次序撒点，间距不小于 r（逐点）。"""
    got = [] if fixed is None else list(fixed); gr = [] if fixed is None else list(fr)
    keep = []; A = np.array(got).reshape(-1, 3); Rr = np.array(gr, float)
    for i in range(len(cand)):
        if len(A) and (((A - cand[i]) ** 2).sum(1) < (.5 * (Rr + r[i])) ** 2).any():
            continue
        A = np.concatenate([A, cand[i][None]]); Rr = np.r_[Rr, r[i]]; keep.append(i)
    return np.array(keep, int)

def head_sites():
    # (x, 角度°, 权 mm, 深浅 0 奶黄 → 1 深褐)
    mid = [(.560, 0, 5.0, 1), (.523, 0, 8.5, 1), (.486, 0, 4.0, .95)]
    sid = [(.599, 21, 2.5, .95), (.580, 25, 3.5, 1), (.547, 41, 7.0, 1), (.506, 32, 5.5, 1), (.484, 24, 3.0, 1), (.470, 9, 2.5, .95), (.483, 48, 3.0, .95), (.466, 36, 2.0, .9), (.466, 58, 1.5, .9),
           (.526, 60, 2.2, .95), (.521, 78, 2.5, .95), (.524, 97, 2.2, .9), (.505, 60, 2.2, .95), (.501, 80, 3.0, .95), (.505, 101, 2.5, .85), (.487, 70, 2.0, .9), (.483, 92, 2.6, .85), (.488, 112, 2.0, .75), (.468, 82, 1.5, .8), (.466, 104, 1.5, .7), (.508, 122, 2.0, .6), (.472, 124, 1.0, .45),
           (.553, 113, 2.0, .85), (.572, 88, 1.5, .9), (.538, 116, 1.5, .8), (.531, 144, 5.0, .45), (.505, 143, 3.0, .25), (.482, 140, 1.5, .15)]
    P, W, T = [], [], []
    for sd in (1, -1):
        for x, a, w, t in sid:
            P.append(section(np.array([x + rng.normal(0, .0010)]), np.radians(np.array([a + rng.normal(0, 1.5)])) * sd)[0]); W.append(w * rng.uniform(.88, 1.12)); T.append(t + rng.normal(0, .05))
    for x, a, w, t in mid:
        P.append(section(np.array([x]), np.radians(np.array([a + rng.normal(0, 2.)])))[0]); W.append(w); T.append(t)
    n = 9000
    x = rng.uniform(.292, .545, n); a = rng.uniform(-math.pi, math.pi, n)
    C = section(x, a); A = np.degrees(np.abs(a))
    r = np.interp(x, [.29, .40, .46, .545], [.0070, .0072, .0088, .0105]) * rng.uniform(.8, 1.2, n)
    k = darts(C, r, P, [.0145 + w * .0011 for w in W])
    P = np.concatenate([np.array(P), C[k]]); W = np.r_[np.array(W) * 1e-3, rng.uniform(-.0006, .0008, len(k))]
    T = np.r_[T, np.clip(smoothstep(122, 78, A[k] + 14 * noise(C[k], .05, 104)) * .85 + rng.normal(0, .10, len(k)), 0, 1)]
    return Cells(P, W, np.clip(T, 0, 1))

def limb_sites(L, fore):
    """上下两面各一套；前缘一排大鳞两面共用。"""
    rr = np.linspace(0, 1, 400); E = L.raw(rr, [.5])[:, 0]; ln = np.r_[0, np.cumsum(np.linalg.norm(np.diff(E, axis=0), axis=1))]
    def row(x, a, b, s0, s1, w, side, off=0.):
        out, l = [], np.interp(a, rr, ln) + off * s0
        while l < np.interp(b, rr, ln):
            r = np.interp(l, ln, rr); out.append((r, x + rng.normal(0, .008) * (x > .01), side, w * rng.uniform(.8, 1.2), 0)); l += np.interp(r, [a, b], [s0, s1]) * rng.uniform(.86, 1.14)
        return out
    k = 1. if fore else .80
    out = {}
    lead = row(.0, .20, .985, .027 * k, .015 * k, .0038 * k, 1)
    V = lambda x, sd: (1 - np.arccos(np.clip(1 - 2 * x, -1, 1)) / np.pi * 1.) / 2 if sd > 0 else 1 - (1 - np.arccos(np.clip(1 - 2 * x, -1, 1)) / np.pi) / 2
    for sd in (1, -1):
        q = list(lead) + row(.13, .24, .97, .0195 * k, .013 * k, .0018 * k, sd, .5) + row(.935, .13, .96, .0190 * k, .0145 * k, .0026 * k, sd) + (row(.82, .16, .46, .0165 * k, .014 * k, .0014 * k, sd, .5) if fore else [])
        if fore:
            q += row(.32, .42, .93, .0265, .019, .0030, sd) + row(.52, .46, .90, .0250, .018, .0026, sd, .4) + row(.71, .48, .88, .0220, .017, .0020, sd, .7)
        else:
            q += row(.36, .38, .92, .0200, .016, .0022, sd) + row(.62, .38, .88, .0190, .015, .0018, sd, .5)
        pos = lambda q: np.stack([L.raw([a[0]], [V(a[1], sd)])[0, 0] for a in q])
        p = pos(q)
        n = 5000; c = np.stack([rng.uniform(-.15, 1, n), rng.uniform(.03, .97, n)], 1)
        Cp = np.stack([L.raw([a], [V(b, sd)])[0, 0] for a, b in c])
        r = np.interp(c[:, 0], [0, .2, .45, .8], [.0080, .0112, .0140, .0140]) * rng.uniform(.82, 1.18, n) * (1 if fore else .92)
        j = darts(Cp, r, p, [.0150 * k + a[3] * .9 for a in q])
        P = np.concatenate([p, Cp[j]]); w = np.r_[[a[3] for a in q], rng.uniform(-.0005, .0007, len(j))]
        R_, X_ = np.r_[[a[0] for a in q], c[j, 0]], np.r_[[a[1] for a in q], c[j, 1]]
        if sd > 0:
            tone = np.clip(.86 - .30 * smoothstep(.28, .0, R_) + rng.normal(0, .10, len(P)), 0, 1)
        else:
            tone = np.clip(smoothstep(.50, 1.0, R_ + .34 * smoothstep(.35, 0, X_) - .10 * X_ + rng.normal(0, .09, len(P))) * .95, 0, 1)
        out[sd] = Cells(P, w, tone)
    return out

CREAM, CREAM2 = rgb('#d8c690'), rgb('#eadcb2')
def scale_paint(P, e, c, tone, id_, bw, pale=None):
    """一片片的鳞：深褐底、栗色晕、奶黄边。e 到边距离，bw 半边宽。"""
    r1 = (np.sin(id_ * 12.9898) * 43758.5453) % 1; r2 = (np.sin(id_ * 78.233) * 12543.123) % 1
    n = fbm(P, .010, 105, 3); m = noise(P, .0032, 106)
    dark = mix(rgb('#1c130e'), rgb('#4a2f1d'), np.clip(.30 + .55 * (r1 - .5) + .55 * n + .07 * m + .35 * smoothstep(.006, .0015, e), 0, 1)[:, None])
    dark = mix(dark, rgb('#7a4d26'), (.55 * smoothstep(.55, 1, r2) * np.clip(.4 + n, 0, 1))[:, None])
    lite = mix(CREAM, CREAM2, np.clip(.5 + .8 * n + .3 * (r2 - .5), 0, 1)[:, None])
    c0 = mix(lite, dark, smoothstep(.12, .62, tone + .28 * n * smoothstep(.0, .3, tone) * smoothstep(1, .7, tone))[:, None])
    line = CREAM if pale is None else pale
    line = np.broadcast_to(line, c0.shape) * (1 + .12 * n)[:, None]
    line = mix(line * .80, line, smoothstep(.0, .35, tone)[:, None])
    k = smoothstep(bw + .0006, bw - .0005, e + .0004 * m)
    return mix(c0, line, (k * mix(.55, .92, smoothstep(.1, .6, tone)))[:, None])

def skin_tone(P, up):
    """肢根、颈根的松皮：up 0 腹侧奶黄 → 1 背侧灰褐。"""
    n = fbm(P, .035, 107, 4)
    return mix(rgb('#cdbb8c'), rgb('#6e6350'), np.clip(up + .35 * n, 0, 1)[:, None]) * (1 + .12 * noise(P, .006, 108))[:, None]
def wrinkle(P, s, seed):
    """细皱：弯曲的线状沟，0..1。"""
    q = P + .5 * s * np.stack([noise(P, s * 1.6, seed), noise(P, s * 1.6, seed + 1), noise(P, s * 1.6, seed + 2)], -1)
    return np.exp(-np.abs(noise(q, s, seed + 3)) / .085)

NICKS = [(rng.uniform(-.42, .34), rng.uniform(-.30, .30), rng.uniform(0, 3.1), rng.uniform(.012, .075), rng.uniform(.0005, .0011)) for _ in range(46)]
def paint_shell(P, N, k, i):
    x, z = P[:, 0], P[:, 2]
    c, h, ro = np.zeros((len(P), 3)), np.zeros(len(P)), np.zeros(len(P))
    A = ARC(np.stack([x, z], -1))
    for j, s in enumerate(SC):
        m = np.nonzero(k == j)[0]
        if not len(m):
            continue
        p, px, pa = P[m], x[m], A[m]
        f = s['focus']; fa = ARC(f[None])[0]
        u, v = px - f[0], pa - fa
        w = .010 * fbm(p, .045, 111, 3)
        u, v = u + w, v - .010 * fbm(p + 3, .045, 112, 3)
        r, a = np.sqrt(u * u + v * v), np.arctan2(v, u)
        ray = lambda F, sr, sd: noise(np.stack([np.cos(a) * F, np.sin(a) * F, r / sr + j * 3.7], -1), 1., sd)
        big = 1. if s['name'][0] in 'cv' else .62
        t = .50 * ray(3.4 * big, .060, 113) + .58 * ray(8.5 * big, .075, 114) + .36 * ray(21. * big, .10, 115) + .20 * ray(52. * big, .16, 116)
        t += .30 * fbm(np.stack([px / .030, p[:, 1] / .030, pa / .030], -1), 1., 126, 3) * smoothstep(.02, .10, r)
        g = (math.sin(j * 7.13) * 4373.13) % 1
        t = t * smoothstep(.0, .035, r) + (.26 * (g - .5) - .02) + .13 * fbm(p, .09, 117, 3) - .10 * smoothstep(.030, .0, r)
        q = ramp(np.clip(.43 + .80 * t, 0, 1), [(0, '#120d0a'), (.24, '#21150e'), (.40, '#3d2415'), (.53, '#653d1c'), (.66, '#94662c'), (.82, '#b98a45'), (1, '#cfa968')])
        xy = np.stack([px, z[m]], -1)
        dr = s['tr'].query(xy, workers=-1)[0]
        df = s['tf'].query(xy, workers=-1)[0] if s['tf'] is not None else dr * 0 + .05
        do = s['to'].query(xy, workers=-1)[0] if s['to'] is not None else dr * 0 + 1.
        # 生长纹：平行盾缘的细线，越近后缘越密
        gl = np.sin(dr / .0052 * tau + 2.5 * noise(p, .05, 118)) * smoothstep(.055, .004, dr) * np.clip(.5 + noise(p, .04, 119), 0, 1)
        q = q * (1 + .07 * gl)[:, None]
        h[m] += .00006 * gl + .00012 * ray(38., .30, 116) + .00018 * fbm(p, .02, 120, 3)
        # 后缘磨薄透亮，前缘压在上一片下面有阴影
        q = mix(q, q * 1.10 + rgb('#8a5a24') * .10, (.7 * np.exp(-(dr / .004) ** 2))[:, None])
        q = q * (1 - .62 * np.exp(-df / .0028) - .16 * np.exp(-df / .012))[:, None]
        rr = .40 + .10 * fbm(p, .05, 121, 3)
        # 老龟背上的薄藻和灰
        al = smoothstep(.05, .55, fbm(p, .11, 122, 4) + .22 * smoothstep(.016, .0, np.minimum(df, dr)) + .10 * (p[:, 1] - .09) / .09)
        q = mix(q, mix(rgb('#5d5a3e'), rgb('#837a5c'), np.clip(.5 + noise(p, .02, 123), 0, 1)[:, None]), (al * .46)[:, None])
        rr = mix(rr, .82, al * .8); h[m] += .00022 * al * noise(p, .004, 124)
        q = mix(q, rgb('#a8803f'), (.25 * np.exp(-(do / .005) ** 2))[:, None])
        q = mix(q, rgb('#3b2817'), (i['ex'][m, 0] * .7)[:, None]); rr = mix(rr, .85, i['ex'][m, 0])
        c[m], ro[m] = q, rr
    for x0, z0, an, l, wd in NICKS:
        dx, dz = x - x0, z - z0
        j = np.nonzero(np.abs(dx) + np.abs(dz) < l * 1.5)[0]
        uu, vv = dx[j] * math.cos(an) + dz[j] * math.sin(an), -dx[j] * math.sin(an) + dz[j] * math.cos(an)
        kk = np.exp(-((vv + 3 * wd * np.sin(uu / l * 3 + an)) / wd) ** 2) * smoothstep(l, l * .4, np.abs(uu)) * np.clip(.7 + noise(P[j], .012, 125), 0, 1)
        c[j] = mix(c[j], rgb('#b79a69'), (kk * .5)[:, None]); h[j] -= .0004 * kk
    return c, ro, h

def paint_belly(P, N, ex):
    x, z, dm, sd, th, b = P[:, 0], P[:, 2], ex[:, 0], ex[:, 1], ex[:, 2], ex[:, 3]
    az = np.abs(z); n = fbm(P, .06, 131, 4)
    c = mix(rgb('#d7bd80'), rgb('#ecdcae'), np.clip(.55 + .9 * n, 0, 1)[:, None])
    c = mix(c, rgb('#b98a48'), (.45 * smoothstep(.12, .6, fbm(P + 5, .09, 132, 3)))[:, None])
    h = .00025 * fbm(P, .018, 133, 3); w = .0045 * noise(P, .055, 134) + .0010 * noise(P, .010, 135)
    ln = np.zeros(len(P)); hard = smoothstep(.004, -.004, sd)
    lat = .150 + .03 * np.sin(x * 9)
    seam = lambda d, j=slice(None): np.exp(-((d + w[j]) / .0013) ** 2)
    ln = np.maximum(ln, seam(z) * hard)
    for x0, k in ((.212, -.42), (.128, .10), (.020, -.06), (-.108, -.10), (-.222, -.30)):
        ln = np.maximum(ln, seam(x - x0 - k * az + .35 * az * az) * hard * smoothstep(lat + .002, lat - .002, az))
    ln = np.maximum(ln, seam(az - lat) * hard * smoothstep(.20, .17, x) * smoothstep(-.19, -.165, x))
    for x0 in (.098, .030, -.044, -.112):
        ln = np.maximum(ln, seam(x - x0 + .12 * (az - .15)) * smoothstep(lat - .002, lat + .002, az) * hard)
    # 缘盾底面：每片后外角一块深色
    mg = smoothstep(.058, .052, dm + .004 * n); c = mix(c, c * [1.03, 1.0, .94], mg[:, None])
    for sg in (1, -1):
        bb = np.abs(MB[sg]); s = np.nonzero((th * sg > 0) & (dm < .075))[0]
        i = np.clip(np.searchsorted(bb, np.abs(th[s]), 'right') - 1, 0, 11); q = (np.abs(th[s]) - bb[i]) / (bb[i + 1] - bb[i])
        L = .085
        ln[s] = np.maximum(ln[s], np.maximum(seam(q * L, s), seam((1 - q) * L, s)) * mg[s])
        r = np.sqrt(((q - .80) * L / .020) ** 2 + ((dm[s] - .013) / .015) ** 2) + .45 * fbm(P[s], .012, 136, 3)
        c[s] = mix(c[s], rgb('#4a2c17'), (smoothstep(1.05, .75, r) * .80 * (np.abs(th[s]) > .25))[:, None])
    c = mix(c, rgb('#5a3c22'), (.75 * smoothstep(.0055, .0015, dm + .002 * n))[:, None])
    ln = np.maximum(ln, seam(dm - .057) * smoothstep(.02, -.01, sd) * b)
    c = mix(c, rgb('#8d6d44'), (ln * np.clip(.50 + .5 * n, .2, .75))[:, None]); c = mix(c, rgb('#a98a55'), (.30 * bump1(sd, 0, .006) * (1 - b))[:, None]); h -= .0008 * ln
    gr = np.sin(np.abs(x * .7 + az) / .006 * tau + 3 * n) * hard; h += .00005 * gr
    # 窝里的软皮
    sk = smoothstep(.0, .016, sd + .004 * n) * smoothstep(.050, .064, dm) * (1 - smoothstep(.25, .7, b))
    sk = np.where(np.isfinite(sk), sk, 0)
    dq = ROOTS['t'].query(P, workers=-1)[0]; sk = np.maximum(sk, smoothstep(.030, .012, dq + .010 * n + .004 * noise(P, .012, 139)))
    wr = wrinkle(P * [1, 1, 1], .012, 137)
    t = skin_tone(P, .20 + .45 * smoothstep(-.06, .0, P[:, 1])) * (1 - .30 * wr)[:, None]
    e, _, id_ = worley(P, .0075, 138)
    c = mix(c, t, sk[:, None]); h = h * (1 - sk) + sk * (-.0011 * wr + .0004 * smoothstep(.02, .2, _ - e))
    rgh = mix(np.full(len(P), .50), .72, sk) + .08 * n
    return c, rgh, h

def paint_head(P, N, ex, HS):
    x, a, fold = ex[:, 0], np.degrees(np.abs(ex[:, 1])), ex[:, 3]
    y = P[:, 1]
    e, d, i = HS(P)
    top = smoothstep(75, 45, a)
    neck = smoothstep(.470, .440, x)
    bw = mix(mix(.0013, .0007, top), .0006, neck)
    c = scale_paint(P, e, d, HS.tone[i], i, bw, pale=mix(CREAM, rgb('#a89a72'), (.75 * neck)[:, None]))
    h = .0007 * smoothstep(-.0002, .0020, e) * mix(1, .7, neck) + .00012 * noise(P, .0022, 141)
    # 颈部整体灰一些，褶谷更深
    c = mix(c, skin_tone(P, smoothstep(125, 70, a)), (.55 * neck)[:, None])
    c = c * (1 - .42 * smoothstep(.35, 1, fold))[:, None]
    rgh = mix(np.full(len(P), .48), .70, neck)
    # 角质喙
    my = _my(x); hb = np.interp(x, [.500, .515, .53, .55, .57, .59, .605, .613, .62], [-.062, -.0445, -.0375, -.0325, -.0285, -.0240, -.0185, -.0110, -.0040]) + .0010 * noise(P, .010, 142)
    up = smoothstep(.0009, -.0009, y - hb) * smoothstep(-.0004, .0004, y - my) * smoothstep(.503, .510, x)
    cl = np.interp(x, [.535, .55, .575, .60, .61], [-.055, -.0660, -.0730, -.079, -.09])
    lo = smoothstep(.0004, -.0004, y - my) * smoothstep(-.0009, .0009, y - cl) * smoothstep(.538, .545, x - .35 * (my - y) + .0012 * noise(P, .006, 145))
    horn = np.maximum(up, lo)
    st = fbm(np.stack([x / .0035, y / .028, np.sign(P[:, 2]) * 3 + P[:, 2] / .03], -1), 1., 143, 3)
    hc_ = ramp(np.clip(.52 + .75 * st - 9. * (y - my) * up + 6 * (y - my) * lo, 0, 1), [(0, '#2a1a10'), (.3, '#553619'), (.55, '#9a7338'), (.8, '#c9a763'), (1, '#dcc58c')])
    c = mix(c, hc_, horn[:, None]); h = mix(h, .00018 * st, horn); rgh = mix(rgh, .36, horn)
    sb = np.exp(-((y - hb) / .0009) ** 2) * smoothstep(.503, .512, x) * (y > my); c = mix(c, rgb('#33231a'), (.55 * sb)[:, None]); h -= .0004 * sb
    # 嘴缝
    fr = smoothstep(.494, .505, x) * smoothstep(.6165, .612, x)
    g = np.exp(-((my - y - .0011) / .0014) ** 2) * fr
    c = mix(c, rgb('#120b08'), (g * .88)[:, None])
    # 眼睑
    u, v, el, near = lids(P)
    ring_ = smoothstep(.0098, .0070, el) * (near > .3)
    an = np.arctan2(v, u)
    cell = np.minimum(np.abs(np.sin(an * 9 + 1.3 * np.floor(el / .0030))), np.abs(np.sin(el / .0030 * np.pi)) * 1.6)
    lid = mix(rgb('#8a7550'), mix(rgb('#33261c'), rgb('#5b4631'), np.clip(.5 + noise(P, .005, 144), 0, 1)[:, None]), smoothstep(.02, .42, cell)[:, None])
    c = mix(c, lid, ring_[:, None]); h = mix(h, .0004 * smoothstep(.05, .5, cell), ring_)
    c = mix(c, rgb('#8c7a58'), (np.exp(-((el - .0006) / .0009) ** 2) * (near > .3) * .55)[:, None])
    c = mix(c, rgb('#0c0806'), (smoothstep(.0002, -.0012, el) * (near > .3))[:, None])
    # 鼻孔
    q = np.sqrt(((x - .6135) / .0024) ** 2 + ((y + .0205) / .0020) ** 2)
    c = mix(c, rgb('#0d0907'), (np.exp(-q ** 4) * (np.abs(P[:, 2]) < .014))[:, None])
    return c, rgh, h

def paint_limb(P, N, ex, LS, fore):
    r, x, sd = ex[:, 0], ex[:, 1], ex[:, 2]
    c, h, rgh = np.zeros((len(P), 3)), np.zeros(len(P)), np.full(len(P), .55)
    for g in (1, -1):
        m = np.nonzero(sd > 0 if g > 0 else sd <= 0)[0]
        S = LS[g]; p = P[m]
        e, d, i = S(p)
        T = S.tone[i]
        bw = (mix(.00085, .00055, smoothstep(.3, .8, r[m])) + .00035 * smoothstep(.75, 1, x[m])) * (1 + .45 * noise(p, .035, 155)) if g > 0 else .0006
        q = scale_paint(p, e, d, T, i, bw, pale=mix(rgb('#b3a06e'), rgb('#d2c08a'), np.clip(.5 + .8 * noise(p, .06, 156), 0, 1)[:, None]))
        hh = .0008 * smoothstep(-.0002, .0022, e)
        root = smoothstep(.20, .03, r[m] + .05 * noise(p, .03, 151)); seam_ = smoothstep(.030, .012, ROOTS['t'].query(p, workers=-1)[0])
        wr = wrinkle(p, .013, 152) * root
        q = mix(q, skin_tone(p, .20 + .45 * smoothstep(-.06, .0, p[:, 1]) + (.35 * (1 - seam_) if g > 0 else -.10)), np.maximum(.60 * root, .95 * seam_)[:, None]) * (1 - .30 * wr)[:, None]
        # 后缘薄边发黄
        q = mix(q, CREAM * .95, (.55 * smoothstep(.965, .995, x[m]) * (1 - root))[:, None])
        q = q * (1 - .10 * smoothstep(.0, 1, fbm(p, .05, 153, 3)))[:, None]
        c[m] = q; h[m] = hh * (1 - .4 * root) - .0012 * wr + .00010 * noise(p, .002, 154); rgh[m] = .50 + .16 * root
    return c, rgh, h

def shade(P, N, i):
    m, ex = i['mat'], i['ex']
    col, rough, h = np.zeros((len(P), 3)), np.full(len(P), .55), np.zeros(len(P))
    def put(sel, r):
        col[sel], rough[sel], h[sel] = r
    s = m >= 100; put(s, paint_shell(P[s], N[s], m[s] - 100, dict(ex=ex[s])))
    s = m == 1; put(s, paint_belly(P[s], N[s], ex[s]))
    HS = head_sites()
    s = m == 2; put(s, paint_head(P[s], N[s], ex[s], HS))
    for k, (L, part) in LIMB.items():
        s = m == 10 + part
        put(s, paint_limb(P[s], N[s], ex[s], limb_sites(L, part < 3), part < 3))
    s = m == 7
    if s.any():
        e, f2, id_ = worley(P[s], .0085, 161); t = skin_tone(P[s], smoothstep(-.4, .6, N[s, 1]) * .8); w = smoothstep(.02, .22, f2 - e)
        put(s, (t * (.72 + .28 * w)[:, None], np.full(s.sum(), .65), .0006 * w))
    s = m == 8
    if s.any():
        u = ex[s, 0]; put(s, (ramp(u, [(0, '#5a3d22'), (.4, '#a88346'), (1, '#d8c28c')]), np.full(s.sum(), .35), 0 * u))
    s = m == 9
    if s.any():
        ux, uy = ex[s, 0], ex[s, 1]; r = np.sqrt(ux ** 2 + uy ** 2); an = np.arctan2(uy, ux)
        iris = mix(rgb('#4a3018'), rgb('#20140b'), np.clip(.4 + .9 * noise(np.stack([an * 4, r * 3, r * 0], -1), .6, 162), 0, 1)[:, None])
        q = mix(iris, rgb('#030202'), smoothstep(.05, -.05, r - .40)[:, None]); q = mix(q, rgb('#0e0906'), smoothstep(.58, .74, r)[:, None])
        put(s, (q, np.full(s.sum(), .07), 0 * r))
    return dict(color=np.clip(col, 0, 1), rough=np.clip(rough, .06, 1), h=h)

VIEWS = dict(
    main=[(35, 32, 1.05), (0, 5, 1.05), (0, 89, 1.0), (90, 6, 1.25), (0, -89, 1.0), (55, 14, 3.0, (.45, -.01, 0)), (215, 28, 1.15), (0, 0, 5, (.53, -.025, 0)), (90, 2, 4.2, (.58, -.02, 0))],
    head=[(0, 0, 5.5, (.53, -.028, 0)), (45, 10, 5.5, (.54, -.02, 0)), (90, 0, 6, (.60, -.03, 0)), (0, 85, 5, (.53, 0, 0)), (20, -35, 5, (.53, -.05, 0)), (15, 8, 13, (.553, -.004, .04))],
    limb=[(0, 80, 2.4, (.20, 0, .38)), (0, -80, 2.4, (.20, 0, .38)), (60, 20, 3.2, (.25, -.03, .22)), (150, 25, 3, (-.33, -.03, -.18)), (30, -35, 2.6, (.25, -.05, .15)), (200, -20, 3, (-.35, -.05, 0))],
    shell=[(0, 60, 2.6, (.05, .12, .10)), (20, 25, 3.2, (-.25, .1, .15)), (180, 12, 2.6, (-.30, .05, 0)), (75, 35, 2.6, (.2, .1, 0))],
    root=[(150, -25, 5, (.20, -.05, .17)), (30, -25, 5, (.29, -.05, .17)), (180, -30, 4, (-.38, -.04, 0)), (0, -89, 2.2, (.1, 0, 0)), (20, 30, 5, (.22, -.02, .30)), (225, -10, 5, (-.40, 0, -.05))],
    lod=[(0, 60, 1.05), (35, 18, 1.1), (0, -60, 1.05), (90, 5, 1.6)])

LIMB, ROOTS = {}, {}
def make(clay):
    hd = head(clay); bl = belly(361 if clay else 1201, 90 if clay else 420)
    g = bl.mesh(np.linspace(-math.pi, math.pi, 121), np.linspace(0, 1, 60))
    w = g.v[g.f]
    if np.cross(w[:, 1] - w[:, 0], w[:, 2] - w[:, 0])[:, 1].sum() > 0:
        g.f = g.f[:, ::-1]
    F = limbs(Body(g)); LIMB.update(F); [L.surf(np.array([0, 1.]), np.linspace(0, 1, 161)) for L, _ in F.values()]; ROOTS['t'] = cKDTree(np.concatenate([L._c[0] for L, _ in F.values()]))
    lods = [finish(*(lambda q: (q[0], 2e-6, q[1]))(build(k, hd, bl, F))) for k in (0, 1, 2)]
    if clay:
        return lods, None, [None] * 3
    hi = finish(*(lambda q: (q[0], 2e-6, q[1]))(build(-1, hd, bl, F)))
    tex = bake_pair(hi, lods[0], 2048, shade)
    return lods, tex, [shaded(g, 32, .5, .3) for g in lods]

if __name__ == '__main__':
    run('turtle', make, VIEWS, dict(rig='turtle', length=round(SNOUT - TAIL, 3), carapace=.85, joints=JOINT))
