"""长鳍真鲨（Carcharhinus longimanus，远洋白鳍鲨），全长 2.5 米。
第一背鳍又高又圆，胸鳍长如船桨，梢部都是斑驳的白；第二背鳍、臀鳍梢部有黑斑。背部古铜灰。
"""
from _requiem import *

D = ([(30.8, 5.0), (30.2, 6.8), (30.9, 10.0), (32.5, 13.6), (34.9, 17.2), (37.7, 19.9), (40.0, 20.9), (41.7, 20.5)],
     [(40.4, 5.0), (41.2, 6.6), (43.4, 7.2), (45.9, 7.4), (46.2, 7.7), (44.5, 8.8), (43.2, 11.0), (42.8, 14.0), (43.0, 17.0), (42.8, 19.4), (41.7, 20.5)])
PC = ([(.4, -2.6), (.1, 0), (-1.3, 4), (-3.4, 9), (-6.2, 14), (-9.4, 18.8), (-12.2, 21.8), (-14.6, 22.9), (-16.6, 22.0)],
      [(-5.4, -2.6), (-6.4, -.2), (-8.8, .6), (-11.0, 1.3), (-11.6, 2.4), (-11.3, 5), (-11.8, 9), (-13.4, 14), (-15.8, 18.6), (-17.1, 20.8), (-16.6, 22.0)])


def fin(n, c, F, Y, b, r, cc, j, n1, n2, P, N):
    W, K = R.C['pale'] * 1.04, R.C['black']
    m = .9 * fbm(P, .035 * R.L, 91, 4) + .5 * fbm(P, .012 * R.L, 92, 3)
    if n == 'tail': h = np.maximum(smoothstep(-1.2, 1.2, F - 90.5 + 2.6 * m), smoothstep(-1, 1, -Y - 7.6 + 2.2 * m))
    elif n == 'd1': h = smoothstep(-1.1, 1.1, Y - 15.6 + 2.4 * m)
    elif n in ('pr', 'pl'): h = smoothstep(-1.4, 1.4, b - 16.0 + 3.2 * m)
    elif n in ('vr', 'vl'): h = smoothstep(-.5, .5, b - 4.3 + m)
    else:
        t = Y if n == 'd2' else -Y
        return mix(c, K, (.85 * smoothstep(4.9, 6.2, t + .8 * m))[:, None])
    speck = smoothstep(.42, .62, fbm(P, .010 * R.L, 93, 3)) * (1 - h) * smoothstep(-6, -1, (b - 16) if n in ('pr', 'pl') else (Y - 15.6))
    return mix(c, W, (np.clip(h + .5 * speck, 0, 1) * .95)[:, None])


if __name__ == '__main__':
    species('longfin', 2.5, fin, d1=D, d1_top=20.9, pec=PC, pec_span=22.5, dihedral=20, girth=(1.12, 1.14), eye=(8.0, 1.15, .66, .56),
            snout=lambda f: (1 + .10 * smoothstep(9, 2, f), 1 + .10 * smoothstep(9, 2, f), 1 + .10 * smoothstep(9, 2, f)),
            cols=dict(ridge='#574e42', back='#75695a', flank='#9b8e7a', belly='#ece7da', pale='#efece3'))
