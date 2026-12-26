"""天空与海面的公用贴图：python ocean/tools/bake_sky.py
  sky/noise.bin    64³×2 字节，首尾相接。r 蓬松的云团（柏林＋细胞），g 边缘碎絮（高频细胞）
  sky/weather.webp 512² 灰度×2：r 哪里有云，g 云顶高矮。首尾相接，铺 14 km
  sky/foam.webp    512²：r 网状泡沫，g 细碎气泡，b 大尺度的疏密。首尾相接，铺 5 m
"""
import numpy as np, numba, pathlib
from PIL import Image
OUT = pathlib.Path(__file__).resolve().parents[1] / 'assets' / 'sky'; OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(11)


@numba.njit(parallel=True, fastmath=True, cache=True)
def worley3(n, f, pts):
    out = np.empty((n, n, n), np.float32)
    for i in numba.prange(n):
        for j in range(n):
            for k in range(n):
                x, y, z = (i + .5) / n * f, (j + .5) / n * f, (k + .5) / n * f
                a, b, c = int(x), int(y), int(z); best = 9.
                for da in range(-1, 2):
                    for db in range(-1, 2):
                        for dc in range(-1, 2):
                            p = pts[(a + da) % f, (b + db) % f, (c + dc) % f]
                            d = (a + da + p[0] - x) ** 2 + (b + db + p[1] - y) ** 2 + (c + dc + p[2] - z) ** 2
                            if d < best: best = d
                out[i, j, k] = 1 - min(np.sqrt(best), 1.)
    return out


@numba.njit(parallel=True, fastmath=True, cache=True)
def perlin3(n, f, g):
    out = np.empty((n, n, n), np.float32)
    for i in numba.prange(n):
        for j in range(n):
            for k in range(n):
                x, y, z = (i + .5) / n * f, (j + .5) / n * f, (k + .5) / n * f
                a, b, c = int(x), int(y), int(z); u, v, w = x - a, y - b, z - c
                U, V, W = u * u * u * (u * (u * 6 - 15) + 10), v * v * v * (v * (v * 6 - 15) + 10), w * w * w * (w * (w * 6 - 15) + 10); s = 0.
                for da in range(2):
                    for db in range(2):
                        for dc in range(2):
                            q = g[(a + da) % f, (b + db) % f, (c + dc) % f]
                            s += (q[0] * (u - da) + q[1] * (v - db) + q[2] * (w - dc)) * (U if da else 1 - U) * (V if db else 1 - V) * (W if dc else 1 - W)
                out[i, j, k] = s
    return out


def W(n, f): return worley3(n, f, rng.random((f, f, f, 3)).astype(np.float32))
def P(n, f):
    g = rng.normal(size=(f, f, f, 3)); return perlin3(n, f, (g / np.linalg.norm(g, axis=-1, keepdims=True)).astype(np.float32))
def norm(a, lo=.5, hi=99.5): p, q = np.percentile(a, [lo, hi]); return np.clip((a - p) / (q - p), 0, 1)


def cloud():
    n = 64
    p = norm(P(n, 4) + .5 * P(n, 8) + .25 * P(n, 16)); w = .625 * W(n, 4) + .25 * W(n, 8) + .125 * W(n, 16)
    base = norm(np.clip((p - (w.max() - w) * .75) / (1 - (w.max() - w) * .75 + 1e-3), 0, None) + .55 * w)
    fine = norm(.6 * W(n, 8) + .28 * W(n, 16) + .12 * W(n, 32))
    a = np.stack([base, fine], -1).transpose(2, 1, 0, 3)
    (OUT / 'noise.bin').write_bytes((a * 255 + .5).astype(np.uint8).tobytes()); print('noise', a.shape, a.mean((0, 1, 2)))


def tile2(n, wave, oct=5, gain=.5, seed=0):
    r = np.random.default_rng(seed); f = np.fft.fftfreq(n) * n; k = np.hypot(f[:, None], f[None]); out = np.zeros((n, n))
    for o in range(oct):
        c = n / wave * 2 ** o; s = np.exp(-((k - c) / (c * .42)) ** 2); z = np.fft.ifft2(np.fft.fft2(r.normal(size=(n, n))) * s).real; out += z / z.std() * gain ** o
    return out / out.std()


def weather():
    n = 512; a = tile2(n, 128, 6, .56, 3); big = tile2(n, 300, 2, .5, 5)
    cov = norm(a + .55 * big, 1, 99); top = norm(tile2(n, 90, 4, .5, 8) + .9 * a, 1, 99)
    Image.fromarray((np.stack([cov, top, cov * 0], -1) * 255 + .5).astype(np.uint8)).save(OUT / 'weather.webp', quality=92, method=6); print('weather', cov.mean())


@numba.njit(parallel=True, fastmath=True, cache=True)
def cells(n, f, pts):
    out = np.empty((n, n, 2), np.float32)
    for i in numba.prange(n):
        for j in range(n):
            x, y = (i + .5) / n * f, (j + .5) / n * f; a, b = int(x), int(y); d1 = d2 = 9.
            for da in range(-2, 3):
                for db in range(-2, 3):
                    p = pts[(a + da) % f, (b + db) % f]; d = np.sqrt((a + da + p[0] - x) ** 2 + (b + db + p[1] - y) ** 2)
                    if d < d1: d2 = d1; d1 = d
                    elif d < d2: d2 = d
            out[i, j, 0], out[i, j, 1] = d1, d2
    return out


def warp(a, amp, seed):
    n = a.shape[0]; dx, dy = tile2(n, 90, 4, .55, seed) * amp, tile2(n, 90, 4, .55, seed + 1) * amp
    y, x = np.mgrid[0:n, 0:n]; from scipy.ndimage import map_coordinates
    return map_coordinates(a, [(y + dy) % n, (x + dx) % n], order=1, mode='grid-wrap')


def foam():
    n = 512; lace = np.zeros((n, n))
    for f, k, s in ((9, 1., 1), (21, .72, 2), (47, .5, 3)):      # 泡沫被撕成网：细胞壁粗细不一
        c = cells(n, f, np.random.default_rng(s).random((f, f, 2)).astype(np.float32)); e = c[..., 1] - c[..., 0]
        w = .10 + .09 * tile2(n, 120, 3, .5, 20 + s); lace = np.maximum(lace, k * np.clip(1 - e / np.clip(w, .04, .5), 0, 1) ** .8)
    lace = warp(lace, 7, 31); c = cells(n, 120, np.random.default_rng(7).random((120, 120, 2)).astype(np.float32)); bub = np.clip(1 - np.abs(c[..., 0] - .32) / .16, 0, 1) * .6 + np.clip(1 - c[..., 0] / .22, 0, 1) * .7
    big = norm(tile2(n, 220, 4, .55, 41))
    Image.fromarray((np.stack([np.clip(lace, 0, 1), np.clip(bub, 0, 1), big], -1) * 255 + .5).astype(np.uint8)).save(OUT / 'foam.webp', quality=90, method=6); print('foam', lace.mean())


cloud(); weather(); foam()
