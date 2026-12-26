"""沙丘植物。grass_a：高 0.5 m 的沙丘草丛，细叶弯垂、灰绿带枯黄，几支花穗；
morning：厚藤（马鞍藤），匍匐茎贴沙放射 1.5 m，叶先端内凹像马蹄，喇叭花粉紫、喉部深色。"""
from _leaf import *


# ------------------------------------------------------------------ 沙丘草
def paint_blade(w, h, seed, base, tip='#c0a873', dry=.80, dead=False):
    u, v = cellgrid(w, h)
    c2 = np.abs(u - .5) * 2
    n1, n2 = pnoise((h, w), 180, seed, 2, 3.), pnoise((h, w), 6, seed + 1, 2, 14.)
    c = np.broadcast_to(rgb(base), (h, w, 3)) * (1 + .14 * n1 + .08 * n2)[..., None]
    c = lum(c, 1 + .10 * np.sin(u * tau * 5))
    c = over(c, '#c8c79a', .45 * bell(c2, .10))
    c = over(c, '#cdbf92', .65 * smoothstep(.14, .0, v))
    e = v + .08 * n1 + .05 * c2
    c = over(over(c, '#8a7446', .45 * bell(e - dry, .03)), tip, .9 * smoothstep(dry, dry + .10, e))
    if dead:
        c = over(c, '#8f7c5a', .5 * smoothstep(.0, .7, pnoise((h, w), 50, seed + 3, 2, 5.)))
    H = .0010 * c2 + .00010 * np.sin(u * tau * 5) + .00004 * n2
    return c, H, .62 if not dead else .85


def tex_grass(s):
    T = Sheet(1024)
    for i, (n, b, kw) in enumerate((('g0', '#97a05a', dict(dry=.74)), ('g1', '#86934f', dict(dry=.84)), ('g2', '#a8a866', dict(dry=.62)), ('g3', '#8f9c5c', dict(dry=.88)), ('d0', '#c2ab7a', dict(dry=.6, tip='#ab946a', dead=True)), ('d1', '#b09a70', dict(dry=.5, tip='#a89069', dead=True)))):
        c, H, r = paint_blade(64, 1024, s + i * 7, b, **kw)
        T.put(n, i * 68, 0, c, H, (.008, .55), r)
    u, v = cellgrid(200, 400)        # 花穗：一粒粒麦黄小穗
    f1, f2, idv = worley(np.stack([u * 5, v * 14 + np.abs(u - .5) * 3, 0 * u], -1), 1., s, .7)
    c = mix(rgb('#a98f5c'), rgb('#d2bd8c'), smoothstep(.0, .5, f2 - f1)[..., None]) * (.85 + .3 * idv)[..., None]
    T.put('seed', 420, 0, over(c, '#6b5636', .7 * smoothstep(.10, .0, f2 - f1)), .0012 * smoothstep(0, .5, f2 - f1), (.02, .06), .8)
    # 远处：好几片细叶并在一起
    for i in range(3):
        rng = np.random.default_rng(s + 60 + i)
        c = np.broadcast_to(rgb('#5f6a3c'), (500, 180, 3)).copy(); z = np.zeros((500, 180))
        m = leaf_mask(64, 1024, ([0, .1, .6, .9, 1], [.8, 1, .8, .35, 0]))
        for j in range(16):
            x0, y0, x1, y1 = [int(round(q * 1024)) for q in T.rect(('g0', 'g1', 'g2', 'g3', 'd0', 'g1')[rng.integers(6)])]
            stamp(c, z, T.c[y0:y1, x0:x1], np.zeros((y1 - y0, x1 - x0)), cv2.resize(m, (x1 - x0, y1 - y0)), 90 + rng.normal(0, 40), -6, rng.uniform(-.2, .2), (9, 500 * rng.uniform(.75, 1.02)), mix(.68, 1.1, j / 15), j / 16)
        T.put(f'f{i}', 420 + i * 184, 420, c, None, (.05, .5), .65)
    return T


def build_grass(name, sp, T):
    H = sp['height']
    lods, cen, area = [], None, None
    for l in range(3):
        rng = np.random.default_rng(sp['seed'])
        n, take = 100, (100, 46, 28)[l]
        i = np.arange(n) + .5
        t = i / n                     # 0 中心直立 1 外圈倒伏
        r0 = .048 * np.sqrt(t) * rng.uniform(.8, 1.2, n)
        az = i * GOLD + rng.normal(0, .25, n)
        base = np.stack([r0 * np.cos(az), np.full(n, -.03), r0 * np.sin(az)], 1) + np.array([.02, 0, 0]) * rng.normal(0, 1, (n, 1))
        az = az + rng.normal(0, .35, n)
        L = H * np.interp(t, [0, .3, .8, 1], [1.12, 1.16, 1.0, .72]) * rng.uniform(.68, 1.14, n)
        el = np.interp(t, [0, .5, 1], [1.46, 1.18, .62]) + rng.normal(0, .10, n)
        sag = np.interp(t, [0, .5, 1], [.55, 1.25, 1.35]) * rng.uniform(.5, 1.5, n)
        fine = np.linspace(0, 1, 13)
        th = el[:, None] - sag[:, None] * fine ** 1.7
        h = np.stack([np.cos(az), 0 * az, np.sin(az)], 1)
        wind = np.array([.16, 0, -.08])
        d = unit(np.cos(th)[..., None] * h[:, None] + np.sin(th)[..., None] * np.array([0, 1., 0]) + (fine ** 1.6)[None, :, None] * wind)
        P = base[:, None] + np.concatenate([np.zeros((n, 1, 3)), np.cumsum((d[:, 1:] + d[:, :-1]) / 24, 1)], 1) * L[:, None, None]
        P[..., 1] = np.where(fine > .3, np.maximum(P[..., 1], .008), P[..., 1])
        S = np.cross(d[:, 0], unit(np.sin(th[:, :1]) * -h + np.cos(th[:, :1]) * np.array([0, 1., 0])))
        S = unit(S + h * rng.normal(0, .35, (n, 1)))
        idx = ([0, 4, 8, 12], [0, 6, 12], [0, 12])[l]
        tt = fine[idx]
        w = np.interp(tt, [0, .3, .7, 1], [.0040, .0044, .0032, 0])[None] * rng.uniform(.75, 1.25, n)[:, None] * (1, 1.9, 5.5)[l]
        dead = rng.random(n) < np.interp(t, [0, .6, 1], [.02, .12, .5])
        rc = T.rects(['g0', 'g1', 'g2', 'g3', 'd0', 'd1'], np.where(dead, 4 + (rng.random(n) < .5), rng.integers(0, 4, n))) if l < 2 else T.rects(['f0', 'f1', 'f2'], rng.integers(0, 3, n))
        rg = np.zeros((n, len(idx), 4))
        ph = rng.random(n)
        rg[..., 0] = np.clip(.5 + (ph[:, None] - .5) * tt[None], 0, 1); rg[..., 1] = np.clip(tt ** 1.25 * .98, 0, 1); rg[..., 3] = .45
        tn = rng.uniform(.84, 1, n)[:, None] * (1 - np.array([.08, 0, .08]) * rng.random((n, 1)))
        tn = tn[:, None] * np.interp(tt, [0, .3, .7], [.62, .85, 1])[None, :, None]
        o = np.round(np.linspace(0, n - 1, take)).astype(int)         # 远处从同一丛里等距挑
        parts = [ribbons(P[o][:, idx], S[o], w[o], rc[o], rc[o], rg[o], tn[o], lift=.0005, fold=0)]
        if l == 0:
            cen, area = P[:, 4:12:2].reshape(-1, 3), np.repeat(L * .0065 / 4, 4)
        for k in range((5, 3, 0)[l]):         # 花穗
            a = k * 2.4 + .7
            q = np.linspace(0, 1, 5 if l == 0 else 3)
            top = np.array([math.cos(a) * .10, H * (1.0 + .05 * k) * .93, math.sin(a) * .10]) + wind * .25
            C = np.array([math.cos(a) * .02, -.02, math.sin(a) * .02]) * (1 - q[:, None]) ** 1.5 + top * (1 - (1 - q[:, None]) ** 1.5) * [1, 0, 1] + q[:, None] * [0, top[1], 0]
            rs = np.stack([0 * q + .5, q ** 1.25 * .9, 0 * q, 0 * q + .2], 1)
            if l == 0:
                parts.append(pipe(C, np.interp(q, [0, 1], [.0016, .0009]), 3, T.rect('d0'), rig=rs))
            ax = unit(C[-1] - C[-2])
            m = (3, 1)[l]
            for j in range(m):
                sd = unit(np.cross(ax, [math.cos(a + j * 2.1), .1, math.sin(a + j * 2.1)]))
                parts.append(leaves(tpl_kite(.42), (C[-1] - ax * .055)[None], ax[None], sd[None], .105, (.0062, .009)[l], T.rect('seed'), fold=.3, rig=rs[-1], lift=.0008, tint=np.full((1, 3), .95)))
        lods.append(drop(merge(*parts)))
    k = H / lods[0].v[:, 1].max()
    for g in lods:
        g.v = g.v * k
    return finish(lods, cen * k, area * k * k, cell=.030, reach=.30, k=.45, ctr=(0, -.12, 0), soft=(.35, .40, .50), ground=((-.03, 0, .10), (.45, .60, 1)), nk=.25, floor=.2)


# ------------------------------------------------------------------ 厚藤
NOTCH = ([0, .06, .20, .45, .70, .90, 1], [.30, .62, .86, 1., .97, .74, .45])
T_GOAT = (np.array([(0, .04), (.70, .12), (1, .50), (.60, 1), (0, .84), (-.60, 1), (-1, .50), (-.70, .12)]), np.array([(0, 1, 2), (0, 2, 4), (2, 3, 4), (0, 4, 6), (4, 5, 6), (0, 6, 7)]))
T_GOAT1 = (np.array([(0, 0), (1, .42), (.58, 1), (0, .84), (-.58, 1), (-1, .42)]), np.array([(0, 1, 3), (1, 2, 3), (0, 3, 5), (3, 4, 5)]))


def paint_flower(w, h, seed):
    """喇叭：u 绕一圈，v 从喉到边。五条深紫中带，喉部深红紫，边缘淡粉紫。"""
    u, v = cellgrid(w, h)
    n1, n2 = pnoise((h, w), 60, seed, 2), pnoise((h, w), 8, seed + 1, 2, 8.)
    c = ramp(np.clip(v + .03 * n1, 0, 1), [(0, '#7a2f68'), (.22, '#a04a90'), (.5, '#c078b8'), (.85, '#cf95cb'), (1, '#d9a9d6')])
    st = np.abs((u * 5) % 1 - .5) * 2
    c = over(c, '#a04f97', .60 * bell(1 - st, .16 + .10 * v) * smoothstep(1.05, .3, v))
    c = lum(c, 1 + .05 * n2)
    c = over(c, '#f0dcea', .5 * smoothstep(.10, .0, v))
    return c, .0012 * bell(1 - st, .15) + .0001 * n2, .55


def tex_morning(s):
    T = Sheet(1024)
    kw = dict(pairs=5, slope=.38, arch=.12, quilt=.0006, ribw=.06, micro=.00002, light=.05, net=.05, gloss=.44, rib='#cdd79a')
    looks = {}
    for i, (n, b, k) in enumerate((('g0', '#6f9444', {}), ('g1', '#648a3e', {}), ('g2', '#7da04d', {}), ('g3', '#8d9d4a', dict(blotch=.5, warm='#a7a04c')), ('y0', '#bda548', dict(warm='#a07b3a', blotch=.8)), ('n0', '#95b45c', dict(gloss=.38)), ('u0', '#a3b577', dict(under=True)))):
        c, H, r = paint_leaf(200, 200, s + i * 9, b, **{**kw, **k})
        looks[n] = (c, H)
        T.put(n, (i % 5) * 204, (i // 5) * 204, c, H, (.07, .07), r)
    T.put('stem', 420, 204, **look(paint_smoothbark(64, 400, s + 90, '#7d5a49', '#9c7c58', crack=.2, ring=.5, lk=.05, mk=.3)), size=(.015, .1), wrap=(True, False), bump=.3)
    T.put('petal', 490, 204, **look(paint_flower(400, 200, s + 95)), size=(.15, .035), wrap=(True, False))
    T.put('tube', 900, 204, over(np.broadcast_to(rgb('#c79ac4'), (200, 60, 3)).copy(), '#8fa060', smoothstep(.45, .25, cellgrid(60, 200)[1])), None, (.02, .03), .6, wrap=(True, False))
    gs = [looks[q] for q in ('g0', 'g1', 'g2', 'g3', 'g0', 'n0')]
    for i in range(3):          # 远处的一片：几片叶子铺在沙上
        c, H, r = paint_clump(300, 300, s + 130 + i, gs + ([looks['y0']] if i == 1 else []), NOTCH, n=46, size=(.26, .38), ratio=.50, dark='#4c5a31', bright=(.62, 1.12))
        T.put(f'c{i}', i * 306, 620, c, H, (.35, .35), r)
    return T


def build_morning(name, sp, T):
    rng = np.random.default_rng(sp['seed'])
    R = .75
    runs = []
    def run(p0, a, L, m=24):
        t = np.linspace(0, 1, m)
        wig = np.cumsum(np.r_[0, rng.normal(0, .10, m - 1)]) * .55 + .38 * np.sin(t * rng.uniform(2, 5) + rng.uniform(0, 6)) * rng.choice([-1, 1])
        d = np.stack([np.cos(a + wig), 0 * t, np.sin(a + wig)], 1)
        P = p0 * [1, 0, 1] + np.concatenate([np.zeros((1, 3)), np.cumsum(d[1:], 0) * L / (m - 1)])
        P[:, 1] = .0030 + .007 * np.clip(noise(P * [1, 0, 1], .16, 3), -.6, 1) + .02 * smoothstep(.85, 1, t)
        return P, L
    for i in range(7):
        a = i / 7 * tau + rng.normal(0, .16)
        runs.append(run(np.array([rng.normal(0, .06), 0, rng.normal(0, .06)]), a, R * rng.uniform(.74, 1.02)))
    for i in range(9):          # 中途分出的枝，把空当补上
        P, L = runs[i % 7]
        k = int(rng.integers(5, 13))
        h = P[k + 1] - P[k]
        runs.append(run(P[k], math.atan2(h[2], h[0]) + (1 if i % 2 else -1) * rng.uniform(.6, 1.1), rng.uniform(.26, .44)))
    # 叶柄着生点，叶沿茎一左一右
    B, D, t_, ph, side = [], [], [], [], []
    for k, (P, L) in enumerate(runs):
        n = int(L / .0535)
        q = (np.arange(n) + rng.uniform(.2, .8, n)) / n * 23
        f = lambda a: np.stack([np.interp(q, np.arange(24), a[:, j]) for j in range(3)], 1)
        T_ = unit(np.gradient(P, axis=0))
        B.append(f(P)); D.append(unit(f(T_))); t_.append(q / 23); ph.append(np.full(n, rng.random())); side.append(np.where(np.arange(n) % 2, 1., -1.))
    B, D, t_, ph, side = map(np.concatenate, (B, D, t_, ph, side))
    N = len(B)
    lat = np.stack([-D[:, 2], 0 * t_, D[:, 0]], 1) * side[:, None]
    pet = rng.uniform(.030, .085, N) * np.interp(t_, [0, .8, 1], [1.05, 1, .45])
    out = unit(lat * rng.uniform(.4, 1.1, (N, 1)) + D * rng.uniform(-.2, .7, (N, 1)) + rng.normal(0, .15, (N, 3)) * [1, 0, 1])
    top = B + out * (pet * rng.uniform(.4, .8, N))[:, None] + np.array([0, 1, 0]) * (pet * rng.uniform(.65, .95, N))[:, None]
    top[:, 1] = np.maximum(top[:, 1], .012)
    az = np.arctan2(out[:, 2], out[:, 0]) + rng.normal(0, .5, N)
    dd = np.stack([np.cos(az), rng.uniform(.0, .55, N), np.sin(az)], 1)
    nn = unit(np.stack([rng.normal(0, .28, N), np.ones(N), rng.normal(0, .28, N)], 1))
    sz = rng.uniform(.062, .100, N) * np.interp(t_, [0, .75, 1], [1, 1, .55])
    kt = rng.uniform(.84, 1., N)
    k = np.where(t_ > .90, 5, np.where(rng.random(N) < .05, 4, rng.integers(0, 4, N)))
    rgr = lambda p, y, w: np.stack([np.clip(.5 + .5 * noise(p * [1, 0, 1] + 3, .5, 4), 0, 1), np.full(len(p), y), np.zeros(len(p)), np.full(len(p), w)], 1)
    fl = [int(np.argmin(np.abs(t_ - q) + 9 * (np.arange(N) < N * i / 7) + 9 * (np.arange(N) >= N * (i + 1) / 7))) for i, q in enumerate((.35, .62, .78, .5, .7, .30, .6))]
    lods = []
    for l in range(3):
        rng = np.random.default_rng(sp['seed'] + 3)
        parts = []
        for P, L in runs:
            if l == 2:
                break
            if l == 1 and L < .5:
                continue
            q = np.round(np.linspace(0, 23, (8 if L > .5 else 5, 4)[l])).astype(int)
            r = np.interp(q, [0, 23], [.0040, .0022]) * (1, 1.4)[l]
            parts.append(pipe(P[q], r, 3, T.rect('stem'), rig=rgr(P[q], .02, 0), tint=np.full(3, .9), spin=math.pi / 2))
        sel = np.arange(N) if l == 0 else fps(top * [1, .3, 1], (62, 24)[l - 1], rng)[0]
        rg = rgr(top[sel], .45, .5)
        tn = kt[sel][:, None] * (1 - np.array([.08, 0, .08]) * rng.random((len(sel), 1)))
        if l == 0:
            base = np.stack([B - [0, .004, 0], top], 1)
            sd = np.cross(top - B, [.2, 1, .1])
            rr = np.stack([rgr(B, .02, .1), rgr(top, .45, .1)], 1)
            parts.append(ribbons(base[:, ::-1], sd, np.broadcast_to([.0030, 0], (N, 2)), T.rect('u0'), rig=rr[:, ::-1], lift=.001, tint=np.repeat(np.array([[.86, .66, .52]]), N, 0)))
        if l < 2:
            s_ = sz[sel] * (1, 1.42)[l]
            rc = T.rects(['g0', 'g1', 'g2', 'g3', 'y0', 'n0'], k[sel])
            bk = np.where((k[sel] == 4)[:, None], rc, T.rects(['u0'], np.zeros(len(sel), int)))
            parts.append(leaves((T_GOAT, T_GOAT1)[l], top[sel] - (0 if l == 0 else dd[sel] * s_[:, None] * .15), dd[sel], nn[sel], s_, s_ * .52, rc, bk, fold=rng.uniform(.15, .60, len(sel)), bend=rng.uniform(-.1, .5, len(sel)), rig=rg, soft=.15, tint=tn, lift=.0009))
        else:
            s_ = .30 * rng.uniform(.8, 1.2, len(sel))
            C = top[sel] * [1, .5, 1] + [0, .018, 0]
            parts.append(leaves(tpl_kite(.5), C - dd[sel] * [1, 0, 1] * s_[:, None] * .5, dd[sel] * [1, 0, 1], nn[sel] * [.6, 1, .6], s_, s_ * .46, T.rects(['c0', 'c1', 'c2'], rng.integers(0, 3, len(sel))), rig=rg, tint=tn, lift=.004, fold=-.05))
        for i, q in enumerate(fl):          # 花
            if l == 2 and i % 2:
                continue
            c0 = B[q] + lat[q] * -.03
            ax = unit(np.array([.25 * math.cos(i * 2.1), 1, .25 * math.sin(i * 2.1)]))
            h = rng.uniform(.075, .105)
            R0 = rng.uniform(.027, .033)
            m = (10, 5, 4)[l]
            pr = np.array([[.0035, 0], [.0050, .022], [.014, .036], [R0, .044]]) if l == 0 else np.array([[.004, .012], [R0 * 1.1, .044]])
            wob = None
            if l == 0:
                a = np.arange(m) / m * tau
                wob = np.stack([np.ones((4, m)), np.ones((4, m)), np.ones((4, m))], -1)
                wob[3, :, 0] = wob[3, :, 2] = 1 + .07 * np.cos(a * 5)
                wob[3, :, 1] = 1 + .05 * np.cos(a * 5)
            g = lathe(pr, m, T.rect('petal'), axis=ax, at=c0 + ax * (h - .044), wob=wob)
            inn = g.copy(); inn.f, inn.uv = inn.f[:, ::-1].copy(), inn.uv[:, ::-1].copy(); inn.v = inn.v + ax * .0009
            g.tint = g.tint * [.92, .88, .95]
            for z in ((g, inn) if l < 2 else (inn,)):
                z.rig[:] = np.r_[rgr(c0[None], .5, .7)[0]]
                parts.append(z)
            if l == 0:
                parts.append(pipe(np.stack([c0 - [0, .006, 0], c0 + ax * (h - .042)]), .0022, 3, T.rect('stem'), rig=rgr(np.stack([c0, c0]), .25, 0), tint=np.array([.85, 1, .6])))
        print('  ', sum(p.tris for p in parts))
        lods.append(drop(merge(*parts)))
    cen, area = top + dd * sz[:, None] * .5, sz * sz * .75
    # 沙面当作地面：只看上半球
    return finish(lods, cen, area, cell=.030, reach=.25, k=.55, ctr=None, ground=((-.01, .004, .05), (.45, .60, 1)), nk=.2, floor=.2, gain=(.12, .62))


SPEC = {'grass_a': dict(height=.5, seed=5, tex=1), 'morning': dict(height=.12, seed=12, tex=1)}


def textures(name, sp):
    return (tex_grass if name == 'grass_a' else tex_morning)(sp['seed'])


def build(name, sp, T):
    return (build_grass if name == 'grass_a' else build_morning)(name, sp, T)


def views(name, lods):
    if name == 'grass_a':
        return ((0, 6, 1.1), (90, 10, 1.1), (30, 60, 1.2), (20, 14, 3.2, (.03, .22, .02)))
    return ((0, 18, 1.15), (30, 75, 1.05), (20, 22, 4, (.25, .05, .30)), (-30, 30, 7, (-.25, .06, .25)))


if __name__ == '__main__':
    go(SPEC, textures, build, (tex_grass, tex_morning, paint_blade, paint_flower, paint_smoothbark, paint_leaf, paint_clump, stamp, leaf_mask), views, None,
       lodview=lambda n, l: dict(views=((0, 5 if n == 'grass_a' else 24),), gap=1.2, wh=(1500, 560)), meta=lambda n, l: dict(length=.5) if n == 'grass_a' else dict(length=.75, width=1.5, thick=.12), cres=1024, nres=dict(grass_a=512, morning=512))
