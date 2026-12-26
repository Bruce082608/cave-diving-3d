"""海扇（柳珊瑚）两种：a 网状扇 1.1 m（枝条互相接合成网），b 大扇 1.5 m（两叶错开，网稀一些，梢多自由端）。
做法：在扇形轮廓里撒养分点，空间殖民长出分枝，按末梢数定粗细，再在相邻枝之间搭桥成网；整片略弯成碟形。
粗枝用距离场圆滑相接，细枝是正反两面的窄带，贴图画的是枝条正视图（圆柱、萼突、展开的水螅体）。
用法：seafan.py [a|b] [look|export] [lod] [rig] [tex]"""
from _softlife import *
from scipy.spatial import Delaunay

SW = 64       # 细枝贴图条宽（像素），整条长 1024 像素，即 16 倍宽


def outline(P, th):
    """从根部看，各方向的扇缘距离。th 与竖直的夹角。"""
    r = P['H'] * curve(np.radians(P['ang']), P['rad'])(np.clip(th, np.radians(P['ang'][0]), np.radians(P['ang'][-1])))
    q = np.stack([np.sin(th) * 3, np.cos(th) * 3, th * 0 + P['seed']], -1)
    return r * (1 + .10 * noise(q, 1.1, P['seed']) + .07 * noise(q, .38, P['seed'] + 1))


def grow(P, lobe):
    rng = np.random.default_rng(P['seed'] + lobe['k'])
    gap = P['gap'] * lobe.get('gap', 1)
    root = np.array(lobe['root'], float)
    W = P['H'] * 1.3
    q = disc(2 * W, 2 * W, gap * .86, P['seed'] + 5 + lobe['k'], tries=26) - [W, W]
    c, s = math.cos(lobe['turn']), math.sin(lobe['turn'])
    d = (q - root[:2]) @ np.array([[c, -s], [s, c]])
    th, r = np.arctan2(d[:, 0], d[:, 1]), np.linalg.norm(d, axis=1)
    e = outline(P, th) * lobe['size'] * (1 if not lobe.get('cut') else 1)
    hole = noise(np.concatenate([q, q[:, :1] * 0], 1), .17, P['seed'] + 9) > P['hole']      # 扇面上的缺口
    m = (r < e) & (np.abs(th) < np.radians(P['ang'][-1])) & (r > .05 * P['H']) & (q[:, 1] > .035 * P['H']) & ~(hole & (r > .3 * e))
    att = np.concatenate([q[m], np.zeros((m.sum(), 1))], 1)
    up = np.array([s, c, 0.])
    chain = root + up * np.linspace(0, lobe['stem'] * P['H'], 4)[:, None] - [0, .0, 0]
    if lobe['k'] == 0:
        chain[0, 1] = -.06 * P['H']
    out = lambda p: P['radial'] * unit(p - root + up * .12 * P['H'])
    N, par = colonise(att, chain, gap * P['stride'], gap * 7, gap * 1.0, bias=out, inertia=.30, seed=P['seed'], fix=lambda p: p * [1, 1, 0])
    return tree_relax(N, par, 4, .5, len(chain)), par


def bridges(P, N, par, tips, seed):
    """邻枝搭桥：先接末梢，再每隔一段在两枝之间连一根。不与已有的枝交叉。"""
    rng = np.random.default_rng(seed)
    n, gap = len(N), P['gap']
    tri = Delaunay(N[:, :2])
    E = np.unique(np.sort(np.concatenate([tri.simplices[:, [0, 1]], tri.simplices[:, [1, 2]], tri.simplices[:, [0, 2]]]), axis=1), axis=0)
    L = np.linalg.norm(N[E[:, 0]] - N[E[:, 1]], axis=1)
    rel = {(min(i, p), max(i, p)) for i, p in enumerate(par) if p >= 0}
    nb = [[] for _ in range(n)]
    for i, p in enumerate(par):
        if p >= 0:
            nb[i].append(p); nb[p].append(i)
    near2 = lambda i: {i, *nb[i], *(k for j in nb[i] for k in nb[j])}
    ok = (L < gap * P['span'][1]) & (L > gap * P['span'][0])
    E, L = E[ok], L[ok]
    kids = np.bincount(par[par >= 0], minlength=n)
    dirs = unit(N - N[np.maximum(par, 0)])
    has, out = np.zeros(n, int), []
    score = L / gap + rng.uniform(0, .5, len(E)) - .9 * ((kids[E[:, 0]] == 0) | (kids[E[:, 1]] == 0))
    for k in np.argsort(score):
        i, j = E[k]
        if (min(i, j), max(i, j)) in rel or j in near2(i):
            continue
        tip = kids[i] == 0 or kids[j] == 0
        if tip and rng.random() > P['tiplink'] or not tip and rng.random() > P['link']:
            continue
        if has[i] or has[j] or tips[i] > P['maxlink'] or tips[j] > P['maxlink']:
            continue
        if not tip and (sum(has[q] for q in nb[i]) > 0 or sum(has[q] for q in nb[j]) > 0):
            continue
        out.append((i, j)); has[i] += 1; has[j] += 1
    return np.array(out).reshape(-1, 2)


def bowl(P, p, z0=0.):
    """平面上的 (横, 高) → 略弯的碟面。"""
    x, y = p[..., 0], p[..., 1]
    w = P['H']
    q = np.stack([x, y, x * 0 + z0 * 3], -1)
    k = smoothstep(0, .35 * w, y)
    z = P['dish'] * ((x / (.5 * w)) ** 2 * .75 + (np.maximum(y - .35 * w, 0) / w) ** 2 * 1.1) + k * (.030 * w * noise(q, .42 * w, P['seed'] + 3) + .010 * w * noise(q, .15 * w, P['seed'] + 4))
    return np.stack([x, y, z + z0], -1)


def face_normal(P, p, z0):
    e = 1e-3
    a, b = bowl(P, p + [e, 0, 0], z0) - bowl(P, p - [e, 0, 0], z0), bowl(P, p + [0, e, 0], z0) - bowl(P, p - [0, e, 0], z0)
    return unit(np.cross(a, b))


def ribbons(a, b, na, nb_, wa, wb, rng, twist, rig_a, rig_b, tint_a, tint_b, sides=2, lens=None):
    """一批细枝段：a→b 的窄带，两面。法线向两缘外倾，配合贴图看着是圆的。"""
    n = len(a)
    t = unit(b - a)
    nm = unit(na + nb_)
    sd = unit(np.cross(nm, t))
    ang = rng.normal(0, twist, n)[:, None]
    sd2 = sd * np.cos(ang) + nm * np.sin(ang)
    nm2 = unit(np.cross(t, sd2))
    nm2 = nm2 * np.sign((nm2 * nm).sum(1, keepdims=True))
    ln = np.linalg.norm(b - a, axis=1) if lens is None else lens
    k = rng.integers(0, 6, n)
    q = ln / (16 * np.maximum(wa + wb, 1e-4))                # 按实际带宽取长度，水螅体不变形
    v0 = rng.random(n) * np.maximum(.97 - q, 0) + .01
    v1 = np.minimum(v0 + q, .99)
    fl = rng.random(n) < .5
    u0, u1 = (k * SW + 1.5) / 1024, ((k + 1) * SW - 1.5) / 1024
    u0, u1 = np.where(fl, u1, u0), np.where(fl, u0, u1)
    gs = []
    for s in (1, -1):
        V = np.stack([a - sd2 * wa[:, None], a + sd2 * wa[:, None], b + sd2 * wb[:, None], b - sd2 * wb[:, None]], 1) + (nm2 * s * 4e-4)[:, None]
        NN = np.stack([unit(nm2 * s - sd2 * .55), unit(nm2 * s + sd2 * .55)] * 2, 1)[:, [0, 1, 3, 2]]
        F = np.array([(0, 1, 2), (0, 2, 3)])
        T = np.stack([np.stack([u0, v0], 1), np.stack([u1, v0], 1), np.stack([u1, v1], 1), np.stack([u0, v1], 1)], 1)
        f = (F[None] + np.arange(n)[:, None, None] * 4).reshape(-1, 3)
        q = T[:, F].reshape(-1, 3, 2)
        c = V[:, F[0]]
        flip = ((np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]) * nm2 * s).sum(1) < 0).repeat(2)
        f[flip], q[flip] = f[flip][:, ::-1], q[flip][:, ::-1]
        R, K = np.stack([rig_a, rig_a, rig_b, rig_b], 1).reshape(-1, 4), np.stack([tint_a, tint_a, tint_b, tint_b], 1).reshape(-1, 3)
        gs.append(G(V.reshape(-1, 3), f, q, R, None, NN.reshape(-1, 3), K))
    return fuse(*gs)


def build(P):
    """长出每一叶：节点、父子、桥、半径、rig。"""
    out = []
    for lobe in P['lobes']:
        N, par = grow(P, lobe)
        tips, dist, heir = tree_info(N, par)
        link = bridges(P, N, par, tips, P['seed'] + 40 + lobe['k'])
        # 搭好桥后再松弛一次，网眼变圆润
        S, w = np.zeros_like(N), np.zeros(len(N))
        for _ in range(3):
            S[:], w[:] = 0, 0
            for i, j, k in ((np.arange(1, len(N)), par[1:], 1.), (link[:, 0], link[:, 1], .5)):
                np.add.at(S, i, N[j] * k); np.add.at(S, j, N[i] * k); np.add.at(w, i, k); np.add.at(w, j, k)
            m = (tips < P['stiff']) & (w > 1) & (np.arange(len(N)) > 5)
            N[m] += .4 * (S[m] / w[m, None] - N[m])
        rad = P['rtip'] * tips ** (1 / P['pipe'])
        z0 = lobe.get('z', 0.)
        far = P['H'] * 1.0
        D = dist + lobe.get('d0', 0.)
        flex = np.clip((D - .10 * far) / (.95 * far), 0, 1)
        phase = np.clip(.5 + .38 * N[:, 0] / (.55 * P['H']) + lobe['k'] * .0, 0, 1)
        X = bowl(P, N, z0)
        out.append(dict(N=N, X=X, n=face_normal(P, N, z0), par=par, tips=tips, dist=D, heir=heir, link=link, r=rad, flex=flex, phase=phase, z0=z0, k=lobe['k']))
    return out


def make_lod(P, parts, kind, rects):
    rng = np.random.default_rng(P['seed'] + 70 + kind)
    gs, thick = [], []
    cut = P['cut'][kind]                                 # 大于此半径的枝走距离场
    for L in parts:
        X, par, r = L['X'], L['par'], L['r']
        rig = np.stack([L['phase'], L['flex'], 0 * r, .35 + .55 * smoothstep(.006, .0015, r)], 1)
        tone = (1 + .10 * noise(X, .12, 21) + .06 * noise(X, .03, 22))[:, None] * mix(np.array(P['old']), np.ones(3), smoothstep(.012, .003, r)[:, None])
        big = r > cut
        paths = tree_paths(par, L['heir'])
        for c in paths:
            m = big[c].copy(); m[0] = True
            k = len(c) if m.all() else int(np.argmin(m))
            if k >= 2 and big[c[1]] if len(c) > 1 else False:
                kk = min(k + 1, len(c))
                rr = r[c[:kk]].copy()
                if par[c[0]] >= 0 or len(c) > 1 and L['tips'][c[0]] > L['tips'][c[1]] * 1.3:
                    rr[0] = min(rr[0], rr[1] * 1.15)
                thick.append(dict(p=X[c[:kk]], r=rr * (1.0 if kind == 0 else 1.0), flex=L['flex'][c[:kk]], ph=L['phase'][c[:kk]]))
        # 细枝：抽稀后逐段成带
        A, B = [], []
        step = P['skip'][kind]
        Y, have = X.copy(), big.copy()                    # 抽稀后每个节点落在哪
        for c in paths:
            m = np.nonzero(~big[c[1:]])[0]
            if not len(m):
                continue
            s = c[m[0]:]
            if kind and (len(s) - 1 < P['drop'][kind] or not have[s[0]]):
                continue
            idx = list(range(0, len(s), step))
            if idx[-1] != len(s) - 1:
                idx.append(len(s) - 1) if (len(s) - 1 - idx[-1]) * 2 >= step or len(idx) == 1 else idx.__setitem__(-1, len(s) - 1)
            for i, j in zip(idx[:-1], idx[1:]):
                A.append(s[i]); B.append(s[j])
                for q in range(i + 1, j):
                    Y[s[q]] = mix(Y[s[i]], X[s[j]], (q - i) / (j - i))
            have[s] = True
        E = L['link']
        if kind == 1:
            E = E[have[E[:, 0]] & have[E[:, 1]]]
            E = E[rng.random(len(E)) < P['keep']]
        X = Y
        A, B = np.array(A + list(E[:, 0]), int), np.array(B + list(E[:, 1]), int)
        nl = len(E)
        f = P['fat'][kind]
        ra, rb = np.minimum(r[A], cut), np.minimum(r[B], cut)
        if nl:                                            # 桥的两端略粗，像长合上去的
            ra[-nl:], rb[-nl:] = P['rtip'] * 1.05, P['rtip'] * 1.05
        rb = rb * np.where(L['heir'][B] < 0, .62, 1.) if not nl else np.r_[rb[:-nl] * np.where(L['heir'][B[:-nl]] < 0, .62, 1.), rb[-nl:]]      # 梢端收细
        ln = np.linalg.norm(X[B] - X[A], axis=1)
        area = ((ra + rb) * ln).sum()
        if kind == 0:
            L['area'] = area
        else:
            f = min(L['area'] / area, f); ra, rb = ra * f, rb * f
        d = unit(X[B] - X[A])
        ext = np.minimum(ra, .003)[:, None] * .5
        wide = lambda q: q * mix(P['wide'], 1.05, smoothstep(P['rtip'] * 1.6, cut * .95, q / f))      # 越接近粗枝越贴合真实直径
        gs.append(ribbons(X[A] - d * ext, X[B] + d * ext * .6, L['n'][A], L['n'][B], wide(ra), wide(rb), rng, P['twist'], rig[A], rig[B], tone[A], tone[B]))
    if thick:
        H = P['H']
        rt = thick[0]['r'][0]
        for k, a in enumerate(np.linspace(0, tau, P['toes'], endpoint=False) + .4):   # 附着盘：低低地往四周摊开
            q = np.array([math.cos(a), 0, math.sin(a) * .8])
            R = rt * rng.uniform(1.8, 2.7)
            thick.append(dict(p=np.array([[0, .040 * H, 0], q * rt * .9 + [0, .010 * H, 0], q * R + [0, -.014 * H, 0], q * R * 1.4 + [0, -.045 * H, 0]]), r=np.array([.75, .95, .62, .35]) * rt, flex=np.zeros(4), ph=np.full(4, .5)))
        thick.append(dict(p=np.array([[0, .045 * H, 0], [0, .004 * H, 0], [0, -.05 * H, 0]]), r=np.array([.9, 1.35, 2.3]) * rt, flex=np.zeros(3), ph=np.full(3, .5)))
        U = Limbs(thick, 1.5)
        g = U.mesh(P['step'] * (1 if kind == 0 else 1.4), -.05 * H, .015)
        g = U.orient(tidy(wrap(decimate(g, P['trunk'][kind]))))
        g.uv = U.uv(g, (.045, .09, .2)[kind], rects['bark'], .5)
        q = U.spread(g, 'ph', 'flex')
        g.rig = np.concatenate([q, 0 * q[:, :1], 0 * q[:, :1] + .25], 1)
        y = smoothstep(.0, .22 * H, np.linalg.norm(g.v, axis=1))[:, None]
        g.tint = mix(np.array(P['foot']), mix(np.array(P['old']), np.ones(3), .45), y) * (1 + .10 * noise(g.v, .05, 25)[:, None])
        gs.append(g)
    return fuse(*gs)


def far_fan(P, parts, rects, budget=290):
    """最远一级：只留最长的一批枝，每枝一两段宽带，总遮挡面积与细级别相当。"""
    rng = np.random.default_rng(P['seed'] + 90)
    gs, L0 = [], parts[0]
    c = tree_paths(L0['par'], L0['heir'])[0]
    c = c[:max(3, int(len(c) * .5))]
    i = np.linspace(0, len(c) - 1, 3).astype(int)
    bx0, by0, bx1, by1 = rects['bark']
    gs.append(pipe(L0['X'][c[i]], np.maximum(L0['r'][c[i]] * 1.2, .007) * [1.6, 1.1, 1], 4, (bx0, by0, bx0 + (bx1 - bx0) * .66, by1), rig=np.stack([L0['phase'][c[i]], L0['flex'][c[i]], 0 * i, 0 * i + .25], 1), tint=np.array(P['old'])))
    for L, lobe in zip(parts, P['lobes']):
        room = (budget - gs[0].tris) * lobe['share']
        paths = [q for q in tree_paths(L['par'], L['heir']) if len(q) > 2]
        ln = np.array([L['dist'][q[-1]] - L['dist'][q[0]] for q in paths])
        A, B, last, n = [], [], [], 0
        for k in np.argsort(-ln):
            q = paths[k]
            seg = 2 if ln[k] > .5 * P['H'] else 1
            if n + seg * 4 - 2 > room:
                break
            n += seg * 4 - 2
            j = np.linspace(0, len(q) - 1, seg + 1).round().astype(int)
            A += list(q[j[:-1]]); B += list(q[j[1:]]); last += [0] * (seg - 1) + [1]
        A, B, last = np.array(A), np.array(B), np.array(last)
        X, r = L['X'], np.maximum(L['r'], P['rtip'] * 1.3) ** .5
        w = L['area'] * P['wide'] * P['fill'] / ((r[A] + r[B] * (1 - last)) * np.linalg.norm(X[B] - X[A], axis=1)).sum()
        rig = np.stack([L['phase'], L['flex'], 0 * r, 0 * r + .8], 1)
        t = np.ones((len(A), 3)) * (.94 + rng.normal(0, .04, (len(A), 1)))
        g = ribbons(X[A], X[B], L['n'][A], L['n'][B], r[A] * w, r[B] * w * (1 - last) + 1e-5, rng, .1, rig[A], rig[B], t, t)
        keep = np.ones(len(g.f), bool)                       # 梢段只留一个三角形
        keep[1::2] = np.tile(last, 2) == 0
        gs.append(tidy(G(g.v, g.f[keep], g.uv[keep], g.rig, None, g.nrm, g.tint)))
    return fuse(*gs)


# ------------------------------------------------------------------ 贴图
def strand(w, h, mw, seed, pal):
    """细枝正视图：圆柱身，两侧和正面都有萼突，水螅体半开半合。宽 mw 毫米。"""
    rng = np.random.default_rng(seed)
    sc = mw / w
    ml = h * sc
    x = (np.arange(w) + .5) / w * 2 - 1
    H = np.repeat((np.sqrt(np.clip(1 - (x * .96) ** 2, 0, 1)) * mw * .42)[None], h, 0)
    base = H.copy()
    lump = pnoise((h, w), 90, seed, 2)
    H = H * (1 + .10 * lump)
    caps, kind, who = [], [], []
    y, n = -1., 0
    while y < ml + 1:
        for side in rng.permutation([-.86, -.42, 0., .42, .86])[:rng.integers(2, 4)]:
            cx, cy = mw / 2 + side * mw * .46 + rng.normal(0, .10), y + rng.uniform(-.5, .5)
            z = math.sqrt(max(1 - side * side, .05)) * mw * .40
            op = rng.random()
            R = rng.uniform(.34, .46)
            caps.append([cx, cy, z - .10, R * 1.15, cx, cy, z + .16, R * .92]); kind.append(0); who.append(n)
            if op < .72:                                   # 展开：八触手
                q = rng.random() * tau
                T = rng.uniform(.62, 1.0) * (1 if op < .5 else .6)
                for k in range(8):
                    a = q + k / 8 * tau
                    e = np.array([math.cos(a), math.sin(a)])
                    p0, p1 = np.array([cx, cy]) + e * .14, np.array([cx, cy]) + e * T + [side * .3, 0]
                    caps.append([*p0, z + .30, .115, *((p0 + p1) / 2), z + .44, .115]); kind.append(1); who.append(n)
                    caps.append([*((p0 + p1) / 2), z + .44, .115, *p1, z + .22, .06]); kind.append(2); who.append(n)
            n += 1
        y += rng.uniform(.75, 1.15)
    I, T, S = splat(H, sc, caps)
    kind, who = np.array(kind), np.array(who)
    hit = I >= 0
    k = np.where(hit, kind[I], -1)
    grain = pnoise((h, w), 7, seed + 2, 2)
    col = mix(rgb(pal['dark']), rgb(pal['body']), np.clip(.62 + .35 * lump + .22 * grain, 0, 1)[..., None])
    col = np.where((k == 0)[..., None], mix(rgb(pal['body']), rgb(pal['calyx']), .75), col)
    col = np.where((k == 1)[..., None], mix(rgb(pal['calyx']), rgb(pal['polyp']), .55), col)
    col = np.where((k == 2)[..., None], rgb(pal['polyp']), col)
    cav = cavity(H - base, sc, (3, 8), False, True)
    edge = np.sqrt(np.clip(1 - (x * .97) ** 2, 0, 1))
    col = col * mix(.62, 1.06, cav)[..., None] * mix(.80, 1., edge)[None, :, None]
    N = relief(ndi.gaussian_filter(H, .8), sc, .62, lim=2.4)
    return np.clip(col, 0, 1), N, np.clip(.62 + .08 * grain, 0, 1)


def bark(px, seed, pal, mm=45., margin=.5):
    """粗枝表皮：细颗粒、纵向浅沟、成行的萼突，水螅体稀疏。"""
    rng = np.random.default_rng(seed)
    n = int(px / (1 + margin))
    sc = mm / n
    rib, grain, lump = pnoise((n, n), 60, seed, 2, 3.5), pnoise((n, n), 6, seed + 1, 2), pnoise((n, n), 110, seed + 2, 2)
    H = rib * .45 + grain * .05 + lump * .35
    base = blur(H, 6, True, True)
    pts = disc(mm, mm, 1.75, seed + 3, True, True, 30)
    caps, kind = [], []
    for p in pts:
        R = rng.uniform(.32, .50)
        i, j = int(p[1] / sc) % n, int(p[0] / sc) % n
        z = base[i, j]
        caps.append([*p, z - .1, R * 1.2, *p, z + .22, R * .9]); kind.append(0)
        if rng.random() < .45:
            q, T = rng.random() * tau, rng.uniform(.5, .85)
            for k in range(8):
                e = np.array([math.cos(q + k / 8 * tau), math.sin(q + k / 8 * tau)])
                caps.append([*(p + e * .12), z + .5, .11, *(p + e * T), z + .38, .06]); kind.append(1)
    I, _, _ = splat(H, sc, caps, True, True)
    k = np.where(I >= 0, np.array(kind)[I], -1)
    col = mix(rgb(pal['dark']), rgb(pal['body']), np.clip(.60 + .5 * rib + .3 * grain + .2 * lump, 0, 1)[..., None])
    col = np.where((k == 0)[..., None], mix(rgb(pal['body']), rgb(pal['calyx']), .5), col)
    col = np.where((k == 1)[..., None], mix(rgb(pal['calyx']), rgb(pal['polyp']), .7), col)
    cav = cavity(H, sc, (3, 9, 20), True, True)
    col = col * mix(.55, 1.06, cav)[..., None]
    N = relief(blur(H, .7, True, True), sc, .8, True, True)
    q = px - n
    ext = lambda a: np.pad(a, ((0, q), (0, q)) + ((0, 0),) * (a.ndim - 2), mode='wrap')
    return ext(np.clip(col, 0, 1)), ext(N), ext(np.clip(.66 + .1 * grain, 0, 1))


def texture(P, parts):
    pal, A, rects = P['pal'], Atlas(1024), {}
    for k in range(6):
        A.put(k * SW, 0, *strand(SW * 3, 3072, P['mw'], P['seed'] * 10 + k, pal), ss=3)
    rects['bark'] = A.put(384, 0, *bark(1280, P['seed'] + 77, pal), ss=2)
    return A.done(1024 if 'n1024' in ARGS else 768), rects


SETS = dict(
    a=dict(seed=12, H=1.1, gap=.0172, stride=1.50, ang=(-96, -80, -50, -20, 15, 45, 78, 96), rad=(.26, .50, .74, .90, .97, .84, .56, .30), hole=.34, radial=.42, span=(.5, 1.9), link=1., tiplink=.92, maxlink=70, stiff=26,
           rtip=.0015, pipe=2.5, dish=.10, twist=.30, wide=1.6, mw=5.2, cut=(.0044, .0058, 1), skip=(1, 4, 9), drop=(0, 3, 9), keep=.3, fat=(1., 2.2, 2.), fill=1.15, trunk=(1150, 300, 0), step=.0032, toes=6,
           lobes=[dict(k=0, root=(0, 0, 0), turn=.04, size=1., stem=.07, share=1.)], old=(.86, .70, .66), foot=(.74, .66, .60),
           pal=dict(body='#f2805e', dark='#c9543c', calyx='#f7a27c', polyp='#ffecd2')),
    b=dict(seed=33, H=1.5, gap=.0262, stride=1.45, ang=(-92, -72, -45, -18, 12, 42, 72, 92), rad=(.18, .42, .70, .93, .98, .80, .50, .20), hole=.30, radial=.55, span=(.5, 1.8), link=.55, tiplink=.5, maxlink=50, stiff=22,
           rtip=.0020, pipe=2.4, dish=.13, twist=.32, wide=1.55, mw=6.5, cut=(.0056, .0074, 1), skip=(1, 4, 9), drop=(0, 3, 9), keep=.3, fat=(1., 2.2, 2.), fill=1.15, trunk=(1200, 300, 0), step=.0040, toes=6,
           lobes=[dict(k=0, root=(0, 0, 0), turn=-.10, size=1., stem=.10, share=.74), dict(k=1, root=(.03, .13, 0), turn=.62, size=.56, stem=.05, share=.26, z=-.085, d0=.13, gap=1.05)], old=(.80, .70, .82), foot=(.70, .64, .70),
           pal=dict(body='#d987c4', dark='#a4569a', calyx='#eaa9d6', polyp='#fff3f6')))


if __name__ == '__main__':
    for key in pick(SETS):
        P = SETS[key]
        t0 = time.time()
        parts = build(P)
        for L in parts:
            print(key, '节点', len(L['N']), '桥', len(L['link']), '梢', int((L['tips'] == 1).sum()), '根半径', round(L['r'].max(), 4), round(time.time() - t0, 1), 's')
        tex, rects = texture(P, parts)
        print('贴图', round(time.time() - t0, 1), 's')
        lods = [make_lod(P, parts, 0, rects), make_lod(P, parts, 1, rects), far_fan(P, parts, rects)]
        print('网格', round(time.time() - t0, 1), 's')
        H = P['H']
        ship('seafan_' + key, lods, tex, reach=.10, gamma=.8, lo=.35, samples=24, soft=.5, rig='plant', length=H,
             views=((12, 4), (60, 12), (10, 8, 3.2, (0, .10 * H, 0)), (20, 6, 7, (.12 * H, .66 * H, .02))), size=640)
