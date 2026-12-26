"""棘穗软珊瑚（Dendronephthya）两种：a 深红粉 0.45 m 高株，b 橙黄 0.35 m 矮圆丛。
要点：主柱饱满半透明，肉里横七竖八埋着白色骨针；中段以上才分枝；树冠是一团挨一团的小绒球，每团由许多八触手的水螅体挤成。
用法：softcoral.py [a|b] [look|export] [lod] [rig] [tex] [close]"""
from _softlife import *


# ------------------------------------------------------------------ 枝架：先定树冠上要长绒球的地方，再让枝条去够
def grow(P):
    rng = np.random.default_rng(P['seed'])
    H = P['H']
    cy, ax, ay = P['cy'] * H, P['ax'] * H, P['ay'] * H
    q = unit(rng.normal(0, 1, (5200, 3)))
    lump = 1 + P['lump'] * noise(q, .95, P['seed']) + P['lump'] * .55 * noise(q, .45, P['seed'] + 1)
    q = q * (rng.uniform(.50, 1, len(q)) ** .5 * lump)[:, None] * [ax, ay, ax * P['flat']] + [0, cy, 0]
    q = q[(q[:, 1] > P['low'] * H) & (np.hypot(q[:, 0], q[:, 2]) > .035 * H + (cy - q[:, 1]).clip(0) * .25)]
    keep = []                                       # 稀疏到 gap 间距
    for p in q:
        if not keep or np.min(np.linalg.norm(np.array(keep) - p, axis=1)) > P['gap'] * H:
            keep.append(p)
    att = np.array(keep)
    t = np.linspace(0, 1, 8)
    w = rng.random(2) * 6
    top = P['stem'] * H
    trunk = np.stack([.022 * H / .45 * (np.sin(t * 2.4 + w[0]) - np.sin(w[0])), mix(-.06 * H, top, t), .022 * H / .45 * (np.sin(t * 2.1 + w[1]) - np.sin(w[1]))], 1)
    N, par = colonise(att, trunk, .030 * H, 1.2 * H, .040 * H, inertia=.55, seed=P['seed'], bias=lambda p: np.array([0, .10, 0]) + 0 * p)
    N = tree_relax(N, par, 5, .5, len(trunk) - 1)
    tips, dist, heir = tree_info(N, par)
    far = dist.max()
    rad = P['rtip'] * tips ** (1 / P['pipe'])
    rad = np.minimum(rad, P['r'])
    br, balls = [], []
    for c in tree_paths(par, heir):
        i0 = len(br)
        own = c if par[c[0]] < 0 and i0 == 0 else c[1:]
        r = rad[own].copy()
        r = np.r_[r[0] * 1.02, r] if len(own) < len(c) else r
        if i0 == 0:                                 # 主柱中段鼓起，根部外撇
            y = N[c, 1]
            r = np.maximum(r, 0) * (1 + .10 * np.sin(np.pi * np.clip(y / top, 0, 1))) + P['r'] * .42 * smoothstep(.12 * H, -.05 * H, y)
        s = dist[c] / far
        flex = np.clip((dist[c] - dist[7] * .55) / (far - dist[7] * .55), 0, 1) ** .9
        ph = rng.random()
        br.append(dict(p=N[c], r=np.maximum(r, P['rtip'] * .8), flex=flex, node=c, own=ph))
    # 相位：沿枝慢慢过渡，分叉处不会撕开
    phase = np.zeros(len(N))
    for b in br:
        a = b['node']
        k = phase[a[0]]
        phase[a[1:]] = mix(k, b['own'], smoothstep(0, 6, np.arange(1, len(a))))
    for b in br:
        b['ph'] = phase[b['node']]
        a = b['node']
        balls.append((N[a[-1]], unit(N[a[-1]] - N[a[-2]]), b['flex'][-1], b['ph'][-1], 1.))
        # 枝身近梢处也带几团
        for k in range(len(a) - 2, 1, -2):
            if dist[a[-1]] - dist[a[k]] < P['skirt'] * H and rng.random() < .8:
                t_ = unit(N[a[k]] - N[a[k - 1]])
                e = unit(np.cross(t_, rng.normal(0, 1, 3)))
                balls.append((N[a[k]] + e * (P['ball'] * .75 + b['r'][k]), unit(e + t_ * .3), b['flex'][k], b['ph'][k], .82))
    for k in range(P['roots']):                     # 趾状附着根
        a = (k + rng.uniform(-.2, .2)) / P['roots'] * tau
        d = np.array([math.cos(a), 0, math.sin(a)])
        R = P['r']
        p = trunk[0] * [1, 0, 1] + np.array([d * R * .4 + [0, .035 * H, 0], d * R * 1.15 + [0, .012 * H, 0], d * R * rng.uniform(1.6, 2.1) + [0, -.02 * H, 0]])
        br.append(dict(p=p, r=np.array([.55, .40, .20]) * R, flex=np.zeros(3), ph=np.zeros(3), own=0.))
    return br, balls


# ------------------------------------------------------------------ 水螅体小团
def cap(d, ring, rng, rects, R=1., low=.82):
    """团面上的一个鼓包：以 d 为顶，ring (k,3) 为底圈方向，底圈压低成沟。贴图圆盘的圆心对着顶。"""
    k = len(ring)
    top = d * R * rng.uniform(.94, 1.10)
    P = ring * low * R
    M = basis(d)[0]
    q = P @ M
    a = np.arctan2(q[:, 1], q[:, 0])
    P, a = P[np.argsort(a)], np.sort(a)
    nr = unit(P - d * R * .42)
    cx, cy, cr = rects[rng.integers(len(rects))]
    sp = rng.random() * tau
    T = np.concatenate([np.stack([cx + cr * np.cos(a + sp), cy + cr * np.sin(a + sp)], 1), [[cx, cy]]])
    F = np.array([(j, (j + 1) % k, k) for j in range(k)])
    return G(np.concatenate([P, top[None]]), F, T[F], None, None, np.concatenate([nr, d[None]]), np.concatenate([np.full((k, 3), .74), np.ones((1, 3))]))


def ball(rng, rects, faces=12, skip=3, jit=.10):
    """一团：正十二面体抖乱后每面鼓起一包，背面朝枝条的 skip 个面不要。"""
    g = (1 + 5 ** .5) / 2
    V = np.array([(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)] + [(0, y / g, z * g) for y in (-1, 1) for z in (-1, 1)] + [(x / g, y * g, 0) for x in (-1, 1) for y in (-1, 1)] + [(x * g, 0, z / g) for x in (-1, 1) for z in (-1, 1)]) / 3 ** .5
    C = unit(np.array([(x, 0, z * g) for x in (-1, 1) for z in (-1, 1)] + [(0, y * g, z) for y in (-1, 1) for z in (-1, 1)] + [(x * g, y, 0) for x in (-1, 1) for y in (-1, 1)]))
    m = np.linalg.qr(rng.normal(0, 1, (3, 3)))[0]
    V, C = V @ m.T, C @ m.T
    near = np.argsort(-(C @ V.T), axis=1)[:, :5]
    V = unit(V + rng.normal(0, jit, V.shape)) * rng.uniform(.92, 1.06, (20, 1))
    order = np.argsort(-C[:, 2])
    out = [cap(unit(C[i] + rng.normal(0, jit, 3)), V[near[i]], rng, rects, 1., .84) for i in order]
    for k in range(faces - skip, faces):            # 朝枝条的几面压平封住，省面
        g_ = out[k]
        T = g_.uv[:, 0]
        F = np.array([(0, 1, 2), (0, 2, 3), (0, 3, 4)])
        out[k] = G(g_.v[:5], F, T[F], None, None, g_.nrm[:5], g_.tint[:5] * .85)
    return fuse(*out)


def tuft(sides, rng, rects, two=False, wide=1.):
    """粗级别的团：一座带肩的圆丘。"""
    a = np.arange(sides) / sides * tau
    e = np.stack([np.cos(a), np.sin(a), a * 0], 1)
    lv = [(.92, -.38, 1.), (.80, .52, .55)] if two else [(1.02, -.10, 1.)]
    rows = [e * q * wide * (1 + rng.normal(0, .09, (sides, 1))) + [0, 0, z] for q, z, _ in lv]
    nr = [unit(e * 1.0 + [0, 0, -.1 if two and k == 0 else .5]) for k in range(len(lv))]
    cx, cy, cr = rects[rng.integers(len(rects))]
    sp = rng.random() * tau
    T = np.concatenate([np.stack([cx + cr * q * np.cos(a + sp), cy + cr * q * np.sin(a + sp)], 1) for _, _, q in lv] + [[[cx, cy]]])
    n, F = len(lv) * sides, []
    for r in range(len(lv) - 1):
        for j in range(sides):
            A, B, C, D = r * sides + j, r * sides + (j + 1) % sides, (r + 1) * sides + (j + 1) % sides, (r + 1) * sides + j
            F += [(A, B, C), (A, C, D)]
    F = np.array(F + [(n - sides + j, n - sides + (j + 1) % sides, n) for j in range(sides)])
    k = np.array(([.74] * sides if two else []) + [.86] * sides + [1.])
    return G(np.concatenate(rows + [[[0, 0, 1.06]]]), F, T[F], None, None, np.concatenate(nr + [[[0, 0, 1.]]]), np.repeat(k[:, None], 3, 1))


def crown(balls, P, rects, kind, polyp=None):
    rng = np.random.default_rng(P['seed'] + 7)
    protos = [ball(rng, rects) for _ in range(6)] if kind == 0 else [tuft(5, rng, rects, True) for _ in range(5)] if kind == 1 else [tuft(5, rng, rects) for _ in range(4)]
    pos, d = np.array([b[0] for b in balls]), np.array([b[1] for b in balls])
    flex, ph, s = (np.array([b[k] for b in balls]) for k in (2, 3, 4))
    c0 = np.array([0, P['H'] * P['cy'] * .8, 0])
    d = unit(d * .6 + unit(pos - c0))
    s = s * P['ball'] * rng.uniform(.74, 1.24, len(s))
    if kind:                                         # 粗级别：邻近的团并成大团
        cen = pos[np.linspace(0, len(pos) - 1, P['far'][kind - 1]).astype(int)]
        for _ in range(14):
            lab = cKDTree(cen).query(pos)[1]
            cen = np.array([pos[lab == k].mean(0) if (lab == k).any() else cen[k] for k in range(len(cen))])
        ks = [k for k in range(len(cen)) if (lab == k).any()]
        m = lambda q: np.array([q[lab == k].mean(0) for k in ks])
        s = m(s) * .94 + np.array([np.linalg.norm(pos[lab == k] - cen[k], axis=1).mean() for k in ks]) * .95
        pos, flex, ph = cen[ks], m(flex), m(ph)
        d = unit(pos - c0)
        pos = pos - d * s[:, None] * (.35 if kind == 2 else .10)
    tone = rng.uniform(.84, 1.0, (len(s), 1)) * (1 + rng.normal(0, .035, (len(s), 3)))
    tone = tone * mix(.84, 1., smoothstep(P['low'] * P['H'], P['H'] * .8, pos[:, 1:2]))
    M, which = turned(basis(d), rng.random(len(s)) * tau), rng.integers(0, len(protos), len(s))
    rig = np.stack([ph, flex, 0 * ph, 0 * ph + .85], 1)
    ax = s[:, None] * rng.uniform(.88, 1.12, (len(s), 3))
    gs = [stamp(p, M[which == k], pos[which == k], ax[which == k], rig[which == k], tone[which == k]) for k, p in enumerate(protos) if (which == k).any()]
    if kind == 0:                                    # 团面上探出来的单个水螅体，让边缘毛起来
        n, body = P['fuzz'], fuse(*gs)
        p0, n0, r0, t0, _ = sprinkle(body, n, rng, gap=.0052 * P['H'] / .42)
        n = len(p0)
        a = np.arange(3) / 3 * tau
        cx, cy, cr = rects[0]
        T = np.concatenate([np.stack([cx + cr * .10 * np.cos(a), cy + cr * .10 * np.sin(a)], 1), [[cx, cy]]])
        e = np.stack([np.cos(a), np.sin(a), a * 0], 1)
        # 倒锥：根细口大，口面是一朵八触手的星
        F = np.array([(0, 1, 2), (3, 5, 4), (4, 5, 6), (3, 6, 7)])
        V = np.concatenate([e * .74 + [0, 0, .80], [[0, 0, -.2]], e * .74 + [0, 0, .80]])
        F = np.array([(0, 1, 2), (3, 5, 4), (3, 6, 5), (3, 4, 6)])
        q = G(V, F, T[np.array([0, 1, 2, 3, 0, 1, 2])][F], None, None, unit(np.concatenate([e * .35 + [0, 0, 1], [[0, 0, 1.]], e + [0, 0, .25]])), np.array([[1.06] * 3] * 3 + [[.62] * 3] + [[.88] * 3] * 3))
        k, b_, r = rng.integers(0, 3, n), rng.random(n) * tau, rng.random(n) ** .5 * .8 * cr
        c = np.array(rects)[k, :2] + np.stack([np.cos(b_) * r, np.sin(b_) * r], 1) - [cx, cy]
        gs.append(stamp(q, turned(basis(n0 + rng.normal(0, .25, (n, 3))), rng.random(n) * tau), p0, rng.uniform(.0028, .0046, n) * P['H'] / .42, r0, t0 / .9, c))
    return fuse(*gs)


# ------------------------------------------------------------------ 贴图
def polyp_disc(px, seed, pal, mm=24.):
    """直径 mm 毫米的圆盘上挤满水螅体，越靠边越朝外倒。"""
    rng = np.random.default_rng(seed)
    sc, c = mm / px, mm / 2
    H = np.full((px, px), -1.2)
    pts = disc(mm + 3, mm + 3, 2.3, seed, tries=160) - 1.5
    caps, who, kind, tt = [], [], [], []
    def add(a, b, i, k, t):
        caps.append([*a, *b]); who.append(i); kind.append(k); tt.append(t)
    for i, p in enumerate(pts):
        o = (p - c) / c
        ph, R, tw = rng.random() * tau, rng.uniform(1.45, 2.0), rng.normal(0, .25)
        z0, lean = 1.4 * (1 - .5 * min(o @ o, 1.5)) + rng.uniform(-.45, .55), o * 1.0
        g = .55 if rng.random() < .25 else 1.                # 有的半收着
        add([*p, z0 - .3, 1.15], [*(p + lean * .4), z0 + .5, .9], i, 0, 0)
        for k in range(3):                                   # 托着水螅体的骨针束
            a = rng.random() * tau
            e = np.array([math.cos(a), math.sin(a)])
            add([*(p + e * .9), z0 - .7, .10], [*(p + e * 1.75 + o), z0 + .55, .05], i, 3, 0)
        m = p + lean * .5
        for k in range(8):
            a = ph + k / 8 * tau
            e, f = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)])
            K = [m + e * .36, m + e * R * .55 * g + f * tw * .3, m + e * R * g + f * tw + lean * .3]
            Z = [z0 + 1.15, z0 + 1.5 + (.3 if g < 1 else 0), z0 + (1.25 if g < 1 else .8)]
            for q, (r0, r1) in enumerate(((.29, .27), (.27, .13))):
                add([*K[q], Z[q], r0], [*K[q + 1], Z[q + 1], r1], i, 1, q * .5)
            for u in np.linspace(.28, .96, 6):
                q = 0 if u < .5 else 1
                b, z = mix(K[q], K[q + 1], u * 2 - q), mix(Z[q], Z[q + 1], u * 2 - q)
                for sd in (-1, 1):
                    add([*b, z, .105], [*(b + (f * sd * .60 + e * .30) * (1.05 - .5 * u) * (.75 if g < 1 else 1)), z - .12, .06], i, 2, u)
        add([*m, z0 + 1.05, .30], [*m, z0 + 1.28, .22], i, 4, 0)
    I, T, S = splat(H, sc, caps)
    who, kind, tt = np.array(who), np.array(kind), np.array(tt)
    hit = I >= 0
    k = np.where(hit, kind[I], -1)
    t = np.where(hit, tt[I] + T * np.where(kind[I] == 1, .5, .1), 0)
    col = np.tile(rgb(pal['deep']), (px, px, 1))
    lay = lambda m, c_: np.where(m[..., None], c_, col)
    col = lay(k == 0, mix(rgb(pal['deep']), rgb(pal['body']), .6))
    col = lay(k == 1, mix(rgb(pal['body']), rgb(pal['tent']), np.clip(t, 0, 1)[..., None]))
    col = lay(k == 2, mix(rgb(pal['tent']), rgb(pal['tip']), np.clip(t * 1.1, 0, 1)[..., None]))
    col = lay(k == 3, rgb(pal['spic']))
    col = lay(k == 4, rgb(pal['mouth']))
    tone = rng.uniform(.86, 1.10, len(pts) + 1)
    cav = cavity(H, sc, (4, 10, 24))
    col = col * np.where(hit, tone[who[I]], 1.)[..., None] * mix(.70, 1.06, cav)[..., None]
    N = relief(ndi.gaussian_filter(H, .7), sc, .5, lim=2.2)
    return np.clip(col, 0, 1), N, np.clip(.50 + .15 * (1 - cav), 0, 1)


def stem_tile(px, seed, pal, mm=60., margin=.5):
    """枝柱表皮：半透明的肉里埋满白色骨针，长短粗细不一，互相交叠。"""
    rng = np.random.default_rng(seed)
    n = int(px / (1 + margin))
    sc = mm / n
    H = pnoise((n, n), 150, seed, 2) * .35
    base = H.copy()
    caps, lum_ = [], []
    for k in range(760):
        L, a = rng.uniform(1.8, 7.0) * rng.uniform(.7, 1), rng.normal(0, .55) + (rng.random() < .22) * rng.uniform(.6, 2.4)
        r = rng.uniform(.14, .27) * (.7 + L / 12)
        p, d = rng.random(2) * mm, np.array([math.cos(a), math.sin(a)]) * L / 2
        z, b = rng.uniform(-.20, .10), rng.normal(0, .07) * L
        m = p + np.array([-d[1], d[0]]) / L * 2 * b
        for q0, q1, r0, r1 in ((p - d, m, r * .35, r), (m, p + d, r, r * .30)):
            caps.append([*q0, z, r0, *q1, z, r1, .8]); lum_.append(rng.uniform(.55, 1.))
    I, T, S = splat(H, sc, caps, True, True)
    hit = I >= 0
    over_ = np.where(hit, np.clip((H - base) / .18, 0, 1), 0)
    mott = pnoise((n, n), 60, seed + 3, 3)
    col = mix(rgb(pal['flesh2']), rgb(pal['flesh']), np.clip(.5 + .75 * mott, 0, 1)[..., None])
    vein = smoothstep(.10, .0, np.abs(pnoise((n, n), 90, seed + 7, 2)))         # 里面透出来的管道
    col = col * (1 - .12 * vein[..., None])
    w = np.where(hit, np.array(lum_)[I], 0) * smoothstep(.0, .45, over_)
    glow = blur(w, 5, True, True)
    col = mix(col, rgb(pal['needle']), np.clip(w * .95 + glow * .20, 0, 1)[..., None])
    N = relief(blur(H, .8, True, True), sc, .85, True, True)
    R = np.clip(.36 + .10 * w + .05 * mott, 0, 1)
    q = px - n
    ext = lambda a: np.pad(a, ((0, q), (0, q)) + ((0, 0),) * (a.ndim - 2), mode='wrap')
    return ext(np.clip(col, 0, 1)), ext(N), ext(R)


def texture(P):
    A = Atlas(1024)
    rects = []
    for i, (x, y) in enumerate(((0, 512), (512, 512), (512, 0))):
        A.put(x, y, *polyp_disc(1024, P['seed'] * 10 + i, P['pal']), ss=2)
        rects.append(((x + 256) / 1024, (y + 256) / 1024, 244 / 1024))
    rect = A.put(0, 0, *stem_tile(1024, P['seed'], P['pal']), ss=2)
    return A.done(512), rects, rect


SETS = dict(
    a=dict(seed=5, H=.45, stem=.30, r=.0235, rtip=.0029, pipe=2.1, cy=.60, ax=.315, ay=.385, flat=.84, low=.26, gap=.086, lump=.38, skirt=.055, ball=.0245, far=(82, 34), step=.0033, roots=6, tris=1450, fuzz=400,
           stemlow=(1., .97, .95), stemtop=(1., .74, .79),
           pal=dict(deep='#dc4d70', body='#f4587c', tent='#ff7f9f', tip='#ffbccb', spic='#fff0ec', mouth='#c43a5e', flesh='#f8cfcf', flesh2='#e593a0', needle='#fffaf6')),
    b=dict(seed=29, H=.35, stem=.24, r=.0215, rtip=.0027, pipe=2.1, cy=.585, ax=.45, ay=.40, flat=.90, low=.27, gap=.124, lump=.52, skirt=.06, ball=.0240, far=(82, 34), step=.0028, roots=6, tris=1450, fuzz=400,
           stemlow=(1., 1., 1.), stemtop=(1., .94, .82),
           pal=dict(deep='#ee8322', body='#ff9724', tent='#ffb238', tip='#ffd377', spic='#fff0d8', mouth='#e0761c', flesh='#f9e4d2', flesh2='#efc5a8', needle='#ffffff')))


def make(key):
    P = SETS[key]
    t0 = time.time()
    br, balls = grow(P)
    L = Limbs(br)
    tex, rects, rect = texture(P)
    print(key, '枝', len(br), '团', len(balls), '贴图', round(time.time() - t0, 1), 's')
    base = L.mesh(P['step'], -.05 * P['H'])
    print('  柱', base.tris, round(time.time() - t0, 1), 's')
    lods = []
    for k, (n, tile) in enumerate(((P['tris'], .060), (460, .13), (56, .30))):
        s = L.orient(tidy(wrap(decimate(base, n))))
        s.uv = L.uv(s, tile, rect, .5)
        q = L.spread(s, 'ph', 'flex')
        s.rig = np.concatenate([q, 0 * q[:, :1], .55 + .25 * smoothstep(.2, .7, q[:, 1:])], 1)
        s.tint = mix(np.array(P['stemlow']), np.array(P['stemtop']), smoothstep(.05, .8, q[:, 1:])) * (1 + .07 * noise(s.v, .05, 5)[:, None])
        lods.append(fuse(s, crown(balls, P, rects, k)))
    return P, lods, tex


if __name__ == '__main__':
    for key in pick(SETS):
        P, lods, tex = make(key)
        H = P['H']
        near = ((40, 6, 2.6, (0, H * .25, 0)), (20, 14, 5, (.08 * H, H * .72, .14 * H)))
        ship('softcoral_' + key, lods, tex, reach=H * .20, gamma=.8, lo=.30, soft=.5, rig='plant', length=H,
             views=((30, 8), (120, 24)) + near + (((60, 20, 12, (.05 * H, H * .80, .28 * H)), (0, 80)) if 'close' in ARGS else ()))
