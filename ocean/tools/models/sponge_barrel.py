"""巨桶海绵（Xestospongia testudinaria）0.95 m：上宽下窄的厚壁大桶，外壁一道道断续的竖棱像老树根一样粗糙，
口沿参差，里面是光滑发暗的深腔。用法：sponge_barrel.py [look|export] [lod] [tex]"""
from _softlife import *

H = .95
OUT, INN = .36, .20         # 外壁、内壁贴图的周期（米）
PAL = dict(hi='#d69a80', mid='#b97560', low='#8a4e40', pore='#3c1d18')
PALI = dict(hi='#d8b190', mid='#bd9072', low='#93674f', pore='#3a2018')


def shape(nu=440, no=180, nr=10, ni=40):
    """高分辨率的桶：外壁自下而上 → 口沿 → 内壁到底。返回网格与每顶点 (沿程, 部位, 棱高)。"""
    a = np.arange(nu) / nu * tau
    prof = curve([-.08, 0, .12, .45, .72, .90, .95], [.190, .172, .180, .250, .252, .228, .214])
    y = np.linspace(-.075, .905, no)
    A, Y = np.meshgrid(a, y)
    c = np.stack([np.cos(A), np.sin(A)], -1)
    # 竖棱：条数沿高度不变，但会漂移、断开、并拢
    q = np.stack([c[..., 0] * .9, Y * 1.0, c[..., 1] * .9], -1)
    w = 1.15 * noise(q, .75, 3) + .45 * noise(q, .28, 4)
    ph = A / tau * 17 + w * .75 * np.sin(np.pi * .5) 
    f = np.abs((ph % 1) - .5) * 2                               # 0 谷 … 1 棱
    crest = np.clip(f, 0, 1) ** 1.5
    idn = np.floor(ph + .5)
    amp = .60 + .75 * noise(np.stack([np.cos(idn / 17 * tau) * 3, Y / .16, np.sin(idn / 17 * tau) * 3], -1), 1., 7) + .30 * noise(np.stack([np.cos(idn / 17 * tau) * 5, Y / .055, np.sin(idn / 17 * tau) * 5], -1), 1., 8)
    amp = np.clip(amp, .10, 1.35) * mix(.55, 1, smoothstep(-.02, .30, Y)) * mix(1, .75, smoothstep(.78, .92, Y))
    ph2 = A / tau * 43 + 1.6 * noise(q, .20, 11)
    f2 = np.abs((ph2 % 1) - .5) * 2
    p3 = np.stack([c[..., 0] * .26, Y, c[..., 1] * .26], -1)
    fine = .010 * fbm(p3 * [1, .55, 1], .045, 21, 4)
    ridge = .082 * crest * amp + .014 * f2 * (.4 + .6 * crest) + fine
    egg = 1 + .05 * np.sin(2 * A + .8) + .035 * np.sin(3 * A + 2)
    r = prof(Y) * egg + ridge
    lean = np.stack([.030 * np.maximum(Y / H, 0) ** 1.5, 0 * Y, -.018 * (Y / H)], -1)
    out = np.stack([r * c[..., 0], Y + .010 * crest * amp, r * c[..., 1]], -1) + lean
    # 口沿：每道棱在顶上翘起一点，参差不齐
    k = np.linspace(0, 1, nr + 2)[1:-1][:, None]
    top = out[-1:]
    tl = .020 * crest[-1] * amp[-1] + .022 * noise(np.stack([np.cos(a) * 2, 0 * a, np.sin(a) * 2], -1), .55, 31) + .008 * noise(np.stack([np.cos(a) * 2, 0 * a, np.sin(a) * 2], -1), .13, 32)
    ri = .165 * (1 + .06 * np.sin(2 * a + .8) + .05 * np.sin(3 * a + 1)) + .010 * noise(np.stack([np.cos(a), 0 * a, np.sin(a)], -1), .35, 33)
    e = np.stack([np.cos(a), 0 * a, np.sin(a)], -1)
    inner0 = e * ri[:, None] + [0, .885, 0] + lean[-1]
    bump = np.sin(k * np.pi) ** .7
    rim = top * (1 - k[..., None]) + inner0[None] * k[..., None] + (bump * (.030 + tl))[..., None] * np.array([0, 1, 0]) 
    # 内壁
    s = np.linspace(0, 1, ni)[1:]
    yi = mix(.885, .30, s ** .9)
    fr = curve([0, .25, .6, .85, 1], [1, 1.06, .95, .62, .0])(s)
    A2, S2 = np.meshgrid(a, s)
    und = 1 + .05 * noise(np.stack([np.cos(A2) * 1.2, S2 * .5, np.sin(A2) * 1.2], -1), .35, 41) + .02 * np.sin(9 * A2 + 2 * noise(np.stack([np.cos(A2), S2, np.sin(A2)], -1), .5, 42))
    rr = ri * fr[:, None] * und
    ln = np.stack([.030 * (yi / H) ** 1.5, 0 * yi, -.018 * yi / H], -1)[:, None]
    inn = np.stack([rr * np.cos(a), np.broadcast_to(yi[:, None], rr.shape), rr * np.sin(a)], -1) + ln
    P = np.concatenate([out, rim, inn])
    L = np.concatenate([np.zeros((1, nu)), np.cumsum(np.linalg.norm(np.diff(P.mean(1), axis=0), axis=-1))[:, None] * np.ones((1, nu))])
    part = np.concatenate([np.zeros(no), np.linspace(0, 1, nr + 2)[1:-1], np.ones(ni - 1)])[:, None] * np.ones((1, nu))
    cr = np.concatenate([np.clip(ridge / .075, 0, 1), np.full((nr, nu), .75), np.full((ni - 1, nu), .5)])
    g = skin(P, closed=True, rig=np.stack([L / 3, part, cr, 0 * cr], -1))
    if (g.normals()[nu * 80:nu * 81] * g.v[nu * 80:nu * 81] * [1, 0, 1]).sum() < 0:
        g = g.flipped()
    return g, ridge, L[no - 1, 0]


def tone(p, part, cr):
    """大尺度的明暗与色调：沟深棱浅，沟里积泥藻，口沿发白。"""
    n = noise(p, .16, 51)
    dark = mix(np.array([.40, .33, .34]), np.array([1., 1, 1]), smoothstep(.05, .75, cr)[:, None])
    c = dark * (1 + .12 * n[:, None]) * mix(.80, 1., smoothstep(-.05, .35, p[:, 1] / H))[:, None]
    c = mix(c, np.array([1.0, .98, .95]), (smoothstep(.1, .5, part) * smoothstep(1., .6, part))[:, None] * .7)
    gr = smoothstep(.25, .6, noise(p, .11, 61)) * (1 - smoothstep(.3, .8, cr)) * (part < .1)
    c = mix(c, c * np.array([.80, 1.0, .72]), gr[:, None] * .8)
    return np.clip(np.where((part > .62)[:, None], np.array([.92, .90, .90]) * (1 + .10 * n[:, None]), c), 0, 1)


def faraway(A, hi, ridge, tile):
    """最远一级：把整圈外壁的棱沟直接画进一条贴图（多存 15% 接缝）。"""
    no, nu = ridge.shape
    p = hi.v[:no * nu]
    c = tone(p, 0 * p[:, 0], np.clip(ridge.reshape(-1) / .075, 0, 1)).reshape(no, nu, 3)
    c = c * mix(.55, 1.05, cavity(ridge, .004, (4, 12, 26), True))[..., None] * tile
    w, h = 1408, 620
    W = int(w / 1.15)
    fit = lambda q, a, b: cv2.resize(q.astype(np.float32), (a, b), interpolation=cv2.INTER_CUBIC).astype(float)
    c, R = fit(c, W, h), fit(ridge, W, h)
    c = c * (1 + .16 * pnoise((h, W), 14, 5, 3))[..., None]
    gx, gy = (np.roll(R, -1, 1) - np.roll(R, 1, 1)) / (2 * 1.75 / W), np.gradient(R, 1. / h, axis=0)
    N = unit(np.stack([-gx * .8, -gy * .8, np.ones_like(R)], -1))
    ex = lambda q: np.pad(q, ((0, 0), (0, w - W)) + ((0, 0),) * (q.ndim - 2), mode='wrap')
    return A.put(0, 712, ex(np.clip(c, 0, 1)), ex(N), .85, ss=2)


def dress(g, scale, ro, ri, far=None, top=1.):
    """减面后按位置重新展 UV，部位由顶点上带的量判断。"""
    s, part, cr = g.rig[:, 0] * 3, g.rig[:, 1], g.rig[:, 2]
    inner = part[g.f].mean(1) > .62
    uo = cylinder_uv(g, max(1, round(5 / scale)), s, OUT * scale, ro)
    ui = cylinder_uv(g, max(1, round(5 / scale)), s, INN * scale, ri)
    g.uv = np.where(inner[:, None, None], ui, uo)
    g.tint = tone(g.v, part, cr)
    if far is not None:
        u = (np.arctan2(g.v[:, 2], g.v[:, 0]) / tau)[g.f]
        u = u - np.round(u - u[:, :1])
        u = (u - np.floor(u.min(1, keepdims=True))) / 1.15
        q = np.stack([far[0] + (far[2] - far[0]) * np.clip(u, 0, 1), far[1] + (far[3] - far[1]) * np.clip(s[g.f] / top, 0, 1)], -1)
        g.uv = np.where(inner[:, None, None], g.uv, q)
        g.tint = np.where((part > .62)[:, None], g.tint, 1.)
    g.rig = np.zeros((len(g.v), 4))
    return g


def texture():
    A = Atlas(1024)
    ro = A.put(0, 0, *sponge_tile(1408, OUT * 1000, PAL, 3, pore=1.9, dens=.8, rough=1.15, grain=1.), ss=2)
    ri = A.put(712, 0, *sponge_tile(624, INN * 1000, PALI, 9, pore=1.2, dens=.6, rough=.45, holes=17.), ss=2)
    return A, ro, ri


if __name__ == '__main__':
    t0 = time.time()
    A, ro, ri = texture()
    hi, ridge, top = shape()
    far = faraway(A, hi, ridge, A.c[:704, :704].mean((0, 1)))
    tex = A.done(1024)
    print('原型', hi.tris, round(time.time() - t0, 1), 's')
    base = weld(hi)
    lods = []
    for n, sc in ((8900, 1.), (1750, 1.7), (300, 5.)):
        d = decimate(base if n > 3000 else mid_, n)
        mid_ = d.copy()
        lods.append(tidy(dress(wrap(d), sc, ro, ri, far if n < 400 else None, top)))
    print('减面', round(time.time() - t0, 1), 's')
    ship('sponge_barrel', lods, tex, reach=.30, gamma=.9, lo=.10, samples=40, soft=0., rig='static', length=H,
         views=((25, 8), (110, 42), (20, 4, 3.4, (.10, .55, .25)), (40, 35, 3.4, (.10, .92, .18))), size=620)
