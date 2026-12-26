"""帕劳鹦鹉螺（Nautilus belauensis），壳径 0.21 m。只产在帕劳，住在外礁陡坡一百到三四百米深处，夜里上浮。
等角螺线，每转半径约放大三倍；壳白，背侧有赤褐火焰纹；壳口伸出头罩和两圈触手，后退着游。
头和触手朝 +X，游动时由程序让它倒着走。"""
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from seakit import *

W = 3.05                       # 每转放大
K = math.log(W) / tau
RM = .118                      # 壳口外缘到螺心
A0, A1 = -2.05 * tau, 0        # 壳口在 0 角
NA, NT = 150, 36


def spine(a):
    """螺线管中心与半径。a=0 为壳口，向内为负。"""
    r = RM * np.exp(K * a)
    rad = r * (1 + 1 / W) * .5 * .985       # 外缘 r、内缘压在上一圈上
    return r - rad * .98, rad


def shell(na, nt, rim=0.):
    a = np.linspace(A0, A1, na)
    c, rad = spine(a)
    t = np.arange(nt) / nt * tau
    half = 1.06 + .10 * np.cos(t)                             # 截面略宽
    # 以 -Y 方向为壳口开口后方；螺旋在 XY 平面
    th = a - .55
    R = c[:, None] + rad[:, None] * np.cos(t) * .98
    Z = rad[:, None] * np.sin(t) * .90 * half
    X, Y = R * np.cos(th)[:, None], R * np.sin(th)[:, None]
    return np.stack([-Y, X, Z], -1), a, t


def body(lod):
    na, nt = ((NA, NT), (64, 18), (30, 9))[lod]
    P, a, t = shell(na, nt)
    s = grid(P, closed_v=True, uv=(.01, .26, .99, .99), mat=0)
    inner = shell(na, nt)[0][-max(3, na // 8):] * 1.
    ctr = inner.mean(1, keepdims=True)
    inn = grid(ctr + (inner - ctr) * .94, closed_v=True, uv=(.01, .02, .30, .10), mat=1, flip=True)
    # 壳口平面：中心、法向（螺线前进方向）、径向
    c, rad = spine(np.array([0.]))
    th = -.55
    o = np.array([-c[0] * math.sin(th), c[0] * math.cos(th), 0]); d = np.array([-math.cos(th), -math.sin(th), 0]); e = np.array([-math.sin(th), math.cos(th), 0]); z = np.array([0, 0, 1.])
    rr = rad[0]
    # 头部软体：一个扁球塞在壳口里；头罩是贴着外缘的厚片
    n1, n2 = ((26, 20), (14, 10), (7, 6))[lod]
    u_, v_ = np.linspace(0, math.pi * .62, n1), np.arange(n2) / n2 * tau
    S = o + (np.cos(u_)[:, None, None] * .52 * d + np.sin(u_)[:, None, None] * (np.cos(v_)[None, :, None] * .88 * e + np.sin(v_)[None, :, None] * .84 * z)) * rr
    head = grid(S, closed_v=True, uv=(.34, .02, .60, .24), mat=2)
    H = o + (np.cos(u_ * .95)[:, None, None] * .98 * d + np.sin(u_ * .95)[:, None, None] * (np.cos(v_)[None, :, None] * .50 * e + np.sin(v_)[None, :, None] * .74 * z)) * rr * .90 - .34 * rr * e
    hood = grid(H, closed_v=True, uv=(.62, .02, .99, .24), mat=3)
    parts = [s, inn, head, hood]
    rng = np.random.default_rng(5)
    for k in range((46, 24, 9)[lod]):         # 触手：两圈，长短不一，梢部细
        q = k * 2.39996; ring = .30 + .42 * ((k * .618) % 1)
        p0 = o + (math.cos(q) * ring * .8 * e + math.sin(q) * ring * .84 * z + .10 * e + .42 * d) * rr
        out = d + .55 * (math.cos(q) * e + math.sin(q) * z) * ring + .18 * rng.normal(size=3); out /= np.linalg.norm(out)
        l = rr * rng.uniform(.55, 1.05); m = (9, 5, 3)[lod]; w = np.linspace(0, 1, m)
        bend = (.35 * rng.normal(size=3) - .25 * e) * rr
        pts = p0 + out * (l * w)[:, None] + bend * (w ** 2)[:, None]
        g = tube(pts, rr * .040 * (1 - .72 * w) * (1, 1.2, 1.8)[lod], (6, 4, 3)[lod], uv=(.02, .12, .30, .24), mat=4)
        g.rig[:, 0] = np.clip(((g.v - p0) @ out) / l, 0, 1); g.rig[:, 1] = g.rig[:, 0]; g.rig[:, 2] = 2 / 255; g.rig[:, 3] = 0
        parts.append(g)
    # 针孔眼：一枚椭圆盘，中间一点黑
    for sg in (1, -1):
        n = (18, 10, 6)[lod]; a_ = np.arange(n) / n * tau
        cc = o + ((.16) * d - .04 * e + sg * .88 * z) * rr
        prof_ = [(0, .17), (.12, .19), (.55, .19), (.9, .13), (1.05, 0)]
        E = np.stack([cc + (r_ * .21 * (np.cos(a_)[:, None] * d + np.sin(a_)[:, None] * 1.15 * e) + sg * h_ * .7 * z) * rr for r_, h_ in prof_])
        parts.append(grid(E, closed_v=True, uv=(.02, .245, .30, .258), mat=5, flip=sg > 0))
    g = join(*parts)
    g.v[:, :2] *= -1            # 转半圈：壳口朝前（+X）、螺圈在上
    return g


def paint(P, N, uv, mat):
    P = np.asarray(P); c = np.zeros((len(P), 3)); r = np.full(len(P), .3); h = np.zeros(len(P))
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    n1, n2, n3 = fbm(P, .05, 3), fbm(P, .018, 4), noise(P, .003, 5)
    x, y = -x, -y; X, Y = y, -x                                    # 还原到螺线平面
    ang = np.arctan2(Y, X) + .55; rho = np.hypot(X, Y)
    turn = np.round((np.log(np.maximum(rho, 1e-5) / RM) / K - ang) / tau)
    s = mat == 0
    lg = np.log(np.maximum(rho, 1e-5)) / K                                    # 沿螺线的展开坐标
    a = ang
    side = np.abs(z) / np.maximum(rho * .55, 1e-4)
    shellc = mix(rgb('#efe6d6'), rgb('#e0d2bb'), np.clip(.4 + .8 * n1, 0, 1)[:, None])
    fl = np.sin(ang * 13 + 2.2 * np.minimum(side, 1.6) + 1.8 * n1 + .8 * n2)          # 火焰纹：从背面往两侧收尖
    grow = smoothstep(.55, -.35, np.sin(ang - 1.9) * .0 + side - .72 + .25 * n1)
    front = np.where(ang > np.pi, ang - tau, ang); fade = smoothstep(.05, -.9, front) + (front > .6)   # 靠近壳口的最后一段只剩白
    stripe = smoothstep(-.25 + .75 * np.clip(side, 0, 1.4), -.05 + .85 * np.clip(side, 0, 1.4), fl) * np.clip(fade, 0, 1) * smoothstep(1.7, 1.2, side)
    red = mix(rgb('#8e3f22'), rgb('#6d2a18'), np.clip(.5 + n2, 0, 1)[:, None])
    shellc = mix(shellc, red, (.94 * stripe)[:, None])
    umb = smoothstep(.030, .010, rho); shellc = mix(shellc, rgb('#5d3a28'), (.55 * umb)[:, None])
    shellc = shellc * (1 + .03 * np.sin(ang * 150 + 6 * n1) + .02 * n3)[:, None]
    c[s] = shellc[s]; h += np.where(s, .00006 * np.sin(ang * 150 + 6 * n1), 0)
    m = mat == 1; c[m] = rgb('#d9d2cc'); r[m] = .18
    m = mat == 2; c[m] = (mix(rgb('#c9a48c'), rgb('#a5745c'), np.clip(.5 + n2, 0, 1)[:, None]))[m]; r[m] = .5
    hood = mix(rgb('#a4583a'), rgb('#e6d3c2'), (smoothstep(.10, .34, n2 + .25 * noise(P, .006, 9)))[:, None]); m = mat == 3; c[m] = hood[m]; r[m] = .55; h += np.where(m, .0008 * n2, 0)
    m = mat == 4; c[m] = (mix(rgb('#d9b9a2'), rgb('#b98468'), np.clip(.5 + n2, 0, 1)[:, None]))[m]; r[m] = .45
    m = mat == 5; q = (uv[:, 0] - .02) / .28; c[m] = mix(rgb('#1a0f0b'), rgb('#c39a7e'), smoothstep(.10, .22, q)[:, None])[m]; r[m] = .4
    return c, r, h


if __name__ == '__main__':
    lods = [body(k) for k in range(3)]
    for g in lods:
        a, b, c = (g.v[g.f[:, i]] for i in range(3))
        ok = np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-12
        g.f, g.uv, g.mat = g.f[ok], g.uv[ok], g.mat[ok]
    tex = bake(lods[0], 1024, lambda P, N, i: paint(P, N, i['uv'], i['mat'])[:2], height=lambda P, N, i: paint(P, N, i['uv'], i['mat'])[2])
    tex['normal'] = np.asarray(Image.fromarray(tex['normal']).resize((512, 512), Image.LANCZOS)); tex['rough'] = np.asarray(Image.fromarray(tex['rough']).resize((256, 256)))
    export('nautilus', lods, tex, rig='octopus', length=.21, speed=.1)
    preview('nautilus', lods[0], tex, views=((0, 4), (60, 12), (180, 4), (90, 0)), size=520)
