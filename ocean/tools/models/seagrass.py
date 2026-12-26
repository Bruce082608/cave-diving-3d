"""海草。seagrass_a：海菖蒲、泰来草一类，十几片带状叶高 0.45 m，圆钝头，老叶挂着附着藻和白色钙斑，基部有叶鞘和黑褐纤维；
seagrass_b：高 0.2 m 的混生小丛，细带叶夹着喜盐草成对的小桨叶，根茎半露在沙面。"""
from _leaf import *


def paint_strap(w, h, seed, base, epi=.3, brown=.75, ribs=9, chalk=.4, bite=0.):
    """带叶：平行脉、中脉不显，向梢转褐并长附着藻，散布白色壳状藻点。"""
    u, v = cellgrid(w, h)
    c2 = np.abs(u - .5) * 2
    n1, n2, n3 = pnoise((h, w), 200, seed, 2, 2.), pnoise((h, w), 22, seed + 1, 3), pnoise((h, w), 5, seed + 2, 2)
    c = np.broadcast_to(rgb(base), (h, w, 3)) * (1 + .15 * n1 + .05 * n3)[..., None]
    vein = np.cos(u * tau * ribs)
    c = lum(c, 1 + .07 * vein)
    c = over(c, '#e2e0bd', .85 * smoothstep(.13, .01, v + .02 * n1))                   # 基部发白
    c = over(c, rgb(base) * [1.35, 1.2, .9], .35 * bell(v - .25, .15))
    e = v + .10 * n1 + .06 * n2
    c = over(c, '#8a7a3e', .75 * smoothstep(brown, brown + .22, e))
    c = over(c, '#5c4627', .65 * smoothstep(brown + .16, brown + .30, e + .05 * c2))
    fz = smoothstep(.15, .7, n2 + .9 * (v - .55) + .3 * n1) * epi                     # 附着藻：褐绿绒毛
    c = over(c, '#6e6a3c', fz * (.75 + .25 * n3))
    f1, _, idv = worley(np.stack([u * 5, v * 5 * h / w, 0 * u], -1), 1., seed + 3)     # 白色钙斑
    ck = smoothstep(.30, .20, f1 / (.45 + .8 * idv)) * (idv > .62) * smoothstep(.12, .4, v)
    c = over(c, '#d9d5c2', chalk * ck)
    c = over(c, rgb(base) * .55, .35 * smoothstep(.86, 1., c2))
    H = .00012 * vein + .00010 * n3 * fz * 3 + .0002 * ck - .0006 * bell(c2, .18)
    return c, H, np.clip(.50 + .28 * fz + .15 * ck, 0, 1)


def paint_paddle(w, h, seed, base):
    """喜盐草：半透明嫩绿，中脉加十来对平行斜脉，近缘有一圈边脉。"""
    u, v = cellgrid(w, h)
    c2 = np.abs(u - .5) * 2
    n1, n2 = pnoise((h, w), 70, seed, 2), pnoise((h, w), 9, seed + 1, 2)
    c = np.broadcast_to(rgb(base), (h, w, 3)) * (1 + .13 * n1 + .05 * n2)[..., None]
    t = (v - .20 * c2) * 13
    d = np.abs((t + .5) % 1 - .5)
    c = over(c, '#c9d08e', .50 * bell(d, .10) * smoothstep(1, .8, c2) + .75 * bell(c2, .06))
    c = over(c, '#8c8a45', .45 * smoothstep(.55, 1., v + .3 * n1))
    c = over(c, '#dcd8c4', .5 * smoothstep(.95, 1.3, n2 + .5 * n1))
    return c, .0002 * bell(d, .12) - .0003 * bell(c2, .08), .5


def tex(name, s):
    T = Sheet(1024)
    a = name == 'seagrass_a'
    size = (.013, .45) if a else (.006, .19)
    for i, (n, b, kw) in enumerate((('g0', '#6f8c3e', {}), ('g1', '#5f7f38', dict(brown=.86, epi=.2)), ('g2', '#7d9445', dict(epi=.5, brown=.66)), ('g3', '#688539', dict(epi=.75, brown=.55, chalk=.7)), ('g4', '#83a04a', dict(epi=.08, brown=.98, chalk=.1)), ('y0', '#9a8f48', dict(epi=.9, brown=.35, chalk=.8)))):
        c, H, r = paint_strap(80, 1024, s + i * 7, b, ribs=9 if a else 5, **kw)
        T.put(n, i * 84, 0, c, H, size, r)
    u, v = cellgrid(160, 300)            # 叶鞘与纤维
    n1, n2 = pnoise((300, 160), 10, s + 60, 2, 12.), pnoise((300, 160), 60, s + 61, 2, 2.)
    c = mix(rgb('#8a7a58'), rgb('#cfc7a0'), smoothstep(-.6, .7, n2 + .4 * n1)[..., None])
    T.put('sheath', 510, 0, over(over(c, '#3c2c1c', .7 * bell(n1, .12)), '#a9b06e', .6 * smoothstep(.55, 1, v)), .0004 * n1, (.03, .05), .8, wrap=(True, False))
    T.put('hair', 680, 0, mix(rgb('#2c2219'), rgb('#5b4630'), smoothstep(-.5, .8, n1)[..., None])[:, :60], .0003 * n1[:, :60], (.002, .05), .85)
    T.put('root', 750, 0, **look(paint_smoothbark(100, 300, s + 63, '#a89a74', '#cfc4a0', crack=.1, ring=.9, lk=.1, mk=.1)), size=(.012, .05), wrap=(True, False), bump=.3)
    for i, b in enumerate(('#86a552', '#7a9a49', '#97ac58')):
        c, H, r = paint_paddle(160, 256, s + 70 + i, b)
        T.put(f'p{i}', 510 + i * 168, 320, c, H, (.012, .026), r)
    for i in range(2):          # 远处：几条带叶并成一片
        rng = np.random.default_rng(s + 80 + i)
        c = np.broadcast_to(rgb('#4c5c2c'), (420, 200, 3)).copy(); z = np.zeros((420, 200))
        m = leaf_mask(80, 1024, ([0, .1, .8, .95, 1], [.9, 1, 1, .7, 0]))
        for j in range(12):
            x0, y0, x1, y1 = [int(round(q * 1024)) for q in T.rect(('g0', 'g1', 'g2', 'g3', 'g4', 'y0')[rng.integers(6)])]
            stamp(c, z, T.c[y0:y1, x0:x1], np.zeros((y1 - y0, x1 - x0)), cv2.resize(m, (x1 - x0, y1 - y0)), 100 + rng.normal(0, 45), -8, rng.uniform(-.14, .14), (17, 420 * rng.uniform(.75, 1.02)), mix(.7, 1.08, j / 11), j / 12)
        T.put(f'f{i}', 510 + i * 206, 600, c, None, (.05, .4), .6)
    return T


PADDLE = (np.array([(0, 0), (.70, .15), (1, .50), (.66, .86), (0, 1), (-.66, .86), (-1, .50), (-.70, .15)]), np.array([(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 5), (0, 5, 6), (0, 6, 7)]))


def straps(rng, n, H, W, spread, idx, l, T, lean, len_=(.62, 1.08), y0=-.03, names=('g0', 'g1', 'g2', 'g3', 'g4', 'y0'), wide=1., fold=0., take=None):
    """一丛带叶。返回 (网格, 中线)。"""
    i = np.arange(n) + .5
    t = i / n
    az = i * GOLD + rng.normal(0, .3, n)
    r0 = spread * np.sqrt(t)
    base = np.stack([r0 * np.cos(az), np.full(n, y0), r0 * np.sin(az)], 1)
    L = H * rng.uniform(*len_, n) * np.interp(t, [0, 1], [1.08, .92])
    L[np.argmax(L)] = H * 1.10
    fine = np.linspace(0, 1, 25)
    tilt = np.interp(t, [0, 1], [.05, .30]) * rng.uniform(.6, 1.4, n)
    wx = lean * (fine ** 1.3)[None, :, None] * rng.uniform(.6, 1.35, (n, 1, 1))
    ph = rng.uniform(0, tau, n)
    wob = (.16 * np.sin(fine[None] * rng.uniform(3, 6, n)[:, None] + ph[:, None]) - .16 * np.sin(ph)[:, None])[..., None] * np.stack([np.cos(ph * 3), 0 * ph, np.sin(ph * 3)], 1)[:, None]
    h = np.stack([np.cos(az), 0 * az, np.sin(az)], 1)
    d = np.array([0, 1., 0]) + h[:, None] * tilt[:, None, None] * (1 + .8 * fine[None, :, None]) + wx + wob
    droop = (rng.random(n) < .22) * rng.uniform(.5, 1.25, n)
    d = d + (fine ** 1.9)[None, :, None] * droop[:, None, None] * (h[:, None] * .7 + np.array([0, -1.2, 0]))
    d = unit(d)
    P = base[:, None] + np.concatenate([np.zeros((n, 1, 3)), np.cumsum((d[:, 1:] + d[:, :-1]) / 48, 1)], 1) * L[:, None, None]
    a0 = az + math.pi / 2 + rng.normal(0, .8, n)
    tw = a0[:, None] + rng.normal(0, .9, n)[:, None] * fine
    S = np.stack([np.cos(tw), 0 * tw, np.sin(tw)], -1)
    ii = np.round(np.asarray(idx) * 24).astype(int)
    tt = np.asarray(idx, float)
    Pp = np.stack([np.stack([np.interp(tt * 24, np.arange(25), P[q, :, k]) for k in range(3)], 1) for q in range(n)])
    w = W * wide * rng.uniform(.78, 1.18, n)[:, None] * np.interp(tt, [0, .12, .5, .93, .985], [.62, .92, 1, .95, .62])
    w[:, -1] = 0
    old = rng.random(n)
    k = np.where(old < .12, 5, np.where(old < .32, 3, rng.choice([0, 1, 2, 4], n)))
    if len(names) == 2:
        k = np.arange(n)
    rc = T.rects(list(names), k % len(names))
    rg = np.zeros((n, len(tt), 4))
    rg[..., 0] = np.clip(.5 + (rng.random(n)[:, None] - .5) * .9 * smoothstep(0, .5, tt), 0, 1)
    rg[..., 1] = np.clip(tt ** 1.15, 0, 1)
    rg[..., 3] = .72 * smoothstep(0, .15, tt)
    tn = (rng.uniform(.84, 1, n)[:, None] * np.interp(tt, [0, .25, .6], [.72, .9, 1]))[..., None] * np.ones(3)
    if take is not None and take < n:        # 远处从同一丛里挑几片，换级时不跳
        o = np.sort(np.argsort(-L * (1 - .25 * (np.arange(n) % 2)))[:take])
        Pp, S, w, rc, rg, tn = Pp[o], S[o], w[o], rc[o], rg[o], tn[o]
    return ribbons(Pp, S[:, ii], w, rc, rc, rg, tn, lift=.0007, fold=fold), P, L


def build(name, sp, T):
    H = sp['height']
    lods = []
    big = name == 'seagrass_a'
    lean = np.array([.34, 0, .14]) if big else np.array([.22, 0, -.12])
    cen, area = None, None
    for l in range(3):
        rng = np.random.default_rng(sp['seed'])
        parts = []
        if big:
            n, take = 16, (16, 15, 10)[l]
            idx = ([0, .16, .38, .60, .82, .978, 1], [0, .30, .64, .965, 1], [0, .55, 1])[l]
            g, P, L = straps(rng, n, H, .0068, .026, idx, l, T, lean, take=take, wide=(1, 1.12, 2.3)[l], fold=(.30, 0, 0)[l], names=('g0', 'g1', 'g2', 'g3', 'g4', 'y0') if l < 2 else ('f0', 'f1'))
            parts.append(g)
            if l == 0:
                cen, area = P[:, 2::4].reshape(-1, 3), np.repeat(L * .0135 / 6, 6)
                for k in range(5):          # 叶鞘
                    a = k * 2.4; c = np.array([math.cos(a), 0, math.sin(a)]) * .017
                    parts.append(pipe(np.array([c + [0, -.035, 0], c * 1.05 + [0, .012, 0], c * 1.15 + [0, .050 + .012 * (k % 3), 0]]), np.array([[.0085, .0055], [.0090, .0050], [.0062, .0016]]), 4, T.rect('sheath'), up=np.array([math.cos(a + 1), 0, math.sin(a + 1)]), rig=np.array([[.5, 0, 0, 0], [.5, .05, 0, 0], [.5, .14, 0, .2]])))
                a = np.arange(12) * GOLD            # 残存的黑褐纤维
                b = np.stack([np.cos(a) * .020, np.full(12, -.012), np.sin(a) * .020], 1)
                e = b * [1.9, 0, 1.9] + np.stack([0 * a, rng.uniform(.025, .065, 12), 0 * a], 1)
                parts.append(ribbons(np.stack([b, b * [1.2, 0, 1.2] + (e * [0, .6, 0]), e], 1), np.stack([-np.sin(a), 0 * a, np.cos(a)], 1), np.broadcast_to([.0016, .0011, 0], (12, 3)), T.rect('hair'), rig=np.broadcast_to(np.array([[.5, 0, 0, 0], [.5, .06, 0, 0], [.5, .14, 0, 0]]), (12, 3, 4)), lift=.0006))
        else:
            n, take = 13, (13, 9, 7)[l]
            idx = ([0, .30, .64, .965, 1], [0, .5, 1], [0, 1])[l]
            g, P, L = straps(rng, n, H, .0029, .030, idx, l, T, lean, len_=(.45, 1.02), y0=-.015, take=take, wide=(1, 1.4, 3.6)[l], names=('g0', 'g1', 'g2', 'g3', 'g4', 'y0') if l < 2 else ('f0', 'f1'))
            parts.append(g)
            if l == 0:
                cen, area = P[:, 2::4].reshape(-1, 3), np.repeat(L * .006 / 6, 6)
            # 喜盐草：沿半露的根茎成对长出
            r2 = np.random.default_rng(sp['seed'] + 5)
            pair = []
            for k in range(3):
                a = k * 2.1 + .5
                q = np.linspace(-1, 1, 7)
                C = np.stack([np.cos(a) * q * .085 + .035 * np.sin(a) * np.sin(q * 3), 0 * q - .0004 + .0022 * np.cos(q * 5 + k), np.sin(a) * q * .085 - .035 * np.cos(a) * np.sin(q * 3)], 1) + np.array([math.cos(a + 1.6), 0, math.sin(a + 1.6)]) * .030
                if l == 0:
                    parts.append(pipe(C[::2], .0013, 3, T.rect('root'), rig=(.5, .02, 0, 0)))
                for z in (0, 2, 4, 6) if k else (1, 3, 5):
                    for sg in (-1, 1):
                        pair.append((C[z], a + sg * r2.uniform(.7, 1.5), r2.uniform(.018, .042), r2.uniform(.026, .036), r2.random()))
            keep = range(len(pair)) if l == 0 else range(0, len(pair), (2, 4)[l - 1])
            B = np.array([pair[z][0] for z in keep]); a = np.array([pair[z][1] for z in keep]); hh = np.array([pair[z][2] for z in keep]); sz = np.array([pair[z][3] for z in keep]) * (1, 1.6, 2.3)[l]; p_ = np.array([pair[z][4] for z in keep])
            m = len(B)
            o = np.stack([np.cos(a), 0 * a, np.sin(a)], 1)
            top = B + o * .012 + np.stack([0 * a, hh, 0 * a], 1)
            if l:
                top = B + o * .006 + np.stack([0 * a, hh * .25, 0 * a], 1)
            dd = unit(o * r2.uniform(.45, 1.1, (m, 1)) + np.array([0, .95, 0]) + lean * .3)
            nn = unit(np.array([0, .5, 0]) - o * .9 + r2.normal(0, .3, (m, 3)))
            rg = np.stack([p_ * .6 + .2, .16 + hh * 4, 0 * a, 0 * a + .8], 1)
            tp = PADDLE if l == 0 else tpl_hex(.22, .86, .72, .92) if l == 1 else tpl_kite(.5)
            parts.append(leaves(tp, top, dd, nn, sz, sz * .235, T.rects(['p0', 'p1', 'p2'], r2.integers(0, 3, m)), fold=r2.uniform(.1, .35, m), bend=r2.uniform(.1, .7, m), rig=rg, soft=.14, tint=r2.uniform(.84, 1, m)[:, None] * np.ones(3), lift=.0006))
            if l == 0:
                parts.append(ribbons(np.stack([top + dd * .002, B - [0, .002, 0]], 1), np.stack([-np.sin(a), 0 * a, np.cos(a)], 1), np.broadcast_to([.0010, 0], (m, 2)), T.rect('p2'), rig=np.stack([rg * [1, 1, 1, .5], rg * [1, 0, 1, 0]], 1), lift=.0005))
                cen, area = np.concatenate([cen, top + dd * sz[:, None] * .5]), np.concatenate([area, sz * sz * .36])
        print('  ', [p.tris for p in parts], sum(p.tris for p in parts))
        lods.append(drop(merge(*parts), 1e-13))
    k = H / lods[0].v[:, 1].max()
    for g in lods:
        g.v = g.v * k
    c = (.03, .012)[not big]
    return finish(lods, cen * k, area * k * k, cell=.026 if big else .014, reach=.25 if big else .12, k=.45, ctr=(0, -.2 if big else -.08, 0), soft=(.30, .35, .45), ground=((-.02, 0, c * 3), (.45, .60, 1)), nk=.25, floor=.22)


SPEC = {'seagrass_a': dict(height=.45, seed=3, tex=1), 'seagrass_b': dict(height=.2, seed=8, tex=1)}


def textures(name, sp):
    return tex(name, sp['seed'])


def views(name, lods):
    h = SPEC[name]['height']
    return ((0, 5, 1.15), (90, 8, 1.15), (30, 55, 1.2), (25, 10, 3.6, (.0, h * .22, 0)))


if __name__ == '__main__':
    go(SPEC, textures, build, (tex, paint_strap, paint_paddle, paint_smoothbark, stamp, leaf_mask), views, lambda n, l: ((20, 5, 6, (.0, .03, 0)), (30, 12, 5, (.05, SPEC[n]['height'] * .75, .03))),
       lodview=lambda n, l: dict(gap=1.5, wh=(1300, 620)), cres=1024, nres=512, stagekw=dict(ground='#cbbf9d'))
