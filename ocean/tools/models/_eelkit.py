"""鳗形鱼共用件：借 fishlib 的身体、鳍、烘焙，出模时沿一条空间曲线弯过去，动作类型改成 eel。"""
from _oddfish import *
import fishlib

_export = fishlib.export


def as_eel(extra=None):
    fishlib.export = lambda name, lods, tex, **m: _export(name, lods, tex, **{**m, 'rig': 'eel', **(extra or {})})


def bend(F, path, up=(0, 1, 0), hold=None):
    """path(t) → 曲线点（米），t 0 在尾梢、1 在吻端，按弧长均匀。身体截面随曲线平行移动，背朝 up。"""
    t = np.linspace(0, 1, 401)
    C = path(t)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]
    s /= s[-1]
    C = np.stack([np.interp(t, s, C[:, k]) for k in range(3)], 1)
    T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
    U = np.empty_like(T); u = np.asarray(up, float)
    for i in range(len(t)):
        u = u - T[i] * (u @ T[i]); u /= np.linalg.norm(u); U[i] = u
    W = np.cross(T, U)
    old = F.lod

    def lod(k):
        g = old(k)
        q = np.clip(g.v[:, 0] / F.L + .5, 0, 1) * 400
        i = np.clip(q.astype(int), 0, 399); f = (q - i)[:, None]
        at = lambda A: A[i] * (1 - f) + A[i + 1] * f
        over_ = (g.v[:, 0] - np.clip(g.v[:, 0], -.5 * F.L, .5 * F.L))[:, None]
        tt, uu, ww, cc = at(T), at(U), at(W), at(C)
        v = cc + tt * over_ + uu * g.v[:, 1:2] + ww * g.v[:, 2:3]
        n = g.n
        g.v, g.n = v, tt * n[:, :1] + uu * n[:, 1:2] + ww * n[:, 2:3]
        return g
    F.lod = lod
