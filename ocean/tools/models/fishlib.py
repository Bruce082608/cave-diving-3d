"""珊瑚礁鱼共用件：身体放样、头部雕刻（口、唇、鳃盖、眼窝）、带鳍条的鳍、覆瓦状鳞、减面、拼贴图、烘焙、三级细节。
只给 fish_* 脚本用。长度单位一律是体长 L（吻端 x=+.5，尾梢 x=-.5），导出时再乘真实尺寸。
命令行：<脚本> [quick|clay|rig|lod] ；看图：python fishlib.py view <name> [lod] "方位,仰角,放大,x,y,z;…" """
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import heapq
import seakit
from seakit import *
from seakit import _raster
from scipy.spatial import cKDTree
from scipy.signal import fftconvolve
from PIL import ImageDraw

ARGS = sys.argv[1:]


class Bag(dict):
    __getattr__ = dict.__getitem__
    __setattr__ = dict.__setitem__

    def pick(s, m):
        n = len(m)
        return Bag({k: (v[m] if isinstance(v, np.ndarray) and len(v) == n else v) for k, v in s.items()})


# ------------------------------------------------------------------ 小工具
def smooth(pts, sig=.008):
    """控制点 → 平滑曲线：pchip 不过冲，再用高斯抹掉折角。数字当常量。"""
    if np.isscalar(pts):
        return lambda x: np.full(np.shape(x), float(pts))
    xs, ys = np.array(sorted(map(tuple, pts)), float).T
    t = np.linspace(xs[0], xs[-1], 1601)
    y = PchipInterpolator(xs, ys)(t)
    if sig > 0:
        g = sig / (t[1] - t[0])
        k = min(int(4 * g) + 1, 1599)
        y = ndi.gaussian_filter1d(np.r_[2 * y[0] - y[k:0:-1], y, 2 * y[-1] - y[-2:-k - 2:-1]], g)[k:-k]
    f = CubicSpline(t[::5], y[::5])
    return lambda x: f(np.clip(x, t[0], t[-1]))


def band(d, w, s):
    """|d|<w 内为 1，边缘软 s。"""
    return smoothstep(w + s, w - s, np.abs(d))


def bell(d, w):
    return np.exp(-(np.asarray(d) / w) ** 2)


def over(c, col, m):
    """按遮罩 m 盖一层颜色。"""
    col = rgb(col) if isinstance(col, str) else np.asarray(col)
    return c + (col - c) * np.clip(m, 0, 1)[..., None]


def lum(c, k):
    """按 k 乘明暗。"""
    return c * np.asarray(k)[..., None]


@numba.njit(parallel=True, cache=True)
def _poly(x, y, p):
    n = x.shape[0]
    out = np.empty((n, 2))
    m = p.shape[0] - 1
    L = np.zeros(m + 1)
    for k in range(m):
        L[k + 1] = L[k] + np.hypot(p[k + 1, 0] - p[k, 0], p[k + 1, 1] - p[k, 1])
    for i in numba.prange(n):
        bd, bt, bs = 1e18, 0., 1.
        for k in range(m):
            ax, ay, bx, by = p[k, 0], p[k, 1], p[k + 1, 0], p[k + 1, 1]
            dx, dy = bx - ax, by - ay
            t = ((x[i] - ax) * dx + (y[i] - ay) * dy) / (dx * dx + dy * dy + 1e-18)
            t = min(max(t, 0.), 1.)
            ex, ey = x[i] - ax - t * dx, y[i] - ay - t * dy
            d = ex * ex + ey * ey
            if d < bd - 1e-15:
                bd, bt = d, L[k] + t * (L[k + 1] - L[k])
                bs = 1. if dx * ey - dy * ex > 0 else -1.
        out[i, 0], out[i, 1] = bs * np.sqrt(bd), bt / L[m]
    return out


def polyline(x, y, pts, fine=True):
    """到折线的有符号距离（走向左侧为正）与沿线位置 0..1。"""
    p = np.asarray(pts, float)
    if fine and len(p) > 2:
        k = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
        t = np.linspace(0, k[-1], 48)
        p = np.stack([CubicSpline(k, p[:, 0])(t), CubicSpline(k, p[:, 1])(t)], 1) if len(p) > 3 else np.stack([PchipInterpolator(k, p[:, 0])(t), PchipInterpolator(k, p[:, 1])(t)], 1)
    r = _poly(np.ascontiguousarray(x, float), np.ascontiguousarray(y, float), np.ascontiguousarray(p))
    return r[:, 0], r[:, 1]


# ------------------------------------------------------------------ 覆瓦状鳞
@numba.njit(parallel=True, fastmath=True, cache=True)
def _scales(a, b, h, ra, rb, jit, seed):
    n = a.shape[0]
    out = np.empty((n, 4))
    for i in numba.prange(n):
        j0 = int(np.floor(b[i] / h + .5))
        best, e_, u_, w_, r_ = 1e18, 0., 0., 0., 0.
        for dj in range(-2, 3):
            j = j0 + dj
            off = .5 * (j & 1)
            i0 = int(np.floor(a[i] - off + .5))
            for di in range(-2, 2):
                q = i0 + di
                g = (q * 374761393 + j * 668265263 + seed * 1442695041) & 0xffffffff
                g = ((g ^ (g >> 13)) * 1274126177) & 0xffffffff
                g ^= g >> 16
                r1, r2, r3 = (g & 1023) / 1023. - .5, ((g >> 10) & 1023) / 1023. - .5, ((g >> 20) & 1023) / 1023. - .5
                ca, cb = q + off + jit * r1, (j + jit * .6 * r2) * h
                u, w = (a[i] - ca) / (ra * (1 + jit * .5 * r3)), (b[i] - cb) / rb
                if abs(w) >= 1 or u < -1.4:
                    continue
                d = np.sqrt(u * u + w * w) if u > 0 else abs(w)
                if d < 1 and ca < best:
                    best, e_, u_, w_, r_ = ca, 1 - d, u, w, (g & 0xffff) / 65535.
        out[i, 0], out[i, 1], out[i, 2], out[i, 3] = e_, u_, w_, r_
    return out


def scales(a, b, h=.5, ra=.92, rb=.62, jit=.12, seed=1):
    """a 向尾增、一格一片；b 向背增、行距 h。返回 e 到露出后缘的距离 0..1、u 片内前后、w 片内上下、id 随机值。"""
    r = _scales(np.ascontiguousarray(a, float), np.ascontiguousarray(b, float), h, ra, rb, jit, seed)
    return Bag(e=r[:, 0], u=r[:, 1], w=r[:, 2], id=r[:, 3])


# ------------------------------------------------------------------ 半边折叠减面：顶点是高模的子集，UV、法线、rig 原样沿用
@numba.njit(cache=True)
def _best(v, V, N, F, side, seam, alive, head, nxt, Q, A, wt, lam, mu, ta, tb, tf, un, cs, thin, turn):
    n, c = 0, head[v]
    while c >= 0:
        f = c // 3
        if alive[f] and n < 96:
            k = c % 3
            ta[n], tb[n], tf[n] = F[f, (k + 1) % 3], F[f, (k + 2) % 3], f
            n += 1
        c = nxt[c]
    for i in range(n):
        u = ta[i]
        cs[i] = 1e30
        if seam[v]:
            j = 0
            while j < n and tb[j] != u:
                j += 1
            if j == n or side[tf[i]] == side[tf[j]]:
                continue
        q0 = Q[v] + Q[u]
        x, y, z = V[u, 0], V[u, 1], V[u, 2]
        e = q0[0] * x * x + 2 * q0[1] * x * y + 2 * q0[2] * x * z + 2 * q0[3] * x + q0[4] * y * y + 2 * q0[5] * y * z + 2 * q0[6] * y + q0[7] * z * z + 2 * q0[8] * z + q0[9]
        l2 = (x - V[v, 0]) ** 2 + (y - V[v, 1]) ** 2 + (z - V[v, 2]) ** 2
        nn = 1 - (N[v, 0] * N[u, 0] + N[v, 1] * N[u, 1] + N[v, 2] * N[u, 2])
        cs[i] = wt[v] * (max(e, 0.) + A[v] * l2 * (lam + mu * nn))
    while True:
        i, m = -1, 1e29
        for k in range(n):
            if cs[k] < m:
                i, m = k, cs[k]
        if i < 0:
            return -1, 1e30
        u = ta[i]
        cs[i] = 1e30
        nu, c = 0, head[u]
        while c >= 0:
            f = c // 3
            if alive[f] and nu < 96:
                un[nu] = F[f, (c % 3 + 1) % 3]
                nu += 1
            c = nxt[c]
        com = 0
        for k in range(n):
            for j in range(nu):
                if ta[k] == un[j]:
                    com += 1
                    break
        ok = com == 2 and n > 2 and nu > 3
        if ok:
            for k in range(n):
                a, b = ta[k], tb[k]
                if a == u or b == u:
                    continue
                e1x, e1y, e1z = V[a, 0] - V[v, 0], V[a, 1] - V[v, 1], V[a, 2] - V[v, 2]
                e2x, e2y, e2z = V[b, 0] - V[v, 0], V[b, 1] - V[v, 1], V[b, 2] - V[v, 2]
                ox, oy, oz = e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x
                f1x, f1y, f1z = V[a, 0] - V[u, 0], V[a, 1] - V[u, 1], V[a, 2] - V[u, 2]
                f2x, f2y, f2z = V[b, 0] - V[u, 0], V[b, 1] - V[u, 1], V[b, 2] - V[u, 2]
                nx, ny, nz = f1y * f2z - f1z * f2y, f1z * f2x - f1x * f2z, f1x * f2y - f1y * f2x
                lo, ln = np.sqrt(ox * ox + oy * oy + oz * oz), np.sqrt(nx * nx + ny * ny + nz * nz)
                s2 = f1x * f1x + f1y * f1y + f1z * f1z + f2x * f2x + f2y * f2y + f2z * f2z
                s1 = e1x * e1x + e1y * e1y + e1z * e1z + e2x * e2x + e2y * e2y + e2z * e2z
                if (ln < thin * s2 and ln * s1 < .9 * lo * s2) or (lo > 1e-3 * s1 and ox * nx + oy * ny + oz * nz < turn * lo * ln):
                    ok = False
                    break
        if ok:
            return u, m


@numba.njit(cache=True)
def _collapse(V, N, F, side, seam, wt, targets, lam, mu):
    nv, nf = V.shape[0], F.shape[0]
    F = F.copy()
    alive, dead = np.ones(nf, np.bool_), np.zeros(nv, np.bool_)
    head, tail, nxt = np.full(nv, -1), np.full(nv, -1), np.full(3 * nf, -1)
    Q, A, stamp, aim = np.zeros((nv, 10)), np.zeros(nv), np.zeros(nv, np.int64), np.full(nv, -1)
    for c in range(3 * nf):
        v = F[c // 3, c % 3]
        if head[v] < 0:
            head[v] = c
        else:
            nxt[tail[v]] = c
        tail[v] = c
    for f in range(nf):
        a, b, c = V[F[f, 0]], V[F[f, 1]], V[F[f, 2]]
        n = np.cross(b - a, c - a)
        l = np.sqrt((n * n).sum())
        if l < 1e-18:
            continue
        n /= l
        l *= .5
        d = -(n * a).sum()
        q = np.array([n[0] * n[0], n[0] * n[1], n[0] * n[2], n[0] * d, n[1] * n[1], n[1] * n[2], n[1] * d, n[2] * n[2], n[2] * d, d * d]) * l / 3
        for k in range(3):
            Q[F[f, k]] += q
            A[F[f, k]] += l / 3
    ta, tb, tf, un, cs = np.empty(96, np.int64), np.empty(96, np.int64), np.empty(96, np.int64), np.empty(96, np.int64), np.empty(96)
    heap = [(0., 0, -1)]
    for v in range(nv):
        if head[v] < 0:
            dead[v] = True
    out = [np.empty((0, 4), np.int64)]
    left, k, level, thin, turn = nf, 0, -1, .02, .25
    ring = np.empty(192, np.int64)
    while k < len(targets):
        if len(heap) <= 1 and level < 3 and left > targets[k]:      # 走不动就放宽条件，全部重算
            level += 1
            thin, turn = (.02, .006, .0015, .0004)[level], (.25, .05, -.2, -.6)[level]
            heap = [(0., 0, -1)]
            for v in range(nv):
                if dead[v]:
                    continue
                stamp[v] += 1
                u, c = _best(v, V, N, F, side, seam, alive, head, nxt, Q, A, wt, lam, mu, ta, tb, tf, un, cs, thin, turn)
                aim[v] = u
                if u >= 0:
                    heap.append((c, v, stamp[v]))
            heapq.heapify(heap)
        if left <= targets[k] or len(heap) == 0:
            out.append(np.concatenate((F, np.arange(nf).reshape(nf, 1)), 1)[alive])
            k += 1
            continue
        c, v, st = heapq.heappop(heap)
        if st != stamp[v] or dead[v]:
            continue
        u = aim[v]
        c = head[v]
        while c >= 0:
            f = c // 3
            if alive[f]:
                if F[f, 0] == u or F[f, 1] == u or F[f, 2] == u:
                    alive[f] = False
                    left -= 1
                else:
                    F[f, c % 3] = u
            c = nxt[c]
        nxt[tail[u]] = head[v]
        tail[u] = tail[v]
        dead[v] = True
        Q[u] += Q[v]
        A[u] += A[v]
        m = 0
        ring[m] = u
        m += 1
        c = head[u]
        while c >= 0:
            f = c // 3
            if alive[f] and m < 190:
                ring[m] = F[f, (c % 3 + 1) % 3]
                m += 1
            c = nxt[c]
        for i in range(m):
            w = ring[i]
            stamp[w] += 1
            u2, c2 = _best(w, V, N, F, side, seam, alive, head, nxt, Q, A, wt, lam, mu, ta, tb, tf, un, cs, thin, turn)
            aim[w] = u2
            if u2 >= 0:
                heapq.heappush(heap, (c2, w, stamp[w]))
    return out[1:]


def flatten(V, F, uv, dens, it=40):
    """尽量等距地把一侧身体摊平（ARAP），贴图不歪斜、不拉伸，法线贴图在任何引擎里解码都一致。dens 为每顶点贴图密度。"""
    from scipy.sparse import coo_matrix, identity
    from scipy.sparse.linalg import splu
    n = len(V)
    e1, e2 = V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]
    l1 = np.maximum(np.linalg.norm(e1, axis=1), 1e-9)
    x2 = (e1 * e2).sum(1) / l1
    y2 = np.sqrt(np.maximum((e2 ** 2).sum(1) - x2 ** 2, 1e-14))
    p = np.zeros((len(F), 3, 2))
    p[:, 1, 0], p[:, 2, 0], p[:, 2, 1] = l1, x2, y2
    a = uv[F]
    det = (a[:, 1, 0] - a[:, 0, 0]) * (a[:, 2, 1] - a[:, 0, 1]) - (a[:, 2, 0] - a[:, 0, 0]) * (a[:, 1, 1] - a[:, 0, 1])
    if det.sum() < 0:
        p[..., 1] *= -1
    p *= dens[F].mean(1)[:, None, None]
    I, J, W, D = [], [], [], []
    for k in range(3):
        i, j, o = k, (k + 1) % 3, (k + 2) % 3
        u, w = p[:, i] - p[:, o], p[:, j] - p[:, o]
        c = (u * w).sum(1) / np.maximum(np.abs(u[:, 0] * w[:, 1] - u[:, 1] * w[:, 0]), 1e-12)
        I.append(F[:, i]); J.append(F[:, j]); W.append(np.clip(c, .02, 50) * .5); D.append(p[:, i] - p[:, j])
    I, J, W, D, T = np.concatenate(I), np.concatenate(J), np.concatenate(W), np.concatenate(D), np.tile(np.arange(len(F)), 3)
    A = coo_matrix((np.r_[-W, -W, W, W], (np.r_[I, J, I, J], np.r_[J, I, I, J])), (n, n)).tocsc()
    lu = splu((A + 1e-7 * identity(n, format='csc')).tocsc())
    u = uv.copy()
    for _ in range(it):
        d = u[I] - u[J]
        S = np.zeros((len(F), 2))
        np.add.at(S[:, 0], T, W * (d[:, 0] * D[:, 0] + d[:, 1] * D[:, 1]))
        np.add.at(S[:, 1], T, W * (d[:, 1] * D[:, 0] - d[:, 0] * D[:, 1]))
        S /= np.maximum(np.linalg.norm(S, axis=1, keepdims=True), 1e-12)
        c, q = S[T, 0], S[T, 1]
        r = np.stack([c * D[:, 0] - q * D[:, 1], q * D[:, 0] + c * D[:, 1]], 1) * W[:, None]
        b = np.zeros((n, 2))
        np.add.at(b, I, r); np.add.at(b, J, -r)
        u = lu.solve(b)
        u -= u.mean(0)
    return u


# ------------------------------------------------------------------ 网格：自带法线
class NGeo(Geo):
    def __init__(s, v, f, uv=None, rig=None, mat=None, n=None):
        super().__init__(v, f, uv, rig, mat)
        s.n = Geo.normals(s) if n is None else np.asarray(n, float)

    def copy(s):
        return NGeo(s.v.copy(), s.f.copy(), None if s.uv is None else s.uv.copy(), s.rig.copy(), s.mat.copy(), s.n.copy())

    def normals(s):
        return s.n


def weave(*gs):
    g = join(*gs)
    return NGeo(g.v, g.f, g.uv, g.rig, g.mat, np.concatenate([q.n for q in gs if len(q.f)]))


_to_object = seakit.to_object
def _obj(g, name='g'):
    o = _to_object(g, name)
    if isinstance(g, NGeo):
        o.data.normals_split_custom_set_from_vertices(g.n.tolist())
    return o
seakit.to_object = _obj       # 预览时用导出的法线


# ------------------------------------------------------------------ 身体
class Body:
    """x 从尾柄末端 tail 到吻端 .5；v 从背中线 0 经体侧 vm（最宽处，头前段就是口裂）到腹中线 1。
    top/bot/mid/wid 是背缘、腹缘、最宽处高度、半宽的控制点。p 大则体侧平，q=1 则背腹成棱、2 则圆。"""

    def __init__(s, top, bot, mid, wid, tail=-.33, cap=.03, vm=.5, p=(2.2, 2.2), q=(1.5, 1.7), tcap=.006, bulge=.012, jaw=0., sig=.008, blunt=2.):
        s.tail, s.nose, s.capw, s.vm, s.tcap, s.bulge, s.jaw, s.blunt = tail, .5, cap, vm, tcap, bulge, jaw, blunt
        s.top, s.bot, s.mid, s.wid = (smooth(c, sig) for c in (top, bot, mid, wid))
        s.pu, s.pl, s.qu, s.ql = (smooth(c, .02) for c in (*p, *q))

    def prof(s, x):
        yc, b = s.mid(x), s.blunt
        k = np.clip(1 - (np.clip(x - s.nose + s.capw, 0, None) / s.capw) ** b, 0, 1) ** (1 / b)
        kt = np.sqrt(np.clip(1 - (np.clip(s.tail + s.tcap - x, 0, None) / s.tcap) ** 2, 0, 1))
        return yc, (s.top(x) - yc) * k, (yc - s.bot(x)) * k, s.wid(x) * k * kt

    def rows(s, x, v):
        """x (m,)、v (n,) → 右半边 (m,n,3) 与每行上、下半弧长。"""
        x, v = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(v, float))
        tau_ = np.cos(np.linspace(0, 1, 181) * math.pi / 2)
        yc, hu, hl, W = s.prof(x)
        P = np.empty((len(x), len(v), 3))
        au, al = np.empty(len(x)), np.empty(len(x))
        pu, pl, qu, ql = s.pu(x), s.pl(x), s.qu(x), s.ql(x)
        up = v <= s.vm
        for i in range(len(x)):
            for h, p, q, sg, sel, t in ((hu[i], pu[i], qu[i], 1, up, v[up] / s.vm), (hl[i], pl[i], ql[i], -1, ~up, (1 - v[~up]) / (1 - s.vm))):
                y, z = yc[i] + sg * h * tau_, W[i] * np.maximum(1 - tau_ ** p, 0) ** (1 / q)
                a = np.r_[0, np.cumsum(np.hypot(np.diff(y), np.diff(z)))]
                P[i, sel, 1], P[i, sel, 2] = np.interp(t * a[-1], a, y), np.interp(t * a[-1], a, z)
                if sg > 0:
                    au[i] = a[-1]
                else:
                    al[i] = a[-1]
        P[..., 0] = x[:, None]
        t, b = s.top(x)[:, None], s.bot(x)[:, None]
        P[..., 0] -= s.bulge * (1 - np.clip((P[..., 1] - (t + b) / 2) / np.maximum((t - b) / 2, 1e-6), -1, 1) ** 2) * smoothstep(s.tail + .05, s.tail, x)[:, None]
        return P, au, al

    def girth(s, x):
        _, au, al = s.rows(x, [0.])
        return au + al

    def at(s, x, y, side=1):
        """体侧投影 (x,y) 处的表面点。"""
        v = np.linspace(.002, .998, 700)
        P, *_ = s.rows([x], v)
        i = np.argmin(abs(P[0, :, 1] - y))
        return P[0, i] * np.array([1, 1, side]), v[i]

    def stations(s, nu, dens=None):
        """身体站位：头部加密，吻端按圆弧加密。"""
        nc, xb = max(int(nu * .13), 9), s.nose - s.capw
        t = np.linspace(s.tail, xb, 2000)
        d = (np.ones_like(t) if dens is None else dens(t)) + 3 * bell(t - s.tail, .012)
        c = np.r_[0, np.cumsum((d[1:] + d[:-1]) / 2)]
        x = np.r_[np.interp(np.linspace(0, 1, nu - nc), c / c[-1], t), xb + s.capw * np.sin(np.arange(1, nc + 1) / nc * math.pi / 2)]
        x[-1] = s.nose
        return x

    def skinmap(s, focus):
        """一侧身体摊平后的贴图坐标：返回函数 (x,v)→(u,v)、岛的外形。"""
        nu, nv = 150, 64
        x, v = s.stations(nu, lambda t: 1 + 1.2 * smoothstep(.1, .25, t)), np.linspace(0, 1, nv)
        P, au, al = s.rows(x, v)
        w = np.where(v <= s.vm, au[:, None] * (1 - v / s.vm), -al[:, None] * (v - s.vm) / (1 - s.vm))
        I = np.arange(nu * nv).reshape(nu, nv)
        I[-1] = I[-1, 0]
        f = np.concatenate([np.stack([I[:-1, :-1], I[:-1, 1:], I[1:, 1:]], -1).reshape(-1, 3), np.stack([I[:-1, :-1], I[1:, 1:], I[1:, :-1]], -1).reshape(-1, 3)])
        f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
        used, inv = np.unique(f, return_inverse=True)
        g = np.stack([np.broadcast_to(x[:, None], w.shape), w], -1).reshape(-1, 2)
        u = np.zeros((nu * nv, 2))
        u[used] = flatten(P.reshape(-1, 3)[used], inv.reshape(-1, 3), g[used], np.repeat(focus(x), nv)[used])
        u = u.reshape(nu, nv, 2)
        u[-1] = u[-1, 0]
        xb = s.nose - s.capw
        tt = lambda q: np.where(q > xb, xb + s.capw * np.arcsin(np.clip((q - xb) / s.capw, 0, 1)), q)
        from scipy.interpolate import RegularGridInterpolator
        fn = RegularGridInterpolator((tt(x), v), u, bounds_error=False, fill_value=None)
        return (lambda q, r: fn(np.stack([tt(q), r], 1))), np.concatenate([u[0], u[1:, -1], u[-1:, 0], u[-2:0:-1, 0]])

    def build(s, nu, nv, dens=None):
        """高模：左右两半在背、腹中线、尾端相接，吻端一个顶点。返回 Bag(v,f,side,seam,x,pv,uv,sg)。"""
        x = s.stations(nu, dens)
        v = np.linspace(0, 1, nv)
        v[np.argmin(abs(v - s.vm))] = s.vm
        P, au, al = s.rows(x, v)
        R = (au + al) / math.pi * .8
        U = np.r_[0, np.cumsum(np.sqrt(np.diff(x) ** 2 + np.diff(R) ** 2))]
        V = np.where(v <= s.vm, au[:, None] * (1 - v / s.vm), -al[:, None] * (v - s.vm) / (1 - s.vm))
        idR = np.arange(nu * nv).reshape(nu, nv)
        idR[-1] = idR[-1, 0]
        idL = idR + nu * nv
        idL[0], idL[:, 0], idL[:, -1], idL[-1] = idR[0], idR[:, 0], idR[:, -1], idR[-1]
        a, b, c_, d_ = (lambda I: (I[:-1, :-1].ravel(), I[:-1, 1:].ravel(), I[1:, 1:].ravel(), I[1:, :-1].ravel()))(idR)
        fr = np.concatenate([np.stack([a, b, c_], 1), np.stack([a, c_, d_], 1)])
        a, b, c_, d_ = (lambda I: (I[:-1, :-1].ravel(), I[:-1, 1:].ravel(), I[1:, 1:].ravel(), I[1:, :-1].ravel()))(idL)
        fl = np.concatenate([np.stack([a, c_, b], 1), np.stack([a, d_, c_], 1)])
        f, sd = np.concatenate([fr, fl]), np.r_[np.zeros(len(fr), int), np.ones(len(fl), int)]
        ok = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])
        f, sd = f[ok], sd[ok]
        full = np.concatenate([P.reshape(-1, 3), P.reshape(-1, 3) * [1, 1, -1]])
        px, pv = np.tile(np.repeat(x, nv), 2), np.tile(np.tile(v, nu), 2)
        loc = np.tile(np.stack([np.broadcast_to(U[:, None], V.shape), V], -1).reshape(-1, 2), (2, 1))
        g = np.tile(np.repeat(au + al, nv), 2)
        used, inv = np.unique(f, return_inverse=True)
        o = Bag(v=full[used], f=inv.reshape(-1, 3), side=sd, x=px[used], pv=pv[used], loc=loc[used], girth=g[used])
        o.seam = np.zeros(len(used), bool)
        o.seam[(o.pv == 0) | (o.pv == 1) | (o.x == s.tail) | (o.x == s.nose)] = True
        o.ends = (U[0], U[-1])
        o.rowx, o.rowu = x, U
        return o


# ------------------------------------------------------------------ 鳍
class Fin:
    """鳍条参数面：s 沿鳍基 0..1，r 沿鳍条 0 根 → 1 缘。root/tip=[(s,x,y),…] 在鳍平面内。
    sp 硬棘的 s 位置，sr 软条的 s 位置；notch 棘间膜凹入比例；bend 鳍条弓起；frame=(原点, 远端向量, 沿基向量) 给成对的鳍。"""

    def __init__(s, name, part, root, tip, sp=(), sr=(), notch=0., bend=0., th=.0035, wave=(.006, 2.2, 0.), frame=None, cup=0., n=((56, 5), (16, 3), (7, 2)), sig=.012, dens=1., split=(.38, .72), fat=None, strip=None, rigid=False):
        s.fat = (.9 if part == 1 else .5 if part == 6 else 0.) if fat is None else fat
        s.strip, s.rigid = strip, rigid      # strip=(宽,长)：细长丝不按平面铺贴图，压成小条
        s.name, s.part, s.sp, s.sr, s.th, s.wave, s.frame, s.cup, s.n, s.dens, s.split = name, part, np.array(sp, float), np.array(sr, float), th, wave, frame, cup, n, dens, split
        r, t = np.array(sorted(root), float), np.array(sorted(tip), float)
        s.rx, s.ry = smooth(r[:, :2], sig), smooth(r[:, [0, 2]], sig)
        s.tx, s.ty = smooth(t[:, :2], sig), smooth(t[:, [0, 2]], sig)
        s.notch, s.bend, s.sit = smooth(notch, 0), smooth(bend, .02), None

    def gap(s, q, flat=False):
        if len(s.sp) < 2:
            return np.zeros_like(q)
        k = np.clip(np.searchsorted(s.sp, q, 'right') - 1, 0, len(s.sp) - 2)
        f = np.clip((q - s.sp[k]) / (s.sp[k + 1] - s.sp[k]), 0, 1)
        inside = (q >= s.sp[0]) & (q < s.sp[-1])
        g = np.where(f < .06, f / .06 * .35, .35 + .65 * np.clip((f - .06) / .8, 0, 1) ** .8) * (1 - .25 * smoothstep(.88, 1, f))
        return s.notch(q) * inside * (.45 if flat else g)

    def plane(s, q, r, flat=False):
        """(s,r) → 鳍平面坐标与沿条实际比例。"""
        q, r = np.broadcast_arrays(np.asarray(q, float), np.asarray(r, float))
        R, T = np.stack([s.rx(q), s.ry(q)], -1), np.stack([s.tx(q), s.ty(q)], -1)
        rr = r * (1 - s.gap(q, flat))
        D = T - R
        perp = np.stack([D[..., 1], -D[..., 0]], -1)
        return R + D * rr[..., None] + perp * ((rr - rr ** 2) * s.bend(q))[..., None], rr

    def lift(s, W, q, r):
        """平面坐标 → 三维（右侧）。"""
        a, k, ph = s.wave
        w = a * np.sin(q * k * tau + ph + 1.3 * r) * r ** 1.5
        if s.frame is None:
            return np.stack([W[..., 0], W[..., 1], w], -1)
        O, ep, eq = (np.asarray(c, float) for c in s.frame)
        ep = ep / np.linalg.norm(ep)
        eq = eq - ep * (eq @ ep)
        eq = eq / np.linalg.norm(eq)
        en = np.cross(ep, eq)
        en = en * (1 if en[2] >= 0 else -1)
        P = O + W[..., :1] * ep + W[..., 1:2] * eq + (w - s.cup * W[..., 0] ** 2)[..., None] * en
        if s.sit is not None:
            P = P + np.interp(q, *s.sit)[..., None] * ((1 - r) ** 2.2)[..., None] * [0, 0, 1.]
        return P

    def seat(s, body, deep=.004):
        """鳍根逐点落到体表以下 deep。"""
        q = np.linspace(0, 1, 15)
        R = s.lift(s.plane(q, q * 0)[0], q, q * 0)
        s.sit = (q, np.array([body.at(p[0], p[1])[0][2] - deep - p[2] for p in R]))

    def flatuv(s, W, q, r):
        return W if s.strip is None else np.stack([np.asarray(q) * s.strip[0], np.asarray(r) * s.strip[1]], -1)

    def dense(s, ns=360, nr=26):
        q = np.unique(np.r_[np.linspace(0, 1, ns), s.sp, s.sp - 1e-4, s.sr])
        q = q[(q >= 0) & (q <= 1)]
        S, R = np.meshgrid(q, np.linspace(0, 1, nr), indexing='ij')
        W, rr = s.plane(S, R)
        return S, R, rr, W, s.lift(W, S, R), s.flatuv(W, S, R)

    def samples(s, n, lod):
        """挑 s 取样：硬棘尖和凹口必取，其余按轮廓偏差加。"""
        must = [0., 1.]
        if lod == 0:
            must += [.014, .986]
            if len(s.sp) > 1:
                k = [2, 1, 0] if n >= 3 * len(s.sp) + 6 else [1, 0] if n >= 2 * len(s.sp) + 5 else [0]
                d = np.diff(s.sp)
                for j in k:
                    must += list(s.sp) if j == 0 else list(s.sp[1:] - 1e-3) if j == 1 else list(s.sp[:-1] + d * .35)
        q = sorted(set(np.round(np.clip(must, 0, 1), 6)))
        t = np.linspace(0, 1, 501)
        flat = lod > 0
        E, B = s.plane(t, np.ones_like(t), flat)[0], s.plane(t, np.zeros_like(t), flat)[0]
        M = np.concatenate([E, B * .6], 1)
        while len(q) < n:
            i = np.searchsorted(t, q)
            i = np.clip(i, 0, 500)
            I = np.stack([np.interp(t, t[i], M[i, k]) for k in range(4)], 1)
            j = np.searchsorted(q, t, 'right')
            j = np.clip(j, 1, len(q) - 1)
            w = np.array(q)[j] - np.array(q)[j - 1]
            e = np.hypot(I[:, 0] - M[:, 0], I[:, 1] - M[:, 1]) + np.hypot(I[:, 2] - M[:, 2], I[:, 3] - M[:, 3]) + .02 * w * np.abs(np.sin(t * 0 + 1))
            e *= np.minimum((t - np.array(q)[j - 1]) / np.maximum(w, 1e-9), (np.array(q)[j] - t) / np.maximum(w, 1e-9)) > .12
            k = int(np.argmax(e))
            if e[k] <= 0:
                break
            q = sorted(set(q) | {t[k]})
        return np.array(q)

    def mesh(s, lod, uvmap, side=1):
        n = s.n[lod]
        S, R = np.meshgrid(s.samples(n[0], lod), np.linspace(0, 1, n[1]) ** .92, indexing='ij')
        W, rr = s.plane(S, R, lod > 0)
        P = s.lift(W, S, R)
        h = 1e-3
        du = s.lift(s.plane(np.clip(S + h, 0, 1), R, True)[0], np.clip(S + h, 0, 1), R) - s.lift(s.plane(np.clip(S - h, 0, 1), R, True)[0], np.clip(S - h, 0, 1), R)
        dv = s.lift(s.plane(S, np.clip(R + h, 0, 1), True)[0], S, np.clip(R + h, 0, 1)) - s.lift(s.plane(S, np.clip(R - h, 0, 1), True)[0], S, np.clip(R - h, 0, 1))
        N = np.cross(du, dv)
        N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-12)
        e = np.minimum(1, np.minimum(S, 1 - S) / .013) ** .6
        th = s.th * ((1 - R) ** .7 * (.35 + .65 * (1 - R)) + .10 * (R < 1) + s.fat * np.exp(-(R / .10) ** 2)) * e
        rig = np.zeros(P.shape[:2] + (4,))
        out = []
        uv = uvmap(s.flatuv(W, S, R).reshape(-1, 2))
        for sg in (1, -1):
            Q = P + N * (th * sg)[..., None]
            m = N * sg
            if side < 0:
                Q, m = Q * [1, 1, -1], m * [1, 1, -1]
            rig[..., 0], rig[..., 1], rig[..., 2] = np.clip(.5 - Q[..., 0], 0, 1), R * (not s.rigid), (s.part + (1 if side < 0 and s.part == 1 else 0)) / 255
            g = grid(Q, mat=1, rig=rig.copy())
            fn = np.cross(g.v[g.f[:, 1]] - g.v[g.f[:, 0]], g.v[g.f[:, 2]] - g.v[g.f[:, 0]])
            if (fn * m.reshape(-1, 3)[g.f[:, 0]]).sum() < 0:
                g.f = g.f[:, ::-1]
            ok = np.linalg.norm(fn, axis=1) > 1e-10
            g.f, g.mat = g.f[ok], g.mat[ok]
            out.append(NGeo(g.v, g.f, uv[g.f], g.rig, g.mat, m.reshape(-1, 3)))
        return weave(*out)


class Whip(Fin):
    """细长鳍丝：沿中心线 pts=[(x,y)…]，width 逐点宽。用于延长的棘、鳍条。"""

    def __init__(s, name, part, pts, width, th=.003, sway=(.02, .9), n=((5, 18), (3, 9), (2, 5)), strip=(.022, .34)):
        z = [(0, 0, 0), (1, 0, 0)]
        super().__init__(name, part, z, z, sr=(.3, .6), th=th, wave=(sway[0], 0., sway[1]), n=n, strip=strip, fat=0)
        p = np.array(pts, float)
        k = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
        s.cx, s.cy, s.cw = CubicSpline(k / k[-1], p[:, 0]), CubicSpline(k / k[-1], p[:, 1]), PchipInterpolator(k / k[-1], width)

    def plane(s, q, r, flat=False):
        q, r = np.broadcast_arrays(np.asarray(q, float), np.asarray(r, float))
        t = np.stack([s.cx(r, 1), s.cy(r, 1)], -1)
        t /= np.linalg.norm(t, axis=-1, keepdims=True)
        n = np.stack([t[..., 1], -t[..., 0]], -1)
        return np.stack([s.cx(r), s.cy(r)], -1) + n * ((q - .5) * s.cw(r))[..., None], r

    def samples(s, n, lod):
        return np.linspace(0, 1, n)


# ------------------------------------------------------------------ 拼贴图
def _spin(p, r):
    u, v = p[..., 0], p[..., 1]
    return np.stack([(u, -v, -u, v)[r], (v, u, -v, -u)[r]], -1)


def pack(isl, res, cell=4, fill=.84):
    """isl=[(外形多边形, 密度)…] → 每岛 (旋转, 缩放像素, 偏移像素)。按位图紧排。"""
    G = res // cell
    area = sum(abs(np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1])) / 2 * k * k for p, k in isl)
    order = sorted(range(len(isl)), key=lambda i: -np.prod(np.ptp(isl[i][0], 0)) * isl[i][1] ** 2)
    S = math.sqrt(fill * res * res / area)
    while True:
        occ, got = np.zeros((G, G), np.float32), {}
        for i in order:
            p, k = isl[i]
            best = None
            for r in range(4):
                q = _spin(p, r) * k * S / cell
                lo = q.min(0) - 1.
                w, h = np.ceil(np.ptp(q, 0) + 2).astype(int) + 1
                if w > G or h > G:
                    continue
                im = Image.new('L', (int(w), int(h)))
                ImageDraw.Draw(im).polygon([tuple(c) for c in (q - lo)], fill=1, outline=1)
                m = ndi.binary_dilation(np.array(im) > 0, iterations=1).astype(np.float32)
                free = fftconvolve(occ, m[::-1, ::-1], 'valid') < .5
                if not free.any():
                    continue
                yy, xx = np.nonzero(free)
                c = (yy + h) * 1. + (xx + w) * .35
                j = int(np.argmin(c))
                if best is None or c[j] < best[0]:
                    best = (c[j], r, xx[j], yy[j], m, lo)
            if best is None:
                break
            _, r, x0, y0, m, lo = best
            occ[y0:y0 + m.shape[0], x0:x0 + m.shape[1]] += m
            got[i] = (r, k * S, (np.array([x0, y0]) - lo) * cell)
        if len(got) == len(isl):
            return [got[i] for i in range(len(isl))], S
        S *= .97


# ------------------------------------------------------------------ 整条鱼
class Fish:
    def __init__(s, name, L, body, solo=True, res=1024, nres=None, hi=(520, 190)):
        s.name, s.L, s.b, s.solo, s.res, s.hi = name, L, body, solo, res, hi
        s.nres = nres or res
        s.budget = (12000, 2400, 420) if solo else (4500, 800, 150)
        s.fins, s.extra, s.sculpt, s.nostrils, s.meta = [], [], None, [], {}
        s.eyes = s.mouth = s.gill = s.preop = None
        s.eyen = ((7, 22), (3, 10), (1, 6)) if solo else ((5, 14), (2, 8), (1, 4))
        s.scale = dict(size=.02, h=.5, k=.5)
        s.dens = lambda x: 1 + 1.7 * smoothstep(.1, .22, x)
        s.focus = lambda x: 1 + .30 * smoothstep(.15, .42, x)      # 头部贴图更密
        s.weight = lambda f: 1 + 5 * smoothstep(.16, .3, f.x) + 6 * smoothstep(.38, .47, f.x)
        s.soft = None      # 可选：g → 每顶点透光度，写进 rig.w

    # -------- 头部部件
    def eye(s, x, y, r, tilt=.35, fwd=0., up=0., out=.80, sink=.44, rim=.08, lid=.02, reach=1.75):
        """眼：体侧投影位置、半径；tilt 朝正侧面拉直的比例，out 眼球轴向半径/r，sink 中心埋深/r，lid 眼眶平面高，reach 眼眶影响范围/r。"""
        s.eyes = Bag(x=x, y=y, r=r, tilt=tilt, fwd=fwd, up=up, out=out, sink=sink, rim=rim, lid=lid, reach=reach)

    def jaws(s, corner, lip=(.012, .012), lift=(.004, .004), gap=.003, deep=.02, side=.006, taper=.55, crease=.35):
        """口：corner 口角的 x；lip 上下唇宽；lift 唇隆起；gap 前端张开半宽；deep 前端口腔深，side 口角处缝深。"""
        s.mouth = Bag(x=corner, lip=lip, lift=lift, gap=gap, deep=deep, side=side, taper=taper, crease=crease)

    def gillcover(s, pts, h=.0045, pre=None, ph=.0018):
        """鳃盖后缘折线（从上到下），h 台阶高；pre 前鳃盖骨后缘。"""
        s.gill, s.preop = Bag(pts=pts, h=h), None if pre is None else Bag(pts=pre, h=ph)

    # -------- 场：到眼、口、鳃盖等的距离，顶点和像素共用
    def prepare(s):
        b, e, m = s.b, s.eyes, s.mouth
        p, _ = b.at(e.x, e.y)
        h = 2e-3
        px, _ = b.at(e.x + h, e.y); qx, _ = b.at(e.x - h, e.y)
        py, _ = b.at(e.x, e.y + h * 2); qy, _ = b.at(e.x, e.y - h * 2)
        n = np.cross(px - qx, py - qy)
        n /= np.linalg.norm(n)
        a = n * (1 - e.tilt) + np.array([e.fwd, e.up, 1.]) * e.tilt
        e.a = a / np.linalg.norm(a)
        f = np.array([1., 0, 0]) - e.a * e.a[0]
        e.f = f / np.linalg.norm(f)
        e.u = np.cross(e.a, e.f)
        e.p = p
        xs = m.x + (b.nose - m.x) * np.sin(np.linspace(0, 1, 160) * math.pi / 2)
        P, *_ = b.rows(xs, [b.vm])
        m.line, m.mu = P[:, 0], (xs - m.x) / (b.nose - m.x)
        m.tree = cKDTree(np.concatenate([m.line, m.line * [1, 1, -1]]))

    def fields(s, P, v, N=None):
        f = Bag(P=P, x=P[:, 0], y=P[:, 1], z=P[:, 2], v=v, sg=np.where(P[:, 2] >= 0, 1., -1.))
        if N is not None:
            f.N = N
        e, m = s.eyes, s.mouth
        d = P * np.stack([np.ones(len(P)), np.ones(len(P)), f.sg], 1) - e.p
        f.ex, f.ey = d @ e.f / e.r, d @ e.u / e.r
        f.de = np.hypot(f.ex, f.ey) + 9 * (np.abs(d @ e.a) > 3.2 * e.r)
        f.dm, i = m.tree.query(P, workers=4)
        i = i % len(m.mu)
        f.mu, f.up, f.slit = m.mu[i], v < s.b.vm, m.line[i] * np.stack([np.ones(len(P)), np.ones(len(P)), f.sg], 1)
        if s.gill:
            f.dg, f.tg = polyline(f.x, f.y, s.gill.pts)
        if s.preop:
            f.dp, f.tp = polyline(f.x, f.y, s.preop.pts)
        return f

    def relief(s, f):
        """头部雕刻：返回新位置。先沿法线起伏，再把口裂收进口腔，最后眼眶贴平眼平面。"""
        e, m = s.eyes, s.mouth
        h = np.zeros(len(f.x))
        if s.preop:
            fade = smoothstep(0, .15, f.tp) * smoothstep(1, .85, f.tp)
            h += s.preop.h * fade * (smoothstep(-.003, .003, f.dp) * np.exp(-np.clip(f.dp, 0, None) / .02) - .5 * bell(f.dp + .005, .006))
        if s.gill:
            fade = smoothstep(0, .14, f.tg) * smoothstep(1, .88, f.tg)
            h += s.gill.h * fade * (smoothstep(-.0028, .0028, f.dg) * np.exp(-np.clip(f.dg, 0, None) / .045) - .35 * bell(f.dg + .006, .006))
        if s.sculpt:
            h += s.sculpt(f)
        w = np.where(f.up, m.lip[0], m.lip[1]) * mix(m.taper, 1, f.mu)
        l = np.where(f.up, m.lift[0], m.lift[1]) * mix(m.taper, 1, f.mu)
        t = f.dm / w
        h += l * np.where(t < 1, np.sin(np.clip(t, 0, 1) ** .75 * math.pi) ** .8, 0) - l * m.crease * bell(t - 1.12, .2)
        P = f.P + f.N * h[:, None]
        b = s.b
        P[:, 0] += b.jaw * ~f.up * smoothstep(.001, .010, f.dm) * smoothstep(b.nose - b.capw - .06, b.nose - b.capw * .5, f.x)
        # 口裂：缝两侧的点并到缝内侧的一条线上，前端向后、口角向中线
        k = f.mu ** 1.5
        inner = f.slit + np.stack([-m.deep * k, 0 * k, -f.sg * m.side * (1 - k)], 1)
        inner[:, 2] = f.sg * np.maximum(np.abs(inner[:, 2]) - .15 * np.abs(f.slit[:, 2]), 0)
        g = mix(.0012, m.gap, smoothstep(.05, .8, f.mu))
        P = mix(P, inner, .96 * smoothstep(2.0, .45, f.dm / g)[:, None])
        # 眼眶：周围皮肤抬到同一平面，眼球底下挖空
        q = f.de
        ax = ((P * np.stack([np.ones(len(q)), np.ones(len(q)), f.sg], 1) - e.p) @ e.a) / e.r
        A = e.a * np.stack([np.ones(len(q)), np.ones(len(q)), f.sg], 1)
        to = e.lid + e.rim * bell(q - 1.04, .16) - .4 * e.rim * bell(q - 1.40, .16)
        to = np.where(q < .98, mix(-.95, to, smoothstep(.78, .96, q)), to)
        k = smoothstep(e.reach, 1.12, q)
        return P + A * ((to - ax) * k * e.r)[:, None]

    # -------- 装配
    def build(s):
        t0 = time.time()
        s.prepare()
        b = s.hiB = s.b.build(*s.hi, s.dens)
        N0 = Geo(b.v, b.f).normals()
        f = s.fields(b.v, b.pv, N0)
        b.P0 = b.v
        b.v = s.relief(f)
        b.n = Geo(b.v, b.f).normals()
        for q in (N0, b.n):
            q[np.linalg.norm(q, axis=1) < .5] = [-1., 0, 0]
        b.n0 = N0
        sm = N0 * .6 + b.n * .4
        b.n1 = sm / np.linalg.norm(sm, axis=1, keepdims=True)
        for q in s.fins:
            if q.part == 1:
                q.seat(s.b)
            q.d = q.dense()
        out = lambda S, W: np.concatenate([W[0], W[1:, -1], W[-1, ::-1][1:], W[::-1, 0][1:]])
        s.uvfn, edge = s.b.skinmap(s.focus)
        b.uv = s.uvfn(b.x, b.pv)
        isl = [(edge, 1.), (edge, 1.)] + [(out(q.d[0], q.d[5]), q.dens) for q in s.fins]
        er = s.eyes.r
        s.eyebox = np.array([[0, 0], [tau * er * .8, 0], [tau * er * .8, er * 1.7], [0, er * 1.7]])
        isl.append((s.eyebox, 1.5 if s.solo else 1.3))
        s.place, S = pack(isl, s.res)
        s.uvmap = [(lambda p, c=c: (_spin(np.asarray(p, float), c[0]) * c[1] + c[2]) / s.res) for c in s.place]
        nf = [sum(q.mesh(k, s.uvmap[2 + i]).tris * (2 if q.part in (1, 6) else 1) for i, q in enumerate(s.fins)) for k in range(3)]
        ne = [2 * s.eyeball(k).tris + sum(x(k).tris for x in s.extra) for k in range(3)]
        want = np.array([max(s.budget[k] - nf[k] - ne[k], 40) for k in range(3)])
        wt = s.weight(f) * np.where(f.de < .8, .02, 1.) * np.where(f.dm < .001, .3, 1.)
        r = _collapse(b.v, b.n, b.f, b.side, b.seam, wt, want[:2], 2e-5, 6e-3)
        s.low = [(b, q[:, :3], b.side[q[:, 3]]) for q in r]
        # 最粗一级从没有雕刻的底形减，免得口腔、眼窝的褶皱留下碎面
        c = s.b.build(150, 60, lambda x: 1 + 0 * x)
        c.uv = s.uvfn(c.x, c.pv)
        c.n = c.n1 = c.n0 = Geo(c.v, c.f).normals()
        c.n[np.linalg.norm(c.n, axis=1) < .5] = [-1., 0, 0]
        q = _collapse(c.v, c.n, c.f, c.side, c.seam, 1 + 1.5 * smoothstep(.25, .45, c.x), want[2:], 2e-5, 2e-3)[0]
        s.low.append((c, q[:, :3], c.side[q[:, 3]]))
        print(f'{s.name}: 高模 {len(b.f)}，身体 {[len(q[1]) for q in s.low]}，鳍 {nf}，眼 {ne}，每 L {S:.0f} 像素，{time.time() - t0:.1f}s')
        return s

    def bodymesh(s, k):
        b, f, sd = s.low[k]
        used, inv = np.unique(f, return_inverse=True)
        f2 = inv.reshape(-1, 3)
        uv = np.stack([s.uvmap[0](b.uv), s.uvmap[1](b.uv)])
        rig = np.zeros((len(used), 4))
        rig[:, 0] = np.clip(.5 - b.v[used, 0], 0, 1)
        nor = (b.n, b.n1, b.n0)[k][used]
        return NGeo(b.v[used], f2, uv[sd[:, None], f], rig, 0, nor)

    def eyeball(s, k, side=1):
        e = s.eyes
        nk, na = s.eyen[k]
        a = np.arange(na) / na * tau
        K = np.linspace(0, 1, nk + 1) ** .9 * math.radians(84 if k < 2 else 66)
        c = lambda K: np.cos(K) * e.out + .07 * np.exp(-(K / .62) ** 4)      # 角膜微凸
        ring = lambda K, a: e.r * (np.sin(K)[..., None] * (np.cos(a)[..., None] * e.f + np.sin(a)[..., None] * e.u) + (c(K) - e.sink)[..., None] * e.a) + e.p
        v = np.concatenate([ring(np.zeros(1), np.zeros(1)), ring(np.repeat(K[1:], na), np.tile(a, nk))])
        f, t = [], []
        lim = math.radians(84)
        C = lambda i, j: (j / na, K[i] / lim)
        id_ = lambda i, j: 0 if i == 0 else 1 + (i - 1) * na + j % na
        for i in range(nk):
            for j in range(na):
                if i > 0:
                    f.append((id_(i, j), id_(i + 1, j), id_(i, j + 1))); t.append((C(i, j), C(i + 1, j), C(i, j + 1)))
                f.append((id_(i, j + 1) if i else 0, id_(i + 1, j), id_(i + 1, j + 1))); t.append((C(i, j + 1) if i else (C(0, j + .5)), C(i + 1, j), C(i + 1, j + 1)))
        f, t = np.array(f), np.array(t, float)
        dK = np.stack([np.zeros(len(v)), np.zeros(len(v))], 1)
        g = Geo(v, f)
        n = g.normals()
        if (n * (v - (e.p - e.a * e.r))).sum() < 0:
            f, t, n = f[:, ::-1], t[:, ::-1], -n
        if k > 0:
            q = v - (e.p - e.a * e.r * .9)
            n = q / np.linalg.norm(q, axis=1, keepdims=True)
        w = s.eyebox[2]
        uv = s.uvmap[-1](t * w)
        rig = np.zeros((len(v), 4))
        rig[:, 0], rig[:, 2] = .5 - e.x, 9 / 255
        g = NGeo(v, f, uv, rig, 2, n)
        if side < 0:
            g.v, g.n, g.f, g.uv = g.v * [1, 1, -1], g.n * [1, 1, -1], g.f[:, ::-1], g.uv[:, ::-1]
        return g

    def skin_uv(s, P, side=1):
        """身体外的小零件（颊棘、骨突）借用身上最近一点的贴图。"""
        b = s.hiB
        ok = np.nonzero((b.P0[:, 2] * side > 0) & (b.x > b.x.min() + .02))[0]
        i = ok[cKDTree(b.P0[ok, :2]).query(np.asarray(P)[:, :2])[1]]
        return s.uvmap[0 if side > 0 else 1](b.uv[i])

    def horn(s, pts, radii, n=(7, 4, 0), flat=1.):
        """成对的尖刺：pts=[(x,y,离体表高)…]，radii 逐点半径，n 各级边数（0 表示这级不做）。"""
        def make(k):
            if not n[k]:
                return Geo(np.zeros((0, 3)), np.zeros((0, 3), int))
            out = []
            q = np.array([[x, y, s.b.at(x, y)[0][2] + h] for x, y, h in pts])
            t = np.linspace(0, 1, len(q)); u = np.linspace(0, 1, (9, 4, 3)[k])
            c, r = np.stack([CubicSpline(t, q[:, j])(u) for j in range(3)], 1), np.interp(u, t, radii)
            for sg in (1, -1):
                g = tube(c, r, n[k], cap=True)
                g.v[:, 2] = (g.v[:, 2] - np.interp(-g.v[:, 0], -c[:, 0], c[:, 2])) * flat + np.interp(-g.v[:, 0], -c[:, 0], c[:, 2])
                ok = np.linalg.norm(np.cross(g.v[g.f[:, 1]] - g.v[g.f[:, 0]], g.v[g.f[:, 2]] - g.v[g.f[:, 0]]), axis=1) > 1e-10
                g.f = g.f[ok]
                n_ = Geo(g.v, g.f).normals()
                rig = np.zeros((len(g.v), 4)); rig[:, 0] = np.clip(.5 - g.v[:, 0], 0, 1)
                uv = s.skin_uv(g.v, sg)
                m = NGeo(g.v, g.f, uv[g.f], rig, 0, n_)
                if sg < 0:
                    m.v, m.n, m.f, m.uv = m.v * [1, 1, -1], m.n * [1, 1, -1], m.f[:, ::-1], m.uv[:, ::-1]
                out.append(m)
            return weave(*out)
        s.extra.append(make)

    def lod(s, k):
        gs = [s.bodymesh(k)]
        for i, q in enumerate(s.fins):
            gs.append(q.mesh(k, s.uvmap[2 + i]))
            if q.part in (1, 6):
                gs.append(q.mesh(k, s.uvmap[2 + i], -1))
        gs += [s.eyeball(k), s.eyeball(k, -1)] + [q for q in (x(k) for x in s.extra) if q.tris]
        g = weave(*gs)
        a, q, c = (g.v[g.f[:, j]] for j in range(3))
        ok = np.linalg.norm(np.cross(q - a, c - a), axis=1) > 1e-10
        g.f, g.uv, g.mat = g.f[ok], g.uv[ok], g.mat[ok]
        if s.soft is not None:
            g.rig[:, 3] = s.soft(g)
        g.v = g.v * s.L
        return g

    # -------- 烘焙
    def bake(s, paint_body, paint_fin, paint_eye, bump=1.):
        t0 = time.time()
        b, res = s.hiB, s.res
        V, N, F, UV, A, part = [], [], [], [], [], []
        off = 0
        uv = np.stack([s.uvmap[0](b.uv), s.uvmap[1](b.uv)])
        def add(v, n, f, u, a, k):
            nonlocal off
            V.append(v); N.append(n); F.append(f + off); UV.append(u); A.append(a); part.append(np.full(len(f), k)); off += len(v)
        add(b.v, b.n, b.f, uv[b.side[:, None], b.f], np.concatenate([b.P0, np.stack([b.pv, b.x, b.loc[:, 1], b.girth, b.x * 0], 1)], 1), 0)
        for i, q in enumerate(s.fins):
            S, R, rr, W, P, Wu = q.d
            g = grid(P)
            ds = np.linalg.norm(np.gradient(P, axis=0), axis=-1) / np.maximum(np.abs(np.gradient(S, axis=0)), 1e-9)
            ds = np.minimum(ds, np.percentile(ds, 97) * 1.5)
            ln = np.broadcast_to(np.linalg.norm(P[:, -1:] - P[:, :1], axis=-1), S.shape)
            n = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)).reshape(-1, 3)
            n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
            n *= np.where(n[:, 2:] >= 0, 1, -1)
            add(P.reshape(-1, 3), n, g.f, s.uvmap[2 + i](Wu.reshape(-1, 2))[g.f], np.stack([W[..., 0], W[..., 1], P[..., 2], S, R, rr, ds, ln], -1).reshape(-1, 8), 1 + i)
        w = s.eyebox[2]
        K, a = np.meshgrid(np.linspace(-.06, 1.06, 24), np.linspace(-.03, 1.03, 90), indexing='ij')
        g = grid(np.stack([a * w[0], K * w[1], K * 0], -1))
        add(g.v, np.tile([0, 0, 1.], (len(g.v), 1)), g.f, s.uvmap[-1](g.v[:, :2])[g.f], np.stack([K, a] + [K * 0] * 6, -1).reshape(-1, 8), 99)
        V, N, F, UV, A, part = (np.concatenate(q) for q in (V, N, F, UV, A, part))
        tri, bary = np.full((res, res), -1, np.int64), np.zeros((res, res, 3))
        _raster(UV.astype(float), res, tri, bary)
        hit = tri != -1
        t = np.where(tri[hit] < -1, -2 - tri[hit], tri[hit])
        w = bary[hit]
        lerp = lambda q: np.einsum('kij,ki->kj', q[F[t]], w)
        P, Nh, A = lerp(V), lerp(N), lerp(A)
        Nh /= np.maximum(np.linalg.norm(Nh, axis=1, keepdims=True), 1e-9)
        part = part[t]
        s.texel = dict(hit=hit, part=part)
        col, rough, hgt = np.zeros((len(P), 3)), np.full(len(P), .5), np.zeros(len(P))
        # 身体
        m = part == 0
        f = s.fields(A[m, :3], A[m, 3], Nh[m])
        f.px, f.w, f.girth = A[m, 4], A[m, 5], A[m, 6]
        s.lattice(f)
        col[m], rough[m], hgt[m] = paint_body(f)
        for i, q in enumerate(s.fins):
            m = part == 1 + i
            g = Bag(name=q.name, fin=q, x=A[m, 0], y=A[m, 1], z=A[m, 2], s=A[m, 3], e=A[m, 4], r=A[m, 5], ds=A[m, 6], len=A[m, 7], P=np.stack([A[m, 0], A[m, 1], A[m, 2] + (0 if q.frame is None else .3 + i)], 1))
            s.rays(g)
            col[m], rough[m], hgt[m] = paint_fin(g)
        m = part == 99
        k, a = np.clip(A[m, 0], 0, 1), A[m, 1] * tau
        rho = np.sin(k * math.radians(84))
        g = Bag(k=k, a=a, r=rho, x=rho * np.cos(a), y=rho * np.sin(a), P=np.stack([rho * np.cos(a), rho * np.sin(a), k * 0], 1))
        col[m], rough[m], hgt[m] = paint_eye(g)
        full = lambda q, fill=0.: (lambda o: (o.__setitem__(hit, q), o)[1])(np.full((res, res) + q.shape[1:], fill, float))
        near = tuple(ndi.distance_transform_edt(~hit, return_distances=False, return_indices=True))
        # 高低模法线差 + 细节起伏 → 切线空间法线
        g0 = s.bodymesh(0)
        tr, ba = np.full((res, res), -1, np.int64), np.zeros((res, res, 3))
        _raster(g0.uv.astype(float), res, tr, ba)
        Nl = full(Nh)
        q = (tr >= 0) & hit
        q[hit] &= part == 0
        n = np.einsum('kij,ki->kj', g0.n[g0.f[tr[q]]], ba[q])
        Nl[q] = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        Pi, Hi, Id = full(P), full(hgt), full(part.astype(float), -1.)
        T, sl = [], []
        for ax in (1, 0):
            fw, bw = np.roll(Id, -1, ax) == Id, np.roll(Id, 1, ax) == Id
            dp = np.where(fw[..., None], np.roll(Pi, -1, ax), Pi) - np.where(bw[..., None], np.roll(Pi, 1, ax), Pi)
            dh = np.where(fw, np.roll(Hi, -1, ax), Hi) - np.where(bw, np.roll(Hi, 1, ax), Hi)
            l = np.linalg.norm(dp, axis=-1)
            med = np.median(l[hit])
            T.append(dp / np.maximum(l, 1e-12)[..., None])
            sl.append(np.where(l > med * .05, dh / np.maximum(l, 1e-12), 0) * bump)
        Ns = full(Nh)
        orth = lambda T, N: (lambda q: q / np.maximum(np.linalg.norm(q, axis=-1, keepdims=True), 1e-9))(T - (T * N).sum(-1, keepdims=True) * N)
        Tn, Bn = orth(T[0], Ns), orth(T[1], Ns)
        Nt = Ns - Tn * np.clip(sl[0], -1.5, 1.5)[..., None] - Bn * np.clip(sl[1], -1.5, 1.5)[..., None]
        Nt /= np.maximum(np.linalg.norm(Nt, axis=-1, keepdims=True), 1e-9)
        Tl, Bl = orth(T[0], Nl), orth(T[1], Nl)
        nm = np.stack([(Nt * Tl).sum(-1), (Nt * Bl).sum(-1), np.maximum((Nt * Nl).sum(-1), .25)], -1)
        eye = full((part == 99).astype(float)) > .5
        nm[eye] = np.stack([-sl[0][eye], -sl[1][eye], np.ones(eye.sum())], -1)
        nm[~hit] = [0, 0, 1]
        nm /= np.linalg.norm(nm, axis=-1, keepdims=True)
        nm, C, R = nm[near], full(col)[near], full(rough)[near]
        if s.nres < res:
            k = res // s.nres
            nm = nm.reshape(s.nres, k, s.nres, k, 3).mean((1, 3))
            nm /= np.linalg.norm(nm, axis=-1, keepdims=True)
        rr = 256 if res <= 512 else 512
        R = R.reshape(rr, res // rr, rr, res // rr).mean((1, 3))
        u8 = lambda a: (np.clip(a[::-1], 0, 1) * 255 + .5).astype(np.uint8)
        print(f'  烘焙 {time.time() - t0:.1f}s，像素利用 {hit.mean():.2f}')
        s.tex = dict(color=u8(srgb(C)), normal=u8(nm * .5 + .5), rough=u8(R))
        return s.tex

    def lattice(s, f):
        """鳞格坐标：a 向尾、b 向背，单位为一片鳞；行数随体高部分收敛。"""
        o, c = s.scale, s.hiB
        g = np.interp(c.rowx, c.rowx, s.b.girth(c.rowx))
        m = (g.max() / np.maximum(g, .02)) ** o['k']
        a = np.r_[0, np.cumsum(np.diff(c.rowu) * (m[1:] + m[:-1]) / 2)]
        warp = o.get('warp', .006)
        n1, n2 = warp * noise(f.P + [0, 0, 7.], .16, 71), warp * noise(f.P + [0, 9., 0], .16, 72)
        f.a, f.b = -(np.interp(f.px, c.rowx, a) + n1) / o['size'], (f.w * np.interp(f.px, c.rowx, m) + n2) / o['size']
        return f

    def rays(s, g):
        """鳍条遮罩：g.spine 硬棘、g.ray 软条（末端分叉）、g.joint 分节。"""
        q, d = g.fin, np.maximum(g.ds, 1e-6)
        g.spine = g.ray = np.zeros(len(g.s))
        if len(q.sp):
            k = np.clip(np.searchsorted(q.sp, g.s), 1, max(len(q.sp) - 1, 1)) if len(q.sp) > 1 else np.zeros(len(g.s), int)
            a = np.abs(g.s - q.sp[k]) if len(q.sp) == 1 else np.minimum(np.abs(g.s - q.sp[k]), np.abs(g.s - q.sp[k - 1]))
            g.spine = bell(a * d, q.th * mix(.62, .22, g.r) + .0004)
        if len(q.sr) > 1:
            k = np.clip(np.searchsorted(q.sr, g.s), 1, len(q.sr) - 1)
            k = np.where(np.abs(g.s - q.sr[k]) < np.abs(g.s - q.sr[k - 1]), k, k - 1)
            D = np.gradient(q.sr)[k]
            u = np.abs(g.s - q.sr[k]) / D
            j1 = .25 * smoothstep(q.split[0], 1.05, g.r)
            j2 = .12 * smoothstep(q.split[1], 1.1, g.r)
            u = np.abs(np.abs(u - j1) - j2)
            w = np.maximum(q.th * mix(.42, .14, g.r), .0004)
            out = (g.s > q.sr[0] - D * .5) & (g.s < q.sr[-1] + D * .5)
            g.ray = np.maximum(bell(u * D * d, w), .35 * bell(u, .2) * smoothstep(1.2, .3, w / np.maximum(D * d * .3, 1e-9))) * out
            g.rayid = k
        g.any = np.maximum(g.spine, g.ray)
        g.joint = .5 + .5 * np.cos(g.r * g.len / .0042 * tau)
        return g

    # -------- 通用上色收尾
    def skin(s, f, c, sc=None, seed=3, edge=.16, vary=.08, lift=.0010, bare=(.40, .47), head=.45, nose=(), line=None, lip=None, gape='#2a1b1a', gill=.6, belly=.14, grain=.00035, rough=.42, socket=.5, liprough=-.05, linek=1.):
        """鳞、侧线、鳃缝、眼眶、口腔、鼻孔、腹面。返回 颜色, 粗糙度, 起伏。sc 传入已算好的鳞。"""
        x, y, P = f.x, f.y, f.P
        sc = scales(f.a, f.b, seed=seed) if sc is None else sc
        inhead = smoothstep(-.004, .010, f.dg) if s.gill else 0 * x
        k = smoothstep(bare[1], bare[0], x) * smoothstep(1.25, 1.9, f.de) * mix(1, head, inhead) * (.35 + .65 * smoothstep(0, .05, np.minimum(f.v, 1 - f.v)))
        e = smoothstep(.20, .02, sc.e)
        c = lum(c, 1 + k * (vary * (sc.id - .5) * 2 - edge * e + .05 * sc.u))
        h = k * lift * smoothstep(0, .2, sc.e) * (.45 + .55 * np.clip(sc.u, -.2, 1))
        if line is not None:
            d = y - line(x)
            t = bell(d, .0022) * (1 - inhead) * smoothstep(s.b.tail, s.b.tail + .03, x) * (.4 + .6 * (np.sin(f.a * tau) > -.4))
            h, c = h + .0009 * linek * t, lum(c, 1 - .20 * linek * t)
        li = smoothstep(1.35, .95, f.dm / np.where(f.up, s.mouth.lip[0], s.mouth.lip[1]) / mix(s.mouth.taper, 1, f.mu)) * smoothstep(-.1, .06, f.mu)
        if lip is not None:
            c = over(c, lip[0], lip[1] * li)
        for a, q, r in nose:
            d = np.hypot(x - a, (y - q) * 1.25) / r
            c = over(c, '#15161a', .75 * smoothstep(.90, .40, d))
            h += .14 * r * bell(d - 1.3, .35) - .40 * r * smoothstep(1., .35, d)
        g = mix(.0012, s.mouth.gap, smoothstep(.05, .8, f.mu))
        c = over(c, gape, smoothstep(1.7, .7, f.dm / g))
        if s.gill:
            c = lum(c, 1 - gill * bell(f.dg + .0024, .0030) * smoothstep(0, .1, f.tg) * smoothstep(1, .9, f.tg))
        if s.preop:
            c = lum(c, 1 - .4 * gill * bell(f.dp + .0025, .0030) * smoothstep(0, .1, f.tp) * smoothstep(1, .8, f.tp))
        c = lum(c, 1 - socket * bell(f.de - 1., .10))
        c = lum(c, 1 - belly * smoothstep(-.3, -1, f.N[:, 1]))
        h += grain * (noise(P, .006, 21) * smoothstep(.34, .44, x) + fbm(P, .02, 22, 3))
        return c, rough + .06 * e * k + liprough * li, h

    def web(s, g, c, dark=.84, light=.28, spine=None, sk=.4, seg=.12, root=.3, skinc=None, rough=.46, relief=1.):
        """鳍膜收尾：膜暗条亮、分节、鳍根阴影；skinc=(颜色,范围) 让鳍根接上体色。"""
        if skinc is not None:
            c = over(c, skinc[0], smoothstep(skinc[1] * 1.6, skinc[1] * .4, g.r))
        c = lum(c, (dark + light * g.any) * (1 - root * smoothstep(.12, 0, g.r)))
        c = lum(c, 1 - seg * smoothstep(.7, 1, g.joint) * g.ray * smoothstep(.12, .25, g.r))
        if spine is not None:
            c = over(c, spine, sk * g.spine)
        h = .30 * g.fin.th * g.spine + .22 * g.fin.th * g.ray * (1 - .15 * g.joint) + .00022 * noise(g.P, .012, 35)
        return c, rough, h * relief

    # -------- 出口
    def run(s, paint_body, paint_fin, paint_eye, views=None, bump=1., **meta):
        if 'quick' in ARGS:
            s.res = s.nres = min(s.res, 512)
        s.build()
        if 'clay' in ARGS:
            tex = None
        else:
            tex = s.bake(paint_body, paint_fin, paint_eye, bump)
        s.lods = [s.lod(k) for k in range(3)]
        for g in s.lods:
            check(g)
        e = s.eyes
        meta = dict(rig='fish', length=s.L, eye=[round(float(c) * s.L, 5) for c in (*e.p, e.r)], **s.meta, **meta)
        J = {}
        for q in s.fins:
            if q.part == 0:
                continue
            r0 = q.lift(q.plane(np.array([.0, .5, 1.]), np.zeros(3))[0], np.array([.0, .5, 1.]), np.zeros(3)).mean(0)
            if q.part == 1:
                J['1'], J['2'] = r0 * s.L, r0 * [1, 1, -1] * s.L
            else:
                J.setdefault(str(q.part), r0 * s.L)
        meta['joints'] = {k: [round(float(c), 5) for c in v] for k, v in J.items()}
        if 'quick' not in ARGS and 'clay' not in ARGS:
            export(s.name, s.lods, tex, **meta)
        if 'nopv' not in ARGS:
            g = s.lods[1 if 'l1' in ARGS else 2 if 'l2' in ARGS else 0]
            (shoot if 'cycles' in ARGS else glance)(s.name + ('_clay' if tex is None else ''), g, tex, views or VIEWS, s.L)
        return s


def iris(g, inner, outer, ring=None, limb='#070a14', pupil=.50, notch=.035, top=.25, streak=.20, glow=.8, rim=None, edge=(1.12, 1.45)):
    """眼：inner→outer 虹膜渐变，ring 瞳孔外亮环，rim 外圈色，limb 外缘暗边。瞳孔略向前尖。"""
    r, a = g.r, g.a
    fib = noise(np.stack([np.cos(a) * 9, np.sin(a) * 9, r * 3], 1), 1., 41)
    q = np.hypot(g.x - .03, g.y) / (pupil + notch * np.cos(a))
    c = mix(rgb(inner), rgb(outer), smoothstep(*edge, q + .06 * fib)[:, None])
    c = lum(c, 1 + streak * fib)
    if ring:
        c = over(c, ring, glow * bell(q - 1.10, .07))
    if rim:
        c = over(c, rim, .55 * bell(r - .84, .05))
    c = over(c, limb, smoothstep(.86, .95, r))
    c = lum(c, 1 - top * smoothstep(.1, .9, g.y))
    c = over(c, '#040507', smoothstep(1.04, .96, q))
    return c, .07, np.zeros(len(r))


def silver(f, c, sc, amt=1., seed=60, streak=.10, tint=.30, plate=.12):
    """镜面银鳞：每片鳞朝向略不同而明暗不一，沿鳞列连成横向亮纹，再叠一层很淡的粉紫、青绿虹彩。amt 为作用范围。"""
    P, amt = f.P, np.broadcast_to(np.asarray(amt, float), f.x.shape)
    q = P * [.16, 1, 1]
    s1, s2 = noise(q, .0075, seed), noise(q, .022, seed + 1)
    h1, h2 = noise(P * [.45, 1, 1], .070, seed + 2), noise(P * [.45, 1, 1], .045, seed + 3)
    c = lum(c, 1 + amt * (plate * 2 * (sc.id - .5) * smoothstep(0, .3, sc.e) + streak * (.6 * s1 + .8 * s2)))
    c = over(c, c * np.array([1.05, .93, 1.04]), tint * amt * smoothstep(.05, .7, h1))
    return over(c, c * np.array([.90, 1.03, 1.02]), tint * amt * smoothstep(.05, .7, h2))


def along(body, x0, x1, prof, up=True, inset=.010):
    """背、臀鳍：鳍基从 x0 到 x1 贴着背（腹）缘；prof=[(s,后倾量,高)…] 给出缘线。返回 root, tip。"""
    e = body.top if up else body.bot
    sg = 1 if up else -1
    X = lambda q: x0 + (x1 - x0) * q
    t = np.linspace(0, 1, 15)
    p = np.array(prof, float)
    return [(q, X(q), float(e(X(q))) - sg * inset) for q in t], [(q, X(q) - b, float(e(X(q))) + sg * h) for q, b, h in p]


VIEWS = ((14, 8, .9), (180, 4, .9), (62, 8, 3.2, (.40, .0, 0)), (90, 2, 3.4, (.42, 0, 0)), (0, 84, .9), (215, -22, .9))


def check(g):
    a, b, c = (g.v[g.f[:, k]] for k in range(3))
    n = np.cross(b - a, c - a)
    ar = np.linalg.norm(n, axis=1)
    bad = int((~np.isfinite(g.v)).sum() + (~np.isfinite(g.n)).sum() + (~np.isfinite(g.uv)).sum())
    flip = ((n * g.n[g.f].mean(1)).sum(1) < 0)
    out = float((g.uv < 0).any() or (g.uv > 1).any())
    print(f'  检查：{g.tris} 面，坏值 {bad}，零面积 {int((ar < 1e-10 * np.ptp(g.v[:, 0]) ** 2).sum())}，与法线相反 {int(flip.sum())}（面积 {ar[flip].sum() / ar.sum():.4f}），UV 越界 {out:.0f}，rig {np.round(g.rig.min(0), 3)}~{np.round(g.rig.max(0), 3)}')


def shoot(name, g, tex, views, L, size=640, tint=None):
    """views 里的看点用体长单位。"""
    v = [(q[0], q[1], q[2], tuple(c * L for c in q[3])) if len(q) > 3 else q for q in views]
    preview(name, g, tex, tint=tint, views=v, size=size)


# ------------------------------------------------------------------ 快速看图：CPU 光栅化，不占显卡；切线按 three.js 的导数法还原，背面剔除
@numba.njit(fastmath=True, cache=True)
def _zbuf(S, F, w, h):
    zb, ti, ba = np.zeros((h, w)), np.full((h, w), -1), np.zeros((h, w, 2))
    for f in range(F.shape[0]):
        a, b, c = S[F[f, 0]], S[F[f, 1]], S[F[f, 2]]
        ar = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if ar <= 1e-12 or a[2] <= 0 or b[2] <= 0 or c[2] <= 0:
            continue
        x0, x1 = max(0, int(np.ceil(min(a[0], b[0], c[0]) - .5))), min(w - 1, int(np.floor(max(a[0], b[0], c[0]) - .5)))
        y0, y1 = max(0, int(np.ceil(min(a[1], b[1], c[1]) - .5))), min(h - 1, int(np.floor(max(a[1], b[1], c[1]) - .5)))
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                px, py = x + .5, y + .5
                u = ((b[0] - px) * (c[1] - py) - (c[0] - px) * (b[1] - py)) / ar
                v = ((c[0] - px) * (a[1] - py) - (a[0] - px) * (c[1] - py)) / ar
                q = 1 - u - v
                if u < 0 or v < 0 or q < 0:
                    continue
                z = u * a[2] + v * b[2] + q * c[2]
                if z > zb[y, x]:
                    zb[y, x], ti[y, x] = z, f
                    ba[y, x, 0], ba[y, x, 1] = u * a[2] / z, v * b[2] / z
    return zb, ti, ba


@numba.njit(parallel=True, fastmath=True, cache=True)
def _tap(T, uv):
    h, w, k = T.shape
    out = np.empty((uv.shape[0], k), np.float32)
    for i in numba.prange(uv.shape[0]):
        x, y = min(max(uv[i, 0] * w - .5, 0.), w - 1.001), min(max((1 - uv[i, 1]) * h - .5, 0.), h - 1.001)
        a, b = int(x), int(y)
        fx, fy = x - a, y - b
        for j in range(k):
            out[i, j] = (T[b, a, j] * (1 - fx) + T[b, a + 1, j] * fx) * (1 - fy) + (T[b + 1, a, j] * (1 - fx) + T[b + 1, a + 1, j] * fx) * fy
    return out


def _view(P, at, az, el, dist):
    a, e = math.radians(az), math.radians(el)
    d = np.array([math.cos(e) * math.sin(a), math.sin(e), math.cos(e) * math.cos(a)])
    r = np.cross([0, 1, 0], d); r = r / max(np.linalg.norm(r), 1e-9) if abs(d[1]) < .9999 else np.array([1., 0, 0])
    q = P - at
    return np.stack([q @ r, q @ np.cross(d, r), dist - q @ d], 1), d


def glance(name, g, tex, views, L, size=600, ss=2, bg='#2a5568', tint=None):
    """views 同 preview（看点用体长单位）。"""
    lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    mips = None
    if tex is not None:
        T = np.concatenate([lin(np.asarray(tex['color']) / 255.), np.array(Image.fromarray(np.asarray(tex['normal'])).resize(np.asarray(tex['color']).shape[1::-1], 2)) / 127.5 - 1,
                            np.array(Image.fromarray(np.asarray(tex['rough'])).resize(np.asarray(tex['color']).shape[1::-1], 2))[..., None] / 255.], -1).astype(np.float32)
        mips = [T]
        while mips[-1].shape[0] > 32:
            q = mips[-1]
            mips.append(q.reshape(q.shape[0] // 2, 2, -1, 2, 7).mean((1, 3)))
    lo, hi = g.v.min(0), g.v.max(0)
    ctr, rad = (lo + hi) / 2, np.linalg.norm(hi - lo) / 2
    n0, W = g.normals(), size * ss
    key = np.array([-.4, 1., .5]); key /= np.linalg.norm(key)
    # 影子图
    sv, _ = _view(g.v, ctr, math.degrees(math.atan2(key[0], key[2])), math.degrees(math.asin(key[1])), rad * 3)
    sm = np.stack([(sv[:, 0] / rad * .5 + .5) * 1024, (sv[:, 1] / rad * .5 + .5) * 1024, 1 / sv[:, 2]], 1)
    zs, _, _ = _zbuf(sm, np.concatenate([g.f, g.f[:, ::-1]]), 1024, 1024)
    e1, e2 = g.v[g.f[:, 1]] - g.v[g.f[:, 0]], g.v[g.f[:, 2]] - g.v[g.f[:, 0]]
    d1, d2 = g.uv[:, 1] - g.uv[:, 0], g.uv[:, 2] - g.uv[:, 0]
    fn = np.cross(e1, e2)
    dt = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    dt = np.where(np.abs(dt) < 1e-14, 1e-14, dt)
    inv = np.stack([np.cross(e2, fn), np.cross(fn, e1)], 1) / np.maximum((fn ** 2).sum(1), 1e-30)[:, None, None]      # 世界 → 重心坐标梯度
    Gu = inv[:, 0] * d1[:, :1] + inv[:, 1] * d2[:, :1]
    Gv = inv[:, 0] * d1[:, 1:] + inv[:, 1] * d2[:, 1:]
    shots = []
    for q in views:
        at = np.array(q[3], float) * L if len(q) > 3 else ctr
        dist = rad * max(2.75 / (q[2] if len(q) > 2 else 1), .3)
        c, d = _view(g.v, at, q[0], q[1], dist)
        f = W / 2 / math.tan(math.atan(18 / 60))
        S = np.stack([W / 2 + c[:, 0] * f / np.maximum(c[:, 2], 1e-9), W / 2 + c[:, 1] * f / np.maximum(c[:, 2], 1e-9), np.where(c[:, 2] > rad * .01, 1 / np.maximum(c[:, 2], 1e-9), -1)], 1)
        zb, ti, ba = _zbuf(S, g.f, W, W)
        img = np.tile(rgb(bg), (W, W, 1))
        m = ti >= 0
        t, u, v = ti[m], ba[m][:, 0], ba[m][:, 1]
        w = np.stack([u, v, 1 - u - v], 1)
        lerp = lambda a: np.einsum('kij,ki->kj', a[g.f[t]], w)
        P, N = lerp(g.v), lerp(n0)
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        uv = np.einsum('kij,ki->kj', g.uv[t], w)
        V = at + d * dist - P
        V /= np.linalg.norm(V, axis=1, keepdims=True)
        if mips is not None:
            fp = np.linalg.norm(P - (at + d * dist), axis=1) / f * np.sqrt(np.linalg.norm(Gu[t], axis=1) * np.linalg.norm(Gv[t], axis=1)) * mips[0].shape[0]
            lv = np.clip(np.log2(np.maximum(fp, 1e-6)), 0, len(mips) - 1.001)
            X = np.zeros((len(P), 7), np.float32)
            for k in range(len(mips)):
                o = np.clip(1 - np.abs(lv - k), 0, 1)
                j = o > 0
                if j.any():
                    X[j] += _tap(mips[k], uv[j]) * o[j][:, None]
            A, nm, R = X[:, :3], X[:, 3:6], np.clip(X[:, 6], .05, 1)
            Tn, Bn = Gu[t] - (Gu[t] * N).sum(1, keepdims=True) * N, Gv[t] - (Gv[t] * N).sum(1, keepdims=True) * N
            sc = 1 / np.sqrt(np.maximum(np.maximum((Tn ** 2).sum(1), (Bn ** 2).sum(1)), 1e-30))[:, None]
            N = Tn * sc * nm[:, :1] + Bn * sc * nm[:, 1:2] + N * nm[:, 2:3]
            N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        else:
            A, R = np.full((len(P), 3), .6) if tint is None else lerp(tint[:, :3]), np.full(len(P), .5)
        sp = _view(P + lerp(n0) * rad * .004, ctr, math.degrees(math.atan2(key[0], key[2])), math.degrees(math.asin(key[1])), rad * 3)[0]
        ix, iy = (np.clip((sp[:, k] / rad * .5 + .5) * 1024, 0, 1023).astype(int) for k in (0, 1))
        lit = np.zeros(len(P))
        for ox, oy in ((0, 0), (1, 0), (0, 1), (-1, 0), (0, -1)):
            lit += (1 / sp[:, 2] >= zs[np.clip(iy + oy, 0, 1023), np.clip(ix + ox, 0, 1023)] * .994) / 5
        out = np.zeros((len(P), 3))
        for l, col, sh in ((key, (2.0, 1.94, 1.8), lit), (np.array([.75, .2, -.6]), (.55, .72, .85), 1), (np.array([.5, .1, .85]), (.55, .60, .62), 1)):
            l = l / np.linalg.norm(l)
            H = l + V; H /= np.linalg.norm(H, axis=1, keepdims=True)
            nl, nh, nv, vh = (np.clip(q_, 0, 1) for q_ in (N @ l, (N * H).sum(1), (N * V).sum(1), (V * H).sum(1)))
            a2 = R ** 4
            D = a2 / np.maximum((nh ** 2 * (a2 - 1) + 1) ** 2, 1e-6) / math.pi
            k_ = (R + 1) ** 2 / 8
            spec = D * (.04 + .96 * (1 - vh) ** 5) / (4 * (nl * (1 - k_) + k_) * (nv * (1 - k_) + k_))
            out += (A / math.pi + spec[:, None]) * np.array(col) * math.pi * .5 * (nl * sh)[:, None]
        sky = mix(np.array([.10, .16, .20]), np.array([.42, .60, .68]), (N[:, 1:2] * .5 + .5))
        r = 2 * (N * V).sum(1, keepdims=True) * N - V
        env = mix(np.array([.05, .10, .13]), np.array([.55, .75, .85]), smoothstep(-.4, .9, r[:, 1:2]))
        fr = .04 + (1 - R) ** 2 * (1 - np.clip((N * V).sum(1), 0, 1)) ** 5
        img[m] = out + A * sky * .8 + env * (fr * (1 - .7 * R))[:, None]
        img = img.reshape(size, ss, size, ss, 3).mean((1, 3))[::-1]
        shots.append(Image.fromarray((srgb(img) * 255 + .5).astype(np.uint8)))
    cols = 3 if len(shots) > 4 else 2 if len(shots) > 1 else 1
    sheet = Image.new('RGB', (size * cols, size * ((len(shots) + cols - 1) // cols)))
    for i, q in enumerate(shots):
        sheet.paste(q, (size * (i % cols), size * (i // cols)))
    PREVIEW.mkdir(parents=True, exist_ok=True)
    sheet.save(PREVIEW / f'{name}.png')
    print('快览', PREVIEW / f'{name}.png')


def load(name, k=0):
    """读回导出的文件，确认游戏看到的就是这样。"""
    d = json.loads((MODELS / f'{name}.json').read_text(encoding='utf8'))
    raw, r = (MODELS / f'{name}.bin').read_bytes(), d['lods'][k]
    get = lambda key, t, w: np.frombuffer(raw, t, r['nv'] * w, r['at'][key]).reshape(-1, w)
    v = get('pos', '<u2', 4)[:, :3] / 65535 * d['span'] + d['lo']
    n = get('nor', 'i1', 4)[:, :3] / 127.
    uv = get('uv', '<u2', 2) / 65535
    rig = get('rig', 'u1', 4) / 255
    f = np.frombuffer(raw, '<u4' if r['big'] else '<u2', r['ni'], r['at']['idx']).reshape(-1, 3).astype(int)
    g = NGeo(v, f, uv[f], rig, 0, n / np.linalg.norm(n, axis=1, keepdims=True))
    tex = {k2: np.asarray(Image.open(MODELS / d['tex'][k1]).convert('RGB' if k1 != 'r' else 'L')) for k1, k2 in (('c', 'color'), ('n', 'normal'), ('r', 'rough'))}
    return g, tex, d


if __name__ == '__main__' and ARGS and ARGS[0] == 'view':
    name, k = ARGS[1], int(ARGS[2]) if len(ARGS) > 2 else 0
    g, tex, d = load(name, k)
    vs = VIEWS if len(ARGS) < 4 else [(lambda q: tuple(q[:3]) + (tuple(q[3:]),) if len(q) > 3 else tuple(q))([float(c) for c in t.split(',')]) for t in ARGS[3].split(';')]
    if 'rig' in ARGS:
        c = g.rig[:, :3] * [1, 1, 25]
        glance(name + '_rig', g, None, vs, d['meta']['length'], tint=np.concatenate([np.clip(c, 0, 1), np.ones((len(c), 1))], 1))
    else:
        (shoot if 'cycles' in ARGS else glance)(name + ('_v' if k == 0 else f'_l{k}'), g, tex, vs, d['meta']['length'])
