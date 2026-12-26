"""真鲨科的近亲：灰礁鲨、银鳍鲨、长鳍真鲨、虎鲨。
头、口、鳃、皮肤的做法沿用 reefshark.py，这里换轮廓、鳍形和花纹。体轴坐标 f 为距吻端 %，全长 100。
"""
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import reefshark as R
from _sharkkit import *

# 鳍的控制点：前缘、后缘。后缘带游离的后角
D1 = ([(31.3, 5.0), (30.9, 6.8), (32.3, 9.0), (34.4, 11.4), (37.1, 14.1), (39.6, 16.2), (41.2, 17.2), (42.1, 17.45)],
      [(40.2, 5.0), (41.0, 6.6), (43.0, 7.25), (45.3, 7.5), (45.5, 7.75), (43.9, 8.75), (42.3, 10.2), (41.5, 12.1), (41.25, 14.2), (41.6, 15.9), (42.15, 17.0), (42.1, 17.45)])
D2 = ([(62.3, 1.8), (61.9, 3.9), (62.9, 5.0), (64.4, 6.3), (66.0, 7.2), (67.0, 7.5)],
      [(66.2, 1.8), (66.9, 3.45), (68.6, 3.55), (70.6, 3.6), (70.2, 4.0), (68.2, 4.7), (67.0, 5.6), (66.7, 6.6), (67.0, 7.5)])
AN = ([(62.6, -1.6), (62.2, -3.4), (63.3, -4.8), (65.0, -6.3), (66.6, -7.5), (67.5, -8.0)],
      [(66.6, -1.6), (67.3, -2.75), (69.2, -2.85), (71.0, -3.0), (70.6, -3.5), (68.4, -4.1), (67.0, -5.0), (66.8, -6.4), (67.5, -8.0)])
TAIL = ([(84.6, -11.6), (81.9, -9.9), (79.2, -7.3), (76.8, -4.4), (75.0, -2.0), (74.3, .2), (75.2, 2.4), (78.6, 4.5), (83.0, 7.1), (88.0, 10.1), (93.0, 13.1), (96.8, 15.4), (98.4, 16.6)],
        [(84.6, -11.6), (84.7, -9.9), (83.9, -7.4), (83.1, -4.4), (82.9, -1.6), (83.5, .8), (85.2, 3.2), (88.2, 6.3), (91.4, 9.3), (93.7, 11.3), (94.25, 11.75), (94.6, 11.45), (96.4, 11.9), (98.1, 13.2), (98.9, 15.0), (98.4, 16.6)])
PEC = ([(.4, -2.6), (.1, 0), (-1.2, 3.2), (-3.2, 6.8), (-6.0, 10.6), (-9.6, 14.5), (-12.6, 16.9), (-13.9, 17.6)],
       [(-4.8, -2.6), (-5.6, -.2), (-7.6, .55), (-9.6, 1.15), (-10.0, 1.9), (-9.5, 3.6), (-9.4, 6.6), (-10.1, 10.0), (-11.8, 13.8), (-13.3, 16.5), (-13.9, 17.6)])
PEL = ([(.3, -1.6), (0, 0), (-1.0, 1.7), (-2.6, 3.6), (-4.5, 5.2), (-5.5, 5.85)],
       [(-3.6, -1.6), (-4.4, -.1), (-6.0, .35), (-7.4, .7), (-7.5, 1.25), (-6.7, 2.2), (-5.9, 3.6), (-5.5, 5.0), (-5.5, 5.85)])
GREY = dict(ridge='#4e4f4d', back='#686a68', flank='#8b8c88', belly='#efede7', black='#141518', pale='#e4e2dc', gum='#a4776c', deep='#1a100f', gill='#3b2c28')


def species(name, L, paint_fin, cols={}, d1=D1, d2=D2, an=AN, tail=TAIL, pec=PEC, pel=PEL, d1_top=17.5, pec_span=17, girth=(1, 1), snout=None, eye=None,
            mouth=None, wedge=.35, yb=None, extra_skin=None, dihedral=24, roots=None):
    g, u, X0 = R.__dict__, L / 100, R.X0
    top0, bot0, wid0, mid0 = R.top, R.bot, R.wid, R.mid
    g.update(L=L, u=u)
    fat = lambda f: smoothstep(3, 16, f) * smoothstep(76, 56, f)
    sn = snout or (lambda f: (1, 1, 1))
    mk = lambda fn, k, j: (lambda f: mid0(f) + (fn(f) - mid0(f)) * (1 + (k - 1) * fat(np.asarray(f, float))) * sn(np.asarray(f, float))[j])
    g.update(top=mk(top0, girth[0], 0), bot=mk(bot0, girth[0], 1))
    g['wid'] = lambda f: wid0(f) * (1 + (girth[1] - 1) * fat(np.asarray(f, float))) * sn(np.asarray(f, float))[2]
    if eye: g['EYE'] = eye
    if mouth:
        g['MW'] = mouth[1]; f0 = mouth[0]
        g['mouth_f'] = lambda z: f0 + 4.4 * (np.minimum(np.abs(z), R.MW + .6) / R.MW) ** R.MP
    g['C'].update({k: rgb(v) for k, v in {**GREY, **cols}.items()})
    wh = R.wedge_h
    g['wedge_h'] = lambda F: wh(F) * wedge
    if yb: g['yb'] = curve(*yb)
    skin0 = R.skin
    if extra_skin:
        def skin(P, N, F, Y, Z):
            c, dark, n1, n2 = skin0(P, N, F, Y, Z)
            return extra_skin(c, dark, n1, n2, P, F, Y, Z), dark, n1, n2
        g['skin'] = skin

    def make_fins(body):
        out = [R.upright('d1', *d1, lambda r: .62 * (1 - r) ** .8 + .10, 3, rough_te=.10, seed=3, root=(7.4, d1_top)),
               R.upright('d2', *d2, lambda r: .30 * (1 - r) ** .8 + .06, 3, rough_te=.06, seed=5, wave=.08, root=(4.0, 8.15)),
               R.upright('an', *an, lambda r: .32 * (1 - r) ** .8 + .06, 4, rough_te=.06, seed=8, wave=.08, root=(3.5, 8.0), up=-1)]
        A, B = path([(-a, b) for a, b in tail[0]], .008), path([(-a, b) for a, b in tail[1]], .0035)
        w, h = dims(R.RECT['tail'])
        thick = curve([0, .06, .2, .33, .45, .7, 1], [.05, .22, .55, .8, .5, .3, .05])
        P, r, c = fin_tube(A, B, thick, w, h, lambda a, b, n: np.stack([(X0 + a) * u, b * u, n * u], -1), edge=.035,
                           camber=lambda R_, C_, a, b: .10 * np.sin(a * .5 + 1) * C_ + .05 * noise(np.stack([a, b, 0 * a + 4], -1), 4, 9))
        T = Tube('tail', P, R.RECT['tail'], 5, pole=(True, True), r=r, c=c)
        q = np.hypot(P[..., 0] / u - (X0 - 75), (P[..., 1] / u) * .9)
        T.rig[..., 1] = np.clip((q - 2.5) / 23, 0, 1) ** 1.1 * (.7 + .3 * c)
        out.append(T)
        for s in (1, -1):
            z = float(g['wid'](21.6)) - .75; y = -4.35 * girth[0]
            out.append(paired('pr' if s > 0 else 'pl', R.RECT['pr' if s > 0 else 'pl'], s, ((X0 - 21.6) * u, y * u, z * u), *pec,
                              lambda r: .80 * (1 - r) ** .85 + .09, 1 if s > 0 else 2, u, dihedral + 1.5 * s, 9, pec_span, seed=s + 2))
        for s in (1, -1):
            out.append(paired('vr' if s > 0 else 'vl', R.RECT['vr' if s > 0 else 'vl'], s, ((X0 - 46.6) * u, float(g['bot'](47)) * .9 * u, 2.6 * u), *pel,
                              lambda r: .36 * (1 - r) ** .85 + .06, 6, u, 38 + 2 * s, 4, 5.85, seed=s + 5, droop=.012, edge=.03, camber=0))
        return out
    g['make_fins'] = make_fins

    paint0 = R.paint
    def paint(T, d):
        if isinstance(T, Eye) or T.name in ('body', 'teeth'):
            return paint0(T, d)
        P, N = d['P'], d['N']
        F, Y, Z = X0 - P[:, 0] / u, P[:, 1] / u, P[:, 2] / u
        c0, dark, n1, n2 = R.skin(P, N, F, Y, Z)
        own = smoothstep(.75, 1.9, d['lift']) if T.name not in ('vr', 'vl') else smoothstep(.4, 5.5, d['lift'] + .8 * n1)
        base = mix(R.C['back'], R.C['flank'], .25) * (1 + .08 * n1 + .07 * n2)[:, None]
        b = d.get('b', 0 * F)
        if T.name in ('pr', 'pl', 'vr', 'vl'):
            base = mix(base, R.C['belly'] * (.97 + .03 * n2)[:, None], smoothstep(.15, -.25, N[:, 1])[:, None])
        elif T.name == 'an':
            base = mix(base, R.C['pale'] * .92, .55)
        elif T.name == 'tail':
            base = mix(c0, base, smoothstep(77, 82, F + .3 * np.abs(Y))[:, None])
        j = .45 * n1 + .22 * n2
        c = paint_fin(T.name, base, F, Y, b, d['r'], d['c'], j, n1, n2, P, N)
        ray = np.sin((F * .55 + .12 * n2 + Y * .5 + b * .9) * tau / .30) * np.clip(.55 + n1, 0, 1)
        c = c * (1 + .016 * ray * smoothstep(.35, .8, d['c']))[:, None]
        return mix(c0, c, own[:, None]), .50 + .05 * n2
    g['paint'] = paint
    head = ((X0 - 9) * u, -.5 * u, 0)
    sets = dict(side=dict(views=((0, 0, 1.02),), size=(1500, 620), ortho=True), all=dict(views=((0, 0), (0, 89.9), (0, -89.9), (35, 18)), size=(1000, 480)),
                head=dict(views=((0, 2, 4.6, head), (50, -20, 4.6, head)), size=(900, 640)), swim=dict(views=((52, 8), (140, 14), (215, -10), (-20, -24)), size=(1000, 560)))

    if VIEW:
        lods, tex, doc = load_model(name); return review(name, lods, tex, sets, SHOTS or ['side'])
    parts, span = R.build(); tick('高模')
    if CLAY:
        m = clay_mesh(parts, 1)
        for k in SHOTS or ['side']: shoot(name + '_clay_' + k, m, None, **sets[k])
        return
    lods = R.meshes(parts, span); tick('减面')
    patch = Eye('teeth', (0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1), 1, 1, .1, R.RECT['teeth'], 10, (0, 0, 0, 0))
    pt = lambda T, d: (ramp(d['t'], [(0, '#c9b9a4'), (.3, '#e9e3d5'), (1, '#f6f4ee')]), .22) if T is patch else paint(T, d)
    mi = lambda T, d: np.zeros(len(d['P'])) if T is patch else R.micro(T, d)
    tex = bake_atlas(parts + [patch], lods[0], 1024 if FAST else SZ, pt, mi, nres=1024); tick('贴图')
    audit(name, lods)
    if EXPORT:
        hi, lo = span
        J = lambda f, y, z: [round((X0 - f) * u, 4), round(y * u, 4), round(z * u, 4)]
        export(name, lods, tex, rig='fish', length=L, nose=round(hi, 4), tail=round(lo, 4), speed=1.0,
               joints={'1': J(23.5, -4.6, 5.6), '2': J(23.5, -4.6, -5.6), '5': J(74, 0, 0), '7': J(12.2, -1.6, 0)})
    review(name, lods, tex, sets, SHOTS or ['side']); tick('完')
