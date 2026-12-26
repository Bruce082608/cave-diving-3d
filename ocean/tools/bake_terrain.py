"""帕劳 · 海床地形烘焙。

python ocean/tools/bake_terrain.py [--preview 目录]
输出 ocean/assets/terrain.bin：zlib 压缩的
  头 (int32×4: N, 单元厘米, 通道数, 版本) + 高度 int16（厘米）+ 遮罩 uint8×4（岩、珊瑚、海草、沙纹）
坐标：x 向东，z 向南，y 向上，海面 y=0。网格 1280×1280，每格 2 m，覆盖 ±1280 m，
正好等于探索记录能表示的范围。外海在西和南，潟湖在东北，鲤鱼岛在东南。

竖直洞壁、挑檐、洞穴不在这里，由 21_sea_world.js 的距离场叠加。
"""
import sys, zlib, struct, pathlib, json
import numba
import numpy as np
from scipy import ndimage as ndi
from scipy.interpolate import PchipInterpolator, CubicSpline

N, CELL = 1280, 2.0
ax = (np.arange(N) - N / 2) * CELL
X, Z = np.meshgrid(ax, ax)          # [zi, xi]
OUT = pathlib.Path(__file__).resolve().parents[1] / 'assets'


# ---------- 噪声 ----------
@numba.njit(parallel=True, fastmath=True, cache=True)
def _noise(x, z, seed):
    out = np.empty(x.size, np.float32)
    for n in numba.prange(x.size):
        px, pz = x[n], z[n]
        ix, iz = int(np.floor(px)), int(np.floor(pz))
        fx, fz = px - ix, pz - iz
        u, v = fx**3 * (fx * (fx * 6 - 15) + 10), fz**3 * (fz * (fz * 6 - 15) + 10)
        r = 0.
        for dx in range(2):
            for dz in range(2):
                h = ((ix + dx) * 374761393 + (iz + dz) * 668265263 + seed * 1442695041) & 0xffffffff
                h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
                a = ((h ^ (h >> 16)) & 0xffff) / 65536.0 * 6.283185307
                r += (np.cos(a) * (fx - dx) + np.sin(a) * (fz - dz)) * (u if dx else 1 - u) * (v if dz else 1 - v)
        out[n] = r * 1.5
    return out


def noise(x, z, seed=0):
    x, z = np.broadcast_arrays(np.asarray(x, np.float64), np.asarray(z, np.float64))
    return _noise(np.ascontiguousarray(x).ravel(), np.ascontiguousarray(z).ravel(), seed).reshape(x.shape)


def fbm(x, z, scale, seed=0, octaves=5, gain=.5, lac=2.03):
    s, a, t = 0, 1, 0
    for o in range(octaves):
        s = s + a * noise(x / scale + o * 17.3, z / scale - o * 9.1, seed + o)
        t += a
        a *= gain
        scale /= lac
    return s / t


def ridged(x, z, scale, seed=0, octaves=4):
    s, a, t = 0, 1, 0
    for o in range(octaves):
        s = s + a * (1 - np.abs(noise(x / scale + o * 7.7, z / scale + o * 3.3, seed + o)) * 1.6)
        t += a
        a *= .5
        scale /= 2.07
    return s / t


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def smax(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + h * h * k * .25


def smin(a, b, k):
    return -smax(-a, -b, k)


def profile(d, pts):
    """沿距离 d 的单调剖面，控制点 (距离, 高度)。"""
    p = np.array(sorted(pts), float)
    xs = np.linspace(p[0, 0], p[-1, 0], 4096)
    return np.interp(d, xs, PchipInterpolator(p[:, 0], p[:, 1])(xs))


# ---------- 真实的恩格梅利斯礁 ----------
# palau_outline.json：礁缘据 Sentinel-2 cloudless 影像重描，岛形取自 OpenStreetMap（ODbL）。
# 蓝洞到蓝角 1:1，其余平面约 1:4.3，深度处处 1:1。原图的岸站一小块照搬（dock_patch.npz），挪到鲤鱼岛南岸。
from PIL import Image, ImageDraw
OUTLINE = json.loads((pathlib.Path(__file__).parent / 'palau_outline.json').read_text())
DOCK = (1030, 1860)             # 与 27_sea_map.js 的 SEA_SHIFT.a 一致
PIT = (250, -138)               # 虚构的旧竖井
def raster(polys, holes=()):
    im = Image.new('L', (N, N)); g = ImageDraw.Draw(im); f = lambda p: [(x / CELL + N / 2, z / CELL + N / 2) for x, z in p]
    for p in polys: g.polygon(f(p), fill=255)
    for p in holes: g.polygon(f(p), fill=0)
    return np.asarray(im) > 127
def sdist(m, soft=1.2):
    """外侧为正的水平距离。"""
    d = ndi.distance_transform_edt(~m) * CELL - ndi.distance_transform_edt(m) * CELL
    return ndi.gaussian_filter(d, soft)
# 蓝洞、蓝角一带用在 0.8 m 影像上量的礁缘换掉粗的那段
px = lambda P: [[(x - 698) * .79 - 640, (y - 184.7) * .79 - 800] for x, y in P]
NEAR = px([[1152, 1145], [1090, 1100], [1040, 1040], [1020, 980], [990, 920], [945, 850], [905, 790], [850, 780], [845, 735], [800, 720], [745, 700], [690, 690], [620, 640], [570, 610], [560, 560], [590, 480], [560, 415],
           [570, 410], [610, 360], [655, 300], [672, 255], [690, 235], [672, 190], [650, 150], [622, 90], [640, 0]])
SHELF = px([[545, 425], [510, 490], [470, 560], [435, 620], [415, 690], [420, 760], [455, 795], [500, 805], [560, 785], [640, 760], [690, 730], [745, 700], [760, 680], [640, 590], [610, 480]])
e = [p for p in OUTLINE['edge']]
a0 = min(range(len(e)), key=lambda i: np.hypot(e[i][0] + 268, e[i][1] + 40 - 0) if e[i][1] < 0 else 1e9)
near_i = [i for i, p in enumerate(e) if -1000 < p[1] < -40 and p[0] < -200]
e = e[:min(near_i)] + NEAR + e[max(near_i) + 1:]
# 鲤鱼岛西南的一处凹口填平，给西边三个洞口留出岩壁
cut = [i for i, p in enumerate(e) if 1050 < p[1] < 1200 and 660 < p[0] < 745]
e = e[:min(cut)] + [[700, 1192], [668, 1140], [652, 1105], [650, 1062]] + e[max(cut) + 1:]
# 佩莱利乌角：南面伸出的台地，实际在十八公里以南
TIP = [[760, 1290], [700, 1192], [610, 1196], [500, 1160], [410, 1142], [330, 1140], [285, 1122], [268, 1090], [282, 1056], [330, 1036], [392, 1042], [440, 1070], [520, 1112], [610, 1148], [700, 1176], [800, 1200]]
body = raster([e + [[-420, -1500], [1500, -1500], [1500, 1500]]]) | raster([TIP])
shelf_m = raster([SHELF]); solid = body | shelf_m
q0 = sdist(solid)
quiet = np.exp(-(((X + 640) / 60) ** 2 + ((Z + 805) / 75) ** 2) ** 2)      # 蓝洞附近的崖面不扭，洞口位置要准
wob = 7 * noise(X / 47, Z / 47, 91) + 4 * noise(X / 19, Z / 19, 92) + 2 * noise(X / 8.5, Z / 8.5, 93)
q = q0 + wob * (1 - .85 * quiet)
WALL = [(-400, -3.2), (-160, -2.6), (-70, -1.8), (-24, -1.5), (-8, -1.8), (0, -3.4), (3, -9), (6, -22), (9, -46), (13, -84), (17, -124), (21, -168), (26, -220), (32, -262), (42, -272), (90, -279), (220, -286), (700, -295)]
wall = profile(q, WALL)
# 崖面上的横向岩阶和竖向槽
wall += 3.2 * np.sin(wall / 7.4 + 2.4 * fbm(X, Z, 52, 121, 3)) * smooth(-10, -24, wall) * (1 - smooth(-246, -262, wall)) * (1 - .8 * quiet)
# 礁盘：近缘一圈藻脊，往里是沙和散礁
flat = profile(np.maximum(-q0, 0), [(0, -1.9), (14, -1.3), (50, -1.7), (130, -2.6), (300, -3.4), (900, -4.2)]) + .55 * fbm(X, Z, 38, 101, 4) + .3 * fbm(X, Z, 11, 102, 3)
# 脊槽
groove = np.sin((X + Z + 9 * fbm(X, Z, 60, 111, 3)) * 2 * np.pi / 15.5)
H = np.where(q < 0, smin(np.where(q0 < 0, flat, -1.9), wall + 1.5, 2.5), wall)
# 蓝角：十五到二十米的三角台地
sq = sdist(shelf_m); reef_only = sdist(body)
inner = np.clip(reef_only, 0, None)
shelf_h = profile(inner, [(0, -7), (18, -11.5), (45, -14.5), (100, -17), (170, -19.5), (260, -22)]) + 1.1 * fbm(X, Z, 21, 171, 4)
H = np.where((reef_only > 0) & (sq < 12), np.minimum(H, shelf_h), np.where(reef_only > -6, np.minimum(H, np.where(solid, shelf_h, 1e3)), H))
H = np.where((reef_only <= 0) & (reef_only > -30) & (sq < 45), np.minimum(H, profile(reef_only, [(-30, -2.6), (-14, -4.4), (0, -7.5)])), H)
# 新断层：两面礁墙相会处的台地，约九米
nd = np.exp(-(((X - 135) / 40) ** 2 + ((Z - 668) / 46) ** 2) ** 2)
H = np.where(q < 0, H * (1 - nd) + np.minimum(H, -9.2 + .8 * fbm(X, Z, 17, 172, 3)) * nd, H)
# 佩莱利乌角的台地：北端十来米，往南、往外加深
pq = raster([TIP]); ph = -12.2 - .055 * np.clip(Z - 1070, 0, 200) - .035 * np.clip(330 - X, 0, 200) + 1.5 * fbm(X, Z, 24, 211, 4)
tipw = smooth(640, 500, X) * smooth(980, 1010, Z)
H = np.where(pq & (q < 2), np.minimum(H, ph * tipw + H * (1 - tipw)), H)

# ---------- 德国水道口的沙台与水道 ----------
MX, MZ = 1000, 180
sd = (X - MX) * -.64 + (Z - MZ) * .77
sd = sd + smooth(150, 260, sd) * (26 * fbm(X, Z, 70, 182, 3) + 7 * noise(X / 15, Z / 15, 183))
bay_floor = profile(sd, [(-60, -7), (0, -12), (40, -18), (118, -20.5), (150, -26), (200, -31.5), (262, -36.5), (300, -42), (318, -66), (338, -150), (360, -240), (390, -272), (900, -290)]) + .5 * fbm(X, Z, 34, 181, 3)
bay = smooth(480, 540, X + .15 * Z) * smooth(620, 560, Z) * smooth(40, 80, Z) * (q0 > -14)
slope_b = profile(q, [(-30, -2.2), (-6, -2.6), (0, -4), (10, -9), (22, -15.5), (38, -21), (70, -30), (140, -44), (400, -90)])
bh = smax(np.minimum(slope_b, 0), bay_floor, 5)
bh = np.where(sd > 300, smax(bay_floor, wall, 4), bh)
H = H * (1 - bay) + bh * bay
# 清洁站：沙台上几块大石头
for cx, cz, r, h in [(890, 224, 7.5, 4.6), (903, 233, 5, 3.2), (879, 236, 4.5, 2.7), (866, 214, 6, 3.4)]:
    d = np.hypot(X - cx, Z - cz) / r + .2 * noise(X / 4, Z / 4, 187)
    H = np.maximum(H, np.where(d < 1, bay_floor + h * np.sqrt(np.clip(1 - np.maximum(d, 0) ** 2.6, 0, 1)), -1e3))
def seg_d(P):
    best = np.full_like(X, 1e9)
    for (ax_, az_), (bx_, bz_) in zip(P[:-1], P[1:]):
        k = np.clip(((X - ax_) * (bx_ - ax_) + (Z - az_) * (bz_ - az_)) / ((bx_ - ax_) ** 2 + (bz_ - az_) ** 2), 0, 1)
        best = np.minimum(best, np.hypot(X - ax_ - k * (bx_ - ax_), Z - az_ - k * (bz_ - az_)))
    return best
CHAN = [[985, 190], [1030, 142], [1078, 100], [1140, 84], [1290, 48]]
cd = seg_d(CHAN) + 2.4 * fbm(X, Z, 23, 131, 3)
cbed = np.interp(X, [985, 1030, 1078, 1140, 1290], [-11, -8.5, -6.8, -5.6, -9]) + .4 * fbm(X, Z, 15, 132, 3)
H = np.where(cd < 26, np.minimum(H, cbed + 9 * smooth(9, 24, cd)), H)

# ---------- 潟湖 ----------
lq = -sdist(raster(OUTLINE['lag']) & (q0 < -20), 2) + 9 * fbm(X, Z, 60, 151, 4)
lagoon = profile(np.maximum(lq, 0), [(0, 0), (12, -3), (30, -9), (70, -15), (150, -20), (400, -24)])
pr = np.hypot(X - PIT[0], Z - PIT[1])
lagoon = np.where(pr < 260, np.maximum(lagoon, -11.5 - 9 * smooth(165, 260, pr)), lagoon)
H = np.where((q0 < -8) & (lq > 0), H + lagoon + .8 * fbm(X, Z, 40, 155, 4) * smooth(5, 40, lq), H)
def heads(seed, spacing, rmin, rmax, hmin, hmax, keep):
    rnd = np.random.default_rng(seed)
    out = np.zeros_like(X)
    g = np.arange(-1280 + spacing / 2, 1280, spacing)
    for gz in g:
        for gx in g:
            px_, pz_ = gx + rnd.uniform(-.42, .42) * spacing, gz + rnd.uniform(-.42, .42) * spacing
            r, h, k = rnd.uniform(rmin, rmax), rnd.uniform(hmin, hmax), rnd.random()
            i, j = int(px_ / CELL + N / 2), int(pz_ / CELL + N / 2)
            if not (4 < i < N - 5 and 4 < j < N - 5) or k > keep[j, i]:
                continue
            m = int(r / CELL * 1.5) + 2
            a, b, c, d = max(j - m, 0), min(j + m + 1, N), max(i - m, 0), min(i + m + 1, N)
            u = np.hypot(X[a:b, c:d] - px_, Z[a:b, c:d] - pz_) / r
            u = u + .22 * noise(X[a:b, c:d] / 5.1, Z[a:b, c:d] / 5.1, seed)
            out[a:b, c:d] = np.maximum(out[a:b, c:d], h * np.sqrt(np.clip(1 - np.maximum(u, 0) ** 2.4, 0, 1)))
    return out
clear_pit = pr > 66
bommies = heads(5, 21, 3.4, 7.4, 1.6, 4.6, np.where((H < -7) & (q0 < -20) & clear_pit, .30, 0))
bommies = np.maximum(bommies, heads(6, 15, 2.2, 4.6, .5, 1.3, np.where((H > -5) & (q0 < -14), .22, 0)))
bommies = np.minimum(bommies, np.maximum(-.9 - H, 0))
H += bommies
bay_m = (bay > .5) & (q0 > -4)

# ---------- 虚构的竖井 ----------
hr = pr + 2.4 * noise(np.arctan2(Z - PIT[1], X - PIT[0]) * 3, X * 0, 161)
HR = 46
hole = profile(hr, [(0, -109), (16, -111), (30, -113), (37, -112), (42, -104), (HR, -40), (HR + 3, -15.6), (HR + 14, -13.6), (HR + 60, -14)])
hole += 5 * np.exp(-(hr / 15) ** 2) + .8 * fbm(X, Z, 14, 162, 3) * (hr < 40)
ring = smooth(HR + 40, HR + 14, hr)
H = np.where(hr < HR + 8, np.minimum(H, hole), H * (1 - ring) + -14 * ring)
H = np.where(hr < HR + 8, hole, H)
# 崖脚石台：巨龟遗骨在这里
bx, bz = 318, 812
foot = np.hypot((X - bx) / 1.25, Z - bz) + 6 * noise(X / 23, Z / 23, 231)
H = np.maximum(H, -262 + 2.4 * fbm(X, Z, 30, 233, 4) - profile(foot, [(0, 0), (52, 2), (70, 9), (95, 30), (400, 80)]))

# ---------- 岛 ----------
islands = raster([p for p in OUTLINE['isl']])
# 七十群岛：潟湖里一丛石灰岩小岛；马拉卡尔的吊灯洞岛
ISLETS = []
_g = np.random.default_rng(70)
for _ in range(400):
    a, rr = _g.uniform(0, 2 * np.pi), np.sqrt(_g.random())
    cx, cz, r = 770 + 190 * rr * np.cos(a), -930 + 120 * rr * np.sin(a), _g.uniform(9, 25)
    if len(ISLETS) < 26 and all((cx - x) ** 2 + (cz - z) ** 2 > (r + s + 11) ** 2 for x, z, s, _t in ISLETS):
        ISLETS.append((cx, cz, r, r * _g.uniform(1.1, 1.7)))
ISLETS.append((1060, -1052, 74, 46))
def blob(cx, cz, r, seed, stretch=.32, warp=.34):
    g = np.random.default_rng(seed)
    a, k = g.uniform(0, np.pi), 1 + g.uniform(.1, 1) * stretch
    m = int(r * 1.8 / CELL) + 14; i, j = int(cx / CELL + N / 2), int(cz / CELL + N / 2)
    w = (slice(max(j - m, 0), j + m), slice(max(i - m, 0), i + m)); x, z = X[w], Z[w]
    ux = x - cx + warp * r * fbm(x, z, r * 1.5, seed, 3)
    uz = z - cz + warp * r * fbm(x, z, r * 1.5, seed + 500, 3)
    out = np.full_like(X, 1e3); out[w] = np.hypot((ux * np.cos(a) + uz * np.sin(a)) / np.sqrt(k), (-ux * np.sin(a) + uz * np.cos(a)) * np.sqrt(k))
    return out
ISLE_D = [blob(cx, cz, r, 40 + i, .32, .16 if r > 60 else .34) for i, (cx, cz, r, top) in enumerate(ISLETS)]
def karst(h, seed, keep):
    st = smooth(.5, 1.6, np.hypot(*np.gradient(h, CELL))) * keep * smooth(4, 11, h)
    h = h + st * (3.6 * fbm(X, Z, 10, seed, 3) - 2.4 * np.abs(fbm(X, Z, 21, seed + 1, 3)))
    p = h / 7.5 + .8 * fbm(X, Z, 40, seed + 2, 2); f = p - np.floor(p)
    return h + st * 2.6 * (smooth(.25, .75, f) - f)
s_isl = sdist(islands, .8) + 3 * fbm(X, Z, 24, 31, 3)
ind = np.maximum(-s_isl, 0)
low = np.clip(ind, 0, 60)
isl_h = np.where(s_isl < 0, 1.2 + profile(ind, [(0, 0), (3, 5), (8, 11), (16, 17), (34, 25), (70, 33), (160, 38)]) * (.72 + .5 * fbm(X, Z, 34, 51, 4)), 0)
isl_h = np.where(s_isl < 0, np.maximum(karst(np.maximum(isl_h, .1), 620, np.ones_like(X)), .1), 0)
near_isl = smooth(16, 2, s_isl)
H = np.where(s_isl >= 0, np.minimum(H, np.maximum(H, -2.2 - 3 * (1 - near_isl))), H)
land = s_isl < 0
H = np.where(land, isl_h, H)
F11, F65 = .84 + .34 * fbm(X, Z, 11, 90, 3), 1 + .20 * fbm(X, Z, 6.5, 190, 3)
islet = np.full_like(X, -1e3); isle_top = np.zeros_like(X)
for i, ((cx, cz, r, top), d) in enumerate(zip(ISLETS, ISLE_D)):
    islet = np.maximum(islet, r - d)
    e_ = np.clip((r - d) / r, 0, 1)
    dome = top * (1 - (1 - np.clip(e_ * 1.55, 0, 1)) ** 2.6) * F11 * F65
    isle_top = np.maximum(isle_top, np.where(d < r + 1, dome, 0))
isle_top = np.where(isle_top > 0, np.maximum(karst(isle_top, 640, np.ones_like(X)), .01), 0)
moat = smooth(14, 2, -islet)
H = np.where((islet <= 0) & (islet > -16), np.minimum(H, np.where(X > 965, -8.5, -5.4)) * moat + H * (1 - moat), H)
isl = smooth(1.5, -1.5, -islet)
H = np.where(islet > -1.5, np.maximum(H, np.where(X > 965, -8.5, -5.4)) * (1 - isl) + isle_top * isl, H)
land |= islet > 0
# 图边沉下去，不露出一刀切的浅滩
border = np.maximum(X - 1212, np.maximum(-1212 - Z, Z - 1212)) + 26 * fbm(X, Z, 90, 184, 3)
H = np.where(border > 0, H - 70 * smooth(0, 66, border) * (H < 60), H)

bowl = smooth(1.15, .55, np.hypot((X - 1020) / 130, (Z - 1040) / 85))
H = np.where(H < 0, np.minimum(H, H * (1 - bowl) + (-7.2 + .8 * fbm(X, Z, 40, 185, 3)) * bowl), H)

# ---------- 鲤鱼岛码头：照搬原来的一小块 ----------
P = np.load(pathlib.Path(__file__).parent / 'dock_patch.npz')
PX, PZ = (int(v) for v in P['origin']); ph_, pw_ = P['H'].shape
j0, i0 = (PZ + DOCK[1]) // 2 + N // 2, (PX + DOCK[0]) // 2 + N // 2
jj, ii = np.arange(ph_), np.arange(pw_); ok_i = (i0 + ii < N); ok_j = (j0 + jj < N)
sl = (slice(j0, j0 + ok_j.sum()), slice(i0, i0 + ok_i.sum()))
rx_, rz_ = X[sl] - DOCK[0], Z[sl] - DOCK[1]
pw = np.zeros_like(X); pw[sl] = smooth(1.32, .92, np.hypot((rx_ + 25) / 150, (rz_ + 893) / 82))
PH = np.zeros_like(X); PH[sl] = P['H'][:ok_j.sum(), :ok_i.sum()]
H = H * (1 - pw) + PH * pw
land = np.where(pw > .5, H > .1, land)

# ---------- 细节与沉积 ----------
slope = np.hypot(*np.gradient(H, CELL))
s_coast = ndi.distance_transform_edt(H < .1) * CELL
rough = smooth(.35, 1.1, slope) * (1 - pw)
H += (1.3 * fbm(X, Z, 11, 251, 4)) * rough * (H < 1) * smooth(.5, 3, s_coast) * (1 - .7 * quiet)
for _ in range(10):
    blur = ndi.uniform_filter(H, 3)
    k = .5 * (1 - smooth(.18, .5, slope)) * (H < .5) * (1 - pw)
    H = H + (blur - H) * k
    slope = np.hypot(*np.gradient(H, CELL))
H = np.where(H < -300, -300, H)

# ---------- 遮罩 ----------
slope = np.hypot(*np.gradient(ndi.gaussian_filter(H, .7), CELL))
depth = -H
relief = np.clip((H - ndi.gaussian_filter(H, 5)) / 2.2, -1, 1)
rock = np.clip(smooth(.42, 1.0, slope) + .45 * smooth(.2, 1, relief), 0, 1)
rim = smooth(-60, -18, q0) * (1 - smooth(30, 46, q0))
shelf_c = np.where(shelf_m, .82, 0)
tip_c = np.where(pq & (X < 640), .85, 0)
head = np.clip(bommies / 1.4, 0, 1)
station = np.where((np.hypot(X - 886, Z - 226) < 34) & (H > bay_floor + .8), .9, 0)
hard = np.clip(np.maximum.reduce([rim * .92 * (1 - bay * (q0 > 26)), head, rock * .95, shelf_c, tip_c, station]), 0, 1)
hard = np.where(cd < 14, hard * .3, hard)
grooves = np.clip(-groove - .3, 0, 1) * smooth(-46, -30, q0) * smooth(0, -8, q0)
hard *= 1 - .7 * grooves
hard = ndi.gaussian_filter(hard, .8)
patch = fbm(X, Z, 24, 261, 4)
light = np.exp(-np.maximum(depth - 6, 0) / 34)
coral = np.clip(hard * (.62 + .75 * patch + .3) * (.35 + .65 * light), 0, 1) * smooth(.8, 2.2, depth) * (1 - smooth(118, 140, depth))
coral = np.maximum(coral, .16 * smooth(.1, .5, patch) * (depth > 3) * (depth < 40) * (slope < .5))
near_isle = smooth(120, 30, ndi.distance_transform_edt(~land) * CELL)
grass = np.clip(smooth(.05, .32, fbm(X, Z, 62, 271, 4)) * (slope < .22), 0, 1) * smooth(1.3, 2.4, depth) * (1 - smooth(9, 15, depth)) * (hard < .3) * near_isle
beach = smooth(.45, .16, slope) * smooth(3, 1.4, H)
ripple = np.clip((1 - hard) * (slope < .4) * (depth > .4), 0, 1)
above = H > .10
veg = smooth(3.2, 6.5, H + 1.6 * fbm(X, Z, 14, 655, 3)) * (1 - smooth(3.0, 5.6, slope + 1.1 * fbm(X, Z, 19, 656, 3)))
mask = np.stack([
    np.where(above, np.clip(rock + smooth(.9, 1.7, slope), 0, 1), np.clip(np.maximum(rock, hard * .75), 0, 1)),
    np.where(above, veg, coral),
    np.where(above, beach, grass),
    np.where(above, 0, ripple)], 0)
PM = np.zeros((4, N, N)); PM[(slice(None), *sl)] = P['M'][:, :ok_j.sum(), :ok_i.sum()] / 255.
mask = mask * (1 - pw) + PM * pw
mask = np.clip(mask * 255 + .5, 0, 255).astype(np.uint8)

if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    h16 = np.clip(np.round(H * 100), -32768, 32767).astype('<i2')
    # 行内差分后压缩率高一截
    dh = np.diff(h16.astype(np.int32), axis=1, prepend=0).astype('<i2')
    raw = struct.pack('<4i', N, int(CELL * 100), 4, 1) + dh.tobytes() + mask.tobytes()
    data = zlib.compress(raw, 9)
    (OUT / 'terrain.bin').write_bytes(data)
    print('terrain.bin', len(data) // 1024, 'KB  高度范围', round(H.min(), 1), round(H.max(), 1))
    np.save(OUT.parent / 'tools' / '_H.npy', H.astype(np.float32))
    if '--preview' in sys.argv:
        from PIL import Image
        d = pathlib.Path(sys.argv[sys.argv.index('--preview') + 1])
        gz, gx = np.gradient(H, CELL)
        nrm = np.sqrt(1 + gx ** 2 + gz ** 2)
        shade = np.clip((.55 * -gx + .45 * -gz + .8) / nrm, 0, 1.6)
        stops = [(-300, (6, 8, 26)), (-150, (10, 24, 62)), (-110, (14, 42, 96)), (-60, (22, 78, 138)), (-28, (32, 126, 168)), (-14, (60, 178, 190)), (-5, (134, 222, 208)),
                 (-.2, (226, 240, 214)), (.2, (240, 226, 178)), (3, (214, 200, 150)), (7, (110, 146, 84)), (60, (150, 160, 140)), (120, (206, 206, 200))]
        hs = [p[0] for p in stops]
        col = np.stack([np.interp(H, hs, [p[1][c] for p in stops]) for c in range(3)], -1)
        c2 = np.array([255, 120, 90.])
        col = col * (1 - .35 * coral[..., None] * (H < 0)[..., None]) + c2 * .35 * coral[..., None] * (H < 0)[..., None]
        col = col * (1 - .5 * (mask[2] / 255.)[..., None] * (H < 0)[..., None]) + np.array([70, 140, 60.]) * .5 * (mask[2] / 255.)[..., None] * (H < 0)[..., None]
        img = np.clip(col * shade[..., None], 0, 255).astype(np.uint8)
        Image.fromarray(img).save(d / 'map.png')
        print('preview', d / 'map.png')
