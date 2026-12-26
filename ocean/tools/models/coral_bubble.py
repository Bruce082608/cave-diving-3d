"""气泡珊瑚（Plerogyra sinuosa）宽 0.32 m：矮丘状的骨架上挤满葡萄大小的水泡，珍珠乳白、半透明，表面有细细的经线；
泡与泡之间露出褐绿的软肉和几片锋利的隔板。水泡大小不一，高处的鼓胀，边缘的小而皱。"""
from _lump import *

W, H = .16, .115


def base_fn(p):
    d = sd_ellipsoid(p, (0, .018, 0), (W * .86, H * .74, W * .70))
    d = d + .012 * noise(p, .085, 3) + .004 * noise(p, .03, 4)
    return smax(d, -(p[..., 1] + .020), .01)


def pearl(w, h):
    """一枚泡：u 绕一圈，v 底 → 顶。"""
    u, v = np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h)
    m, f = pnoise((h, w), w * .22, 5, 2), pnoise((h, w), w * .03, 6, 1)
    c = ramp(v + .05 * m, [(0, '#5f6240'), (.22, '#98a07c'), (.50, '#cfd6bd'), (.80, '#eceedd'), (1, '#f6f5e8')])
    vein = np.abs(np.sin(u * tau * 7 + .8 * m + 1.2 * v)) ** 10 * smoothstep(1.0, .75, v)      # 经线
    c = mix(c, rgb('#f7f7ec'), (.45 * vein)[..., None])
    c = mix(c, rgb('#8d9a66'), (.25 * smoothstep(.2, .9, m) * smoothstep(.9, .4, v))[..., None])
    return c * (1 + .04 * f)[..., None], relief(blur(.5 * vein + .15 * f, 1.5), .6, .22), .26


def flesh(n):
    m, f, g = pnoise((n, n), n * .18, 8, 3), pnoise((n, n), n * .05, 9, 2), pnoise((n, n), n * .012, 10, 1)
    c = mix(rgb('#3b3a22'), rgb('#77744a'), np.clip(.45 + .4 * m + .25 * f, 0, 1)[..., None])
    c = mix(c, rgb('#b7b08a'), (.5 * smoothstep(.25, .7, f))[..., None])
    return c * (1 + .08 * g)[..., None], relief(blur(f + .4 * g, 1.2), .6, .4), .6


def ball(nu, nv, rect, pinch=.55):
    """水泡原型：底部收细的鼓泡，+Z 朝外，高 1、最大半径 .5，底在 z=0。"""
    q = np.r_[0, np.linspace(.16, .86, nv - 2), 1] if nv > 3 else np.array([0, .55, 1])
    a = np.arange(nu) / nu * tau
    th = q * math.pi
    r = .5 * np.sin(th) ** .85 * mix(pinch, 1, smoothstep(0, .55, q)); r[0] = .22
    z = .5 - .5 * np.cos(th)
    P = np.stack([r[:, None] * np.cos(a), r[:, None] * np.sin(a), np.broadcast_to(z[:, None], (nv, nu))], -1)
    U = np.stack(np.broadcast_arrays(np.arange(nu + 1)[None] / nu, q[:, None]), -1)
    U = np.array(rect[:2]) + U * (np.array(rect[2:]) - np.array(rect[:2]))
    g = skin(P, U, closed=True)
    if (Geo.normals(g) * (g.v - [0, 0, .5])).sum() < 0:
        g = g.flipped()
    g.nrm = unit((g.v - [0, 0, .5]) * [1, 1, 1.0])
    return tidy(g)


if __name__ == '__main__':
    A = Atlas(512)
    rp = A.put(2, 2, *pearl(720, 480), ss=2)
    rf = A.put(2, 250, *flesh(500), ss=2)
    tex = A.done(512)
    hi = wrap(from_sdf(base_fn, (-.17, -.03, -.15), (.17, .125, .15), .006, 2))
    rng = np.random.default_rng(6)
    up = np.clip(hi.normals()[hi.f].mean(1)[:, 1] * .8 + .5, .0, 1) * (hi.v[hi.f].mean(1)[:, 1] > -.004)
    P, N, _, _, _ = sprinkle(hi, 140, rng, up, .0185)
    y = np.clip(P[:, 1] / (H * .74), 0, 1)
    size = np.interp(y, [0, .35, 1], [.021, .029, .034]) * rng.uniform(.72, 1.22, len(P))
    M = basis(unit(N + [0, .35, 0] + rng.normal(0, .14, N.shape)))
    M = turned(M, rng.random(len(P)) * tau)
    S = np.stack([size * rng.uniform(.88, 1.1, len(P)), size * rng.uniform(.88, 1.1, len(P)), size * rng.uniform(1.0, 1.35, len(P))], 1)
    T = np.clip(rng.uniform(.86, 1.02, (len(P), 1)) * np.array([1, 1, .97]), 0, 1)
    at = P - N * size[:, None] * .22
    lods = []
    for k in range(3):
        b = wrap(decimate(Geo(hi.v, hi.f), [900, 260, 60][k]))
        u = b.v[b.f][..., [0, 2]] / .34 + .5 + b.v[b.f][..., 1:2] * .6
        u = np.clip(u, 0, 1)
        b.uv = np.array(rf[:2]) + u * (np.array(rf[2:]) - np.array(rf[:2]))
        i = np.arange(len(P))[::[1, 2, 7][k]]
        g = ball(*[(8, 6), (5, 4), (4, 3)][k], rp)
        parts = [b, stamp(g, M[i], at[i], S[i] * [1, 1.30, 2.2][k], tint=T[i])]
        if k == 0:          # 泡间探出的隔板
            m = 70
            q, nn, *_ = sprinkle(hi, m, rng, up, .02)
            mm = basis(nn); mm = turned(mm, rng.random(len(q)) * tau)
            fin = G(np.array([[-.5, 0, 0], [.5, 0, 0], [.32, 0, .8], [-.28, 0, 1.], [-.5, .06, 0], [.5, .06, 0], [.32, .06, .8], [-.28, .06, 1.]]), [[0, 1, 2], [0, 2, 3], [5, 4, 7], [5, 7, 6]],
                    np.tile(np.array([[rf[0] + .30, rf[1] + .30], [rf[0] + .33, rf[1] + .30], [rf[0] + .33, rf[1] + .34]]), (4, 1, 1)))
            parts.append(stamp(fin, mm, q - nn * .004, np.stack([rng.uniform(.012, .022, len(q)), np.full(len(q), .01), rng.uniform(.012, .020, len(q))], 1), tint=np.full((len(q), 3), .95)))
        g = tidy(fuse(*parts)); g.rig[:] = 0; g.rig[:, 3] = np.r_[np.zeros(len(b.v)), np.ones(len(parts[1].v)), np.zeros(sum(len(p.v) for p in parts[2:]))][:len(g.v)] if len(g.v) == sum(len(p.v) for p in parts) else 0
        lods.append(g)
    ship('coral_bubble', lods, tex, reach=.045, gamma=.85, lo=.25, samples=32, soft=.35, rig='static', length=.24,
         views=((20, 24), (0, 80), (40, 22, 3.2, (.05, .08, .05)), (110, 8)), size=560)
