from gw import *
from gcliff import lum, frac, paths_src

# 洞穴石灰岩：水流溶蚀的贝窝（5–15 厘米，脊尖、迎水一侧陡）、流石皮壳、方解石细脉、赭黄与锰黑染色、浮泥


def scoops(u, v, f, seed, R, px, base, dj):
    """贝窝：每个细胞中心放一个抛物面，取下包络，窝与窝之间自然留下尖脊。返回起伏与窝号随机数。"""
    W = wo(u, v, f, seed, .92)
    s = base + np.where(W[0] < .10, (W[2] - .5) * dj, .22)
    o, src = carve(s, R, px, src=True)
    return o, W[2].reshape(-1)[src.reshape(-1)].reshape(o.shape), (src // o.shape[0]).astype(np.float32), (src % o.shape[0]).astype(np.float32)


def cave(out):
    N, tile = 2048, 3.7
    px = tile / N
    rng = np.random.default_rng(51)
    U, V = grid(N)
    f0 = fb(U, V, 8, 1, 5); f1 = fb(U, V, 55, 2, 5); f2 = fb(U, V, 220, 3, 3)
    g1 = blur(rng.standard_normal((N, N)).astype(np.float32), .9); g1 /= g1.std()
    g2 = blur(rng.standard_normal((N, N)).astype(np.float32), 2.2); g2 /= g2.std()
    # ---- 贝窝：大小两种，按区域过渡；顺水流（+U）方向一侧缓
    u = U + .010 * fb(U, V, 9, 4, 3); v = V + .010 * fb(U, V, 9, 5, 3)
    base = .055 * fb(U, V, 4, 6, 3) + .012 * fb(U, V, 13, 7, 3)
    a, ia, ya, xa = scoops(u, v, 24, 8, .150, px, base, .030)
    b, ib, yb, xb = scoops(u, v, 45, 9, .085, px, base + .006, .013)
    z = ss(-.22, .22, fb(U, V, 5, 10, 4))
    h = mix(a, b, z); cid = np.where(z > .5, ib, ia)
    lean = blur(h, 3) - blur(h, 40)
    h = samp(h, U + 1.15 * lean / tile + .0016 * fb(U, V, 40, 11, 3), V + .25 * lean / tile + .0016 * fb(U, V, 40, 12, 3))
    cid = samp(cid, U + 1.15 * lean / tile, V)
    worn = ss(-.1, .5, fb(U, V, 6, 13, 4))                 # 磨圆的区域
    h = mix(h, blur(h, 9), .75 * worn)
    rel = np.clip((h - blur(h, 34)) / .0075, -1.6, 1.6); r2 = np.clip((h - blur(h, 8)) / .0016, -1.6, 1.6)
    timer('贝窝')
    # ---- 岩石细皮：贝窝里还有更小的浅坑、颗粒、少量溶孔
    P = wo(U + .002 * f1, V + .002 * f2, 170, 14, .95); pin = ss(.40, .08, P[0] * (1 + .5 * f2)) * ss(.88, 1., P[2]) * ss(-.1, .7, f0 + .4 * f1)
    h = h + .0021 * f1 + .0011 * f2 + .00026 * g2 + .00012 * g1 - .0045 * pin
    h = h - .0016 * np.maximum(fb(U, V, 95, 15, 2), 0) * (1 - worn)
    # ---- 层面与节理：几道细缝；方解石脉成组平行，略凸
    kd, _ = stroke(N, paths(rng, 11, N, (.08, .26), [(0., .20, .6), (math.pi / 2, .3, .4)], (1.6, 3.6), .3, .5, .3))
    ck = ss(0, .8, kd) * ss(-.6, .2, fb(U, V, 24, 16, 3))
    va = [(.62, .13, .5), (-.95, .15, .3), (1.45, .22, .2)]
    vd, _ = stroke(N, paths(rng, 46, N, (.08, .42), va, (1.3, 2.8), .16, .30, .30))
    v2, _ = stroke(N, paths(rng, 6, N, (.08, .24), va, (3.0, 5.0), .16, .30, .8))
    vn = np.maximum(ss(0, .6, vd) * .85, ss(0, .45, v2)) * ss(-.9, -.1, fb(U, V, 30, 17, 3))
    h = h - .008 * ck + .0012 * vn
    timer('脉与缝')
    # ---- 流石：薄膜状漫过贝窝，越厚越平，边缘渐薄；表面有竖褶和细密的横向小坎
    us = U + .030 * fb(U, V, 5, 20, 4)
    T = .50 * fb(us, V, 9, 121, 3, fy=5) + .46 * fb(us, V, 21, 22, 4, fy=8) + .10 * f1 - .10 * rel - .02
    film = ss(-.10, .55, T); kfw = ss(.10, .75, film)      # film 厚度，kfw 颜色与光泽
    cur = fb(us, V, 34, 23, 3, fy=5)
    hb = blur(h, 16)
    ph = (hb + .020 * cur + .012 * f0) / tile * 170 + V * 170   # 小坎沿等高线弯曲，周期取整数保证无缝
    gour = 1 - np.abs(((ph + .9 * fb(U, V, 26, 24, 4)) % 1) * 2 - 1)
    gk_ = ss(.0, .5, fb(U, V, 11, 25, 4)) * ss(.45, .9, film)
    hf = hb + .0050 + .0085 * cur * film + .0011 * gour ** 2 * gk_ + .0008 * f1 + .0003 * f2 + .0001 * g2
    h = mix(h, hf, film * .92)
    timer('流石')
    # ---- 颜色：奶油底，灰、赭按大小片过渡
    n = np.clip(.5 + .50 * f0 + .12 * f1 + .35 * (cid - .5), 0, 1)
    c = ramp(n, [(0, '#a59c8b'), (.25, '#b8ac95'), (.5, '#c5b89d'), (.75, '#bbab8e'), (1, '#cec2a8')])
    c = lum(c, 1 + .12 * f1 + .10 * f2 + .05 * g1 + .05 * g2 + .035 * r2)
    gy = ss(.05, .75, fb(U, V, 7, 30, 5) + .25 * f1); c = over(c, '#94908a', .50 * gy)
    oc = ss(.0, .85, fb(U + .02 * f0, V + .02 * fb(U, V, 8, 82, 4), 9, 131, 5) + .30 * f1 - .10 * rel); c = over(c, '#b08a58', .46 * oc)
    # 岩石里的生物碎屑残影：贝壳、有孔虫切面
    F = wo(U + .004 * fb(U, V, 50, 32, 2), V + .004 * fb(U, V, 50, 33, 2), 96, 34, .95)
    foss = ss(.34, .26, F[0]) * ss(.80, .84, F[2]) * (.55 + .45 * np.cos(F[0] * 34 + F[2] * 40)); c = over(c, '#dcd2bd', .42 * foss * (1 - gy * .5))
    c = over(c, '#d8cfbb', .24 * ss(.5, 1.6, .7 * r2 + .5 * rel + .8 * f1 + .4 * f0))                 # 窝脊发白
    c = over(c, '#8f7f65', .30 * ss(.2, 1.4, -.7 * rel - .2 * r2 + .6 * f1 + .4 * f0))                # 窝底积浮泥
    # 锰黑：薄膜状，边缘成树枝点
    uw = U + .02 * fb(U, V, 7, 80, 4); vw = V + .02 * fb(U, V, 7, 81, 4)
    mn = ss(.30, .95, fb(uw, vw, 10, 135, 6, .62) + .28 * f2 + .20 * rel); c = over(c, '#5b534a', .60 * mn * (1 - kfw))
    timer('岩色')
    # 水痕：铁锈与白色方解石
    sx, _ = slopes(blur(h, 5), px)
    d1 = drip(sx, paths_src(rng, h, N, 700, f0, U, V), 520, .3, .8); d1 = blur(d1, 4); d1 = d1 / max(np.percentile(d1, 99), 1e-6)
    c = over(c, '#a3703d', .40 * ss(.15, 1.1, d1 + .2 * f1) * (1 - .6 * kfw))
    d2 = drip(sx, paths_src(rng, h, N, 500, -f0, U, V), 480, .3, .8); d2 = blur(d2, 3); d2 = d2 / max(np.percentile(d2, 99), 1e-6)
    c = over(c, '#ddd5c4', .42 * ss(.15, 1.1, d2 + .2 * f1))
    c = over(c, '#ece6d8', .62 * vn)
    # 流石：奶白到蜜色，随竖褶深浅
    q = np.clip(.40 + .46 * fb(us, V, 17, 140, 4, fy=7) + .10 * cur + .10 * f0, 0, 1)
    a = ramp(q, [(0, '#d5cab4'), (.3, '#ccbb9a'), (.55, '#c0a47a'), (.8, '#ab8861'), (1, '#94714c')])
    a = lum(a, 1 + .06 * (gour - .5) * gk_ + .07 * f1 + .05 * f2 + .025 * g2 + .02 * g1)
    c = mix(c, a, (.72 * kfw)[..., None])
    # 浮泥
    si = ss(.25, 1.1, .5 * f0 + .35 * f1 - .45 * rel + .25 * g2 * .4); c = over(c, '#a4947a', .38 * si)
    c = lum(c, (1 - .60 * ck) * (1 - .42 * pin * (1 - kfw)))
    c = flatten(c, N / 11, .88)
    rough = .80 + .06 * f1 + .05 * gy - .16 * vn
    rough = mix(rough, .42 + .10 * np.clip(f1 + .5 * f2, -1, 1), kfw * .92)
    rough = mix(rough, .94, si * .75 * (1 - .5 * kfw))
    timer('收色')
    finish('cave', blur(h.astype(np.float32), .8), np.clip(c, 0, 1), blur(rough.astype(np.float32), .8), px, out, bump=1.12, aor=.22, aok=1.5, lim=2.4)


if __name__ == '__main__':
    out, pv = sys.argv[1], sys.argv[2]
    cave(out)
    wall_preview(out, pv, 'cave', 3.7, 1.05); maps_sheet(out, pv, 'cave'); zoom(out, pv, 'cave', 1.05)
    timer('预览')
