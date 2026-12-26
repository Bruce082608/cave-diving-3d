"""蓝蛸（日间章鱼，Octopus cyanea）腕展约 0.8 m，趴在礁石上：囊状胴体歪在脑后，两眼高高隆起、横缝瞳孔；
八条腕从蹼膜下铺开，梢头打卷，口侧两列吸盘；皮肤褐底乳黄斑驳，满布乳突。用法：octopus.py [look|export] [lod] [rig] [tex] [plan]"""
from _smalllife import *

CROWN = np.array([.012, 0, 0])
S0 = .40            # 腕从这一段起改用规则圆管，之前与头、蹼膜连成一体
# 各腕：起始方位角（从 +X 转向 +Z），长度，中段弯，梢头卷，梢头抬，口面侧翻
ARMS = [(17, .430, .70, 4.6, .012, 1.15), (62, .440, -.55, -4.9, .020, 1.25), (108, .420, .55, 5.2, .008, 1.1), (150, .400, .50, 4.4, .014, 1.2),
        (-158, .390, -.45, -5.0, .010, 1.2), (-113, .425, .60, 4.7, .022, 1.15), (-66, .435, -.60, -5.4, .010, 1.2), (-24, .420, .35, 4.2, .016, 1.1)]
Y0 = curve([0, .03, .06, .095, .13, .165, .22], [.046, .044, .038, .0275, .0175, .0115, .008])


class Arm:
    """一条腕的中线与标架：s 0..1，O 朝口侧，B 横向，T 切向。"""

    def __init__(self, k, n=90):
        th, L, c0, c1, lift, roll = ARMS[k]
        rng = np.random.default_rng(30 + k)
        self.k, self.L = k, L
        s = np.linspace(0, 1, n)
        w = rng.normal(0, 1, 6)
        h = math.radians(th) + c0 * smoothstep(.22, .72, s) + c1 * np.clip((s - .52) / .48, 0, 1) ** 1.75 + .20 * np.interp(s, np.linspace(0, 1, 6), w) * smoothstep(.25, .45, s) * smoothstep(1, .75, s)
        d = np.stack([np.cos(h), 0 * h, np.sin(h)], 1)
        p = CROWN + d[0] * .026 + np.r_[np.zeros((1, 3)), np.cumsum((d[1:] + d[:-1]) / 2, 0)] * L / (n - 1)
        r = self.rad(s)
        far = np.hypot(p[:, 0] - CROWN[0], p[:, 2])
        rest = r * .90 + .0065 * (1 + np.sin(s * 11 + k * 2.1)) * smoothstep(.40, .55, s) * smoothstep(1, .8, s) + lift * smoothstep(.66, 1, s)
        p[:, 1] = mix(Y0(far), rest, smoothstep(.26, .46, s))
        self.s, self.p = s, p
        self.T = unit(np.gradient(p, axis=0))
        out = unit(np.cross(self.T, [0, 1, 0])) * np.sign(c1)            # 卷曲的外侧（右手系：切向 × 上）
        q = roll * smoothstep(.36, .72, s)
        O = -np.array([0, 1, 0]) * np.cos(q)[:, None] + out * np.sin(q)[:, None]
        self.O = unit(O - self.T * (O * self.T).sum(1, keepdims=True))
        self.B = np.cross(self.T, self.O)

    @staticmethod
    def rad(s):
        return .0168 * np.interp(s, [0, .15, .35, .6, .8, .93, 1], [1.05, .96, .74, .44, .25, .135, .07])

    def at(self, s):
        f = lambda X: np.stack([np.interp(s, self.s, X[:, j]) for j in range(3)], -1)
        return f(self.p), unit(f(self.T)), unit(f(self.O)), unit(f(self.B))


A8 = [Arm(k) for k in range(8)]
EYES = [(np.array([.0235, .0925, z * .0225]), unit(np.array([.22, .24, z * .95]))) for z in (1, -1)]
ER = .0112


# ------------------------------------------------------------------ 躯体距离场
def arm_theta(r):
    """每条腕在半径 r 处的方位角，给蹼膜定位。"""
    out = []
    for a in A8:
        q = a.p - CROWN
        d = np.hypot(q[:, 0], q[:, 2]); m = np.argmax(d > .19) or len(d) - 1
        th = np.unwrap(np.arctan2(q[:m, 2], q[:m, 0]))
        out.append(np.interp(r, d[:m], th))
    return np.stack(out, -1)


@numba.njit(parallel=True, fastmath=True)
def _caps(p, a, b, ra, rb, own, k, n):
    """若干条折线的距离：同一条内取最小，不同条之间圆滑并。"""
    m = p.shape[0]
    out = np.empty(m)
    for i in numba.prange(m):
        x, y, z = p[i]
        best = np.full(n, 1e3)
        for j in range(a.shape[0]):
            dx, dy, dz = b[j, 0] - a[j, 0], b[j, 1] - a[j, 1], b[j, 2] - a[j, 2]
            ex, ey, ez = x - a[j, 0], y - a[j, 1], z - a[j, 2]
            t = min(max((ex * dx + ey * dy + ez * dz) / (dx * dx + dy * dy + dz * dz + 1e-15), 0.), 1.)
            ex -= t * dx; ey -= t * dy; ez -= t * dz
            d = math.sqrt(ex * ex + ey * ey + ez * ez) - ra[j] - (rb[j] - ra[j]) * t
            if d < best[own[j]]:
                best[own[j]] = d
        r = best[0]
        for q in range(1, n):
            h = max(k - abs(r - best[q]), 0.) / k
            r = min(r, best[q]) - h * h * k * .25
        out[i] = r
    return out


def _capset():
    a, b, ra, rb, own = [], [], [], [], []
    for k, A in enumerate(A8):
        s = np.linspace(0, S0 + .10, 26)
        p = A.at(s)[0]
        r = A.rad(s) * mix(1, .35, smoothstep(S0 - .015, S0 + .10, s))       # 收进圆管里
        a.append(p[:-1]); b.append(p[1:]); ra.append(r[:-1]); rb.append(r[1:]); own += [k] * 25
    return (*(np.concatenate(q) for q in (a, b, ra, rb)), np.array(own))


CAPS = _capset()
PAPS = None


def core(P):
    """胴、头、眼丘、蹼膜、水管、腕根。"""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    # 胴体：后部下垂，稍歪向一侧
    q = P.copy()
    b = smoothstep(-.03, -.16, x)
    q[..., 1] = y + .010 * b; q[..., 2] = z - .010 * b
    man = smin(sd_ellipsoid(q, (-.096, .073, 0), (.063, .047, .051)), sd_ellipsoid(q, (-.046, .070, 0), (.044, .037, .037)), .045)
    man = man + .0022 * np.sin(x * 70 + 3 * np.sin(z * 40)) * smoothstep(.02, -.02, y - .06) * .6      # 侧面松皮的褶
    head = sd_ellipsoid(P, (.014, .066, 0), (.038, .036, .032))
    d = smin(man, head, .016)
    for c, n in EYES:
        d = smin(d, sd_sphere(P, c - n * .004, .0150), .016)
        d = smin(d, sd_ellipsoid(P, c + [0, .0085, 0] + n * .001, (.0125, .0065, .0085)), .006)         # 上睑
    # 蹼膜：腕间的裙，边缘内凹
    r, th = np.hypot(x - CROWN[0], z), np.arctan2(z, x - CROWN[0])
    if not hasattr(core, 'lut'):
        core.lut = (np.linspace(0, .19, 40), arm_theta(np.linspace(0, .19, 40)))
    rl, tl = core.lut
    D = np.stack([np.abs((th - np.interp(r, rl, tl[:, i]) + math.pi) % tau - math.pi) for i in range(8)], -1)
    D.sort(-1)
    bt = 2 * D[..., 0] / (D[..., 0] + D[..., 1] + 1e-9)
    edge = .172 - .064 * bt ** 1.3
    fold = .0016 * np.sin(th * 23 + r * 60) * bt
    top = Y0(np.minimum(r, .2)) + .002 - (.0055 * bt + .030 * bt * smoothstep(.055, .125, r)) * smoothstep(.03, .07, r) + fold
    top = np.maximum(top, .0035)
    web = smax((y - top) * .86, r - edge, .010)
    legs = _caps(np.ascontiguousarray(P.reshape(-1, 3)), *CAPS, .010, 8).reshape(x.shape)
    d = smin(d, smin(web, legs, .014), .022)
    # 水管：从胴缘下伸向右前，管口开孔
    a, b_ = np.array([-.030, .056, .030]), np.array([.016, .058, .060])
    fun = sd_tube(P, [a, (a + b_) / 2 + [-.002, -.003, .004], b_], [.0135, .0105, .0085])
    fun = smax(fun, -sd_capsule(P, b_ - unit(b_ - a) * .010, b_ + unit(b_ - a) * .01, .0040, .0066), .002)
    fun = smax(fun, (P - b_) @ unit(b_ - a) - .004, .002)
    d = smin(d, fun, .007)
    # 眼窝
    for c, n in EYES:
        d = smax(d, -sd_sphere(P, c + n * .0012, ER + .0004), .0022)
    return smax(d, -y - .002, .004)


def march(p, d, back):
    """从体外沿 -d 走到表面。"""
    q = p + d * back
    for _ in range(40):
        q = q - d * core(q[None])[0] * .8
    return q


def papillae():
    """大乳突：眼上两对“角”，胴背、头侧、蹼膜上若干。返回 (根, 梢, 根半径, 梢半径)。"""
    rng = np.random.default_rng(12)
    out = []
    for c, n in EYES:
        sz = np.sign(n[2])
        for dx, h in ((-.004, .0135), (.0045, .0090), (-.012, .0065)):
            b = c + [dx, .0135, -sz * .002]
            out.append((b - [0, .006, 0], b + unit([dx * 30 - .1, 1, sz * .35]) * h, .0048, .0010))
    for x, z, h in [(-.055, .012, .0080), (-.060, -.016, .0085), (-.085, .028, .0100), (-.090, -.004, .0090), (-.088, -.034, .0095), (-.118, .016, .0100), (-.122, -.022, .0085), (-.142, .002, .0080), (-.070, .040, .0060), (-.106, .044, .0070), (-.112, -.046, .0070), (-.028, .0, .0055), (.004, .010, .0045), (.006, -.012, .0050)]:
        q = np.array([x + rng.normal(0, .003), 0, z + rng.normal(0, .003)])
        d = unit(np.array([(x + .09) * 3 if x < -.04 else 0, 1., z * 14]))
        s = march(np.array([q[0], .07, q[2]]), d, .08)
        out.append((s - d * .004, s + unit(d + rng.normal(0, .15, 3)) * h, .0062, .0011))
    for k in range(26):                               # 蹼膜和腕根
        th, r = rng.random() * tau, rng.uniform(.055, .125)
        s = march(CROWN + [r * math.cos(th), .02, r * math.sin(th)], np.array([0, 1., 0]), .12)
        out.append((s - [0, .003, 0], s + unit(np.array([math.cos(th) * .4, 1, math.sin(th) * .4])) * rng.uniform(.003, .0055), .0042, .0010))
    return out


def body_sdf(P):
    P = np.asarray(P, float)
    d = core(P)
    global PAPS
    if PAPS is None:
        PAPS = papillae()
    a, b, ra, rb = (np.array([q[j] for q in PAPS], float) for j in range(4))
    near = d < .022
    if near.any():
        q = P[near]
        d[near] = smin(d[near], _caps(q, a, b, ra, rb, np.arange(len(a)) % 1, .004, 1), .0065)
        d[near] -= skin_h(q)
    return d


def skin_h(P):
    """中等大小的疣突（米）：网格和法线图共用。"""
    d1, _, i = worley(P + .0016 * np.stack([noise(P, .012, 71), noise(P, .012, 72), noise(P, .012, 73)], -1), .0135, 7)
    return .0022 * np.exp(-(d1 / .24) ** 2) * smoothstep(.30, .85, i)


# ------------------------------------------------------------------ 腕的圆管、吸盘、眼
def ring_r(a):
    """截面：口侧略扁。"""
    return 1 - .10 * np.exp(-((np.minimum(a, tau - a)) / .55) ** 2)


def strip(k):
    """每条腕在贴图里的梯形条：根宽梢窄，两两颠倒相嵌。返回 v→(中心 u, 半宽, v)。"""
    X, Y = 736 + (k % 4 // 2) * 144, (4, 516)[k // 4]
    flip = k % 2
    def f(t, a):
        t, a = np.broadcast_arrays(np.asarray(t, float), np.asarray(a, float))
        w = mix(54, 13, t ** .8)
        c = X + 86 + (54 - w) if flip else X + 55 - (54 - w)
        return np.stack([(c + (a / tau - .5) * 2 * (w - 1.5)) / 1024, ((1 - t if flip else t) * 500 + Y + 2) / 1024], -1)
    return f


def limb(k, m, n, start=S0 - .03, tip=1.):
    A = A8[k]
    s = mix(start, 1, np.linspace(0, 1, m) ** .92)
    p, T, O, B = A.at(s)
    a = np.arange(n + 1) / n * tau
    r = A.rad(s)[:, None] * ring_r(a[:-1]) * (1 if n > 5 else 1.06)
    P = p[:, None] + (r * np.cos(a[:-1]))[..., None] * O[:, None] + (r * np.sin(a[:-1]))[..., None] * B[:, None]
    t = (s - (S0 - .03)) / (1 - S0 + .03)
    f = strip(k)
    TT, AA = np.meshgrid(t, a, indexing='ij')
    x = np.clip((s - S0 - .02) / (.98 - S0), 0, 1) ** 1.25
    rig = np.stack([x, x, np.full(m, (k + 1) / 255), 0 * x], 1)
    g = skin(P, f(TT, AA), closed=True, rig=np.repeat(rig[:, None], n, 1))
    # 梢头收尖
    e = len(g.v)
    V = np.concatenate([g.v, (p[-1] + T[-1] * r[-1].mean() * 2.0)[None]])
    j = np.arange(n); b = (m - 1) * n
    F = np.concatenate([g.f, np.stack([b + j, b + (j + 1) % n, np.full(n, e)], 1)])
    U = np.concatenate([g.uv, np.stack([f(1., a[:-1]), f(1., a[1:]), f(1., (a[:-1] + a[1:]) / 2)], 1)])
    g = G(V, F, U, np.concatenate([g.rig, rig[-1:]]), 1)
    nn = Geo.normals(g)
    if ((nn[:-1] * (P.reshape(-1, 3) - np.repeat(p, n, 0))).sum()) < 0:
        g = g.flipped()
    return g


def sucker_spots(k):
    """两列交错的吸盘：返回 s、列号、半径。"""
    A, s, out, j = A8[k], .17, [], 0
    while s < .985:
        r = float(A.rad(np.array(s))) * .43
        out.append((s, 1 if j % 2 else -1, r)); j += 1
        s += r * 1.18 / A.L
    return np.array(out)


SPOTS = [sucker_spots(k) for k in range(8)]
ROW = .56           # 两列离口侧中线的角度


def suckers(rect, most):
    """看得见的吸盘做成小杯：外壁一圈，杯口凹面一圈。"""
    n = 6
    a = np.arange(n) / n * tau
    ring = lambda r, z: np.stack([r * np.cos(a), r * np.sin(a), np.full(n, z)], 1)
    V = np.concatenate([ring(.86, -.35), ring(1.0, .42), [[0, 0, .10]]])
    F, U = [], []
    e = lambda r, j: (.5 + .5 * r * math.cos(j / n * tau), .5 + .5 * r * math.sin(j / n * tau))
    for j in range(n):
        q = (j + 1) % n
        F += [(j, q, n + q), (j, n + q, n + j), (n + j, n + q, 2 * n)]
        U += [(e(1, j), e(1, j + 1), e(.80, j + 1)), (e(1, j), e(.80, j + 1), e(.80, j)), (e(.80, j), e(.80, j + 1), (.5, .5))]
    U = np.array(rect[:2]) + np.array(U) * (np.array(rect[2:]) - np.array(rect[:2]))
    N = np.concatenate([unit(ring(1, .1)), unit(ring(.45, 1)), [[0, 0, 1.]]])
    p = G(V, np.array(F), U, None, 0, N)
    A_, B_, C_ = (p.v[p.f[:, q]] for q in range(3))
    if (np.cross(B_ - A_, C_ - A_) * N[p.f[:, 0]]).sum() < 0:
        p.f, p.uv = p.f[:, ::-1].copy(), p.uv[:, ::-1].copy()
    P, M, S, R, W, rng = [], [], [], [], [], np.random.default_rng(5)
    for k, q in enumerate(SPOTS):
        c, T, O, B = A8[k].at(q[:, 0])
        a_ = q[:, 1] * ROW
        d = np.cos(a_)[:, None] * O + np.sin(a_)[:, None] * B
        pos = c + d * (A8[k].rad(q[:, 0]) * ring_r(np.abs(a_)))[:, None]
        see = (d[:, 1] > -.80) & (q[:, 0] > .36) & (q[:, 0] < .93)
        x = np.clip((q[:, 0] - S0 - .02) / (.98 - S0), 0, 1) ** 1.25
        P.append(pos[see]); M.append(d[see]); S.append(q[see, 2]); R.append(np.stack([x, x, np.full(len(x), (k + 1) / 255), 0 * x], 1)[see]); W.append(q[see, 2] * (1.2 + d[see, 1]))
    P, M, S, R, W = (np.concatenate(z) for z in (P, M, S, R, W))
    i = np.argsort(-W)[:most]
    return stamp(p, basis(M[i]), P[i], S[i] * rng.uniform(.88, 1.06, len(i)), R[i], np.repeat(rng.uniform(.88, 1.04, (len(i), 1)), 3, 1))


def eyeballs(rect, nr, na):
    out = []
    for c, n in EYES:
        X = unit(np.cross([0, 1, 0], n)); Y = np.cross(n, X)
        t = np.linspace(0, 1.45, nr + 1)[1:]; a = np.arange(na) / na * tau
        rr = np.concatenate([[0], np.repeat(np.sin(t), na)]); hh = np.concatenate([[1], np.repeat(np.cos(t), na)]); aa = np.concatenate([[0], np.tile(a, nr)])
        e = X * (rr * np.cos(aa))[:, None] + Y * (rr * np.sin(aa))[:, None] + n * hh[:, None]
        U = np.stack([.5 + .5 * rr * np.cos(aa), .5 + .5 * rr * np.sin(aa)], 1)
        F = [(0, 1 + j, 1 + (j + 1) % na) for j in range(na)]
        for i in range(nr - 1):
            for j in range(na):
                p, q = 1 + i * na + j, 1 + i * na + (j + 1) % na
                F += [(p, p + na, q + na), (p, q + na, q)]
        F = np.array(F)
        U = np.array(rect[:2]) + U[F] * (np.array(rect[2:]) - np.array(rect[:2]))
        g = G(c + n * .0010 + e * ER, F, U, np.tile([0, 0, 9 / 255, 0], (len(e), 1)), 3, e)
        a_, b_, c_ = (g.v[g.f[:, q]] for q in range(3))
        if (np.cross(b_ - a_, c_ - a_) * e[g.f[:, 0]]).sum() < 0:
            g.f, g.uv = g.f[:, ::-1].copy(), g.uv[:, ::-1].copy()
        out.append(g)
    return out


# ------------------------------------------------------------------ 上色
_TREE = None


def arm_param(P):
    """任意点归到最近的腕：编号、s、口侧起的角度、离轴距离/半径。"""
    global _TREE
    if _TREE is None:
        s = np.linspace(0, 1, 500)
        F = [A.at(s) for A in A8]
        _TREE = (cKDTree(np.concatenate([f[0] for f in F])), s, [np.concatenate([f[j] for f in F]) for j in range(4)])
    t, s, (c, T, O, B) = _TREE
    _, i = t.query(P)
    d = P - c[i]
    return i // 500, s[i % 500], np.arctan2((d * B[i]).sum(1), (d * O[i]).sum(1)), np.linalg.norm(d - T[i] * (d * T[i]).sum(1, keepdims=True), axis=1) / Arm.rad(s[i % 500])


def tones(P, N, on_arm):
    """返回颜色、微起伏。花纹按空间位置取，躯体和腕在接口处自然接上。"""
    k, s, a, rel = arm_param(P)
    wp = P + .006 * np.stack([noise(P, .03, 81), noise(P, .03, 82), noise(P, .03, 83)], -1)
    m1, m2, m3 = fbm(wp, .060, 1, 3), fbm(wp, .020, 5, 3), noise(P, .0065, 9)
    v = .47 + .42 * m1 + .34 * m2 + .06 * m3
    c = ramp(v, [(0, '#2f1f16'), (.22, '#4e3423'), (.45, '#7b5638'), (.64, '#a17d55'), (.82, '#c9ae82'), (1, '#e4d5b2')])
    # 锈红的一层色素
    c = mix(c, c * np.array([1.15, .82, .66]), (.55 * smoothstep(.0, .6, noise(P, .035, 15)))[:, None])
    # 乳黄碎斑
    q = fbm(wp, .013, 21, 2) + .35 * m1
    c = mix(c, rgb('#dcc9a0'), (.62 * smoothstep(.34, .52, q))[:, None])
    c = mix(c, rgb('#33211a'), (.55 * smoothstep(.36, .56, -q + .1 * m3))[:, None])
    # 皮肤的小块与沟
    w = P + .0010 * np.stack([noise(P, .006, 91), noise(P, .006, 92), noise(P, .006, 93)], -1)
    d1, d2, cid = worley(w, .0048, 11)
    g = smoothstep(.0, .20, d2 - d1)
    e1, e2, _ = worley(w, .0021, 12)
    c = c * (mix(.62, 1.04, g) * (1 + .16 * (cid - .5)) * mix(.90, 1.02, smoothstep(0, .25, e2 - e1)))[:, None]
    h = .00042 * (g ** .7) + .00014 * smoothstep(0, .4, e2 - e1)
    # 疣突顶上发白
    sk = skin_h(P) / .0022
    c = mix(c, rgb('#e6d8b8'), (.55 * smoothstep(.35, .95, sk + .12 * m3))[:, None])
    c = c * (1 - .22 * smoothstep(.02, .15, sk) * smoothstep(.40, .2, sk))[:, None]
    # 腕背成对的白点
    ca = np.abs(np.abs(a) - 2.45)
    beat = np.abs(((s * 21 + .13 * k) % 1) - .5)
    dots = smoothstep(.34, .16, np.hypot(ca / 1.0, beat * 1.25)) * smoothstep(.20, .32, s) * (rel < 1.6) * smoothstep(.05, .35, (np.floor(s * 21 + .13 * k) * 7 + k * 3) % 5 / 4)
    c = mix(c, rgb('#ece2c8'), (.62 * dots)[:, None])
    # 口侧：灰乳色，蹼膜底面同色
    oral = np.where(on_arm | (rel < 1.35), smoothstep(-.10, .55, np.cos(a) + .12 * m2) * smoothstep(.12, .3, s), 0)
    oral = np.maximum(oral, smoothstep(-.3, -.8, N[:, 1]) * (P[:, 1] < .03))
    pale = mix(rgb('#a48f78'), rgb('#dccbb0'), np.clip(.5 + .5 * m2 + .3 * m3, 0, 1)[:, None])
    c = mix(c, pale * mix(.84, 1.02, g)[:, None], (.85 * oral)[:, None])
    h = h * (1 - .6 * oral)
    # 画出来的吸盘：小的和压在底下的都靠它
    S = np.zeros(len(P)); C = np.zeros(len(P))
    for q in range(8):
        m = np.nonzero((k == q) & (np.cos(a) > .2) & (s > .16))[0]
        if not len(m):
            continue
        sp = SPOTS[q]; L = A8[q].L
        R = Arm.rad(sp[:, 0])
        t = cKDTree(np.stack([sp[:, 0] * L, sp[:, 1] * ROW * R], 1))
        rr = Arm.rad(s[m])
        dd, j = t.query(np.stack([s[m] * L, a[m] * rr], 1), distance_upper_bound=.02)
        ok = np.isfinite(dd); j = np.where(ok, j, 0)
        x = np.where(ok, dd / sp[j, 2], 9)
        S[m] = smoothstep(1.02, .90, x); C[m] = smoothstep(.62, .40, x)
        h[m] += sp[j, 2] * (.55 * smoothstep(1.05, .80, x) - .50 * C[m])
    c = mix(c, rgb('#e9dcc4'), (.85 * S)[:, None])
    c = mix(c, rgb('#8f745c'), (.75 * C)[:, None])
    c = c * (1 - .30 * np.clip(np.exp(-((S - .35) / .25) ** 2) * (S > .02) * (S < .8), 0, 1))[:, None]
    return c, h, oral, k, s, a, rel


def paint(P, N, info):
    on = info['mat'] == 1
    c, h, oral, *_ = tones(P, N, on)
    b = ~on
    x, y, z = P.T
    r = np.hypot(x - CROWN[0], z)
    m2 = noise(P, .012, 41)
    # 蹼膜两侧的眼斑：深褐椭圆，外镶淡环
    for sz in (1, -1):
        th = np.arctan2(z * sz, x - CROWN[0])
        d = np.hypot((th - 1.50) * .100 / .0135, (r - .098) / .0170) + .10 * m2
        k = b * (y < .045)
        c = mix(c, rgb('#d3bb8c'), (.60 * np.exp(-((d - 1.18) / .16) ** 2) * k)[:, None])
        c = mix(c, rgb('#1d120d'), (.88 * smoothstep(1.02, .78, d) * k)[:, None])
    # 眼周：放射暗纹、眼睑白边
    for e, n in EYES:
        q = P - e
        ax = unit(np.cross([0, 1, 0], n)); up = np.cross(n, ax)
        u, v, w = q @ ax, q @ up, q @ n
        d = np.hypot(u, v)
        f = b * (w > -.004) * (np.linalg.norm(q, axis=1) < .034)
        an = np.arctan2(v, u)
        ray = smoothstep(.25, .75, np.cos(an * 7 + 1.2 * m2)) * smoothstep(.010, .014, d) * smoothstep(.030, .017, d)
        c = mix(c, rgb('#2b1a12'), (.60 * ray * f)[:, None])
        c = mix(c, rgb('#d9c79f'), (.50 * np.exp(-((d - .0118) / .0013) ** 2) * f)[:, None])
        c = np.where(((np.linalg.norm(q - n * .0012, axis=1) < ER + .0010) & b)[:, None], rgb('#2a1b14'), c)
    # 水管淡色、管口深
    a_, b_ = np.array([-.030, .056, .030]), np.array([.016, .058, .060])
    t = np.clip(((P - a_) @ (b_ - a_)) / ((b_ - a_) @ (b_ - a_)), 0, 1.2)
    d = np.linalg.norm(P - a_ - t[:, None] * (b_ - a_), axis=1)
    k = b * smoothstep(.0145, .0115, d) * smoothstep(.30, .55, t)
    c = mix(c, rgb('#cdb892') * (1 + .15 * m2)[:, None], (.60 * k)[:, None])
    c = np.where((b & (t > .80) & (d < .0052))[:, None], rgb('#1c110d'), c)
    # 大乳突尖白
    a0, a1 = (np.array([q[j] for q in PAPS], float) for j in range(2))
    dt, i = cKDTree(a1).query(P)
    c = mix(c, rgb('#eadfc4'), (.65 * smoothstep(.0055, .0015, dt) * b)[:, None])
    rough = .46 + .10 * oral + .05 * m2
    if b.any():
        hb = np.zeros(len(P))
        hb[b] = -np.clip(body_sdf(P[b]), -.004, .004)
        h = h + hb
    m = on
    h[m] += skin_h(P[m]) * (1 - oral[m]) * smoothstep(.95, .6, Arm.rad(np.array(0.)) * 0 + arm_param(P[m])[1])
    paint.h = h
    return np.clip(c, 0, 1), np.clip(rough, 0, 1)


def eye_map(n=300):
    y, x = np.mgrid[0:n, 0:n] / n * 2 - 1
    r, a = np.hypot(x, y), np.arctan2(y, x)
    f, g = pnoise((n, n), 30, 1, 2), pnoise((n, n), 8, 2)
    ir = .5 + .5 * np.sin(a * 60 + 6 * f)
    c = mix(rgb('#b98d3e'), rgb('#ead9a2'), np.clip(.45 + .28 * ir + .4 * f + .3 * smoothstep(.25, .5, r), 0, 1)[..., None])
    c = mix(c, rgb('#5a3a1e'), smoothstep(.62, .80, r)[..., None])
    # 瞳孔：横缝，两端微微下弯
    q = np.maximum(np.abs(x) / .56, 0); yy = (y + .03 + .10 * x * x) / (.135 * np.sqrt(np.clip(1 - .55 * q ** 4, .02, 1)))
    pu = smoothstep(1.06, .92, np.maximum(q, np.abs(yy)))
    c = mix(c, rgb('#fff2c4'), (.5 * np.exp(-((np.maximum(q, np.abs(yy)) - 1.18) / .12) ** 2))[..., None])
    c = mix(c, rgb('#050404'), pu[..., None])
    c = mix(c, rgb('#241710'), smoothstep(.82, .95, r)[..., None])
    return c, relief(.1 * g, .1, .1), np.full((n, n), .10)


def sucker_map(n=240):
    y, x = np.mgrid[0:n, 0:n] / n * 2 - 1
    r, a = np.hypot(x, y), np.arctan2(y, x)
    f = pnoise((n, n), 26, 3, 2)
    rad = .5 + .5 * np.sin(a * 22 + f)
    c = mix(rgb('#ecdfc8'), rgb('#cdb596'), np.clip(.35 + .4 * f, 0, 1)[..., None])
    c = mix(c, mix(rgb('#a98d72'), rgb('#d9c5a8'), (rad * .8)[..., None]), (smoothstep(.76, .62, r))[..., None])
    c = mix(c, rgb('#5d4636'), smoothstep(.30, .16, r)[..., None])
    c = c * (1 - .28 * smoothstep(.84, 1., r))[..., None]
    H = .8 * np.exp(-((r - .78) / .10) ** 2) + .18 * rad * smoothstep(.3, .45, r) * smoothstep(.72, .6, r) - .9 * smoothstep(.34, .12, r)
    return np.clip(c, 0, 1), relief(blur(H, 1.5), .02, .35), np.full((n, n), .42)


# ------------------------------------------------------------------ 组装
def body_mesh():
    f = PREVIEW / 'octo_body.npz'
    import hashlib
    key = hashlib.md5(pathlib.Path(__file__).read_text(encoding='utf8').split('# ------------------------------------------------------------------ 腕的圆管')[0].encode()).hexdigest()
    if f.exists():
        z = np.load(f, allow_pickle=False)
        if str(z['key']) == key:
            return Geo(z['v'], z['f'])
    g = from_sdf(body_sdf, (-.215, -.008, -.215), (.225, .135, .215), .0022, smooth=2)
    PREVIEW.mkdir(parents=True, exist_ok=True)
    np.savez(f, v=g.v, f=g.f, key=key)
    return g


def big_only(g):
    """只留最大的一块。"""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    i = g.f[:, [0, 1, 2]].ravel(); j = g.f[:, [1, 2, 0]].ravel()
    n, lab = connected_components(coo_matrix((np.ones(len(i)), (i, j)), (len(g.v),) * 2), directed=False)
    k = np.bincount(lab).argmax()
    m = lab[g.f[:, 0]] == k
    u, inv = np.unique(g.f[m], return_inverse=True)
    return Geo(g.v[u], inv.reshape(-1, 3))


def trim(g):
    """蹼膜正下方贴地的面看不见，去掉。"""
    c = g.v[g.f].mean(1)
    n = np.cross(g.v[g.f[:, 1]] - g.v[g.f[:, 0]], g.v[g.f[:, 2]] - g.v[g.f[:, 0]]); n = unit(n)
    hid = (n[:, 1] < -.8) & (np.hypot(c[:, 0] - CROWN[0], c[:, 2]) < .085) & (c[:, 1] < .004)
    u, inv = np.unique(g.f[~hid], return_inverse=True)
    return Geo(g.v[u], inv.reshape(-1, 3))


if __name__ == '__main__':
    PAPS = papillae()
    hi = big_only(body_mesh())
    print('细网格', hi.tris)
    body = [trim(decimate(hi, n)) for n in (5600, 1250, 190)]
    b0 = unwrap(body[0], 60, .006)
    BR = (3 / 1024, 295 / 1024, 731 / 1024, 1021 / 1024)
    put = lambda uv: np.array(BR[:2]) + uv * (np.array(BR[2:]) - np.array(BR[:2]))
    b0.uv = put(b0.uv)
    arms_ = [[limb(k, *d) for k in range(8)] for d in ((26, 8), (13, 5), (6, 3))]
    b0.mat[:] = 0
    base = fuse(wrap(b0), *arms_[0])
    base.nrm = None
    base.mat = np.concatenate([np.zeros(b0.tris, int)] + [np.ones(g.tris, int) for g in arms_[0]])
    tex = bake(base, 1024, paint, lambda P, N, i: paint.h, 1.)
    # 眼、吸盘贴图直接写进空处
    A = Atlas(1024)
    er = A.put(12, 60, *eye_map(), ss=2)
    sr = A.put(190, 60, *sucker_map(), ss=2)
    extra = A.done(1024, 1024)
    m = np.zeros((1024, 1024), bool); m[1024 - 290:, :720] = True
    for q in tex:
        tex[q] = np.where(m[..., None] if tex[q].ndim == 3 else m, extra[q], tex[q])
    tex['rough'] = cv2.resize(tex['rough'], (512, 512), interpolation=cv2.INTER_AREA)
    lods = []
    for k in range(3):
        b = b0 if k == 0 else body[k]
        if k:
            b.uv, _ = carry_uv(b0, b)
        b = wrap(b)
        x = arm_param(b.v)
        parts = [b, *arms_[k], *eyeballs(er, *((4, 11), (2, 7), (1, 5))[k])]
        if k == 0:
            parts.append(suckers(sr, 175))
        print(k, b.tris, sum(g.tris for g in arms_[k]), sum(p.tris for p in parts[9:]))
        lods.append(tidy(fuse(*parts)))
    ship('octopus', lods, tex, reach=.07, floor=0., gamma=.8, lo=.18, samples=36, soft=0., rig='octopus', length=.80, speed=.1,
         views=((30, 22), (0, 88), (75, 8, 2.6, (.02, .06, 0)), (25, 30, 3.0, (.10, .02, .12))) if 'plan' not in ARGS else ((0, 89.9),), size=640)
