"""巨物组公用件：带辅助量的网格、高模到低模的成对烘焙、圆角接根的鳍、多视图检查、收尾验收。
只给 turtle / manta / eagleray / whaleshark 四个脚本用。"""
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from seakit import *
from seakit import _raster
from scipy.spatial import cKDTree
from mathutils.bvhtree import BVHTree
from mathutils import Vector, Matrix

ARGS = sys.argv[1:]
EXPORT = 'look' not in ARGS          # 带 look 只看图，不导出
VIEW = next((a[2:] for a in ARGS if a.startswith('v=')), 'main')


def unit(a, axis=-1):
    return a / np.maximum(np.linalg.norm(a, axis=axis, keepdims=True), 1e-12)


def path(ts, pts, kind='pchip'):
    """多维控制曲线：t → (...,k)。"""
    pts = np.asarray(pts, float)
    fs = [curve(ts, pts[:, k], kind) for k in range(pts.shape[1])]
    return lambda t: np.stack([f(t) for f in fs], -1)


def bump1(x, c, w):
    return np.exp(-((x - c) / w) ** 2)


# ------------------------------------------------------------------ 网格
class G(Geo):
    """比 Geo 多三样：ex 每顶点辅助量 (n,4)，给上色用；nrm 自定法线（接缝处按位置合并过）；
    pin (n,4) 接根处要跟随身体的法线和权重。"""

    def __init__(self, v, f, uv=None, rig=None, mat=None, ex=None, nrm=None, pin=None):
        super().__init__(v, f, uv, rig, mat)
        self.pin = np.zeros((len(self.v), 4)) if pin is None else np.asarray(pin, float)
        self.ex = np.zeros((len(self.v), 4)) if ex is None else np.asarray(ex, float)
        self.nrm = nrm

    def normals(self):
        return Geo.normals(self) if self.nrm is None else self.nrm

    def copy(self):
        return G(self.v.copy(), self.f.copy(), None if self.uv is None else self.uv.copy(), self.rig.copy(), self.mat.copy(), self.ex.copy(), None if self.nrm is None else self.nrm.copy(), self.pin.copy())


def sheet(P, uv, rig=None, ex=None, mat=0, flip=False):
    """参数曲面 (nu,nv,3) → 网格，uv (nu,nv,2) 逐点给。闭合方向首末列要重复，接缝法线由 finish 合并。对角线取短的一条。"""
    nu, nv = P.shape[:2]
    U, V = (q.ravel() for q in np.meshgrid(np.arange(nu - 1), np.arange(nv - 1), indexing='ij'))
    a, b, c, d = U * nv + V, (U + 1) * nv + V, (U + 1) * nv + V + 1, U * nv + V + 1
    q = P.reshape(-1, 3)
    s = np.linalg.norm(q[a] - q[c], axis=1) <= np.linalg.norm(q[b] - q[d], axis=1) * 1.0001
    f = np.concatenate([np.where(s[:, None], np.stack([a, b, c], 1), np.stack([a, b, d], 1)), np.where(s[:, None], np.stack([a, c, d], 1), np.stack([b, c, d], 1))])
    if flip:
        f = f[:, ::-1]
    wide = lambda r: None if r is None else np.broadcast_to(r, (nu, nv, np.shape(r)[-1])).reshape(nu * nv, -1)
    e = wide(ex)
    if e is not None and e.shape[1] < 4:
        e = np.concatenate([e, np.zeros((len(e), 4 - e.shape[1]))], 1)
    return G(q, f, np.broadcast_to(uv, (nu, nv, 2)).reshape(-1, 2)[f], wide(rig), mat, e)


def same_place(v, tol=2e-6, group=None):
    """同位置顶点编号（一维哈希后去重）。"""
    k = np.round(np.asarray(v) / tol).astype(np.int64)
    h = (k[:, 0] * 73856093) ^ (k[:, 1] * 19349663 << 7) ^ (k[:, 2] * 83492791 << 14)
    if group is not None:
        h ^= np.asarray(group, np.int64) * 2654435761 << 21
    return np.unique(h, return_inverse=True)[1].ravel()


def gather(inv, a, n):
    return np.stack([np.bincount(inv, a[:, c], n) for c in range(a.shape[1])], 1)


def weld_normals(v, f, tol=2e-6):
    """逐顶点法线（夹角加权，同位置合并），不删顶点。"""
    p = [v[f[:, k]] for k in range(3)]
    n = np.cross(p[1] - p[0], p[2] - p[0])
    n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-14)
    inv = same_place(v, tol)
    s = np.zeros((inv.max() + 1, 3))
    for k in range(3):
        e1, e2 = unit(p[(k + 1) % 3] - p[k]), unit(p[(k + 2) % 3] - p[k])
        w = np.arccos(np.clip((e1 * e2).sum(1), -1, 1)) * (np.linalg.norm(n, axis=1) > .5)
        for c in range(3):
            s[:, c] += np.bincount(inv[f[:, k]], n[:, c] * w, len(s))
    return unit(s)[inv]


class Skin:
    """高密度参数曲面：s、t 两方向坐标，P/uv/rig/ex 逐点数组。mesh 取任意行列得到低模，顶点都落在高模上。"""

    def __init__(self, s, t, P, uv, rig, ex=None, mat=0, flip=False, fine=None):
        self.fine = P if fine is None else fine      # 只用于高模的带细节位置
        self.s, self.t, self.P, self.uv, self.rig, self.mat, self.flip = np.asarray(s, float), np.asarray(t, float), P, uv, rig, mat, flip
        ex = np.zeros(P.shape[:2] + (4,)) if ex is None else ex
        self.ex = np.concatenate([ex, np.zeros(P.shape[:2] + (4 - ex.shape[-1],))], -1) if ex.shape[-1] < 4 else ex

    def _pick(self, A, si, ti):
        i = np.clip(np.searchsorted(self.s, si, 'right') - 1, 0, len(self.s) - 2); j = np.clip(np.searchsorted(self.t, ti, 'right') - 1, 0, len(self.t) - 2)
        a = np.clip((si - self.s[i]) / (self.s[i + 1] - self.s[i]), 0, 1); b = np.clip((ti - self.t[j]) / (self.t[j + 1] - self.t[j]), 0, 1)
        a = np.where(a < 1e-9, 0, np.where(a > 1 - 1e-9, 1, a))[:, None, None]; b = np.where(b < 1e-9, 0, np.where(b > 1 - 1e-9, 1, b))[None, :, None]
        q = lambda x, y: A[x[:, None], y[None]]
        return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b

    def mesh(self, si=None, ti=None):
        if si is None:
            return sheet(self.fine, self.uv, self.rig, self.ex, self.mat, self.flip)
        si, ti = np.asarray(si, float), np.asarray(ti, float)
        return sheet(*(self._pick(A, si, ti) for A in (self.P, self.uv, self.rig, self.ex)), self.mat, self.flip)

    def blocks(self, parts):
        """parts=[(s 行, t 列), …]，相邻块之间用一条拉链三角带缝合，疏密可以不同。"""
        gs = [self.mesh(a, b) for a, b in parts]
        for (a0, b0), (a1, b1) in zip(parts[:-1], parts[1:]):
            L = [np.concatenate([self._pick(A, np.asarray(q[-1:] if k == 0 else q[:1], float), np.asarray(t, float))[0] for k, (q, t) in enumerate(((a0, b0), (a1, b1)))]) for A in (self.P, self.uv, self.rig, self.ex)]
            m, n, i, j, f = len(b0), len(b1), 0, 0, []
            while i < m - 1 or j < n - 1:
                if j == n - 1 or (i < m - 1 and b0[i + 1] <= b1[j + 1]):
                    f.append((i, m + j, i + 1)); i += 1
                else:
                    f.append((i, m + j, m + j + 1)); j += 1
            f = np.array(f)[:, ::-1] if self.flip else np.array(f)
            gs.append(G(L[0], f, L[1][f], L[2], self.mat, L[3]))
        return fuse(*gs)


def fuse(*gs):
    gs = [g for g in gs if g is not None and len(g.f)]
    off = np.cumsum([0] + [len(g.v) for g in gs])
    c = lambda k: np.concatenate([getattr(g, k) for g in gs])
    n = None if any(g.nrm is None for g in gs) else c('nrm')
    return G(c('v'), np.concatenate([g.f + o for g, o in zip(gs, off)]), c('uv') if all(g.uv is not None for g in gs) else None, c('rig'), c('mat'), c('ex'), n, c('pin'))


def outward(g):
    """整块翻面：让面朝外（按到自身中心的方向判断，适合鳍、眼、管这类小件）。"""
    a, b, c = (g.v[g.f[:, k]] for k in range(3))
    if np.einsum('ij,ij->', np.cross(b - a, c - a), (a + b + c) / 3 - g.v.mean(0)) < 0:
        g.f, g.uv = g.f[:, ::-1], g.uv[:, ::-1]
    return g


def finish(g, tol=2e-6, hard=None):
    """去掉退化三角形；法线按夹角加权，同一位置的顶点共用（接缝不露）。hard：每顶点组号，不同组之间保留硬边。"""
    a, b, c = (g.v[g.f[:, k]] for k in range(3))
    n = np.cross(b - a, c - a)
    area = np.linalg.norm(n, axis=1)
    edge = np.maximum(np.maximum(np.linalg.norm(b - a, axis=1), np.linalg.norm(c - b, axis=1)), np.linalg.norm(a - c, axis=1))
    ok = area > np.maximum(edge ** 2 * 1e-4, 1e-12)
    f, n = g.f[ok], n[ok] / area[ok][:, None]
    p = [g.v[f[:, k]] for k in range(3)]
    inv = same_place(g.v, tol, hard)
    s = np.zeros((inv.max() + 1, 3))
    for k in range(3):
        e1, e2 = unit(p[(k + 1) % 3] - p[k]), unit(p[(k + 2) % 3] - p[k])
        s += gather(inv[f[:, k]], n * np.arccos(np.clip((e1 * e2).sum(1), -1, 1))[:, None], len(s))
    s = unit(s)[inv]
    s = unit(mix(s, g.pin[:, :3], g.pin[:, 3:]))
    # 去掉没用到的顶点
    use = np.zeros(len(g.v), bool); use[f.ravel()] = True
    re = np.cumsum(use) - 1
    return G(g.v[use], re[f], None if g.uv is None else g.uv[ok], g.rig[use], g.mat[ok], g.ex[use], s[use], g.pin[use])


def like_normals(g, hi, reach=None):
    """低模顶点取高模同部位最近处的法线，几级细节的明暗一致。"""
    mv = lambda m: (lambda r: (np.put(r, m.f.ravel(), np.repeat(m.mat, 3)), r)[1])(np.zeros(len(m.v)))
    k = np.ptp(hi.v, 0).max()
    t = cKDTree(np.c_[hi.v, mv(hi) * k])
    d, j = t.query(np.c_[g.v, mv(g) * k], k=6, workers=-1)
    w = 1 / (d + 1e-4 * k)
    n = unit((hi.normals()[j] * w[..., None]).sum(1))
    bad = (n * g.normals()).sum(1) < .3
    n[bad] = g.normals()[bad]
    g.nrm = n
    return g


class Body:
    """求交用的身体：命中后给出插值过的平滑法线。"""

    def __init__(self, g):
        self.v, self.f, self.n = g.v, g.f, weld_normals(g.v, g.f)
        self.bvh = BVHTree.FromPolygons(g.v.tolist(), g.f.tolist())

    def _smooth(self, p, i):
        a, b, c = self.v[self.f[i]]
        e1, e2, w = b - a, c - a, p - a
        d11, d12, d22, w1, w2 = e1 @ e1, e1 @ e2, e2 @ e2, w @ e1, w @ e2
        k = d11 * d22 - d12 * d12
        s, t = (d22 * w1 - d12 * w2) / k, (d11 * w2 - d12 * w1) / k
        return unit(self.n[self.f[i]].T @ np.array([1 - s - t, s, t]))

    def cast(self, o, d, far=1e9):
        """逐条射线求交，返回 (命中点, 平滑法线, 是否命中)。"""
        o, d = np.atleast_2d(o), unit(np.atleast_2d(d))
        P, N, ok = o.copy(), -d.copy(), np.zeros(len(o), bool)
        for i in range(len(o)):
            h = self.bvh.ray_cast(Vector(o[i]), Vector(d[i]), far)
            if h[0] is not None:
                P[i], ok[i] = h[0], True
                N[i] = self._smooth(P[i], h[2])
        return P, N, ok

    def near(self, o):
        """最近点，返回 (点, 平滑法线)。"""
        P, N = np.empty((len(o), 3)), np.empty((len(o), 3))
        for i in range(len(o)):
            h = self.bvh.find_nearest(Vector(o[i]))
            P[i] = h[0]; N[i] = self._smooth(P[i], h[2])
        return P, N


# ------------------------------------------------------------------ 鳍与管
def naca(x):
    """翼型半厚，峰值 1（约在 30% 弦长），后缘收尖。"""
    x = np.clip(x, 0, 1)
    return 10 * (.2969 * np.sqrt(x) - .126 * x - .3516 * x ** 2 + .2843 * x ** 3 - .1036 * x ** 4)


class Fin:
    """翼型截面的鳍。le/te(r)：前后缘三维曲线，r 0 根 → 1 梢；th(r)：最大半厚；bend(r, x)：沿法向的弯曲量。
    body 给出身体的 BVH 时，根部做一圈圆角贴到身体表面，flare 为圆角宽。截面参数 v：0 后缘 → .5 前缘 → 1 后缘。"""

    def __init__(self, le, te, th, body=None, flare=.02, bend=None, r_in=-.3, r_out=.35, prof=naca, uf=.12, pw=1.7, up=None, sink=.0008):
        self.le, self.te, self.th, self.body, self.flare, self.bend = le, te, th, body, flare, bend
        self.r_in, self.r_out, self.prof, self.uf, self.pw, self.up, self.sink = r_in, r_out, prof, uf, pw, up, sink

    def _edge(self, f, r):
        # 根部以内沿切线外推
        r = np.asarray(r, float)
        p, s = f(np.maximum(r, 0)), (f(np.array([.02])) - f(np.array([0.]))) / .02
        return p + np.minimum(r, 0)[:, None] * s

    def raw(self, r, v):
        r, v = np.atleast_1d(np.asarray(r, float)), np.atleast_1d(np.asarray(v, float))
        le, te = self._edge(self.le, r), self._edge(self.te, r)
        e = 1e-3
        mid = lambda q: self._edge(self.le, q) * .6 + self._edge(self.te, q) * .4
        q = np.clip(r, None, .97)
        sp = unit(mid(q + e) - mid(q - e))
        cq = self._edge(self.te, q) - self._edge(self.le, q)
        n = unit(np.cross(cq, sp))
        if self.up is not None:
            n = n * np.sign((n @ np.asarray(self.up, float)))[:, None]
        a = np.abs(1 - 2 * v)
        x, sd = a ** self.pw, np.where(v < .5, 1., -1.)
        P = le[:, None] + (te - le)[:, None] * x[None, :, None] + n[:, None] * ((sd * self.prof(x))[None] * self.th(np.clip(r, 0, 1))[:, None])[..., None]
        if self.bend is not None:
            P = P + n[:, None] * self.bend(np.clip(r, 0, 1)[:, None], x[None])[..., None]
        return P

    def root(self, v):
        a, b = self.raw([self.r_in], v)[0], self.raw([self.r_out], v)[0]
        X, N, ok = self.body.cast(b, a - b)
        if not ok.all():
            j = np.nonzero(ok)[0]
            for i in np.nonzero(~ok)[0]:
                k = j[np.argmin(np.abs(j - i))]
                X[i], N[i] = X[k], N[k]
        T = np.roll(X, -1, 0) - np.roll(X, 1, 0)
        if np.linalg.norm(X[0] - X[-1]) < 1e-9:
            T[0] = T[-1] = X[1] - X[-2]
        w = unit(np.cross(T, N))
        w *= np.sign((w * (X - X.mean(0))).sum(1).mean())
        # 尖缘处的外扩方向平滑一下
        for _ in range(2):
            w = unit(w + .5 * (np.roll(w, 1, 0) + np.roll(w, -1, 0)))
        w = unit(w - N * (w * N).sum(1, keepdims=True))
        f = self.flare(v) if callable(self.flare) else np.full(len(v), float(self.flare))
        Q = X + w * f[:, None]
        Q0, N0 = self.body.near(Q)
        Q0 = Q0 - N0 * self.sink
        # 圆角终点：沿翼展离交线约一个圆角宽
        rs = np.linspace(self.r_in, .9, 160)
        W = self.raw(rs, v)
        d = ((W - X[None]) ** 2).sum(-1) ** .5
        r1 = rs[np.argmin(d, 0)]
        r2 = np.array([np.interp(f[j], d[k0:, j], rs[k0:]) if (k0 := np.argmin(d[:, j])) < 159 else r1[j] for j in range(len(v))])
        return Q0, X, np.clip(r2, 0, .6), N0

    def surf(self, u, v):
        """u 0（身体表面）→ 1（鳍梢）。返回 (P, r)。"""
        u, v = np.asarray(u, float), np.asarray(v, float)
        if self.body is None:
            P = self.raw(u, v)
            return P, np.broadcast_to(u[:, None], P.shape[:2]).copy()
        key = v.tobytes()
        if getattr(self, '_k', None) != key:
            self._k, self._c = key, self.root(v)
        Q0, Q1, r2, self.N0 = self._c
        t = np.clip(u / self.uf, 0, 1)[:, None]
        r = r2[None] + (1 - r2[None]) * np.clip((u[:, None] - self.uf) / (1 - self.uf), 0, 1)
        rr = np.unique(np.r_[np.linspace(0, .7, 200), np.linspace(.7, 1, 120)])
        W = self.raw(rr, v)
        i = np.clip(np.searchsorted(rr, r) - 1, 0, len(rr) - 2)
        k = (r - rr[i]) / (rr[i + 1] - rr[i])
        J = np.arange(len(v))[None]
        M = W[i, J] * (1 - k[..., None]) + W[i + 1, J] * k[..., None]
        F = ((1 - t) ** 2)[..., None] * Q0 + (2 * t * (1 - t))[..., None] * Q1 + (t ** 2)[..., None] * M
        return np.where((u < self.uf)[:, None, None], F, M), np.where(u[:, None] < self.uf, r2[None] * t, r)

    def mesh(self, nu, nv, rect, rig, mat, ex=None, tip=1.35, flip=False):
        """rect=(u0,v0,u1,v1) 贴图矩形；rig(P, r, x)、ex(P, r, x, side) 给每点取值。"""
        nf = max(int(round(nu * .22)), 2) if self.body is not None else 0
        u = np.r_[np.linspace(0, self.uf, nf + 1)[:-1], self.uf + (1 - self.uf) * (1 - (1 - np.linspace(0, 1, nu - nf)) ** tip)] if nf else 1 - (1 - np.linspace(0, 1, nu)) ** tip
        v = np.linspace(0, 1, nv)
        P, r = self.surf(u, v)
        N0 = getattr(self, 'N0', None)
        a = np.abs(1 - 2 * v)
        x, sd = np.broadcast_to(a ** self.pw, r.shape), np.broadcast_to(np.where(v < .5, 1., -1.), r.shape)
        # 贴图坐标按弧长分布，标尺固定用同一条参考线，各级细节一致
        if not hasattr(self, '_uv'):
            uu, vv = np.linspace(0, 1, 97), np.linspace(0, 1, 129)
            R, _ = self.surf(uu, vv)
            lu = np.r_[0, np.cumsum(np.linalg.norm(np.diff(R, axis=0), axis=-1).mean(1))]
            lv = np.r_[0, np.cumsum(np.linalg.norm(np.diff(R[8:70], axis=1), axis=-1).mean(0))]
            self._uv = (uu, lu / lu[-1], vv, lv / lv[-1]); self.size = (lu[-1], lv[-1])
        uu, lu, vv, lv = self._uv
        tu, tv = np.interp(u, uu, lu), np.interp(v, vv, lv)
        uv = np.stack(np.broadcast_arrays(rect[0] + (rect[2] - rect[0]) * tv[None, :], rect[1] + (rect[3] - rect[1]) * tu[:, None]), -1)
        e = np.stack(np.broadcast_arrays(r, x, sd, np.zeros_like(r)), -1) if ex is None else ex(P, r, x, sd)
        if np.ptp(P[-1], 0).max() > 1e-5:       # 鳍梢没收拢就补一行封口
            c = np.broadcast_to(P[-1].mean(0), P[-1:].shape)
            P = np.concatenate([P, c]); uv = np.concatenate([uv, uv[-1:]]); e = np.concatenate([e, e[-1:]])
            r, x, u = np.concatenate([r, r[-1:]]), np.concatenate([x, x[-1:]]), np.r_[u, 1.]
        g = outward(sheet(P, uv, rig(P, r, x), e, mat, flip))
        if self.body is not None:       # 根部一圈的明暗跟着身体走，看不出接缝
            t = np.clip(u / self.uf, 0, 1)
            w = 1 - smoothstep(.2, 1, t)
            g.pin = np.concatenate([np.broadcast_to(N0[None], P.shape), np.broadcast_to(w[:, None, None], P.shape[:2] + (1,))], -1).reshape(-1, 4)
        return g


def pipe(pts, rad, n, rect, rig, mat, ex=None, squash=1., cap0=False, cap1=True, up=(0, 1, 0), swap=False):
    """沿曲线的变径管，截面参数从上方 0 绕一圈到 1。rad (k,) ，squash 竖向压扁。返回 G，ex 默认 (沿长度 0..1, 角度 0..1)。"""
    pts = np.asarray(pts, float)
    rad = np.broadcast_to(np.asarray(rad, float), (len(pts),)).copy()
    sq = np.broadcast_to(np.asarray(squash, float), (len(pts),)).copy()
    T = unit(np.gradient(pts, axis=0))
    B = unit(np.cross(T, np.asarray(up, float)))
    N = np.cross(B, T)
    a = np.linspace(0, tau, n + 1)
    P = pts[:, None] + rad[:, None, None] * (np.cos(a)[None, :, None] * N[:, None] * sq[:, None, None] + np.sin(a)[None, :, None] * B[:, None])
    P[:, -1] = P[:, 0]
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    s = L / L[-1]
    if cap1:
        P = np.concatenate([P, np.repeat(pts[-1:, None] + T[-1] * rad[-1] * .6, n + 1, 1)]); s = np.r_[s, 1.]
    if cap0:
        P = np.concatenate([np.repeat(pts[:1, None] - T[0] * rad[0] * .6, n + 1, 1), P]); s = np.r_[0., s]
    S, A = np.meshgrid(s, a / tau, indexing='ij')
    p, q = (S, A) if swap else (A, S)      # swap：长度方向横放
    uv = np.stack([rect[0] + (rect[2] - rect[0]) * p, rect[1] + (rect[3] - rect[1]) * q], -1)
    e = np.stack([S, A, S * 0, S * 0], -1) if ex is None else ex(P, S, A)
    return outward(sheet(P, uv, rig(P, S, A), e, mat, True))


def ball(c, r, axis, n, rect, rig4, mat, up=(0, 1, 0), cover=.62, flat=1.):
    """眼球：朝 axis 的球冠。ex = 球面局部坐标（右, 上, 前），上色时按它画虹膜和瞳孔。"""
    w = unit(np.asarray(axis, float)); u = unit(np.cross(np.asarray(up, float), w)); t = np.cross(w, u)
    k = np.linspace(0, math.pi * cover, max(n // 2, 3) + 1); a = np.linspace(0, tau, n + 1)
    S = np.stack([np.sin(k)[:, None] * np.cos(a), np.sin(k)[:, None] * np.sin(a), np.broadcast_to(np.cos(k)[:, None], (len(k), len(a)))], -1)
    S[:, -1] = S[:, 0]
    P = np.asarray(c, float) + r * (S[..., :1] * u + S[..., 1:2] * t + S[..., 2:] * w * flat)
    rr = (k / k[-1])[:, None]
    uv = np.stack([(rect[0] + rect[2]) / 2 + (rect[2] - rect[0]) / 2 * rr * np.cos(a), (rect[1] + rect[3]) / 2 + (rect[3] - rect[1]) / 2 * rr * np.sin(a)], -1)
    g = sheet(P, uv, np.broadcast_to(np.asarray(rig4, float), P.shape[:2] + (4,)), S, mat)
    f = g.f[len(g.f) // 2]
    if np.dot(np.cross(g.v[f[1]] - g.v[f[0]], g.v[f[2]] - g.v[f[0]]), g.v[f[0]] - np.asarray(c, float)) < 0:
        g.f, g.uv = g.f[:, ::-1], g.uv[:, ::-1]
    return g


# ------------------------------------------------------------------ 烘焙
def raster(g, res):
    tri = np.full((res, res), -1, np.int64)
    bary = np.zeros((res, res, 3))
    _raster(g.uv.astype(float), res, tri, bary)
    hit = tri != -1
    return hit, np.where(tri[hit] < -1, -2 - tri[hit], tri[hit]), bary[hit]


def lerp3(a, f, b):
    return np.einsum('kij,ki->kj', a[f], b)


def bend_normal(hit, P, N, h, mat):
    """在贴图栅格上求起伏 h（米）的曲面梯度，叠加到物体空间法线。图块边缘用单侧差分。"""
    res = hit.shape[0]
    I = np.full((res + 2, res + 2), -1, np.int64)
    yy, xx = np.nonzero(hit)
    I[yy + 1, xx + 1] = np.arange(len(P))
    me = np.arange(len(P))
    out = []
    for dy, dx in ((0, 1), (1, 0)):
        jp, jm = I[yy + 1 + dy, xx + 1 + dx], I[yy + 1 - dy, xx + 1 - dx]
        for q in (jp, jm):
            bad = (q < 0)
            q[bad] = me[bad]
            bad = mat[q] != mat
            q[bad] = me[bad]
        dp, dm = np.linalg.norm(P[jp] - P, axis=1), np.linalg.norm(P[jm] - P, axis=1)
        lim = 5 * np.median(dp[dp > 0])
        lo = np.minimum(np.where(dp > 0, dp, 1e9), np.where(dm > 0, dm, 1e9))
        jp = np.where((dp > lim) & (dp > 4 * lo), me, jp); jm = np.where((dm > lim) & (dm > 4 * lo), me, jm)
        out += [P[jp] - P[jm], h[jp] - h[jm]]
    Pa, ha, Pb, hb = out
    E, F, Q = (Pa * Pa).sum(1), (Pa * Pb).sum(1), (Pb * Pb).sum(1)
    W = E * Q - F * F
    ok = W > 1e-3 * np.maximum(E, 1e-18) * np.maximum(Q, 1e-18)
    W = np.where(ok, W, 1)
    g = ((Q * ha - F * hb) / W)[:, None] * Pa + ((E * hb - F * ha) / W)[:, None] * Pb
    g[~ok] = 0
    m = np.linalg.norm(g, axis=1, keepdims=True)
    g = g * np.minimum(1, 2.2 / np.maximum(m, 1e-9))       # 陡坎限幅，远看不闪
    return unit(N - g)


def bake_pair(hi, lo, res, shade, nres=1024, rres=1024):
    """高模定位置与法线，低模定切线空间。shade(P, N, i) → dict(color 线性, rough, h 微起伏（米，可省）)。"""
    t0 = time.time()
    hit, t, b = raster(hi, res)
    f = hi.f[t]
    P, N = lerp3(hi.v, f, b), unit(lerp3(hi.normals(), f, b))
    yy, xx = np.nonzero(hit)
    i = dict(rig=lerp3(hi.rig, f, b), ex=lerp3(hi.ex, f, b), mat=hi.mat[t], uv=np.stack([(xx + .5) / res, (yy + .5) / res], 1))
    out = shade(P, N, i)
    n = N if out.get('h') is None else bend_normal(hit, P, N, out['h'], i['mat'])
    hl, tl, bl = raster(lo, res)
    fl = lo.f[tl]
    q, w = lo.v[fl], lo.uv[tl]
    e1, e2, d1, d2 = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0], w[:, 1] - w[:, 0], w[:, 2] - w[:, 0]
    det = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]
    s = np.sign(det)[:, None]
    pu, pv = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) * s, (e2 * d1[:, :1] - e1 * d2[:, :1]) * s
    nl = unit(lerp3(lo.normals(), fl, bl))
    T = unit(pu - nl * (nl * pu).sum(1, keepdims=True))
    B = np.cross(nl, T); B *= np.sign((B * pv).sum(1, keepdims=True))
    J = np.full((res, res), -1, np.int64); J[hl] = np.arange(len(nl))
    miss = hit & ~hl
    if miss.any():
        near = ndi.distance_transform_edt(~hl, return_distances=False, return_indices=True)
        J[miss] = J[near[0][miss], near[1][miss]]
    j = J[hit]
    nt = np.stack([(n * T[j]).sum(1), (n * B[j]).sum(1), (n * nl[j]).sum(1)], 1)
    nt[:, 2] = np.maximum(nt[:, 2], .12)
    nt = unit(nt)
    near = tuple(ndi.distance_transform_edt(~hit, return_distances=False, return_indices=True))
    full = lambda a: (lambda m: (m.__setitem__(hit, a), m[near])[1])(np.zeros((res, res) + np.shape(a)[1:]))
    def shrink(a, r):
        k = res // r
        return a.reshape(r, k, r, k, -1).mean((1, 3)) if k > 1 else a.reshape(r, r, -1)
    nm, rg = unit(shrink(full(nt), nres)), shrink(full(np.broadcast_to(out['rough'], (len(P),)).astype(float)), rres)[..., 0]
    up = lambda a: a[::-1]
    print(f'烘焙 {res}：占用 {hit.mean():.0%}，{time.time() - t0:.1f}s')
    return dict(color=(srgb(up(full(out['color']))) * 255 + .5).astype(np.uint8), normal=((up(nm) * .5 + .5) * 255 + .5).astype(np.uint8), rough=(np.clip(up(rg), 0, 1) * 255 + .5).astype(np.uint8))


def shaded(g, samples=32, reach=None, lo=.25, power=1., soft=3):
    """tint：白色 + A 通道环境遮蔽，沿网格抹匀几遍，去掉单点噪声。"""
    a = ambient(g, samples, reach)
    inv = same_place(g.v); k = inv.max() + 1
    b = np.bincount(inv, a, k) / np.bincount(inv, minlength=k)
    e = inv[np.concatenate([g.f[:, [0, 1]], g.f[:, [1, 2]], g.f[:, [2, 0]]])]
    e = np.concatenate([e, e[:, ::-1]])
    n = np.maximum(np.bincount(e[:, 0], minlength=k), 1)
    for _ in range(soft):
        b = .5 * b + .5 * np.bincount(e[:, 0], b[e[:, 1]], k) / n
    a = b[inv]
    return np.c_[np.ones((len(a), 3)), lo + (1 - lo) * np.clip(a * 1.12, 0, 1) ** power]


# ------------------------------------------------------------------ 看图与验收
def look(name, items, views, size=460, cols=3, samples=24, mode='tex', bg='#2a5568', sun=1., fill=1.):
    """多视图。items：G 或 [(G, tex, tint, 偏移)]。view=(方位, 仰角, 放大, 看向)；放大为负时表示相机距离（米）。
    mode：tex 贴图 / clay 素模 / rig 绑定值 / face 正反面。"""
    if isinstance(items, Geo):
        items = [(items, None, None, (0, 0, 0))]
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    if not bpy.context.preferences.addons.get('cycles'):
        bpy.ops.preferences.addon_enable(module='cycles')
    pr = bpy.context.preferences.addons['cycles']
    pr.preferences.compute_device_type = 'OPTIX'; pr.preferences.get_devices()
    for d in pr.preferences.devices:
        d.use = d.type == 'OPTIX'
    sc.cycles.device = 'GPU'
    sc.cycles.samples, sc.cycles.use_denoising, sc.render.use_persistent_data = samples, True, True
    sc.render.resolution_x = sc.render.resolution_y = size
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    nt = w.node_tree; bgd = nt.nodes['Background']
    # 上亮下暗的水中环境光，相机看到的仍是纯色
    tc = nt.nodes.new('ShaderNodeTexCoord'); sp = nt.nodes.new('ShaderNodeSeparateXYZ'); rp = nt.nodes.new('ShaderNodeValToRGB'); mp = nt.nodes.new('ShaderNodeMapRange')
    nt.links.new(tc.outputs['Generated'], sp.inputs[0]); nt.links.new(sp.outputs['Z'], mp.inputs[0]); mp.inputs[1].default_value = -1; nt.links.new(mp.outputs[0], rp.inputs[0])
    rp.color_ramp.elements[0].color = (*rgb('#16343f') * .9, 1); rp.color_ramp.elements[1].color = (*rgb('#cfe6ea') * 1.1, 1)
    e = rp.color_ramp.elements.new(.5); e.color = (*rgb('#3f7485'), 1)
    lp = nt.nodes.new('ShaderNodeLightPath'); mx = nt.nodes.new('ShaderNodeMixRGB')
    nt.links.new(lp.outputs['Is Camera Ray'], mx.inputs[0]); nt.links.new(rp.outputs[0], mx.inputs[1]); mx.inputs[2].default_value = (*rgb(bg), 1)
    nt.links.new(mx.outputs[0], bgd.inputs[0]); bgd.inputs[1].default_value = 1.
    tmp = pathlib.Path(tempfile.mkdtemp())
    los, his = [], []
    for k, (g, tex, tint, off) in enumerate(items):
        o = to_object(g, f'{name}{k}')
        if g.nrm is not None if isinstance(g, G) else False:
            o.data.normals_split_custom_set_from_vertices(g.normals().tolist())
        o.data.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
        o.location = (off[0], -off[2], off[1])
        m = bpy.data.materials.new('m'); m.use_nodes = True
        t, bs = m.node_tree, m.node_tree.nodes['Principled BSDF']
        bs.inputs['Roughness'].default_value = .5; bs.inputs['Base Color'].default_value = (.42, .42, .42, 1)
        if mode in ('rig', 'face'):
            em = t.nodes.new('ShaderNodeEmission'); t.links.new(em.outputs[0], t.nodes['Material Output'].inputs[0])
            if mode == 'rig':
                at = o.data.attributes.new('show', 'FLOAT_COLOR', 'POINT')
                q = np.ones((len(g.v), 4), np.float32); q[:, :3] = g.rig[:, :3] * np.array([1, 1, 255 / 9.])
                at.data.foreach_set('color', q.reshape(-1))
                a = t.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'show'; t.links.new(a.outputs['Color'], em.inputs[0])
            else:
                ge = t.nodes.new('ShaderNodeNewGeometry'); mi = t.nodes.new('ShaderNodeMixRGB'); lw = t.nodes.new('ShaderNodeLayerWeight')
                mi.inputs[1].default_value = (.1, .5, .15, 1); mi.inputs[2].default_value = (1, 0, 0, 1); t.links.new(ge.outputs['Backfacing'], mi.inputs[0]); t.links.new(mi.outputs[0], em.inputs[0])
        elif tex is not None:
            def image(key, linear):
                p = tmp / f'{k}{key}.png'; Image.fromarray(np.asarray(tex[key])).save(p)
                n = t.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(str(p))
                if linear:
                    n.image.colorspace_settings.name = 'Non-Color'
                return n.outputs['Color']
            src = image('color', False)
            if 'rough' in tex:
                t.links.new(image('rough', True), bs.inputs['Roughness'])
            if 'normal' in tex:
                nm = t.nodes.new('ShaderNodeNormalMap'); t.links.new(image('normal', True), nm.inputs['Color']); t.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
            if tint is not None:
                at = o.data.attributes.new('tint', 'FLOAT_COLOR', 'POINT')
                q = np.asarray(tint, np.float32).copy(); q[:, :3] *= q[:, 3:]; q[:, 3] = 1
                at.data.foreach_set('color', q.reshape(-1))
                a = t.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'tint'; mu = t.nodes.new('ShaderNodeMixRGB'); mu.blend_type = 'MULTIPLY'; mu.inputs[0].default_value = 1
                t.links.new(src, mu.inputs[1]); t.links.new(a.outputs['Color'], mu.inputs[2]); src = mu.outputs['Color']
            t.links.new(src, bs.inputs['Base Color'])
        o.data.materials.clear(); o.data.materials.append(m)
        o.data.polygons.foreach_set('material_index', np.zeros(len(o.data.polygons), np.int32))
        los.append(g.v.min(0) + off); his.append(g.v.max(0) + off)
    lo, hi = np.min(los, 0), np.max(his, 0)
    c, rad = (lo + hi) / 2, np.linalg.norm(hi - lo) / 2
    ctr = Vector((c[0], -c[2], c[1]))
    for en, d, ang, col in ((3.4 * sun, (-.35, -.45, 1), 12, (1, .97, .9)), (.55, (.9, .5, .15), 60, (.6, .85, 1)), (.8 * fill, (.1, -.2, -1), 90, (.95, .95, .85))):
        l = bpy.data.lights.new('k', 'SUN'); l.energy = en; l.angle = math.radians(ang); l.color = col
        q = bpy.data.objects.new('k', l); sc.collection.objects.link(q)
        q.rotation_euler = (-Vector(d)).to_track_quat('-Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    cam.lens = 60; cam.clip_start = rad * .002; cam.clip_end = rad * 60
    shots = []
    for i, view in enumerate(views):
        a, e = math.radians(view[0] - 90), math.radians(view[1])
        zoom = view[2] if len(view) > 2 else 1
        at = Vector((view[3][0], -view[3][2], view[3][1])) if len(view) > 3 else ctr
        dist = -zoom if zoom < 0 else rad * 2.75 / zoom
        co.location = at + Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e))) * dist
        co.rotation_euler = (at - co.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = str(tmp / f'v{i}.png')
        bpy.ops.render.render(write_still=True)
        shots.append(Image.open(tmp / f'v{i}.png').convert('RGB'))
    cols = min(cols, len(shots))
    im = Image.new('RGB', (size * cols, size * ((len(shots) + cols - 1) // cols)))
    for i, s in enumerate(shots):
        im.paste(s, (size * (i % cols), size * (i // cols)))
    if name:
        PREVIEW.mkdir(parents=True, exist_ok=True)
        im.save(PREVIEW / f'{name}.png')
        print('预览', PREVIEW / f'{name}.png')
    return im


def run(name, make, views, meta, res=2048):
    """统一入口。参数：clay 素模看形；look 只看图不导出；old 用上次烘好的缓存；v=组名 选机位；nolook 只导出；check 出三级细节和绑定检查图。"""
    import pickle
    t0 = time.time()
    keep = PREVIEW / f'cache_{name}.pkl'
    PREVIEW.mkdir(parents=True, exist_ok=True)
    clay = 'clay' in ARGS
    if 'old' in ARGS and keep.exists():
        lods, tex, tint = pickle.loads(keep.read_bytes())
    else:
        lods, tex, tint = make(clay)
        print('网格', [g.tris for g in lods], f'{time.time() - t0:.1f}s')
        if not clay:
            keep.write_bytes(pickle.dumps((lods, tex, tint)))
    if EXPORT and not clay and 'old' not in ARGS:
        export(name, lods, tex, tint, **meta)
        inspect(name, lods)
    if 'check' in ARGS:
        im = [look(None, [(g, tex, t, (0, 0, 0))], views.get('lod', [(0, 60, 1.2), (35, 18, 1.4), (0, -60, 1.2), (90, 5, 2)]), size=360, cols=4) for g, t in zip(lods, tint)]
        o = Image.new('RGB', (im[0].width, sum(q.height for q in im)))
        for k, q in enumerate(im):
            o.paste(q, (0, k * q.height))
        o.save(PREVIEW / f'{name}_lod.png')
        look(name + '_rig', lods[0], [(0, 60, 1.2), (0, -60, 1.2), (60, 20, 1.2)], size=460, mode='rig', samples=4)
        look(name + '_face', lods[0], [(0, 60, 1.2), (0, -60, 1.2), (90, 0, 1.6), (230, 20, 1.2)], size=345, cols=4, mode='face', samples=4)
    elif 'nolook' not in ARGS:
        if clay:
            look(name + '_clay', lods[0], views[VIEW], mode='clay', samples=16)
        else:
            look(name if VIEW == 'main' else f'{name}_{VIEW}', [(lods[0], tex, tint[0], (0, 0, 0))], views[VIEW])
    print(f'{time.time() - t0:.1f}s')


def inspect(name, lods, tol=1e-6):
    """收尾验收：NaN、零面积、法线朝向、绑定取值、UV 范围。"""
    for k, g in enumerate(lods):
        a, b, c = (g.v[g.f[:, j]] for j in range(3))
        fn = np.cross(b - a, c - a); ar = np.linalg.norm(fn, axis=1) / 2
        n = g.normals()
        agree = (unit(fn) * unit(n[g.f].sum(1))).sum(1)
        vol = np.einsum('ij,ij->i', a, np.cross(b, c)).sum() / 6
        part = np.round(g.rig[:, 2] * 255)
        r = {int(p): (round(float(g.rig[part == p, 1].min()), 2), round(float(g.rig[part == p, 1].max()), 2)) for p in np.unique(part)}
        print(f'{name} LOD{k}: {g.tris} 面 {len(g.v)} 点, NaN {int((~np.isfinite(g.v)).sum() + (~np.isfinite(n)).sum() + (~np.isfinite(g.uv)).sum())}, 零面积 {int((ar < 1e-12).sum())}, 法线反 {int((agree < 0).sum())}, '
              f'体积 {vol:.4f}, UV {g.uv.min():.3f}..{g.uv.max():.3f}, rig.x {g.rig[:, 0].min():.2f}..{g.rig[:, 0].max():.2f}, 部位 y {r}')
