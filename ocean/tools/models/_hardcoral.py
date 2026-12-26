"""造礁珊瑚共用件：撒点、珊瑚杯压印、周期噪声、条带枝条、共用贴图的展开、遮蔽换算。只给 coral_* 脚本用。"""
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from seakit import *
from seakit import _outward as outward
from scipy.spatial import cKDTree

import seakit

QUICK = 'quick' in sys.argv     # 只出预览，不导出
NOPREV = 'export' in sys.argv   # 只导出，不渲染


# ------------------------------------------------------------------ 自带法线的网格
class NGeo(Geo):
    """顶点位移做轮廓，法线仍取平滑底面的，凹凸交给法线图。这样三级细节明暗一致。"""
    vn = None

    def normals(self):
        return Geo.normals(self) if self.vn is None else self.vn

    def copy(self):
        g = NGeo(self.v.copy(), self.f.copy(), None if self.uv is None else self.uv.copy(), self.rig.copy(), self.mat.copy())
        g.vn = None if self.vn is None else self.vn.copy()
        return g

    def moved(self, m=None, t=(0, 0, 0), s=1):
        g = self.copy()
        m = np.eye(3) if m is None else np.asarray(m)
        g.v = (g.v * s) @ m.T + np.asarray(t, float)
        if g.vn is not None:
            g.vn = g.vn @ m.T
        return g


def with_normals(g, n):
    h = NGeo(g.v, g.f, g.uv, g.rig, g.mat)
    h.vn = np.asarray(n, float) / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    return h


def join(*geos):
    geos = [g for g in geos if g is not None and len(g.f)]
    g = seakit.join(*geos)
    return with_normals(g, np.concatenate([q.normals() for q in geos])) if any(getattr(q, 'vn', None) is not None for q in geos) else g


_to_object = seakit.to_object
def _to_object_n(g, name='g'):
    o = _to_object(g, name)
    if getattr(g, 'vn', None) is not None:
        o.data.normals_split_custom_set_from_vertices(g.vn.tolist())
    return o
seakit.to_object = _to_object_n


# ------------------------------------------------------------------ 撒点与周期噪声
@numba.njit(cache=True)
def _dart(w, h, lo, hi, seed, tries, wx, wy):
    np.random.seed(seed)
    cs = hi
    nx, ny = max(1, int(np.floor(w / cs))), max(1, int(np.floor(h / cs)))
    cx, cy = w / nx, h / ny
    cell = np.full((ny, nx, 12), -1, np.int64)
    out = np.empty((tries, 3))
    n = 0
    for _ in range(tries):
        x, y, r = np.random.random() * w, np.random.random() * h, lo + (hi - lo) * np.random.random() ** 1.5
        gx, gy = min(int(x / cx), nx - 1), min(int(y / cy), ny - 1)
        ok = True
        for a in range(-1, 2):
            for b in range(-1, 2):
                qx, qy = gx + b, gy + a
                if wx: qx %= nx
                if wy: qy %= ny
                if qx < 0 or qy < 0 or qx >= nx or qy >= ny:
                    continue
                for k in range(12):
                    j = cell[qy, qx, k]
                    if j < 0:
                        break
                    dx, dy = abs(out[j, 0] - x), abs(out[j, 1] - y)
                    if wx: dx = min(dx, w - dx)
                    if wy: dy = min(dy, h - dy)
                    if dx * dx + dy * dy < (.5 * (r + out[j, 2])) ** 2:
                        ok = False
                        break
                if not ok:
                    break
            if not ok:
                break
        if ok:
            for k in range(12):
                if cell[gy, gx, k] < 0:
                    cell[gy, gx, k] = n
                    out[n, 0], out[n, 1], out[n, 2] = x, y, r
                    n += 1
                    break
    return out[:n].copy()


def scatter(w, h, lo, hi, seed=0, wrapx=True, wrapy=False, dense=30):
    """泊松盘撒点，返回 (n,3)：x、y、自身间距。间距在 lo..hi 之间随机，可周期。"""
    return _dart(float(w), float(h), float(lo), float(hi), seed, int(w * h / (lo * lo) * dense) + 50, wrapx, wrapy)


def pnoise(shape, wave, seed=0, octaves=1, aniso=1.):
    """周期噪声图（两方向都无缝），约 -1..1。wave 为特征波长（像素），aniso>1 时沿行方向拉长。"""
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(shape[0])[:, None] * aniso
    fx = np.fft.rfftfreq(shape[1])[None]
    f = np.hypot(fy, fx)
    out = 0
    for o in range(octaves):
        k = 2 ** o / wave
        s = np.fft.irfft2(np.fft.rfft2(rng.standard_normal(shape)) * np.exp(-((f / k - 1) / .55) ** 2) * (f > 0), s=shape)
        out = out + s / s.std() * .5 ** o
    return np.clip(out / out.std() * .42, -1.4, 1.4)


# ------------------------------------------------------------------ 珊瑚杯压印（单位毫米）
@numba.njit(cache=True)
def _cups(H, own, hole, rim, dx, dy, C, wrapx, wrapy):
    ny, nx = H.shape
    for i in range(C.shape[0]):
        cx, cy, r, L, hg, lean = C[i, 0], C[i, 1], C[i, 2], C[i, 3], C[i, 4], C[i, 5]
        x0, x1 = int((cx - r * 1.7) / dx) - 1, int((cx + r * 1.7) / dx) + 1
        y0, y1 = int((cy - L - r) / dy) - 1, int((cy + r * 1.7) / dy) + 1
        for yy in range(y0, y1 + 1):
            py = yy
            if wrapy: py = yy % ny
            if py < 0 or py >= ny:
                continue
            for xx in range(x0, x1 + 1):
                px = xx
                if wrapx: px = xx % nx
                if px < 0 or px >= nx:
                    continue
                y = (yy + .5) * dy - cy
                x = (xx + .5) * dx - cx + lean * y
                t = min(max((y + L) / L, 0.), 1.)
                rad = r * (.72 + .28 * t)
                d = abs(x) if y <= 0 else math.sqrt(x * x + (y / .82) ** 2)
                if y < -L:
                    d = math.sqrt(x * x + (y + L) ** 2)
                q = d / rad
                if q >= 1.25:
                    continue
                body = math.sqrt(max(1 - (q / 1.25) ** 2, 0.))
                h = hg * (.12 + .88 * t ** .8) * body ** .75
                e = math.sqrt(x * x + ((y + .12 * r) / .8) ** 2) / (r * .6)
                if h > H[py, px]:
                    H[py, px] = h
                    own[py, px] = i
                    hole[py, px] = min(max((1.12 - e) / .35, 0.), 1.)
                    rim[py, px] = math.exp(-((e - 1.28) / .28) ** 2) * min(max((t - .4) / .5, 0.), 1.)


def cups(shape, dx, dy, C, wrapx=True, wrapy=False):
    """压印一批管状珊瑚杯：C 每行 (x, y, 半径, 管长, 高, 斜)，毫米，杯口朝 +y。返回 高度、归属、杯口、杯沿。"""
    H, own = np.zeros(shape), np.full(shape, -1, np.int64)
    hole, rim = np.zeros(shape), np.zeros(shape)
    _cups(H, own, hole, rim, float(dx), float(dy), np.asarray(C, float), wrapx, wrapy)
    H -= hole * .55 * np.where(own >= 0, np.asarray(C)[own, 4], 0)
    return H, own, hole, rim


def bumpmap(h, dx, dy, bump=1., wrapx=True, wrapy=False):
    """高度图（与 dx、dy 同单位）→ 切线空间法线，行向上为 +v。"""
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * dx)
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * dy)
    if not wrapx:
        gx[:, 0], gx[:, -1] = (h[:, 1] - h[:, 0]) / dx, (h[:, -1] - h[:, -2]) / dx
    if not wrapy:
        gy[0], gy[-1] = (h[1] - h[0]) / dy, (h[-1] - h[-2]) / dy
    n = np.stack([-gx * bump, -gy * bump, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


class Atlas:
    """贴图拼板。put 写一块（行 0 为 v 低端），done 出 seakit 的三张图。"""
    def __init__(self, res=1024):
        self.res = res
        self.c, self.n, self.r = np.zeros((res, res, 3)), np.zeros((res, res, 3)), np.full((res, res), .7)
        self.n[..., 2] = 1

    def put(self, x, y, color, normal, rough):
        h, w = color.shape[:2]
        self.c[y:y + h, x:x + w], self.n[y:y + h, x:x + w], self.r[y:y + h, x:x + w] = color, normal, rough

    def done(self, nres=768, rres=512):
        import cv2
        fit = lambda q, k: q if k == self.res else cv2.resize(q, (k, k), interpolation=cv2.INTER_AREA)
        n = fit(self.n, nres)
        n = n / np.linalg.norm(n, axis=-1, keepdims=True)
        up = lambda a: a[::-1]
        return dict(color=(srgb(up(self.c)) * 255 + .5).astype(np.uint8), normal=((up(n) * .5 + .5) * 255 + .5).astype(np.uint8),
                    rough=(np.clip(up(fit(self.r, rres)), 0, 1) * 255 + .5).astype(np.uint8))


# ------------------------------------------------------------------ 几何
def frames(pts):
    """平行移动标架：切向、法向、副法向。"""
    T = np.gradient(pts, axis=0)
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
    ref = np.array([0, 1, 0.]) if abs(T[0, 1]) < .9 else np.array([1., 0, 0])
    N = np.empty_like(T)
    v = np.cross(T[0], ref)
    for i in range(len(pts)):
        v = v - T[i] * (v @ T[i])
        v = v / max(np.linalg.norm(v), 1e-9)
        N[i] = v
    return T, N, np.cross(T, N)


def resample(pts, k):
    """按弧长重采样到 k 个点。"""
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    q = np.linspace(0, s[-1], k) if np.isscalar(k) else np.asarray(k) * s[-1]
    f = CubicSpline(s, pts) if len(pts) > 3 else None
    return (f(q) if f is not None else np.stack([np.interp(q, s, pts[:, j]) for j in range(3)], 1)), s[-1]


def limb(pts, rad, n, u0, u1, v1, span, tip=True, tint=None, spin=0., wob=None, cap0=False, tiph=.8):
    """条带枝条：u 绕一圈占 u0..u1，v 在枝梢为 v1，往下每 span 米走完一整张。rig 前三格暂存乘色。"""
    m = len(pts)
    T, N, B = frames(pts)
    a = np.arange(n + 1) / n * tau + spin
    rr = rad[:, None] * np.ones(n + 1)
    if wob is not None:
        w = wob if wob.shape[1] == n + 1 else np.concatenate([wob, wob[:, :1]], 1)
        rr = rr * w
    P = pts[:, None] + rr[..., None] * (np.cos(a)[:, None] * N[:, None] + np.sin(a)[:, None] * B[:, None])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    v = np.clip(v1 - (s[-1] - s) / span, .003, 1)
    V = P[:, :n].reshape(-1, 3)
    uu = u0 + (u1 - u0) * np.arange(n + 1) / n
    f, uv = [], []
    for i in range(m - 1):
        for j in range(n):
            j1 = (j + 1) % n
            A, D, C_, E = i * n + j, i * n + j1, (i + 1) * n + j1, (i + 1) * n + j
            ua, ub = uu[j], uu[j + 1]
            if (i + j) & 1:
                f += [(A, D, C_), (A, C_, E)]
                uv += [((ua, v[i]), (ub, v[i]), (ub, v[i + 1])), ((ua, v[i]), (ub, v[i + 1]), (ua, v[i + 1]))]
            else:
                f += [(A, D, E), (D, C_, E)]
                uv += [((ua, v[i]), (ub, v[i]), (ua, v[i + 1])), ((ub, v[i]), (ub, v[i + 1]), (ua, v[i + 1]))]
    if tip:
        k = len(V)
        V = np.concatenate([V, (pts[-1] + T[-1] * rad[-1] * tiph)[None]])
        for j in range(n):
            f.append(((m - 1) * n + j, (m - 1) * n + (j + 1) % n, k))
            uv.append(((uu[j], v[-1]), (uu[j + 1], v[-1]), ((uu[j] + uu[j + 1]) / 2, min(v[-1] + rad[-1] * tiph / span, 1))))
    if cap0:
        k = len(V)
        V = np.concatenate([V, (pts[0] - T[0] * rad[0] * .25)[None]])
        for j in range(n):
            f.append(((j + 1) % n, j, k))
            uv.append(((uu[j + 1], v[0]), (uu[j], v[0]), ((uu[j] + uu[j + 1]) / 2, max(v[0] - rad[0] / span, 0))))
    g = Geo(V, np.array(f), np.array(uv, float))
    g.rig[:] = 1
    if tint is not None:
        g.rig[:, :3] = tint
    if outward(g.v - g.v.mean(0), g.f) < 0:
        g.f, g.uv = g.f[:, ::-1].copy(), g.uv[:, ::-1].copy()
    return g


def spikes(base, axis, side, r, h, u0, u1, v0, v1, tint, k=3, bend=None, blunt=0.):
    """一批 k 棱小锥：base、axis、side (n,3)，r、h (n,)。blunt>0 时顶端留 blunt 倍半径的小平顶（多 k+? 面）。"""
    n = len(base)
    axis = axis / np.linalg.norm(axis, axis=1, keepdims=True)
    side = side - axis * (side * axis).sum(1, keepdims=True)
    side = side / np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9)
    b2 = np.cross(axis, side)
    a = np.arange(k) / k * tau
    ring = np.cos(a)[None, :, None] * side[:, None] + np.sin(a)[None, :, None] * b2[:, None]
    lo = base[:, None] + ring * r[:, None, None]
    top = base + axis * h[:, None] + (0 if bend is None else bend)
    u0, u1, v0, v1 = (np.broadcast_to(np.asarray(q, float), (n,)) for q in (u0, u1, v0, v1))
    uk = u0[:, None] + (u1 - u0)[:, None] * np.arange(k + 1) / k
    F, U = [], []
    if blunt <= 0:
        V = np.concatenate([lo, top[:, None]], 1).reshape(-1, 3)
        o = np.arange(n) * (k + 1)
        for j in range(k):
            F.append(np.stack([o + j, o + (j + 1) % k, o + k], 1))
            U.append(np.stack([np.stack([uk[:, j], v0], 1), np.stack([uk[:, j + 1], v0], 1), np.stack([(uk[:, j] + uk[:, j + 1]) / 2, v1], 1)], 1))
        per = k + 1
    else:
        hi = top[:, None] + ring * r[:, None, None] * blunt
        ap = top + axis * (r * blunt * .8)[:, None]
        V = np.concatenate([lo, hi, ap[:, None]], 1).reshape(-1, 3)
        per = 2 * k + 1
        o = np.arange(n) * per
        vm = v0 + (v1 - v0) * .9
        for j in range(k):
            j1 = (j + 1) % k
            F += [np.stack([o + j, o + j1, o + k + j1], 1), np.stack([o + j, o + k + j1, o + k + j], 1), np.stack([o + k + j, o + k + j1, o + 2 * k], 1)]
            U += [np.stack([np.stack([uk[:, j], v0], 1), np.stack([uk[:, j + 1], v0], 1), np.stack([uk[:, j + 1], vm], 1)], 1),
                  np.stack([np.stack([uk[:, j], v0], 1), np.stack([uk[:, j + 1], vm], 1), np.stack([uk[:, j], vm], 1)], 1),
                  np.stack([np.stack([uk[:, j], vm], 1), np.stack([uk[:, j + 1], vm], 1), np.stack([(uk[:, j] + uk[:, j + 1]) / 2, v1], 1)], 1)]
    g = Geo(V, np.concatenate(F), np.concatenate(U))
    g.rig[:] = 1
    t = np.broadcast_to(np.asarray(tint, float), (n, 3))
    g.rig[:, :3] = np.repeat(t, per, 0)
    # 锥面朝外
    a_, b_, c_ = (g.v[g.f[:, q]] for q in range(3))
    ctr = np.repeat(base + axis * (h * .3)[:, None], per, 0)[g.f[:, 0]]
    bad = ((np.cross(b_ - a_, c_ - a_)) * ((a_ + b_ + c_) / 3 - ctr)).sum(1) < 0
    g.f[bad], g.uv[bad] = g.f[bad][:, ::-1], g.uv[bad][:, ::-1]
    return g


def take_tint(lods, ao, w=0.):
    """把暂存在 rig 里的乘色取出来，和遮蔽合成 tint；rig 清成静态。"""
    out = []
    for g, a in zip(lods, ao):
        out.append(np.concatenate([np.clip(g.rig[:, :3], 0, 1), np.clip(a, 0, 1)[:, None]], 1))
        g.rig = np.zeros_like(g.rig)
        g.rig[:, 3] = w
    return out


def ao_lods(lods, reach, samples=48, floor=0., gamma=1., lo=.12, src=None):
    """最细一级逐顶点算遮蔽，粗的两级从最近的细顶点取平均，三级明暗一致。"""
    g0 = src or lods[0]
    a0 = ambient(g0, samples, reach, floor)
    a0 = np.clip(a0, 0, 1) ** gamma
    a0 = np.clip(lo + (1 - lo) * a0 / max(np.quantile(a0, .97), 1e-3), 0, 1)
    tree, n0 = cKDTree(g0.v), g0.normals()
    out = [a0] if src is None else []
    for g in (lods[1:] if src is None else lods):
        d, j = tree.query(g.v, 14)
        w = 1 / (d + reach * .03) ** 2 * np.clip((n0[j] * g.normals()[:, None]).sum(-1) + .3, .02, 1.3)
        out.append((a0[j] * w).sum(1) / w.sum(1))
    return out


def charts(g, size, seed=0, density=None, box=(0, 0, 1, 1), bend=.35):
    """给距离场网格展开 UV：把面聚成不超过 size 米的小片，各自平投，随机转角后都压进同一块均质贴图里（可重叠）。
    density：贴图整边对应多少米。片越小接缝越多，但接缝在均质纹理里看不出。"""
    density = density or size * 1.05
    a, b, c = (g.v[g.f[:, k]] for k in range(3))
    ctr, fn = (a + b + c) / 3, np.cross(b - a, c - a)
    area = np.linalg.norm(fn, axis=1)
    fn = fn / np.maximum(area[:, None], 1e-15)
    rng = np.random.default_rng(seed)
    # 位置加法线一起聚类
    feat = np.concatenate([ctr, fn * size * bend], 1)
    k = min(max(4, int(area.sum() / 2 / (size * size * .3))), max(len(feat) // 2, 1))
    cen = feat[rng.choice(len(feat), k, replace=False, p=area / area.sum())]
    for _ in range(14):
        lab = cKDTree(cen).query(feat)[1]
        for j in range(3 if False else 6):
            s = np.bincount(lab, area * feat[:, j], k); w = np.bincount(lab, area, k)
            cen[:, j] = np.where(w > 0, s / np.maximum(w, 1e-12), cen[:, j])
    uv = np.zeros((len(g.f), 3, 2))
    x0, y0, x1, y1 = box
    for q in range(k):
        m = np.nonzero(lab == q)[0]
        if not len(m):
            continue
        n = (fn[m] * area[m, None]).sum(0); n /= max(np.linalg.norm(n), 1e-9)
        t = np.cross(n, [0, 1, 0.] if abs(n[1]) < .9 else [1., 0, 0]); t /= np.linalg.norm(t)
        ang = rng.random() * tau
        bt = np.cross(n, t)
        t, bt = t * math.cos(ang) + bt * math.sin(ang), bt * math.cos(ang) - t * math.sin(ang)
        p = g.v[g.f[m]]
        w = np.stack([p @ t, p @ bt], -1) / density
        lo, hi = w.reshape(-1, 2).min(0), w.reshape(-1, 2).max(0)
        sc = min(1, .995 * (x1 - x0) / max(hi[0] - lo[0], 1e-9), .995 * (y1 - y0) / max(hi[1] - lo[1], 1e-9))
        room = np.array([x1 - x0, y1 - y0]) - (hi - lo) * sc
        uv[m] = (w - lo) * sc + np.array([x0, y0]) + rng.random(2) * room
    h = g.copy()
    h.uv = uv
    return h


def check(name, lods):
    """收尾检查：NaN、零面积、朝向、UV 越界。"""
    for k, g in enumerate(lods):
        a, b, c = (g.v[g.f[:, q]] for q in range(3))
        ar = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
        print(f'  LOD{k}: {g.tris} 面 {len(g.v)} 点 NaN={np.isnan(g.v).any()} 零面={int((ar < 1e-10).sum())} 体积={outward(g.v, g.f) / 6:.5f} '
              f'UV {g.uv.min():.3f}..{g.uv.max():.3f} 范围 {np.round(g.v.min(0), 3)} {np.round(g.v.max(0), 3)}')


def lodview(name, lods, tint, tex, size=1500, gap=1.1, el=12):
    """三级细节并排渲一张长条图，对照轮廓和明暗。"""
    w = np.ptp(lods[0].v[:, 0]) * gap
    g = join(*[q.moved(t=((k - 1) * w, 0, 0)) for k, q in enumerate(lods)])
    preview(name + '_lod', g, tex, np.concatenate(tint), views=((0, el, 1.02),), size=size)
    f = PREVIEW / f'{name}_lod.png'
    im = Image.open(f)
    im.crop((0, int(size * .32), size, int(size * .68))).save(f)


def drop_slivers(g, eps=1e-10):
    """去掉零面积三角形和没用到的顶点。"""
    a, b, c = (g.v[g.f[:, q]] for q in range(3))
    ok = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2 > eps
    f = g.f[ok]
    used, inv = np.unique(f, return_inverse=True)
    return Geo(g.v[used], inv.reshape(-1, 3), None if g.uv is None else g.uv[ok], g.rig[used], g.mat[ok])


# ------------------------------------------------------------------ 鹿角珊瑚枝条贴图
@numba.njit(cache=True)
def _tubes(H, own, hole, rim, along, dx, dy, C, wrapx, wrapy):
    ny, nx = H.shape
    for i in range(C.shape[0]):
        cx, cy, r, L, hg, lean = C[i, 0], C[i, 1], C[i, 2], C[i, 3], C[i, 4], C[i, 5]
        x0, x1 = int((cx - r * 1.6 - abs(lean) * L) / dx) - 1, int((cx + r * 1.6 + abs(lean) * L) / dx) + 1
        y0, y1 = int((cy - L - r) / dy) - 1, int((cy + r * 1.4) / dy) + 1
        for yy in range(y0, y1 + 1):
            py = yy % ny if wrapy else yy
            if py < 0 or py >= ny:
                continue
            for xx in range(x0, x1 + 1):
                px = xx % nx if wrapx else xx
                if px < 0 or px >= nx:
                    continue
                y = (yy + .5) * dy - cy
                x = (xx + .5) * dx - cx + lean * y
                t = (y + L) / L
                tc = min(max(t, 0.), 1.)
                rad = r * (.62 + .38 * tc)
                if y > 0:
                    q = math.sqrt((x / rad) ** 2 + (y / (r * .55)) ** 2)
                elif t < 0:
                    q = math.sqrt((x / rad) ** 2 + ((y + L) / (r * .9)) ** 2)
                else:
                    q = abs(x) / rad
                if q >= 1:
                    continue
                h = hg * (.08 + .92 * tc ** 1.1) * math.sqrt(1 - q * q)
                e = math.sqrt((x / (r * .50)) ** 2 + ((y + .06 * r) / (r * .40)) ** 2)
                if h > H[py, px]:
                    H[py, px], own[py, px], along[py, px] = h, i, tc
                    hole[py, px] = min(max((1.05 - e) / .30, 0.), 1.)
                    rim[py, px] = math.exp(-((e - 1.3) / .32) ** 2)


def tubes(shape, dx, dy, C, wrapx=True, wrapy=False):
    """贴着枝面斜向上长的小管（径向珊瑚杯）。C 每行 (x, y 口心, 半径, 管长, 高, 斜) 毫米。返回 管身高、归属、口、口沿、沿管位置。"""
    H, own = np.zeros(shape), np.full(shape, -1, np.int64)
    hole, rim, along = np.zeros(shape), np.zeros(shape), np.zeros(shape)
    _tubes(H, own, hole, rim, along, float(dx), float(dy), np.asarray(C, float), wrapx, wrapy)
    return H, own, hole, rim, along


def acro_strip(w, h, mw, mh, seed, pal, live_end=150, old_end=290, size=1., wrapx=True, turf=True, hue=0.):
    """一条鹿角枝的展开皮：宽 mw 毫米一圈、长 mh 毫米，顶端是枝梢。返回 颜色、法线、粗糙度。
    pal：tip 生长尖、pale 浅段、live 活体主色、old 老段、rimc 杯沿、dead 藻色。"""
    rng = np.random.default_rng(seed)
    dx, dy = mw / w, mh / h
    p = scatter(mw, mh, 2.75 * size, 4.1 * size, seed, wrapx)
    n = len(p)
    big, s0 = rng.random(n) ** 1.8, mh - p[:, 1]
    r = (1.10 + .62 * big) * size * (.60 + .40 * smoothstep(2, 26, s0))
    C = np.stack([p[:, 0], p[:, 1], r, r * rng.uniform(1.9, 3.1, n), r * rng.uniform(1.0, 1.6, n), rng.normal(0, .16, n)], 1)
    body, own, hole, rim, along = tubes((h, w), dx, dy, C, wrapx)
    grain, lump = pnoise((h, w), 4.2, seed + 5, 2), pnoise((h, w), 44, seed + 6, 2)
    H = body - hole * along * .8 * np.where(own >= 0, C[own, 4], 0) + (grain * .02 + lump * .18) * size
    s = mh - (np.arange(h) + .5) * dy
    S = s[:, None] + lump * 9 * size + (rng.normal(0, 7, n)[own] * (own >= 0)) * size
    c = ramp(S, [(0, pal['tip']), (5, pal['tip']), (26 * size, pal['pale']), (72 * size, pal['live']), (live_end, pal['live']), ((live_end + old_end) / 2, pal['old']), (old_end, pal['dead'])])
    tone = 1 + rng.normal(0, .07, n + 1)[own] + grain * .05 + pnoise((h, w), 70, seed + 8) * .09
    c = c * tone[..., None] * (1 + hue * np.array([1, .1, -1.]))
    alive = smoothstep(old_end + 20, live_end + 30, S)
    c = c * (.80 + .36 * np.clip(body / size * .85, 0, 1))[..., None]
    c = mix(c, rgb(pal['rimc']), (np.clip(rim * along, 0, 1) * .60 * alive)[..., None])
    c = mix(c, c * np.array([.24, .21, .18]), (hole * along * .88 * smoothstep(1, 9, S))[..., None])
    cav = H - ndi.gaussian_filter(H, (5, 5), mode=('nearest', 'wrap'))
    c = c * np.clip(1 + cav * .42 / size, .6, 1.15)[..., None]
    if turf:                                              # 老段长藻，偶有粉色壳状珊瑚藻
        tf = smoothstep(live_end + 40, old_end, S + pnoise((h, w), 26, seed + 11, 2) * 40)
        g = ramp(pnoise((h, w), 9, seed + 12, 2) * .5 + .5, [(0, '#3a3a26'), (.5, '#5b5638'), (1, '#7a7150')])
        g = mix(g, rgb('#a97c86'), (smoothstep(.35, .75, pnoise((h, w), 34, seed + 13)) * .7)[..., None])
        c = mix(c, g, (tf * .8)[..., None])
        H = mix(H, H * .45 + pnoise((h, w), 5, seed + 14, 2) * .28, tf)
    N = bumpmap(H, dx, dy, 1., wrapx)
    return np.clip(c, 0, 1), N, np.clip(.62 + .1 * grain - .1 * rim * alive + .2 * hole, .4, .95)


def shrink(a, k):
    """大图缩小 k 倍（做抗锯齿）。"""
    h, w = a.shape[:2]
    return a.reshape(h // k, k, w // k, k, *a.shape[2:]).mean((1, 3))


def shrink3(cnr, k):
    c, n, r = (shrink(q, k) for q in cnr)
    return c, n / np.linalg.norm(n, axis=-1, keepdims=True), r


# ------------------------------------------------------------------ 整张贴图铺一座丘：方→圆参数化、曲面反应扩散
def square_disc(n):
    """方形参数格 n×n → 单位圆盘 (x, z)。四角落在圆周上，整张贴图都用上，没有接缝。"""
    s = (np.arange(n) + .5) / n * 2 - 1
    t, s = np.meshgrid(s, s, indexing='ij')
    return s * np.sqrt(1 - t * t / 2), t * np.sqrt(1 - s * s / 2)


def metric(P, lo=None):
    """位置图 P (n,n,3)，行为 v、列为 u。返回 (√g, guu, guv, gvv, |∇u|, |∇v|, 法线)，参数单位是像素。"""
    Pu, Pv = np.gradient(P, axis=1), np.gradient(P, axis=0)
    E, F, G = (Pu * Pu).sum(-1), (Pu * Pv).sum(-1), (Pv * Pv).sum(-1)
    if lo:
        E, G = np.maximum(E, lo * lo), np.maximum(G, lo * lo)
        F = np.clip(F, -.8 * np.sqrt(E * G), .8 * np.sqrt(E * G))
    det = E * G - F * F
    N = np.cross(Pv, Pu)
    N = N / np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-15)
    return np.sqrt(det), G / det, -F / det, E / det, np.sqrt(G / det), np.sqrt(E / det), N


@numba.njit(parallel=True, fastmath=True, cache=True)
def _gs(U, V, sg, a, b, c, F, K, dt, steps):
    n, m = U.shape
    U2, V2 = U.copy(), V.copy()
    for _ in range(steps):
        for i in numba.prange(n):
            i0, i1 = max(i - 1, 0), min(i + 1, n - 1)
            for j in range(m):
                j0, j1 = max(j - 1, 0), min(j + 1, m - 1)
                r = 1. / sg[i, j]
                e, w = .5 * (sg[i, j] * a[i, j] + sg[i, j1] * a[i, j1]), .5 * (sg[i, j] * a[i, j] + sg[i, j0] * a[i, j0])
                s, q = .5 * (sg[i, j] * c[i, j] + sg[i1, j] * c[i1, j]), .5 * (sg[i, j] * c[i, j] + sg[i0, j] * c[i0, j])
                x = .5 * b[i, j]
                u, v = U[i, j], V[i, j]
                lu = r * (e * (U[i, j1] - u) + w * (U[i, j0] - u) + s * (U[i1, j] - u) + q * (U[i0, j] - u)) + x * (U[i1, j1] - U[i1, j0] - U[i0, j1] + U[i0, j0])
                lv = r * (e * (V[i, j1] - v) + w * (V[i, j0] - v) + s * (V[i1, j] - v) + q * (V[i0, j] - v)) + x * (V[i1, j1] - V[i1, j0] - V[i0, j1] + V[i0, j0])
                z = u * v * v
                U2[i, j] = u + dt * (.16 * lu - z + F[i, j] * (1 - u))
                V2[i, j] = v + dt * (.08 * lv + z - (F[i, j] + K) * v)
        U, U2, V, V2 = U2, U, V2, V
    return U, V


def meander(surf, period, seed, steps=5000, feed=.037, kill=.060, unit=11.8):
    """曲面上的迷宫纹（反应扩散，用真实度量，纹宽处处一样）。surf(n)→位置图，period 米。
    网格数自动取到一格约等于一个模拟单位。返回约 -1..1 的场，正为脊。"""
    h = period / unit                                       # 一个模拟格对应的米数
    q = np.linalg.norm(np.diff(surf(128), axis=1), axis=-1)
    n = int(np.clip(round(128 * np.quantile(q, .6) / h), 96, 1024))
    P = surf(n)
    sg, a, b, c, *_ = metric(P / h, .72)
    dt = min(1., .9 / (.32 * (a + c).max()))
    f0 = noise(P, period * .62, seed) + .7 * noise(P + 3.1, period * .5, seed + 1)
    V = np.clip(np.where(f0 > 0, .30, .0) + .02 * noise(P, period * .2, seed + 2), 0, 1)
    U, V = _gs(1 - 1.6 * V, V.copy(), sg, a, b, c, np.broadcast_to(np.asarray(feed, float), V.shape).copy(), float(kill), dt, int(steps / dt))
    lo, hi = np.quantile(V, [.02, .98])
    print('  反应扩散', n, 'dt', round(dt, 2))
    return np.clip((V - lo) / (hi - lo) * 2 - 1, -1.2, 1.2)


def cached(key, fn):
    """慢步骤的结果存在预览目录里，参数不变就直接取。"""
    import hashlib
    d = PREVIEW / 'cache'; d.mkdir(parents=True, exist_ok=True)
    f = d / (hashlib.sha1(repr(key).encode()).hexdigest()[:16] + '.npy')
    if not f.exists():
        np.save(f, fn())
    return np.load(f)


def up2(a, n):
    """平滑放大到 n×n。"""
    import cv2
    return cv2.resize(a, (n, n), interpolation=cv2.INTER_CUBIC)


def surf_normalmap(P, h):
    """整张贴图的曲面 P 上起伏 h（米）→ 切线空间法线（three.js 的取法）。"""
    _, _, _, _, gu, gv, _ = metric(P)
    m = np.maximum(gu, gv)
    hu, hv = np.gradient(h, axis=1), np.gradient(h, axis=0)
    n = np.stack([-hu * m, -hv * m, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def streaks(f, P, seed, wave, length, k=7):
    """垂直于 f 等值线的细条（珊瑚隔片）：把细噪声沿 f 的梯度方向抹开。wave、length 单位像素。"""
    import cv2
    n = f.shape[0]
    g = ndi.gaussian_filter(f, 1.2)
    gu, gv = np.gradient(g, axis=1), np.gradient(g, axis=0)
    m = np.hypot(gu, gv) + 1e-9
    gu, gv = gu / m, gv / m
    nz = pnoise((n, n), wave, seed).astype(np.float32)
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    out = np.zeros((n, n))
    for t in np.linspace(-1, 1, k):
        out += cv2.remap(nz, (xx + gu * t * length).astype(np.float32), (yy + gv * t * length).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    return np.clip(out / out.std() * .45, -1.3, 1.3)


def sample(img, uv):
    """按 uv（0..1，v 向上）在行 0 为 v 低端的图上取样。"""
    n = img.shape[0]
    x, y = np.clip(uv[:, 0] * n - .5, 0, n - 1), np.clip(uv[:, 1] * n - .5, 0, n - 1)
    chans = img.reshape(n, n, -1)
    r = np.stack([ndi.map_coordinates(chans[..., k], [y, x], order=1, mode='nearest') for k in range(chans.shape[-1])], -1)
    return r[:, 0] if img.ndim == 2 else r


def sheet_lods(P, h, tris, coarse, fine=300):
    """整张贴图的曲面 → 三级网格。最细一级从带起伏的密网减面（顶点会落在脊和谷上），法线取平滑底面。"""
    n = P.shape[0]
    Nb = metric(np.stack([ndi.gaussian_filter(P[..., k], 3, mode='nearest') for k in range(3)], -1))[6]
    def lay(m, amp):
        u = np.linspace(.5 / n, 1 - .5 / n, m)
        V, U = np.meshgrid(u, u, indexing='ij')
        uv = np.stack([U.ravel(), V.ravel()], 1)
        i = np.arange((m - 1) * m).reshape(m - 1, m)[:, :-1].ravel()
        q = (i // m + i % m) % 2 == 0
        f = np.concatenate([np.stack([i, i + m, i + m + 1], 1)[q], np.stack([i, i + m + 1, i + 1], 1)[q], np.stack([i, i + m, i + 1], 1)[~q], np.stack([i + 1, i + m, i + m + 1], 1)[~q]])
        p = sample(P, uv) + sample(Nb, uv) * (sample(h, uv) * amp)[:, None]
        return Geo(p, f, uv[f])
    def finish(g, amp):
        uv = np.zeros((len(g.v), 2)); uv[g.f.ravel()] = g.uv.reshape(-1, 2)
        g.v = sample(P, uv) + sample(Nb, uv) * (sample(h, uv) * amp)[:, None]
        g.uv = uv[g.f]
        r = with_normals(g, sample(Nb, uv))
        r.rig[:] = 1
        return r
    out = [finish(decimate(lay(fine, 1.), tris), 1.)]
    for m, amp in coarse:
        out.append(finish(lay(m, amp), amp))
    return out


# ------------------------------------------------------------------ 无缝平铺：沿贴图格线切开网格
def lattice(g, XY, box, M):
    """g 的每个顶点有连续的平面坐标 XY（米）。沿格线切开跨格三角形，再折回贴图 box=(x0,y0,x1,y1) 里，图案处处相接。
    M 为整张贴图对应的米数。位移、乘色、法线都随切点线性插值。"""
    Tx, Ty = (box[2] - box[0]) * M, (box[3] - box[1]) * M
    vn = getattr(g, 'vn', None)
    A = np.concatenate([XY, g.v, g.rig] + ([vn] if vn is not None else []), 1)
    rows, F, mat = [a for a in A], [tuple(f) for f in g.f], list(g.mat)
    for ax, T in ((0, Tx), (1, Ty)):
        lo, hi = min(r[ax] for r in rows), max(r[ax] for r in rows)
        for k in range(int(math.floor(lo / T)) + 1, int(math.ceil(hi / T))):
            L, new, nm, cut = k * T, [], [], {}
            def mid(a, b):
                key = (min(a, b), max(a, b))
                if key not in cut:
                    p, q = rows[key[0]], rows[key[1]]
                    w = p + (q - p) * ((L - p[ax]) / (q[ax] - p[ax])); w[ax] = L
                    cut[key] = len(rows); rows.append(w)
                return cut[key]
            for f, m in zip(F, mat):
                d = [rows[i][ax] - L for i in f]
                if min(d) > -1e-7 or max(d) < 1e-7:
                    new.append(f); nm.append(m); continue
                on = [i for i in range(3) if abs(d[i]) <= 1e-7]
                if on:
                    i = on[0]; a, b, c = f[i], f[(i + 1) % 3], f[(i + 2) % 3]
                    e = mid(b, c); new += [(a, b, e), (a, e, c)]; nm += [m, m]
                else:
                    s_ = [q > 0 for q in d]
                    i = next(i for i in range(3) if s_[i] != s_[(i + 1) % 3] and s_[i] != s_[(i + 2) % 3])
                    a, b, c = f[i], f[(i + 1) % 3], f[(i + 2) % 3]
                    e, h = mid(a, b), mid(a, c)
                    new += [(a, e, h), (e, b, c), (e, c, h)]; nm += [m, m, m]
            F, mat = new, nm
    A, F = np.array(rows), np.array(F)
    X = A[F][:, :, :2]
    c = np.floor(X.mean(1) / [Tx, Ty])[:, None]
    e = .5 / 1024
    uv = np.clip(X / [Tx, Ty] - c, 0, 1) * [box[2] - box[0] - 2 * e, box[3] - box[1] - 2 * e] + [box[0] + e, box[1] + e]
    r = Geo(A[:, 2:5], F, uv, A[:, 5:9], np.array(mat))
    return with_normals(r, A[:, 9:12]) if vn is not None else r


# ------------------------------------------------------------------ 分枝生长
SEG = .009


def grow(seed, W, H, stems, gap, fork, seg=SEG, maxgen=3, base=.42, want=((.8, 1.25), (.38, .75), (.2, .42), (.1, .22)), ang=(.70, 1.08), shortest=.032, sway=4.5, flare=1.05):
    """返回枝条列表：path (n,3)、gen、父枝处半径位置 pr。gap 枝间最小距离，fork 分叉间隔范围（米）。"""
    rng = np.random.default_rng(seed)
    R = W / 2
    out, pts, own = [], np.zeros((0, 3)), np.zeros(0, int)
    def env(p):
        a = math.atan2(p[2], p[0])
        lim = 1 + .11 * math.sin(2 * a + seed) + .08 * math.sin(3 * a + 1.7 * seed) + .05 * math.sin(7 * a)
        rr = (p[0] ** 2 + p[2] ** 2) / (R * lim) ** 2
        return rr ** 1.15 + (max(p[1], 0) / H) ** 2
    def goal(p, off):
        q = np.array([p[0] / R * flare, 1., p[2] / R * flare]) + off
        return q / np.linalg.norm(q)
    q = []
    for k in range(stems):
        a = 2.39996 * k + rng.normal(0, .25)
        f = math.sqrt((k + .35) / stems)
        p = np.array([math.cos(a) * f * R * base, -.03, math.sin(a) * f * R * base])
        lean = .10 + .98 * f + rng.normal(0, .08)
        d = np.array([math.cos(a) * math.sin(lean), math.cos(lean), math.sin(a) * math.sin(lean)])
        q.append((p, d, 0, -1, 0.))
    while q:
        p, d, gen, par, pr = q.pop(0)
        reach = R * [rng.uniform(*w) for w in want][min(gen, 3)]
        path, dirs = [p], [d]
        wander = rng.random(3) * 50
        curl = [2.2, 7.5, 8.5, 8.][min(gen, 3)] * rng.uniform(.5, 1.35)
        off = rng.normal(0, .30, 3) * np.array([1, .3, 1])
        me, stop = len(out), False
        for i in range(int(reach / seg)):
            s = i * seg
            w = np.array([noise((p + wander)[None], .05, seed + 3)[0], .3 * noise((p + wander)[None], .05, seed + 4)[0], noise((p + wander)[None], .05, seed + 5)[0]])
            g = goal(p, off)
            f = (g - d * (g @ d)) * curl + w * sway
            if len(pts):
                dv = p + d * .015 - pts
                dd = np.sqrt((dv ** 2).sum(1))
                far = (own != me) & ((own != par) | (s > .03))
                near = far & (dd < gap * 1.7)
                if near.any():
                    f = f + (dv[near] / dd[near, None] * (gap * 1.7 / dd[near, None] - 1) * 8).sum(0)
                if (far & (dd < gap * .6)).any() and s > .025:
                    stop = True
            d = d + f * seg
            d = d / np.linalg.norm(d)
            p = p + d * seg
            if stop:
                break
            if env(p) > 1 + .14 * noise(p[None], .11, seed)[0] and (i * seg > .03 or gen == 0):
                break
            path.append(p); dirs.append(d)
        L = (len(path) - 1) * seg
        if L < (shortest if gen else .08):
            continue
        path = np.array(path)
        out.append(dict(path=path, gen=gen, par=par, pr=pr, L=L, seed=int(rng.integers(1 << 30))))
        pts = np.concatenate([pts, path]); own = np.r_[own, np.full(len(path), me)]
        if gen < maxgen:
            s = rng.uniform(*fork) * (1.0 if gen == 0 else .7)
            az = rng.random() * tau
            while s < L - .030:
                i = int(s / seg)
                t = dirs[i]
                n = np.cross(t, [.3, .1, 1.]); n /= np.linalg.norm(n); b = np.cross(t, n)
                az += 2.399 + rng.normal(0, .45)
                side = n * math.cos(az) + b * math.sin(az)
                tilt = rng.uniform(*ang)
                c = t * math.cos(tilt) + side * math.sin(tilt)
                if c[1] > -.15:
                    q.append((path[i], c, gen + 1, me, L - s))
                s += rng.uniform(*fork) * (1 if gen == 0 else .85)
    return out


# ------------------------------------------------------------------ 平面细胞纹（无缝）：滨珊瑚那种密排小杯
@numba.njit(parallel=True, cache=True)
def _cells2(h, w, ny, nx, seed, jit):
    np.random.seed(seed)
    d1, d2, idv = np.empty((h, w)), np.empty((h, w)), np.empty((h, w))
    qx, qy, qv = np.empty((ny, nx)), np.empty((ny, nx)), np.empty((ny, nx))
    for j in range(ny):
        for i in range(nx):
            z = (j * 374761393 + i * 668265263 + seed * 1442695041) & 0xffffffff
            z = ((z ^ (z >> 13)) * 1274126177) & 0xffffffff
            z ^= z >> 16
            y = (z * 2246822519) & 0xffffffff
            y ^= y >> 15
            qx[j, i] = i + .5 * (j % 2) + .25 + jit * ((z & 1023) / 1023. - .5)
            qy[j, i] = j + .5 + jit * (((z >> 10) & 1023) / 1023. - .5)
            qv[j, i] = (y & 4095) / 4095.
    ax = .8660254 if ny > 1 else 1.
    for r in numba.prange(h):
        for c in range(w):
            x, y = (c + .5) / w * nx, (r + .5) / h * ny
            ix, iy = int(math.floor(x)), int(math.floor(y))
            a, b, v = 1e9, 1e9, 0.
            for dj in range(-2, 3):
                for di in range(-2, 3):
                    j, i = iy + dj, ix + di
                    jj, ii = j % ny, i % nx
                    dx, dy = qx[jj, ii] + (i - ii) - x, (qy[jj, ii] + (j - jj) - y) * ax
                    d = dx * dx + dy * dy
                    if d < a:
                        b, a, v = a, d, qv[jj, ii]
                    elif d < b:
                        b = d
            d1[r, c], d2[r, c], idv[r, c] = math.sqrt(a), math.sqrt(b), v
    return d1, d2, idv


def cells2(shape, dx, dy, size, seed=0, jit=.42):
    """密排的小格，两方向无缝。size 为格距（与 dx、dy 同单位）。返回 (到心距离, 到次近心距离, 随机值)，以格距为 1。"""
    h, w = shape
    nx = max(2, int(round(w * dx / size)))
    ny = max(2, int(round(h * dy / (size * .8660254) / 2)) * 2)
    return _cells2(h, w, ny, nx, seed, jit)


def porites(w, h, dx, dy, seed, cell, pal, s=None, relief=.30, contrast=1.):
    """滨珊瑚的皮：密排小杯，壁浅底深，底上隐约六到十二条隔片。s 为 0..1 的主色位置图（可省）。
    返回 颜色、起伏（与 dx 同单位）、粗糙度。"""
    d1, d2, v = cells2((h, w), dx, dy, cell, seed)
    e = d2 - d1
    wall = smoothstep(.30, .04, e)
    pit = smoothstep(.40, .10, d1)
    dot = smoothstep(.17, .07, d1)                          # 中央的息肉
    n1, n2 = pnoise((h, w), 3.0, seed + 1, 2), pnoise((h, w), max(cell / dx * 5, 12), seed + 2, 2)
    base = pal if isinstance(pal, np.ndarray) else ramp(np.zeros((h, w)) if s is None else s, pal)
    c = base * (1 + (.16 * wall - .30 * pit + .13 * dot) * contrast + .10 * (v - .5) + .05 * n1 + .07 * n2)[..., None]
    c = c * (1 + np.array([.03, .01, -.05]) * (wall * contrast)[..., None])
    H = relief * (wall * .9 - pit * .8 + dot * .45 + .25 * n2 + .08 * n1)
    return np.clip(c, 0, 1), H, np.clip(.68 - .06 * wall + .06 * pit, .4, .95)


def capped(g, n, cap0, center, R, cell, spin=0.):
    """limb 出来的管：从第 cap0 圈起到枝梢改用俯视展开的圆片贴图，避免纹理在枝梢挤成一点。
    center 圆片中心 (u,v)，R 圆片半径（贴图比例），cell 每个顶点到枝梢的弧长（以圆片半径为 1）。"""
    ring = np.r_[np.repeat(np.arange((len(g.v) - 1) // n), n), 10 ** 6]
    k = np.r_[np.tile(np.arange(n), (len(g.v) - 1) // n), 0]
    m = ring[g.f].min(1) >= cap0
    a = k / n * tau + spin
    rad = np.r_[np.repeat(cell, n), 0.]
    uv = np.stack([center[0] + np.cos(a) * rad * R, center[1] + np.sin(a) * rad * R], 1)
    g.uv[m] = uv[g.f[m]]
    return g


# ------------------------------------------------------------------ 体素融合：一堆胶囊、椭球并成一整块活体，三级减面
@numba.njit(parallel=True, cache=True)
def _caps(vol, lo, step, S, k):
    nx, ny, nz = vol.shape
    for i in numba.prange(nx):
        x = lo[0] + i * step
        for s in range(S.shape[0]):
            ax, ay, az, bx, by, bz, ra, rb = S[s]
            m = max(ra, rb) + k * 1.5 + step * 2
            if x < min(ax, bx) - m or x > max(ax, bx) + m:
                continue
            ux, uy, uz = bx - ax, by - ay, bz - az
            uu = ux * ux + uy * uy + uz * uz + 1e-12
            j0, j1 = max(int((min(ay, by) - m - lo[1]) / step), 0), min(int((max(ay, by) + m - lo[1]) / step) + 2, ny)
            q0, q1 = max(int((min(az, bz) - m - lo[2]) / step), 0), min(int((max(az, bz) + m - lo[2]) / step) + 2, nz)
            for j in range(j0, j1):
                y = lo[1] + j * step
                for q in range(q0, q1):
                    z = lo[2] + q * step
                    t = min(max(((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / uu, 0.), 1.)
                    d = math.sqrt((x - ax - t * ux) ** 2 + (y - ay - t * uy) ** 2 + (z - az - t * uz) ** 2) - (ra + (rb - ra) * t)
                    o = vol[i, j, q]
                    if d - o > k:
                        continue
                    h = max(k - abs(o - d), 0.) / k
                    vol[i, j, q] = min(o, d) - h * h * k * .25


class Volume:
    """距离场体素。cap 加胶囊（每行 a xyz、b xyz、ra、rb），sheet 加薄片点云，add 直接加起伏，mesh 出网格，normal 取平滑法线。"""
    def __init__(self, lo, hi, step):
        self.lo, self.step = np.asarray(lo, float), float(step)
        n = np.ceil((np.asarray(hi, float) - self.lo) / step).astype(int) + 1
        self.d = np.full(n, 1., np.float64)

    def pts(self):
        return np.stack(np.meshgrid(*[self.lo[k] + np.arange(self.d.shape[k]) * self.step for k in range(3)], indexing='ij'), -1)

    def cap(self, S, k):
        _caps(self.d, self.lo, self.step, np.asarray(S, float).reshape(-1, 8), float(k)); return self

    def union(self, d, k):
        self.d = smin(self.d, d, k); return self

    def mesh(self):
        v, f, _, _ = measure.marching_cubes(np.minimum(self.d, .2), 0, spacing=(self.step,) * 3)
        g = Geo(v + self.lo, f)
        c = (g.v[f[:, 0]] + g.v[f[:, 1]] + g.v[f[:, 2]]) / 3
        fn = np.cross(g.v[f[:, 1]] - g.v[f[:, 0]], g.v[f[:, 2]] - g.v[f[:, 0]])
        if (fn * self.normal(c)).sum() < 0:
            g.f = g.f[:, ::-1].copy()
        return keep_big(g)

    def normal(self, p, blur=1.2):
        if getattr(self, '_g', None) is None or self._b != blur:
            s = ndi.gaussian_filter(np.minimum(self.d, .05), blur, mode='nearest')
            self._g, self._b = np.gradient(s), blur
        q = ((np.asarray(p) - self.lo) / self.step).T
        n = np.stack([ndi.map_coordinates(g, q, order=1, mode='nearest') for g in self._g], 1)
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def keep_big(g, frac=.02):
    """只留大块：去掉内部空泡和零星碎片。"""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    n = len(g.v)
    e = np.concatenate([g.f[:, [0, 1]], g.f[:, [1, 2]]])
    _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), directed=False)
    cnt = np.bincount(lab[g.f[:, 0]])
    ok = cnt[lab[g.f[:, 0]]] > frac * cnt.max()
    used, inv = np.unique(g.f[ok], return_inverse=True)
    return Geo(g.v[used], inv.reshape(-1, 3), None if g.uv is None else g.uv[ok], g.rig[used], g.mat[ok])


def pick(g, m):
    """取一部分面。"""
    used, inv = np.unique(g.f[m], return_inverse=True)
    h = Geo(g.v[used], inv.reshape(-1, 3), None if g.uv is None else g.uv[m], g.rig[used], g.mat[m])
    return with_normals(h, g.vn[used]) if getattr(g, 'vn', None) is not None else h


def chart_by(g, parts, seed=0, bend=1.):
    """按 mat 分别展开到贴图的不同区域。parts：{mat: (片大小, 密度, box)}。"""
    uv = np.zeros((len(g.f), 3, 2))
    for m, (size, dens, box) in parts.items():
        q = np.nonzero(g.mat == m)[0]
        if len(q):
            uv[q] = charts(Geo(g.v, g.f[q]), size, seed + m, dens, box, bend).uv
    g.uv = uv
    return g


def thin(g, tris, w=None, power=.0004):
    """减面。w 每顶点 0..1，大的地方多留面，小的地方先减。"""
    if w is None or g.tris <= tris:
        return decimate(g, tris)
    o = to_object(g)
    q = o.vertex_groups.new(name='w')
    b = np.clip(np.round((1 - np.asarray(w)) * 20), 1, 20).astype(int)     # 修改器里权重越大减得越狠，0 则完全不减
    for k in range(21):
        i = np.nonzero(b == k)[0]
        if len(i): q.add(i.tolist(), k / 20, 'REPLACE')
    m = o.modifiers.new('m', 'DECIMATE')
    m.ratio, m.use_collapse_triangulate, m.vertex_group, m.vertex_group_factor = tris / g.tris, True, 'w', power
    return from_object(o)


def finish_volume(vol, g, tris, blur=1.2, w=None, power=.0004):
    """密网 → 一级细节。减面后法线取距离场的平滑梯度。"""
    h = drop_slivers(thin(g, tris, w, power), 1e-9)
    return with_normals(h, vol.normal(h.v, blur))


def tone_to(base, target):
    """贴图底色 base（'#色'）要变成 target（线性色数组），返回乘色。"""
    return np.clip(np.asarray(target) / np.maximum(rgb(base), 1e-3), 0, 1)


def set_tint(lods, ao, rgbs, w=0.):
    """乘色 + 遮蔽 → tint；rig 写成静态。"""
    for g in lods:
        g.rig = np.zeros((len(g.v), 4)); g.rig[:, 3] = w if np.isscalar(w) else 0
    return [np.concatenate([np.clip(c, 0, 1), np.clip(a, 0, 1)[:, None]], 1) for c, a in zip(rgbs, ao)]


def turf(h, w, k, seed, pink=.7, green=.35, bright=1.):
    """老骨架的皮：藻垫短绒、粉色壳状珊瑚藻、露白的骨头。两方向无缝，k 为超采样倍数。返回 颜色、起伏（像素为单位的高）、粗糙度。"""
    a, b, f, ff = pnoise((h, w), 42 * k, seed, 3), pnoise((h, w), 30 * k, seed + 1, 3), pnoise((h, w), 5 * k, seed + 2, 2), pnoise((h, w), 2.4 * k, seed + 3)
    c = ramp(a * .5 + .5 + f * .12, [(0, '#33301f'), (.35, '#5a5236'), (.65, '#7b7150'), (1, '#a2987a')])
    p = smoothstep(.22, .55, b + f * .12) * pink
    c = mix(c, rgb('#b07884') * (1 + .16 * f + .10 * ff)[..., None], p[..., None])
    c = mix(c, rgb('#d8b3b4'), (smoothstep(.62, .95, b + f * .1) * pink * .6)[..., None])
    c = mix(c, rgb('#5f6c34') * (1 + .3 * f)[..., None], (smoothstep(.35, .7, pnoise((h, w), 34 * k, seed + 5, 2)) * green)[..., None])
    c = c * (1 + ff * .12 * (1 - p) + f * .10)[..., None] * bright
    hh = (a * 5 + b * 2.5 * p + f * 1.5 + ff * .7 * (1 - p)) * k
    return np.clip(c, 0, 1), hh, np.clip(.88 - .16 * p + .05 * f, .5, .98)


def pores(w, h, mm, seed, cell, base, relief=.22, dark=.62, warm=(.92, .74, .52)):
    """滨珊瑚活皮（均质、两方向无缝）：一格一个浅凹坑，壁薄而亮，坑里褐黄，中间一点息肉。返回 颜色、起伏（毫米）、粗糙度。"""
    d1, d2, v = cells2((h, w), mm, mm, cell, seed, .50)
    e = d2 - d1
    a = pnoise((h, w), cell / mm * .5, seed + 1, 2) * .06
    pit = smoothstep(.10, .42, e + a) * smoothstep(.54, .20, d1 + a)
    dot = smoothstep(.17, .06, d1) * (.4 + .6 * v)
    n1 = pnoise((h, w), 3.0, seed + 2, 2)
    c = rgb(base) * (1 + .10 * (v - .5) + .04 * n1)[..., None]
    c = mix(c, c * np.array(warm) * dark, (pit * (1 - .55 * dot))[..., None])
    return np.clip(c, 0, 1), relief * (-pit * 1.3 + dot * .7 + .08 * n1), np.clip(.62 + .14 * pit + .04 * n1, .4, .95)


def halves(g):
    """按 mat 拆开顶点（交界处两边各有自己的乘色），法线保留。返回 网格、每顶点所属 mat。"""
    ps = [pick(g, g.mat == m) for m in np.unique(g.mat)]
    return join(*ps), np.concatenate([np.full(len(p.v), p.mat[0]) for p in ps])


def quads(P, closed=False):
    """顶点阵 (m,n,3) → 三角面，对角线交错。"""
    m, n = P.shape[:2]
    f = []
    for i in range(m - 1):
        for j in range(n - (0 if closed else 1)):
            j1 = (j + 1) % n
            a, b, c, d = i * n + j, i * n + j1, (i + 1) * n + j1, (i + 1) * n + j
            f += [(a, b, c), (a, c, d)] if (i + j) & 1 else [(a, b, d), (b, c, d)]
    return np.array(f)


def outward_faces(g, ctr):
    """每个面都朝离开 ctr（每面一个参考点）的一侧。"""
    a, b, c = (g.v[g.f[:, q]] for q in range(3))
    bad = (np.cross(b - a, c - a) * ((a + b + c) / 3 - ctr)).sum(1) < 0
    g.f = g.f.copy(); g.f[bad] = g.f[bad][:, ::-1]
    if g.uv is not None:
        g.uv = g.uv.copy(); g.uv[bad] = g.uv[bad][:, ::-1]
    return g


def rods(P0, P1, r0, r1, n, cap=.8, rings=1):
    """一批直棱柱指枝（粗级别用）：根 P0 梢 P1，n 棱，梢上一个小尖顶。"""
    k = len(P0)
    ax = P1 - P0; L = np.linalg.norm(ax, axis=1, keepdims=True); ax = ax / np.maximum(L, 1e-9)
    ref = np.where(np.abs(ax[:, 1:2]) < .9, [[0, 1., 0]], [[1., 0, 0]])
    s = np.cross(ax, ref); s /= np.linalg.norm(s, axis=1, keepdims=True); t = np.cross(ax, s)
    a = np.arange(n) / n * tau + np.arange(k)[:, None] * 2.4
    ring = np.cos(a)[..., None] * s[:, None] + np.sin(a)[..., None] * t[:, None]
    r0, r1 = np.broadcast_to(r0, (k,)), np.broadcast_to(r1, (k,))
    V = np.concatenate([P0[:, None] + ring * r0[:, None, None], P1[:, None] - ax[:, None] * (r1 * cap * .75)[:, None, None] + ring * r1[:, None, None], (P1 + ax * (r1 * cap * .25)[:, None])[:, None]], 1)
    o, F, C = np.arange(k) * (2 * n + 1), [], []
    for j in range(n):
        j1 = (j + 1) % n
        F += [np.stack([o + j, o + j1, o + n + j1], 1), np.stack([o + j, o + n + j1, o + n + j], 1), np.stack([o + n + j, o + n + j1, o + 2 * n], 1)]
        C += [(P0 + P1) / 2] * 3
    return outward_faces(Geo(V.reshape(-1, 3), np.concatenate(F)), np.concatenate(C))


# ------------------------------------------------------------------ 薄片：一张中面加厚度，正反两面与圆边
def sheet(P, XY, thick, tint_f, tint_b, mats=(0, 1), lip=.6):
    """中面 P (m,n,3)，行 0 为根、末行为边缘；XY (m,n,2) 连续平面坐标；thick (m,n) 厚度。
    正面在法线 dP/du×dP/dv 一侧。返回正面、反面两张（顶点在边缘处重合，法线外翻成圆边），mat 用 mats。"""
    Pu, Pv = np.gradient(P, axis=1), np.gradient(P, axis=0)
    N = np.cross(Pu, Pv); N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-12)
    m, n = P.shape[:2]
    e = Pv[-1] / np.maximum(np.linalg.norm(Pv[-1], axis=-1, keepdims=True), 1e-9)      # 边缘朝外的方向
    out = []
    for sgn, tint, mat in ((1, tint_f, mats[0]), (-1, tint_b, mats[1])):
        Q = P + N * thick[..., None] * .5 * sgn
        edge = P[-1] + e * thick[-1, :, None] * .5          # 边缘中线再往外鼓半个厚度
        Q = np.concatenate([Q, edge[None]])
        nn = np.concatenate([N * sgn, e[None]])
        nn[-2] = nn[-2] * (1 - lip * .45) + e * lip * .45
        X = np.concatenate([XY, (XY[-1] + (XY[-1] - XY[-2]) / np.maximum(np.linalg.norm(XY[-1] - XY[-2], axis=-1, keepdims=True), 1e-9) * thick[-1, :, None] * .7)[None]])
        f = quads(Q)
        a, b, c = (Q.reshape(-1, 3)[f[:, q]] for q in range(3))
        d = (np.cross(b - a, c - a) * nn.reshape(-1, 3)[f[:, 0]]).sum(1)
        f = np.where((d < 0)[:, None], f[:, ::-1], f)
        g = NGeo(Q.reshape(-1, 3), f, None, None, mat)
        g.vn = nn.reshape(-1, 3) / np.linalg.norm(nn.reshape(-1, 3), axis=1, keepdims=True)
        g.rig[:, :3] = np.concatenate([tint, tint[-1:]]).reshape(-1, 3); g.rig[:, 3] = 1
        out.append((g, X.reshape(-1, 2)))
    return out


# ------------------------------------------------------------------ 不切网格的无缝平铺：贴图块 = 一个周期 + 四周留边
def padtile(g, XY, box, M, pad):
    """box 为贴图块（比例），M 整边米数，pad 四周留边（米）。每个面按重心归到一格，伸出去的部分落在留边里，图案处处相接。"""
    size = np.array([box[2] - box[0], box[3] - box[1]]) * M
    pad = np.broadcast_to(np.asarray(pad, float), (2,))
    per = size - 2 * pad
    t = XY[g.f]
    t = t - np.floor(t.mean(1, keepdims=True) / per) * per + pad
    lo, hi = t.min(1, keepdims=True), t.max(1, keepdims=True)
    e = M / 1024 * .7
    k = np.minimum(1, ((size - 2 * e) / np.maximum(hi - lo, 1e-9)).min(-1, keepdims=True))     # 太大的面缩小塞进去
    c = (lo + hi) / 2
    h = (hi - lo) / 2 * k
    c2 = np.clip(c, h + e, size - h - e)
    g = g.copy()
    g.uv = (c2 + (t - c) * k) / M + np.array(box[:2])
    return g


def padded(cnr, pad):
    """贴图三件套四周补上无缝留边（像素，可分别给 x、y）。"""
    px, py = (pad, pad) if np.isscalar(pad) else pad
    return tuple(np.pad(q, ((py, py), (px, px)) + ((0, 0),) * (q.ndim - 2), mode='wrap') for q in cnr)


def cut_iso(g, s, lv=.5):
    """沿顶点标量 s 的等值线切开三角形，活体和死骨架的边界就是一条顺滑的线。返回新网格（mat=s>lv 的一侧为 1）和新的 s。"""
    s = np.where(np.abs(s - lv) < .03, lv, s)               # 离线很近的顶点直接算在线上，不出碎三角
    v, sv, F, M, cut = [p for p in g.v], list(s), [], [], {}
    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in cut:
            t = (lv - sv[k[0]]) / (sv[k[1]] - sv[k[0]])
            cut[k] = len(v); v.append(v[k[0]] + (v[k[1]] - v[k[0]]) * t); sv.append(lv)
        return cut[k]
    for f in g.f:
        d = [sv[i] - lv for i in f]
        if min(d) >= 0 or max(d) <= 0:
            F.append(tuple(f)); M.append(int(max(d) > 0)); continue
        on = [i for i in range(3) if d[i] == 0]
        if on:
            i = on[0]; a, b, c = f[i], f[(i + 1) % 3], f[(i + 2) % 3]
            e = mid(b, c); F += [(a, b, e), (a, e, c)]; M += [int(sv[b] > lv), int(sv[c] > lv)]
        else:
            q = [x > 0 for x in d]
            i = next(i for i in range(3) if q[i] != q[(i + 1) % 3] and q[i] != q[(i + 2) % 3])
            a, b, c = f[i], f[(i + 1) % 3], f[(i + 2) % 3]
            e, h = mid(a, b), mid(a, c)
            F += [(a, e, h), (e, b, c), (e, c, h)]; M += [int(sv[a] > lv), int(sv[b] > lv), int(sv[b] > lv)]
    return Geo(np.array(v), np.array(F), None, None, np.array(M)), np.array(sv)


def trace_lines(R, rim, gap, seed, amp=(2.6, 1.5), wave=(.15, .065), turn=.8, span=(.03, .13), st=.006, near=.62, least=7):
    """在半径 R 的底面上顺着噪声方向场铺互不相交的线：并行、转折、顶到别的线就停。返回每条 (n,2)。"""
    rng = np.random.default_rng(seed)
    out, pts, own = [], np.zeros((0, 2)), np.zeros(0, int)
    def ang(p):
        q = np.array([[p[0], 0, p[1]]])
        return amp[0] * noise(q, wave[0], seed)[0] + amp[1] * noise(q, wave[1], seed + 1)[0] + turn
    cand = scatter(R * 2.3, R * 2.3, gap * .4, gap * .5, seed, False)[:, :2] - R * 1.15
    cand = cand[np.argsort(rng.random(len(cand)))]
    def free(p, me, g):
        return not len(pts) or np.sqrt(((pts - p) ** 2).sum(1))[own != me].min(initial=9) > g
    for c in cand:
        if np.hypot(*c) > R * .92 * rim(math.atan2(c[1], c[0])) or not free(c, -1, gap):
            continue
        me, arms, lim = len(out), [], rng.uniform(*span)
        for sg in (1, -1):
            p, path = c.copy(), []
            for i in range(int(lim / st)):
                a = ang(p); p = p + sg * st * np.array([math.cos(a), math.sin(a)])
                if np.hypot(*p) > R * rim(math.atan2(p[1], p[0])) or not free(p, me, gap * near):
                    break
                path.append(p)
            arms.append(path)
        line = np.array(arms[1][::-1] + [c] + arms[0])
        if len(line) >= least:
            out.append(line); pts = np.concatenate([pts, line]); own = np.r_[own, np.full(len(line), me)]
    return out
