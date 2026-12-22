"""Small modelling kit used by dragon.py and magnus.py (runs inside `blender -b -P`, needs only numpy).

Signed distance fields -> surface nets -> Blender decimate/unwrap -> texel bake -> raw file for pack.mjs.
Space is the game's: Y up, +Z forward, units = game units. Dragon-like creatures are modelled as the x >= 0 half.
"""
import json
import os
import struct
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np

F = np.float32
POOL = ThreadPoolExecutor(os.cpu_count() or 8)
T0 = time.time()


def option(name, default):
    """NAME=value after `--` on the command line (blender may run in a container that drops the environment)."""
    for a in sys.argv:
        if a.startswith(name + '='):
            return a[len(name) + 1:]
    return default


def log(*a):
    print(f'[{time.time() - T0:6.1f}s]', *a, flush=True)


def v(*a):
    return np.array(a, F)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t)
    if np.ndim(a) and np.shape(a)[-1] == 3 and t.ndim and (t.ndim == 1):
        t = t[:, None]
    return a + (np.asarray(b) - a) * t


def hexc(h):
    """'#rrggbb' -> linear-agnostic 0..1 sRGB triple."""
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], F)


def chunked(fn, P, n=120000):
    if len(P) <= n:
        return fn(P)
    parts = [P[i:i + n] for i in range(0, len(P), n)]
    res = list(POOL.map(fn, parts))
    if isinstance(res[0], tuple):
        return tuple(np.concatenate(r) for r in zip(*res))
    return np.concatenate(res)


# ---------------------------------------------------------------- primitives
def length(a):
    return np.sqrt((a * a).sum(-1))


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def rot(rx=0, ry=0, rz=0):
    """Rotation matrix from degrees, applied X then Y then Z."""
    a, b, c = np.radians([rx, ry, rz])
    X = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
    Y = np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]])
    Z = np.array([[np.cos(c), -np.sin(c), 0], [np.sin(c), np.cos(c), 0], [0, 0, 1]])
    return (Z @ Y @ X).astype(F)


def ell(P, c, r, R=None):
    q = P - v(*c)
    if R is not None:
        q = q @ R
    r = v(*r)
    k0 = length(q / r)
    k1 = length(q / (r * r))
    return np.where(k0 < 1e-4, -r.min(), k0 * (k0 - 1) / np.maximum(k1, 1e-6))


def sphere(P, c, r):
    return length(P - v(*c)) - r


def box(P, c, h, rad, R=None):
    q = P - v(*c)
    if R is not None:
        q = q @ R
    d = np.abs(q) - (v(*h) - rad)
    return length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - rad


def cone(P, a, b, ra, rb):
    """Tapered capsule (cheap version: lerped radius along the axis)."""
    a, b = v(*a), v(*b)
    ab = b - a
    t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1)
    return length(P - a - t[:, None] * ab) - (ra + (rb - ra) * t)


def tube(P, pts, rad, k=0.15):
    d = None
    for i in range(len(pts) - 1):
        e = cone(P, pts[i], pts[i + 1], rad[i], rad[i + 1])
        d = e if d is None else smin(d, e, k)
    return d


def grad(fn, P, e=0.004):
    k = np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], F)
    g = np.zeros_like(P)
    for i in range(4):
        g += k[i] * fn(P + k[i] * F(e))[:, None]
    return unit(g)


# ---------------------------------------------------------------- noise
def _hash(ix, iy, iz, s):
    h = (ix * 374761393 + iy * 668265263 + iz * 1274126177 + s * 974634777) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    h = ((h ^ (h >> 16)) * 2246822519) & 0xffffffff
    return ((h ^ (h >> 15)) & 0xffffff).astype(F) / F(0xffffff)


def vnoise(P, scale=1.0, seed=0):
    """Value noise, 0..1."""
    q = P * F(scale)
    i = np.floor(q)
    f = (q - i).astype(F)
    i = i.astype(np.int64)
    f = f * f * (3 - 2 * f)
    r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                r = r + w * _hash(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz, seed)
    return r


def fbm(P, scale=1.0, seed=0, octaves=4):
    a, s, r = 0.5, scale, 0
    for o in range(octaves):
        r = r + a * vnoise(P, s, seed + o * 17)
        a *= 0.5
        s *= 2.03
    return r / (1 - 0.5 ** octaves)


def cells(P, scale=1.0, seed=0, jitter=0.85):
    """Cellular noise: (distance to the nearest border, F1, random id of the cell)."""
    q = P * F(scale)
    i = np.floor(q)
    f = (q - i).astype(F)
    i = i.astype(np.int64)
    n = len(P)
    f1 = np.full(n, 9, F)
    f2 = np.full(n, 9, F)
    cid = np.zeros(n, F)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                a, b, c = i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz
                ox = dx + 0.5 + (_hash(a, b, c, seed) - 0.5) * jitter - f[:, 0]
                oy = dy + 0.5 + (_hash(a, b, c, seed + 1) - 0.5) * jitter - f[:, 1]
                oz = dz + 0.5 + (_hash(a, b, c, seed + 2) - 0.5) * jitter - f[:, 2]
                d = np.sqrt(ox * ox + oy * oy + oz * oz)
                near = d < f1
                f2 = np.where(near, f1, np.minimum(f2, d))
                cid = np.where(near, _hash(a, b, c, seed + 3), cid)
                f1 = np.where(near, d, f1)
    return (f2 - f1) / 2 / F(scale), f1 / F(scale), cid


# ---------------------------------------------------------------- meshing
def surface_nets(fn, lo, hi, h, half=False):
    """Mesh fn == 0 inside a box. half=True keeps x >= 0 with a clean border at x = 0 (fn must be mirror-symmetric)."""
    lo, hi = np.array(lo, F), np.array(hi, F)
    if half:
        lo[0] = -h / 2
    n = np.ceil((hi - lo) / h).astype(int) + 1
    cs = 4
    nc = (n + cs - 1) // cs + 1
    ax = [lo[i] + np.arange(nc[i]) * h * cs for i in range(3)]
    G = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3).astype(F)
    C = chunked(fn, G).reshape(nc)
    # refine only the coarse blocks close to the surface
    lim = h * cs * 1.9
    near = np.zeros(nc - 1, bool)
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                near |= np.abs(C[a:nc[0] - 1 + a, b:nc[1] - 1 + b, c:nc[2] - 1 + c]) < lim
    N = (nc - 1) * cs + 1
    D = np.repeat(np.repeat(np.repeat(np.where(C > 0, 1, -1).astype(F), cs, 0), cs, 1), cs, 2)[:N[0], :N[1], :N[2]].copy()
    blk = np.argwhere(near)
    o = np.stack(np.meshgrid(*[np.arange(cs + 1)] * 3, indexing='ij'), -1).reshape(-1, 3)
    idx = (blk[:, None, :] * cs + o[None]).reshape(-1, 3)
    flat = np.unique(idx[:, 0] * (N[1] * N[2]) + idx[:, 1] * N[2] + idx[:, 2])
    ijk = np.stack([flat // (N[1] * N[2]), flat // N[2] % N[1], flat % N[2]], -1)
    D.reshape(-1)[flat] = chunked(fn, (lo + ijk * h).astype(F))
    S = D < 0
    mixed = np.zeros(np.array(D.shape) - 1, np.int8)
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                mixed += S[a:N[0] - 1 + a, b:N[1] - 1 + b, c:N[2] - 1 + c]
    cell = np.argwhere((mixed > 0) & (mixed < 8))
    vid = np.full(mixed.shape, -1, np.int64)
    vid[tuple(cell.T)] = np.arange(len(cell))
    # vertex = mean of edge crossings
    acc = np.zeros((len(cell), 3), F)
    cnt = np.zeros(len(cell), F)
    cor = [(a, b, c) for a in (0, 1) for b in (0, 1) for c in (0, 1)]
    val = {k: D[cell[:, 0] + k[0], cell[:, 1] + k[1], cell[:, 2] + k[2]] for k in cor}
    for a in cor:
        for axis in range(3):
            if a[axis] == 0:
                b = list(a); b[axis] = 1; b = tuple(b)
                da, db = val[a], val[b]
                m = (da < 0) != (db < 0)
                t = np.where(m, da / np.where(m, da - db, 1), 0)
                p = np.array(a, F)[None] + np.eye(3, dtype=F)[axis] * t[:, None]
                acc += np.where(m[:, None], p, 0)
                cnt += m
    V = lo + (cell + acc / cnt[:, None]) * h
    quads = []
    for axis in range(3):
        u, w = (axis + 1) % 3, (axis + 2) % 3
        sl0 = [slice(None)] * 3; sl1 = [slice(None)] * 3
        sl0[axis] = slice(0, -1); sl1[axis] = slice(1, None)
        s0, s1 = S[tuple(sl0)], S[tuple(sl1)]
        e = np.argwhere(s0 != s1)
        e = e[(e[:, u] > 0) & (e[:, w] > 0) & (e[:, u] < N[u] - 1) & (e[:, w] < N[w] - 1)]
        flip = s0[tuple(e.T)]
        def at(du, dw):
            q = e.copy(); q[:, u] -= du; q[:, w] -= dw
            return vid[tuple(q.T)]
        q = np.stack([at(1, 1), at(0, 1), at(0, 0), at(1, 0)], -1)
        q[~flip] = q[~flip][:, ::-1]
        quads.append(q)
    Q = np.concatenate(quads)
    # pull vertices exactly onto the surface
    for _ in range(2):
        d = chunked(fn, V.astype(F))
        g = chunked(lambda p: grad(fn, p, h * 0.3), V.astype(F))
        step = np.clip(d, -h * 0.5, h * 0.5)
        V = V - g * step[:, None]
    if half:
        V[cell[:, 0] == 0, 0] = 0
        V[:, 0] = np.maximum(V[:, 0], 0)
    return V.astype(F), Q


def bl_mesh(name, V, faces):
    import bpy
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, p)) for p in V], [], [tuple(map(int, f)) for f in faces])
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def bl_arrays(ob):
    import bpy
    dg = bpy.context.evaluated_depsgraph_get()
    me = ob.evaluated_get(dg).to_mesh()
    me.calc_loop_triangles()
    V = np.zeros(len(me.vertices) * 3, F); me.vertices.foreach_get('co', V)
    T = np.zeros(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', T)
    return V.reshape(-1, 3), T.reshape(-1, 3)


def decimate(V, faces, target_tris, weight=None):
    """Collapse to about target_tris. weight 0..1 per vertex: 1 = keep more detail here."""
    import bpy
    ob = bl_mesh('dec', V, faces)
    tris = sum(len(f) - 2 for f in faces[:1]) * len(faces)
    m = ob.modifiers.new('d', 'DECIMATE')
    m.decimate_type = 'COLLAPSE'
    m.ratio = min(1, target_tris / tris)
    m.use_collapse_triangulate = True
    if weight is not None:
        g = ob.vertex_groups.new(name='w')
        lv = np.round(np.clip(1 - weight, 0, 1) * 20).astype(int)
        for l in range(21):
            ids = np.nonzero(lv == l)[0]
            if len(ids):
                g.add(ids.tolist(), l / 20, 'REPLACE')
        m.vertex_group = 'w'
        m.vertex_group_factor = 1.0
    v2, t2 = bl_arrays(ob)
    bpy.data.objects.remove(ob, do_unlink=True)
    return v2.copy(), t2.copy()


def vertex_normals(V, T):
    n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    N = np.zeros_like(V)
    for i in range(3):
        np.add.at(N, T[:, i], n)
    return unit(N)


# ---------------------------------------------------------------- explicit parts
def curve(pts, n):
    """Catmull-Rom through control points, n samples, also works for radii (1D)."""
    p = np.array(pts, F)
    one = p.ndim == 1
    if one:
        p = p[:, None]
    e = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    t = np.linspace(0, len(p) - 1, n)
    i = np.minimum(t.astype(int), len(p) - 2)
    f = (t - i)[:, None]
    a, b, c, d = e[i], e[i + 1], e[i + 2], e[i + 3]
    r = 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f ** 2 + (3 * b - a - 3 * c + d) * f ** 3)
    return (r[:, 0] if one else r).astype(F)


def loft(pts, rx, ry=None, seg=8, up=(0, 1, 0), half=False, sharp=0.0, tip=True, twist=0):
    """Tube along pts. rx/ry = radii per ring across / along `up`. half=True: only the x >= 0 side of a part lying in x = 0.
    sharp 0..1 turns the ellipse into a diamond. Returns V, T, u (0..1 along); the unwrap halves are left in loft.sides."""
    pts = np.array(pts, F)
    n = len(pts)
    rx = np.broadcast_to(np.array(rx, F), n)
    ry = rx if ry is None else np.broadcast_to(np.array(ry, F), n)
    tan = unit(np.gradient(pts, axis=0))
    V, U = [], []
    ups = np.array(up, F)
    ang = np.linspace(-np.pi / 2, np.pi / 2, seg // 2 + 1) if half else np.arange(seg) * 2 * np.pi / seg + twist
    m = len(ang)
    for i in range(n):
        side = np.cross(ups, tan[i]); side /= max(np.linalg.norm(side), 1e-6)
        if half:
            side = v(1, 0, 0)
        u2 = np.cross(tan[i], side)
        ca, sa = np.cos(ang), np.sin(ang)
        if sharp:
            l = np.abs(ca) + np.abs(sa)
            ca, sa = ca * (1 - sharp + sharp / l), sa * (1 - sharp + sharp / l)
        V.append(pts[i] + side * (ca * rx[i])[:, None] + u2 * (sa * ry[i])[:, None])
        U += [i / (n - 1)] * m
    V = np.concatenate(V)
    T, L = [], []
    for i in range(n - 1):
        for j in range(m - 1 if half else m):
            a, b = i * m + j, i * m + (j + 1) % m
            T += [[a, b, b + m], [a, b + m, a + m]]
            L += [0 if half or j < m // 2 else 1] * 2
    T = np.array(T, np.int32)
    # orient outward
    c = pts[np.minimum(T[:, 0] // m, n - 1)]
    nrm = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    if ((V[T].mean(1) - c) * nrm).sum() < 0:
        T = T[:, ::-1]
    if half:
        V[np.abs(V[:, 0]) < 1e-4, 0] = 0
    loft.sides = np.array(L)   # two unwrap halves of the tube just made
    return V.astype(F), T.copy(), np.array(U, F)


# ---------------------------------------------------------------- skin weights
def chain_weights(P, joints, blend):
    """Weights over the segments of a polyline. joints: k+1 points -> k segments. blend[i] = half width at joint i (0 < i < k)."""
    J = np.array(joints, F)
    k = len(J) - 1
    seg = np.linalg.norm(np.diff(J, axis=0), axis=1)
    arc = np.concatenate([[0], np.cumsum(seg)])
    best = np.full(len(P), 1e9, F)
    t = np.zeros(len(P), F)
    for i in range(k):
        ab = J[i + 1] - J[i]
        u = ((P - J[i]) @ ab) / (ab @ ab)
        uc = np.clip(u, 0, 1)
        d = length(P - J[i] - uc[:, None] * ab)
        m = d < best
        best = np.where(m, d, best)
        t = np.where(m, arc[i] + uc * seg[i], t)
    W = np.zeros((len(P), k), F)
    W[:, 0] = 1
    for i in range(1, k):
        s = smooth(arc[i] - blend[i], arc[i] + blend[i], t)
        W[:, i] = s
        W[:, i - 1] *= 1 - s
    return W, t


def top4(W):
    """Dense weights (n, bones) -> 4 indices + 4 bytes summing to 255."""
    idx = np.argsort(-W, axis=1)[:, :4]
    w = np.take_along_axis(W, idx, 1)
    w = w / np.maximum(w.sum(1, keepdims=True), 1e-9)
    b = np.floor(w * 255 + 0.5).astype(int)
    b[:, 0] += 255 - b.sum(1)
    idx = np.where(b > 0, idx, 0)
    return idx.astype(np.uint8), b.astype(np.uint8)


# ---------------------------------------------------------------- unwrap + bake
def unwrap(V, T, label, margin=0.003, quick=False):
    """Unwrap with a seam wherever the face label changes. Returns per-corner uv (len(T), 3, 2)."""
    import bpy
    ob = bl_mesh('uv', V, T)
    me = ob.data
    assert len(me.loops) == len(T) * 3
    le = np.zeros(len(me.loops), np.int32); me.loops.foreach_get('edge_index', le)
    le = le.reshape(-1, 3)
    lo = np.full(len(me.edges), 1 << 30); hi = np.full(len(me.edges), -1)
    for k in range(3):
        np.minimum.at(lo, le[:, k], label); np.maximum.at(hi, le[:, k], label)
    me.edges.foreach_set('use_seam', lo != hi)
    me.uv_layers.new(name='UVMap')
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.unwrap(method='ANGLE_BASED', fill_holes=False, margin=0.001)
    if not quick:
        bpy.ops.uv.minimize_stretch(fill_holes=False, blend=0, iterations=40)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='ANY', margin_method='FRACTION', margin=margin, shape_method='AABB' if quick else 'CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    me = ob.data
    uv = np.zeros(len(me.loops) * 2, F)
    me.uv_layers.active.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 3, 2)
    bpy.data.objects.remove(ob, do_unlink=True)
    return uv


def corner_normals(V, T, angle):
    """Per-corner normals (len(T), 3, 3): smooth up to `angle` degrees between faces."""
    n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    ar = np.linalg.norm(n, axis=1); fn = n / np.maximum(ar, 1e-12)[:, None]
    out = np.zeros((len(T), 3, 3), F)
    if angle >= 180:
        out[:] = vertex_normals(V, T)[T]
        return out
    around = [[] for _ in range(len(V))]
    for f, t in enumerate(T):
        for i in t:
            around[i].append(f)
    c = np.cos(np.radians(angle))
    for f, t in enumerate(T):
        for k, i in enumerate(t):
            fs = [g for g in around[i] if fn[g] @ fn[f] > c]
            out[f, k] = (fn[fs] * ar[fs, None]).sum(0)
    return unit(out)


def weld(T, uv, nrm):
    """Per-corner uv and normals -> unique vertices. Returns source vertex per new vertex, new T, uv, normals."""
    q = np.round(uv.reshape(-1, 2) * 16384).astype(np.int64)
    m = np.round(nrm.reshape(-1, 3) * 20).astype(np.int64)
    key = np.stack([T.reshape(-1).astype(np.int64), q[:, 0], q[:, 1], m[:, 0], m[:, 1], m[:, 2]], -1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return T.reshape(-1)[first], inv.reshape(-1, 3).astype(np.int32), uv.reshape(-1, 2)[first], nrm.reshape(-1, 3)[first]


def rasterize(uv, T, size):
    """For every texel: triangle index (or -1) and barycentrics."""
    tri = np.full((size, size), -1, np.int32)
    bar = np.zeros((size, size, 3), F)
    P = uv[T] * size - 0.5
    for f in range(len(T)):
        a, b, c = P[f]
        x0, y0 = np.maximum(np.floor(P[f].min(0)).astype(int) - 1, 0)
        x1, y1 = np.minimum(np.ceil(P[f].max(0)).astype(int) + 2, size)
        if x1 <= x0 or y1 <= y0:
            continue
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-12:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
        l0 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den
        l1 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den
        l2 = 1 - l0 - l1
        m = (l0 >= -1e-4) & (l1 >= -1e-4) & (l2 >= -1e-4)
        if m.any():
            tri[Y[m], X[m]] = f
            bar[Y[m], X[m]] = np.stack([l0[m], l1[m], l2[m]], -1)
    return tri, bar


class Atlas:
    """Supersampled texel values -> dilated images. The gap filling is worked out once and reused for every image."""

    def __init__(self, mask, steps=20):
        self.mask = mask
        n = mask.shape[0] // 2
        self.n = n
        w = mask.reshape(n, 2, n, 2).sum((1, 3))
        self.w = np.maximum(w, 1)[..., None].astype(F)
        full = w > 0
        idx = np.arange(n * n).reshape(n, n)
        for _ in range(steps):
            todo = np.argwhere(~full)
            if not len(todo):
                break
            grown = full.copy()
            for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
                y, x = np.clip(todo[:, 0] + dy, 0, n - 1), np.clip(todo[:, 1] + dx, 0, n - 1)
                ok = full[y, x] & ~grown[todo[:, 0], todo[:, 1]]
                t = todo[ok]
                idx[t[:, 0], t[:, 1]] = idx[y[ok], x[ok]]; grown[t[:, 0], t[:, 1]] = True
            full = grown
        self.idx, self.full = idx, full

    def save(self, vals, path, normal=False):
        import OpenImageIO as oiio
        n = self.n
        ch = 1 if vals.ndim == 1 else vals.shape[1]
        img = np.zeros((n * 2, n * 2, ch), F); img[self.mask] = vals.reshape(-1, ch)
        img = img.reshape(n, 2, n, 2, ch).sum((1, 3)) / self.w
        img = img.reshape(-1, ch)[self.idx]
        img[~self.full] = vals.reshape(-1, ch).mean(0)
        if normal:
            img = unit(img) * 0.5 + 0.5
        m8 = np.ascontiguousarray(np.clip(img * 255 + 0.5, 0, 255).astype(np.uint8)[::-1])   # v up -> rows down
        o = oiio.ImageOutput.create(path); o.open(path, oiio.ImageSpec(n, n, ch, 'uint8')); o.write_image(m8); o.close()


def tangent_frames(V, T, uv, N):
    """Exactly what three.js getTangentFrame() derives per triangle; N = normal at the texel's points. Returns T0,B0 builders per face."""
    e1, e2 = V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]
    d1, d2 = uv[T[:, 1]] - uv[T[:, 0]], uv[T[:, 2]] - uv[T[:, 0]]
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    s = np.where(det < 0, -1.0, 1.0)[:, None]
    tu = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) * s
    tv = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) * s
    return tu.astype(F), tv.astype(F)


def to_tangent(n, N, tu, tv):
    """World normal n -> tangent space of three's cotangent frame (columns T, B, N; B and T are gradients of uv)."""
    # gradient of u is perpendicular to tv, gradient of v is perpendicular to tu (both in the plane of N)
    gu = np.cross(tv, N); gv = np.cross(N, tu)
    m = np.maximum((gu * gu).sum(-1), (gv * gv).sum(-1))
    k = 1 / np.sqrt(np.maximum(m, 1e-20))
    gu, gv = gu * k[:, None], gv * k[:, None]
    # solve [gu gv N] x = n
    c0, c1, c2 = np.cross(gv, N), np.cross(N, gu), np.cross(gu, gv)
    det = (gu * c0).sum(-1)
    det = np.where(np.abs(det) < 1e-8, 1e-8, det)
    x = np.stack([(n * c0).sum(-1), (n * c1).sum(-1), (n * c2).sum(-1)], -1) / det[:, None]
    x[:, 2] = np.maximum(x[:, 2], 0.05)
    return unit(x)


def occlusion(fn, P, N, steps=((0.12, 1.0), (0.3, 0.8), (0.65, 0.6), (1.3, 0.4))):
    o, w = 0, 0
    for d, k in steps:
        o = o + k * np.clip((d - fn(P + N * F(d))) / d, 0, 1)
        w += k
    return 1 - o / w


# ---------------------------------------------------------------- output
def write_raw(path, header, arrays):
    """One JSON header + tightly packed arrays. pack.mjs turns it into the compressed runtime file."""
    blob, off = [], 0
    header = dict(header, arrays={})
    for k, a in arrays.items():
        a = a.astype(F) if a.dtype.kind == 'f' else a
        b = np.ascontiguousarray(a).tobytes()
        header['arrays'][k] = dict(dtype=str(a.dtype), shape=list(a.shape), offset=off, bytes=len(b))
        blob.append(b); off += len(b)
    h = json.dumps(header, default=lambda o: o.tolist() if hasattr(o, 'tolist') else float(o)).encode()
    with open(path, 'wb') as f:
        f.write(struct.pack('<I', len(h))); f.write(h); f.write(b''.join(blob))
    log('wrote', path, os.path.getsize(path) // 1024, 'KB')
