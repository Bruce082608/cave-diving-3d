"""海边溶蚀石灰岩：shore_rock_a（宽 1.6 m）、shore_rock_b（0.9 m）。
雨水和浪花溶出的碗状坑一个挨一个，坑沿磨成刀刃；下部浪蚀内收，常年潮湿发黑。根部在原点，往下多埋一截。"""
from _hardkit import *

def rocks(name):
    if name == 'shore_rock_a':
        return dict(size=1.6, seed=3, step=.0125, res=2048, tris=(8000, 1700, 280), lo=(-.98, -.16, -.86), hi=(.98, 1.16, .86), wet=.22,
                    lumps=[((-.18, .52, .02), (.58, .52, .50)), ((.34, .40, .10), (.42, .40, .42)), ((-.02, .22, -.20), (.60, .36, .44)), ((-.42, .30, .18), (.34, .32, .34)), ((.05, .80, -.06), (.28, .24, .26))],
                    cuts=[((.80, .28, .52), .60), ((-.55, .35, .75), .60), ((.25, .62, -.74), .70), ((-.86, .42, -.28), .74), ((.1, .97, .2), .985)], pit=(.24, .095), amp=(.072, .032))
    return dict(size=.9, seed=8, step=.0070, res=1024, tris=(6000, 1200, 220), lo=(-.58, -.12, -.50), hi=(.58, .66, .50), wet=.13,
                lumps=[((.05, .24, .0), (.36, .28, .30)), ((-.20, .17, .06), (.26, .22, .26)), ((.18, .34, -.05), (.20, .20, .19)), ((.0, .06, -.10), (.38, .18, .28))],
                cuts=[((.62, .50, .60), .38), ((-.75, .50, .42), .36), ((.10, .45, -.88), .34)], pit=(.125, .055), amp=(.028, .013))


class Rock:
    def __init__(self, name):
        self.__dict__.update(rocks(name)); self.name = name

    def base(self, p):
        s = self.size
        q = p + .055 * s * np.stack([fbm(p, .55 * s, self.seed + k, 2) for k in (0, 10, 20)], -1)
        d = np.full(p.shape[:-1], 9.)
        for c, r in self.lumps:
            d = smin(d, sd_ellipsoid(q, c, r), .10 * s)
        for n, o in self.cuts:
            n = unit(n); d = smax(d, q @ n - o * (1 if s > 1 else 1), .07 * s)
        # 水平层理：软层内凹；近水面一圈浪蚀凹槽
        y = q[..., 1] + .03 * s * noise(p, .5 * s, self.seed + 5)
        d = d + .016 * s * bell(((y / (.17 * s)) % 1) - .5, .13) + .026 * s * bell(y - self.wet * .85, .08 * s)
        return d + .020 * s * fbm(p, .22 * s, self.seed + 6, 3)

    def sdf(self, p, fine=False):
        """溶蚀坑：t=最近/次近距离，碗底圆、碗沿（t=1）连成刀刃；深浅逐坑不同但碗沿处总是接上。"""
        d = self.base(p)
        near = np.abs(d) < .16
        out = d.copy()
        P = p[near]
        if not len(P):
            return out
        k = .30 + .70 * smoothstep(self.wet * .5, self.wet * 2.2, P[:, 1] + .10 * noise(P, .3, self.seed + 9))      # 水边磨圆，上部尖利
        w = P + .018 * self.size * np.stack([noise(P, .10 * self.size, self.seed + 30 + j) for j in range(3)], -1)
        e = 0
        for i, (c, a) in enumerate(zip(self.pit, self.amp)):
            f1, f2, r = worley(w * [1, .82, 1], c, self.seed + 40 + i)
            t = f1 / np.maximum(f2, 1e-6)
            bowl = (1 - t ** 1.7) * (.35 + 1.25 * r ** 1.5)          # 1 碗底 … 0 碗沿
            e = e + a * (.42 - bowl) * k * (1 if i == 0 else 1 + .5 * noise(P, .25, self.seed + 50))
        if fine:
            f1, f2, r = worley(w, self.pit[1] * .40, self.seed + 44)
            t = f1 / np.maximum(f2, 1e-6)
            e = e + self.amp[1] * .50 * (.4 - (1 - t ** 1.6) * (.2 + 1.5 * r ** 2)) * k
            f1, f2, r = worley(P, self.pit[1] * .17, self.seed + 45)
            e = e - self.amp[1] * .20 * (1 - (f1 / np.maximum(f2, 1e-6)) ** 1.4) * smoothstep(.35, .9, r) * k + .0020 * fbm(P, .014, self.seed + 60, 3)
        out[near] = d[near] - e
        return out

    def build(self):
        g = from_sdf(lambda p: self.sdf(p), self.lo, self.hi, self.step, smooth=1)
        lab = _biggest(g)
        tick(f'高模 {lab.tris}')
        # 底面切掉埋在土里看不见的部分
        c = lab.v[lab.f].mean(1)
        lab = _keep(lab, c[:, 1] > self.lo[1] + self.step * 1.5)
        l0 = decimate(lab, self.tris[0])
        l1 = decimate(l0, self.tris[1]); l2 = decimate(lab, self.tris[2])
        tick('减面')
        out = unwrap_all([l0, l1, l2])
        tick('展开')
        return out

    def trace(self, P, N, lim=.03):
        t = np.zeros(len(P))
        for _ in range(6):
            t = np.clip(t - .75 * self.sdf(P + N * t[:, None], True), -lim, lim)
        return t


def _keep(g, ok):
    f = g.f[ok]; u, i = np.unique(f, return_inverse=True)
    return Geo(g.v[u], i.reshape(-1, 3), None if g.uv is None else g.uv[ok], g.rig[u], g.mat[ok])


def _biggest(g):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    n = len(g.v); m = coo_matrix((np.ones(len(g.f) * 2), (np.r_[g.f[:, 0], g.f[:, 1]], np.r_[g.f[:, 1], g.f[:, 2]])), (n, n))
    _, l = connected_components(m, False)
    return _keep(g, l[g.f[:, 0]] == np.bincount(l).argmax())


def cavity(R, P, N):
    """凹凸度：沿法线外推几处看距离场比平面少多少。1 开阔，0 深坑。"""
    s = 0
    for h, w in ((.012, .25), (.03, .35), (.075, .4)):
        s = s + w * np.clip(R.sdf(P + N * h, h < .02) / h, 0, 1)
    return s


def paint(R):
    W = R.wet * 1.45
    def f(P, N):
        t = R.trace(P, N)
        Q = P + N * t[:, None]
        n = lambda w, s, o=3: fbm(Q, w, R.seed + s, o)
        cav = cavity(R, Q, N)
        y = Q[:, 1] + .10 * R.size * noise(Q, .35, R.seed + 70) + .03 * noise(Q, .07, R.seed + 71)
        a, b, c, d = n(.45 * R.size, 80), n(.09, 81), n(.022, 82), n(.007, 83, 2)
        col = ramp(.5 + .75 * a + .35 * b, [(0, '#837f74'), (.35, '#a09c90'), (.7, '#b7b3a6'), (1, '#c9c5b8')])
        # 蓝藻地衣的灰黑壳：朝上、坑里更多，刃口被磨白
        up = smoothstep(-.1, .8, N[:, 1])
        k = smoothstep(-.18, .42, .55 * b + .5 * a + .35 * up - .55 * (cav - .55) + .20 * c)
        col = over(col, '#54534c',   .66 * k); col = over(col, '#34342f', .75 * smoothstep(-.3, .3, a + b) * smoothstep(.62, .30, cav))
        col = over(col, '#d9d5c8', .55 * smoothstep(.74, .92, cav) * smoothstep(-.4, .4, c + b))
        col = over(col, '#a98a5c', .34 * smoothstep(.12, .6, n(.16, 84)) * (1 - .6 * k))          # 铁锈色渗染
        d1, _, r = worley(Q, .032, R.seed + 85); li = (r > .86) * smoothstep(.42, .30, d1 + .10 * c) * smoothstep(W * 2.2, W * 3.2, y)
        col = over(col, '#c3c2ad', .55 * li)
        col = col * (1 + .20 * c + .16 * d)[:, None]
        rough = .90 - .05 * b
        # 潮湿带：深色、发亮，藻类和藤壶
        w = smoothstep(W * 1.55, W * .85, y)
        ws = smoothstep(W * 2.3, W * 1.4, y)
        col = col * (1 - .34 * ws)[:, None]
        col = over(col, '#2a2a23', .88 * w * smoothstep(-1.1, .5, b + .4 * c))
        g = w * smoothstep(-.1, .55, n(.12, 86) + .15 * up) * smoothstep(W * 1.3, W * .5, y)
        col = over(col, '#4f5a2a', .62 * g)
        d1, _, r = worley(Q, .026, R.seed + 87); bn = (r > .66) & (n(.16, 88) > .02); q = np.where(bn, np.clip(1 - d1 / .36, 0, 1), 0) * smoothstep(W * 1.5, W * 1.1, y) * smoothstep(W * .25, W * .6, y)
        col = over(col, '#aaa58e', .8 * smoothstep(.05, .4, q)); col = over(col, '#4a463c', .8 * smoothstep(.72, .9, q))
        rough = rough + (.42 - rough) * w * .85
        m = gradient(lambda X: R.sdf(X, True), Q, .0022 if R.size > 1 else .0016)
        m = unit(m + .16 * np.stack([noise(Q, .006, 1), noise(Q, .006, 2), noise(Q, .006, 3)], 1))
        col = col * (.42 + .58 * smoothstep(.10, .62, cav))[:, None]
        return np.clip(col, 0, 1), np.clip(rough + .1 * c, .25, 1), m
    return f


if __name__ == '__main__':
    for name in [a for a in ARGS if a.startswith('shore')] or ['shore_rock_a', 'shore_rock_b']:
        R = Rock(name)
        lods = [Part.of(g) for g in cached(name + '_geo', lambda: R.build(), Rock.build, Rock.base, Rock.sdf, rocks, unwrap_all, name)]
        tick('形体')
        tex = cached(name + '_tex', lambda: bake_field(lods, R.res, paint(R)), paint, Rock.base, Rock.sdf, Rock.trace, cavity, rocks, bake_field, name)
        tick('贴图')
        va = vert_ao(lods[0], .45 * R.size, 96)
        from scipy.spatial import cKDTree
        tr = cKDTree(lods[0].v); aos = [va]
        for g in lods[1:]:
            _, i = tr.query(g.v, 8); aos.append(va[i].mean(1))
        gr = lambda g: np.interp(g.v[:, 1], [0, .25 * R.size], [.62, 1])
        tint = tints(lods, [np.clip(a ** .8 * gr(g), .15, 1) for a, g in zip(aos, lods)])
        check(name, lods, tint); b, w = outward(lods[0]); print('朝内', round(b, 4))
        if 'look' in ARGS:
            s = R.size
            stage(name, [(lods[0], tint[0])], tex, views=((25, 14, 1.25), (150, 10, 1.25), (60, 20, 3.2, (.15 * s, .42 * s, .1 * s)), (-10, 12, 3.6, (0, .16 * s, .25 * s))), size=720, power=3.2)
        if 'lod' in ARGS:
            stage(name + '_lod', [(lods[i], tint[i], (i * 1.25 * R.size, 0, 0)) for i in range(3)], tex, views=((8, 12, 1.35),), wh=(1500, 560), lens=60)
        if 'export' in ARGS:
            export(name, lods, tex, tint, rig='static', length=R.size)
