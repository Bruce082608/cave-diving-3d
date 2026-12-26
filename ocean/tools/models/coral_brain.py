"""脑珊瑚两种：a 扁脑/迷纹珊瑚（细密回旋的脊，绿谷褐脊，0.6 m 丘）；b 大沟的合叶珊瑚（宽谷厚脊，0.35 m）。
纹路是曲面上的反应扩散，脊宽处处一致；整座丘用一张不带接缝的贴图。
用法：coral_brain.py [a|b] [quick|export] [lod]"""
from _hardcoral import *

N = 1024


def dome(n, R, H, seed, lump, under=1.98, low=.06):
    """丘面位置图。边缘包到底下并收进去，最外一圈是死骨架。"""
    x, z = square_disc(n)
    r, a = np.hypot(x, z), np.arctan2(z, x)
    ph = r * under
    d = np.stack([np.sin(ph) * np.cos(a), np.cos(ph), np.sin(ph) * np.sin(a)], -1)
    q = d * np.array([1, .8, 1])
    k = 1 + lump * (noise(q, .85, seed) + .55 * noise(q, .42, seed + 1) + .22 * noise(q, .2, seed + 2))
    foot = 1 - .10 * smoothstep(1.45, under, ph)
    P = d * np.stack([R * k * foot, H * k, R * k * foot], -1)
    P[..., 1] = np.where(P[..., 1] < 0, P[..., 1] * low / (H * abs(math.cos(under))), P[..., 1])
    return P, r


def dead(P, seed):
    """丘脚的老骨架：藻垫、粉色壳状藻、泥沙。返回颜色与起伏。"""
    a, b, f = fbm(P, .05, seed, 3), noise(P, .028, seed + 5), noise(P, .0035, seed + 7)
    c = ramp(a * .5 + .5, [(0, '#3f3b28'), (.45, '#665c40'), (.75, '#857a5c'), (1, '#9d9478')])
    c = mix(c, rgb('#a6717d') * (1 + .15 * f)[..., None], (smoothstep(.15, .5, b) * .8)[..., None])
    return c * (1 + .13 * f)[..., None], a * .004 + f * .0005


SETS = dict(
    a=dict(seed=4, R=.30, H=.275, lump=.10, period=.0125, high=.0048, amp=.3, cut=-.05, groove=.55, tris=9000, coarse=((31, .5), (13, 0)),
           ridge='#94724a', crest='#bd9a6c', wall='#77703f', valley='#7f9c50', valley2='#8a8450', floor='#a3bb70', spot=(.8, .5, .3)),
    b=dict(seed=8, R=.172, H=.150, lump=.13, period=.029, high=.0125, amp=.9, cut=0, groove=1, tris=9000, coarse=((31, .8), (13, .5)),
           ridge='#84503c', crest='#b57f60', wall='#5e4c38', valley='#718a66', valley2='#7f8462', floor='#a5b98e', spot=(-.7, .35, -.6)))


def paint(key, P, f, rim):
    """返回 颜色、起伏（米）、粗糙度。f 为脊谷场，rim 0 中心 → 1 边缘。"""
    S = SETS[key]; seed = S['seed']; n = P.shape[0]
    grain = pnoise((n, n), 3.2, seed + 40, 2)
    big, mid = noise(P, .16, seed + 41), noise(P, .06, seed + 42)
    big_ = key == 'b'
    px = np.median(np.linalg.norm(np.diff(P, axis=1), axis=-1))
    d = np.where(f > S['cut'], ndi.distance_transform_edt(f > S['cut']), -ndi.distance_transform_edt(f <= S['cut'])) * px
    ds = ndi.gaussian_filter(d, 2.0 if big_ else 1.3)       # 到脊边线的有向距离（米），脊内为正
    slope = np.hypot(*np.gradient(ds)) / px
    w = S['period'] / 4                                     # 半脊宽
    mid_ = ndi.gaussian_filter(np.clip((.72 - slope) / .4, 0, 1), 1.5 if big_ else 1.0)
    ax = mid_ * smoothstep(w * .45, w * .8, ds)             # 脊顶中线：两壁之间的沟
    vl = mid_ * smoothstep(-w * .45, -w * .9, ds)           # 谷底中线
    st = streaks(ds, P, seed + 43, 7.0 if big_ else 5.0, 13 if big_ else 9, 11)      # 横过整条脊的隔片
    st2 = streaks(ds, P, seed + 44, 3.6, 8, 7) if big_ else 0 * st
    d1, _, _ = worley(P, .0125 if big_ else .0072, seed + 45, .6)                    # 谷底的口
    mouth, ring = smoothstep(.17, .08, d1) * vl, np.exp(-((d1 - .20) / .06) ** 2) * vl
    up = smoothstep(-w * (.75 if big_ else 1.15), w * (.75 if big_ else .85), ds)
    k = S['high'] / .0125
    h = S['high'] * (up ** .9) - (.0016 * ax * S['groove'] + .0010 * vl + mouth * .0016) * k
    h = h + (st * .0009 * smoothstep(-w * 1.1, w * .2, ds) + st2 * .0003) * (k if big_ else .55)
    h = ndi.gaussian_filter(h, .8)
    green = np.clip(.5 + .9 * big + .5 * mid, 0, 1)[..., None]
    c = mix(mix(rgb(S['valley2']), rgb(S['valley']), green), rgb(S['wall']), smoothstep(-w * .65, -w * .05, ds)[..., None])
    c = mix(c, rgb(S['ridge']), smoothstep(-w * .05, w * .45, ds)[..., None])
    c = mix(c, rgb(S['crest']), (smoothstep(w * .35, w * .85, ds) * .8)[..., None])
    c = mix(c, rgb(S['floor']) * (.82 + .18 * green), (vl * .75)[..., None])
    c = mix(c, rgb(S['wall']) * .75, (ax * .55 * S['groove'])[..., None])
    c = mix(c, rgb(S['floor']) * 1.2, (ring * .7)[..., None]); c = mix(c, c * .35, (mouth * .85)[..., None])
    c = c * (1 + st * (.26 if big_ else .30) * smoothstep(-w * 1.2, 0, ds) + st2 * .08)[..., None]
    c = c * (1 + grain * .05 + big * .10 + mid * .07)[..., None] * (1 + big[..., None] * np.array([.07, .0, -.05]))
    cav = h - ndi.gaussian_filter(h, n / 1024 * (4 if key == 'a' else 9), mode='nearest')
    c = c * np.clip(1 + cav / S['high'] * (.42 if key == 'a' else .60), .64, 1.16)[..., None]
    rough = np.clip(.60 - .10 * up + .05 * grain, .3, .9)
    # 丘脚老骨架，外加一小块死斑
    dc, dh = dead(P, seed + 60)
    edge = smoothstep(.80, .86, rim + .035 * noise(P, .045, seed + 61) + .02 * mid)
    spot = np.array(S.get('spot', (.8, .5, .3))); spot = spot / np.linalg.norm(spot) * np.array([S['R'], S['H'], S['R']])
    sd = np.linalg.norm(P - spot, axis=-1) / S['R'] + .13 * noise(P, .05, seed + 62) + .07 * noise(P, .02, seed + 63)
    edge = np.maximum(edge, smoothstep(.20, .16, sd))
    lip = np.exp(-((edge - .25) / .22) ** 2) * (edge > .01)     # 活体边缘一圈浅色
    c = mix(c, rgb(S['floor']) * 1.05, (lip * .45)[..., None])
    c = mix(c, dc, edge[..., None])
    h = h * (1 - edge * .75) + dh * edge
    return np.clip(c, 0, 1), h, mix(rough, .92, edge)


def make(key):
    S = SETS[key]; t0 = time.time()
    surf = lambda n: dome(n, S['R'], S['H'], S['seed'], S['lump'])[0]
    P1 = surf(N)
    f = cached(('brain', key, S['R'], S['H'], S['seed'], S['lump'], S['period']), lambda: meander(surf, S['period'], S['seed'], 6000))
    print('纹路', round(time.time() - t0, 1), 's')
    K = 2
    P, rim = dome(N * K, S['R'], S['H'], S['seed'], S['lump'])
    f = up2(f, N * K)
    c, h, rough = paint(key, P, f, rim)
    n = surf_normalmap(P, h)
    A = Atlas(N)
    A.put(0, 0, *shrink3((c, n, rough), K))
    tex = A.done(1024)
    lods = sheet_lods(P1, shrink(h, K) * S['amp'], S['tris'], S['coarse'])
    print('网格', round(time.time() - t0, 1), 's')
    return S, tex, lods


if __name__ == '__main__':
    for key in [k for k in SETS if k in sys.argv] or list(SETS):
        S, tex, lods = make(key)
        check(key, lods)
        tint = take_tint(lods, ao_lods(lods, S['R'] * .55, 24 if QUICK else 48))
        name = 'coral_brain_' + key
        if not QUICK:
            export(name, lods, tex, tint, rig='static', length=round(float(lods[0].v[:, 1].max()), 3), width=round(S['R'] * 2, 2))
        if not NOPREV:
            H = S['H']
            preview(name, lods[0], tex, tint[0], views=((30, 16), (120, 45), (210, -4), (20, 30, 4.5, (.1 * S['R'], H * .72, .62 * S['R']))), size=700)
        if 'lod' in sys.argv:
            lodview(name, lods, tint, tex)
