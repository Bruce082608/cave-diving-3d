"""灰礁鲨（Carcharhinus amblyrhynchos），全长 1.75 米。帕劳外礁最常见的鲨鱼。
粗壮，背灰腹白；尾鳍整条后缘一道宽黑边，是最可靠的辨认点；胸鳍、第二背鳍、臀鳍梢部发黑，第一背鳍没有黑尖。
"""
from _requiem import *


def fin(n, c, F, Y, b, r, cc, j, n1, n2, P, N):
    K = R.C['black']
    if n == 'tail':
        k = smoothstep(.60, .80, cc + .10 * j) * smoothstep(78.5, 81, F)
        k = np.maximum(k, smoothstep(92.5, 95, F + .4 * j))
        return mix(c, K, (.96 * k)[:, None])
    if n == 'd1':
        return mix(c, R.C['pale'], (.38 * smoothstep(.86, .97, cc + .03 * j) * smoothstep(8, 10, Y))[:, None])
    if n == 'd2': k = smoothstep(4.6, 6.4, Y + .5 * j)
    elif n == 'an': k = smoothstep(4.6, 6.4, -Y + .5 * j)
    elif n in ('pr', 'pl'):
        k = np.maximum(smoothstep(12.6, 15.2, b + j), .9 * smoothstep(.84, .96, cc + .03 * j) * smoothstep(4, 10, b))
    else: k = np.maximum(smoothstep(4.0, 5.2, b + .4 * j), .7 * smoothstep(.86, .97, cc) * smoothstep(1, 3, b))
    return mix(c, K, (.93 * k)[:, None])


if __name__ == '__main__':
    species('greyreef', 1.75, fin, girth=(1.10, 1.12), cols=dict(ridge='#55544f', back='#706e66', flank='#94928a'))
