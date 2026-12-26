"""白边鳍真鲨，又叫银鳍鲨（Carcharhinus albimarginatus），全长 2.4 米。
深灰带铜色，身形修长；第一背鳍、胸鳍、尾鳍的梢部和整条后缘都镶着醒目的白边。
"""
from _requiem import *

D = ([(31.0, 5.0), (30.6, 6.8), (32.0, 9.0), (34.2, 11.5), (37.0, 14.2), (39.9, 16.5), (42.0, 17.7), (43.2, 18.1)],
     [(40.0, 5.0), (40.8, 6.6), (43.0, 7.2), (45.6, 7.4), (45.8, 7.65), (43.8, 8.6), (42.0, 10.1), (41.4, 12.0), (41.5, 14.2), (42.3, 16.4), (43.2, 17.7), (43.2, 18.1)])


def fin(n, c, F, Y, b, r, cc, j, n1, n2, P, N):
    W = R.C['pale'] * 1.06
    ed = lambda a, e: smoothstep(a, e, cc + .035 * j)
    if n == 'tail': k = np.maximum(ed(.80, .90) * smoothstep(79, 81, F), smoothstep(94.0, 95.6, F + .4 * j)); k = np.maximum(k, smoothstep(9.0, 10.2, -Y + .4 * j))
    elif n == 'd1': k = np.maximum(smoothstep(14.6, 15.6, Y + .5 * j), ed(.84, .93) * smoothstep(8.2, 9.4, Y))
    elif n in ('pr', 'pl'): k = np.maximum(smoothstep(14.3, 15.4, b + .6 * j), ed(.86, .94) * smoothstep(2.4, 4, b))
    elif n in ('vr', 'vl'): k = np.maximum(smoothstep(4.7, 5.2, b + .3 * j), ed(.86, .94) * smoothstep(1, 2, b))
    else: k = .55 * ed(.86, .95)
    c = mix(c, c * .72, (.5 * smoothstep(.25, .75, cc) * (1 - k))[:, None])
    return mix(c, W, (.97 * k)[:, None])


if __name__ == '__main__':
    species('silvertip', 2.4, fin, d1=D, d1_top=18.1, girth=(1.02, 1.05), eye=(8.1, 1.15, .74, .60), cols=dict(ridge='#3f403f', back='#55564f', flank='#7c7a70', pale='#efeeea'))
