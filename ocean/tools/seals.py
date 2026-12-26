"""海洋图鉴与成就的浮雕章。从成品模型压出深度图，刻上花纹，铸成和洞穴图鉴同一套的圆章。
"%TEMP%/cave-mail-blend/Scripts/python.exe" ocean/tools/seals.py [bio] [medal]，输出 ocean/assets/seals/<组>.webp。
加 check 只存高度图到 SEA_PREVIEW，不渲染。缺模型的格子用编号占位。"""
import sys, os, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from seakit import *
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter as gf, zoom
from PIL import ImageDraw
from mathutils import Vector
N = 480
SEALS = ROOT / 'assets' / 'seals'; SEALS.mkdir(parents=True, exist_ok=True)
yy, xx = np.mgrid[0:N, 0:N]; X = (xx + .5 - N / 2) / (N / 2); Y = (yy + .5 - N / 2) / (N / 2); R = np.hypot(X, Y); TH = np.arctan2(Y, X)

# 图鉴顺序与 75_sea_atlas.js 的 SEA_ATLAS 一致：编号 → [模型, 水平转角, 俯仰, 画面内旋转, 刻纹深浅, 放大]
VIEW = dict(clown=['fish_clown', 12, 6, -6, 1], angel=['fish_angel', 10, 6, -4, 1.2], tang=['fish_tang', 10, 6, -5, 1.2], butterfly=['fish_butterfly', 10, 6, -4, 1.1], idol=['fish_idol', 10, 4, -4, 1.2, .98, (-.16, -.16)],
    parrot=['fish_parrot', 12, 6, -8, .9], anthias=['fish_anthias', 10, 6, -8, .6], fusilier=['fish_fusilier', 12, 6, -12, .7], sweeper=['fish_sweeper', 10, 6, -8, .5], snapper=['fish_snapper', 12, 6, -8, 1],
    batfish=['fish_batfish', 10, 4, -4, .8], jack=['fish_jack', 12, 6, -10, .5], barracuda=['fish_barracuda', 14, 8, -24, .8], sardine=['fish_sardine', 14, 6, -18, .5], grouper=['fish_grouper', 14, 6, -6, 1],
    napoleon=['fish_napoleon', 14, 6, -4, .8], soldier=['fish_soldier', 12, 6, -6, .7], lionfish=['fish_lion', 28, 14, -4, 1], moray=['moray', 24, 16, -22, .9], gardeneel=['gardeneel', 20, 4, 0, 1],
    turtle=['turtle', 40, 52, 0, 1.1], manta=['manta', 58, 48, 0, .9], eagleray=['eagleray', 50, 52, 0, 1.2, .95, (-.17, .16)], whaleshark=['whaleshark', 26, 24, -10, 1.2], reefshark=['reefshark', 24, 12, -14, .8],
    hammerhead=['hammerhead', 34, 32, -12, .6], whale=['whale', 24, 10, -14, .8], greyreef=['greyreef', 24, 12, -14, .8], silvertip=['silvertip', 24, 12, 14, .8], longfin=['longfin', 26, 22, -12, .8], tiger=['tiger', 24, 12, -12, 1.1],
    sperm=['sperm', 22, 8, 12, .9], bumphead=['fish_bumphead', 14, 6, -6, .9], nautilus=['nautilus', 14, 6, 0, .9], dolphin=['dolphin', 18, 8, -22, .5], jellymoon=['jelly_moon', 10, 12, 8, .5], jellycrown=['jelly_crown', 10, 10, -8, .6],
    octopus=['octopus', 40, 34, 0, .7], lobster=['lobster', 44, 46, 0, .9],
    staghorn=['coral_staghorn_a', 20, 16, 0, .3], table=['coral_table_a', 20, 16, 0, .3], brain=['coral_brain_a', 20, 34, 0, 3.2], porites=['coral_porites', 20, 22, 0, .5], softcoral=['softcoral_a', 10, 10, 0, .4],
    seafan=['seafan_a', 0, 4, 0, .3], anemone=['anemone', 20, 30, 0, .4], barrel=['sponge_barrel', 20, 24, 0, .5], cupcoral=['cupcoral', 20, 44, 0, .5], clam=['clam', 30, 40, 0, .8], starfish=['starfish', 0, 84, 12, .5], crinoid=['crinoid', 10, 34, 0, .3])
ORDER = re.findall(r"^  \['(\w+)', '", (ROOT / 'src/75_sea_atlas.js').read_text(encoding='utf8').split('const SEA_ATLAS = [')[1].split('\n].map')[0], re.M)
MEDALS = ['seaLeap', 'seaSketch', 'seaTide', 'seaPot', 'seaRide', 'seaStorm', 'seaRiver', 'seaGuixu']


@numba.njit(cache=True)
def raster(P, T, uv, n):
    """正交投影的深度缓冲，同时记下贴图坐标。"""
    Z = np.full((n, n), -1e9); U = np.zeros((n, n, 2))
    for t in range(T.shape[0]):
        a, b, c = T[t]
        x0, y0, x1, y1, x2, y2 = P[a, 0], P[a, 1], P[b, 0], P[b, 1], P[c, 0], P[c, 1]
        d = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(d) < 1e-9: continue
        lo_x, hi_x = max(0, int(np.floor(min(x0, x1, x2)))), min(n - 1, int(np.ceil(max(x0, x1, x2))))
        lo_y, hi_y = max(0, int(np.floor(min(y0, y1, y2)))), min(n - 1, int(np.ceil(max(y0, y1, y2))))
        for j in range(lo_y, hi_y + 1):
            for i in range(lo_x, hi_x + 1):
                px, py = i + .5, j + .5
                w1 = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / d; w2 = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / d; w0 = 1 - w1 - w2
                if w0 < -.001 or w1 < -.001 or w2 < -.001: continue
                z = w0 * P[a, 2] + w1 * P[b, 2] + w2 * P[c, 2]
                if z > Z[j, i]:
                    Z[j, i] = z
                    for k in range(2): U[j, i, k] = w0 * uv[a, k] + w1 * uv[b, k] + w2 * uv[c, k]
    return Z, U


def load(name):
    f = MODELS / f'{name}.json'
    if not f.exists(): return None
    doc = json.loads(f.read_text(encoding='utf8')); b = (MODELS / f'{name}.bin').read_bytes(); l = doc['lods'][0]; nv, at = l['nv'], l['at']
    v = np.frombuffer(b, '<u2', nv * 4, at['pos']).reshape(-1, 4)[:, :3] / 65535 * np.array(doc['span']) + np.array(doc['lo'])
    uv = np.frombuffer(b, '<u2', nv * 2, at['uv']).reshape(-1, 2) / 65535
    t = np.frombuffer(b, '<u4' if l['big'] else '<u2', l['ni'], at['idx']).reshape(-1, 3).astype(np.int64)
    c = MODELS / doc['tex']['c'] if 'c' in doc['tex'] else None
    return v, uv, t, (np.asarray(Image.open(c).convert('L'), float) / 255 if c else None)


def relief(name, yaw, pitch, roll, carve=1., fit=.70, off=(0, 0), flip=False):
    """模型 → 高度图 0..1。厚度压扁成浮雕，明暗花纹刻进表面。"""
    m = load(name)
    if m is None: return None
    v, uv, t, tex = m
    a, b, r = np.radians([yaw, pitch, roll])
    x, y, z = v[:, 0] * np.cos(a) + v[:, 2] * np.sin(a), v[:, 1], v[:, 2] * np.cos(a) - v[:, 0] * np.sin(a)
    y, z = y * np.cos(b) - z * np.sin(b), z * np.cos(b) + y * np.sin(b)
    if flip: x = -x
    x, y = x * np.cos(r) - y * np.sin(r), y * np.cos(r) + x * np.sin(r)
    # 用包住投影的最小圆定大小
    c = np.array([(x.min() + x.max()) / 2, (y.min() + y.max()) / 2])
    for _ in range(300):
        d = np.hypot(x - c[0], y - c[1]); i = d.argmax(); c += (np.array([x[i], y[i]]) - c) * .02
    rad = np.hypot(x - c[0], y - c[1]).max(); s = fit * N / 2 / rad; K = 2
    P = np.stack([((x - c[0]) * s + N / 2 + off[0] * N / 2) * K, (N / 2 + off[1] * N / 2 - (y - c[1]) * s) * K, z * s], 1)
    Z, U = raster(P, t, uv, N * K); on = Z > -1e8
    if not on.any(): return None
    lo, hi = np.percentile(Z[on], 1), np.percentile(Z[on], 99.5); H = np.where(on, np.clip((Z - lo) / max(hi - lo, 1e-6), 0, 1.05), 0)
    # 压扁：整体起伏减弱，局部细节保留
    base = gf(np.where(on, H, 0), 26) / np.maximum(gf(on.astype(float), 26), 1e-3)
    H = np.where(on, .42 + .34 * base + 1.15 * (H - base), 0)
    if tex is not None and carve:
        h, w = tex.shape; L = tex[np.clip(((1 - U[..., 1]) * h).astype(int), 0, h - 1), np.clip((U[..., 0] * w).astype(int), 0, w - 1)]
        L = np.where(on, L, 0); mean = gf(L, 22) / np.maximum(gf(on.astype(float), 22), 1e-3)
        H += np.where(on, np.clip(L - mean, -.35, .35) * .42 * carve, 0)
    d = edt(on); H *= np.sqrt(1 - (1 - np.clip(d / 9, 0, 1)) ** 2)      # 边缘圆下去
    return np.clip(H.reshape(N, K, N, K).mean((1, 3)), 0, 1.3)


# ---------- 手画的部分：在 100×100 的方格里写，y 向下 ----------
class Art:
    def __init__(s): s.H = np.zeros((N, N))
    def mask(s, fn):
        im = Image.new('L', (N * 2, N * 2)); fn(ImageDraw.Draw(im), lambda p: [(x * N / 50, y * N / 50) for x, y in p]); return np.asarray(im.resize((N, N), Image.LANCZOS), float) / 255
    def dome(s, m, r, h):
        t = np.clip(edt(m > .5) / r, 0, 1); q = gf(np.sqrt(1 - (1 - t) ** 2) * h, 1.1); s.H = np.where(m > .5, np.maximum(s.H * .5 + q * .75, q), s.H); return s
    def poly(s, pts, r=8, h=.7): return s.dome(s.mask(lambda d, k: d.polygon(k(pts), fill=255)), r, h)
    def line(s, pts, w=2.4, h=.62):
        p = spline(pts)
        def f(d, k):
            q = k(p); d.line(q, fill=255, width=int(w * N / 50), joint='curve'); e = w * N / 100
            for x, y in (q[0], q[-1]): d.ellipse([x - e, y - e, x + e, y + e], fill=255)
        return s.dome(s.mask(f), w * N / 200, h)
    def hole(s, m, depth=.5): s.H = s.H - gf(m, 1.4) * depth * (s.H > .02); return s
    def put(s, H, over=True):
        if H is not None: s.H = np.where(H > .03, np.maximum(H, s.H * .35), s.H) if over else np.maximum(H, s.H)
        return s


def spline(pts, n=24):
    p = np.array(pts, float)
    if len(p) < 3: return [tuple(q) for q in p]
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]); out = []
    for i in range(1, len(q) - 2):
        for t in np.linspace(0, 1, n, endpoint=False):
            a, b, c, d = q[i - 1:i + 3]; out.append(tuple(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)))
    return out + [tuple(p[-1])]


wave = lambda y, x0=20, x1=80, a=2.2, n=4: [(x0 + (x1 - x0) * i / (n * 2), y + (a if i % 2 else -a)) for i in range(n * 2 + 1)]
ring = lambda cx, cy, r, a0=0, a1=360, k=40, sq=1.: [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / k)), cy + r * sq * math.sin(math.radians(a0 + (a1 - a0) * i / k))) for i in range(k + 1)]


def place(id):
    s = Art()
    if id == 'window':      # 断崖上的拱窗，窗里游过一条鱼
        s.poly([(16, 26), (30, 17), (52, 15), (72, 19), (85, 32), (87, 56), (80, 74), (66, 84), (44, 86), (24, 78), (13, 58), (12, 40)], 26, .8)
        m = s.mask(lambda d, k: d.polygon(k([(32, 66), (31, 46), (38, 33), (52, 28), (64, 34), (69, 48), (67, 67), (56, 72), (42, 72)]), fill=255)); s.H *= 1 - gf(m, 1.5)
        for a in [((20, 40), (27, 44), (26, 56)), ((74, 36), (77, 48), (74, 60)), ((40, 20), (50, 22), (62, 20)), ((30, 78), (46, 80), (64, 77))]: s.hole(s.mask(lambda d, k: d.line(k(spline(a)), fill=255, width=9)), .22)
        s.put(relief('manta', 58, 46, -14, .5, .20, (.0, .02)))
    elif id == 'tide':      # 天窗下的光柱与钟乳石
        s.poly([(14, 60), (16, 36), (28, 20), (40, 16), (43, 22), (57, 22), (60, 16), (72, 20), (84, 36), (86, 60), (78, 60), (74, 42), (66, 33), (34, 33), (26, 42), (22, 60)], 10, .85)
        for i, x in enumerate([44, 50, 56]): s.line([(x, 24), (x + (i - 1) * 5, 70)], 1.8, .34)
        for x, l in [(31, 14), (37, 9), (63, 10), (69, 16)]: s.poly([(x - 2.4, 33), (x + 2.4, 33), (x, 33 + l)], 4, .6)
        for x, l in [(28, 13), (72, 17), (38, 7)]: s.poly([(x - 4, 76), (x + 4, 76), (x, 76 - l)], 6, .6)
        s.line(wave(77, 20, 80, 1.5), 2.2, .5)
    elif id == 'pot':       # 从空中看：环礁里一只深色的眼睛
        for r, h, w in [(35, .5, 6.5), (24, .62, 4)]: s.line(ring(50, 50, r), w, h)
        d = np.hypot(X, Y); s.H = np.where(d < .40, .10 + .34 * np.clip((d - .1) / .3, 0, 1) ** 3, s.H)
        for r in (.13, .22, .31): s.H += np.exp(-((d - r) / .012) ** 2) * .12
        for a in range(0, 360, 24): s.poly(ring(50 + 35 * math.cos(math.radians(a + 5)), 50 + 35 * math.sin(math.radians(a + 5)), 2.2 + a % 5 * .3, k=12), 6, .82)
    elif id == 'twin':      # 双峰与水线
        s.poly([(12, 78), (24, 56), (30, 36), (37, 27), (44, 38), (50, 55), (56, 44), (63, 38), (70, 48), (78, 64), (88, 78)], 30, .95)
        for a in [((37, 30), (34, 46), (26, 64)), ((38, 32), (42, 50), (44, 70)), ((63, 42), (60, 56), (62, 72)), ((64, 42), (71, 58), (76, 72))]: s.hole(s.mask(lambda d, k: d.line(k(spline(a)), fill=255, width=10)), .26)
        s.line(wave(20, 24, 76, 1.8, 3), 2.2, .55)
        for i in range(9): a = i * 40; s.put(relief('fish_barracuda', 10, 4, -20 - a * .2, .3, .085, (.02 + .42 * math.cos(math.radians(a)), -.02 + .17 * math.sin(math.radians(a)))))
    elif id == 'stone':     # 石林
        for x, t, w in [(22, 44, 5), (33, 30, 6), (45, 40, 5), (56, 22, 7), (69, 36, 5.5), (79, 48, 4.5)]:
            s.poly([(x - w, 78), (x - w * .8, t + 14), (x - w * .45, t + 3), (x, t), (x + w * .5, t + 4), (x + w * .85, t + 16), (x + w, 78)], 12, .85)
            for k in (-.35, .2): s.hole(s.mask(lambda d, kk: d.line(kk([(x + w * k, t + 9), (x + w * k * 1.3, 76)]), fill=255, width=6)), .22)
        s.line(wave(80, 16, 84, 1.2), 2.4, .5)
    elif id == 'aoe':
        h = relief('ao_bones', 20, 58, 0, .4, .74)
        if h is None: return None
        s.put(h)
    return s.H


def medal(id):
    s = Art()
    if id == 'seaLeap':     # 栈桥、跃入水中的弧线、日头
        s.line([(17, 40), (40, 40)], 3.4, .75); s.line([(22, 41), (22, 60)], 2.4, .5); s.line([(34, 41), (34, 62)], 2.4, .5)
        s.line([(40, 34), (52, 24), (64, 32), (68, 48)], 2.6, .8); s.poly([(62.5, 46), (73.5, 46), (68, 55)], 6, .85)
        s.line(ring(74, 26, 5.5), 2, .7)
        for a in range(0, 360, 45): s.line([(74 + 9 * math.cos(math.radians(a)), 26 + 9 * math.sin(math.radians(a))), (74 + 12 * math.cos(math.radians(a)), 26 + 12 * math.sin(math.radians(a)))], 1.5, .5)
        s.line(wave(62, 18, 82, 2.6, 3), 3, .8); s.line(wave(71, 24, 76, 2.2, 3), 2.6, .6); s.line(wave(79, 34, 66, 1.8, 2), 2.2, .45)
    elif id == 'seaSketch':
        s.put(relief('coral_staghorn_a', 20, 14, 0, .3, .40, (-.22, .26))); s.put(relief('coral_brain_a', 20, 30, 0, 3.2, .26, (.32, .38)))
        for n, o, f, r in [('fish_angel', (.10, -.24), .30, -6), ('fish_clown', (.42, .02), .15, 10), ('fish_butterfly', (-.38, -.34), .19, -8)]: s.put(relief(n, 10, 5, r, 1, f, o))
    elif id == 'seaTide':
        for r, h in [(35, .75), (26, .6), (17, .45)]: s.line(ring(50, 58, r, 182, 358), 4.2, h)
        s.line(wave(62, 16, 84, 2.6, 4), 3, .8); s.line(wave(71, 24, 76, 2.2, 3), 2.6, .6); s.put(relief('turtle', 30, 40, 0, .8, .17, (0, .02)))
    elif id == 'seaPot':
        s.line(ring(50, 27, 31, sq=.26), 3.4, .8); s.line([(19, 28), (26, 50), (30, 72), (42, 80), (58, 80), (70, 72), (74, 50), (81, 28)], 3.6, .8)
        s.line([(50, 28), (50, 62)], 1.7, .5); s.poly([(45, 60), (55, 60), (50, 68)], 6, .8)
        for y, w in [(42, 17), (54, 14)]: s.line(ring(50, y, w, 20, 160, sq=.22), 1.6, .35)
    elif id == 'seaRide':
        s.put(relief('whaleshark', 26, 26, -16, 1.2, .66, (0, -.04))); s.put(relief('fish_fusilier', 10, 4, -16, .3, .09, (-.34, .42))); s.put(relief('fish_fusilier', 10, 4, -16, .3, .09, (-.14, .50)))
    elif id == 'seaStorm':
        for k, (r, n) in enumerate([(.60, 11), (.40, 8), (.21, 5)]):
            for i in range(n):
                a = i * 360 / n + k * 17; s.put(relief('fish_barracuda' if (MODELS / 'fish_barracuda.json').exists() else 'fish_fusilier', 10, 6, 90 - a, .3, (.165, .145, .115)[k], (r * math.cos(math.radians(a)), r * math.sin(math.radians(a)))))
    elif id == 'seaRiver':
        for k, h in [(0, .8), (6.5, .62), (13, .46)]: s.line([(20 + k, 26), (40 + k * .6, 34), (34 + k * .9, 52), (52 + k * .4, 62), (62 + k * .5, 78)], 3, h)
        s.line(ring(62, 36, 13, -200, 80), 2.6, .6); s.put(relief('manta', 58, 50, 24, .5, .22, (.26, -.28)))
    elif id == 'seaGuixu':
        h = relief('turtle', 0, 86, 90, 1.1, .56, (0, -.06))
        if h is not None: s.put(h)
        for r, a0, a1 in [(37, 25, 155), (30, 40, 140)]: s.line(ring(50, 50, r, a0, a1), 2.6, .55)
    return s.H


def disc(H):
    base = .16 * np.clip(R / .86, 0, 1) ** 2
    rim = np.clip(1 - np.abs(R - .915) / .070, 0, 1); rim = np.sqrt(1 - (1 - rim) ** 2) * .95
    a = (TH / (2 * np.pi) * 96) % 1; bead = np.sqrt(np.clip(1 - ((a - .5) * 2) ** 2 - ((R - .812) / .026) ** 2, 0, 1)) * .34
    return base + rim + bead + np.clip(1 - np.abs(R - .772) / .010, 0, 1) * .20 + gf(H, .7) * np.clip((.80 - R) / .05, 0, 1)


# ---------- 铸章 ----------
MET = {'bronze': ('8a5a26', 'f2c67c', '12302c', .34), 'pewter': ('5d6a6c', 'dfe6df', '0c1a1e', .36), 'teal': ('2f6d70', 'c4efe6', '071c22', .34), 'copper': ('8f4a2b', 'f0b28e', '1b2b28', .33), 'silver': ('7f8c92', 'f3f8f8', '101a20', .30), 'gold': ('a3742a', 'ffe09a', '2a1a0a', .28), 'platinum': ('6f8f96', 'e8ffff', '0a2028', .26)}
hx = lambda h: tuple(float(c) for c in rgb('#' + h))


def metal(name):
    b_, h_, c_, r_ = MET[name]; m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; nd, L = t.nodes, t.links; b = nd['Principled BSDF']
    col = lambda h: (*hx(h), 1)
    a = nd.new('ShaderNodeAttribute'); a.attribute_name = 'cav'; sp = nd.new('ShaderNodeSeparateXYZ'); L.new(a.outputs['Vector'], sp.inputs[0])
    n = nd.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 5; n.inputs['Detail'].default_value = 8; tc = nd.new('ShaderNodeTexCoord'); L.new(tc.outputs['Object'], n.inputs['Vector'])
    m0 = nd.new('ShaderNodeMixRGB'); m0.blend_type = 'MULTIPLY'; m0.inputs[0].default_value = .55; m0.inputs[1].default_value = col(b_); L.new(n.outputs[0], m0.inputs[2])
    m1 = nd.new('ShaderNodeMixRGB'); m1.inputs[2].default_value = col(h_); L.new(m0.outputs[0], m1.inputs[1]); L.new(sp.outputs[1], m1.inputs[0])
    m2 = nd.new('ShaderNodeMixRGB'); m2.inputs[2].default_value = col(c_); L.new(m1.outputs[0], m2.inputs[1]); L.new(sp.outputs[0], m2.inputs[0]); L.new(m2.outputs[0], b.inputs['Base Color'])
    for lo, hi, to in [(r_, .85, 'Roughness'), (.95, .25, 'Metallic')]:
        k = nd.new('ShaderNodeMapRange'); k.inputs['To Min'].default_value = lo; k.inputs['To Max'].default_value = hi; L.new(sp.outputs[0], k.inputs[0]); L.new(k.outputs[0], b.inputs[to])
    f = nd.new('ShaderNodeTexNoise'); f.inputs['Scale'].default_value = 70; f.inputs['Detail'].default_value = 3; L.new(tc.outputs['Object'], f.inputs['Vector'])
    bp = nd.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .16; bp.inputs['Distance'].default_value = .012; L.new(f.outputs[0], bp.inputs['Height']); L.new(bp.outputs[0], b.inputs['Normal'])
    return m


def coin(H, mat, cx, cy, M=300):
    Z = zoom(disc(H), M / N, order=1)[:M, :M]; g = np.linspace(-1, 1, M); x, y = np.meshgrid(g, -g); r = np.hypot(x, y); ok = r <= .992
    cav = np.clip((gf(Z, M * .017) - Z) * 4.2, 0, 1); hi = np.clip((Z - gf(Z, M * .03)) * 2.6 + .12 * (r > .86), 0, 1)
    idx = -np.ones(M * M, int); idx[ok.ravel()] = np.arange(ok.sum()); v = np.stack([x[ok] + cx, y[ok] + cy, Z[ok] * .17], 1)
    a = np.arange(M * M).reshape(M, M); q = idx[np.stack([a[:-1, :-1], a[1:, :-1], a[1:, 1:], a[:-1, 1:]], -1).reshape(-1, 4)]; q = q[(q >= 0).all(1)]
    me = bpy.data.meshes.new('c'); me.vertices.add(len(v)); me.vertices.foreach_set('co', v.ravel()); me.loops.add(q.size); me.loops.foreach_set('vertex_index', q.ravel()); me.polygons.add(len(q)); me.polygons.foreach_set('loop_start', np.arange(0, q.size, 4)); me.polygons.foreach_set('use_smooth', np.ones(len(q), bool))
    me.attributes.new('cav', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.stack([cav[ok], hi[ok], 0 * hi[ok]], 1).astype('f4').ravel())
    me.update(calc_edges=True); me.materials.append(mat); bpy.context.scene.collection.objects.link(bpy.data.objects.new('c', me))
    bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=.992, depth=.3, location=(cx, cy, -.151)); bpy.context.object.data.materials.append(mat)


def studio(cols, rows, px):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'
    pr = bpy.context.preferences.addons.get('cycles') or (bpy.ops.preferences.addon_enable(module='cycles') and bpy.context.preferences.addons['cycles'])
    try:
        pr.preferences.compute_device_type = 'OPTIX'; pr.preferences.get_devices()
        for d in pr.preferences.devices: d.use = d.type == 'OPTIX'
        sc.cycles.device = 'GPU'
    except Exception as e: print('GPU 不可用', e)
    sc.cycles.samples, sc.cycles.use_denoising = 48, True; sc.render.film_transparent = True; sc.view_settings.view_transform = 'Filmic' if False else 'Standard'
    sc.render.resolution_x, sc.render.resolution_y = cols * px, rows * px; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; t = w.node_tree; t.nodes.clear(); L = t.links; tc = t.nodes.new('ShaderNodeTexCoord'); tot = None
    for d, lo, hi, c, k in [((0, 0, 1), -1, 1, (.10, .15, .17), .55), ((-.55, .62, .62), .72, .95, (1, .86, .62), 6.5), ((.8, .25, .45), .80, .95, (.42, .80, 1), 2.6), ((0, -.85, .35), .75, .95, (1, .58, .28), .9)]:
        v = t.nodes.new('ShaderNodeVectorMath'); v.operation = 'DOT_PRODUCT'; v.inputs[1].default_value = Vector(d).normalized(); L.new(tc.outputs['Generated'], v.inputs[0])
        r = t.nodes.new('ShaderNodeMapRange'); r.interpolation_type = 'SMOOTHSTEP'; r.inputs['From Min'].default_value = lo; r.inputs['From Max'].default_value = hi; L.new(v.outputs['Value'], r.inputs[0])
        b = t.nodes.new('ShaderNodeBackground'); b.inputs[0].default_value = (*c, 1); m = t.nodes.new('ShaderNodeMath'); m.operation = 'MULTIPLY'; m.inputs[1].default_value = k; L.new(r.outputs[0], m.inputs[0]); L.new(m.outputs[0], b.inputs[1])
        if tot is None: tot = b
        else: a = t.nodes.new('ShaderNodeAddShader'); L.new(tot.outputs[0], a.inputs[0]); L.new(b.outputs[0], a.inputs[1]); tot = a
    o = t.nodes.new('ShaderNodeOutputWorld'); L.new(tot.outputs[0], o.inputs[0])
    bpy.ops.object.light_add(type='SUN', location=(0, 0, 9)); s = bpy.context.object; s.rotation_euler = (-Vector((-5, 5.6, 5.2))).to_track_quat('-Z', 'Y').to_euler(); s.data.energy = 2.6; s.data.angle = .16; s.data.color = (1, .93, .82)
    bpy.ops.object.camera_add(location=(0, 0, 20)); cam = bpy.context.object; cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(cols, rows) * 2.04; sc.camera = cam


def cast(name, items, cols, px=192):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    rows = -(-len(items) // cols); mats = {k: metal(k) for k in {m for _, m in items}}
    for i, (H, m) in enumerate(items): coin(H if H is not None else np.zeros((N, N)), mats[m], (i % cols) * 2.04 - (cols - 1) * 1.02, -(i // cols) * 2.04 + (rows - 1) * 1.02)
    studio(cols, rows, px); png = PREVIEW / f'seal_{name}.png'; bpy.context.scene.render.filepath = str(png); bpy.ops.render.render(write_still=True)
    Image.open(png).save(SEALS / f'{name}.webp', quality=88, method=6); print(name, (SEALS / f'{name}.webp').stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    PREVIEW.mkdir(parents=True, exist_ok=True); args = sys.argv[1:]; check = 'check' in args; want = [a for a in args if a != 'check'] or ['bio', 'medal']
    assert len(ORDER) == 57, len(ORDER)
    for w in want:
        if w == 'bio':
            hs = [relief(VIEW[k][0], *VIEW[k][1:]) if k in VIEW else place(k) for k in ORDER]; print('缺', [k for k, h in zip(ORDER, hs) if h is None])
            items, cols = [(h, 'bronze' if i < 39 else 'pewter' if i < 51 else 'gold') for i, h in enumerate(hs)], 10
        else: items, cols = [(medal(k), ('copper', 'silver', 'gold', 'platinum')[i // 2]) for i, k in enumerate(MEDALS)], 4
        if check:
            rows = -(-len(items) // cols); im = Image.new('L', (cols * 200, rows * 200))
            for i, (h, _) in enumerate(items):
                if h is not None: im.paste(Image.fromarray((np.clip(h, 0, 1) * 255).astype(np.uint8)).resize((200, 200)), (i % cols * 200, i // cols * 200))
            im.save(PREVIEW / f'seal_{w}_h.png')
        else: cast(w, items, cols, 192 if w == 'bio' else 320)
