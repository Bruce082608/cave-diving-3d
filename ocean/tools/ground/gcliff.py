from gw import *

# 热带喀斯特石灰岩：溶沟、溶坑、刀刃状石脊、节理裂缝、蓝藻黑痕、壳状地衣、剥落露出的暖色新鲜面


def cliff(out):
    N, tile = 2048, 4.8
    px = tile / N
    rng = np.random.default_rng(41)
    U, V = grid(N)
    u = U + .012 * fb(U, V, 5, 1, 4); v = V + .012 * fb(U, V, 5, 2, 4)
    # ---- 大形：节理切出的石块，微错位；断断续续的层面小檐；再溶成浅凹
    B = wo(u, v, 7, 3, .9, 6)
    a1 = B[2] * tau; tl = B[3] * np.cos(a1) + B[4] * np.sin(a1)
    h = .075 * fb(u, v, 4, 4, 3) + .050 * (B[2] - .5) + .050 * tl
    bed = v * 7 + .55 * fb(U, V, 3, 60, 3) + .12 * fb(U, V, 17, 61, 3)
    lay = bed - np.floor(bed)                                  # 0 层底（檐口下）→ 1 层顶
    h = h + .034 * ss(-.2, .5, fb(U, V, 5, 62, 3)) * (ss(.0, .12, lay) * (1 - lay))
    h = carve(h + .080 * fb(u, v, 11, 5, 3, fy=8), .13, px, .20)
    timer('大形')
    # ---- 三种溶蚀面：竖向溶沟、蜂窝溶坑、较平的面
    zf = fb(U, V, 5, 6, 4); zp = fb(U, V, 6, 7, 4)
    kf = ss(-.25, .35, zf)                       # 溶沟区
    kp = ss(-.45, .25, zp) * (1 - .45 * kf)      # 溶坑区
    uf = U + .012 * fb(U, V, 6, 8, 4, fy=4) + .0026 * fb(U, V, 34, 9, 3, fy=18)
    fl = fb(uf, V, 56, 10, 3, fy=5)
    h = h + .058 * (.25 + kp) * fb(u, v, 30, 11, 3, fy=22) + .042 * kf * fl
    h = carve(h, .021, px, .045)
    h = h + .0045 * fb(u, v, 64, 63, 3, kind='r')              # 石脊本身再啃出缺口
    timer('溶沟溶坑')
    # ---- 剥落面：沿平面崩掉一块，棱角分明，露出较新的岩石；大小两批
    fr = np.zeros((N, N), np.float32); base = blur(h, 30); age = np.zeros((N, N), np.float32)
    for f, sd, th, dep, tk in ((14, 69, .935, .017, .34), (30, 5, .945, .010, .36)):
        C = wo(U + .0055 * fb(U, V, 24, sd + 1, 5, .6), V + .0055 * fb(U, V, 24, sd + 2, 5, .6), f, sd, .98)
        e = C[1] - C[0] + .09 * fb(U, V, 60, sd + 3, 4)
        t2 = C[2] * 5700.; sl = (C[3] * np.cos(t2) + C[4] * np.sin(t2)) * tile / f
        pl = base - dep + tk * sl + .0016 * np.abs(fb(U, V, 30, sd + 4, 3)) + .5 * dep * ss(.16, .0, e)
        m = (C[2] > th) & (e > .015) & (pl < h)
        fr = np.where(m, 1., fr); age = np.where(m, frac(C[2], 991.), age); h = np.where(m, pl, h)
    fr = blur(fr.astype(np.float32), 1.5)
    old = fr * (.30 + .60 * age) + (1 - fr)                   # 断面越老，溶蚀越重
    h = carve(h + old * (.017 * (.25 + kf) * fb(uf, V, 128, 13, 2, fy=16) + .017 * (.3 + kp) * fb(u, v, 84, 14, 3)) + fr * .0030 * fb(u, v, 70, 64, 4), .0080, px, .014)
    timer('剥落')
    # ---- 裂缝：近竖直的节理、近水平的层面，断续；只有几条被溶宽
    kd, _ = stroke(N, paths(rng, 9, N, (.10, .30), [(math.pi / 2, .30, .6), (0., .25, .4)], (2.2, 5.0), .35, .55, .25))
    kh, _ = stroke(N, paths(rng, 120, N, (.02, .11), [(math.pi / 2, .5, .5), (0., .5, .5)], (1.2, 2.2), .5, .7, .4))
    ck = np.maximum(ss(0, .75, kd), .55 * ss(0, .8, kh)) * ss(-.7, .1, fb(U, V, 26, 20, 3))
    h = h - .017 * ss(0, .8, kd) * ss(-.7, .2, fb(U, V, 26, 20, 3)) - .0045 * ss(0, .9, kh)
    # ---- 细皮：针状小坑、颗粒
    g1 = blur(rng.standard_normal((N, N)).astype(np.float32), .9); g1 /= g1.std()
    g2 = blur(rng.standard_normal((N, N)).astype(np.float32), 2.2); g2 /= g2.std()
    f1 = fb(U, V, 60, 21, 5); f2 = fb(U, V, 230, 22, 3); f0 = fb(U, V, 9, 23, 5)
    P = wo(U, V, 300, 24, .95); pin = ss(.42, .12, P[0]) * ss(.55, .95, P[2]) * ss(-.3, .5, zp + .4 * f1)
    P = wo(U, V, 120, 25, .95); pin2 = ss(.40, .10, P[0] * (1 + .3 * f1)) * ss(.74, .98, P[2]) * ss(-.2, .6, zp + .4 * f1)
    h = h + (1 - .7 * fr) * (.0011 * f2 + .00045 * g2) - (1 - fr) * (.0035 * pin + .0075 * pin2) + .0002 * g1
    timer('细皮')
    rel = np.clip((h - blur(h, 40)) / .017, -1.6, 1.6); r2 = np.clip((h - blur(h, 9)) / .0052, -1.6, 1.6)
    # ---- 颜色：灰色风化壳
    n = np.clip(.5 + .5 * fb(U, V, 8, 31, 5) + .10 * f1, 0, 1)
    c = ramp(n, [(0, '#8f8c83'), (.25, '#a39e92'), (.5, '#afa99a'), (.75, '#a09c91'), (1, '#b9b1a0')])
    c = lum(c, 1 + .13 * f1 + .10 * f2 + .05 * g1 + .05 * g2)
    warm = ss(.15, .8, fb(U, V, 7, 32, 5) + .3 * f1)
    c = over(c, '#b29a76', .42 * warm)
    c = over(c, '#c9c4b6', .55 * ss(.35, 1.3, .6 * rel + .55 * r2 + .3 * f1))          # 石脊磨白
    c = over(c, '#66645d', .55 * ss(.25, 1.35, -.55 * rel - .45 * r2 + .25 * f1))       # 坑底积灰
    # 蓝藻黑膜：竖向宽窄不一的墨带，叠加顺坡细流
    sx, _ = slopes(blur(h, 5), px)
    s0 = paths_src(rng, h, N, 5200, zf, U, V)
    dr = drip(sx, s0, 560, .22, .80); dr = blur(dr, 3.2); dr = dr / np.percentile(dr, 97)
    us = U + .006 * fb(U, V, 9, 70, 3, fy=5)
    ink = .62 * fb(us, V, 17, 71, 4, fy=2) + .45 * fb(us, V, 62, 72, 3, fy=5) + .35 * fb(U, V, 5, 33, 4)
    k = ss(.18, 1.10, ink + .50 * np.minimum(dr, 1.3) + .22 * f1 - .16 * r2 - .10 * rel)
    c = mix(c, ramp(np.clip(.5 + .5 * f1, 0, 1), [(0, '#40403c'), (.6, '#58564f'), (1, '#6e6a5e')]), (.78 * k * (1 - .6 * fr))[..., None])
    # 钙质白痕、铁锈黄痕
    s1 = paths_src(rng, h, N, 500, -zf, U, V)
    d3 = drip(sx, s1, 420, .25, .8); d3 = blur(d3, 3); d3 = d3 / max(np.percentile(d3, 99), 1e-6)
    c = over(c, '#cfc8b8', .45 * ss(.2, 1.1, d3 + .2 * f1) * (1 - k))
    s2 = paths_src(rng, h, N, 380, zp, U, V)
    d4 = drip(sx, s2, 420, .25, .8); d4 = blur(d4, 4); d4 = d4 / max(np.percentile(d4, 99), 1e-6)
    c = over(c, '#a07c55', .34 * ss(.2, 1.1, d4 + .2 * f1))
    timer('岩色')
    # 较新的断面：米黄到浅灰，各块新旧不一，旧的已经发灰
    a = ramp(np.clip(age + .18 * fb(U, V, 13, 34, 4), 0, 1), [(0, '#c3b395'), (.35, '#bba98a'), (.7, '#b3aa97'), (1, '#c4a884')])
    a = lum(a, 1 + .09 * f1 + .09 * f2 + .05 * g1)
    a = over(a, '#96928a', .30 + .60 * ss(-.2, .6, fb(U, V, 24, 35, 5) + .25 * f1 + .9 * (frac(age, 7.3) - .5)))
    c = mix(c, a, (fr * (.85 - .45 * age))[..., None])
    # ---- 壳状地衣：灰白、灰绿、近黑，瓣状边
    K = colony(U + .003 * fb(U, V, 30, 36, 3), V + .003 * fb(U, V, 30, 37, 3), 62, 38, rel, [(.90, 0, 1.25), (.055, .25, .72), (.045, .1, .70)], .5, 1.6)
    ce = tile / 62; e = np.where(K[3] > 0, (K[1] - K[0]) * .5 * ce, -1.)
    kl = ss(-.0005, .0025, e) * ss(.75, .35, fr) * ss(-.9, .1, rel) * (.55 + .45 * ss(-.4, .3, f1 + .5 * f2))
    pale = K[3] == 1
    li = np.where(pale[..., None], ramp(K[2], [(0, '#c3c4ba'), (.5, '#b1b5a6'), (.8, '#a3a88f'), (1, '#c9c2a6')]), ramp(K[2], [(0, '#444440'), (.6, '#54524b'), (1, '#6d6448')]))
    li = lum(li, 1 + .10 * f2 + .12 * f1 - .16 * ss(.004, .012, e) * ss(.2, .6, pn(U, V, 420, 39)))
    c = mix(c, li, (.80 * kl)[..., None])
    c = over(c, '#d3d2c8', .45 * kl * pale * ss(.0045, .0010, e))
    h = h + .0009 * kl
    # ---- 裂缝、针坑压暗；裂缝里一点锈色
    c = over(c, '#8d6e4a', .35 * ss(.02, .35, blur(ck, 5)) * ss(-.2, .6, f0 + f1))
    c = lum(c, (1 - .62 * ck) * (1 - .40 * pin) * (1 - .52 * pin2))
    c = flatten(c, N / 8, .75)
    rough = .90 + .05 * f1 - .12 * fr - .05 * k
    timer('地衣与收色')
    finish('cliff', blur(h.astype(np.float32), .95), np.clip(c, 0, 1), blur(rough.astype(np.float32), .8), px, out, bump=1., aor=.22, aok=1.1, lim=2.6)


def frac(a, k):
    return np.modf(a * k)[0]


def lum(c, k):
    return c * k[..., None].astype(np.float32)


def paths_src(rng, h, N, n, zone, U, V):
    """水痕源头：挑凹处、檐口下，成簇分布。列：x y 浓度 长度系数。"""
    low = ss(0., 1.4, (blur(h, 18) - h) / .006) * ss(-.3, .6, zone + .5 * fb(U, V, 16, 90, 3)) + .01
    p = scatter(rng, n, low, N)
    return np.concatenate([p, rng.uniform(.3, 1.2, (n, 1)), rng.random((n, 1)) ** 1.6 * .9 + .1], 1)


if __name__ == '__main__':
    out, pv = sys.argv[1], sys.argv[2]
    cliff(out)
    wall_preview(out, pv, 'cliff', 4.8, 1.25); maps_sheet(out, pv, 'cliff'); zoom(out, pv, 'cliff', 1.25)
    timer('预览')
