"""鹿角珊瑚丛两种：a 金褐色 0.7 m，b 蓝紫色 1.1 m。枝条按生长规则长出来：分叉、弯向外上方、互相避让。
用法：coral_staghorn.py [a|b] [quick|export]"""
from _hardcoral import *

def radius(s, gen, rt, rm):
    """离梢 s 处的半径：梢细，几厘米内变粗，往下继续缓慢增粗。"""
    r = rt + (rm - rt) * (1 - np.exp(-s / .034))
    return r * [1.12, 1., .92, .84][min(gen, 3)] + .0022 * smoothstep(.10, .32, s)


def branches(br, kind, P, all_=None):
    """kind 0/1/2 对应三级细节。每枝一根管，根端埋在父枝轴线上。"""
    gs = []
    for b in br:
        path, gen, L = b['path'], b['gen'], b['L']
        if kind:                                                # 粗级别是直段，子枝要跟着挪到父枝的直段上
            p0 = path[0]
            if b['par'] >= 0:
                a, L0 = all_[b['par']], all_[b['par']]['L']
                p0 = a['line'][0] + (a['line'][1] - a['line'][0]) * (1 - b['pr'] / L0)
            b['line'] = path = np.array([p0, path[-1]])
        r0 = np.random.default_rng(b['seed'])
        strip, spin, thick = int(r0.integers(0, P['strips'])), r0.random() * tau, r0.uniform(.86, 1.14)
        small = L < P['ring'] * 1.35
        if kind == 0:
            m, n = max(2, int(round(L / P['ring'])) + 1), 6 if gen == 0 else 4 if small else 5
        elif kind == 1:
            m, n = 2, 3
            if gen == 3 and L < P['ring'] * 1.05: continue
        else:
            m, n = 2, 3
        q = np.linspace(0, 1, m)
        if gen and kind == 0 and not small:                     # 根部一圈领子：从父枝里鼓出来
            pr = radius(np.array([b['pr']]), gen - 1, P['rt'], P['rm'])[0]
            c = min(pr * 1.5 / L, .3)
            q = np.r_[0, c, np.linspace(c, 1, m)[1:]]
        pts = resample(path, q)[0]
        s = L * (1 - q)
        rad = radius(s, gen, P['rt'], P['rm']) * thick
        if gen and kind == 0:
            pr = radius(np.array([b['pr']]), gen - 1, P['rt'], P['rm'])[0]
            if small: rad[0] = min(rad[0] * 1.12, pr * .86)
            else: rad[0], rad[1] = pr * .72, min(rad[1] * 1.16, max(pr * .98, rad[1] * .9))
        rad = rad * [1, 1.22, 1.][kind]
        age = smoothstep(.0, P['H'] * .7, pts[:, 1])
        tone = r0.uniform(.88, 1.0) * (.62 + .38 * age)
        tint = tone[:, None] * (1 + r0.normal(0, .03, 3))
        u0 = strip * P['sw'] / 1024 + .0005
        u1 = u0 + P['sw'] / 1024 - .001
        if kind < 2:
            wob = 1 + r0.normal(0, .07, (len(pts), n)) if kind == 0 else None
            tt = np.repeat(tint, n, 0)
            gs.append(limb(pts, rad, n, u0, u1, .998, P['span'], tint=np.concatenate([tt, tt[-1:]]), spin=spin, wob=wob, tiph=1.))
        else:
            ax = pts[-1] - pts[0]
            gs.append(spikes(pts[:1], ax[None], np.array([[math.cos(spin), .1, math.sin(spin)]]), np.array([rad[0] * P['fat']]), np.array([np.linalg.norm(ax) * 1.02]),
                             u0, u1, max(1 - L * .62 / P['span'], .02), 1.02, tint[:1]))
    return gs


def stubs(P, count, n, seed):
    """基部的断枝：死掉、长藻，横七竖八。"""
    rng = np.random.default_rng(seed)
    x0, gs = P['strips'] * P['sw'] / 1024 + .001, []
    for k in range(count):
        a, r = rng.random() * tau, P['W'] * .27 * math.sqrt(rng.random())
        L = rng.uniform(.06, .13) * P['W'] / .7
        el, yw = rng.uniform(-.1, .75), rng.random() * tau
        d = np.array([math.cos(yw) * math.cos(el), math.sin(el), math.sin(yw) * math.cos(el)])
        p = np.array([math.cos(a) * r, .004, math.sin(a) * r])
        pts = np.stack([p - d * L * .35, p + d * L * .2 + rng.normal(0, .004, 3), p + d * L * .65])
        rr = P['rm'] * rng.uniform(.8, 1.1)
        gs.append(limb(pts[[0, 2]] if n < 4 else pts, np.array([1, .95, .8])[[0, 2] if n < 4 else [0, 1, 2]] * rr, n, x0, .9985, rng.uniform(.4, .98), P['span'], tint=.8, spin=yw, tiph=.35, cap0=n > 3))
    return gs


def barbs(br, P, count, seed):
    """枝梢上能摸到的管状杯：斜坡从下往上抬起，口朝外上方。每个三面。"""
    rng = np.random.default_rng(seed)
    w = np.array([min(b['L'], .07) * (.25 + smoothstep(P['H'] * .3, P['H'] * .8, b['path'][-1, 1] + .45 * np.hypot(b['path'][-1, 0], b['path'][-1, 2]))) for b in br])
    pick = rng.choice(len(br), count, p=w / w.sum())
    V, F, U, T = [], [], [], []
    for k in pick:
        b = br[k]; L, path = b['L'], b['path']
        r0 = np.random.default_rng(b['seed']); strip = int(r0.integers(0, P['strips'])); r0.random(); thick = r0.uniform(.86, 1.14)
        si = rng.uniform(.004, min(L * .85, .075))
        p = resample(path, np.array([0, 1 - si / L]))[0][1]
        i = min(int((L - si) / SEG), len(path) - 2)
        t = path[i + 1] - path[i]; t /= np.linalg.norm(t)
        rv = rng.normal(0, 1, 3); rv -= t * (rv @ t); rv /= np.linalg.norm(rv)
        sd = np.cross(t, rv)
        rr = radius(np.array([si]), b['gen'], P['rt'], P['rm'])[0] * thick
        k_ = P['cup'] * rng.uniform(.8, 1.25)
        h = rng.uniform(.75, 1.25) * k_
        o = len(V)
        V += [p + rv * rr * .82 - t * 2.1 * k_, p + rv * rr * .80 + sd * .95 * k_ + t * .4 * k_, p + rv * rr * .80 - sd * .95 * k_ + t * .4 * k_, p + rv * (rr * .95 + h) + t * 1.0 * k_]
        F += [(o, o + 1, o + 3), (o, o + 3, o + 2), (o + 1, o + 2, o + 3)]
        v = float(np.clip(.998 - si / P['span'], .03, .985)); u = strip * P['sw'] / 1024 + rng.uniform(.01, .09)
        e = .008
        U += [((u, v - e), (u + e, v), (u + e / 2, v + e)), ((u, v - e), (u + e / 2, v + e), (u - e, v)), ((u + e, v), (u - e, v), (u + e / 2, v + e))]
        T += [np.array([.95, .95, .95])] * 3 + [np.array([1., 1., 1.])]
    g = Geo(np.array(V), np.array(F), np.array(U)); g.rig[:] = 1; g.rig[:, :3] = np.array(T)
    a, b_, c = (g.v[g.f[:, q]] for q in range(3))
    ctr = np.repeat(np.array(V).reshape(-1, 4, 3).mean(1), 3, 0)
    bad = (np.cross(b_ - a, c - a) * ((a + b_ + c) / 3 - ctr)).sum(1) < 0
    g.f[bad], g.uv[bad] = g.f[bad][:, ::-1], g.uv[bad][:, ::-1]
    return g


def foot(P, n, m, tone=.68):
    """基部：低而不平的一片老骨架，边缘扎进礁石。"""
    R, seed = P['W'] * .20, P['seed']
    a, t = np.arange(n) / n * tau, np.linspace(0, 1, m) ** .8
    rr = R * (1 + .20 * np.sin(2 * a + seed) + .15 * np.sin(3 * a + 2 * seed) + .10 * np.sin(5 * a + 3 * seed))
    p = np.zeros((m, n, 3))
    p[..., 0], p[..., 2] = t[:, None] * rr * np.cos(a), t[:, None] * rr * np.sin(a)
    p[..., 1] = .004 * (1 - t[:, None] ** 2.2) - .035 * t[:, None] ** 2.4
    p[..., 1] += .016 * fbm(p * np.array([1, 0, 1.]), .10, seed, 3) * (1 - .6 * t[:, None] ** 3)
    p[0] = p[0].mean(0)
    g = drop_slivers(grid(p, closed_v=True, flip=True))
    if g.normals()[:, 1].mean() < 0:
        g.f, g.uv = g.f[:, ::-1].copy(), g.uv[:, ::-1].copy()
    g = charts(g, .05, seed, P['span'], (P['strips'] * P['sw'] / 1024 + .002, .02, .998, .98))
    g.rig[:] = 1
    g.rig[:, :3] = tone * (1 + .25 * fbm(g.v, .05, seed + 9, 2)[:, None])
    return g


SETS = dict(
    a=dict(seed=11, W=.70, H=.37, stems=13, gap=.034, fork=(.043, .070), rt=.0027, rm=.0088, ring=.043, strips=7, sw=128, span=.352, mw=48, fat=2.0, cup=.0023, barb=88, base=.40,
           pal=dict(tip='#fbf4e2', pale='#ecd09a', live='#cf9d52', old='#94733f', rimc='#f0d6a4', dead='#544c33')),
    b=dict(seed=59, W=1.10, H=.52, stems=15, gap=.050, fork=(.062, .100), rt=.0034, rm=.0120, ring=.060, strips=7, sw=128, span=.440, mw=58, fat=2.0, cup=.0030, barb=200, base=.40,
           pal=dict(tip='#eceeff', pale='#b9bee6', live='#7f86bd', old='#716c86', rimc='#d3d8f4', dead='#544c3a')))


def texture(P, seed):
    K, A = 2 if QUICK else 3, Atlas(1024)
    sz, rng = P['span'] / .352, np.random.default_rng(seed)
    for s in range(P['strips'] + 1):
        pal, kw = dict(P['pal']), dict(live_end=(150 + 12 * (s % 3)) * sz, old_end=300 * sz, hue=rng.normal(0, .03))
        if s == P['strips']:                                    # 最后一条：死掉的老枝和基座
            pal.update(tip=pal['dead'], pale=pal['dead'], live=pal['dead'], old=pal['dead'], rimc='#8a8262')
            kw = dict(live_end=-60, old_end=1)
        A.put(s * P['sw'], 0, *shrink3(acro_strip(P['sw'] * K, 1024 * K, P['mw'], P['span'] * 1000, seed + s, pal, size=sz ** .85, **kw), K))
    return A.done()


def make(key):
    P = SETS[key]
    br = grow(P['seed'], P['W'], P['H'], P['stems'], P['gap'], P['fork'], base=P['base'])
    print(key, '枝条', len(br), '总长', round(sum(b['L'] for b in br), 2), '各代', np.bincount([b['gen'] for b in br]), '范围', np.concatenate([b['path'] for b in br]).max(0).round(2))
    # 远处一级只留最占轮廓的枝
    w = [b['L'] * (1.6 if b['gen'] < 2 else 1) * (.6 + np.linalg.norm(b['path'][-1])) for b in br]
    far = [br[i] for i in np.argsort(w)[::-1][:94]]
    lods = [join(*branches(br, 0, P), barbs(br, P, P['barb'], 5), *stubs(P, 12, 4, 7), foot(P, 16, 4)),
            join(*branches(br, 1, P, br), *stubs(P, 6, 3, 7), foot(P, 9, 3)),
            join(*branches(far, 2, P, br), foot(P, 7, 2))]
    return P, br, lods


if __name__ == '__main__':
    for key in [k for k in SETS if k in sys.argv] or list(SETS):
        t0 = time.time()
        P, br, lods = make(key)
        check(key, lods)
        tex = texture(P, P['seed'] * 100)
        print('贴图', round(time.time() - t0, 1), 's')
        tint = take_tint(lods, ao_lods(lods, .16, 32), .12)
        print('遮蔽', round(time.time() - t0, 1), 's')
        name = 'coral_staghorn_' + key
        if not QUICK:
            export(name, lods, tex, tint, rig='static', length=round(float(lods[0].v[:, 1].max()), 3), width=P['W'])
        if not NOPREV:
            preview(name, lods[0], tex, tint[0], views=((30, 14), (75, 35), (0, 80), (20, 12, 4.5, (.05, P['H'] * .75, .1))), size=700)
        if 'lod' in sys.argv:
            lodview(name, lods, tint, tex)
