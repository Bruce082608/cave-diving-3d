"""管海绵丛（Aplysina / Callyspongia）0.6 m：十来根粗细高矮不一的软管从一片共同的底座上挤着长出来，
下细上粗、略弯，管口敞开、壁薄发亮，往里看是黑洞洞的长腔。用法：sponge_tube.py [look|export] [lod] [tex]"""
from _softlife import *

H = .60
OUT, INN = .10, .10
PAL = dict(hi='#eccabd', mid='#d5a598', low='#a87274', pore='#54303a')
PALI = dict(hi='#dcb8a2', mid='#b98d7c', low='#84594f', pore='#33191b')


def grow(seed=11):
    """每根管：中线、外半径、内腔半径（底下封死）。"""
    rng = np.random.default_rng(seed)
    br = []
    spots = [(0, 0, .58, .037), (.075, .03, .50, .035), (-.070, .045, .44, .034), (.02, -.080, .47, .033), (-.055, -.055, .33, .030), (.10, -.062, .30, .029),
             (-.130, -.010, .24, .028), (.035, .100, .36, .031), (-.080, .115, .18, .025), (.150, .030, .17, .025)]
    for k, (x, z, h, r) in enumerate(spots):
        n = 15
        s = np.linspace(0, 1, n)
        out = np.array([x, 0, z]) * 1.0
        lean = out * (.55 + .5 * rng.random()) * (h / .5) + np.array([rng.normal(0, .02), 0, rng.normal(0, .02)])
        a = rng.random(2) * tau
        p = np.array([x * .80, -.045, z * .80]) + np.stack([lean[0] * s ** 1.4 + .010 * np.sin(a[0] + s * 5), s * (h + .045), lean[2] * s ** 1.4 + .010 * np.sin(a[1] + s * 4.4)], 1)
        rad = r * (mix(.58, 1.0, smoothstep(.05, .75, s)) + .055 * np.sin(a[0] + s * 13) + .045 * np.sin(a[1] + s * 23) + .07 * np.exp(-((s - .97) / .08) ** 2))
        wall = mix(.45, .19, smoothstep(.45, 1, s)) * rad
        br.append(dict(p=p, r=rad, ri=np.maximum(rad - np.maximum(wall, .0050), .004), h=h))
    return br


class Cluster(Limbs):
    """外形圆滑并集，再把每根管从上往下掏空。"""

    def __init__(self, br):
        super().__init__(br, .85)
        self.bore = []
        for b in br:
            T = unit(b['p'][-1] - b['p'][-2])
            k = np.nonzero(np.linspace(0, 1, len(b['p'])) > (.42 if b['h'] > .25 else .35))[0]
            p = np.concatenate([b['p'][k], [b['p'][-1] + T * .05]])
            self.bore.append((p, np.r_[b['ri'][k], b['ri'][-1] * 1.05]))
        # 管口削平，留一点歪斜
        self.lid = [(b['p'][-1], unit(unit(b['p'][-1] - b['p'][-2]) + np.random.default_rng(i).normal(0, .10, 3)), b['r'][-1]) for i, b in enumerate(br)]

    def solid(self, p):
        q = p.reshape(-1, 3)
        d, w = _field(np.ascontiguousarray(q), self.C, self.own, len(self.br), self.k)
        c, n, r = (np.array([l[k] for l in self.lid]) for k in range(3))
        lid = ((q - c[w]) * n[w]).sum(1) - .002 + .004 * noise(q, .035, 3)
        near = np.linalg.norm(q - c[w], axis=1) < r[w] * 2.2
        d = np.where(near, smax(d, lid, .004), d)
        d = smin(d, sd_ellipsoid(q, [.004, -.030, .008], [.150, .060, .135]) + .016 * noise(q, .06, 15), .035)     # 共同的底座
        d = d + .0022 * noise(q, .022, 5) + .0016 * noise(q * [1, .4, 1], .010, 6)
        return d.reshape(p.shape[:-1])

    def __call__(self, p):
        d = self.solid(p)
        q = p.reshape(-1, 3)
        b = np.full(len(q), 1e9)
        for c, r in self.bore:
            m = (np.abs(q - (c.min(0) + c.max(0)) / 2) < np.ptp(c, 0) / 2 + .06).all(1)
            if m.any():
                b[m] = np.minimum(b[m], sd_tube(q[m], c, r))
        return smax(d, -(b.reshape(p.shape[:-1])), .0035)


def dress(L, g, scale, ro, ri):
    n = g.normals()
    w = L.which(g.v)
    s, rr, inside = np.zeros(len(g.v)), np.zeros(len(g.v)), np.zeros(len(g.v))
    for i, b in enumerate(L.br):
        m = np.nonzero(w == i)[0]
        if not len(m):
            continue
        j, t, a = L.along(i, g.v[m])
        c = b['p'][j] + t[:, None] * (b['p'][j + 1] - b['p'][j])
        d = g.v[m] - c
        S = arc(b['p'])
        s[m], rr[m] = a / S[-1], np.linalg.norm(d, axis=1) / mix(b['r'][j], b['r'][j + 1], t)
        inside[m] = (d * n[m]).sum(1) < 0
    f_in = inside[g.f].mean(1) > .5
    g.uv = np.where(f_in[:, None, None], uvs(L, g, INN * scale, ri), uvs(L, g, OUT * scale, ro))
    t = 1 + .12 * noise(g.v, .06, 7) + .10 * np.array([noise(np.array([[k * 3.1, 0, 0]]), 1., 4)[0] for k in range(len(L.br))])[w]
    c = np.array([.90, .88, .88]) * t[:, None] * mix(.68, 1., smoothstep(-.02, .5, s))[:, None]
    lip = smoothstep(.90, .985, s) * (1 - .35 * inside)
    c = mix(c, np.array([1.0, .98, .93]), lip[:, None] * .8)
    deep = inside * smoothstep(.97, .60, s)
    c = c * (1 - .72 * deep)[:, None]
    gr = smoothstep(.2, .6, noise(g.v, .05, 9)) * smoothstep(.45, .0, s) * (1 - inside)
    c = mix(c, c * np.array([.72, .80, .62]), gr[:, None])
    g.tint = np.clip(c, 0, 1)
    g.rig = np.stack([0 * s, 0 * s, 0 * s, .25 * lip], 1)
    return g


def uvs(L, g, tile, rect):
    """绕管整数圈、沿管按弧长展开；离开外壁往里走的那段也算路程，管口端面才不拉花。"""
    w = L.which(g.v[g.f].mean(1))
    out = np.zeros((len(g.f), 3, 2))
    for i in np.unique(w):
        m = np.nonzero(w == i)[0]
        b = L.br[i]
        q = g.v[g.f[m]].reshape(-1, 3)
        j, t, s = L.along(i, q)
        _, N, B = frames(b['p'])
        d = q - b['p'][j] - t[:, None] * (b['p'][j + 1] - b['p'][j])
        a = (np.arctan2((d * B[j]).sum(1), (d * N[j]).sum(1)) / tau).reshape(-1, 3)
        a = a - np.round(a - a[:, :1])
        k = np.linalg.norm(d, axis=1) - mix(b['r'][j], b['r'][j + 1], t)
        out[m] = np.stack([a * max(1, round(tau * b['r'].mean() / tile)), (s - k).reshape(-1, 3) / tile + i * .37], -1)
    return tiled(out, rect, .25)


def faraway(br, rect):
    """最远一级：五棱直管加深色管口，底座一块。"""
    gs = []
    ro, d = np.array(rect[:2]), np.array(rect[2:]) - np.array(rect[:2])
    for i, b in enumerate(br):
        s = np.linspace(0, 1, len(b['p']))
        q = np.array([.08, .52, 1.]) if b['h'] > .25 else np.array([.1, 1.])
        p, r = resample(b['p'], q), np.interp(q, s, b['r']) * 1.04
        t = np.clip((.90 + .1 * noise(p[:1], .06, 7)[0]) * np.interp(q, [0, .5, 1], [.66, .92, 1.02]), 0, 1)
        g = pipe(p, r, 5, (0, 0, .5, 1), v=q * b['h'] / .62, spin=i * 1.3, tint=np.repeat(t[:, None], 3, 1))
        gs.append(g)
        T = unit(p[-1] - p[-2])
        n = len(g.v)
        ring = g.v[-5:]
        f = np.array([(0, 1, 2), (0, 2, 3), (0, 3, 4)])
        if np.cross(ring[1] - ring[0], ring[2] - ring[0]) @ T < 0:
            f = f[:, ::-1]
        e = np.stack([.5 + .3 * np.cos(np.arange(5) / 5 * tau), .5 + .3 * np.sin(np.arange(5) / 5 * tau)], 1)
        gs.append(G(ring, f, e[f], None, None, np.tile(T, (5, 1)), np.full((5, 3), .20)))
    a, t = np.arange(9) / 9 * tau, np.array([0., .60, 1.])[:, None]
    P = np.stack([.004 + .155 * t * np.cos(a), .026 - .072 * t ** 3 + 0 * a, .008 + .140 * t * np.sin(a)], -1)
    m = tidy(skin(P, closed=True, tint=np.full((3, 9, 3), .66)))
    m = m.flipped() if m.normals()[:, 1].mean() < 0 else m
    m.uv = np.clip(m.v[m.f][:, :, [0, 2]] / .4 + .5, 0, 1)
    g = fuse(m, *gs)
    g.uv = ro + np.clip(g.uv, 0, 1) * d
    return tidy(g)


if __name__ == '__main__':
    from _softlife import _field
    t0 = time.time()
    A = Atlas(1024)
    ro = A.put(0, 0, *sponge_tile(1328, OUT * 1000, PAL, 13, pore=.9, dens=.9, rough=.55, grain=.8), ss=2)
    ri = A.put(672, 0, *sponge_tile(696, INN * 1000, PALI, 19, pore=.8, dens=.5, rough=.30, holes=9.), ss=2)
    fa = lambda q: farther(q[:531, :531], 4, 340)
    far = A.put(676, 372, fa(A.c), unit(fa(A.n)), .82)
    tex = A.done(1024)
    L = Cluster(grow())
    lo = np.min([b['p'].min(0) - b['r'].max() * 1.5 for b in L.br], 0); hi = np.max([b['p'].max(0) + b['r'].max() * 1.5 for b in L.br], 0)
    lo[1] = -.04
    g = from_sdf(L, lo, hi, .0031, 1)
    g = Geo(g.v, g.f[~(g.v[g.f][:, :, 1] < lo[1] + .002).all(1)])
    print('原型', g.tris, round(time.time() - t0, 1), 's')
    lods, src = [], g
    for n, sc in ((8900, 1.), (1750, 2.)):
        src = decimate(src, n)
        q = wrap(src.copy())
        lods.append(tidy(dress(L, q, sc, ro, ri)))
    lods.append(faraway(L.br, far))
    print('减面', round(time.time() - t0, 1), 's')
    ship('sponge_tube', lods, tex, reach=.16, gamma=.9, lo=.12, samples=40, soft=.3, rig='static', length=H,
         views=((25, 8), (120, 40), (20, 4, 3.4, (.04, .20, .06)), (40, 45, 3.6, (.02, .50, .04))), size=620)
