"""帕劳 · 模型工具箱（Blender 4.5 的 bpy + numpy）。

运行环境：%TEMP%\\cave-mail-blend\\Scripts\\python.exe（内含 bpy、numpy 1.26），
scipy / skimage / cv2 / numba 借用系统 Python 的库目录。每个模型是一个小脚本：
    from seakit import *
约定：米制；动物吻端朝 +X，背朝 +Y，右侧为 +Z；植物、珊瑚根部在原点，朝 +Y 生长，根部往下多埋 5% 高度。
输出到 ocean/assets/models/<name>.{json,bin} 与 <name>_{c,n,r}.webp，游戏里由 SeaModels 读取。
"""
import sys, os, json, math, pathlib, tempfile, time
for _p in (r'C:/Users/1/AppData/Local/Programs/Python/Python311/Lib/site-packages', r'C:/Users/1/AppData/Roaming/Python/Python311/site-packages'):
    if _p not in sys.path:
        sys.path.append(_p)
import numpy as np
import numba
from scipy import ndimage as ndi
from scipy.interpolate import PchipInterpolator, CubicSpline
from skimage import measure
from PIL import Image
import bpy

ROOT = pathlib.Path(__file__).resolve().parents[1]
MODELS = ROOT / 'assets' / 'models'
PREVIEW = pathlib.Path(os.environ.get('SEA_PREVIEW', ROOT / 'out' / 'preview'))
tau = 2 * math.pi


# ------------------------------------------------------------------ 数学与噪声
def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def curve(xs, ys, kind='pchip'):
    """一维控制曲线。pchip 不会过冲，cubic 更圆滑。"""
    f = PchipInterpolator(xs, ys) if kind == 'pchip' else CubicSpline(xs, ys)
    lo, hi = min(xs), max(xs)
    return lambda x: f(np.clip(x, lo, hi))


@numba.njit(parallel=True, fastmath=True, cache=True)
def _noise3(p, seed):
    n = p.shape[0]
    out = np.empty(n)
    for i in numba.prange(n):
        x, y, z = p[i, 0], p[i, 1], p[i, 2]
        ix, iy, iz = int(np.floor(x)), int(np.floor(y)), int(np.floor(z))
        fx, fy, fz = x - ix, y - iy, z - iz
        u, v, w = fx**3 * (fx * (fx * 6 - 15) + 10), fy**3 * (fy * (fy * 6 - 15) + 10), fz**3 * (fz * (fz * 6 - 15) + 10)
        r = 0.
        for a in range(2):
            for b in range(2):
                for c in range(2):
                    h = ((ix + a) * 374761393 + (iy + b) * 668265263 + (iz + c) * 1274126177 + seed * 1442695041) & 0xffffffff
                    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
                    h ^= h >> 16
                    t = (h & 0xffff) / 65536. * 6.283185307
                    s = ((h >> 16) & 0xffff) / 32768. - 1
                    q = np.sqrt(max(0., 1 - s * s))
                    r += (q * np.cos(t) * (fx - a) + q * np.sin(t) * (fy - b) + s * (fz - c)) * (u if a else 1 - u) * (v if b else 1 - v) * (w if c else 1 - w)
        out[i] = r * 1.55
    return out


def noise(p, scale=1., seed=0):
    """三维梯度噪声，约 -1..1。p: (...,3)，scale 为特征尺寸（米）。"""
    p = np.asarray(p, float)
    return _noise3(np.ascontiguousarray(p.reshape(-1, 3) / scale), seed).reshape(p.shape[:-1])


def fbm(p, scale=1., seed=0, octaves=4, gain=.5):
    s, a, t = 0, 1, 0
    for o in range(octaves):
        s = s + a * noise(np.asarray(p, float) + o * 13.7 * scale, scale, seed + o)
        t += a
        a *= gain
        scale /= 2.03
    return s / t


@numba.njit(parallel=True, fastmath=True, cache=True)
def _worley(p, seed, jitter):
    n = p.shape[0]
    out = np.empty((n, 3))
    for i in numba.prange(n):
        x, y, z = p[i, 0], p[i, 1], p[i, 2]
        ix, iy, iz = int(np.floor(x)), int(np.floor(y)), int(np.floor(z))
        d1, d2, idv = 1e9, 1e9, 0.
        for a in range(-1, 2):
            for b in range(-1, 2):
                for c in range(-1, 2):
                    h = ((ix + a) * 374761393 + (iy + b) * 668265263 + (iz + c) * 1274126177 + seed * 1442695041) & 0xffffffff
                    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
                    h ^= h >> 16
                    h2 = (h * 2246822519) & 0xffffffff
                    h2 ^= h2 >> 15
                    px = ix + a + .5 + jitter * ((h & 1023) / 1023. - .5)
                    py = iy + b + .5 + jitter * (((h >> 10) & 1023) / 1023. - .5)
                    pz = iz + c + .5 + jitter * ((h2 & 1023) / 1023. - .5)
                    d = (px - x)**2 + (py - y)**2 + (pz - z)**2
                    if d < d1:
                        d2 = d1
                        d1 = d
                        idv = ((h2 >> 10) & 4095) / 4095.
                    elif d < d2:
                        d2 = d
        out[i, 0], out[i, 1], out[i, 2] = np.sqrt(d1), np.sqrt(d2), idv
    return out


def worley(p, scale=1., seed=0, jitter=1.):
    """细胞噪声：返回 (到最近点距离, 到次近点距离, 细胞随机值)，距离以 scale 为单位。鳞片、珊瑚杯、龟甲纹用它。"""
    p = np.asarray(p, float)
    r = _worley(np.ascontiguousarray(p.reshape(-1, 3) / scale), seed, jitter).reshape(p.shape[:-1] + (3,))
    return r[..., 0], r[..., 1], r[..., 2]


def rgb(hexes):
    """'#rrggbb' → 线性 0..1。调色一律写屏幕上看到的颜色。"""
    h = hexes.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255.
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


def ramp(t, stops):
    """渐变：stops=[(位置,'#色'),…]，t 任意形状。"""
    xs = [s[0] for s in stops]
    cs = np.array([rgb(s[1]) if isinstance(s[1], str) else s[1] for s in stops])
    return np.stack([np.interp(t, xs, cs[:, k]) for k in range(3)], -1)


# ------------------------------------------------------------------ 距离场（内部为负）
def length(p):
    return np.sqrt((p ** 2).sum(-1))


def sd_sphere(p, c, r):
    return length(p - np.asarray(c, float)) - r


def sd_ellipsoid(p, c, r):
    q, r = p - np.asarray(c, float), np.asarray(r, float)
    k0, k1 = length(q / r), length(q / (r * r))
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def sd_capsule(p, a, b, ra, rb=None):
    """两端半径不同的胶囊。"""
    a, b = np.asarray(a, float), np.asarray(b, float)
    rb = ra if rb is None else rb
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab + 1e-12), 0, 1)
    return length(p - a - t[..., None] * ab) - (ra + (rb - ra) * t)


def sd_tube(p, pts, radii):
    """沿折线的变径管，pts (n,3)，radii 标量或 n 个。"""
    pts = np.asarray(pts, float)
    radii = np.broadcast_to(radii, (len(pts),))
    d = np.full(p.shape[:-1], 1e9)
    for i in range(len(pts) - 1):
        d = np.minimum(d, sd_capsule(p, pts[i], pts[i + 1], radii[i], radii[i + 1]))
    return d


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * .25


def smax(a, b, k):
    return -smin(-a, -b, k)


def rot(axis, ang):
    axis = np.asarray(axis, float) / np.linalg.norm(axis)
    x, y, z = axis
    c, s, t = math.cos(ang), math.sin(ang), 1 - math.cos(ang)
    return np.array([[t * x * x + c, t * x * y - s * z, t * x * z + s * y], [t * x * y + s * z, t * y * y + c, t * y * z - s * x], [t * x * z - s * y, t * y * z + s * x, t * z * z + c]])


# ------------------------------------------------------------------ 网格
class Geo:
    """v (n,3)、f (m,3)、uv 每角 (m,3,2)、rig 每顶点 (n,4) 0..1、mat 每面整数（给上色函数区分部位）。"""

    def __init__(self, v, f, uv=None, rig=None, mat=None):
        self.v = np.asarray(v, float)
        self.f = np.asarray(f, np.int64).reshape(-1, 3)
        self.uv = None if uv is None else np.asarray(uv, float)
        self.rig = np.zeros((len(self.v), 4)) if rig is None else np.asarray(rig, float)
        self.mat = np.zeros(len(self.f), int) if mat is None else np.broadcast_to(np.asarray(mat, int), (len(self.f),)).copy()

    def copy(self):
        return Geo(self.v.copy(), self.f.copy(), None if self.uv is None else self.uv.copy(), self.rig.copy(), self.mat.copy())

    def moved(self, m=None, t=(0, 0, 0), s=1):
        g = self.copy()
        g.v = (g.v * s) @ (np.eye(3) if m is None else np.asarray(m)).T + np.asarray(t, float)
        return g

    def mirrored(self, axis=2):
        g = self.copy()
        g.v[:, axis] *= -1
        g.f = g.f[:, ::-1]
        if g.uv is not None:
            g.uv = g.uv[:, ::-1]
        return g

    def normals(self):
        a, b, c = (self.v[self.f[:, k]] for k in range(3))
        fn = np.cross(b - a, c - a)
        n = np.zeros_like(self.v)
        for k in range(3):
            np.add.at(n, self.f[:, k], fn)
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

    def smoothed(self, times=1, lam=.5, mu=-.53, keep=None):
        """Taubin 平滑，不缩水。keep 为 True 的顶点不动。"""
        from scipy.sparse import coo_matrix
        g, n = self.copy(), len(self.v)
        i = np.r_[g.f[:, 0], g.f[:, 1], g.f[:, 2]]
        j = np.r_[g.f[:, 1], g.f[:, 2], g.f[:, 0]]
        w = coo_matrix((np.ones(len(i) * 2), (np.r_[i, j], np.r_[j, i])), (n, n)).tocsr()
        w.data[:] = 1
        deg = np.maximum(np.asarray(w.sum(1)).ravel(), 1)[:, None]
        for _ in range(times):
            for k in (lam, mu):
                d = (w @ g.v) / deg - g.v
                if keep is not None:
                    d[keep] = 0
                g.v = g.v + k * d
        return g

    @property
    def tris(self):
        return len(self.f)


def join(*geos):
    geos = [g for g in geos if g is not None and len(g.f)]
    off, v, f, uv, rig, mat = 0, [], [], [], [], []
    has = all(g.uv is not None for g in geos)
    for g in geos:
        v.append(g.v); f.append(g.f + off); rig.append(g.rig); mat.append(g.mat)
        if has:
            uv.append(g.uv)
        off += len(g.v)
    return Geo(np.concatenate(v), np.concatenate(f), np.concatenate(uv) if has else None, np.concatenate(rig), np.concatenate(mat))


def grid(P, closed_u=False, closed_v=False, uv=None, mat=0, rig=None, flip=False):
    """参数曲面 P (nu,nv,3) → 网格。closed_v 时首尾相接（管、身体）。UV 默认按参数铺满，闭合方向自动补缝。"""
    nu, nv = P.shape[:2]
    iu, iv = np.arange(nu - (0 if closed_u else 1)), np.arange(nv - (0 if closed_v else 1))
    U, V = np.meshgrid(iu, iv, indexing='ij')
    U, V = U.ravel(), V.ravel()
    U1, V1 = (U + 1) % nu, (V + 1) % nv
    idx = lambda a, b: a * nv + b
    f = np.concatenate([np.stack([idx(U, V), idx(U1, V), idx(U1, V1)], 1), np.stack([idx(U, V), idx(U1, V1), idx(U, V1)], 1)])
    su, sv = nu - (0 if closed_u else 1), nv - (0 if closed_v else 1)
    c = lambda a, b: np.stack([a / su, b / sv], -1)
    tuv = np.concatenate([np.stack([c(U, V), c(U + 1, V), c(U + 1, V + 1)], 1), np.stack([c(U, V), c(U + 1, V + 1), c(U, V + 1)], 1)])
    if uv is not None:      # uv=(u0,v0,u1,v1) 在贴图里的矩形
        tuv = tuv * np.array([uv[2] - uv[0], uv[3] - uv[1]]) + np.array([uv[0], uv[1]])
    if flip:
        f, tuv = f[:, ::-1], tuv[:, ::-1]
    return Geo(P.reshape(-1, 3), f, tuv, None if rig is None else rig.reshape(-1, 4), mat)


def loft(x, cy, hh, hw, n=64, power=2., cz=0., twist=None):
    """沿 +X 的身体：x 站位（从尾到吻，递增），cy 中心高，hh 半高，hw 半宽，power 截面超椭圆指数（可逐站给）。
    返回 (nu,n,3)，首个角度在背脊，顺时针经右侧到腹部。交给 grid(P, closed_v=True)。"""
    x = np.asarray(x, float)
    cy, hh, hw, power, cz = (np.broadcast_to(np.asarray(q, float), x.shape) for q in (cy, hh, hw, power, cz))
    a = np.arange(n) / n * tau
    c, s = np.cos(a), np.sin(a)
    e = 2 / power[:, None]
    y = np.sign(c) * np.abs(c) ** e * hh[:, None] + cy[:, None]
    z = np.sign(s) * np.abs(s) ** e * hw[:, None] + cz[:, None]
    return np.stack([np.broadcast_to(x[:, None], y.shape), y, z], -1)


def tube(pts, radii, n=12, cap=True, mat=0, uv=None):
    """沿空间曲线的圆管（平行移动标架，不扭转）。"""
    pts = np.asarray(pts, float)
    r = np.broadcast_to(np.asarray(radii, float), (len(pts),))
    T = np.gradient(pts, axis=0)
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
    ref = np.array([0, 1, 0.]) if abs(T[0, 1]) < .9 else np.array([1., 0, 0])
    N = np.cross(T[0], ref)
    N /= np.linalg.norm(N)
    rows = []
    a = np.arange(n) / n * tau
    for i in range(len(pts)):
        N = N - T[i] * (N @ T[i])
        N /= max(np.linalg.norm(N), 1e-9)
        B = np.cross(T[i], N)
        rows.append(pts[i] + r[i] * (np.cos(a)[:, None] * N + np.sin(a)[:, None] * B))
    P = np.stack(rows)
    if cap:
        P = np.concatenate([np.repeat(pts[:1, None], n, 1), P, np.repeat(pts[-1:, None], n, 1)])
    return grid(P, closed_v=True, mat=mat, uv=uv, flip=True)


def from_sdf(fn, lo, hi, step, smooth=2, mat=0):
    """距离场（内部为负）→ 三角网格。fn 接收 (...,3)。分块求值，100³ 以上也可用。"""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    ax = [lo[k] + np.arange(n[k]) * step for k in range(3)]
    vol = np.empty(n, np.float32)
    for i0 in range(0, n[0], 24):
        g = np.stack(np.meshgrid(ax[0][i0:i0 + 24], ax[1], ax[2], indexing='ij'), -1)
        vol[i0:i0 + 24] = fn(g)
    v, f, _, _ = measure.marching_cubes(vol, 0, spacing=(step,) * 3)
    g = Geo(v + lo, f[:, ::-1] if _outward(v, f) < 0 else f, mat=mat)
    return g.smoothed(smooth) if smooth else g


def _outward(v, f):
    a, b, c = (v[f[:, k]] for k in range(3))
    return float(np.einsum('ij,ij->i', a, np.cross(b, c)).sum())


# ------------------------------------------------------------------ Blender 往返
def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def to_object(g, name='g'):
    me = bpy.data.meshes.new(name)
    me.from_pydata(g.v.tolist(), [], g.f.tolist())
    if g.uv is not None:
        lay = me.uv_layers.new(name='uv')
        lay.data.foreach_set('uv', g.uv.reshape(-1).astype(np.float32))
    at = me.attributes.new('rig', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', g.rig.reshape(-1).astype(np.float32))
    me.polygons.foreach_set('material_index', g.mat.astype(np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(len(g.f), bool))
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    for q in bpy.context.selected_objects:
        q.select_set(False)
    o.select_set(True)
    return o


def from_object(o, remove=True):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = o.evaluated_get(dg)
    me = ev.to_mesh()
    me.calc_loop_triangles()
    v = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', v)
    n = len(me.loop_triangles)
    f = np.empty(n * 3, np.int32); me.loop_triangles.foreach_get('vertices', f)
    lo = np.empty(n * 3, np.int32); me.loop_triangles.foreach_get('loops', lo)
    mi = np.empty(n, np.int32); me.loop_triangles.foreach_get('material_index', mi)
    uv = None
    if me.uv_layers:
        q = np.empty(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', q)
        uv = q.reshape(-1, 2)[lo].reshape(-1, 3, 2)
    rig = None
    if 'rig' in me.attributes:
        q = np.empty(len(me.vertices) * 4, np.float32); me.attributes['rig'].data.foreach_get('color', q)
        rig = q.reshape(-1, 4)
    g = Geo(v.reshape(-1, 3), f.reshape(-1, 3), uv, rig, mi)
    ev.to_mesh_clear()
    if remove:
        bpy.data.objects.remove(o, do_unlink=True)
    return g


def modify(g, kind, **kw):
    """套一个 Blender 修改器再取回。例：modify(g,'SUBSURF',levels=1)、modify(g,'SOLIDIFY',thickness=.01)"""
    o = to_object(g)
    m = o.modifiers.new('m', kind)
    for k, v in kw.items():
        setattr(m, k, v)
    return from_object(o)


def decimate(g, tris):
    if g.tris <= tris:
        return g.copy()
    return modify(g, 'DECIMATE', ratio=max(tris / g.tris, .001), use_collapse_triangulate=True)


def unwrap(g, angle=66, margin=.004):
    """自动展 UV。形体不规则（距离场出来的）时用；规则的放样直接用 grid 给的 UV。"""
    o = to_object(g)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin, area_weight=.3)
    bpy.ops.object.mode_set(mode='OBJECT')
    return from_object(o)


# ------------------------------------------------------------------ 贴图烘焙
@numba.njit(cache=True)
def _raster(uv, res, tri, bary):
    for t in range(uv.shape[0]):
        x0, y0 = uv[t, 0, 0] * res - .5, uv[t, 0, 1] * res - .5
        x1, y1 = uv[t, 1, 0] * res - .5, uv[t, 1, 1] * res - .5
        x2, y2 = uv[t, 2, 0] * res - .5, uv[t, 2, 1] * res - .5
        d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(d) < 1e-12:
            continue
        for y in range(max(0, int(np.floor(min(y0, y1, y2))) - 1), min(res - 1, int(np.ceil(max(y0, y1, y2))) + 1) + 1):
            for x in range(max(0, int(np.floor(min(x0, x1, x2))) - 1), min(res - 1, int(np.ceil(max(x0, x1, x2))) + 1) + 1):
                a = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / d
                b = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / d
                c = 1 - a - b
                m = min(a, b, c)
                if m >= -1e-6:
                    tri[y, x] = t
                    bary[y, x, 0], bary[y, x, 1], bary[y, x, 2] = a, b, c
                elif tri[y, x] < 0 and m > -.6:     # 边缘外扩半个像素，避免接缝
                    s = max(a, 0) + max(b, 0) + max(c, 0)
                    if s > 0:
                        tri[y, x] = -2 - t
                        bary[y, x, 0], bary[y, x, 1], bary[y, x, 2] = max(a, 0) / s, max(b, 0) / s, max(c, 0) / s


def bake(g, res, paint, height=None, bump=1.):
    """paint(P, N, info) → (颜色线性 (k,3), 粗糙度 (k,)) 或只给颜色；height(P, N, info) → 起伏（米）。
    P、N 为每个像素对应的物体空间位置与法线，info 有 rig (k,4)、mat (k,)、uv (k,2)。
    返回 dict(color, normal, rough) uint8 图。v=0 在图的下方（three.js flipY=true 的约定）。"""
    tri = np.full((res, res), -1, np.int64)
    bary = np.zeros((res, res, 3))
    _raster(g.uv.astype(float), res, tri, bary)
    hit = tri != -1
    t = np.where(tri[hit] < -1, -2 - tri[hit], tri[hit])
    b = bary[hit]
    n = g.normals()
    P = np.einsum('kij,ki->kj', g.v[g.f[t]], b)
    Nn = np.einsum('kij,ki->kj', n[g.f[t]], b)
    Nn /= np.maximum(np.linalg.norm(Nn, axis=1, keepdims=True), 1e-9)
    yy, xx = np.nonzero(hit)
    info = dict(rig=np.einsum('kij,ki->kj', g.rig[g.f[t]], b), mat=g.mat[t], uv=np.stack([(xx + .5) / res, (yy + .5) / res], 1))
    r = paint(P, Nn, info)
    col, rough = r if isinstance(r, tuple) else (r, np.full(len(P), .6))
    color = np.zeros((res, res, 3)); color[hit] = col
    rgh = np.zeros((res, res)); rgh[hit] = np.broadcast_to(rough, (len(P),))
    near = ndi.distance_transform_edt(~hit, return_distances=False, return_indices=True)
    color, rgh = color[tuple(near)], rgh[tuple(near)]
    normal = np.zeros((res, res, 3)); normal[..., 2] = 1
    if height is not None:
        h = np.zeros((res, res)); h[hit] = height(P, Nn, info)
        pos = np.zeros((res, res, 3)); pos[hit] = P
        h, pos = h[tuple(near)], pos[tuple(near)]
        same = lambda ax: (np.roll(np.where(hit, 1, 0), -1, ax) & np.roll(np.where(hit, 1, 0), 1, ax)).astype(bool)
        g_ = []
        for ax in (1, 0):
            dh = (np.roll(h, -1, ax) - np.roll(h, 1, ax))
            dp = np.linalg.norm(np.roll(pos, -1, ax) - np.roll(pos, 1, ax), axis=-1)
            med = np.median(dp[hit]) if hit.any() else 1
            ok = same(ax) & (dp < 6 * med + 1e-9) & (dp > med * .02)
            g_.append(np.where(ok, dh / np.maximum(dp, 1e-9), 0) * bump)
        normal = np.stack([-g_[0], -g_[1], np.ones_like(h)], -1)
        normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
        normal = normal[tuple(near)]
    up = lambda a: a[::-1]      # 图片第一行在上，v=1
    return dict(color=(srgb(up(color)) * 255 + .5).astype(np.uint8), normal=((up(normal) * .5 + .5) * 255 + .5).astype(np.uint8),
                rough=(np.clip(up(rgh), 0, 1) * 255 + .5).astype(np.uint8))


def ambient(g, samples=48, reach=None, floor=None):
    """逐顶点环境遮蔽 0..1（1 全开）。floor 给出 y 值时把地面也算进遮挡。"""
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    tree = BVHTree.FromPolygons(g.v.tolist(), g.f.tolist())
    n = g.normals()
    ext = np.ptp(g.v, 0).max()
    reach = reach or ext * .35
    k = np.arange(samples) + .5
    ph, z = k * 2.399963, 1 - k / samples
    r = np.sqrt(1 - z * z)
    D = np.stack([r * np.cos(ph), r * np.sin(ph), z], 1)
    out = np.empty(len(g.v))
    for i in range(len(g.v)):
        w = n[i]
        a = np.array([1., 0, 0]) if abs(w[0]) < .8 else np.array([0, 1., 0])
        u = np.cross(w, a); u /= np.linalg.norm(u)
        d = D[:, :1] * u + D[:, 1:2] * np.cross(w, u) + D[:, 2:] * w
        o = Vector(g.v[i] + w * ext * 1e-3)
        s = 0.
        for q in d:
            hit = tree.ray_cast(o, Vector(q), reach)
            dist = hit[3] if hit[0] is not None else reach
            if floor is not None and q[1] < 0:
                dist = min(dist, max((floor - o[1]) / q[1], 0))
            s += min(dist / reach, 1)
        out[i] = s / samples
    return np.clip(out, 0, 1)


# ------------------------------------------------------------------ 输出
def _weld(g):
    """按 (顶点, UV) 拆成 GPU 顶点。"""
    vi = g.f.reshape(-1)
    uv = np.zeros((len(vi), 2)) if g.uv is None else g.uv.reshape(-1, 2)
    key = np.concatenate([vi[:, None], np.round(uv * 65535).astype(np.int64)], 1)
    u, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return vi[first], uv[first], inv.reshape(-1, 3)


def export(name, lods, textures=None, tint=None, **meta):
    """lods：由细到粗的 Geo 列表（共用一套贴图）。tint：与 lods 对应的每顶点 (n,4) 0..1（RGB 乘色 + A 环境遮蔽），可省。
    meta 原样写进 json：rig='fish'|'shark'|…，length、speed 等。"""
    MODELS.mkdir(parents=True, exist_ok=True)
    blob, info = bytearray(), []
    allv = np.concatenate([g.v for g in lods])
    lo, hi = allv.min(0), allv.max(0)
    span = np.maximum(hi - lo, 1e-6)
    for k, g in enumerate(lods):
        src, uv, idx = _weld(g)
        n = g.normals()[src]
        pos = np.round((g.v[src] - lo) / span * 65535).astype('<u2')
        nor = np.round(n * 127).astype(np.int8)
        rig = np.round(np.clip(g.rig[src], 0, 1) * 255).astype(np.uint8)
        t = np.ones((len(src), 4)) if tint is None else np.asarray(tint[k])[src]
        col = np.round(np.clip(t, 0, 1) * 255).astype(np.uint8)
        big = len(src) > 65535
        rec = dict(nv=len(src), ni=idx.size, at={})
        for key, arr in (('pos', np.concatenate([pos, np.zeros((len(src), 1), '<u2')], 1)), ('nor', np.concatenate([nor, np.zeros((len(src), 1), np.int8)], 1)),
                         ('uv', np.round(np.clip(uv, 0, 1) * 65535).astype('<u2')), ('rig', rig), ('col', col), ('idx', idx.astype('<u4' if big else '<u2'))):
            while len(blob) % 4:
                blob.append(0)
            rec['at'][key] = len(blob)
            blob += arr.tobytes()
        rec['big'] = big
        info.append(rec)
    (MODELS / f'{name}.bin').write_bytes(bytes(blob))
    tex = {}
    for key, img in (textures or {}).items():
        short = {'color': 'c', 'normal': 'n', 'rough': 'r'}.get(key, key)
        img = np.asarray(img)
        Image.fromarray(img).save(MODELS / f'{name}_{short}.webp', quality={'normal': 90, 'rough': 80}.get(key, 88), method=6)
        tex[short] = f'{name}_{short}.webp'
    doc = dict(name=name, lo=lo.tolist(), span=span.tolist(), lods=info, tex=tex, meta=meta)
    (MODELS / f'{name}.json').write_text(json.dumps(doc, ensure_ascii=False), encoding='utf8')
    size = len(blob) + sum((MODELS / t).stat().st_size for t in tex.values())
    print(f"{name}: {' / '.join(str(g.tris) for g in lods)} 三角形, {size // 1024} KB")


def preview(name, g, textures=None, tint=None, views=((35, 18), (90, 4), (0, 80), (200, -14)), size=640, bg='#2a5568', alpha=False):
    """多视图渲染存到 PREVIEW/<name>.png。views=[(方位角, 仰角[, 放大倍数, (x,y,z) 看向的点])]，
    0° 看侧面（从 +Z 看），90° 看正脸。特写例：(60, 10, 4, (.4, .05, 0))。"""
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    pr = bpy.context.preferences.addons.get('cycles') or (bpy.ops.preferences.addon_enable(module='cycles') and bpy.context.preferences.addons['cycles'])
    try:
        pr.preferences.compute_device_type = 'OPTIX'; pr.preferences.get_devices()
        for d in pr.preferences.devices:
            d.use = d.type == 'OPTIX'
        sc.cycles.device = 'GPU'
    except Exception as e:
        print('GPU 不可用', e)
    sc.cycles.samples, sc.cycles.use_denoising = 48, True
    sc.render.resolution_x = sc.render.resolution_y = size
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (*rgb(bg), 1); w.node_tree.nodes['Background'].inputs[1].default_value = .9
    o = to_object(g, name)
    o.data.transform(__import__('mathutils').Matrix.Rotation(math.pi / 2, 4, 'X'))      # y 向上 → Blender 的 z 向上
    m = bpy.data.materials.new('m'); m.use_nodes = True
    nt, bs = m.node_tree, m.node_tree.nodes['Principled BSDF']
    bs.inputs['Roughness'].default_value = .55
    tmp = pathlib.Path(tempfile.mkdtemp())
    def image(key, linear):
        Image.fromarray(np.asarray(textures[key])).save(tmp / f'{key}.png')
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(str(tmp / f'{key}.png'))
        if linear:
            n.image.colorspace_settings.name = 'Non-Color'
        return n
    src = None
    if textures and 'color' in textures:
        c = image('color', False); src = c.outputs['Color']
        if alpha:
            nt.links.new(c.outputs['Alpha'], bs.inputs['Alpha'])
        if 'rough' in textures:
            nt.links.new(image('rough', True).outputs['Color'], bs.inputs['Roughness'])
        if 'normal' in textures:
            nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(image('normal', True).outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
    if tint is not None:
        at = o.data.attributes.new('tint', 'FLOAT_COLOR', 'POINT')
        q = np.asarray(tint, np.float32).copy(); q[:, :3] *= q[:, 3:]; q[:, 3] = 1
        at.data.foreach_set('color', q.reshape(-1))
        a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'tint'
        if src is None:
            src = a.outputs['Color']
        else:
            mx = nt.nodes.new('ShaderNodeMixRGB'); mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
            nt.links.new(src, mx.inputs[1]); nt.links.new(a.outputs['Color'], mx.inputs[2]); src = mx.outputs['Color']
    if src is not None:
        nt.links.new(src, bs.inputs['Base Color'])
    o.data.materials.clear(); o.data.materials.append(m)
    o.data.polygons.foreach_set('material_index', np.zeros(len(o.data.polygons), np.int32))
    lo, hi = g.v.min(0), g.v.max(0)
    ctr, rad = (lo + hi) / 2, np.linalg.norm(hi - lo) / 2
    from mathutils import Vector
    ctr = Vector((ctr[0], -ctr[2], ctr[1]))
    for e, d, s, col in ((3.2, (-.4, -.5, 1), 2.2, (1, .97, .9)), (1.1, (.9, .7, .25), 3, (.55, .8, 1)), (.6, (.1, -1, -.4), 3, (.6, .85, .9))):
        l = bpy.data.lights.new('k', 'AREA'); l.energy = e * 60 * rad * rad; l.size = s * rad; l.color = col
        q = bpy.data.objects.new('k', l); sc.collection.objects.link(q)
        q.location = ctr + Vector(d).normalized() * rad * 4
        q.rotation_euler = (ctr - q.location).to_track_quat('-Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    cam.lens = 60; cam.clip_start = rad * .01; cam.clip_end = rad * 40
    shots = []
    for i, view in enumerate(views):
        a, e = math.radians(view[0] - 90), math.radians(view[1])
        zoom = view[2] if len(view) > 2 else 1
        at = Vector((view[3][0], -view[3][2], view[3][1])) if len(view) > 3 else ctr
        co.location = at + Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e))) * rad * max(2.75 / zoom, .3)
        co.rotation_euler = (at - co.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = str(tmp / f'v{i}.png')
        bpy.ops.render.render(write_still=True)
        shots.append(Image.open(tmp / f'v{i}.png').convert('RGB'))
    cols = 2 if len(shots) > 1 else 1
    sheet = Image.new('RGB', (size * cols, size * ((len(shots) + cols - 1) // cols)))
    for i, s in enumerate(shots):
        sheet.paste(s, (size * (i % cols), size * (i // cols)))
    PREVIEW.mkdir(parents=True, exist_ok=True)
    sheet.save(PREVIEW / f'{name}.png')
    print('预览', PREVIEW / f'{name}.png')
