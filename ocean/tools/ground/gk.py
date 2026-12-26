import sys, os, math, time, pathlib
os.environ.setdefault('NUMBA_NUM_THREADS', '8')
os.environ.setdefault('OPENBLAS_NUM_THREADS', '4')
for _p in (r'C:/Users/1/AppData/Local/Programs/Python/Python311/Lib/site-packages', r'C:/Users/1/AppData/Roaming/Python/Python311/site-packages'):
    if _p not in sys.path:
        sys.path.append(_p)
import numpy as np
from numba import njit, prange
from scipy import ndimage as ndi
from scipy import fft as sfft
from PIL import Image

tau = 2 * math.pi


# ------------------------------------------------------------------ 噪声（全部按瓦片周期）
@njit(inline='always')
def _h(ix, iy, s):
    h = (ix * 374761393 + iy * 668265263 + s * 1442695041) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    return h ^ (h >> 16)


@njit(parallel=True, fastmath=True, cache=True)
def _pn(x, y, px, py, seed):
    """周期梯度噪声，约 -1..1。"""
    H, W = x.shape
    o = np.empty((H, W), np.float32)
    for j in prange(H):
        for i in range(W):
            X, Y = x[j, i], y[j, i]
            ix, iy = int(np.floor(X)), int(np.floor(Y))
            fx, fy = X - ix, Y - iy
            u, v = fx * fx * fx * (fx * (fx * 6 - 15) + 10), fy * fy * fy * (fy * (fy * 6 - 15) + 10)
            r = 0.
            for b in range(2):
                for a in range(2):
                    t = (_h((ix + a) % px, (iy + b) % py, seed) & 0xffff) * 9.587379924285257e-05
                    r += (np.cos(t) * (fx - a) + np.sin(t) * (fy - b)) * (u if a else 1 - u) * (v if b else 1 - v)
            o[j, i] = r * 1.6
    return o


@njit(parallel=True, fastmath=True, cache=True)
def _wo(x, y, px, py, seed, jit):
    """周期细胞噪声：F1、F2、细胞随机数、到最近点的向量。"""
    H, W = x.shape
    o = np.empty((5, H, W), np.float32)
    for j in prange(H):
        for i in range(W):
            X, Y = x[j, i], y[j, i]
            ix, iy = int(np.floor(X)), int(np.floor(Y))
            d1, d2, c, ex, ey = 1e9, 1e9, 0., 0., 0.
            for b in range(-2, 3):
                for a in range(-2, 3):
                    h = _h((ix + a) % px, (iy + b) % py, seed)
                    dx = ix + a + .5 + jit * ((h & 0xfff) / 4095. - .5) - X
                    dy = iy + b + .5 + jit * (((h >> 12) & 0xfff) / 4095. - .5) - Y
                    d = dx * dx + dy * dy
                    if d < d1:
                        d2 = d1; d1 = d
                        c = (_h(h & 0xffff, h >> 16, 77) & 0xfffff) / 1048575.
                        ex = dx; ey = dy
                    elif d < d2:
                        d2 = d
            o[0, j, i] = np.sqrt(d1); o[1, j, i] = np.sqrt(d2); o[2, j, i] = c; o[3, j, i] = ex; o[4, j, i] = ey
    return o


def pn(u, v, f, seed=0, fy=None):
    """u v 为瓦片坐标（0..1 一周，可先扭曲），f 为每瓦片的格数（整数）。"""
    f = max(1, int(round(f)))
    fy = f if fy is None else max(1, int(round(fy)))
    k = seed * 1.618
    return _pn((u * f + (k * 7.31) % 1).astype(np.float32), (v * fy + (k * 3.77) % 1).astype(np.float32), f, fy, seed)


def fb(u, v, f, seed=0, oct=5, gain=.5, kind='n', lac=2., fy=None):
    """分形噪声。kind: n 普通 / r 尖脊 / b 圆包。返回约 -1..1（r、b 约 0..1）。"""
    s, a, t = 0, 1., 0.
    for o in range(oct):
        n = pn(u, v, f * lac ** o, seed * 31 + o * 7 + 1, None if fy is None else fy * lac ** o)
        if kind == 'r':
            n = (1 - np.minimum(np.abs(n) * 1.5, 1)) ** 2
        elif kind == 'b':
            n = np.minimum(np.abs(n) * 1.5, 1)
        s = s + a * n
        t += a
        a *= gain
    return s / t if kind != 'n' else s / math.sqrt(sum(gain ** (2 * o) for o in range(oct))) * .9


def wo(u, v, f, seed=0, jit=1., fy=None):
    f = max(1, int(round(f)))
    fy = f if fy is None else max(1, int(round(fy)))
    return _wo((u * f).astype(np.float32), (v * fy).astype(np.float32), f, fy, seed, jit)


def grid(n):
    a = (np.arange(n, dtype=np.float32) + .5) / n
    return np.meshgrid(a, a)


def blur(a, s):
    """周期高斯模糊，s 为像素。"""
    if s < .3:
        return a
    if s < 6:
        return ndi.gaussian_filter(a, s, mode='wrap', truncate=3.5)
    h, w = a.shape
    fy, fx = sfft.fftfreq(h)[:, None], sfft.rfftfreq(w)[None]
    return sfft.irfft2(sfft.rfft2(a.astype(np.float32), workers=4) * np.exp(-2 * (math.pi * s) ** 2 * (fx * fx + fy * fy)).astype(np.float32), (h, w), workers=4).astype(np.float32)


@njit(parallel=True, fastmath=True, cache=True)
def _samp(a, x, y):
    H, W = a.shape
    o = np.empty(x.shape, np.float32)
    for j in prange(x.shape[0]):
        for i in range(x.shape[1]):
            X, Y = x[j, i], y[j, i]
            ix, iy = int(np.floor(X)), int(np.floor(Y))
            fx, fy = X - ix, Y - iy
            x0, x1, y0, y1 = ix % W, (ix + 1) % W, iy % H, (iy + 1) % H
            o[j, i] = (a[y0, x0] * (1 - fx) + a[y0, x1] * fx) * (1 - fy) + (a[y1, x0] * (1 - fx) + a[y1, x1] * fx) * fy
    return o


def samp(a, u, v):
    """按瓦片坐标双线性取样（周期）。"""
    h, w = a.shape
    return _samp(a.astype(np.float32), (u * w - .5).astype(np.float32), (v * h - .5).astype(np.float32))


# ------------------------------------------------------------------ 溶蚀与生长：抛物面包络（周期）
@njit(fastmath=True, cache=True)
def _env1(f, n, a, out, v, z, idx):
    k = 0
    v[0] = 0; z[0] = -1e20; z[1] = 1e20
    for q in range(1, n):
        s = ((f[q] + a * q * q) - (f[v[k]] + a * v[k] * v[k])) / (2 * a * (q - v[k]))
        while s <= z[k]:
            k -= 1
            s = ((f[q] + a * q * q) - (f[v[k]] + a * v[k] * v[k])) / (2 * a * (q - v[k]))
        k += 1
        v[k] = q; z[k] = s; z[k + 1] = 1e20
    k = 0
    for q in range(n):
        while z[k + 1] < q:
            k += 1
        out[q] = a * (q - v[k]) ** 2 + f[v[k]]
        idx[q] = v[k]


@njit(parallel=True, fastmath=True, cache=True)
def _env(h, ax, ay):
    H, W = h.shape
    rng = h.max() - h.min()
    px, py = min(W, int(np.sqrt(rng / ax)) + 3), min(H, int(np.sqrt(rng / ay)) + 3)
    t = np.empty((H, W), np.float32); o = np.empty((H, W), np.float32)
    ix = np.empty((H, W), np.int32); src = np.empty((H, W), np.int64)
    for j in prange(H):
        n = W + 2 * px
        f = np.empty(n); r = np.empty(n); v = np.empty(n + 1, np.int64); z = np.empty(n + 2); q = np.empty(n, np.int64)
        for i in range(n):
            f[i] = h[j, (i - px) % W]
        _env1(f, n, ax, r, v, z, q)
        for i in range(W):
            t[j, i] = r[i + px]; ix[j, i] = (q[i + px] - px) % W
    for i in prange(W):
        n = H + 2 * py
        f = np.empty(n); r = np.empty(n); v = np.empty(n + 1, np.int64); z = np.empty(n + 2); q = np.empty(n, np.int64)
        for j in range(n):
            f[j] = t[(j - py) % H, i]
        _env1(f, n, ay, r, v, z, q)
        for j in range(H):
            o[j, i] = r[j + py]
            jj = (q[j + py] - py) % H
            src[j, i] = jj * W + ix[jj, i]
    return o, src


def carve(h, R, px, Ry=None, src=False):
    """溶蚀：以曲率半径 R（米）的抛物面从下方包络。坑变圆、相邻坑之间留下尖脊。px 为每像素米数。"""
    o, s = _env(h.astype(np.float32), px * px / (2 * R), px * px / (2 * (R if Ry is None else Ry)))
    return (o, s) if src else o


def grow(h, R, px, Ry=None, src=False):
    """生长：从上方包络。凸起变圆、相邻凸起之间留下尖缝。"""
    o, s = _env(-h.astype(np.float32), px * px / (2 * R), px * px / (2 * (R if Ry is None else Ry)))
    return (-o, s) if src else -o


# ------------------------------------------------------------------ 遮蔽、坡度
@njit(parallel=True, fastmath=True, cache=True)
def _ao(h, px, nd, reach):
    H, W = h.shape
    o = np.zeros((H, W), np.float32)
    steps = np.array([1., 2., 3., 4.5, 6.5, 9., 12.5, 17., 23., 31., 42., 57., 77., 104.])
    steps = steps[steps <= max(3., reach / px)]
    for j in prange(H):
        for i in range(W):
            s = 0.
            h0 = h[j, i]
            for d in range(nd):
                t = (d + .5 * ((i + j) & 1)) / nd * 6.283185307
                cx, cy = np.cos(t), np.sin(t)
                m = 0.
                for q in steps:
                    x, y = i + cx * q, j + cy * q
                    ix, iy = int(np.floor(x)), int(np.floor(y))
                    fx, fy = x - ix, y - iy
                    a = (h[iy % H, ix % W] * (1 - fx) + h[iy % H, (ix + 1) % W] * fx) * (1 - fy) + (h[(iy + 1) % H, ix % W] * (1 - fx) + h[(iy + 1) % H, (ix + 1) % W] * fx) * fy
                    k = (a - h0) / (q * px)
                    if k > m:
                        m = k
                s += 1 / (1 + m * m)
            o[j, i] = s / nd
    return o


def ao(h, px, nd=16, reach=.2):
    """高度场地平线遮蔽。px 每像素米数。"""
    a = _ao(h.astype(np.float32), px, nd, reach)
    return ndi.uniform_filter(a, 2, mode='wrap') * .5 + a * .5


@njit(parallel=True, fastmath=True, cache=True)
def _slope(h, px, lim):
    """坡度。遇到上下两件物体之间的断崖，只取自己这一侧的坡，避免物件四周出现浮雕似的亮边。"""
    H, W = h.shape
    sx = np.empty((H, W), np.float32); sy = np.empty((H, W), np.float32)
    for j in prange(H):
        for i in range(W):
            c = h[j, i]
            for ax in range(2):
                if ax == 0:
                    f, b = h[j, (i + 1) % W] - c, c - h[j, (i - 1) % W]
                else:
                    f, b = h[(j + 1) % H, i] - c, c - h[(j - 1) % H, i]
                f /= px; b /= px
                s = .5 * (f + b)
                if np.abs(f) > lim or np.abs(b) > lim:
                    s = f if np.abs(f) < np.abs(b) else b
                    s = max(-lim, min(lim, s))
                if ax == 0:
                    sx[j, i] = s
                else:
                    sy[j, i] = s
    return sx, sy


def slopes(h, px, lim=1e9):
    return _slope(h.astype(np.float32), px, lim)


def half(a):
    """2×2 平均缩小一半。"""
    return (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) * .25


# ------------------------------------------------------------------ 颜色
def rgb(h):
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255.
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4).astype(np.float32)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)


def lin(c):
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def over(c, col, k):
    """在 (H,W,3) 上盖一层颜色，k 为 0..1 的图。"""
    col = rgb(col) if isinstance(col, str) else np.asarray(col, np.float32)
    k = np.clip(k, 0, 1).astype(np.float32)[..., None]
    return c * (1 - k) + col * k


def ramp(t, stops):
    xs = [s[0] for s in stops]
    cs = np.array([rgb(s[1]) if isinstance(s[1], str) else s[1] for s in stops])
    return np.stack([np.interp(t, xs, cs[:, k]) for k in range(3)], -1).astype(np.float32)


def flatten(c, sigma, k=.7):
    """压平大尺度明暗和色偏，平铺后不露出重复的大斑块。"""
    o = np.empty_like(c)
    for i in range(3):
        b = blur(c[..., i], sigma)
        o[..., i] = c[..., i] * (b.mean() / np.maximum(b, 1e-4)) ** k
    return o


def timer(label, t=[time.time()]):
    n = time.time(); print(f'  {label} {n - t[0]:.1f}s'); t[0] = n


# ------------------------------------------------------------------ 预览
@njit(parallel=True, fastmath=True, cache=True)
def _persp(mips, off, size, tile, W, H, cam_h, pitch, yaw, fov, ox, oy, aniso):
    """mips: 展开的 (总像素, 通道)。俯视地面的透视图，各向异性取样。"""
    C = mips.shape[1]
    out = np.zeros((H, W, C + 1), np.float32)
    f = .5 * W / np.tan(fov * .5)
    cp, sp, cy, sy = np.cos(pitch), np.sin(pitch), np.cos(yaw), np.sin(yaw)
    nl = len(size)
    for j in prange(H):
        acc = np.empty(C)
        for i in range(W):
            def_ = True
            U = np.empty(3); V = np.empty(3); D = 0.
            for k in range(3):
                x, y = (i + (1 if k == 1 else 0) - W * .5) / f, (H * .5 - j - (1 if k == 2 else 0)) / f
                dy = y * cp - sp; dz = cp + y * sp
                if dy > -1e-3:
                    def_ = False
                    break
                t = cam_h / -dy
                wx, wz = x * t, dz * t
                U[k] = (ox + wx * cy + wz * sy) / tile; V[k] = (oy - wz * cy + wx * sy) / tile
                if k == 0:
                    D = t * np.sqrt(x * x + y * y + 1)
            if not def_:
                out[j, i, C] = 1e9
                continue
            ax, ay, bx, by = (U[1] - U[0]) * size[0], (V[1] - V[0]) * size[0], (U[2] - U[0]) * size[0], (V[2] - V[0]) * size[0]
            la, lb = np.sqrt(ax * ax + ay * ay), np.sqrt(bx * bx + by * by)
            if la > lb:
                mx, my, big, small = ax, ay, la, lb
            else:
                mx, my, big, small = bx, by, lb, la
            n = min(aniso, max(1, int(np.ceil(big / max(small, 1e-6)))))
            lod = max(0., min(nl - 1.001, np.log2(max(big / n, 1e-6))))
            l0 = int(lod); fl = lod - l0
            acc[:] = 0
            for q in range(n):
                e = (q + .5) / n - .5
                u, v = U[0] + mx * e / size[0], V[0] + my * e / size[0]
                for l in (l0, l0 + 1):
                    wl = (1 - fl) if l == l0 else fl
                    S = size[l]
                    X, Y = u * S - .5, v * S - .5
                    ix, iy = int(np.floor(X)), int(np.floor(Y)); fx, fy = X - ix, Y - iy
                    for b in range(2):
                        for a in range(2):
                            w = wl * (fx if a else 1 - fx) * (fy if b else 1 - fy) / n
                            at = off[l] + ((iy + b) % S) * S + (ix + a) % S
                            for c in range(C):
                                acc[c] += w * mips[at, c]
            for c in range(C):
                out[j, i, c] = acc[c]
            out[j, i, C] = D
    return out


def shade(alb, t, ao_, rough, L, V, sun=2.6, amb=.55, sunc=(1, .96, .88), ambc=(.86, .95, 1.05)):
    """与游戏同一套公式：法线 = (tx, ty, 1)，遮蔽按 0.7 乘进颜色。L、V 为 (x 右, y 图像向下, z 上)。"""
    n = np.concatenate([t, np.ones_like(t[..., :1])], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    L = np.asarray(L, float); L = L / np.linalg.norm(L)
    V = np.asarray(V, float); V = V / np.linalg.norm(V, axis=-1, keepdims=True)
    nl = np.maximum((n * L).sum(-1), 0)
    H = V + L; H = H / np.linalg.norm(H, axis=-1, keepdims=True)
    nh, nv = np.maximum((n * H).sum(-1), 0), np.maximum((n * V).sum(-1), 1e-3)
    a = np.maximum(rough, .05) ** 2
    d = a * a / np.maximum(math.pi * (nh * nh * (a * a - 1) + 1) ** 2, 1e-6)
    k = (rough + 1) ** 2 / 8
    g = 1 / (4 * (nl * (1 - k) + k) * (nv * (1 - k) + k))
    fr = .04 + .96 * (1 - np.maximum((H * V).sum(-1), 0)) ** 5
    c = alb * (1 - .7 + .7 * ao_)[..., None]
    hemi = (.62 + .38 * n[..., 2])[..., None]
    return c * (nl[..., None] * sun / math.pi * 1.35 * np.array(sunc) + amb * hemi * np.array(ambc)) + (d * g * fr * nl * sun * .35)[..., None] * np.array(sunc)


def tone(c, ev=1.):
    c = c * ev
    return (srgb(c * (1 + c / 6.) / (1 + c * .35)) * 255 + .5).astype(np.uint8)


def load(folder, id):
    r = lambda k: np.asarray(Image.open(pathlib.Path(folder) / f'{id}_{k}.webp').convert('RGB')).astype(np.float32) / 255
    c, n, m = r('c'), r('n'), r('m')
    return lin(c).astype(np.float32), n[..., :2] * 2 - 1, m


def preview(folder, out, id, tile, ev=1., light=(-.8, -.45, .42)):
    """三张图：3×3 侧光平铺；1:1 局部与高光角；1.6 m 眼高的斜视。"""
    out = pathlib.Path(out); out.mkdir(parents=True, exist_ok=True)
    alb, t, m = load(folder, id)
    S = alb.shape[0]
    pack = np.concatenate([alb, t, m], -1)
    up = np.array([0, 0, 1.])
    # 3×3 平铺，缩到 1536
    one = tone(shade(alb, t, m[..., 2], m[..., 1], light, up), ev)
    Image.fromarray(np.tile(one, (3, 3, 1))).resize((1536, 1536), Image.LANCZOS).save(out / f'{id}_3x3.png')
    # 1:1 局部，跨接缝
    Image.fromarray(np.roll(one, (S // 2, S // 2), (0, 1))).save(out / f'{id}_full.png')
    # 斜视
    mips, off, size, lvl, o = [], [], [], pack, 0
    while True:
        mips.append(lvl.reshape(-1, lvl.shape[-1])); off.append(o); size.append(lvl.shape[0]); o += lvl.shape[0] ** 2
        if lvl.shape[0] == 1:
            break
        lvl = half(lvl)
    mips = np.concatenate(mips).astype(np.float32); off, size = np.array(off), np.array(size)
    sheets = []
    for (ch, pit, fov, W, H) in ((1.6, 30, 75, 1500, 700), (.55, 42, 60, 1500, 700)):
        ss_ = 2
        g = _persp(mips, off, size, tile, W * ss_, H * ss_, ch, math.radians(pit), math.radians(23), math.radians(fov), .3, .2, 8)
        f = .5 * W / math.tan(math.radians(fov) / 2)
        yy, xx = np.mgrid[0:H * ss_, 0:W * ss_] / ss_
        x, y = (xx - W / 2) / f, (H / 2 - yy) / f
        cp, sp, cy, sy = math.cos(math.radians(pit)), math.sin(math.radians(pit)), math.cos(math.radians(23)), math.sin(math.radians(23))
        dy, dz = y * cp - sp, cp + y * sp
        V = -np.stack([x * cy + dz * sy, -dz * cy + x * sy, dy], -1)
        img = shade(g[..., :3], g[..., 3:5], g[..., 7], g[..., 6], light, V)
        fog = 1 - np.exp(-g[..., 8:9] / 45)
        img = img * (1 - fog) + np.array([.35, .42, .46]) * fog
        im = Image.fromarray(tone(img, ev)).resize((W, H), Image.LANCZOS)
        sheets.append(im)
    s = Image.new('RGB', (1500, 1410)); s.paste(sheets[0], (0, 0)); s.paste(sheets[1], (0, 710))
    s.save(out / f'{id}_oblique.png')


def maps_sheet(folder, out, id):
    """颜色、法线、起伏、遮蔽四图并排，检查用。"""
    r = lambda k: Image.open(pathlib.Path(folder) / f'{id}_{k}.webp').convert('RGB')
    m = r('m').split()
    s = Image.new('RGB', (1600, 1600))
    for i, im in enumerate((r('c'), r('n'), Image.merge('RGB', (m[0],) * 3), Image.merge('RGB', (m[2],) * 3))):
        s.paste(im.resize((796, 796), Image.LANCZOS), ((i % 2) * 804, (i // 2) * 804))
    s.save(pathlib.Path(out) / f'{id}_maps.png')


def tiles4(folder, out, id, ev=1., light=(-.5, -.35, .8)):
    """4×4 平铺缩小图，查重复地标。"""
    alb, t, m = load(folder, id)
    img = shade(alb, t, m[..., 2], m[..., 1], light, np.array([0, 0, 1.]))
    a = np.asarray(Image.fromarray(tone(img, ev)).resize((384, 384), Image.LANCZOS))
    Image.fromarray(np.tile(a, (4, 4, 1))).save(pathlib.Path(out) / f'{id}_4x4.png')


# ------------------------------------------------------------------ 群落：各自带裂片边缘的块斑互相挤占
@njit(inline='always')
def _n2(x, y, s):
    ix, iy = int(np.floor(x)), int(np.floor(y))
    fx, fy = x - ix, y - iy
    u, v = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    r = 0.
    for b in range(2):
        for a in range(2):
            t = (_h(ix + a, iy + b, s) & 0xffff) * 9.587379924285257e-05
            r += (np.cos(t) * (fx - a) + np.sin(t) * (fy - b)) * (u if a else 1 - u) * (v if b else 1 - v)
    return r * 1.6


@njit(parallel=True, fastmath=True, cache=True)
def _colony(x, y, f, seed, rel, lob, fr, cum, bias, spd):
    """返回 8 层：F1、F2、本块随机数、种类、邻块随机数、邻块种类、到本块中心的 dx dy（格）。cum 种类累计概率，bias 种类对高低的偏好，spd 种类扩张力。"""
    H, W = x.shape
    o = np.empty((8, H, W), np.float32)
    nt = len(cum)
    for j in prange(H):
        for i in range(W):
            X, Y, R = x[j, i], y[j, i], rel[j, i]
            ix, iy = int(np.floor(X)), int(np.floor(Y))
            d1, d2 = 1e9, 1e9
            h1 = h2 = 0.
            t1 = t2 = 0
            c1 = e1 = 0.
            for b in range(-2, 3):
                for a in range(-2, 3):
                    h = _h((ix + a) % f, (iy + b) % f, seed)
                    dx = ix + a + .5 + .95 * ((h & 0xfff) / 4095. - .5) - X
                    dy = iy + b + .5 + .95 * (((h >> 12) & 0xfff) / 4095. - .5) - Y
                    q = _h(h & 0xffff, h >> 16, 91)
                    r1, r2 = (q & 0xffff) / 65535., (q >> 16) / 65535.
                    t = 0
                    while t < nt - 1 and r1 > cum[t]:
                        t += 1
                    r = np.sqrt(dx * dx + dy * dy)
                    w = (1.35 - .7 * r2) / spd[t] * (1 - bias[t] * R)
                    k = q & 4095
                    if r * max(w, .2) * (1 - lob) > d2:
                        continue
                    e = 1 + lob * (_n2(dx * fr + k * 1.37, dy * fr + k * 2.11, seed) + .55 * _n2(dx * fr * 2.7 + k * 3.7, dy * fr * 2.7 + k * .77, seed + 1) + .28 * _n2(dx * fr * 7. + k * 1.7, dy * fr * 7. + k * 4.77, seed + 2))
                    d = r * max(w, .2) * max(e, .25)
                    if d < d1:
                        d2 = d1; h2 = h1; t2 = t1
                        d1 = d; h1 = (_h(q & 0xffff, q >> 16, 17) & 0xfffff) / 1048575.; t1 = t; c1 = -dx; e1 = -dy
                    elif d < d2:
                        d2 = d; h2 = (_h(q & 0xffff, q >> 16, 17) & 0xfffff) / 1048575.; t2 = t
            o[0, j, i] = d1; o[1, j, i] = d2; o[2, j, i] = h1; o[3, j, i] = t1; o[4, j, i] = h2; o[5, j, i] = t2; o[6, j, i] = c1; o[7, j, i] = e1
    return o


def colony(u, v, f, seed, rel, kinds, lob=.45, fr=1.6):
    """kinds: [(占比, 高低偏好, 扩张力)]"""
    p = np.array([k[0] for k in kinds], float); cum = np.cumsum(p / p.sum())
    return _colony((u * f).astype(np.float32), (v * f).astype(np.float32), int(f), seed, rel.astype(np.float32), lob, fr, cum, np.array([k[1] for k in kinds], float), np.array([k[2] for k in kinds], float))


@njit(parallel=True, fastmath=True, cache=True)
def _lic(n, vx, vy, L):
    """沿流向卷积噪声：绒毛、纤维。"""
    H, W = n.shape
    o = np.empty((H, W), np.float32)
    for j in prange(H):
        for i in range(W):
            s = n[j, i]; c = 1.
            for sg in (-1., 1.):
                x, y = float(i), float(j)
                for q in range(L):
                    a, b = int(y) % H, int(x) % W
                    x += sg * vx[a, b]; y += sg * vy[a, b]
                    w = 1 - (q + 1) / (L + 1)
                    s += w * n[int(np.floor(y + .5)) % H, int(np.floor(x + .5)) % W]; c += w
            o[j, i] = s / c
    return o


def lic(rng, N, ang, L):
    a = _lic(rng.standard_normal((N, N)).astype(np.float32), np.cos(ang).astype(np.float32), np.sin(ang).astype(np.float32), L)
    return a / a.std()
