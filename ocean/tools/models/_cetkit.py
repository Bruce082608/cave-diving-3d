"""鲸豚共用件：横展的尾叶、划痕、环绕剖面。坐标单位同 _sharkkit（% 全长）。"""
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from _sharkkit import *


def sym(zs, vs, sm=.012):
    """左右对称的横向曲线 v(|z|)。"""
    f = prof(list(-np.asarray(zs[::-1], float)) + list(zs[1:]), list(vs[::-1]) + list(vs[1:]), sm=sm, root=False)
    return f


def fluke(rect, X0, u, HZ, LE, TE, TH, YY, mat=5, tip=.90, edge=.03, camber=.0, peak=.26, wave=None, jag=None):
    """一整片尾叶：s 从左梢到右梢，t=0 后缘、.5 前缘。LE/TE 给 f(z)，TH 半厚，YY 中面高。"""
    w, h = dims(rect)
    g = np.linspace(-HZ, HZ, 60001)
    e = lambda z: np.sqrt(np.clip(1 - np.clip((np.abs(z) / HZ - tip) / (1 - tip), 0, 1) ** 2.2, 0, 1))
    te_, le_ = TE(g), LE(g)
    dl = .55 * np.hypot(np.diff(g), np.diff(te_)) + .45 * np.hypot(np.diff(g), np.diff(le_))
    c = np.r_[0, np.cumsum(dl)]
    z = np.interp(np.linspace(0, 1, w + 1), c / c[-1], g)
    ez = e(z); ez[0] = ez[-1] = 0
    le, te = LE(z), TE(z)
    fc = mix(le, te, .72)
    le, te = fc + (le - fc) * ez, fc + (te - fc) * ez
    t = np.linspace(0, 1, h + 1)
    cc = .62 * np.abs(1 - 2 * t) + .38 * (1 + np.cos(tau * t)) / 2
    cc[0] = cc[-1] = 1
    side = np.where(t < .5, 1., -1.)
    chord = np.maximum(te - le, 0)[:, None]
    H = TH(z)[:, None] * ez[:, None] * foil(cc, peak) + np.minimum(edge, chord * .2) * np.sqrt(np.clip(np.sin(math.pi * np.clip(cc, 0, .985)) * 3, 0, 1)) * (cc < .999)
    H = np.minimum(H, chord * .5)
    F = le[:, None] + (te - le)[:, None] * cc
    Zz = np.broadcast_to(z[:, None], F.shape)
    if jag is not None:         # 缺刻只啃后缘，不把整片叶面带出波纹
        F = F - np.minimum(jag(z), chord[:, 0] * .3)[:, None] * np.exp(-(np.maximum(1 - cc, 0) * chord / .75) ** 2)
    Y = YY(z)[:, None] + side * H + camber * np.sin(math.pi * cc) * ez[:, None]
    if wave is not None:
        Y = Y + wave(F, Zz, cc)
    Y[:, 0] = Y[:, -1] = .5 * (Y[:, 1] + Y[:, -2])
    P = np.stack([(X0 - F) * u, Y * u, Zz * u], -1)
    return Tube('fluke', P, rect, mat, c=np.broadcast_to(cc, F.shape), zz=Zz, top=np.broadcast_to(side, F.shape))


def rake_set(rng, n, f, y, span=(2, 6), gap=(.18, .34), wid=(.018, .035), lines=(2, 5), ang=(-.6, .6)):
    """同伴牙齿刮出的平行划痕：每组几条。"""
    out = []
    for _ in range(n):
        f0, y0, a, side, cur = rng.uniform(*f), rng.uniform(*y), rng.uniform(*ang), rng.choice([-1, 1]), rng.uniform(-.03, .03)
        l, d, k = rng.uniform(*span), rng.uniform(*gap), rng.integers(*lines)
        for i in range(k):
            out.append((f0 + rng.normal(0, .3) - math.sin(a) * d * i, y0 + math.cos(a) * d * i, a + rng.normal(0, .02), l * rng.uniform(.5, 1), rng.uniform(*wid), side, cur, rng.uniform(.35, 1)))
    return out


def rakes(sets, F, Y, Z):
    s = np.zeros(F.shape)
    for f0, y0, a, l, w, side, cur, k in sets:
        near = (np.abs(F - f0) < l + .5) & (np.sign(Z) == side) & (np.abs(Y - y0) < l + .5)
        i = np.nonzero(near)[0] if F.ndim == 1 else near
        if near.any():
            x, y = F[i] - f0, Y[i] - y0
            du, dv = x * math.cos(a) + y * math.sin(a), -x * math.sin(a) + y * math.cos(a)
            q = k * gauss(dv - cur * du ** 2, w) * smoothstep(l, l * .5, np.abs(du))
            s[i] = np.maximum(s[i], q)
    return s


# ------------------------------------------------------------------ 翼型：曲率连续，鳍面上不留折线
def naca(c, peak=None):
    c = np.clip(c, 0, 1)
    return np.maximum(.2969 * np.sqrt(c) - .126 * c - .3516 * c ** 2 + .2843 * c ** 3 - .1027 * c ** 4, 0) / .1001


for _f in (fin_tube, paired):
    _f.__defaults__ = tuple(naca if q is foil else q for q in _f.__defaults__)
foil = naca


def lid_socket(T, i, u, r1, r2, side, fwd=(1, 0, 0), depth=.26, rim=.07, fold=.06, bulge=.12, sink=.05, seed=0):
    """鲸豚的眼：杏仁形眼裂，厚眼睑，上下各有一两道同心皱褶。返回同 socket。"""
    c, n = T.P[i].copy(), T.N[i].copy()
    e1 = np.asarray(fwd, float); e1 = e1 - n * (e1 @ n); e1 /= np.linalg.norm(e1)
    e2 = np.cross(n, e1); e2 *= np.sign(e2[1])
    q = T.P - c
    a, b = (q @ e1) / (r1 * u), (q @ e2) / (r2 * u)
    near = np.linalg.norm(q, axis=-1) < 7 * max(r1, r2) * u
    b0 = b + .10 * a * a                                        # 下睑略平、上睑略拱
    r = np.where(near & ((T.N @ n) > -.2), (np.abs(a) ** 1.65 + np.abs(b0) ** 2.0) ** .5, 9)
    ring = float(np.median((q @ n)[np.abs(r - 1.05) < .10]))
    w = noise(T.P, 1.6 * r1 * u, 91 + seed)
    r_ = r + .10 * w
    lid = -depth * smoothstep(1.10, .84, r) + rim * gauss(r - 1.32, .24) + bulge * smoothstep(3.6, 1.2, r) * (.75 + .25 * smoothstep(-1, 1, b))
    ub = smoothstep(-.6, .6, b)
    lid -= fold * (gauss(r_ - 1.95, .18) * (.2 + .8 * ub) + .6 * gauss(r_ - 2.65, .24) * smoothstep(1.9, .6, np.abs(a)) + .55 * gauss(r_ - 1.75, .17) * (1 - ub))
    T.push(np.where(near, lid, 0) * u)
    T.ch.setdefault('eye', np.full(r.shape, 9.)); T.ch['eye'] = np.minimum(T.ch['eye'], r)
    return c + n * (ring + (bulge - sink) * u), e1, e2, n, side
