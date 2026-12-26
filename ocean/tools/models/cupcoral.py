"""筒星珊瑚（Tubastraea）0.18 m：一团橙红的短筒挤在共同的骨骼上朝四面八方张开，筒壁有纵肋；
每个筒口伸出一圈半透明的明黄触手，围着橙色口盘。用法：cupcoral.py [look|export] [lod] [tex]"""
from _softlife import *

S = .18
PAL = dict(hi='#f58a4a', mid='#dd5f28', low='#a83c1a', pore='#6a2110')
TEN = [(0, '#f07a18'), (.25, '#fb981e'), (.65, '#ffb838'), (1, '#ffdc7c')]


def texture():
    A = Atlas(1024)
    skin_ = A.put(0, 0, *sponge_tile(1000, 40., PAL, 5, pore=.5, dens=.9, rough=.32), ss=2)
    # 筒壁：纵肋一圈无缝，v 从根到口
    w, h = 800, 1000
    x = np.linspace(0, 1, w, endpoint=False)[None]
    v = np.linspace(0, 1, h)[:, None]
    wob, g, m = pnoise((h, w), 120, 1, 2), pnoise((h, w), 7, 2, 2), pnoise((h, w), 60, 3, 3)
    rib = np.cos(tau * (24 * x + .16 * wob))
    H = .55 * np.maximum(rib, -.6) + .16 * g + .35 * m
    c = mix(rgb(PAL['low']), rgb(PAL['mid']), np.clip(.55 + .30 * rib + .25 * m, 0, 1)[..., None])
    c = mix(c, rgb(PAL['hi']), np.clip(.55 * smoothstep(.45, .95, v) + .25 * np.maximum(rib, 0) + .15 * g, 0, 1)[..., None])
    c = c * mix(.6, 1.05, cavity(H, .06, (3, 10), True))[..., None]
    ex = lambda q: np.pad(q, ((0, 0), (0, 1000 - w)) + ((0, 0),) * (q.ndim - 2), mode='wrap')
    cup = A.put(512, 0, ex(np.clip(c, 0, 1)), ex(relief(blur(H, .9, True), .06, .5, True)), .6, ss=2)
    # 触手：v 根到梢，缀着小颗粒
    w, h = 200, 960
    v = np.linspace(0, 1, h)[:, None]
    g, m = pnoise((h, w), 14, 11, 2), pnoise((h, w), 60, 12, 2)
    c = ramp(np.clip(v + .05 * m, 0, 1), TEN) * (1 + .12 * g + .08 * m)[..., None]
    c = mix(c, rgb('#fff2b4'), (.45 * smoothstep(.45, .9, g))[..., None])
    ten = A.put(4, 516, np.clip(c, 0, 1), relief(g * .8, .25, .5, True), .38, ss=2)
    # 口盘
    n = 480
    y, x = np.mgrid[0:n, 0:n] / n * 2 - 1
    r, a = np.hypot(x, y), np.arctan2(y, x)
    rad = np.cos(24 * a + .6 * pnoise((n, n), 60, 21))
    c = ramp(np.clip(r, 0, 1), [(0, '#7a2a10'), (.10, '#8c3212'), (.17, '#f08a34'), (.30, '#ef7a26'), (.75, '#e96a20'), (1, '#f2961f')]) * (1 + .12 * rad * smoothstep(.2, .6, r))[..., None]
    Hd = .8 * np.exp(-((r - .22) / .08) ** 2) + .16 * rad * smoothstep(.2, .6, r) - 1.0 * smoothstep(.12, .03, r)
    dsk = A.put(112, 516, np.clip(c, 0, 1), relief(blur(Hd, 1), .03, .35), .4, ss=2)
    # 远处用：俯视的一朵
    n = 900
    H = np.full((n, n), -1.)
    sc = 2 / n
    caps, kind, tt = [[1, 1, -.1, .40, 1, 1, .0, .38]], [0], [0]
    rng = np.random.default_rng(4)
    for k in range(34):
        b, L = (k + rng.normal(0, .12)) / 34 * tau, rng.uniform(.74, .97)
        e, f = np.array([math.cos(b), math.sin(b)]), rng.normal(0, .06)
        q0, q1, q2 = e * .30, e * L * .65 + f * np.array([-e[1], e[0]]), e * L + 2 * f * np.array([-e[1], e[0]])
        z = rng.uniform(0, .12)
        caps += [[*(q0 + 1), .30 + z, .055, *(q1 + 1), .42 + z, .046], [*(q1 + 1), .42 + z, .046, *(q2 + 1), .30 + z, .016]]
        kind += [1, 1]; tt += [0, .6]
    I, T, _ = splat(H, sc, caps)
    k = np.where(I >= 0, np.array(kind)[I], -1)
    y, x = np.mgrid[0:n, 0:n] / n * 2 - 1
    t = np.clip(np.array(tt)[I] + T * .5, 0, 1)
    c = np.tile(rgb('#b5481c'), (n, n, 1))
    c = np.where((k == 0)[..., None], ramp(np.hypot(x, y) / .4, [(0, '#7a2a10'), (.15, '#8c3212'), (.25, '#f08a34'), (1, '#e06620')]), c)
    c = np.where((k == 1)[..., None], ramp(t, TEN), c)
    c = c * mix(.62, 1.04, cavity(H, sc, (4, 12)))[..., None]
    star_ = A.put(368, 516, np.clip(c, 0, 1), relief(blur(H, 1), sc, .5), .42, ss=2)
    return A, skin_, cup, ten, dsk, star_


def bud(kind, seed, R, L, open_, cup, ten, dsk, star_):
    """一个筒加它的水螅体，局部 +Z 朝外，根在原点。"""
    rng = np.random.default_rng(seed)
    gs = []
    side = [9, 5, 3][kind]
    q = [np.array([0, .45, 1.]), np.array([0, 1.]), np.array([0, 1.])][kind]
    pts = np.stack([0 * q, 0 * q, q * L], 1) + np.outer(np.sin(q * 1.6), [rng.normal(0, .10) * L, rng.normal(0, .10) * L, 0])
    rad = R * np.interp(q, [0, .3, .72, 1.], [1.12, .92, .97, 1.08])
    ov = np.array([[1.0, rng.uniform(.84, 1.)]])
    g = pipe(pts, rad, side, (0, 0, .78, 1), v=q, spin=rng.random() * tau, oval=np.repeat(ov, len(q), 0), wob=1 + rng.normal(0, .035, (len(q), side)), tint=np.repeat(np.interp(q, [0, .5, 1], [.58, .9, 1.])[:, None], 3, 1))
    g.uv = np.array(cup[:2]) + g.uv * (np.array(cup[2:]) - np.array(cup[:2]))
    gs.append(g)
    top, T = pts[-1], unit(pts[-1] - pts[-2])
    M = basis(T)[0]
    ring = lambda r, z, n: top + (np.stack([np.cos(np.arange(n) / n * tau) * r, np.sin(np.arange(n) / n * tau) * r, np.full(n, z)], 1)) @ M.T
    uvr = lambda r, n, rc: np.stack([(rc[0] + rc[2]) / 2 + (rc[2] - rc[0]) / 2 * r * np.cos(np.arange(n) / n * tau), (rc[1] + rc[3]) / 2 + (rc[3] - rc[1]) / 2 * r * np.sin(np.arange(n) / n * tau)], 1)
    if kind == 0:
        # 口沿向内翻，口盘微鼓
        n = side
        V = np.concatenate([g.v[-n:], ring(R * .60, .10 * R * open_, n), [top + T * R * .16]])
        U = np.concatenate([uvr(1., n, dsk), uvr(.60, n, dsk), uvr(0, 1, dsk)])
        F = []
        for r in range(1):
            for j in range(n):
                a, b, c, d = r * n + j, r * n + (j + 1) % n, (r + 1) * n + (j + 1) % n, (r + 1) * n + j
                F += [(a, b, c), (a, c, d)]
        F += [(n + j, n + (j + 1) % n, 2 * n) for j in range(n)]
        F = np.array(F)
        # 首圈与筒口的起始角不同，按最近点对齐
        k0 = np.linalg.norm(V[n:2 * n, None] - V[None, :n], axis=-1).argmin(1)
        V[:n] = V[:n][k0]
        d = G(V, F, U[F])
        a_, b_, c_ = (V[F[:, k]] for k in range(3))
        if (np.cross(b_ - a_, c_ - a_) @ T).sum() < 0:
            d = d.flipped()
        d.rig[:, 3] = .45
        gs.append(tidy(d, 1e-12))
        m = 18
        for k in range(m):
            two = k % 2
            b = (k + rng.normal(0, .16)) / m * tau
            e = M @ np.array([math.cos(b), math.sin(b), 0])
            Lt = rng.uniform(.0120, .0185) * [1., .84][two] * mix(.45, 1, open_) * (R / .0072) ** .5
            p0 = top + e * R * [.84, .62][two] + T * R * .02
            up = [.75, 1.25][two] / max(open_, .3) * rng.uniform(.75, 1.25)
            d0, d1 = unit(e + T * up), unit(e * 1.0 + T * (up * .35 - .30) + M @ np.array([*rng.normal(0, .30, 2), 0]))
            p1 = p0 + d0 * Lt * .5
            p2 = p1 + unit(d0 * .35 + d1) * Lt * .5
            r0 = rng.uniform(.00105, .00135)
            tn = np.clip(rng.uniform(.86, 1.06) * (1 + rng.normal(0, .03, 3)), 0, 1)
            bend = M @ np.array([*rng.normal(0, .16, 2), 0]) * Lt
            t_ = pipe(np.stack([p0, p1 + bend * .4, mix(p1, p2, .86) + bend]), [r0, r0 * 1.02, r0 * .66], 3, ten, v=np.array([0, .5, .93]), tip=1.1, spin=b, rig=np.array([[0, 0, 0, .75], [0, 0, 0, .95], [0, 0, 0, 1.]]), tint=np.stack([tn * .80, tn, tn]))
            gs.append(t_)
    else:
        n = side
        V = np.concatenate([g.v[-n:], [top + T * R * .3]])
        U = np.concatenate([uvr(.9, n, dsk), uvr(0, 1, dsk)])
        F = np.array([(j, (j + 1) % n, n) for j in range(n)])
        if np.cross(V[1] - V[0], V[n] - V[0]) @ T < 0:
            F = F[:, ::-1]
        if kind == 1:
            gs.append(G(V, F, U[F], None, None, np.tile(T, (n + 1, 1))))
            b = bloom((ten[0], mix(ten[1], ten[3], .35), ten[2], ten[3]), 17, .55 / max(open_, .4), .13, 0, True, seed, .10, droop=.12)
            b.rig[:] = [0, 0, 0, .9]
            b.tint = np.clip(b.tint * 1.18, 0, 1)
            gs.append(b.moved(M, top + T * R * .1, R * 2.75 * mix(.5, 1, open_)))
        else:
            n = 5
            r = R * 2.5 * mix(.5, 1, open_)
            q0 = ring(1., 0, n) - top
            V = np.concatenate([top + q0 * (r * (1 + rng.normal(0, .12, n)))[:, None] + T * R * .8, [top + T * R * .05]])
            U = np.concatenate([uvr(.74, n, star_), uvr(0, 1, star_)])
            F = np.array([(j, (j + 1) % n, n) for j in range(n)])
            if np.cross(V[1] - V[0], V[n] - V[0]) @ T < 0:
                F = F[:, ::-1]
            d = G(V, F, U[F], None, None, np.concatenate([unit(T + unit(q0) * .35), [T]])); d.rig[:, 3] = .8
            gs.append(d)
    return fuse(*gs)


def colony(kind, rects):
    """底座穹丘 + 二十几个筒。"""
    skin_, cup, ten, dsk, star_ = rects
    rng = np.random.default_rng(8)
    n, m = [(26, 9), (12, 5), (7, 3)][kind]
    a, t = np.arange(n) / n * tau, np.linspace(0, 1, m)
    A, T = np.meshgrid(a, t)
    el = (1 - T) * np.pi / 2
    e = np.stack([np.cos(el) * np.cos(A), np.sin(el), np.cos(el) * np.sin(A)], -1)
    dome = lambda e: e * (np.array([.043, .037, .040]) * (1 + .22 * noise(e, .8, 3) + .10 * noise(e, .32, 4))[..., None])
    P = dome(e)
    P[-1] = P[-2] * [1.04, 0, 1.04] + [0, -.010, 0]
    b = skin(P, closed=True)
    b = b.flipped() if b.normals()[:, 1].mean() < 0 else b
    q = np.stack([T * .085 * np.cos(A), T * .085 * np.sin(A)], -1).reshape(-1, 2) / .032
    b.uv = tiled(q[b.f] * [1, .5, .25][kind], skin_, .25)
    b.tint[:] = .72 + .14 * noise(b.v, .02, 5)[:, None]
    b = tidy(b)
    # 筒的朝向：半球上均匀散开，中间的高、边上的矮
    N, d = 26, []
    for k in range(N):
        y = 1 - (k + .5) / N * 1.02
        r = math.sqrt(max(0, 1 - y * y)); g = k * 2.39996
        d.append(unit(np.array([r * math.cos(g), y, r * math.sin(g)]) + rng.normal(0, .07, 3)))
    gs = [b]
    for k, u in enumerate(d):
        big = rng.uniform(.86, 1.16)
        R = .0072 * big
        L = rng.uniform(.0160, .0300) * mix(.72, 1.1, smoothstep(-.1, .7, u[1]))
        op = [1., 1., .92, 1., .35][rng.integers(0, 5)] if rng.random() < .8 else rng.uniform(.6, 1)
        root = dome(u[None])[0] * .90
        ax = unit(u + rng.normal(0, .16, 3) + [0, .12, 0])
        g = bud(kind, 100 + k, R, L, op, cup, ten, dsk, star_)
        M = turned(basis(ax), np.array([rng.random() * tau]))[0]
        g = g.moved(M, root)
        g.tint = np.clip(g.tint * rng.uniform(.88, 1.04) * (1 + rng.normal(0, .02, 3)), 0, 1)
        gs.append(g)
    g = fuse(*gs)
    g.v = g.v * 1.2
    return g


if __name__ == '__main__':
    A, *rects = texture()
    tex = A.done(768)
    lods = [colony(k, rects) for k in range(3)]
    print([g.tris for g in lods])
    ship('cupcoral', lods, tex, reach=.042, gamma=.85, lo=.16, samples=36, soft=.5, rig='static', length=S,
         views=((25, 14), (120, 55), (20, 10, 3, (.02, .06, .06)), (40, 40, 5.5, (.02, .07, .042))), size=620)
