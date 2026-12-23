"""井口植被的叶片图集。用法：python tools/bake_foliage.py [预览.png]
  assets/shore/leaves_c.webp  2048×1024 颜色＋透明，八格
  assets/shore/leaves_n.webp  1024×512  rg 叶面朝向，b 叶丛里的明暗（缝里暗、外缘亮）
八格从左到右、从下到上：0 小叶密枝 1 大叶疏枝 2 蕨叶 3 垂藤 4 羽状复叶 5 龟背叶 6 长带叶 7 气根与苔穗。叶柄都在每格下边正中（3、7 从上往下垂，图上仍是柄在下）。
"""
import sys, math, pathlib, numpy as np, numba
from PIL import Image
from scipy.ndimage import gaussian_filter, distance_transform_edt
OUT = pathlib.Path(__file__).resolve().parents[1] / 'assets' / 'shore'; OUT.mkdir(parents=True, exist_ok=True)
C, SS = 512, 3; S = C * SS


@numba.njit(fastmath=True, cache=True)
def stamp(col, nor, dep, al, x0, y0, ang, L, W, bend, z, base, tip, vein, tx, ty, fold, kind, seed, nv):
    """kind 0 椭圆尖叶 1 心形叶 2 细小叶 3 带状叶 4 茎；坐标 y 向上"""
    n = al.shape[0]; ca, sa = math.sin(ang), math.cos(ang); R = L * 1.05 + W; H = max(L, W)
    for j in range(max(0, int(y0 - R)), min(n, int(y0 + R) + 1)):
        for i in range(max(0, int(x0 - R)), min(n, int(x0 + R) + 1)):
            dx, dy = i + .5 - x0, j + .5 - y0; u = (dx * ca + dy * sa) / L
            if u < -.12 or u > 1.: continue
            v = (dx * sa - dy * ca) - bend * L * u * u
            if kind == 4: w = W * (1 - .45 * u); e = 0. if u >= 0 else 9.
            elif kind == 1: t = max(0., u + .10) / 1.1; w = W * (math.sqrt(max(0., t)) * (1 - t) ** .72 * 1.72); e = 0.
            elif kind == 3: w = W * min(1., (max(u, 0.) * 7 + .25)) * (1 - max(u, 0.) ** 3.2); e = 0. if u >= 0 else 9.
            else: t = max(0., u); w = W * (math.sin(math.pi * t ** .82) ** .8) * (1.10 - .35 * t) if t < 1 else 0.; e = 0. if u >= 0 else 9.
            w -= e
            av = abs(v)
            if kind == 4 and -.12 < u < 0: continue
            if av >= w or w <= 0: continue
            q = av / w; wob = math.sin(u * 23 + seed * 7) * .04
            if kind != 4 and q > .97 + wob: continue
            s = 1. if v > 0 else -1.
            m = math.exp(-(av / (W * .055 + .6)) ** 2)
            sv = 0.
            if nv > 0:
                f = (u * nv - q * nv * .16 + .5 * (s > 0)) % 1.; f = min(f, 1 - f); sv = max(0., 1 - f / .10) * (1 - q * .55)
            k = min(1., max(0., u)); mott = .5 + .5 * math.sin(i * .021 + seed * 3.) * math.sin(j * .017 + seed * 5.)
            sh = (1. - .26 * q ** 3) * (.86 + .22 * mott) * (1 - .12 * (s < 0))
            for c in range(3):
                b = base[c] + (tip[c] - base[c]) * (k * .75 + .25 * mott); b = b * sh; b = b + (vein[c] - b) * min(1., m * .42 + sv * .13); col[j, i, c] = b
            # 叶面沿中脉折成浅 V，再加每片叶自己的倾斜；侧脉之间微微鼓起
            nu, nvv = -.35 * (u - .35) * (kind != 4), s * fold * (.35 + .65 * q) + (0. if nv == 0 else .22 * math.cos((u * nv) * 6.283) * (1 - q))
            if kind == 4: nvv = v / w * .95
            nor[j, i, 0] = tx + nu * ca + nvv * sa; nor[j, i, 1] = ty + nu * sa - nvv * ca; dep[j, i] = z + .05 * (1 - q); al[j, i] = 1.


def hexc(h): return np.array([int(h[i:i + 2], 16) / 255. for i in (1, 3, 5)]) ** 2.2
class Cell:
    def __init__(s, seed): s.r = np.random.default_rng(seed); s.c = np.zeros((S, S, 3)); s.n = np.zeros((S, S, 2)); s.d = np.zeros((S, S)); s.a = np.zeros((S, S)); s.q = []
    def leaf(s, x, y, ang, L, W, z, a, b, kind=0, bend=0., tilt=.35, fold=.42, vein='#a9bd6c', nv=0, var=.16):
        g = s.r; k = 1 + g.normal(0, var); hue = g.normal(0, var * .5); m = np.array([1 + hue, 1., 1 - hue]) * k
        s.q.append((z, (x * S, y * S, ang, L * S, W * S, bend, z, np.clip(hexc(a) * m, 0, 1), np.clip(hexc(b) * m, 0, 1), hexc(vein), *(g.normal(0, tilt, 2)), fold, kind, g.random() * 9, nv)))
    def stem(s, x, y, X, Y, w, z, c='#5b4c2c', w1=None):
        L = math.hypot(X - x, Y - y); s.q.append((z, (x * S, y * S, math.atan2(X - x, Y - y), L * S, w * S, 0., z, hexc(c), hexc(c) * 1.15, hexc(c), 0., 0., .5, 4, 1., 0)))
    def done(s, cut=.24):
        for _, a in sorted(s.q, key=lambda t: t[0]): stamp(s.c, s.n, s.d, s.a, *a)
        z = np.where(s.a > 0, s.d, 0); near = gaussian_filter(z, S * .012) ; wide = gaussian_filter(z, S * .035)
        ao = np.clip(1 - 1.5 * np.clip(near - z, 0, 1) - .9 * np.clip(wide - z, 0, 1), .16, 1) * (.62 + .38 * np.clip(z / max(z.max(), 1e-3), 0, 1))
        i = distance_transform_edt(s.a < .5, return_distances=False, return_indices=True)      # 透明处填上邻近叶色，缩小时不露黑边
        f = lambda q: q[i[0], i[1]]; down = lambda q: q.reshape(C, SS, C, SS, -1).mean((1, 3)).squeeze()
        return down(f(s.c)), down(s.a), down(f(s.n)), down(f(ao))


def sprayA(seed, dense=1., small=1.):
    c = Cell(seed); g = c.r
    def grow(x, y, a, l, d, z):
        X, Y = x + math.sin(a) * l, y + math.cos(a) * l; c.stem(x, y, X, Y, .0045 + .0035 * d, z - .3)
        if d:
            for s in (-1, 0, 1): grow(X, Y, a * .72 + s * .74 + g.normal(0, .22), l * g.uniform(.62, .86), d - 1, z + g.uniform(-.05, .2))
        n = int((9 if d == 0 else 4) * dense)
        for i in range(n):
            t = (i + g.random()) / n; s = 1 if i % 2 else -1; q = z + .15 + .55 * g.random(); L = small * g.uniform(.062, .105)
            c.leaf(x + (X - x) * t, y + (Y - y) * t, a + s * g.uniform(.45, 1.25), L, L * g.uniform(.20, .27), q, *([('#2c5216', '#4e7a25'), ('#38651c', '#6b9634'), ('#234613', '#3f6c1f')][g.integers(3)] if g.random() > .07 else ('#6f9a35', '#b2c25a')), bend=g.normal(0, .10), nv=9)
        if d == 0: c.leaf(X, Y, a, small * .085, small * .020, z + .7, '#5c8a2c', '#a3bd55', nv=9)
    for a in (-.74, -.04, .70): grow(.5, .005, a, .262, 2, .2)
    return c


def sprayB(seed):
    c = Cell(seed); g = c.r
    for a, l in ((-.62, .62), (.08, .80), (.66, .60), (-.18, .5)):
        x, y = .5, .005; n = 9
        for i in range(n):
            b = a * (1 - .45 * i / n) + g.normal(0, .07); X, Y = x + math.sin(b) * l / n, y + math.cos(b) * l / n; c.stem(x, y, X, Y, .0065 - .0004 * i, .1, '#64602f')
            if i > 1:
                for s in (-1, 1):
                    L = g.uniform(.13, .20) * (1.05 - .4 * i / n); c.leaf(X, Y, b + s * g.uniform(.65, 1.15), L, L * g.uniform(.23, .31), .25 + .6 * g.random(), *[('#214a16', '#467426'), ('#2d5c1b', '#5c8c30'), ('#1b3d13', '#38641f')][g.integers(3)], bend=g.normal(0, .14), nv=11, fold=.5)
            x, y = X, Y
        c.leaf(x, y, b, .13, .032, .95, '#5f8e2e', '#a8c257', nv=11)
    return c


def fern(seed):
    c = Cell(seed); g = c.r; n = 30; x, y = .5, .005
    for i in range(n):
        t = i / n; X, Y = .5 + .035 * math.sin(t * 2.6), .005 + .965 * (t + 1 / n); c.stem(x, y, X, Y, .0062 * (1 - .75 * t), .5, '#6d7a32'); l = .335 * math.sin(math.pi * min(1, .16 + .84 * t) ** .85) ** .8 * (1 - .22 * t)
        if i > 1:
            for s in (-1, 1):
                a = s * (1.36 - .55 * t) + g.normal(0, .04); m = max(5, int(l / .017)); bx, by = X, Y; dr = s * .10
                for j in range(m):
                    u = j / m; aa = a - dr * u * 1.4; NX, NY = bx + math.sin(aa) * l / m, by + math.cos(aa) * l / m; c.stem(bx, by, NX, NY, .0016, .3 + .4 * t, '#7d9440'); w = .036 * (1 - .78 * u) + .005
                    for q in (-1, 1): c.leaf(NX, NY, aa + q * 1.12, w, w * .26, .35 + .5 * t + .1 * g.random(), '#37691f', '#76a23b', kind=0, tilt=.16, fold=.3, vein='#93b356', var=.10)
                    bx, by = NX, NY
        x, y = X, Y
    return c


def vine(seed):
    c = Cell(seed); g = c.r
    for k in range(6):
        x, y, ph = .16 + .136 * k + g.normal(0, .012), .005, g.random() * 6; top = [.72, .98, .60, .90, .78, .54][k]; n = int(top / .034)
        for i in range(n):
            X, Y = x + .010 * math.sin(ph + i * .55) + g.normal(0, .003), y + top / n; c.stem(x, y, X, Y, .0028, .2, '#6c6a34'); s = 1 if i % 2 else -1; t = i / n; L = g.uniform(.052, .084) * (1.12 - .55 * t)
            if g.random() > .10: c.leaf(X, Y, s * g.uniform(.45, 1.35), L, L * .50, .3 + .6 * g.random(), *[('#2f6120', '#5b9130'), ('#417722', '#87ae42'), ('#275219', '#49782a')][g.integers(3)], kind=1, nv=6, fold=.34, bend=g.normal(0, .1), vein='#a7c266')
            x, y = X, Y
    return c


def pinnate(seed):
    c = Cell(seed); g = c.r
    for a, l in ((-.95, .60), (-.42, .82), (.10, .95), (.60, .80), (1.05, .56), (-.68, .45), (.36, .55)):
        x, y = .5, .005; n = int(l / .026); z = .2 + .6 * g.random()
        for i in range(n):
            b = a + .35 * a * (i / n); X, Y = x + math.sin(b) * l / n * .98, y + math.cos(b) * l / n * .98; c.stem(x, y, X, Y, .0030 * (1 - .6 * i / n), z, '#71753a')
            if i > 2:
                for s in (-1, 1): L = .080 * math.sin(math.pi * min(1, .15 + .85 * i / n)) ** .6; c.leaf(X, Y, b + s * 1.12, L, L * .155, z + .12 * g.random(), '#35681f', '#6f9f38', nv=0, tilt=.22, fold=.4, vein='#8fb155', var=.13)
            x, y = X, Y
    return c


def monstera(seed):
    c = Cell(seed); c.leaf(.5, .10, 0., .86, .47, .5, '#1f4d18', '#3f7a26', kind=1, nv=8, tilt=0., fold=.36, vein='#9cbf66', var=.0); c.stem(.5, .0, .5, .16, .010, .2, '#6b8a3a'); r = c.done(); col, a, n, ao = r
    y, x = np.mgrid[0:C, 0:C] / C; u = (y - .10) / .86; v = np.abs(x - .5) / .47
    for i in range(6):      # 叶缘裂口：从边上往中脉切
        t = .16 + .125 * i; e = np.abs(u - t - .10 * v - .012 * np.sin(v * 9 + i)) - (.018 + .020 * np.clip(v - .25, 0, 1)); a = a * (1 - np.clip(1 - e / .006, 0, 1) * np.clip((v - .30 - .03 * (i % 2)) / .03, 0, 1))
        h = np.hypot((u - t - .055) / .020, (v - .17 - .01 * i) / .045); a = a * np.clip((h - 1) / .18, 0, 1)
    return col, a, n, ao


def strap(seed):
    c = Cell(seed); g = c.r
    for i, a in enumerate(np.linspace(-1.05, 1.05, 11) + g.normal(0, .06, 11)):
        l = (.96 - .30 * abs(a)) * g.uniform(.82, 1.); c.leaf(.5 + .03 * a, .005, a * .62, l, .030 * g.uniform(.8, 1.2), .2 + .7 * g.random(), '#2a5a1d', '#6d9c3b', kind=3, bend=a * .20, tilt=.22, fold=.55, vein='#a3bd68', var=.14)
    return c


def roots(seed):
    c = Cell(seed); g = c.r
    for k in range(34):
        x, y = g.uniform(.05, .95), .005; l = g.uniform(.35, .98) * (1 - .3 * abs(x - .5)); n = 14; z = g.random() * .8; w = g.uniform(.0016, .0052); tone = ['#5a4429', '#74583a', '#46351f'][g.integers(3)]
        for i in range(n):
            X, Y = x + g.normal(0, .0055), y + l / n; c.stem(x, y, X, Y, w * (1 - .6 * i / n), z, tone)
            if g.random() < .5: c.leaf(X, Y, g.uniform(-1.2, 1.2), .020, .006, z + .1, '#4d6a24', '#7d9440', tilt=.3)
            x, y = X, Y
    return c


cells = [sprayA(3).done(), sprayB(7).done(), fern(5).done(), vine(9).done(), pinnate(4).done(), monstera(2), strap(6).done(), roots(8).done()]
W, H = C * 4, C * 2; col, al, nor, ao = np.zeros((H, W, 3)), np.zeros((H, W)), np.zeros((H, W, 2)), np.ones((H, W))
m = 5      # 每格四周留边，缩小时不串到邻格
for i, (c, a, n, o) in enumerate(cells):
    y, x = (i // 4) * C, (i % 4) * C; e = np.ones((C, C)); e[:, :m] = e[:, -m:] = 0; e[-m:] = 0; col[y:y + C, x:x + C] = c; al[y:y + C, x:x + C] = a * e; nor[y:y + C, x:x + C] = n; ao[y:y + C, x:x + C] = o
srgb = np.where(col <= .0031308, col * 12.92, 1.055 * np.maximum(col, 1e-6) ** (1 / 2.4) - .055)
rgba = (np.clip(np.concatenate([srgb, al[..., None]], -1), 0, 1) * 255 + .5).astype(np.uint8)[::-1]
Image.fromarray(rgba, 'RGBA').save(OUT / 'leaves_c.webp', quality=74, alpha_quality=80, method=6, exact=True)
l = np.sqrt(1 + (nor ** 2).sum(-1, keepdims=True)); nn = np.concatenate([nor / l * .5 + .5, ao[..., None]], -1); nn = nn.reshape(C, 2, C * 2, 2, 3).mean((1, 3))
Image.fromarray((np.clip(nn, 0, 1) * 255 + .5).astype(np.uint8)[::-1]).save(OUT / 'leaves_n.webp', quality=72, method=6)
for f in ('leaves_c', 'leaves_n'): print(f, (OUT / f'{f}.webp').stat().st_size // 1024, 'KB')
if len(sys.argv) > 1:
    L = np.clip((nor[..., :1] * .4 + nor[..., 1:] * .5 + .8) / l, .1, 1.3) * ao[..., None]; show = np.clip(col * L * 1.5, 0, 1) ** (1 / 2.2); a = al[..., None]; Image.fromarray((np.concatenate([show * a + .62 * (1 - a)], -1) * 255).astype(np.uint8)[::-1]).save(sys.argv[1])
