"""鼬鲨，俗称虎鲨（Galeocerdo cuvier），全长 3.8 米。
吻又宽又钝，头胸粗大，往后迅速收细；体侧有竖条纹，成年后变淡；尾鳍上叶细长。
"""
from _requiem import *

D = ([(29.6, 5.0), (29.2, 6.8), (30.8, 9.0), (33.2, 11.4), (36.0, 13.8), (38.4, 15.6), (40.0, 16.4), (41.0, 16.5)],
     [(39.4, 5.0), (40.4, 6.6), (43.2, 7.0), (46.4, 7.1), (46.6, 7.35), (44.0, 8.3), (42.0, 9.8), (41.0, 11.6), (40.6, 13.6), (40.8, 15.4), (41.0, 16.5)])
T = ([(82.6, -9.6), (80.4, -8.3), (78.2, -6.2), (76.2, -3.8), (74.8, -1.8), (74.2, .2), (75.2, 2.4), (78.8, 4.9), (83.4, 8.0), (88.4, 11.5), (93.4, 15.1), (97.2, 17.8), (98.8, 19.0)],
     [(82.6, -9.6), (82.5, -8.2), (81.7, -6.0), (81.1, -3.6), (81.0, -1.2), (81.8, 1.2), (84.0, 4.1), (87.4, 7.6), (90.9, 11.0), (93.6, 13.4), (94.2, 13.9), (94.6, 13.6), (96.6, 14.4), (98.5, 15.7), (99.4, 17.4), (98.8, 19.0)])


def stripes(c, dark, n1, n2, P, F, Y, Z):
    s = np.sign(Z) + (Z == 0)
    w = fbm(P * [1, .35, 1] + s[:, None] * 3.1, .07 * R.L, 81, 3)
    q = F + 1.0 * w + .25 * (Y - 1)
    k = np.sin(q * tau / 3.35 + .9 * np.sin(q * .37 + s)) + .75 * fbm(P * [1, .30, 1], .035 * R.L, 82, 3)
    a = smoothstep(.25, .75, k) * smoothstep(17, 27, F) * smoothstep(-2.8, -.4, Y + .9 * w) * (1 - .45 * smoothstep(5.0, 7.5, Y))
    brk = smoothstep(-.55, -.1, fbm(P * [.5, 1, 1], .045 * R.L, 83, 3))       # 条纹断成一段一段
    c = mix(c, R.C['ridge'] * .55, (.62 * a * brk * dark)[:, None])
    spot = smoothstep(.36, .5, fbm(P, .013 * R.L, 84, 2)) * smoothstep(12, 20, F) * smoothstep(5.2, 6.6, Y)
    return mix(c, R.C['ridge'] * .55, (.4 * spot)[:, None])


def fin(n, c, F, Y, b, r, cc, j, n1, n2, P, N):
    if n == 'tail': c = stripes(c, np.ones(len(F)), n1, n2, P, np.minimum(F, 70 + (F - 70) * 1.2), Y * .2 + 2, P[:, 2])
    k = smoothstep(.80, .97, cc + .03 * j)
    return mix(c, c * .66, (.6 * k)[:, None])


if __name__ == '__main__':
    k = lambda f, a, w: 1 + a * np.exp(-(np.asarray(f, float) / w) ** 2)
    thin = lambda f: 1 - .13 * bump01(f, 48, 60, 72, 78)
    species('tiger', 3.8, fin, d1=D, tail=T, d1_top=16.5, girth=(1.13, 1.20), eye=(7.3, 1.5, .60, .56), mouth=(4.7, 5.6), extra_skin=stripes, wedge=.2,
            snout=lambda f: (k(f, .26, 6) * thin(f), k(f, .34, 7) * thin(f), (1 + .40 * np.exp(-(f / 8.5) ** 2) + .10 * smoothstep(20, 9, f)) * thin(f)),
            cols=dict(ridge='#3d4245', back='#5d6466', flank='#878d8b', belly='#eceae2'))
