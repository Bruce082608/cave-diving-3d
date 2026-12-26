"""异形鱼组（石斑、苏眉、锯鳞鱼、狮子鱼）共用件：表面撒点、多边形骨板、斑点上色。只建在 fishlib 之上，不改它。"""
from fishlib import *


def scatter(P, gap, seed=0, relax=2):
    """在点云 P (n,3) 表面均匀撒点。gap 标量或逐点间距。返回 (点, 随机值)。"""
    P = np.asarray(P, float)
    P = P[np.isfinite(P).all(1)]
    gap = np.broadcast_to(np.asarray(gap, float), (len(P),)) if np.ndim(gap) < 2 else gap
    rng, tree = np.random.default_rng(seed), cKDTree(P)
    alive, got = np.ones(len(P), bool), []
    for i in rng.permutation(len(P)):
        if alive[i]:
            got.append(i)
            alive[tree.query_ball_point(P[i], gap[i])] = False
    C = P[got]
    for _ in range(relax):
        k = cKDTree(C).query(P)[1]
        n = np.maximum(np.bincount(k, minlength=len(C)), 1)
        M = np.stack([np.bincount(k, P[:, j], len(C)) for j in range(3)], 1) / n[:, None]
        C = P[tree.query(mix(C, M, .7))[1]]
    return C, rng.random(len(C))


def polysd(x, y, pts, n=80):
    """到闭合平滑多边形的有符号距离，内部为负。"""
    p = np.asarray(pts, float)
    q = np.concatenate([p[-2:], p, p[:3]])
    t = np.arange(len(q)) - 2.
    u = np.linspace(0, len(p), n + 1)
    c = np.stack([PchipInterpolator(t, q[:, k])(u) for k in (0, 1)], 1)
    d = np.abs(_poly(np.ascontiguousarray(x, float), np.ascontiguousarray(y, float), np.ascontiguousarray(c))[:, 0])
    ins = np.zeros(len(x), bool)
    for a, b in zip(c[:-1], c[1:]):
        k = (a[1] > y) != (b[1] > y)
        ins[k] ^= x[k] < (b[0] - a[0]) * (y[k] - a[1]) / (b[1] - a[1]) + a[0]
    return np.where(ins, -d, d)


from fishlib import _poly


def spots(P, C, rad, warp=.0012, fine=.012, seed=5):
    """到最近斑点的归一化距离（1 为斑缘）与斑点编号。斑形略不规整。"""
    P = np.asarray(P, float)
    d, i = cKDTree(C).query(P, workers=4)
    return (d + warp * noise(P, fine, seed)) / rad[i], i


def grouped(F, part):
    return [q for q in F.fins if q.part == part]



class Maze:
    """直接长在曲面上的迷宫纹（近邻激活、远邻抑制反复迭代），没有接缝，左右不对称。
    P 曲面点云，lam 波长，guide(C) 初始走向，bias(C) 负值处断成点。调用 maze(P) 得约 -1..1。"""

    def __init__(s, P, lam, guide=None, bias=None, seed=1, mess=1., steps=45, gain=4.2):
        from scipy.special import j0
        s.lam = lam
        C, _ = scatter(P, lam * .20, seed, relax=1)
        s.tree = cKDTree(C)
        K = s.tree.sparse_distance_matrix(s.tree, 1.3 * lam, output_type='coo_matrix').tocsr()
        from scipy.sparse import identity
        K.data = j0(tau * K.data / lam) * np.exp(-(K.data / (.72 * lam)) ** 2)
        K = K + identity(len(C), format='csr')
        nrm = 1 / np.asarray(abs(K).sum(1)).ravel()
        u = mess * np.random.default_rng(seed).normal(size=len(C))
        if guide is not None:
            u = u + guide(C)
        b = 0 if bias is None else bias(C)
        for _ in range(steps):
            u = np.tanh(gain * (K @ u) * nrm + b)
        s.u = u / np.percentile(np.abs(u), 95)

    def __call__(s, P):
        d, i = s.tree.query(P, k=7, workers=4)
        w = np.exp(-(d / (.21 * s.lam)) ** 2) + 1e-9
        return (s.u[i] * w).sum(1) / w.sum(1)


def lead(g, s1, back=False):
    """到鳍前缘（s=0 那条鳍条加上 0..s1 段外缘）的平面距离；back 取另一端。"""
    q = g.fin
    a = np.linspace(0, 1, 10)
    e = (lambda t: 1 - t) if back else (lambda t: t)
    A = q.plane(np.full(10, e(0.)), a, True)[0]
    B = q.plane(e(np.linspace(0, s1, 14)), np.ones(14), True)[0]
    p = np.concatenate([A, B[1:]])
    return np.abs(polyline(g.x, g.y, p, False)[0])
