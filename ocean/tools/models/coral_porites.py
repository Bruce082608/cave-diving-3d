"""团块滨珊瑚礁头：1.4 m 的大丘，挤满拳头到篮球大的圆瘤，瘤间沟深色暗；下缘悬空、底下是死骨架。瘤顶上住着几对圣诞树管虫。
用法：coral_porites.py [quick|export] [lod] [clay]"""
from _hardcoral import *

W, H, STEP, SEED = 1.40, .86, .0105, 21
BASE = '#e9dfb6'
DENS, SPLIT = .21, .70                          # 贴图整边米数；下七成活皮，再上老骨架，最顶一条管虫羽冠
WORM = (.0, .955, 1., 1.)
COL = ['#2f49b8', '#e8b62c', '#d8542a', '#f2efe6', '#7a2f8c', '#2f8fc0', '#c23a55', '#e9882a']


def lobes(seed):
    """丘面上按面积撒圆瘤，大小悬殊，越靠下越外挑。"""
    rng = np.random.default_rng(seed)
    n = 5000
    ph, a = np.arccos(rng.uniform(math.cos(1.72), 1, n)), rng.random(n) * tau
    R = W * .5 * (1 + .09 * np.sin(2 * a + 1.3) + .06 * np.sin(3 * a + 4.) + .04 * np.sin(5 * a + 2.))
    d = np.stack([np.sin(ph) * np.cos(a), np.cos(ph), np.sin(ph) * np.sin(a)], 1)
    big = noise(d, .8, seed) * .5 + .5
    r = np.clip(rng.uniform(.050, .15, n) * (.70 + .75 * big), .048, .175)
    p = np.stack([d[:, 0] * (R - r), np.where(d[:, 1] > 0, d[:, 1] * (H - r) * (1 + .12 * noise(d, .7, seed + 1)), d[:, 1] * .30), d[:, 2] * (R - r)], 1)
    p += d * rng.normal(0, .016, (n, 1))
    take = []
    for i in range(n):
        if not take or (np.linalg.norm(p[take] - p[i], axis=1) - .80 * (r[take] + r[i])).min() > 0:
            take.append(i)
    p, r, d = p[take], r[take], d[take]
    p[:, 1] = np.maximum(p[:, 1], .11 + r * .3)
    return p, r, d


def build():
    p, r, d = lobes(SEED)
    vol = Volume((-W * .58, -.075, -W * .58), (W * .58, H * 1.12, W * .58), STEP)
    P = vol.pts()
    a = np.arctan2(P[..., 2], P[..., 0])
    R = W * .5 * (1 + .09 * np.sin(2 * a + 1.3) + .06 * np.sin(3 * a + 4.) + .04 * np.sin(5 * a + 2.))
    core = (np.sqrt((P[..., 0] ** 2 + P[..., 2] ** 2) / R ** 2 + (np.maximum(P[..., 1], 0) / H) ** 2) - .885) * W * .5      # 内核
    a = np.arctan2(P[..., 2], P[..., 0])
    root = np.hypot(P[..., 0], P[..., 2]) - W * .5 * (.76 + .07 * np.sin(2 * a + 1.3) + .05 * np.sin(4 * a)) - .05 * smoothstep(.10, -.06, P[..., 1]) + .035 * noise(P, .13, SEED + 3)
    root = smax(root, P[..., 1] - .22, .05)                 # 缩进去的死基座
    vol.d = smin(np.maximum(core, -P[..., 1] + .13), root, .03)
    S = [(*(c - e * s * .35), *(c + e * s * .12), s * .92, s) for c, s, e in zip(p, r, d)]
    vol.cap(S, .036)
    near = np.abs(vol.d) < .06
    vol.d[near] += .010 * noise(P[near], .085, SEED + 5) + .0045 * noise(P[near], .035, SEED + 6)
    return vol, p, r


def is_dead(v, n, lob, r):
    """活体只覆盖瘤面；离瘤心太远（丘脚、悬檐底下）就是死骨架。"""
    y = v[:, 1] + .028 * noise(v, .10, SEED + 8) + .012 * noise(v, .04, SEED + 9)
    return np.maximum(smoothstep(.145, .085, y + .07 * n[:, 1]), smoothstep(-.55, -.85, n[:, 1]) * smoothstep(.34, .2, y))


def colour(g, part, lob, r, ao):
    v, n = g.v, g.normals()
    d = cKDTree(lob).query(v, 1)
    top = smoothstep(.2, 1.05, d[0] / r[d[1]]) * .5 + .5 * (n[:, 1] * .5 + .5)      # 瘤顶外凸处浅
    big, mid = noise(v, .42, SEED + 10), noise(v, .12, SEED + 11)
    one = np.random.default_rng(3).normal(0, .055, len(lob))[d[1]]                    # 每个瘤略有色差
    s = np.clip(-.08 + .98 * ao * top + .16 * big + .08 * mid + one, 0, 1)
    c = ramp(s, [(0, '#4a3f28'), (.25, '#76653a'), (.5, '#a08c52'), (.75, '#c2b077'), (1, '#dccf9f')])
    c = c * (1 + big[:, None] * np.array([.08, .0, -.06]))
    y = is_dead(v, n, lob, r)
    c = mix(c, rgb('#5a4f38'), smoothstep(.22, .5, y)[:, None] * .75)                  # 活体边缘变薄发暗，接上藻垫
    dead = np.repeat((.9 + .18 * mid)[:, None], 3, 1)
    return np.where(part[:, None] == 0, tone_to(BASE, c), np.clip(dead, 0, 1))


def worms(vol, g0, count, kind, seed=5):
    """圣诞树管虫：一对螺旋羽冠。kind 0 真螺旋，1 四棱小锥。"""
    rng = np.random.default_rng(seed)
    n = vol.normal(g0.v, 2.)
    ok = np.nonzero((n[:, 1] > .25) & (g0.v[:, 1] > .30))[0]
    take = []
    for i in rng.permutation(ok):
        if (not take or np.linalg.norm(g0.v[take] - g0.v[i], axis=1).min() > .085) and noise(g0.v[i:i + 1], .3, 9)[0] > -.12:
            take.append(i)
        if len(take) == count: break
    V, F, U, T, N, C = [], [], [], [], [], []
    for q, i in enumerate(take):
        p, w = g0.v[i], n[i] + rng.normal(0, .12, 3); w /= np.linalg.norm(w)
        s = np.cross(w, rng.normal(0, 1, 3)); s /= np.linalg.norm(s); t = np.cross(w, s)
        c0 = rgb(COL[int(rng.integers(0, len(COL)))]); sz = rng.uniform(.85, 1.35)
        for side in (-1, 1):
            ax = w + s * side * .36; ax /= np.linalg.norm(ax)
            a1 = np.cross(ax, t); a1 /= np.linalg.norm(a1); a2 = np.cross(ax, a1)
            org, hh, rr = p + s * side * .0075 * sz, .026 * sz, .0115 * sz
            o = len(V)
            if kind == 0:                                   # 一条绕轴下行的羽冠：越往下越宽，像一棵小圣诞树
                m, per = 24, 7.4
                for k in range(m + 1):
                    f = k / m
                    a = k / per * tau * side + q
                    e = a1 * math.cos(a) + a2 * math.sin(a)
                    R = rr * (.12 + .88 * f ** .75) * (1 + .06 * math.sin(k * 2.7 + q))
                    V.append(org + ax * hh * (1.02 - .84 * f) + e * R); N.append(e * .75 + ax * .65); T.append(np.clip(c0 * 1.05 + .06, 0, 1))
                for k in range(m):
                    f = (k + .5) / m
                    V.append(org + ax * hh * (1.02 - .84 * f + .20)); N.append(ax + 0.); T.append(c0 * .55)
                    u0 = .02 + (q * 37 % 13) / 100 + k * .033
                    F.append((o + m + 1 + k, o + k, o + k + 1)); U.append(((u0 + .0165, WORM[1] + .003), (u0, .997), (u0 + .033, .997)))
                    C.append(org + ax * hh * (.8 - .84 * f))
            else:
                V += [org + ax * hh * 1.15] + [org + ax * hh * .14 + (a1 * math.cos(j * tau / 4) + a2 * math.sin(j * tau / 4)) * rr for j in range(4)]
                N += [ax] + [a1 * math.cos(j * tau / 4) + a2 * math.sin(j * tau / 4) + ax * .3 for j in range(4)]
                T += [c0 * .9] + [np.clip(c0 * .85, 0, 1)] * 4
                for j in range(4):
                    F.append((o, o + 1 + j, o + 1 + (j + 1) % 4)); U.append(((.1, .997), (.1 + .05 * j, .96), (.15 + .05 * j, .96))); C.append(org)
    g = Geo(np.array(V), np.array(F), np.array(U)); g.rig[:, :3] = np.array(T); g.rig[:, 3] = 1
    return with_normals(outward_faces(g, np.array(C)), np.array(N))


def texture(seed):
    K, A = 2 if QUICK else 3, Atlas(1024)
    mm = DENS * 1000 / 1024 / K
    h = int(1024 * SPLIT)
    c, hh, r = pores(1024 * K, h * K, mm, seed, 2.05, BASE, .26, .60)
    A.put(0, 0, *shrink3((c, bumpmap(hh, mm, mm, 1., True, True), r), K))
    y = int(1024 * WORM[1]); h2 = y - h
    c, hh, r = turf(h2 * K, 1024 * K, K, seed + 5)
    A.put(0, h, *shrink3((c, bumpmap(hh, K, K, .8, True, True), r), K))
    h3 = 1024 - y                                           # 羽冠：一根根羽丝，白底由顶点着色
    x, v = (np.arange(1024 * K) + .5) / K, (np.arange(h3 * K) + .5) / (h3 * K)
    f = .5 + .5 * np.cos(x * tau / 5.2 + .8 * np.sin(x * .13))[None]
    s = f ** .7 * (.55 + .45 * v[:, None])
    c = np.ones((h3 * K, 1024 * K, 3)) * (.30 + .70 * s)[..., None]
    A.put(0, y, *shrink3((c, bumpmap(f * 1.6 * K + 0 * c[..., 0], K, K, .8, True), np.full(f.shape, .55) + 0 * c[..., 0]), K))
    return A.done(768)


if __name__ == '__main__':
    t0 = time.time()
    vol, lob, r = build()
    g0 = vol.mesh()
    print('瘤', len(lob), '密网', g0.tris, round(time.time() - t0, 1), 's')
    lods, parts = [], []
    boxes = lambda s: {0: (s, DENS, (.002, .002, .998, SPLIT - .003)), 1: (s * .8, DENS, (.002, SPLIT + .003, .998, WORM[1] - .003))}
    WN = 17
    for k, (n, size) in enumerate(((7850, .125), (1560, .14), (270, .22))):
        g = finish_volume(vol, g0, n, [1.4, 2.0, 2.6][k])
        g, _ = cut_iso(g, is_dead(g.v, g.normals(), lob, r))
        g = with_normals(g, vol.normal(g.v, [1.4, 2.0, 2.6][k]))
        g, part = halves(g)
        chart_by(g, boxes(size), SEED + k, .45)
        lods.append(g); parts.append(part)
    check('porites', lods)
    print('网格', round(time.time() - t0, 1), 's')
    V = ((25, 10), (115, 32), (205, -6), (20, 30, 5.5, (.12, H * .84, .30)))
    if 'clay' in sys.argv:
        preview('coral_porites_clay', lods[0], views=V, size=600); sys.exit()
    tex = texture(900)
    ao = ao_lods(lods, .30, 32 if QUICK else 64, floor=-.02)
    rgbs = [colour(g, p, lob, r, a) for g, p, a in zip(lods, parts, ao)]
    tint = set_tint(lods, ao, rgbs, 0.)
    for k in range(2):
        w = worms(vol, g0, WN, k)
        t = np.concatenate([w.rig[:, :3], np.full((len(w.v), 1), .95)], 1); w.rig[:] = 0
        lods[k], tint[k] = join(lods[k], w), np.concatenate([tint[k], t])
    check('加虫', lods)
    print('贴图遮蔽', round(time.time() - t0, 1), 's')
    if not QUICK:
        export('coral_porites', lods, tex, tint, rig='static', length=round(float(lods[0].v[:, 1].max()), 3), width=W)
    if not NOPREV:
        preview('coral_porites', lods[0], tex, tint[0], views=V, size=700)
        i = lods[0].v[-1]
        if 'worm' in sys.argv: preview('coral_porites_worm', lods[0], tex, tint[0], views=((20, 30, 9, tuple(i)), (120, 40, 9, tuple(i))), size=700)
    if 'lod' in sys.argv:
        lodview('coral_porites', lods, tint, tex)
