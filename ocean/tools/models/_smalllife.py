"""水母、章鱼、龙虾共用件：同心环网格、褶边口腕、三棱细丝、贴图坐标搬运。只给本组脚本用。"""
from _softlife import *


def stitch(na, nb):
    """两圈点数不同的环之间铺三角。返回 [(哪圈, 序号), …] 三个一组，a 圈在内。"""
    i = j = 0
    out = []
    while i < na or j < nb:
        if j >= nb or (i < na and (i + 1) / na <= (j + 1) / nb + 1e-9):
            out.append(((0, i), (0, i + 1), (1, j))); i += 1
        else:
            out.append(((0, i), (1, j + 1), (1, j))); j += 1
    return out


def disk(surf, rs, ns, uvf, rigf, up=True, mat=0):
    """同心环盘面。surf(r, a) → 位置；rs 递增的半径 0..1，首个为 0 时是中心点；ns 每圈点数；
    uvf(r, a) → uv；rigf(r, a) → (n,4)。up 法线朝上。"""
    V, U, R, off = [], [], [], []
    k = 0
    for r, n in zip(rs, ns):
        a = np.arange(n) / n * tau
        q = np.full(n, float(r))
        V.append(surf(q, a)); U.append(uvf(q, a)); R.append(rigf(q, a)); off.append(k); k += n
    F = []
    for m in range(len(rs) - 1):
        na, nb = ns[m], ns[m + 1]
        for tri in stitch(na, nb):
            if na == 1 and tri[0][0] == 0 and tri[1][0] == 0:
                continue
            F.append([off[m + w] + (q % ns[m + w]) for w, q in tri])
    V, U, R, F = np.concatenate(V), np.concatenate(U), np.concatenate(R), np.array(F)
    g = G(V, F, U[F], R, mat)
    n = Geo.normals(g)
    if (n[:, 1].sum() > 0) != up:
        g = g.flipped()
    return g


def spikes(P, D, L, rad, uv, rigs, bend=None, segs=2, rng=None, tint=None):
    """一批三棱细丝：根 P、方向 D、长 L、半径 rad，bend 弯向（每根一个向量，按长度平方加）。
    uv=(u0,v0,u1,v1) 一条竖带；rigs (k,3) = 根 rig.x, 梢 rig.x, 部位；rig.w 由第 4 列给。"""
    rng = rng or np.random.default_rng(0)
    k = len(P)
    B = basis(D)
    q = np.linspace(0, 1, segs + 1)
    a0 = rng.random(k) * tau
    bend = np.zeros((k, 3)) if bend is None else bend
    V, N, R, X = [], [], [], []
    for m, t in enumerate(q):
        c = P + D * (L * t)[:, None] + bend * (t ** 2)[..., None]
        T = unit(D * L[:, None] + bend * 2 * t)
        x = unit(B[..., 0] - T * (B[..., 0] * T).sum(1, keepdims=True)); y = np.cross(T, x)
        rr = rad * (1 - .55 * t)
        if m == segs:
            V.append(c[:, None]); N.append(T[:, None]); X.append(np.tile([[.5, 1.]], (k, 1, 1)))
        else:
            an = a0[:, None] + np.arange(3) / 3 * tau
            e = np.cos(an)[..., None] * x[:, None] + np.sin(an)[..., None] * y[:, None]
            V.append(c[:, None] + e * rr[:, None, None]); N.append(e)
            X.append(np.broadcast_to(np.stack([np.array([0, .5, 1.]), np.full(3, t)], -1), (k, 3, 2)))
        n = 1 if m == segs else 3
        r = np.zeros((k, n, 4))
        r[..., 0] = (rigs[:, 0] + (rigs[:, 1] - rigs[:, 0]) * t)[:, None]
        r[..., 1] = .4 + .6 * t; r[..., 2] = rigs[:, 2:3]; r[..., 3] = rigs[:, 3:4]
        R.append(r)
    V, N, R, X = (np.concatenate(z, 1) for z in (V, N, R, X))
    nv = V.shape[1]
    f = []
    for m in range(segs):
        for j in range(3):
            a, b = m * 3 + j, m * 3 + (j + 1) % 3
            if m == segs - 1:
                f.append((a, b, segs * 3))
            else:
                f += [(a, b, b + 3), (a, b + 3, a + 3)]
    f = np.array(f)
    a, b, c = (V[0][f[0, z]] for z in range(3))
    if np.cross(b - a, c - a) @ N[0][f[0]].sum(0) < 0:
        f = f[:, ::-1]
    F = (f[None] + np.arange(k)[:, None, None] * nv).reshape(-1, 3)
    X = np.array(uv[:2]) + X * (np.array(uv[2:]) - np.array(uv[:2]))
    t3 = np.ones((k, 3)) if tint is None else tint
    return G(V.reshape(-1, 3), F, X.reshape(-1, 2)[F], R.reshape(-1, 4), 0, N.reshape(-1, 3), np.repeat(t3, nv, 0))


def frill(mid, side, width, amp, waves, rows, nrm, rect, rig, seed=0, tint=None, phase0=0., curl=0., thick=.0003):
    """褶边薄片：沿中线 mid (m,3) 往 side (m,3) 方向伸出 width (m,)，越往外起伏越大（amp (m,)，沿 nrm (m,3) 摆），
    waves 为沿长度的累计相位 (m,)，每个波至少给六个采样点才圆。rows 横向位置 0..1。双面各一层，背靠背。"""
    m = len(mid)
    rng = np.random.default_rng(seed)
    P, U, R = [], [], []
    s = arc(mid) / arc(mid)[-1]
    slow = np.interp(s, np.linspace(0, 1, 7), rng.uniform(.65, 1.3, 7))
    T = unit(np.gradient(mid, axis=0))
    for q in rows:
        ph = waves + phase0 + .55 * q
        o = amp * slow * q ** 1.5 * np.sin(ph)
        w = width * (q + .10 * q * np.cos(ph * .5 + .6))
        back = mid + side * w[:, None] + nrm * (o - curl * width * q * q)[:, None]
        P.append(back - T * (amp * slow * q ** 1.5 * .27 * np.sin(2 * ph))[:, None])        # 褶峰鼓成 Ω 形
        U.append(np.stack([np.full(m, q), s], -1)); R.append(rig)
    P, U, R = np.stack(P, 1), np.stack(U, 1), np.stack(R, 1)
    U = np.array(rect[:2]) + U * (np.array(rect[2:]) - np.array(rect[:2]))
    a = skin(P, U, rig=R, tint=tint)
    a.nrm = Geo.normals(a)
    b = a.flipped()
    k = np.tile(np.minimum(np.asarray(rows) * 2.5, 1), m)[:, None] * thick
    a.v, b.v = a.v + a.nrm * k, b.v + b.nrm * k
    return a, b


def polyshape(q, xs, ys):
    return np.interp(q, xs, ys)


def carry_uv(src, dst, charts=None, chunk=4000):
    """把 src 的贴图坐标搬到形状相近的 dst：先按三角形重心定归哪块贴图岛，再逐角在同一岛里找最近的面取重心坐标。"""
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    C = np.zeros(len(src.f), int) if charts is None else charts
    trees = {}
    for c in np.unique(C):
        i = np.nonzero(C == c)[0]
        trees[c] = (BVHTree.FromPolygons(src.v.tolist(), src.f[i].tolist()), i)
    ctr = dst.v[dst.f].mean(1)
    whole = BVHTree.FromPolygons(src.v.tolist(), src.f.tolist())
    uv = np.zeros((len(dst.f), 3, 2))
    own = np.zeros(len(dst.f), int)
    for k in range(len(dst.f)):
        own[k] = C[whole.find_nearest(Vector(ctr[k]))[2]]
        tree, i = trees[own[k]]
        for j in range(3):
            p = dst.v[dst.f[k, j]]
            h = tree.find_nearest(Vector(p))
            t = i[h[2]]
            a, b, c = src.v[src.f[t]]
            e1, e2, d = b - a, c - a, p - a
            g11, g12, g22 = e1 @ e1, e1 @ e2, e2 @ e2
            det = g11 * g22 - g12 * g12 + 1e-20
            u = (g22 * (d @ e1) - g12 * (d @ e2)) / det; w = (g11 * (d @ e2) - g12 * (d @ e1)) / det
            u, w = np.clip(u, -.6, 1.6), np.clip(w, -.6, 1.6)
            uv[k, j] = src.uv[t, 0] * (1 - u - w) + src.uv[t, 1] * u + src.uv[t, 2] * w
    return uv, own


def lines(px, polys, blur_=0.):
    """在 px×px 的图上画一批折线（抗锯齿，坐标 0..1）。polys: [(点 (n,2), 起始粗细, 末端粗细 像素, 亮度 0..1)]，先暗后亮。"""
    im = np.zeros((px, px), np.uint8)
    for p, w0, w1, v in sorted(polys, key=lambda t: t[3]):
        q = np.round(np.asarray(p) * px * 16).astype(int)
        n = len(q)
        for i in range(n - 1):
            w = max(1, int(round(w0 + (w1 - w0) * i / max(n - 2, 1))))
            cv2.line(im, tuple(int(z) for z in q[i]), tuple(int(z) for z in q[i + 1]), int(255 * v), w, cv2.LINE_AA, 4)
    im = im.astype(float) / 255
    return blur(im, blur_) if blur_ else im
