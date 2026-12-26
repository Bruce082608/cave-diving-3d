"""整块雕出来的小件共用流程：距离场 → 减面 → 展 UV → 按空间位置上色 → 三级。"""
from _smalllife import *


def lump(fn, lo, hi, step, tris, paint, height, res=1024, bump=1., smooth=2, angle=70, nres=512):
    """fn 距离场；paint(P, N) → 颜色, 粗糙度；height(P, N) → 起伏（米）。返回 三级网格, 贴图。"""
    g = from_sdf(fn, lo, hi, step, smooth)
    print('原型', g.tris)
    a = decimate(g, tris[0] * 3) if g.tris > tris[0] * 4 else g
    a = unwrap(decimate(a, tris[0]), angle, .006)
    lods = [wrap(a)]
    for n in tris[1:]:
        lods.append(tidy(wrap(decimate(Geo(lods[-1].v, lods[-1].f, lods[-1].uv, lods[-1].rig), n))))
    for q in lods:
        q.rig = np.zeros((len(q.v), 4))
    tex = bake(lods[0], res, lambda P, N, i: paint(P, N), lambda P, N, i: height(P, N), bump)
    return lods, fitn(tex, nres)
