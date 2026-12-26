from gk import *
from gk import _persp, _wo, _pn
from gs import _bits, bits, scatter, spread, finish

# 墙面材质共用：裂缝、流痕、墙面预览。
# 约定：游戏里竖直面上贴图的行号增大方向是世界的上方（图片在墙上是倒着的），所以这里 V 就是高度，水往 V 减小的方向流。


@njit(cache=True, fastmath=True)
def _stroke(D, S, pts, off):
    """沿路径盖变宽的线：D 取 1-距离/半宽 的最大值，S 记下带符号的横向位置。pts: x y 半宽。"""
    N = D.shape[0]
    for k in range(off.shape[0] - 1):
        for q in range(off[k], off[k + 1]):
            x, y, w = pts[q]
            if w <= .05:
                continue
            q1 = min(q + 1, off[k + 1] - 1); q0 = max(q - 1, off[k])
            tx, ty = pts[q1, 0] - pts[q0, 0], pts[q1, 1] - pts[q0, 1]
            l = np.sqrt(tx * tx + ty * ty) + 1e-9
            R = int(np.ceil(w)) + 1
            X, Y = int(np.floor(x)), int(np.floor(y))
            for j in range(Y - R, Y + R + 1):
                for i in range(X - R, X + R + 1):
                    dx, dy = i + .5 - x, j + .5 - y
                    v = 1 - np.sqrt(dx * dx + dy * dy) / w
                    if v > D[j % N, i % N]:
                        D[j % N, i % N] = v
                        S[j % N, i % N] = (dx * ty - dy * tx) / l / w


def paths(rng, n, N, L, ang, w, wander=.35, jag=.5, fork=.3):
    """断裂路径（像素）：方向慢慢漂、局部折来折去，两头收尖，偶有分叉。ang 为 [(角度, 散布, 占比)]。"""
    P, off = [], [0]
    pr = np.array([a[2] for a in ang], float); pr /= pr.sum()
    todo = []
    for _ in range(n):
        a = ang[rng.choice(len(ang), p=pr)]
        todo.append((rng.random() * N, rng.random() * N, a[0] + rng.normal(0, a[1]) + (math.pi if rng.random() < .5 else 0), rng.uniform(*L) * N, rng.uniform(*w), 0))
    while todo:
        x, y, a, l, w0, lev = todo.pop()
        m = max(8, int(l))
        t = np.arange(m)
        k1 = np.interp(t, np.linspace(0, m, max(3, m // 160) + 1), np.cumsum(rng.normal(0, wander * .45, max(3, m // 160) + 1)))
        nk = max(4, m // 14) + 1
        k2 = np.repeat(rng.normal(0, jag, nk), m // (nk - 1) + 1)[:m]
        h = a + k1 - k1[0] + ndi.gaussian_filter1d(k2, 1.5)
        px_, py_ = x + np.cumsum(np.cos(h)), y + np.cumsum(np.sin(h))
        nw = max(4, m // 40) + 1
        ww = w0 * np.interp(t, np.linspace(0, m, nw), rng.uniform(.35, 1.25, nw)) * np.minimum(1, np.minimum(t, m - t) / (.22 * m)) ** .6
        P.append(np.stack([px_, py_, ww], 1)); off.append(off[-1] + m)
        if lev < 2:
            for _ in range(rng.poisson(fork * m / 300)):
                q = int(rng.uniform(.1, .9) * m)
                todo.append((px_[q], py_[q], h[q] + rng.choice([-1, 1]) * rng.uniform(.4, 1.2), l * rng.uniform(.15, .45), ww[q] * .7, lev + 1))
    return np.concatenate(P), np.array(off, np.int64)


def stroke(N, pt):
    D = np.zeros((N, N), np.float32); S = np.zeros((N, N), np.float32)
    _stroke(D, S, *pt)
    return D, S


@njit(cache=True, fastmath=True)
def _drip(O, sx, src, L, r, side, inert, vmin, A, sy):
    """水滴从 src 出发往 V 减小的方向走，左右顺着坡滑，沿路留下痕迹。"""
    N = O.shape[0]
    for k in range(src.shape[0]):
        x, y, vx = src[k, 0], src[k, 1], 0.
        a0 = src[k, 2]; m = int(L * src[k, 3])
        for q in range(m):
            i, j = int(np.floor(x)) % N, int(np.floor(y)) % N
            vx = vx * inert - sx[j, i] * side
            if vx > 1.4: vx = 1.4
            if vx < -1.4: vx = -1.4
            x += vx; y -= 1.
            t = q / m
            O[j, i] += a0 * (1 - t) ** 1.2 * min(1., q / 12.)


def drip(sx, src, L, side=.5, inert=.75):
    N = sx.shape[0]
    O = np.zeros((N, N), np.float32)
    _drip(O, sx.astype(np.float32), src.astype(np.float64), float(L), 1., side, inert, 0., 1., sx.astype(np.float32))
    return O


def stamp_id(e, w):
    return ss(-w, w, e)


def wall_preview(folder, out, id, tile, ev=1.):
    """墙面视角：上图 4.5 m 外仰看，下图 0.9 m 近看，光从上方侧面来；另出正面 1:1 与 3×3、4×4。"""
    out = pathlib.Path(out); out.mkdir(parents=True, exist_ok=True)
    alb, t, m = load(folder, id)
    S = alb.shape[0]; up_ = np.array([0, 0, 1.])
    L = (-.62, .62, .48)                         # y 为正：从墙上方照下来
    one = tone(shade(alb, t, m[..., 2], m[..., 1], L, up_), ev)[::-1]
    Image.fromarray(np.tile(one, (3, 3, 1))).resize((1536, 1536), Image.LANCZOS).save(out / f'{id}_3x3.png')
    Image.fromarray(np.roll(one, (S // 2, S // 2), (0, 1))).save(out / f'{id}_full.png')
    a = tone(shade(alb, t, m[..., 2], m[..., 1], (-.4, .4, .85), up_), ev)[::-1]
    a = np.asarray(Image.fromarray(a).resize((384, 384), Image.LANCZOS))
    Image.fromarray(np.tile(a, (4, 4, 1))).save(out / f'{id}_4x4.png')
    mips, off, size, lvl, o = [], [], [], np.concatenate([alb, t, m], -1), 0
    while True:
        mips.append(lvl.reshape(-1, lvl.shape[-1])); off.append(o); size.append(lvl.shape[0]); o += lvl.shape[0] ** 2
        if lvl.shape[0] == 1:
            break
        lvl = half(lvl)
    mips = np.concatenate(mips).astype(np.float32); off, size = np.array(off), np.array(size)
    s = Image.new('RGB', (1500, 1410))
    for n, (d, pit, yaw, fov) in enumerate(((4.5, 48, 200, 70), (.9, 66, 168, 62))):
        W, H, q = 1500, 700, 2
        g = _persp(mips, off, size, tile, W * q, H * q, d, math.radians(pit), math.radians(yaw), math.radians(fov), 1.3, .7, 8)
        f = .5 * W / math.tan(math.radians(fov) / 2)
        yy, xx = np.mgrid[0:H * q, 0:W * q] / q
        x, y = (xx - W / 2) / f, (H / 2 - yy) / f
        cp, sp, cy, sy = math.cos(math.radians(pit)), math.sin(math.radians(pit)), math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
        dy, dz = y * cp - sp, cp + y * sp
        V = -np.stack([x * cy + dz * sy, -dz * cy + x * sy, dy], -1)
        img = shade(g[..., :3], g[..., 3:5], g[..., 7], g[..., 6], L, V)
        fog = 1 - np.exp(-g[..., 8:9] / 90)
        img = img * (1 - fog) + np.array([.45, .52, .58]) * fog
        s.paste(Image.fromarray(tone(img, ev)).resize((W, H), Image.LANCZOS), (0, n * 710))
    s.save(out / f'{id}_oblique.png')


def zoom(folder, out, id, ev=1., n=300, s=3, seed=0, L=(-.5, .6, .7)):
    """四块局部放大（墙面朝向）。"""
    alb, t, m = load(folder, id)
    im = np.tile(tone(shade(alb, t, m[..., 2], m[..., 1], L, np.array([0, 0, 1.])), ev)[::-1], (2, 2, 1))
    rng = np.random.default_rng(seed); o = []
    for k in range(4):
        x, y = rng.integers(0, alb.shape[0], 2)
        o.append(np.asarray(Image.fromarray(im[y:y + n, x:x + n]).resize((n * s, n * s), Image.BICUBIC)))
    Image.fromarray(np.concatenate([np.concatenate(o[:2], 1), np.concatenate(o[2:], 1)])).save(pathlib.Path(out) / f'{id}_zoom.png')
