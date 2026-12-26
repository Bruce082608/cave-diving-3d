"""开放式潜水艇：8.6 m 玻璃钢船身（panga 型：高翘船头、外飘、平缓 V 底），白身青绿舷带。
吃水 0.45，甲板 y=0.35，舷缘 0.85（尾）到 1.48（头）。双外挂机、尾梯、八瓶气瓶架、驾驶台、不锈钢架遮阳篷。"""
from _hardkit import *

K = Kit(2048)
X0, XB, YD = -3.66, 2.35, .35       # 船尾板、艏甲板起点、甲板高
wu = lambda u: 1 - (1 - u) ** 1.55
XC, YC = 3.80, .41                  # 底、舷在艏柱上的会合点
ys_ = curve([-3.7, -2, 0, 1.5, 2.8, 3.7, 4.3], [.845, .835, .87, .97, 1.16, 1.34, 1.48])
yk_ = curve([-3.7, 1.2, 2.2, 2.9, 3.4, 3.65, 3.80], [-.45, -.45, -.41, -.28, -.04, .18, .41])
yc_ = curve([-3.7, 0, 1.5, 2.4, 3.1, 3.5, 3.80], [-.15, -.14, -.07, .05, .20, .30, .41])
def beam(x):
    a = np.clip((np.asarray(x, float) - .3) / 4.0, 0, 1)
    return 1.262 * (1 - a ** 2.5) ** .70 - .075 * (np.clip(-x, 0, None) / 3.7) ** 2
def cbeam(x):
    a = np.clip((np.asarray(x, float) + .2) / 4.0, 0, 1)
    return 1.05 * (1 - a ** 2.2) ** .95 - .02 * (np.clip(-x, 0, None) / 3.7) ** 2


def sheer(n):
    x = X0 + (4.30 - X0) * wu(np.linspace(0, 1, n))
    C = np.stack([x, ys_(x), beam(x)], 1)
    C[-1, 2] = 0
    u = np.linspace(0, 1, 400); xx = X0 + (4.30 - X0) * wu(u); zz = beam(xx); zz[-1] = 0
    t = np.stack([np.gradient(xx), np.gradient(zz)], 1); t = unit(t)
    i = np.linspace(0, 399, n)
    o = np.stack([-np.interp(i, np.arange(400), t[:, 1]), np.zeros(n), np.interp(i, np.arange(400), t[:, 0])], 1)
    o[-1] = (1, 0, 0)
    return C, unit(o)


_C, _O = sheer(500)
def inner(d, x):
    """舷缘往里 d 米的半宽。"""
    q = _C - _O * d
    ok = q[:, 2] > .002
    q = q[ok]
    return np.interp(x, q[:, 0], q[:, 2], right=0.) if np.all(np.diff(q[:, 0]) > 0) else np.interp(x, np.maximum.accumulate(q[:, 0]), q[:, 2], right=0.)


def _shell():
    u = np.linspace(0, 1, 300); w = wu(u)
    xk, xg = X0 + (XC - X0) * w, X0 + (4.30 - X0) * w
    G = np.stack([xg, ys_(xg), beam(xg)], 1); G[-1, 2] = 0
    C = np.stack([xk, yc_(xk), cbeam(xk)], 1); C[-1, 2] = 0
    v = np.linspace(0, 1, 40)
    flare = np.interp(u, [0, .35, .62, .85, 1], [.016, .014, -.05, -.075, 0])[:, None]
    z = C[:, 2:] + (G[:, 2:] - C[:, 2:]) * v + flare * 4 * v * (1 - v)
    x = C[:, :1] + (G[:, :1] - C[:, :1]) * v + np.interp(u, [.8, 1], [0, .055])[:, None] * 4 * v * (1 - v)
    y = C[:, 1:2] + (G[:, 1:2] - C[:, 1:2]) * v
    from scipy.interpolate import LinearNDInterpolator
    f = LinearNDInterpolator(np.stack([x.ravel(), y.ravel() * 1.5], 1), np.maximum(z, 0).ravel(), fill_value=0.)
    return lambda a, b: f(np.stack(np.broadcast_arrays(np.asarray(a, float), np.asarray(b, float) * 1.5), -1))


skin = _shell()                     # 外壳在 (x,y) 处的半宽


def liner_z(d, x, y):
    """内壁半宽：离舷缘 d，且至少离外壳 4.5 cm。"""
    return np.maximum(np.minimum(inner(d, x), skin(x, y) - .045 - max(d - .115, 0)), 0)


def flip(g):
    g = g.copy(); g.f, g.uv = g.f[:, ::-1].copy(), g.uv[:, ::-1].copy(); return g


def soft(g, w):
    g.rig[:, 3] = w; return g


def bez(pts, n):
    pts = np.asarray(pts, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    return CubicSpline(s, pts)(np.linspace(0, s[-1], n))


VK = {}


class Boat:
    def __init__(self, L):
        self.L, self.parts = L, []

    def q(self, *a):
        return a[self.L]

    def add(self, *g):
        self.parts += [x for x in g if x is not None]

    # -------------------------------------------------------------- 船壳
    def hull(self):
        L = self.L
        n = self.q(42, 21, 9)
        u = np.linspace(0, 1, n); w = wu(u)
        xk, xg = X0 + (XC - X0) * w, X0 + (4.30 - X0) * w
        G = np.stack([xg, ys_(xg), beam(xg)], 1); G[-1, 2] = 0
        C = np.stack([xk, yc_(xk), cbeam(xk)], 1); C[-1, 2] = 0
        Q = np.stack([xk, yk_(xk), np.zeros(n)], 1); Q[-1] = C[-1]
        fade = np.minimum(1, (1 - u) * 9)[:, None]
        v = self.q([0, .03, .048, .08, .22, .40, .56, .584, .600, .80, 1.], [0, .04, .07, .3, .575, .605, 1.], [0, .06, .59, 1.])
        v = np.array(v)
        rail, kn = np.interp(v, [0, .03, .05, .08], [.032, .030, .006, 0]), np.interp(v, [.55, .584, .600, 1], [0, 0, .020, .020])
        flare = np.interp(u, [0, .35, .62, .85, 1], [.016, .014, -.05, -.075, 0])[:, None]
        z = C[:, 2:] + (G[:, 2:] - C[:, 2:]) * v + flare * 4 * v * (1 - v) + (rail + kn) * fade
        x = C[:, :1] + (G[:, :1] - C[:, :1]) * v + np.interp(u, [.8, 1], [0, .055])[:, None] * 4 * v * (1 - v)
        y = C[:, 1:2] + (G[:, 1:2] - C[:, 1:2]) * v - .006 * rail / .03
        P = np.stack([x, y, np.maximum(z, 0)], -1); P[-1, :, 2] = 0
        for nm, sg in (('hull.r', 1), ('hull.l', -1)):
            g = K.panel(P * [1, 1, sg], nm, out=(0, -.1, sg), dens=.92)
            self.add(g)
        lv = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2).mean(0))]
        VK.setdefault('k', float(np.interp(.592, v, lv / lv[-1])))
        # 船底：两道升力条、舭部平条
        v = np.array(self.q([0, .035, .05, .345, .368, .378, .68, .703, .714, 1.], [0, .05, .5, .94, 1.], [0, .5, 1.]))
        st = np.interp(v, [0, .035, .05, .345, .368, .378, .68, .703, .714, 1], [-.022, -.022, 0, 0, -.026, 0, 0, -.026, 0, 0]) if L == 0 else 0 * v
        e = np.array([C[:, 0], C[:, 1] - .006, C[:, 2] + .032 * fade[:, 0]]).T
        P = Q[:, None] + (e - Q)[:, None] * v[None, :, None]
        P[..., 1] += st * fade - .018 * 4 * v * (1 - v) * fade
        P[:, -1] = e
        self.add(sym(K.panel(P, 'bottom', out=(0, -1, 0), dens=.62)))
        # 舷缘：橡胶护舷条 + 玻璃钢压边
        C_, O_ = sheer(n)
        rub = [(.0, -.078), (.024, -.070), (.037, -.045), (.037, -.020), (.022, .002), (.004, .010)]
        cap = [(.004, .010), (-.012, .022), (-.07, .025), (-.125, .021), (-.142, .006), (-.145, -.030), (-.115, -.034)]
        rub, cap = self.q(rub, [rub[i] for i in (0, 2, 3, 5)], [rub[i] for i in (0, 3, 5)]), self.q(cap, [cap[i] for i in (0, 1, 3, 5, 6)], [cap[i] for i in (0, 3, 6)])
        for nm, pr, d in (('rub', rub, .8), ('cap', cap, 1.)):
            P = sweep(C_ + (O_ * .020 * fade if False else 0), O_, pr)
            P[..., 2] = np.maximum(P[..., 2], 0)
            P[-1, :, 2] = 0
            self.add(sym(K.panel(P, nm, out=(0, 0, 1) if nm == 'rub' else (0, 1, 0), dens=d)))
        # 船尾板：右侧留登船口，中间降低装机
        zc, zs = float(cbeam(X0)) + .034, float(beam(X0)) + .022
        half = [(0, -.455), (zc, yc_(X0) - .01), (zs, ys_(X0) + .02)]
        pr = [(0, -.455), half[1], half[2], (1.05, ys_(X0) + .02), (1.05, .43), (.70, .43), (.70, .665), (-.60, .665), (-.72, ys_(X0) + .02), (-zs, ys_(X0) + .02), (-zc, yc_(X0) - .01)]
        self.add(cross(K, pr, X0 - .002, X0 + .11, 'trans', bevel=0, dens=.9))
        for sg in (1, -1):              # 尾角橡胶护块
            self.add(K.box((.17, .115, .075), 'corner', (X0 + .055, ys_(X0) - .030, sg * (zs + .010)), c=self.q(.018, .018, 0), swatch=True))

    def liner(self):
        n = self.q(24, 11, 5)
        x = np.linspace(X0 + .1, XB, n)
        def wall(x, yb, name):
            y0 = ys_(x) - .034
            rows = self.q([(.115, 0), (.105, .02), (.105, .55), (.110, .90), (.128, .975), (.165, 1.)], [(.115, 0), (.105, .6), (.12, .94), (.165, 1)], [(.115, 0), (.165, 1)])
            return np.stack([np.stack([x, y0 + (yb - y0) * t, liner_z(d, x, y0 + (yb - y0) * t)], 1) for d, t in rows], 1)
        self.add(sym(K.panel(wall(x, np.full(n, YD), 'w'), 'liner', out=(0, 0, -1))))
        m = self.q(9, 5, 2)
        z = liner_z(.165, x, np.full(n, YD))
        P = np.stack([np.stack([x, np.full(n, YD), z * t], 1) for t in np.linspace(-1, 1, m)], 1)
        self.add(K.panel(P, 'deck', out=(0, 1, 0), dens=1.12))
        # 艏甲板与舱壁
        n = self.q(15, 8, 4)
        xe = 4.12
        x = XB + (xe - XB) * (1 - (1 - np.linspace(0, 1, n)) ** 1.5)
        yb = .80 + .10 * (x - XB)
        W = wall(x, yb, 'w'); W[-1, :, 2] = 0
        self.add(sym(K.panel(W, 'liner2', out=(0, 0, -1))))
        z = liner_z(.165, x, yb); z[-1] = 0
        m = self.q(7, 5, 2)
        P = np.stack([np.stack([x, yb, z * t], 1) for t in np.linspace(-1, 1, m)], 1)
        self.add(K.panel(P, 'bow', out=(0, 1, 0), dens=1.05))
        zz, zb = (float(np.ravel(liner_z(.105, XB, q))[0]) for q in (.80, YD))
        P = np.stack([np.stack([np.full(2, XB), np.full(2, y), np.array([-q, q])], 1) for y, q in ((YD, zb), (.80, zz))])
        self.add(K.panel(P, 'bulk', out=(-1, 0, 0), dens=1.1))
        if self.L < 2:
            # 压边倒圆、舱口盖、门板、排水口
            self.add(K.box((.03, .035, zz * 2), 'gel', (XB - .012, .79, 0), c=.010, swatch=True))
            hz = [(-.27, -.26), (.27, -.22), (.27, .22), (-.27, .26)]
            g = plan(K, hz, 0, .022, 'hatch', bevel=.007, fillet=.05, nf=self.q(4, 2, 2), dens=1.2, caps=(0, 1))
            self.add(g.moved(rot((0, 0, 1), math.atan(.10)), (3.02, .80 + .10 * (3.02 - XB), 0)))
            for zz_ in (-.42, .42):
                self.add(K.box((.018, .33, .50), 'door', (XB - .008, .575, zz_), c=.006, dens=1.1, skip='+x'))
        if self.L == 0:
            for z_ in (-.20, -.64):
                self.add(K.box((.014, .055, .032), 'steel', (XB - .024, .60, z_ + .0), c=0, swatch=True), K.box((.014, .055, .032), 'steel', (XB - .024, .60, -z_), c=0, swatch=True))
            for z_ in (-.15, .15):
                self.add(K.box((.05, .012, .05), 'steel', (2.755, .866, z_), c=0, swatch=True))
            self.add(K.box((.045, .012, .07), 'black', (3.27, .918, 0), c=.004, swatch=True))

    # -------------------------------------------------------------- 尾部：小平台、梯、长椅
    def stern(self):
        L = self.L
        for sg in (1, -1):
            pr = np.array([(X0 + .0, .62), (X0, 1.13), (-3.93, 1.13), (-4.08, 1.02), (-4.08, .62)]) * [1, sg]
            self.add(plan(K, pr, .115, .165, 'swim', bevel=self.q(.012, .012, 0), fillet=self.q((.0, .0, .08, .08, .05), 0, 0), nf=3, dens=1.1))
            if L == 0:
                for z in (.70, 1.02):
                    self.add(side(K, [(X0, .115), (X0, -.10), (X0 - .03, -.10), (X0 - .32, .10), (X0 - .32, .115)], sg * z - .009, sg * z + .009, 'steel', bevel=.002, swatch=True))
        # 折叠潜水梯：两根扁管，四级宽踏板
        za, zb = .725, 1.005
        n = self.q(8, 5, 3)
        top, bot = np.array([-4.105, .19, 0]), np.array([-4.235, -.98, 0])
        for z in (za, zb):
            self.add(K.tube([[-3.98, .172, z], [-4.08, .185, z], top + [0, 0, z], top * .5 + bot * .5 + [0, 0, z], bot + [0, 0, z]], .0155, n, 'steel', smooth=self.q(9, 4, 2), caps=(.2, .2)))
        for i in range(4):
            c = top + (bot - top) * (.20 + .245 * i)
            c[2] = (za + zb) / 2
            self.add(K.box((.085, .024, zb - za), 'tread', c, rot((0, 0, 1), .0), c=self.q(.007, 0, 0), swatch=True))
            if L == 0:
                self.add(K.tube([c + [0, -.012, -.14], c + [0, -.012, .14]], .012, 5, 'steel'))
        # 登船口扶手
        if L < 2:
            for z in (.665, 1.10):
                y = .67 if z < 1 else .87
                self.add(K.tube(bend([[X0 + .055, y, z], [X0 + .055, y + .40, z], [X0 - .115, y + .40, z], [X0 - .10, .165, z]], .085, self.q(5, 3, 2)), .0145, self.q(7, 4, 3), 'steel'))
        # 艉长椅：玻璃钢箱 + 软垫
        self.add(K.box((.42, .37, 1.62), 'bench', (X0 + .11 + .23, YD + .185, -.20), c=self.q(.02, .02, 0), dens=1., skip='-y'))
        for z, w in ((-.605, .78), (.20, .78)):
            self.add(K.box((.44, .085, w), 'cushion', (X0 + .11 + .235, YD + .41, z), c=self.q(.026, .026, 0), dens=1.1))
        if L == 0:
            for z in (-.60, .20):
                self.add(K.box((.014, .03, .10), 'steel', (X0 + .11 + .445, YD + .30, z), c=0, swatch=True))

    # -------------------------------------------------------------- 外挂机
    def engine(self, z0):
        L = self.L; g = []
        n = self.q(22, 12, 6)
        ys = [.640, .646, .665, .745, .752, .770, .778, .90, 1.02, 1.095, 1.135, 1.155, 1.160]
        hl = [.02, .17, .262, .292, .284, .284, .296, .312, .312, .292, .245, .165, .02]
        hw = [.02, .09, .150, .178, .171, .171, .182, .192, .186, .168, .135, .085, .01]
        cx = [-.36, -.36, -.360, -.360, -.36, -.36, -.360, -.366, -.372, -.372, -.366, -.360, -.36]
        pw = [2.6, 2.8, 3.2, 3.4, 3.4, 3.4, 3.4, 3.3, 3.2, 3.0, 2.8, 2.5, 2.2]
        ln = [0, 0, 0, 0, 0, 0, 0, .03, .06, .09, .11, .12, .12]
        pick = self.q(range(13), (0, 2, 3, 6, 8, 9, 10, 12), (0, 3, 8, 10, 12))
        s = lambda a: np.array(a, float)[list(pick)]
        g.append(K.panel(rings(s(ys), s(cx), s(hl), s(hw), s(pw), n, lean=s(ln)), 'cowl', inside=(-.36, .9, 0), closed=True, dens=1.7))
        # 中段与齿轮箱支柱
        ys = [.655, .55, .40, .22, .0, -.20, -.34, -.345, -.42, -.52]
        cx = [-.345, -.34, -.335, -.335, -.342, -.35, -.355, -.355, -.36, -.36]
        hl = [.20, .165, .135, .120, .115, .118, .13, .15, .135, .125]
        hw = [.115, .100, .082, .068, .056, .046, .042, .036, .032, .030]
        pick = self.q(range(10), (0, 1, 3, 5, 6, 9), (0, 3, 9))
        g.append(K.panel(rings(s(ys), s(cx), s(hl), s(hw), 2.3, self.q(14, 8, 5)), 'leg', inside=(-.345, .1, 0), closed=True, dens=1.2))
        # 防空泡板、溅水板、鱼雷体、尾鳍、桨
        for y, xa, xb, w in ((-.352, -.66, -.17, .115), (-.215, -.56, -.20, .085))[:self.q(2, 1, 1)]:
            t = np.linspace(0, 1, self.q(7, 4, 3))
            r = np.array([(xb + (xa - xb) * q, w * (1 - (1 - q) ** 2.4) ** .6 * (1 - .12 * q)) for q in t])
            pr = np.concatenate([r[1:] * [1, 1], r[::-1][:-1] * [1, -1], [[xb, 0]]])
            g.append(plan(K, pr, y - .006, y + .006, 'eng', bevel=self.q(.003, 0, 0), swatch=True))
        tp = [(.0, 0), (.022, .008), (.044, .05), (.056, .13), (.058, .24), (.052, .36), (.046, .43), (0, .43)]
        tp = self.q(tp, [tp[i] for i in (0, 2, 4, 6, 7)], [tp[i] for i in (0, 3, 6)])
        g.append(K.lathe([(r, h) for r, h in tp], self.q(14, 8, 5), 'eng', axis=(-1, 0, 0), at=(-.16, -.545, 0), swatch=True))
        g.append(side(K, [(-.50, -.58), (-.24, -.58), (-.33, -.70), (-.40, -.765), (-.475, -.765)], -.008, .008, 'eng', bevel=self.q(.005, 0, 0), swatch=True))
        hub = [(.040, 0), (.043, .02), (.040, .085), (.026, .10), (0, .102)]
        g.append(K.lathe(hub if L == 0 else hub[:1] + hub[-1:], self.q(12, 6, 4), 'prop', axis=(-1, 0, 0), at=(-.592, -.545, 0), swatch=True))
        for b in range(3):
            r = np.linspace(.032, .168, self.q(5, 4, 3)); t = np.linspace(-1, 1, self.q(4, 3, 2))
            ch = np.interp(r, [.03, .07, .12, .155, .170], [.030, .060, .078, .060, .022])
            pit = np.arctan2(.40 / tau, r)
            sk = .5 * ((r - .03) / .14) ** 1.6
            a = sk[:, None] + ch[:, None] * t * np.cos(pit)[:, None] / r[:, None]
            x = ch[:, None] * t * np.sin(pit)[:, None] + .012 * (r[:, None] / .17) ** 2
            P = np.stack([-.638 - x, -.545 + r[:, None] * np.cos(a + b * tau / 3), r[:, None] * np.sin(a + b * tau / 3)], -1)
            g.append(two(K.panel(P, 'prop', swatch=True), .004))
        # 夹架、转向管、油电软管
        for z in (-.115, .115):
            pr = [(.055, .70), (-.05, .70), (-.17, .60), (-.17, .34), (-.10, .27), (.0, .27), (.0, .66), (.055, .66)]
            if L < 2:
                g.append(side(K, pr, z - .012, z + .012, 'eng', bevel=self.q(.004, 0, 0), swatch=True))
        if L < 2:
            g.append(K.tube([[-.15, .27, 0], [-.15, .64, 0]], .040, self.q(10, 6, 4), 'eng', caps=(.1, .1)))
            g.append(K.tube([[-.15, .30, -.115], [-.15, .30, .115]], .018, self.q(8, 4, 3), 'steel', caps=(.1, .1)))
            sg = 1 if z0 > 0 else -1
            g.append(K.tube([[-.06, .76, .05 * sg], [.02, .765, .04 * sg], [.085, .74, .0], [.125, .665, -.02 * sg], [.13, .55, -.03 * sg]], .024, self.q(7, 4, 3), 'hose', smooth=self.q(11, 5, 3), tile=.5))
        if L == 0:
            g.append(K.tube([[-.05, .44, 0], [-.14, .42, 0]], .022, 8, 'eng'))
            for z in (-.06, .06):
                g.append(K.tube([[-.03, .32, z], [-.145, .53, z]], [.016, .011], 7, 'steel'))
            g.append(K.box((.055, .035, .05), 'anode', (-.36, -.372, 0), c=.006, swatch=True))
        m = merge(*g)
        return m.moved(t=(X0, 0, z0))

    # -------------------------------------------------------------- 气瓶架
    COL = ['#d9d4c4', '#e0b63a', '#d9d4c4', '#2f8f95', '#e8e6df', '#d9d4c4', '#e0b63a', '#c7cbca']
    def tank(self, i, x, z, sg):
        L = self.L
        pr = [(0, 0), (.090, .0), (.0965, .010), (.0965, .068), (.0915, .074), (.0915, .555), (.0875, .598), (.072, .636), (.048, .661), (.024, .672), (.022, .694)]
        pr = self.q(pr, [pr[k] for k in (1, 3, 5, 7, 8, 10)], [pr[k] for k in (1, 5, 8)])
        t = rgb(self.COL[i]) / rgb('#e8e6df')
        g = [K.lathe(pr, self.q(15, 8, 5), 'tankN' if i in (1, 6) else 'tank', dens=1.55, tint=np.minimum(t, 1))]
        if L < 2:
            g.append(K.box((.036, .052, .036), 'chrome', (0, .716, 0), c=self.q(.006, 0, 0), swatch=True))
        if L == 0:
            g.append(K.lathe([(.022, 0), (.024, .018), (.018, .026), (0, .027)], 7, 'black', axis=(1, 0, 0), at=(.022, .722, 0), swatch=True))
            g.append(K.lathe([(.015, 0), (.013, .010)], 7, 'chrome', axis=(0, 0, -1), at=(0, .722, -.017), swatch=True))
            if i in (0, 3, 5):      # 防尘帽
                g.append(K.lathe([(.017, 0), (.018, .016), (0, .018)], 8, 'capr' if i != 3 else 'capy', axis=(0, 0, -1), at=(0, .722, -.024), swatch=True))
        a = .35 + i * 1.7
        m = merge(*g)
        return m.moved(rot((0, 1, 0), math.pi * (sg < 0) + .5 * math.sin(a * 3)) if sg else None, (x, .402, z * sg))

    def rack(self):
        L = self.L
        xs = -.985 + .235 * np.arange(4)
        for sg in (1, -1):
            for i, x in enumerate(xs):
                self.add(self.tank(i + (4 if sg < 0 else 0), x, .925, sg))
            self.add(K.box((.98, .05, .31), 'rackb', (-.632, YD + .026, sg * .950), c=self.q(.008, 0, 0), dens=1.1, skip='-y'))
            m = self.q(8, 5, 2)
            for y in (.815, .54)[:self.q(2, 1, 1)]:
                pr = [(-1.12, 1.105), (-1.12, .905)]
                if L < 2:
                    for x in xs:
                        a = np.linspace(-math.pi, 0, m)
                        pr += [(x + .099 * math.cos(t), .925 - .099 * math.sin(t) * 1.0) for t in a]
                pr += [(-.145, .905), (-.145, 1.105)]
                pr = np.array(pr) * [1, sg]
                self.add(plan(K, pr, y, y + .028, 'rackt', bevel=self.q(.004, 0, 0), dens=1.1))
            if L < 2:
                for x in (-1.108, -.157):
                    self.add(K.tube([[x, YD + .05, sg * .93], [x, .83, sg * .93]], .0145, self.q(7, 4, 3), 'steel', caps=(0, .3)))
            if L == 0:      # 橡皮绳
                for x in xs:
                    a = np.linspace(-.25, math.pi + .25, 7)
                    self.add(K.tube(np.stack([x + .105 * np.cos(a), .842 + .012 * np.sin(a * 2 + x * 9), sg * (.925 - .104 * np.sin(a))], 1), .0052, 4, 'bungee'))
                    self.add(K.lathe([(.014, 0), (.012, .012), (0, .017)], 5, 'black', at=(x + .1175, .842, sg * .955), swatch=True))

    # -------------------------------------------------------------- 驾驶台
    def console(self):
        L = self.L
        pr = [(.86, YD), (1.46, YD), (1.46, 1.02), (1.37, 1.25), (1.22, 1.33), (1.00, 1.33), (.76, 1.02), (.76, .95), (.86, .86)]
        fl = self.q((0, 0, .06, .06, .05, .03, .03, .02, .03), 0, 0)
        self.add(side(K, pr if L < 2 else [pr[i] for i in (0, 1, 2, 4, 5, 6, 8)], -.42, .42, 'cons', bevel=self.q(.022, .02, 0), fillet=fl, nf=4 if L == 0 else 3, dens=1.25))
        d0, d1 = np.array([.76, 1.02, 0]), np.array([1.00, 1.33, 0])
        up = unit(d1 - d0); nm = np.array([-up[1], up[0], 0]); ln = np.linalg.norm(d1 - d0)
        M = np.stack([up, nm, np.array([0, 0, 1.])], 1)        # 局部：x 沿坡向上、y 法线、z 右
        if np.linalg.det(M) < 0:
            M[:, 2] *= -1
        o = d0
        at = lambda a, h, z: o + up * a + nm * h + np.array([0, 0, z])
        P = np.stack([np.stack([at(a, .007, z) for z in (-.375, .375)]) for a in (.025, ln - .030)])
        self.add(K.panel(P, 'dash', out=nm, dens=self.q(3.2, 3.2, 3.2)))
        if L < 2:
            for a, s_ in ((.025, -1), (ln - .030, 1)):      # 面板四边
                self.add(K.box((.010, .012, .76), 'black', at(a, .003, 0), M, c=self.q(.003, 0, 0), swatch=True))
            self.add(K.box((.21, .028, .29), 'black', at(.205, .018, .185), M, c=self.q(.010, 0, 0), swatch=True))
            P = np.stack([np.stack([at(.205 + a, .0335, .185 + z) for z in (-.128, .128)]) for a in (-.088, .088)])
            self.add(K.panel(P, 'plot', out=nm, dens=3.2))
        # 方向盘
        c, ax = at(.075, .105, -.12), nm
        self.add(torus(K, c, .185, .0145, self.q(26, 13, 6), self.q(7, 5, 3), 'wheel', axis=ax, swatch=True))
        e1 = up; e2 = np.array([0, 0, 1.])
        if L < 2:
            for k in range(3):
                a = tau / 3 * k + .52
                d = e1 * math.cos(a) + e2 * math.sin(a)
                self.add(K.tube([c - ax * .035 + d * .03, c - ax * .030 + d * .08, c - ax * .004 + d * .182], [[.013, .006], [.012, .005], [.009, .005]], self.q(6, 4, 3), 'steel', up=ax))
            self.add(K.lathe([(.040, 0), (.044, .012), (.036, .030), (0, .036)], self.q(14, 7, 4), 'black', axis=ax, at=c - ax * .050, swatch=True))
            self.add(K.tube([c - ax * .10, c - ax * .04], .022, self.q(9, 5, 3), 'black'))
        # 双联油门
        if L < 2:
            b = np.array([1.05, 1.33, .30])
            self.add(K.box((.12, .05, .085), 'black', b + [0, .022, 0], c=self.q(.012, 0, 0), swatch=True))
            for z in (-.020, .020):
                self.add(K.tube([b + [.0, .04, z], b + [-.030, .115, z], b + [-.055, .175, z]], .0065, self.q(6, 4, 3), 'steel'))
                self.add(K.tube([b + [-.053, .160, z], b + [-.073, .215, z]], [.012, .0145], self.q(8, 4, 3), 'black', caps=(.3, .5)))
        if L == 0:
            # 罗经、对讲机话筒、扶手
            b = np.array([1.13, 1.33, -.12])
            self.add(K.lathe([(.060, 0), (.058, .022), (.050, .030), (.046, .050), (.030, .070), (0, .078)], 16, 'comp', at=b, dens=1.6))
            self.add(K.box((.05, .075, .028), 'black', (.862, .74, .27), c=.008, swatch=True))
            s = np.linspace(0, 1, 40); a = s * tau * 7
            self.add(K.tube(np.stack([.846 - .012 * np.cos(a), .70 - .16 * np.sin(s * math.pi) - .0 * s, .27 + .10 * s + .012 * np.sin(a)], 1), .0035, 3, 'black'))
        for sg in (1, -1):
            if L < 2:
                self.add(K.tube(bend([[.815, 1.10, sg * .418], [.79, 1.115, sg * .470], [.955, 1.385, sg * .470], [1.33, 1.385, sg * .470], [1.40, 1.15, sg * .470], [1.40, 1.14, sg * .418]], (0, .03, .07, .08, .03, 0), self.q(4, 2, 2)), .0125, self.q(6, 3, 3), 'steel'))
        # 风挡：烟色有机玻璃，弧面后倾
        bp = np.array([(1.00, -.395), (1.18, -.395), (1.29, -.34), (1.335, -.18), (1.345, 0), (1.335, .18), (1.29, .34), (1.18, .395), (1.00, .395)])
        q = bez(bp, self.q(22, 9, 5))
        h = np.linspace(0, 1, self.q(4, 2, 2))
        hh = np.interp(q[:, 0], [1.0, 1.12, 1.33], [.05, .23, .36])
        P = np.stack([np.stack([q[:, 0] - .13 * t * (q[:, 0] - .75) / .6, 1.318 + hh * t + (-.075 * np.clip((q[:, 0] - 1.22) / .12, 0, 1)) * (1 - t), q[:, 1] * (1 - .10 * t)], 1) for t in h], 1)
        self.add(soft(two(K.panel(P, 'shield', dens=.8), .006), .45))
        if L < 2:
            self.add(K.tube(P[:, -1], .0075, self.q(6, 3, 3), 'steel', caps=(.5, .5)))
        # 前座与冰箱座
        self.add(K.box((.40, .37, .72), 'fseat', (1.66, YD + .185, 0), c=self.q(.02, .02, 0), dens=1., skip='-y'))
        self.add(K.box((.42, .085, .74), 'cushion2', (1.67, YD + .41, 0), c=self.q(.026, .026, 0), dens=1.1))
        self.add(K.box((.37, .33, .66), 'cool', (-.23, YD + .185, 0), c=self.q(.018, .018, 0), dens=1.2, skip='-y'))
        self.add(K.box((.395, .075, .685), 'lid', (-.23, YD + .385, 0), c=self.q(.016, .016, 0), dens=1.2))
        if L == 0:
            for z in (-.18, .18):
                self.add(K.box((.012, .07, .035), 'black', (-.23 + .197, YD + .335, z), c=.004, swatch=True), K.box((.012, .07, .035), 'black', (-.23 - .197, YD + .335, z), c=.004, swatch=True))
            for sg in (1, -1):
                self.add(K.tube([[-.33, YD + .25, sg * .335], [-.33, YD + .24, sg * .365], [-.23, YD + .20, sg * .372], [-.13, YD + .24, sg * .365], [-.13, YD + .25, sg * .335]], .008, 5, 'rope', smooth=9, tile=.25))

    # -------------------------------------------------------------- 遮阳篷
    @staticmethod
    def roof(x, z):
        s = np.abs(z) / 1.13
        return 2.300 + .135 * (1 - s ** 2.6) - .012 * np.abs(np.sin((x + 1.8) / 1.79 * math.pi)) * (1 - s ** 4)

    def canopy(self):
        L = self.L
        n = self.q(15, 7, 3); m = self.q(13, 7, 5)
        x = np.linspace(-1.98, 1.90, n)
        z = np.linspace(-1, 1, m); z = np.sign(z) * np.abs(z) ** .85 * 1.13
        P = np.stack([np.broadcast_to(x[:, None], (n, m)), self.roof(x[:, None], z[None]), np.broadcast_to(z, (n, m))], -1)
        rng = np.random.default_rng(4)
        val = np.zeros((n, 2, 3)); val[:, :, 0] = x[:, None]
        def edge(d, sg):
            return np.stack([x, self.roof(x, np.full(n, 1.13)) - d + (.006 * np.sin(x * 9 + sg) if L == 0 else 0) * (d > .05), np.full(n, sg * (1.145 if d > .05 else 1.142)) + (.004 * np.sin(x * 7 + sg) if L == 0 else 0)], 1)
        rows = [edge(.105, -1), edge(.012, -1)] if L < 2 else [edge(.105, -1)]
        P = np.concatenate([np.stack(rows, 1), P, np.stack([q * [1, 1, 1] for q in ([edge(.012, 1), edge(.105, 1)] if L < 2 else [edge(.105, 1)])], 1)], 1)
        # 前后檐往下包
        def lip(row, sx):
            a = P[row] + [sx * .008, -.012, 0]; b = P[row] + [sx * .006, -.060, 0]
            w = np.minimum(1, (1.13 - np.abs(P[row][:, 2])).clip(0) * 20)[:, None]
            return a * w + P[row] * (1 - w), b * w + P[row] * (1 - w)
        a0, b0 = lip(0, -1); a1, b1 = lip(-1, 1)
        P = np.concatenate([[b0, a0], P, [a1, b1]]) if L == 0 else P
        self.add(soft(K.panel(P, 'can.t', out=(0, 1, 0), dens=.72), .55))
        n_ = P + [0, -.007, 0]; n_[..., 2] *= .994
        if L == 0:
            n_[:2, :, 0] += .010; n_[-2:, :, 0] -= .010
        self.add(soft(K.panel(n_, 'can.b', out=(0, -1, 0), dens=.72), .55))
        # 不锈钢架
        r = .0165
        for x_, lean in ((-1.80, -.0), (-.01, 0), (1.72, .0))[:3]:
            y0 = float(ys_(x_)) + .024; z0 = float(beam(x_)) - .070
            zz = np.array(self.q([.95, .72, .48, .24, 0], [.95, .5, 0], [.95, 0]))
            top = [(self.roof(x_, z) - .024, z) for z in zz]
            half = [(y0, z0), (2.235, 1.150)] + top
            pts = [[x_, y, z] for y, z in half] + [[x_, y, -z] for y, z in half[-2::-1]]
            rr = np.zeros(len(pts)); rr[[1, -2]] = .13 if L < 2 else 0
            self.add(K.tube(bend(pts, rr, self.q(5, 3, 2)), r, self.q(7, 5, 3), 'steel'))
            if L == 0:
                for sg in (1, -1):
                    self.add(K.lathe([(.040, 0), (.038, .007), (.021, .012)], 9, 'steel', at=(x_, y0 - .004, sg * z0), swatch=True))
        for sg in (1, -1):
            self.add(K.tube([[-1.80, 2.205, sg * 1.128], [-.01, 2.205, sg * 1.128], [1.72, 2.205, sg * 1.128]], .0135, self.q(7, 4, 3), 'steel', caps=(.3, .3)))
            if L < 2:       # 齐腰扶手与斜撑
                lz = lambda x_, y: sg * np.interp(y, [float(ys_(x_)) + .024, 2.235], [float(beam(x_)) - .070, 1.150])
                self.add(K.tube([[-.01, 1.545, lz(-.01, 1.545)], [1.72, 1.545, lz(1.72, 1.545)]], .0135, self.q(7, 4, 3), 'steel'))
                self.add(K.tube([[-1.80, 1.72, lz(-1.8, 1.72)], [-1.30, 2.205, sg * 1.128]], .011, self.q(5, 3, 3), 'steel'))
                self.add(K.tube([[1.72, 1.72, lz(1.72, 1.72)], [1.24, 2.205, sg * 1.128]], .011, self.q(5, 3, 3), 'steel'))
        if L == 0:
            for x_ in (-.9, .85):
                self.add(K.tube([[x_, 2.205, 1.128], [x_, 2.29, .98], [x_, 2.365, .5], [x_, 2.388, 0], [x_, 2.365, -.5], [x_, 2.29, -.98], [x_, 2.205, -1.128]], .011, 5, 'steel', smooth=11))
        # 天线与环照灯
        self.add(K.tube([[-1.74, 2.36, .62], [-1.80, 2.9, .64], [-1.90, 3.62, .67]], [.0085, .006, .003], self.q(6, 4, 3), 'white', caps=(0, .5)))
        if L < 2:
            self.add(K.lathe([(.026, 0), (.026, .05), (.012, .075), (.010, .10)], self.q(10, 5, 3), 'black', at=(-1.738, 2.345, .62), swatch=True))
            self.add(K.lathe([(.022, 0), (.014, .012), (.012, .16), (.026, .165), (.022, .176), (.024, .22), (.020, .240), (0, .244)], self.q(9, 4, 3), 'lamp', at=(-1.70, 2.405, 0), dens=1.6))

    # -------------------------------------------------------------- 零件
    def cleat(self, x, y, z, yaw=0., s=1.):
        if self.L == 2:
            return None
        n = self.q(6, 3, 3)
        g = [K.tube([[-.115, .052, 0], [-.055, .044, 0], [0, .042, 0], [.055, .044, 0], [.115, .052, 0]], [.0065, .0105, .0125, .0105, .0065], n, 'steel', caps=(.6, .6))]
        if self.L == 0:
            for q in (-.034, .034):
                g.append(K.tube([[q, 0, 0], [q * .9, .042, 0]], [.0165, .010], 5, 'steel'))
            g.append(K.box((.12, .006, .042), 'steel', (0, .002, 0), c=0, swatch=True))
        return merge(*g).moved(rot((0, 1, 0), yaw), (x, y, z), s)

    def fender(self, x, sg, y=.40):
        L = self.L
        z = float(beam(x)) + .040 + .082 + .012
        pr = [(0, -.33), (.022, -.325), (.028, -.295), (.050, -.270), (.075, -.243), (.084, -.200), (.084, .200), (.075, .243), (.050, .270), (.028, .295), (.022, .325), (0, .33)]
        pr = self.q(pr, [pr[i] for i in (0, 3, 5, 6, 8, 11)], [pr[i] for i in (3, 5, 6, 8)])
        g = [K.lathe(pr, self.q(12, 7, 4), 'fender', at=(x, y, sg * z), axis=unit([.02, 1, -.03 * sg]), dens=1.4)]
        if L < 2:
            yg = float(ys_(x)) + .032
            zg = float(beam(x))
            g.append(K.tube([[x, y + .315, sg * z], [x + .004, y + .42, sg * (z - .02)], [x + .010, yg - .020, sg * (zg + .046)], [x + .014, yg, sg * (zg + .008)], [x + .02, yg - .002, sg * (zg - .07)], [x + .02, yg + .025, sg * (zg - .10)]], .0065, self.q(4, 3, 3), 'rope', smooth=self.q(13, 6, 3), tile=.25))
            g.append(self.cleat(x + .02, yg - .006, sg * (zg - .075), .0, .8))
        return merge(*g)

    def bits(self):
        L = self.L
        for x in (-2.35, .72):
            for sg in (1, -1):
                self.add(self.fender(x, sg, .40 if x < 0 else .43))
        for sg in (1, -1):
            for x in (-3.30, 2.55):
                C = float(beam(x))
                dz = (float(beam(x + .1)) - float(beam(x - .1))) / .2
                self.add(self.cleat(x, float(ys_(x)) + .020, sg * (C - .075), -math.atan(dz) * sg))
        # 艏栏
        n = self.q(17, 8, 4)
        x = np.linspace(2.02, 4.16, 24)
        z = np.array([inner(.07, q) for q in x])
        h = np.interp(x, [2.02, 2.16, 2.40, 3.2, 4.16], [.0, .17, .27, .31, .33])
        rail = np.stack([x, ys_(x) + .022 + h, z], 1)
        rail = np.concatenate([rail[z > .02], [[4.20, float(ys_(4.2)) + .355, 0]]])
        full = np.concatenate([rail, rail[-2::-1] * [1, 1, -1]])
        self.add(K.tube(full, .0145, self.q(7, 4, 3), 'steel', smooth=n * 2 - 1))
        for sg in (1, -1):
            for xx in (2.62, 3.22, 3.78)[:self.q(3, 3, 0)]:
                zz = float(inner(.07, xx)); yy = float(ys_(xx)) + .022
                self.add(K.tube([[xx + .03, yy, sg * zz], [xx, yy + float(np.interp(xx, x, h)), sg * zz]], .0125, self.q(7, 4, 3), 'steel'))
                if L == 0:
                    self.add(K.lathe([(.032, 0), (.017, .010)], 8, 'steel', at=(xx + .03, yy - .002, sg * zz), swatch=True))
        # 锚与导轮
        b = np.array([4.17, 1.478, 0])
        for z in (-.045, .045)[:self.q(2, 2, 0)]:
            self.add(side(K, [(-.24, .0), (.17, .012), (.20, .035), (.18, .062), (.10, .055), (-.24, .022)], z - .004, z + .004, 'steel', bevel=0, swatch=True, t=b))
        if L < 2:
            self.add(K.tube([b + [.155, .036, -.045], b + [.155, .036, .045]], [.022, .022], self.q(9, 5, 3), 'black', caps=(.1, .1)))
            sh = np.array([[-.42, .035, 0], [-.10, .062, 0], [.16, .068, 0], [.25, .035, 0], [.285, -.05, 0]])
            self.add(K.tube(b + sh, np.array([[.008, .017], [.009, .020], [.010, .024], [.011, .026], [.012, .024]]), self.q(6, 4, 3), 'galv', smooth=self.q(10, 5, 3), caps=(.3, .3), up=(0, 1, .0)))
            # 犁形锚爪
            nu, nv = self.q(7, 4, 3), self.q(7, 5, 3)
            u, v = np.linspace(0, 1, nu)[:, None], np.linspace(-1, 1, nv)[None]
            w = np.interp(u, [0, .35, 1], [.125, .105, .006])
            P = np.stack([.300 - .30 * u + .030 * np.abs(v) * (1 - u), -.055 - .075 * np.sin(u * 1.7) + .050 * np.abs(v) ** 1.4 * (1 - .8 * u), v * w], -1)
            self.add(two(K.panel(b + P, 'galv', swatch=True), .009))
        if L == 0:      # 锚链搭回艏甲板
            p = bez([b + [-.40, .030, 0], b + [-.47, -.005, .01], b + [-.52, -.20, .02], b + [-.56, -.46, .04], b + [-.62, -.515, .10]], 60)
            s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
            for i in range(int(s[-1] / .036)):
                c = np.array([np.interp(.018 + i * .036, s, p[:, k]) for k in range(3)]); d = unit(np.array([np.interp(.026 + i * .036, s, p[:, k]) for k in range(3)]) - c)
                a = np.arange(6) / 6 * tau
                e = unit(np.cross(d, [0, 0, 1.])); e = e if i % 2 else np.cross(d, e)
                q = c + np.cos(a)[:, None] * d * .021 + np.sin(a)[:, None] * e * .0125
                self.add(K.tube(np.concatenate([q, q[:1]]), .0042, 3, 'galv'))
        # 艏眼环
        if L == 0:
            self.add(K.tube([[4.03, .86, 0], [4.10, .875, 0], [4.125, .905, 0], [4.10, .935, 0], [4.05, .945, 0]], .008, 6, 'steel', smooth=9))
        # 缆绳盘在艏甲板，一头系在缆桩
        if L < 2:
            tn, k = 5.0, self.q(84, 24, 8)
            a = np.linspace(0, tn * tau, k)
            r = .075 + .021 * a / tau
            c = np.array([3.50, 0, -.10]); fl = lambda x: .80 + .10 * (x - XB)
            xx, zz = c[0] + r * np.cos(a), c[2] + r * np.sin(a)
            P = np.stack([xx, fl(xx) + .0105, zz], 1)
            lay = rot((0, 0, 1), 0)
            self.add(K.tube(P, .0098, self.q(4, 3, 3), 'rope', tile=.25, caps=(.5, 0)))
            e = P[-1]
            z_c = float(beam(2.55)) - .075; yc = float(ys_(2.55)) + .062
            end = [e, e + [-.05, .0, .07], [3.30, fl(3.30) + .012, .26], [3.02, fl(3.02) + .034, .38], [2.86, fl(2.86) + .018, .60], [2.74, 1.02, z_c - .17], [2.66, float(ys_(2.66)) + .034, z_c - .055], [2.585, yc - .02, z_c + .012], [2.55, yc - .008, z_c - .012], [2.50, yc - .02, z_c + .010]]
            self.add(K.tube(end, .0098, self.q(5, 3, 3), 'rope', smooth=self.q(36, 12, 5), tile=.25))
        # 救生圈
        c = np.array([.93, 1.205, -1.222])
        self.add(torus(K, c, .285, .052, self.q(26, 13, 6), self.q(8, 5, 3), 'ring', axis=(0, .06, 1), dens=1.3))
        if L == 0:
            a = np.linspace(0, tau, 41); rr = .340 + .022 * np.abs(np.sin(a * 2)) ** .8 * 1.
            self.add(K.tube(np.stack([c[0] + rr * np.sin(a), c[1] + rr * np.cos(a) - .012 * np.abs(np.sin(a * 2)), c[2] - .012 + 0 * a], 1), .0052, 3, 'rope', tile=.25))
            self.add(K.tube([[c[0] - .02, 1.565, -1.182], [c[0] - .025, 1.55, -1.215], [c[0] - .01, 1.44, -1.232], [c[0] + .015, 1.44, -1.20], [c[0] + .02, 1.55, -1.165], [c[0] + .0, 1.566, -1.18]], .006, 5, 'rope', smooth=14, tile=.25))
        # 旗杆与潜水旗
        p0 = np.array([-3.40, float(ys_(-3.4)) + .02, -(float(beam(-3.4)) - .070)]); d = unit([-.13, 1, -.03])
        self.add(K.tube([p0, p0 + d * .8, p0 + d * 1.62], [.0125, .0115, .010], self.q(7, 4, 3), 'white', caps=(0, .8)))
        if L == 0:
            self.add(K.lathe([(.034, 0), (.034, .006), (.022, .014), (.021, .10), (.013, .102)], 10, 'steel', axis=d, at=p0 - d * .004, swatch=True))
        nu, nv = self.q(14, 8, 4), self.q(6, 3, 2)
        u, v = np.linspace(0, 1, nu)[:, None], np.linspace(0, 1, nv)[None]
        wv = .055 * np.sin(u * 7.2 - .6 + v * .7) * u ** .8
        P = np.stack([np.repeat(-.012 - .56 * u + .02 * np.sin(u * 7) * u, nv, 1), .42 * v - .085 * u ** 1.6 * (1 - .25 * v) + .012 * np.sin(u * 9 + 2 * v) * u, wv - .10 * u], -1)
        base = p0 + d * 1.17
        self.add(soft(two(K.panel(base + P + d * (0 * u[..., None]), 'flag', dens=1.3), .003), .7))
        # 蓝色装备桶与脚蹼
        c = np.array([-2.18, YD, -.72])
        rr = lambda y, l, w: rings(y, 0, l, w, 6, self.q(28, 14, 8))
        o = K.panel(rr([.0, .004, .27, .275, .285, .300, .312, .314], [.24, .262, .288, .288, .310, .310, .306, .296], [.15, .172, .196, .196, .218, .218, .214, .204]) if L == 0 else rr([0, .29, .312], [.262, .292, .304], [.172, .20, .212]), 'tub', inside=(0, .15, 0), closed=True)
        i_ = flip(K.panel(rr([.022, .024, .300, .314], [.02, .254, .282, .296], [.02, .164, .190, .204]) if L < 2 else rr([.20, .312], [.03, .304], [.02, .212]), 'tubi', inside=(0, .5, 0), closed=True))
        self.add(merge(o, i_).moved(rot((0, 1, 0), .12), c))
        if L < 2:
            for k, (dx, dz, yaw, tilt, col) in enumerate(((-.10, .02, .3, .20, '#2b2d2f'), (-.02, -.05, .5, .10, '#2b2d2f'), (.10, .04, -.5, -.16, '#1f8d96'), (.16, -.03, -.3, -.26, '#1f8d96'))):
                self.add(self.fin(col).moved(rot((0, 1, 0), yaw) @ rot((0, 0, 1), tilt), c + [dx, .03, dz]))

    def fin(self, col):
        """竖插在桶里的脚蹼：鞋套朝下、蹼面朝上。"""
        L = self.L
        n = self.q(5, 3, 3)
        y = np.linspace(.16, .60, n)
        w = np.interp(y, [.16, .30, .55, .60], [.055, .085, .105, .100])
        t = np.linspace(-1, 1, self.q(7, 3, 3))
        P = np.stack([.05 * ((y[:, None] - .16) / .44) ** 2 + .010 * np.cos(t * 3 * math.pi)[None] * (L == 0) + 0 * t[None], y[:, None] + .022 * np.cos(t * math.pi * 1.0)[None] * (y[:, None] > .59), w[:, None] * t[None]], -1)
        g = [two(K.panel(P, 'finb', dens=1.4, tint=rgb(col) / rgb('#e8e6df')), .007)]
        for s in (-1, 1)[:self.q(2, 0, 0)]:
            g.append(K.tube(np.stack([.05 * ((y - .16) / .44) ** 2, y, s * w], 1), np.interp(y, [.16, .6], [.013, .006]), 5, 'black', caps=(.5, .5)))
        g.append(K.panel(rings([.0, .06, .13, .20, .245], .0, [.052, .050, .042, .030, .012], [.052, .055, .055, .058, .060], 2.4, self.q(10, 6, 4)), 'black', inside=(0, .12, 0), closed=True, swatch=True))
        return merge(*g)

    def build(self):
        self.hull(); self.liner(); self.stern()
        self.add(self.engine(.345), self.engine(-.345))
        self.rack(); self.console(); self.canopy(); self.bits()
        g = merge(*self.parts)
        g.mat = g.mat.astype(int)
        return drop(g)



# ====================================================================== 上色
WHITE, TEAL, NAVY = '#e4e2da', '#1b7b85', '#1c3440'
SCUP = (-2.75, -1.25, .35)          # 排水孔的 x


def grime(p, k=1., seed=0):
    """通用旧化：大片发黄、小片污渍、缝隙积灰。"""
    a, b = p.noise(.55, seed), p.noise(.09, seed + 1)
    p.over('#b9ad8e', k * .16 * smoothstep(-.1, .9, a))
    p.over('#7d7563', k * .22 * smoothstep(.45, 1.1, b + .4 * a))
    p.over('#5f5a4c', k * .55 * smoothstep(.62, .15, p.ao))
    p.r = p.r + .10 * k * smoothstep(-.2, .8, a)


def gelcoat(p, col=WHITE, k=1., seed=0):
    p.fill(col, .30)
    p.over('#f2f1ec', .25 * smoothstep(-.2, .9, p.noise(1.3, seed + 5)))
    p.r += .08 * p.noise(.3, seed + 3)
    grime(p, k, seed)
    p.h = p.h + .00012 * p.noise(.16, seed + 6)


def drip(p, seed, wave=.035, long=11):
    """竖直流痕 0..1。"""
    return smoothstep(.25, 1.0, p.noise(wave, seed, (1, long)))


def scratch(p, seed, k=1., wave=.012, long=26):
    m = smoothstep(.72, 1.0, p.noise(wave, seed, (long, 1))) * smoothstep(.1, .6, p.noise(.35, seed + 2))
    p.over('#b8b6ae', .55 * k * m); p.h = p.h - .0002 * m
    return m


def paints(PT):
    on = PT.on

    @on('hull.r', 'hull.l')
    def hull(p):
        x, y = p.P[:, 0], p.P[:, 1]
        s = x if p.name.endswith('r') else -x
        d = ys_(x) - y                          # 离舷缘
        gelcoat(p, WHITE, .8, 1)
        t = smoothstep(VK['k'] - .004, VK['k'] + .004, p.uv[:, 1])
        fade = p.noise(.8, 7)
        teal = rgb(TEAL) * (1 - .10 * fade[:, None]) + (rgb('#5fa3a6') - rgb(TEAL)) * (.20 * smoothstep(-.4, 1, p.noise(1.1, 9, (3, 1))))[:, None]
        p.over(teal, t)
        p.over(NAVY, box2(p.uv[:, 1], x, VK['k'] - .034, VK['k'] - .018, -9, 9, soft=.004) * .95)
        # 字：青绿舷带上的船名，白身上的船号
        sg = 1 if p.name.endswith('r') else -1
        a0 = 1.46 if sg > 0 else -2.62
        b = y - (.985 + .165 * (x - 1.5))
        zh, en, no = text('科罗尔', 'msyhbd.ttc'), text('KOROR', 'bahnschrift.ttf'), text('KR-0417', 'bahnschrift.ttf')
        ln = lambda q: s - q
        m = stamp(zh, s, y - (ys_(x) - .335), a0, 0, .185)
        worn = 1 - .75 * smoothstep(.55, .95, p.noise(.03, 12) + .5 * p.noise(.2, 13))
        p.over('#f0efe8', m * worn)
        p.over('#e9e8e0', stamp(en, s, y - (ys_(x) - .300), (-3.35 if sg > 0 else 2.0), 0, .115) * worn * .95)
        p.over(NAVY, stamp(no, s, y - (yc_(x) + .27), (2.05 if sg > 0 else -2.62), 0, .115) * worn * .9)
        # 船舷上的潜水旗标贴
        q0 = -.62 if sg > 0 else .40
        fl = box2(s, y, q0, q0 + .22, .30, .46, .006)
        p.over('#c33a2f', fl * .95)
        L = np.abs(.16 * (s - q0) + .22 * (y - .30) - .22 * .16) / math.hypot(.16, .22)
        p.over('#efece2', fl * np.clip(.5 + (.017 - L) / .004, 0, 1))
        # 排水孔、流痕
        for i, x0 in enumerate(SCUP):
            r = np.hypot((x - x0) / 1.0, (y - .395) / .62)
            p.over('#a9adae', np.clip(.5 + (.036 - r) / .003, 0, 1), .25); p.over('#16181a', np.clip(.5 + (.026 - r) / .003, 0, 1), .8)
            w = .022 + .035 * np.clip((.39 - y) / .4, 0, 1)
            st = bell(x - x0 - .012 * p.noise(.2, 20 + i, (1, 3)), w) * smoothstep(.40, .34, y) * (1 - .5 * smoothstep(.3, 0, y))
            p.over('#7a6444', .50 * st * (.55 + .6 * p.noise(.03, 21 + i, (1, 8))))
        dr = drip(p, 30) * smoothstep(.55, .05, d)
        p.over('#8d8674', .30 * dr)
        for x0 in (-2.33, .74, 2.55, -3.30):   # 护舷球、缆桩下的擦痕
            p.over('#6d675b', .35 * bell(x - x0, .075) * smoothstep(.02, .15, d) * smoothstep(-.4, .7, p.noise(.05, 33, (1, 5))))
        scratch(p, 40, .8)
        p.over('#4e4a42', .5 * smoothstep(.10, .06, d))
        # 水线：茶黄渍、藻、下面的防污漆
        n1 = p.noise(.5, 44, (3, 1)) * .02 + p.noise(.07, 45) * .010
        bow = smoothstep(1.6, 3.6, x)
        top = .115 + .15 * bow + n1
        st = smoothstep(top, top * .35, y)
        p.over('#a38c55', .62 * st * (.6 + .45 * p.noise(.045, 46, (1, 4))))
        p.over('#6d6a3c', .60 * smoothstep(.060 + n1, .022, y))
        bottompaint(p, smoothstep(.030 + n1 * .5, .022 + n1 * .5, y))
        p.r = np.clip(p.r, .22, .95)

    def bottompaint(p, a):
        """防污漆：褪色青蓝，磨出底漆，长薄藻和小藤壶。"""
        y = p.P[:, 1]
        k = p.noise(.7, 50, (2, 1)); f = p.noise(.10, 51); g = p.noise(.03, 52)
        c = rgb('#24535f') * (1 + .22 * k + .12 * f)[:, None]
        c = over(c, '#3f7277', .45 * smoothstep(.2, .9, f + .4 * k))
        c = over(c, '#8a8f86', .55 * smoothstep(.78, 1.0, p.noise(.14, 53, (3, 1)) + .25 * g))
        gr = smoothstep(-.30, .03, y) * (.45 + .55 * smoothstep(-.4, .6, p.noise(.22, 54)))
        c = over(c, '#4d5a2e', .72 * gr)
        c = over(c, '#66683a', .35 * gr * smoothstep(.0, .8, g))
        d1, d2, r = worley(p.P, .034, 5)
        on_ = (r > .80) & (p.noise(.45, 55) > .18)
        q = np.where(on_, np.clip(1 - d1 / .30, 0, 1), 0)
        c = over(c, '#b7b29b', .85 * smoothstep(.05, .35, q)); c = over(c, '#4a463a', .8 * smoothstep(.75, .95, q))
        p.c = p.c + (c - p.c) * a[:, None]
        p.r = p.r + (.82 - p.r) * a
        p.h = p.h * (1 - a) + a * (.0035 * np.sqrt(q) + .0006 * g + .0004 * f)

    @on('bottom')
    def bottom(p):
        p.fill(WHITE, .8); bottompaint(p, np.ones(p.n))
        p.over('#8d938f', .5 * bell(p.P[:, 2], .03) * smoothstep(-.2, .6, p.noise(.3, 60, (4, 1))))

    @on('trans*')
    def trans(p):
        gelcoat(p, WHITE, 1.2, 2)
        y, z = p.P[:, 1], p.P[:, 2]
        if p.name.endswith('.c'):
            p.over('#6d6a62', .35 * drip(p, 61) * smoothstep(.7, .2, y))
            p.over('#a38c55', .6 * smoothstep(.13, .03, y)); bottompaint(p, smoothstep(.034, .02, y + .008 * p.noise(.1, 62)))
            for z0 in (-.345, .345):
                p.over('#3c3d3c', .30 * bell(z - z0, .13) * smoothstep(.1, .5, y))
        else:
            p.over('#a38c55', .6 * smoothstep(.13, .03, y)); bottompaint(p, smoothstep(.034, .02, y))
            t = smoothstep(.555, .565, y) * (np.abs(z) > 1.10) * (y < .80) ; p.over(TEAL, t)

    @on('rub')
    def rub(p):
        p.fill('#3a3d3e', .72)
        n = p.noise(.25, 63, (3, 1)); p.over('#74736c', .45 * smoothstep(-.1, .9, n)); p.over('#a7a497', .35 * smoothstep(.6, 1., p.noise(.05, 64, (5, 1))))
        p.over('#c9c8c0', .5 * bell(p.uv[:, 1] - .52, .10) * .35)
        p.h = .0003 * p.noise(.03, 65)

    @on('cap')
    def cap(p):
        gelcoat(p, WHITE, 1., 3); scratch(p, 66, 1.); scratch(p, 67, .7, .02, 9)
        p.over('#8b8575', .30 * smoothstep(.3, .9, p.noise(.06, 68)) * smoothstep(-.2, .5, p.noise(.5, 69)))

    @on('corner')
    def corner(p):
        p.fill('#34373a', .75)

    @on('gel')
    def gel(p):
        p.fill(WHITE, .35)

    @on('liner', 'liner2')
    def liner(p):
        gelcoat(p, '#dfddd4', 1.1, 4)
        y = p.P[:, 1]
        base = YD if p.name == 'liner' else .80 + .10 * (p.P[:, 0] - XB)
        p.over('#7c7461', .45 * smoothstep(.16, .0, y - base + .03 * p.noise(.12, 70)) * (.6 + .4 * p.noise(.05, 71)))
        p.over('#857d6b', .22 * drip(p, 72))
        scratch(p, 73, .7)

    def nonskid(p, inn, seed):
        """防滑胶衣：有纹理的格块 inn(0..1)，周边是光面。"""
        x, z = p.P[:, 0], p.P[:, 2]
        gelcoat(p, '#d6d2c5', 1.0, seed)
        g = np.sin((x + z) * tau / .034) * np.sin((x - z) * tau / .034); fine = p.noise(.011, seed + 82, octaves=2)
        p.over('#bdb8a8', .75 * inn); p.r = p.r + (.74 - p.r) * inn
        p.mul(1 + (.05 * g + .055 * fine) * inn)
        p.h = p.h + inn * (.0010 + .0011 * g + .0005 * fine)
        a, b = p.noise(.42, seed + 80), p.noise(.05, seed + 81)
        p.over('#837a66', inn * (.30 * smoothstep(-.6, 1.1, a) + .26 * smoothstep(.1, 1.1, b + .7 * a)))
        p.over('#6a6250', .45 * smoothstep(.75, .30, p.ao))
        edge = inn * (1 - inn) * 4
        p.over('#7c735f', .45 * edge)

    @on('deck')
    def deck(p):
        x, z = p.P[:, 0], p.P[:, 2]
        inn = np.zeros(p.n)
        xs = [-3.10, -2.22, -1.34, -.46, .42, 1.30, 2.27]
        for a, b in zip(xs[:-1], xs[1:]):
            for c, d in ((-.78, -.02), (.02, .78)):
                inn = np.maximum(inn, box2(x, z, a + .02, b - .02, c + .015, d - .015, .045, .010))
        nonskid(p, inn, 5)
        zi = liner_z(.165, np.linspace(X0, XB, 50), np.full(50, YD)); e = np.interp(x, np.linspace(X0, XB, 50), zi) - np.abs(z)
        ch = box2(e, x, .045, .085, -9, 9, soft=.008)          # 排水沟
        p.over('#6f6959', .75 * ch); p.h = p.h - .006 * ch
        # 湿脚印带、积水
        w = smoothstep(.15, .55, p.noise(.5, 90) + .7 * bell(x + 2.9, .8) + .35 * bell(np.abs(z) - .9, .2) - .25)
        p.mul(1 - .30 * w); p.r = p.r * (1 - .62 * w)
        # 沙粒
        p.over('#e4d6b0', .8 * smoothstep(.86, 1.05, p.noise(.012, 91)) * smoothstep(-.3, .7, p.noise(.4, 92)))
        # 检修口圆盖
        for x0, z0 in ((-1.78, 0), (2.02, 0)):
            r = np.hypot(x - x0, z - z0)
            p.over('#d9d7cf', np.clip(.5 + (.105 - r) / .004, 0, 1), .4); p.over('#5a564b', .9 * np.clip(.5 + (.0035 - np.abs(r - .088)) / .003, 0, 1)); p.over('#5a564b', .8 * np.clip(.5 + (.003 - np.abs(r - .108)) / .003, 0, 1))
            p.over('#77736a', .8 * box2(x - x0, z - z0, -.045, .045, -.008, .008, .006))

    @on('bow')
    def bow(p):
        x, z = p.P[:, 0], p.P[:, 2]
        zi = np.interp(x, np.linspace(XB, 4.12, 60), liner_z(.165, np.linspace(XB, 4.12, 60), .80 + .10 * (np.linspace(XB, 4.12, 60) - XB)))
        inn = smoothstep(.050, .060, zi - np.abs(z)) * smoothstep(XB + .05, XB + .06, x) * (1 - box2(x, z, 2.70, 3.34, -.33, .33, .06, .010))
        nonskid(p, inn, 6)

    @on('hatch*')
    def hatch(p):
        x, z = p.P[:, 0] - 3.02, p.P[:, 2]
        nonskid(p, box2(x, z, -.235, .235, -.20, .20, .04, .010) if p.name.endswith('c') else np.zeros(p.n), 7)

    @on('bulk')
    def bulk(p):
        gelcoat(p, '#dfddd4', 1.2, 8)

    @on('door*')
    def door(p):
        gelcoat(p, '#e6e4dc', 1., 9)
        z, y = np.abs(p.P[:, 2]) - .42, p.P[:, 1] - .575
        if p.name.endswith('.x'):
            d = sdbox2(z, y, -.215, .215, -.13, .13, .03)
            p.over('#6d695e', .55 * np.clip(.5 + (.002 - np.abs(d)) / .003, 0, 1)); p.h = p.h - .002 * bell(d, .005)
            sl = np.maximum.reduce([box2(z, y, -.14, .14, q - .007, q + .007, .007) for q in (-.07, -.035, 0, .035, .07)])
            p.over('#23262a', .92 * sl)

    @on('steel')
    def steel(p):
        p.fill('#b4b9bc', .26)
        u, v = p.uv[:, 0], p.uv[:, 1]
        P2 = np.stack([u * .1, v * .5, 0 * u], 1); N2 = np.broadcast_to([0, 0, 1.], P2.shape)
        n = pn(P2, N2, .05, 1); m = pn(P2, N2, .012, 2)
        p.mul(1 + .05 * n); p.over('#8d7a5c', .30 * smoothstep(.55, 1.05, n + .4 * m)); p.over('#dfe2e3', .25 * smoothstep(.2, .9, m)); p.r += .10 * smoothstep(.0, .8, n)

    @on('chrome')
    def chrome(p):
        p.fill('#b3b2a6', .28); p.over('#8f8a74', .3 * smoothstep(0, .8, np.sin(p.uv[:, 0] * 19) * np.sin(p.uv[:, 1] * 23)))

    @on('galv')
    def galv(p):
        p.fill('#8f9492', .55)
        P2 = np.stack([p.uv[:, 0] * .12, p.uv[:, 1] * .3, 0 * p.uv[:, 0]], 1); n = pn(P2, np.broadcast_to([0, 0, 1.], P2.shape), .04, 3)
        p.over('#7a5134', .55 * smoothstep(.25, .9, n)); p.over('#b2b6b4', .3 * smoothstep(.2, .9, -n))

    @on('black')
    def black(p):
        p.fill('#26292b', .55); p.over('#55585a', .25 * smoothstep(.2, 1, np.sin(p.uv[:, 0] * 31 + 5 * np.sin(p.uv[:, 1] * 9))))

    @on('white')
    def white(p):
        p.fill('#e2e1da', .4)

    @on('anode')
    def anode(p):
        p.fill('#a4a59d', .85)

    @on('capr')
    def capr(p):
        p.fill('#c4402f', .5)

    @on('capy')
    def capy(p):
        p.fill('#dbb02f', .5)

    @on('swim*')
    def swim(p):
        x, z = p.P[:, 0], np.abs(p.P[:, 2])
        gelcoat(p, WHITE, 1.3, 10)
        if p.name.endswith('.c'):       # 上下面共用：铺灰色 EVA 防滑垫
            inn = box2(x, z, -4.045, X0 - .035, .665, 1.085, .05, .006) * smoothstep(-.36, -.35, -(x + 3.93) * .9 - (z - 1.13) + -.30)
            p.over('#5d6668', inn); p.r = p.r + (.85 - p.r) * inn
            g = np.abs(((z - .665) / .035) % 1 - .5)
            p.over('#2f3638', .85 * inn * smoothstep(.40, .47, g)); p.h = p.h + inn * .002 * smoothstep(.47, .38, g)
            p.over('#8f8b78', .35 * inn * smoothstep(0, .8, p.noise(.12, 100)))
        p.over('#7a7a44', .4 * smoothstep(-.2, .8, p.noise(.15, 101)) * (p.P[:, 1] < .14))

    @on('tread')
    def tread(p):
        p.fill('#3b3f41', .8); g = np.abs((p.uv[:, 0] * 8) % 1 - .5); p.over('#17191a', .7 * smoothstep(.36, .46, g)); p.h = .002 * smoothstep(.46, .36, g)

    @on('bench*', 'fseat*')
    def bench(p):
        gelcoat(p, '#e1dfd6', 1.1, 11)
        y = p.P[:, 1]
        p.over('#7c7461', .35 * smoothstep(YD + .12, YD, y + .03 * p.noise(.1, 102)))
        if p.name == 'bench.x':
            z = np.abs(p.P[:, 2] + .20) - .40
            d = sdbox2(z, y, -.35, .35, YD + .06, YD + .325, .03)
            p.over('#6d695e', .7 * np.clip(.5 + (.0025 - np.abs(d)) / .003, 0, 1)); p.h = p.h - .003 * bell(d, .006)
        scratch(p, 103, .5)

    @on('cushion*', 'cushion2*')
    def cushion(p):
        x, y, z = p.P.T
        p.fill('#3c8389', .52)
        p.over('#6fa5a6', .35 * smoothstep(-.3, .9, p.noise(.5, 104))); p.mul(1 + .035 * p.noise(.006, 105))
        cz = (.0 if 'cushion2' in p.name else np.where(z < -.2, -.605, .20))
        if p.name.endswith('.y'):
            # 车缝的横条
            s_ = np.abs(((z - cz) / .13 + .5) % 1 - .5) * .13
            p.h = p.h - .005 * bell(s_, .008) - .0016 * np.abs(((z - cz) / .13 + .5) % 1 - .5)
            p.over('#24565b', .55 * bell(s_, .004))
        v = p.uv[:, 1] if p.name.endswith(('x', 'z')) else np.full(p.n, .5)
        if not p.name.endswith('.y'):
            pip = np.minimum(np.abs(y - (YD + .41 + .030)), np.abs(y - (YD + .41 - .030)))
            p.over('#dcd9cd', .9 * np.clip(.5 + (.0035 - pip) / .003, 0, 1)); p.h = p.h + .003 * bell(pip, .004)
        p.over('#2c5256', .40 * smoothstep(.62, .2, p.ao)); p.over('#8d8a78', .22 * smoothstep(.4, 1, p.noise(.11, 106)))

    @on('cowl')
    def cowl(p):
        x, y = p.P[:, 0] - X0, p.P[:, 1]; sg = np.sign(p.N[:, 2])
        p.fill('#2b3034', .26)
        p.over('#454c51', .25 * smoothstep(-.3, .9, p.noise(.6, 110)))
        lo = smoothstep(.767, .757, y); p.over('#3d4449', lo, .42)
        seam = bell(y - .761, .0045); p.over('#0c0e0f', .85 * seam)
        sd = smoothstep(.45, .7, np.abs(p.N[:, 2]))
        s = x * sg
        # 侧面：前高后低的青绿撇纹与字
        t = (x + .66) / .60
        w = .010 + .060 * np.clip(t, 0, 1) ** 1.3
        yc = .845 + .075 * np.clip(t, 0, 1) ** 1.6
        sw = np.clip(.5 + (w - np.abs(y - yc)) / .004, 0, 1) * sd * (t > .02)
        p.over('#2a98a0', sw); p.over('#e7e7e2', np.clip(.5 + (.004 - np.abs(y - yc - w - .010)) / .003, 0, 1) * sd * (t > .05))
        n = text('115', 'bahnschrift.ttf')
        for g in (1, -1):
            m = sg == g
            a0 = -.56 if g > 0 else .44
            p.over('#e9e9e4', stamp(n, s, y, a0, .945, .085) * m * sd)
            p.over('#aeb4b5', stamp(text('FOUR STROKE', 'bahnschrift.ttf'), s, y, (-.33 if g > 0 else .16), .975, .022) * m * sd)
        # 后部进气格栅
        bk = smoothstep(-.60, -.625, x) * smoothstep(.93, .96, y) * smoothstep(1.075, 1.05, y)
        p.over('#0d0f10', .85 * bk * smoothstep(-.1, .1, np.sin(y * tau / .020)))
        p.over('#a9a697', .10 * smoothstep(-.4, 1.2, p.noise(.18, 111)) + .18 * smoothstep(.6, 1., p.noise(.03, 112)) * smoothstep(0, .6, p.noise(.3, 113)))   # 盐渍
        p.over('#c7c5b8', .22 * drip(p, 114, .02, 9) * smoothstep(1.1, .8, y))
        p.r += .16 * smoothstep(0, 1, p.noise(.2, 111)); p.h = p.h - .002 * seam

    @on('leg')
    def leg(p):
        y = p.P[:, 1]
        p.fill('#3a4044', .42); p.over('#5a6165', .25 * smoothstep(-.2, .9, p.noise(.3, 115)))
        p.over('#8d8a78', .5 * smoothstep(.10, .0, np.abs(y - .02)) * smoothstep(-.5, .6, p.noise(.06, 116)))
        wet = smoothstep(.05, -.05, y); p.over('#4c5433', .55 * wet * smoothstep(-.4, .7, p.noise(.1, 117))); p.over('#a7a893', .5 * wet * smoothstep(.65, .95, p.noise(.025, 118)))
        p.r += .3 * wet

    @on('eng')
    def eng(p):
        p.fill('#3b4145', .5); q = np.sin(p.uv[:, 0] * 17 + 3) * np.sin(p.uv[:, 1] * 21); p.over('#6a7072', .3 * smoothstep(.1, .9, q)); p.over('#575b3e', .25 * smoothstep(.1, .9, -q))

    @on('prop')
    def prop(p):
        p.fill('#9fa4a5', .32); q = np.sin(p.uv[:, 0] * 13 + 1) * np.sin(p.uv[:, 1] * 11 + 2); p.over('#6d6b58', .35 * smoothstep(0, .9, q))

    @on('hose')
    def hose(p):
        p.fill('#222527', .7); g = np.sin(p.uv[:, 1] * tau * 40); p.mul(1 + .25 * g); p.h = .002 * g

    @on('tank', 'tankN')
    def tank(p):
        y = p.P[:, 1] - .402; a = p.uv[:, 0]; am = (1 - a) * tau * .0915
        p.fill('#e8e6df', .40)
        q = np.stack([am, y, 0 * y], 1); N2 = np.broadcast_to([0, 0, 1.], q.shape); f = lambda w, s_, st=(1, 1): pn(q, N2, w, s_, st)
        p.mul(1 + .05 * f(.15, 1) + .03 * f(.03, 2))
        if p.name == 'tankN':           # 高氧瓶：绿黄环带
            b = box2(y, a, .455, .575, -1, 2, soft=.003); p.over('#3a7d3c', b)
            p.over('#e6c93a', box2(y, a, .470, .560, -1, 2, soft=.003))
            for k in range(2):
                p.over('#2c6a33', stamp(text('NITROX', 'bahnschrift.ttf'), (am + .287 * k + .02) % .575, y, .06, .488, .052))
        else:
            m = box2((am + .1) % .575, y, .12, .26, .30, .44, .008); p.over('#f1efe6', m)
            mm = (am + .1) % .575
            p.over('#243038', .9 * stamp(text('AL80', 'bahnschrift.ttf'), mm, y, .135, .398, .028) * m)
            for j in range(4):
                p.over('#4a555c', .8 * box2(mm, y, .135, .245, .378 - .018 * j, .384 - .018 * j, 0, .002) * smoothstep(-.6, .1, f(.02, 7 + j)))
            p.over('#c23b30', box2(mm, y, .135, .245, .308, .318, 0, .002))
            p.over('#3c4448', .7 * stamp(text('3000 PSI   207 BAR   2024', 'bahnschrift.ttf'), am, y, .05, .600, .012))
        ch = smoothstep(.62, .95, f(.035, 3) + .35 * f(.2, 4)); p.over('#8d9294', .85 * ch, .5); p.h = p.h - .0003 * ch      # 掉漆露铝
        rb = bell(((y - .13) % .235) - .02, .012) * smoothstep(-.3, .6, f(.08, 5, (4, 1))); p.over('#7e8587', .5 * rb)
        p.over('#6b6455', .35 * smoothstep(.17, .07, y) * (.5 + .5 * f(.05, 6)))
        p.over('#aab0b2', smoothstep(.640, .648, y), .35)
        bt = smoothstep(.0745, .0715, y); p.over('#2a2d2f', bt); p.r = p.r + (.8 - p.r) * bt

    @on('rackb*')
    def rackb(p):
        p.fill('#3c4144', .85)
        if p.name.endswith('.y'):
            x, z = p.P[:, 0], p.P[:, 2]
            d1, _, _ = worley(np.stack([x + .5 * z, z * .866, 0 * x], 1), .028, 3, 0.)
            p.over('#1d2022', .8 * smoothstep(.36, .30, d1)); p.h = -.003 * smoothstep(.38, .28, d1)
        p.over('#8d846c', .28 * smoothstep(0, .9, p.noise(.15, 120)))

    @on('rackt*')
    def rackt(p):
        p.fill('#e6e5de', .45); p.over('#a29c8a', .35 * smoothstep(.2, .9, p.noise(.10, 121)))
        z = np.abs(p.P[:, 2]); p.over('#6d6a60', .55 * smoothstep(.955, .93, z) * smoothstep(-.5, .5, p.noise(.05, 122))); scratch(p, 123, .8, .008, 10)

    @on('bungee')
    def bungee(p):
        p.fill('#23262a', .85); p.over('#c9a43a', .8 * (np.sin((p.uv[:, 0] + p.uv[:, 1] * 9) * tau) > .82))

    @on('rope')
    def rope(p):
        u, v = p.uv[:, 0], p.uv[:, 1]
        t = (u * 3 + v * 7) % 1
        p.fill('#d8cfb6', .9); p.over('#6d614a', .75 * smoothstep(.34, .5, np.abs(t - .5))); p.over('#2f7f88', .85 * ((np.floor(u * 3 + v * 7) % 3) == 1) * smoothstep(.40, .30, np.abs(t - .5)))
        p.h = .0022 * np.sqrt(np.clip(1 - (2 * t - 1) ** 2, 0, 1)); p.over('#9b8f74', .3 * smoothstep(0, 1, np.sin(v * 21) * np.sin(u * 9 + v * 40)))

    @on('cons*')
    def cons(p):
        x, y, z = p.P.T
        gelcoat(p, '#e5e3db', .9, 12); scratch(p, 124, .6)
        p.over('#7c7461', .35 * smoothstep(YD + .14, YD, y + .03 * p.noise(.1, 125)))
        if p.name.endswith('.c'):       # 侧面：青绿腰线与检修门
            b = y - (.98 - .20 * (x - .8)); p.over(TEAL, box2(b, x, -.030, .030, -9, 9, soft=.003))
            p.over(NAVY, box2(b, x, -.046, -.038, -9, 9, soft=.003))
            d = sdbox2(x, y, .98, 1.36, .47, .80, .04); p.over('#6d695e', .75 * np.clip(.5 + (.0025 - np.abs(d)) / .003, 0, 1)); p.h = p.h - .003 * bell(d, .006)
            p.over('#33373a', disc(x, y, 1.035, .635, .016), .4)
        elif True:
            f = (x < .90) & (y < .9)    # 驾驶侧的储物格
            d = sdbox2(z, y, -.31, .17, .44, .80, .03); p.over('#1d2124', .92 * np.clip(.5 - d / .004, 0, 1) * f); p.h = p.h - .004 * f * bell(d, .008)

    @on('dash')
    def dash(p):
        a, b = (p.uv[:, 1] - .5) * .75, p.uv[:, 0] * .337
        p.fill('#1c1f21', .5); P2 = np.stack([a, b, 0 * a], 1); N2 = np.broadcast_to([0, 0, 1.], P2.shape)
        p.mul(1 + .10 * pn(P2, N2, .012, 1)); p.over('#77746a', .10 * smoothstep(-.6, 1.2, pn(P2, N2, .09, 2, octaves=4)))
        for k, z0 in enumerate((-.295, -.185, -.075)):
            r, th = np.hypot(a - z0, b - .270), np.arctan2(a - z0, b - .270)
            p.over('#c9ccce', np.clip(.5 + (.047 - r) / .002, 0, 1), .2); p.over('#101214', np.clip(.5 + (.041 - r) / .002, 0, 1), .15)
            tk = (np.abs((th / (tau / 24) + .5) % 1 - .5) < .10) & (np.abs(th) < 2.3) & (r > .030) & (r < .038); p.over('#eceade', tk * .95)
            p.over('#d8452f', ((r > .033) & (r < .038) & (th > 1.6) & (th < 2.3)) * .9)
            nd = (-1.2, .4, -.2)[k]; q = (a - z0) * math.cos(nd) - (b - .270) * math.sin(nd); l = (a - z0) * math.sin(nd) + (b - .270) * math.cos(nd)
            p.over('#e6553a', (np.abs(q) < .0016) & (l > -.006) & (l < .032)); p.over('#cfd2d2', disc(a, b, z0, .270, .0055, .002))
            p.over('#aeb2b0', .8 * stamp(text(('RPM', 'FUEL', 'VOLT')[k], 'bahnschrift.ttf'), a, b, z0 - .010, .246, .007))
        for k in range(6):              # 船型开关
            z0 = .075 + .048 * k
            m = box2(a, b, z0, z0 + .034, .028, .082, .004, .002); p.over('#0c0d0e', m); p.over('#33383b', box2(a, b, z0 + .003, z0 + .031, .031 + .024 * (k % 2), .055 + .024 * (k % 2), .003, .002))
            p.over('#49d06a' if k % 2 else '#7b2a22', disc(a, b, z0 + .017, .074 if k % 2 == 0 else .036, .0024, .0015)); p.over('#d8d8d0', .8 * box2(a, b, z0 + .004, z0 + .030, .087, .091, 0, .0015))
        p.over('#b9bdbf', disc(a, b, .345, .20, .011, .002), .25); p.over('#111', disc(a, b, .345, .20, .003, .002)) if False else None
        p.over('#b9bdbf', disc(a, b, -.335, .055, .013, .002), .25); p.over('#131517', box2(a, b, -.337, -.333, .047, .063, 0, .001))

    @on('plot')
    def plot(p):
        a, b = p.uv[:, 1] * .256, p.uv[:, 0] * .176
        P2 = np.stack([a, b, 0 * a], 1); N2 = np.broadcast_to([0, 0, 1.], P2.shape)
        h = pn(P2, N2, .13, 7) + .35 * pn(P2, N2, .05, 8) + (a - .13) * 5
        c = ramp(h, [(-1.0, '#2f6f9c'), (-.4, '#5fa1c4'), (0, '#9ccbdd'), (.35, '#cfe6ea'), (.52, '#cfe6ea'), (.53, '#e2cf94'), (1.2, '#d8bf78')])
        p.c = c * .75; p.r[:] = .12
        for q in (-1, -.7, -.4, -.15, .1, .3):
            p.over('#3d6f8a', .5 * bell(h - q, .018))
        tr = np.abs(b - (.05 + .10 * np.sin(a * 17 + .4) * .35 + a * .25)); p.over('#b8322c', .9 * bell(tr, .0011) * (a < .15))
        p.over('#1b1d1f', box2(a, b, .200, .256, 0, .176, 0, .001)); 
        for j, t_ in enumerate(('12.4', '6.8', '084')):
            p.over('#e8efe9', stamp(text(t_, 'bahnschrift.ttf'), a, b, .206, .130 - .050 * j, .017)); p.over('#7f8a8c', stamp(text(('DEPTH m', 'SPEED kn', 'COG')[j], 'bahnschrift.ttf'), a, b, .206, .153 - .050 * j, .006))
        p.over('#f3f3ee', disc(a, b, .122, .092, .004, .0015)); p.over('#26292b', 1 - box2(a, b, .005, .251, .005, .171, .004, .002))

    @on('wheel')
    def wheel(p):
        p.fill('#24282a', .6); u, v = p.uv.T; p.mul(1 + .15 * np.sin(u * tau * 60) * np.sin(v * tau * 5)); p.over('#5d6263', .35 * smoothstep(.2, 1, np.sin(u * 19)))

    @on('comp')
    def comp(p):
        p.fill('#1e2224', .12); v = p.uv[:, 1]; p.over('#d9dbd4', .85 * box2(v, p.uv[:, 0], .60, .72, -1, 2, soft=.01) * (np.abs((p.uv[:, 0] * 24) % 1 - .5) < .10)); p.r += .5 * (v < .42)

    @on('shield')
    def shield(p):
        p.fill('#50636a', .05); p.over('#8ea3a8', .8 * smoothstep(.1, 1, p.uv[:, 1])); p.over('#33434a', .5 * smoothstep(.35, .0, p.uv[:, 1])); p.over('#a9aba2', .18 * smoothstep(.2, 1, p.noise(.05, 130)) + .25 * smoothstep(.14, .0, p.uv[:, 1])); p.r += .2 * smoothstep(.3, 1, p.noise(.08, 131))

    @on('cool*', 'lid*')
    def cool(p):
        x, y, z = p.P.T; lid = p.name.startswith('lid')
        gelcoat(p, '#e9e8e2' if lid else '#e4e3dc', .9, 13); p.r += .15; scratch(p, 132, .8, .010, 14)
        if lid and p.name.endswith('.y'):       # 盖上铺坐垫色防滑
            m = box2(x + .23, z, -.155, .155, -.30, .30, .03, .004); p.over('#4f8f94', m, .7); g = np.abs((z / .03) % 1 - .5); p.over('#2d5f64', .6 * m * smoothstep(.40, .47, g)); p.h = p.h + .0015 * m * smoothstep(.47, .38, g)
        if p.name == 'cool.x':
            zz = (p.uv[:, 0] - .5) * .66
            t = stamp(text('急救 · O2', 'msyhbd.ttc'), zz, y, -.02, YD + .12, .055); p.over('#2c7f52', t * .9)
            sq = box2(zz, y, -.13, -.05, YD + .107, YD + .187, .006); p.over('#2c7f52', sq); p.over('#f0f0ea', sq * np.maximum(box2(zz, y, -.098, -.082, YD + .119, YD + .175, 0), box2(zz, y, -.118, -.062, YD + .139, YD + .155, 0)))
        if not lid:
            p.h = p.h + .003 * np.maximum.reduce([bell(y - YD - q, .008) for q in (.05, .30)])

    @on('can.t', 'can.b')
    def can(p):
        x, y, z = p.P.T; top = p.name.endswith('t')
        n, f = p.noise(.9, 140), p.noise(.12, 141)
        p.fill('#2f7f86', .88)
        p.over('#6ba3a3', (.34 if top else .10) * smoothstep(-1.0, 1.2, n + .25 * np.abs(z) * 0)); p.mul(1 + .05 * f)
        w = np.sin(x * tau / .009) * np.sin(z * tau / .009); p.mul(1 + .02 * w)
        for q in (-1.80, -.9, -.01, .85, 1.72):
            d = np.abs(x - q); p.over('#1f5b62', .55 * bell(d - .040, .003)); p.h = p.h + (.003 if top else -.004) * bell(d, .022)
            if not top:
                p.over('#1f5b62', .25 * bell(d, .035))
        for q in (-.565, .565):
            d = np.abs(z - q); p.over('#1f5b62', .45 * bell(d - .009, .0025)); p.h = p.h + .0015 * smoothstep(.012, .008, d)
        hem = smoothstep(2.262, 2.250, y) if True else 0
        vz = smoothstep(1.128, 1.140, np.abs(z)) * smoothstep(2.225, 2.215, y); p.over('#e2dfd2', .92 * vz)      # 檐口白滚边
        p.h = p.h + .0016 * p.noise(.22, 142, (1, 3)) + .0007 * f
        if top:
            p.over('#cfcdbd', .16 * smoothstep(-.3, 1.2, p.noise(.35, 143))); p.over('#4a5a50', .22 * smoothstep(.0, 1.2, p.noise(.5, 144) + .3 * f)); p.over('#8db4b1', .30 * bell(np.abs(z), .25) * smoothstep(-.8, .8, p.noise(.6, 147, (3, 1))))
            d1, _, r = worley(p.P * [1, 0, 1], .30, 9); sp = (r > .82) * smoothstep(.13, .06, d1 + .05 * p.noise(.02, 145)); p.over('#e9e7dc', .85 * sp)
        else:
            p.over('#4d6b62', .28 * smoothstep(.3, 1., p.noise(.3, 146)))

    @on('lamp')
    def lamp(p):
        v = p.uv[:, 1]; p.fill('#d9d9d2', .3); p.over('#26292b', smoothstep(.60, .58, v)); p.over('#f4f3e6', box2(v, v, .66, .88, -1, 2, soft=.01), .1)

    @on('fender')
    def fender(p):
        u, v = p.uv.T
        p.fill('#dcdad0', .55); q = np.stack([u * .52, v * .70, 0 * u], 1); N2 = np.broadcast_to([0, 0, 1.], q.shape)
        e = smoothstep(.17, .165, v) + smoothstep(.83, .835, v); p.over('#1f4f63', e)
        p.over('#8c8573', .45 * smoothstep(0, .9, pn(q, N2, .12, 1)) + .4 * smoothstep(.55, 1, pn(q, N2, .02, 2, (1, 9)))); p.over('#3d3f3c', .35 * smoothstep(.5, 1, pn(q, N2, .05, 3, (3, 1))))
        p.h = .0016 * np.sin(v * tau * 26) * (1 - np.clip(e, 0, 1)) * (np.abs(v - .5) < .30)

    @on('ring')
    def ring(p):
        u, v = p.uv.T; s = ((u + .5) % 1 - .5) * tau * .285; t = (v - .75) * tau * .052
        p.fill('#d9562a', .5); q = np.stack([s, t, 0 * s], 1); N2 = np.broadcast_to([0, 0, 1.], q.shape)
        p.over('#eb8656', .35 * smoothstep(-.3, .9, pn(q, N2, .3, 1)))
        k = np.abs(((u + .125) * 4) % 1 - .5) * tau * .285 / 4; p.over('#e9e8e0', np.clip(.5 + (.055 - (.2238 - k if False else np.abs(k - .2238 * 0 - 0))) / .003, 0, 1))
        p.over('#1f2d35', .92 * stamp(text('科罗尔', 'msyhbd.ttc'), s, t, -.125, -.030, .060))
        s2 = ((u) % 1 - .5) * tau * .285; p.over('#1f2d35', .9 * stamp(text('KOROR', 'bahnschrift.ttf'), s2, t, -.135, -.020, .040))
        p.over('#7a6a52', .25 * smoothstep(.3, 1, pn(q, N2, .08, 2))); p.h = .0006 * pn(q, N2, .02, 3)

    @on('flag')
    def flag(p):
        x, y = p.uv[:, 0] * .58, p.uv[:, 1] * .42
        p.fill('#c22c26', .85); d = np.abs(.42 * x + .58 * y - .42 * .58) / math.hypot(.42, .58)
        p.over('#ece8db', np.clip(.5 + (.045 - d) / .003, 0, 1)); q = np.stack([x, y, 0 * x], 1); N2 = np.broadcast_to([0, 0, 1.], q.shape)
        p.over('#d9695c', .25 * smoothstep(-.2, .9, pn(q, N2, .3, 1)) * smoothstep(0, .5, x)); p.mul(1 + .03 * np.sin(x * tau / .006) * np.sin(y * tau / .006))
        p.over('#e4dfd0', smoothstep(.028, .026, x)); p.over('#8a2822', .4 * bell(np.minimum(y - .010, .410 - y), .0015)); p.h = .0008 * pn(q, N2, .05, 2)

    @on('tub', 'tubi')
    def tub(p):
        y = p.P[:, 1] - YD; p.fill('#2b62a0', .5); p.over('#5f8cba', .35 * smoothstep(-.3, .9, p.noise(.3, 150))); scratch(p, 151, .9, .010, 12)
        p.over('#8a8676', .35 * smoothstep(.10, 0, y) + .2 * smoothstep(.3, 1, p.noise(.08, 152)))
        if p.name == 'tub':
            p.h = p.h + .004 * np.maximum.reduce([bell(y - q, .007) for q in (.07, .20)])
            p.over('#e6e6df', .85 * stamp(text('装备 2', 'msyhbd.ttc'), (p.P[:, 0] + 2.18) * np.sign(p.N[:, 2]), y, -.10, .105, .065) * (np.abs(p.N[:, 2]) > .8))

    @on('finb')
    def finb(p):
        u, v = p.uv.T; p.fill('#e8e6df', .5); g = np.abs(v - .5)
        p.over('#6a6a66', .55 * bell(np.abs((v * 5) % 1 - .5) - .5, .10)); p.h = .003 * np.cos((v * 5) * tau); p.over('#8f8c80', .3 * smoothstep(.6, 1, u))


def finish(name, raw, near=.32, far=1.5, fill=.10):
    """排版 → 烘近距遮蔽 → 画贴图 → 逐顶点远距遮蔽；粗细三级共用。"""
    from scipy.spatial import cKDTree
    lods = [K.apply(g) for g in raw]
    ao = cached(name + '_ao', lambda: bake_ao(lods[0], 1024, near, 48), [round(float(lods[0].v.sum()), 4), round(float(lods[0].uv.sum()), 4), near])
    tick('近距遮蔽')
    va = cached(name + '_vao', lambda: vert_ao(lods[0], far, 96), [round(float(lods[0].v.sum()), 4), far])
    va = np.clip((va - fill * 0) , 0, 1)
    ks = [np.concatenate([g.v, g.normals() * .25], 1) for g in lods]
    tr = cKDTree(ks[0]); aos = [va]
    for k in ks[1:]:
        d, i = tr.query(k, 6); w = 1 / (d + .02); aos.append((va[i] * w).sum(1) / w.sum(1))
    tint = [np.concatenate([np.clip(g.tint, 0, 1), np.clip(a ** .65, .2, 1)[:, None]], 1) for g, a in zip(lods, aos)]
    tick('远距遮蔽')
    return lods, ao, tint


if __name__ == '__main__':
    raw = [Boat(l).build() for l in range(3)]
    print('面数', [g.tris for g in raw])
    if 'count' in ARGS:
        for g in raw[:2]:
            c = np.bincount(g.mat, minlength=len(K.names)); print({K.names[i]: int(c[i]) for i in np.argsort(-c)[:40]})
    K.pack()
    lods, ao, tint = finish('boat', raw)
    b, w = outward(lods[0]); print('朝内', round(b, 3), {K.names[k]: v for k, v in w.items()})
    check('boat', lods, tint)
    PT = Paint(K, ao); paints(PT)
    tex = PT.bake(lods[0], 2048, aok=.6); tick('贴图')
    if 'tex' in ARGS:
        texsheet('boat', tex)
    if 'look' in ARGS:
        stage('boat', [(lods[0], tint[0])], tex, views=((22, 10), (158, 10), (-35, 22, 1.2), (60, 38, 1.25)), size=720, ground=None, water=0, lens=50, power=3.0)
    if 'near' in ARGS:
        eye = [-1.5, 1.95, .35]
        stage('boat_near', [(lods[0], tint[0])], tex, views=(dict(eye=eye, at=[1.2, 1.35, 0], lens=20), dict(eye=[.35, 1.95, 0], at=[1.0, 1.0, 0], lens=20), dict(eye=[.6, 1.9, .35], at=[-3.2, .6, -.1], lens=20), dict(eye=[-5.6, 1.1, 1.5], at=[-3.8, .4, .2], lens=28)), size=720, ground=None, water=0, power=3.0)
    if 'under' in ARGS:
        stage('boat_under', [(lods[0], tint[0])], tex, views=(dict(eye=[-6.5, -2.2, 3.2], at=[-1, -.1, 0], lens=26), dict(eye=[5.5, 1.1, 3.2], at=[2.6, .8, .5], lens=26), dict(eye=[1.0, 2.1, .1], at=[3.6, 1.0, 0], lens=20), dict(eye=[1.2, 1.5, -4.2], at=[.6, .9, -1], lens=28)), size=720, ground=None, power=3.0)
    if 'lod' in ARGS:
        stage('boat_lod', [(lods[i], tint[i], (0, 0, -i * 5.)) for i in range(3)], tex, views=((25, 14),), wh=(1500, 900), ground=None, water=0, lens=60)
    if 'export' in ARGS:
        export('boat', lods, tex, tint, rig='static', length=8.6, deck=YD, helm=[.35, YD, 0], seat=[-1.5, YD, .35], ladder=[-4.13, 0, .865], beam=2.6)
