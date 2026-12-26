"""海岸植物共用件：叶片模板、分枝骨架、叶脉贴图、叶丛贴图、统一的预览和输出入口。"""
from _coast import *
from scipy.spatial import cKDTree


# ------------------------------------------------------------------ 叶片模板：点 (x 横 -1..1, y 沿长 0..1)，三角逆时针
def tpl_kite(y=.52, x=1.):
    return np.array([(0, 0), (x, y), (0, 1), (-x, y)]), np.array([(0, 1, 2), (0, 2, 3)])


def tpl_hex(y1=.30, x1=.86, y2=.68, x2=.90):
    """六边形叶，沿中脉折，每面 4 个三角。"""
    return np.array([(0, 0), (x1, y1), (x2, y2), (0, 1), (-x2, y2), (-x1, y1)]), np.array([(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 5)])


def tpl_bent(y1=.30, x1=.86, y2=.68, x2=.90, ym=.5):
    """中脉多一点，可以弯，每面 6 个三角。"""
    return np.array([(0, 0), (x1, y1), (x2, y2), (0, 1), (-x2, y2), (-x1, y1), (0, ym)]), np.array([(0, 1, 6), (1, 2, 6), (2, 3, 6), (3, 4, 6), (4, 5, 6), (5, 0, 6)])


def tpl_oval(ys, ws, tip=True, base=True):
    """逐站宽度的叶：每站左中右三点。base/tip 为真时首尾收成一点。"""
    P, rows = [], []
    k = len(ys)
    for i, (y, w) in enumerate(zip(ys, ws)):
        if (i == 0 and base) or (i == k - 1 and tip):
            rows.append([len(P)]); P.append((0, y))
        else:
            rows.append([len(P), len(P) + 1, len(P) + 2]); P += [(-w, y), (0, y), (w, y)]
    F = []
    for a, b in zip(rows[:-1], rows[1:]):
        if len(a) == 1:
            F += [(a[0], b[1], b[0]), (a[0], b[2], b[1])]
        elif len(b) == 1:
            F += [(a[0], a[1], b[0]), (a[1], a[2], b[0])]
        else:
            for j in range(2):
                F += [(a[j], a[j + 1], b[j + 1]), (a[j], b[j + 1], b[j])]
    return np.array(P, float), np.array(F)


def leaves(tpl, B, D, N, L, W, rect, back=None, fold=.25, bend=.3, twist=0., rig=None, soft=0., tint=None, lift=.0006, two=True, wave=0., root=None):
    """一批叶片。B 叶基 (n,3)，D 朝向，N 正面法线（自动正交），L 长，W 半宽。bend 为整片弯过的弧度，fold 两缘抬起（乘半宽）。
    rig (n,4) 叶基处的值，soft 叶尖处 rig.y 增量。root：贴图上叶柄处 v 的起点。"""
    q, F = tpl
    B = np.asarray(B, float)
    n = len(B)
    ex = lambda a: np.broadcast_to(np.asarray(a, float), (n,))[:, None]
    D = unit(np.broadcast_to(D, (n, 3)))
    N = np.broadcast_to(N, (n, 3))
    N = N - D * dot(N, D)
    bad = np.linalg.norm(N, axis=1) < 1e-5
    if bad.any():
        N = np.where(bad[:, None], np.cross(D, [.31, .2, .93]), N)
    N = unit(N)
    S = np.cross(D, N)
    L, W, fold, twist, soft = ex(L), ex(W), ex(fold), ex(twist), ex(soft)
    b = ex(bend) + 1e-6
    x, y = q[None, :, 0], q[None, :, 1]
    along, down = np.sin(b * y) / b, (1 - np.cos(b * y)) / b
    # 当地坐标架随弯曲转
    Dl = D[:, None] * np.cos(b * y)[..., None] - N[:, None] * np.sin(b * y)[..., None]
    Nl = N[:, None] * np.cos(b * y)[..., None] + D[:, None] * np.sin(b * y)[..., None]
    tw = twist * y
    Sl = S[:, None] * np.cos(tw)[..., None] + Nl * np.sin(tw)[..., None]
    Ml = np.cross(Sl, Dl)
    h = np.abs(x) * fold + (wave * np.sin(y * 9 + x * 2 + np.arange(n)[:, None] * 1.7) * np.abs(x) if np.any(wave) else 0)
    V = B[:, None] + L[..., None] * (D[:, None] * along[..., None] - N[:, None] * down[..., None]) + (W * x)[..., None] * Sl + (W * h)[..., None] * Ml
    m = len(q)
    f = (F[None] + np.arange(n)[:, None, None] * m).reshape(-1, 3)
    def uvs(r):
        r = np.broadcast_to(np.asarray(r, float), (n, 4))
        w = np.stack([r[:, :1] + (r[:, 2:3] - r[:, :1]) * (q[None, :, 0] * .5 + .5), r[:, 1:2] + (r[:, 3:4] - r[:, 1:2]) * q[None, :, 1]], -1)
        return w[:, F].reshape(-1, 3, 2)
    rg = np.zeros((n, m, 4))
    if rig is not None:
        rg[:] = np.broadcast_to(np.asarray(rig, float), (n, 4))[:, None]
    rg[..., 1] = np.clip(rg[..., 1] + soft * y ** 1.4, 0, 1)
    tn = np.ones((n, m, 3))
    if tint is not None:
        t = np.asarray(tint, float)
        tn = tn * (t if t.ndim == 3 else np.broadcast_to(t, (n, 3))[:, None])
    a = Part((V + Ml * lift * .5).reshape(-1, 3), f, uvs(rect), rg.reshape(-1, 4), 0, tn.reshape(-1, 3))
    if not two:
        return a
    c = Part((V - Ml * lift * .5).reshape(-1, 3), f[:, ::-1], uvs(rect if back is None else back)[:, ::-1], rg.reshape(-1, 4), 0, tn.reshape(-1, 3))
    return merge(a, c)


# ------------------------------------------------------------------ 分枝：空间占领法，枝条朝没有叶子的空处长
def lobes(spec, n, rng, shell=2.4, top=.35):
    """spec [(中心3, 半径3, 权重)]。点偏向外壳和上半。"""
    w = np.array([s[2] if len(s) > 2 else np.prod(s[1]) ** (2 / 3) for s in spec], float)
    k = np.maximum(np.round(w / w.sum() * n).astype(int), 1)
    out = []
    for (c, r, *_), m in zip(spec, k):
        d = unit(rng.normal(0, 1, (m * 4, 3)))
        d = d[rng.random(len(d)) < np.clip(.5 + top + d[:, 1] * .9, .12, 1)][:m]
        out.append(np.asarray(c, float) + d * rng.random((len(d), 1)) ** (1 / shell) * np.asarray(r, float))
    return np.concatenate(out)


class Tree:
    """nodes：位置、父节点、半径、离根路程。"""
    def __init__(self, trunks, attr, rng, step=.16, kill=.3, reach=4., trop=(0, .12, 0), wild=.25, tipr=.006, baser=.15, iters=160, smooth=3):
        P, par = [], []
        for t in trunks:        # [(接在第几根主干的第几点) 或 None, 折线]
            at, pts = t
            q = CubicSpline(np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))], pts)
            m = max(int(q.x[-1] / step), 2)
            p = q(np.linspace(0, q.x[-1], m + 1))
            last = -1 if at is None else at
            for i, a in enumerate(p if at is None else p[1:]):
                P.append(a); par.append(last); last = len(P) - 1
        self.ntrunk = len(P)
        A0 = A = np.asarray(attr, float)
        P, par = [np.asarray(p, float) for p in P], list(par)
        first = min(5, len(P) - 2)
        for _ in range(iters):
            if not len(A):
                break
            X = np.array(P)
            d, i = cKDTree(X[first:]).query(A)
            i = i + first
            dead = np.zeros(len(A), bool)
            for k in np.unique(i):
                s = np.nonzero((i == k) & (d < reach))[0]
                if not len(s):
                    continue
                v = unit(A[s] - X[k]).mean(0) + np.asarray(trop) + rng.normal(0, wild, 3)
                if par[k] >= 0:
                    v = v + .55 * unit(X[k] - X[par[k]])
                q = X[k] + unit(v) * step
                if np.min(np.linalg.norm(X - q, axis=1)) < step * .5:
                    dead[s[np.argmin(d[s])]] = True          # 长不动：放弃最近的一个
                    continue
                P.append(q); par.append(int(k))
            A = A[~dead]
            if len(A):
                A = A[cKDTree(np.array(P)).query(A)[0] > kill]
        # 每个叶丛点再接一根细枝，枝梢数就等于叶丛数
        for a in A0[np.argsort(np.linalg.norm(A0 - P[self.ntrunk - 1], axis=1))]:
            X = np.array(P)
            v = a - X
            d = np.linalg.norm(v, axis=1)
            dr = unit(X - X[np.maximum(par, 0)])
            cost = d * (1.7 - .7 * (dr * unit(v)).sum(1))
            cost[:first + 2] += 9
            k = int(np.argmin(cost))
            if d[k] > kill * 2.6:
                continue
            m = X[k] + v[k] * .5 + dr[k] * d[k] * .16 + rng.normal(0, .05, 3) * d[k]
            P.append(m); par.append(k)
            P.append(a); par.append(len(P) - 2)
        self.P, self.par = np.array(P), np.array(par)
        n = len(P)
        kids = [[] for _ in range(n)]
        for i, p in enumerate(par):
            if p >= 0:
                kids[p].append(i)
        self.kids = kids
        tips = np.array([i for i in range(n) if not kids[i]])
        order = np.arange(n)[::-1]
        ex = math.log(max(len(tips), 2)) / math.log(baser / tipr)
        s = np.zeros(n)
        for i in order:
            s[i] = s[i] if kids[i] else tipr ** ex
            if par[i] >= 0:
                s[par[i]] += s[i]
        self.r = s ** (1 / ex)
        self.main = np.array([max(k, key=lambda j: self.r[j]) if k else -1 for k in kids])
        for _ in range(smooth):
            Q = self.P.copy()
            for i in range(n):
                if par[i] >= 0 and self.main[i] >= 0 and i >= 3:
                    Q[i] = .5 * self.P[i] + .25 * (self.P[par[i]] + self.P[self.main[i]])
            self.P = Q
        self.s = np.zeros(n)
        for i in range(n):
            if par[i] >= 0:
                self.s[i] = self.s[par[i]] + np.linalg.norm(self.P[i] - self.P[par[i]])
        self.tips = tips
        self.T = unit(np.array([self.P[i] - self.P[par[i]] if par[i] >= 0 else [0, 1, 0] for i in range(n)]))
        self.smax = self.s.max()

    def chains(self):
        out, todo = [], [(int(np.nonzero(self.par < 0)[0][0]), -1)]
        todo = [(int(i), -1) for i in np.nonzero(self.par < 0)[0]]
        while todo:
            i, p = todo.pop()
            c = [] if p < 0 else [p]
            while i >= 0:
                c.append(i)
                m = self.main[i]
                todo += [(j, i) for j in self.kids[i] if j != m]
                i = m
            out.append(np.array(c))
        return out

    def phase(self, P):
        """随位置平滑变化的相位，叶和枝在同一处取同一个值，不会脱开。"""
        return np.clip(.5 + .55 * noise(np.asarray(P, float) + 7.3, 1.7, 5), 0, 1)

    def soft(self, s, base=.06, top=.72, p=1.35):
        return base + (top - base) * np.clip(np.asarray(s) / self.smax, 0, 1) ** p

    def wood(self, T, sides, seg, rmin=0., cell='bark', thin='twig', thick=.03, tile=1.1, wob=None, shade=None, rk=1., flare=0., fh=.25):
        """sides [(半径下限, 边数)…] 由粗到细。seg 每段长度（米）。"""
        parts = []
        for c in self.chains():
            P, r, s = self.P[c], self.r[c].copy(), self.s[c]
            if len(c) > 1 and self.par[c[0]] >= -1 and c[0] != 0 and r[0] > r[1] * 1.15:
                r[0] = r[1] * 1.12         # 岔口处略粗，藏进母枝
            k = np.nonzero(r >= rmin)[0]
            if len(k) < 2 or r[min(1, len(r) - 1)] < rmin:
                continue
            c, P, r, s = c[k], P[k], r[k], s[k]
            Ls = s[-1] - s[0]
            m = max(int(round(Ls / (seg * (1 if r[0] > thick else 1.35)))), 1) + 1
            m = min(m, len(c))
            q = np.linspace(s[0], s[-1], m)
            if len(c) > 3 and m > 3:
                p_ = CubicSpline(s, P)(q)
            else:
                p_ = np.stack([np.interp(q, s, P[:, j]) for j in range(3)], 1)
            r_ = np.interp(q, s, r) * rk
            if self.par[c[0]] < 0:
                r_ = r_ * (1 + flare * np.exp(-np.maximum(p_[:, 1], 0) / fh))
            ns = next(n for lim, n in sides if r[0] >= lim)
            big = r[0] > thick
            rg = np.stack([self.phase(p_), self.soft(q), 0 * q, 0 * q], 1)
            tn = np.ones((m, 3)) if shade is None else shade(p_, r_)
            w = None
            if wob is not None and big:
                w = wob(q, np.arange(ns) / ns * tau, r_)
            parts.append(pipe(p_, r_, ns, T.rect(cell if big else thin), tile=tile if big and seg < .6 else None, rig=rg, tint=tn, caps=(0, 1. if big else 0), wob=w))
        return parts


def fps(X, k, rng):
    """最远点抽样，返回序号和归属。"""
    i = [int(rng.integers(len(X)))]
    d = np.linalg.norm(X - X[i[0]], axis=1)
    while len(i) < min(k, len(X)):
        j = int(np.argmax(d)); i.append(j)
        d = np.minimum(d, np.linalg.norm(X - X[j], axis=1))
    i = np.array(i)
    return i, cKDTree(X[i]).query(X)[1]


# ------------------------------------------------------------------ 贴图
def paint_leaf(w, h, seed, base, rib='#c2c67e', pairs=9, slope=.22, arch=.10, light=.10, blotch=0., spot='#8a7a3e', dry=0., under=False, quilt=.0006, L=.2, gloss=.47, warm=None, net=.10, ribw=.045, tipdry=0., micro=.00012):
    """阔叶：中脉、羽状侧脉、脉间微鼓、细网脉、叶缘和病斑。u 横 v 沿长。"""
    u, v = cellgrid(w, h)
    c2 = np.abs(u - .5) * 2
    sg = np.sign(u - .5)
    n1, n2, n3 = pnoise((h, w), w * .55, seed, 2), pnoise((h, w), w * .12, seed + 1, 3), pnoise((h, w), max(w * .030, 2.5), seed + 2, 2)
    t = (v - slope * c2 - arch * c2 * c2 * (1 - v) + .006 * n2 + sg * .22 / pairs) * pairs
    d = np.abs((t + .5) % 1 - .5) / pairs * h / w          # 以叶宽计的距离
    vein = bell(d, .012 + .010 * (1 - c2)) * smoothstep(1.0, .75, c2)
    mid = bell(c2, ribw * (1.35 - .9 * v))
    c = np.broadcast_to(rgb(base), (h, w, 3)) * (1 + .16 * n1 + .08 * n2 + net * .5 * n3)[..., None]
    c = lum(c, 1 + light * (.5 - np.abs((t + .5) % 1 - .5) * 2) * -1)          # 脉间颜色略深浅
    if warm:
        c = over(c, warm, smoothstep(-.35, .75, n1 + .7 * (c2 - .45) + .5 * (v - .5)))
    c = over(c, rgb(base) * [1.25, 1.12, .85], .35 * smoothstep(.16, 0, v))
    if blotch:
        c = over(c, spot, blotch * smoothstep(.62, .80, n2 + .22 * n1 + .18 * c2))
        c = over(c, '#4e3d22', blotch * .8 * bell(n2 + .22 * n1 + .18 * c2 - .62, .035))
    if dry:
        e = smoothstep(1 - dry, 1 - dry + .10, c2 * .55 + v * .5 + .10 * n1 + .05 * n2)
        c = over(c, '#a07f4b', .9 * e)
    if tipdry:
        e = v + .05 * n1 + .05 * c2
        c = over(over(c, '#5e4524', .8 * bell(e - (1 - tipdry), .022)), '#a5854f', .9 * smoothstep(1 - tipdry, 1 - tipdry + .05, e))
    c = over(c, rib, (.42 if not under else .55) * vein * .8)
    c = over(c, rib, (.72 if not under else .85) * mid)
    c = over(c, rgb(base) * [.75, .7, .6], .35 * smoothstep(.93, 1., c2))
    q = np.abs((t + .5) % 1 - .5) * 2
    H = quilt * (q ** .7) * (1 if not under else -1) * smoothstep(1.05, .6, c2) + (-1 if not under else 1.2) * .0009 * mid + micro * n3 + micro * 1.7 * n2
    return c, H, np.clip(gloss + (.22 if under else 0) + .06 * n2 + .1 * vein, 0, 1)


def paint_smoothbark(w, h, seed, a='#8d8578', b='#b3aa9b', dark='#4a4137', lichen='#c6cbbb', moss='#6d7350', W=.6, H_=1.1, crack=.5, ring=.35, lk=.5, mk=.25):
    """灰白树皮：横向皮孔和皱纹、竖裂、地衣斑、青苔。两向无缝。"""
    u, v = cellgrid(w, h)
    low, mid, fine = pnoise((h, w), w * .5, seed, 2), pnoise((h, w), w * .09, seed + 1, 3), pnoise((h, w), max(w * .012, 3), seed + 2, 2)
    c = mix(rgb(a), rgb(b), smoothstep(-.8, .8, low + .5 * mid)[..., None])
    c = lum(c, 1 + .10 * fine)
    ho = bell(pnoise((h, w), w * .035, seed + 3, 2, .16), .10) * smoothstep(-.1, .5, pnoise((h, w), w * .2, seed + 4, 2))          # 横纹
    ve = bell(pnoise((h, w), w * .07, seed + 5, 2, 7.), .055) * smoothstep(-.15, .45, pnoise((h, w), w * .3, seed + 6, 2))
    c = over(c, dark, .45 * ring * ho)
    c = over(c, dark, .85 * crack * ve)
    wa = smoothstep(.35, .5, pnoise((h, w), w * .10, seed + 7, 3) + .35 * low)
    c = over(c, lichen, lk * wa * (.8 + .2 * fine))
    c = over(c, moss, mk * smoothstep(.1, .8, pnoise((h, w), w * .28, seed + 8, 3)))
    le = pnoise((h, w), w * .018, seed + 9, 1, .5)
    c = over(c, dark, .5 * smoothstep(.95, 1.25, le))
    H = .0030 * low + .0012 * mid + .00022 * fine - .0010 * ring * ho - .0030 * crack * ve + .0003 * wa
    return c, H, np.clip(.86 + .05 * fine, 0, 1)


def stamp(dst, zb, img, hgt, mask, cx, cy, ang, size, lumk, z):
    """把一片叶图旋转贴到 dst 上。size=(半宽, 长) 像素，锚点为叶基，方向 ang（0 朝 +v）。"""
    h, w = img.shape[:2]
    ca, sa = math.cos(ang), math.sin(ang)
    # 目标→源
    H, W = dst.shape[:2]
    R = int(max(size[0] * 1.2, size[1]) + 3)
    x0, x1, y0, y1 = max(int(cx - R), 0), min(int(cx + R), W), max(int(cy - R), 0), min(int(cy + R), H)
    if x1 <= x0 or y1 <= y0:
        return
    X, Y = np.meshgrid(np.arange(x0, x1) - cx, np.arange(y0, y1) - cy)
    a, b = X * ca + Y * sa, -X * sa + Y * ca
    su, sv = (a / size[0] * .5 + .5) * (w - 1), b / size[1] * (h - 1)
    f = lambda q: cv2.remap(q.astype(np.float32), su.astype(np.float32), sv.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    m = f(mask)
    s = (slice(y0, y1), slice(x0, x1))
    sh = cv2.GaussianBlur(m, (0, 0), max(size[0] * .28, 1))         # 投在下层的影
    dst[s] *= (1 - .42 * np.clip(sh, 0, 1))[..., None]
    col = np.stack([f(img[..., k]) for k in range(3)], -1)
    dst[s] = dst[s] * (1 - m[..., None]) + col * lumk * m[..., None]
    zb[s] = zb[s] * (1 - m) + (z + f(hgt) * 0) * m


def leaf_mask(w, h, prof):
    """prof：(v 列表, 半宽 0..1 列表)。"""
    u, v = cellgrid(w, h)
    p = curve(*prof)(v)
    return np.clip((p - np.abs(u - .5) * 2) * w * .5 + .5, 0, 1)


def paint_fan(w, h, seed, looks, prof, n=3, spread=.75, dark='#23301a', ratio=.30, back=8):
    """一小束叶：从底部中点散开，缝里是暗绿。远处一级一片当几片用。"""
    rng = np.random.default_rng(seed)
    c = np.broadcast_to(rgb(dark), (h, w, 3)).copy()
    z = np.zeros((h, w))
    m = leaf_mask(looks[0][0].shape[1], looks[0][0].shape[0], prof)
    for i in range(back):
        k = looks[rng.integers(len(looks))]
        stamp(c, z, k[0], k[1], m, w * rng.uniform(.2, .8), h * rng.uniform(-.1, .5), rng.uniform(-1.2, 1.2), (h * .55 * ratio, h * .55), .5, .2)
    for i in rng.permutation(n):
        a = (i - (n - 1) / 2) / max((n - 1) / 2, 1) * spread + rng.normal(0, .06)
        k = looks[rng.integers(len(looks))]
        L = h * (.99 - .32 * abs(a)) * rng.uniform(.94, 1.0)
        stamp(c, z, k[0], k[1], m, w * .5, h * .0, a, (L * ratio, L), rng.uniform(.85, 1.08), .6)
    H = cv2.GaussianBlur(z, (0, 0), 1.2) * .02
    return c, H, .5


def paint_clump(w, h, seed, looks, prof, n=150, size=(.20, .30), ratio=.30, dark='#1f2b17', bright=(.45, 1.08), up=0.):
    """一团叶：由里到外一层层盖，越外越亮。"""
    rng = np.random.default_rng(seed)
    c = np.broadcast_to(rgb(dark), (h, w, 3)).copy()
    z = np.zeros((h, w))
    m = leaf_mask(looks[0][0].shape[1], looks[0][0].shape[0], prof)
    for i in range(n):
        t = i / n
        k = looks[rng.integers(len(looks))]
        L = h * rng.uniform(*size)
        x, y = rng.uniform(-.05, 1.05), rng.uniform(-.05, 1.05)
        a = rng.uniform(-math.pi, math.pi) if rng.random() > up else rng.normal(0, .8)
        stamp(c, z, k[0], k[1], m, x * w + math.sin(a) * L * .5, y * h - math.cos(a) * L * .5, a, (L * ratio, L), mix(bright[0], bright[1], t ** .7) * rng.uniform(.88, 1.1), t)
    return c, cv2.GaussianBlur(z, (0, 0), 1.5) * .05, .55


# ------------------------------------------------------------------ 统一入口
def finish(lods, cen, area, cell, reach, k, ctr=None, soft=(.25, .35, .55), squash=(1, .8, 1), ground=((-.1, 0, .35), (.55, .72, 1)), nk=.35, gain=(.10, .80), floor=.08):
    """遮蔽 + 法线揉向冠外。"""
    ao = []
    for i, g in enumerate(lods):
        a = leaf_ao(g.v, cen, area, cell=cell, dirs=26, reach=reach, k=k, N=g.normals(), nk=nk)
        a = np.clip((a - gain[0]) / gain[1], 0, 1) ** .9
        if ground:
            a = a * np.interp(g.v[:, 1], *ground)
        ao.append(np.clip(a, floor, 1))
    if ctr is not None:
        lods = [soften(g, ctr, q, squash, only=g.rig[:, 3] > .25) if q else g for g, q in zip(lods, soft)]
    return lods, tints(lods, ao)


def go(SPEC, textures, build, deps, views, near=None, lodview=None, meta=None, nres=1024, cres=None, stagekw=None):
    """views(name, lods) → stage 的机位；meta(name, lods) → export 的附加字段。"""
    kw = dict(stagekw or {})
    for name in ([a for a in ARGS if a in SPEC] or list(SPEC)):
        sp = SPEC[name]
        def paint():
            t = textures(name, sp)
            return t, t.done(cres=cres if not isinstance(cres, dict) else cres[name], nres=nres if not isinstance(nres, dict) else nres[name])
        T, tex = cached(name + '_tex', paint, textures, *deps, repr(sp.get('tex')), nres, cres)
        tick('贴图')
        lods, tint = build(name, sp, T)
        tick('形体')
        check(name, lods, tint)
        if 'tex' in ARGS:
            texsheet(name, tex)
        if 'look' in ARGS:
            stage(name, [(lods[0], tint[0])], tex, views=views(name, lods), **{'size': 640, **kw})
        if 'near' in ARGS and near:
            stage(name + '_near', [(lods[0], tint[0])], tex, views=near(name, lods), **{'size': 640, **kw})
        if 'lod' in ARGS:
            v = lodview(name, lods) if lodview else {}
            w = np.ptp(lods[0].v[:, 0]) * v.pop('gap', 1.12)
            v = {'views': ((0, 3),), 'wh': (1500, 620), 'lens': 60, **kw, **v}
            stage(name + '_lod', [(lods[i], tint[i], (i * w, 0, 0)) for i in range(3)], tex, **v)
        if 'far' in ARGS:       # 按游戏里的切换距离看二、三级：同屏像素大小
            r = np.linalg.norm(lods[0].v.max(0) - lods[0].v.min(0)) / 2
            w = r * 2.4
            stage(name + '_far', [(lods[i], tint[i], (i * w, 0, 0)) for i in range(3)], tex, views=((0, 3),), wh=(520, 200), lens=60, **{k: v for k, v in kw.items() if k not in ('wh', 'lens')})
        if 'rig' in ARGS:
            stage(name + '_rig', [(lods[0], tint[0])], tex, views=views(name, lods)[:2], size=420, debug='rig')
        if 'ao' in ARGS:
            stage(name + '_ao', [(lods[0], tint[0])], tex, views=views(name, lods)[:2], size=420, debug='ao')
        if 'export' in ARGS:
            export(name, lods, tex, tint, **{'rig': 'plant', 'length': sp['height'], **(meta(name, lods) if meta else {})})
