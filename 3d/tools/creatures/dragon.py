"""Искра the dragon. Rebuild: tools/creatures/build.sh dragon
SIZE=512 at the end of that makes a quick low-resolution bake. Only the x >= 0 half is modelled and baked, then mirrored."""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sdf import *  # noqa: E402,F403

OUT = option('OUT', '/tmp/el3d-creatures')
os.makedirs(OUT, exist_ok=True)
SIZE = int(option('SIZE', '1024'))
H = float(option('VOX', '0.038'))

# ================================================================ skeleton (absolute rest positions, all bones axis-aligned)
TAIL = [(0, 2.88, -2.15), (0, 2.76, -2.95), (0, 2.6, -3.72), (0, 2.46, -4.45), (0, 2.36, -5.15), (0, 2.32, -5.82), (0, 2.34, -6.46), (0, 2.42, -7.06), (0, 2.54, -7.62)]
NECK = [(0, 3.42, 1.62), (0, 3.98, 2.25), (0, 4.55, 2.72), (0, 5.1, 3.05), (0, 5.55, 3.4)]
HEADO = v(0, 5.76, 4.05)
HS = 1.16                       # the head is modelled at scale 1 around HEADO, then blown up
BONES = [('body', None, (0, 2.9, -0.2)), ('hips', 'body', (0, 2.9, -0.75)), ('chest', 'body', (0, 2.9, 0.3))]
BONES += [(f'neck{i + 1}', 'chest' if i == 0 else f'neck{i}', NECK[i]) for i in range(4)]
BONES += [('head', 'neck4', NECK[4]), ('jaw', 'head', tuple(HEADO + HS * v(0, -0.22, -0.18))), ('tongue', 'jaw', tuple(HEADO + HS * v(0, -0.42, 0.35)))]
BONES += [(f'tail{i + 1}', 'hips' if i == 0 else f'tail{i}', TAIL[i]) for i in range(8)]
EYE = HEADO + HS * v(0.575, 0.27, 0.50)
EYE_R = 0.37 * HS
EYE_F = unit(v(0.60, 0.05, 0.80))
SH, EL, WR = (0.62, 3.72, 0.35), (2.45, 4.02, -0.35), (4.4, 4.08, 0.95)
FL = [(0.92, 2.75, 1.2), (1.22, 1.62, 0.78), (1.24, 0.5, 1.2), (1.24, 0.2, 1.75)]
HL = [(0.85, 2.7, -1.35), (1.32, 1.62, -0.72), (1.27, 0.78, -1.8), (1.27, 0.22, -1.4)]
FT = [(9.0, 3.75, 0.0), (8.35, 3.72, -2.5), (6.45, 3.7, -4.05), (4.15, 3.7, -4.15)]
FB = [(6.9, 4.2, 1.05), (6.75, 4.2, -0.35), (5.75, 4.18, -1.4), (4.65, 4.15, -1.7)]
FINGERS = [curve([WR, FB[i], FT[i]], 4) for i in range(4)]
SIDE = []
for s in 'L':
    SIDE += [('armU', 'chest', FL[0]), ('armF', 'armU', FL[1]), ('paw', 'armF', FL[2]),
             ('legU', 'hips', HL[0]), ('legF', 'legU', HL[1]), ('foot', 'legF', HL[2]), ('toes', 'foot', HL[3]),
             ('wingU', 'chest', SH), ('wingF', 'wingU', EL), ('hand', 'wingF', WR)]
    for i in range(4):
        SIDE += [(f'f{i}a', 'hand', WR), (f'f{i}b', f'f{i}a', tuple(FINGERS[i][1])), (f'f{i}c', f'f{i}b', tuple(FINGERS[i][2]))]
    SIDE += [('lidT', 'head', tuple(EYE)), ('lidB', 'head', tuple(EYE)), ('brow', 'head', tuple(HEADO + HS * v(0.45, 0.55, 0.45))),
             ('frill', 'head', tuple(HEADO + HS * v(0.78, 0.0, -0.5)))]
names = [b[0] for b in BONES]
paired = {b[0] for b in SIDE}
for s in 'LR':
    for n, p, pos in SIDE:
        BONES.append((n + s, p + s if p in paired else p, (pos[0] * (1 if s == 'L' else -1), pos[1], pos[2])))
BI = {b[0]: i for i, b in enumerate(BONES)}
NB = len(BONES)


def bi(n):
    return BI[n] if n in BI else BI[n + 'L']


# ================================================================ shape
TAILR = [0.80, 0.66, 0.54, 0.44, 0.355, 0.285, 0.225, 0.17, 0.12]
NECKR = [0.86, 0.70, 0.60, 0.55, 0.56]


def mouth_y(z, x):
    """Height of the lip line in head space: droops at the nose, rises into a smile at the corner."""
    t = np.clip((z - 0.1) / 1.6, 0, 1)
    return -0.26 + 0.10 * (1 - t) ** 2 - 0.10 * np.sin(np.pi * t) * 0.6 - 0.05 * t + 0.04 * np.abs(x)


CORNER = 0.14
BROW = [(0.20, 0.63, 0.92), (0.53, 0.72, 0.72), (0.89, 0.68, 0.14), (0.98, 0.66, -0.32)]


def head_solid(q):
    """q = head-space points with x >= 0 (mirrored)."""
    d = ell(q, (0, 0.14, -0.12), (0.84, 0.66, 0.86))
    # muzzle: a rounded wedge
    z = np.clip((q[:, 2] - 0.3) / 1.5, 0, 1)
    m = q.copy()
    m[:, 0] = m[:, 0] / (1.10 - 0.24 * z + 0.10 * smooth(0.6, 1, z))
    m[:, 1] = m[:, 1] + 0.16 * z * z + 0.02
    d = smin(d, box(m, (0, -0.10, 0.92), (0.56, 0.33, 0.93), 0.27), 0.30)
    d = smin(d, ell(q, (0.30, 0.0, 1.60), (0.25, 0.20, 0.27)), 0.14)      # nostril bulb
    d = smin(d, cone(q, (0, 0.34, 0.5), (0, 0.10, 1.62), 0.15, 0.10), 0.18)   # nose bridge
    d = smin(d, ell(q, (0.60, -0.20, 0.0), (0.36, 0.36, 0.62)), 0.22)      # cheek
    # lower jaw
    j = q.copy()
    j[:, 0] = j[:, 0] / (1.05 - 0.28 * z)
    d = smin(d, box(j, (0, -0.47, 0.72), (0.52, 0.20, 0.95), 0.17), 0.12)
    d = smin(d, ell(q, (0, -0.60, 1.42), (0.26, 0.17, 0.26)), 0.14)        # chin
    # socket first, then the brow hangs over it
    e = v(*(EYE - HEADO)) / HS
    d = smin(d, sphere(q, e + EYE_F * -0.10, 0.47), 0.10)
    d = smax(d, -sphere(q, e + EYE_F * 0.06, 0.385), 0.05)
    d = smin(d, tube(q, BROW, [0.09, 0.135, 0.13, 0.05], 0.1), 0.15)
    d = smin(d, tube(q, [(0.52, -0.05, 0.98), (0.82, -0.09, 0.62), (0.98, 0.05, 0.2)], [0.07, 0.10, 0.07], 0.1), 0.10)  # cheek bone under the eye
    d = smax(d, -ell(q, (0.36, 0.10, 1.83), (0.075, 0.055, 0.12), rot(0, 28, 25)), 0.05)  # nostril
    return d


def head_cut(q):
    """Mouth slit + cavity, to be subtracted."""
    y = q[:, 1] - mouth_y(q[:, 2], q[:, 0])
    slit = np.maximum(np.abs(y) - 0.027, CORNER - q[:, 2])
    inner = head_solid(q) + 0.17
    cav = smax(smax(inner, np.abs(y) - 0.15, 0.08), -q[:, 2] - 0.05, 0.1)
    throat = cone(q, (0, -0.22, 0.25), (0, -0.34, -0.62), 0.33, 0.16)
    return np.minimum(slit, smin(cav, throat, 0.1))


def parts(P):
    """Distances of the building blocks (mirrored space)."""
    P = P.copy(); P[:, 0] = np.abs(P[:, 0])
    ax = ell(P, (0, 3.0, 0.95), (1.16, 1.22, 1.38))                                   # chest
    ax = smin(ax, ell(P, (0, 2.55, 1.35), (0.80, 0.95, 1.05)), 0.4)                     # keel
    ax = smin(ax, ell(P, (0, 2.88, -0.45), (0.98, 0.95, 1.35)), 0.5)                    # belly
    ax = smin(ax, ell(P, (0, 2.9, -1.45), (0.96, 0.98, 1.05)), 0.5)                     # hips
    ax = smin(ax, tube(P, TAIL, TAILR, 0.12), 0.45)
    nk = tube(P, NECK, NECKR, 0.15)
    ax = smin(ax, nk, 0.55)
    ax = smin(ax, tube(P, [(0.35, 3.75, 1.1), (0.62, 3.72, 0.3), (0.35, 3.62, -0.6)], [0.3, 0.42, 0.25]), 0.35)  # shoulder blades
    fl = smin(ell(P, (0.96, 2.62, 1.18), (0.50, 0.78, 0.62), rot(15)), cone(P, FL[0], FL[1], 0.46, 0.33), 0.25)
    fl = smin(fl, ell(P, (1.24, 1.55, 0.72), (0.34, 0.36, 0.36)), 0.2)
    fl = smin(fl, cone(P, FL[1], (1.24, 0.42, 1.16), 0.36, 0.29), 0.2)
    fl = smin(fl, ell(P, (1.24, 0.27, 1.42), (0.46, 0.27, 0.50)), 0.18)
    for dx, dz in ((-0.30, 0.42), (0.02, 0.56), (0.34, 0.42)):
        fl = smin(fl, cone(P, (1.24 + dx * 0.7, 0.24, 1.55), (1.24 + dx * 1.15, 0.17, 1.42 + dz), 0.21, 0.17), 0.10)
    hl = smin(ell(P, (0.98, 2.42, -1.18), (0.62, 0.98, 0.86), rot(-28)), cone(P, HL[0], HL[1], 0.62, 0.42), 0.3)
    hl = smin(hl, ell(P, (1.32, 1.68, -0.68), (0.40, 0.42, 0.42)), 0.2)
    hl = smin(hl, cone(P, HL[1], HL[2], 0.42, 0.25), 0.22)
    hl = smin(hl, cone(P, HL[2], HL[3], 0.27, 0.27), 0.15)
    hl = smin(hl, ell(P, (1.27, 0.27, -1.18), (0.46, 0.27, 0.52)), 0.18)
    for dx, dz in ((-0.30, 0.45), (0.02, 0.60), (0.34, 0.45)):
        hl = smin(hl, cone(P, (1.27 + dx * 0.7, 0.24, -1.0), (1.27 + dx * 1.15, 0.17, -1.16 + dz), 0.21, 0.17), 0.10)
    wg = tube(P, [SH, EL], [0.40, 0.25], 0.1)
    wg = smin(wg, ell(P, (1.35, 3.92, 0.05), (0.75, 0.26, 0.34), rot(0, 20, 8)), 0.2)
    wg = smin(wg, tube(P, [EL, (3.3, 4.1, 0.2), WR], [0.27, 0.24, 0.18], 0.1), 0.15)
    wg = smin(wg, sphere(P, WR, 0.25), 0.12)
    q = (P - HEADO) / F(HS)
    hd = head_solid(q) * HS
    return ax, fl, hl, wg, hd, q


def combine(ax, fl, hl, wg, hd, q):
    d = smin(ax, fl, 0.22)
    d = smin(d, hl, 0.22)
    d = smin(d, wg, 0.25)
    d = smin(d, hd, 0.30)
    near = hd < 0.6
    if near.any():
        d = d.copy()
        d[near] = smax(d[near], -head_cut(q[near]) * HS, 0.025)
    return d


def body(P):
    return combine(*parts(P)).astype(F)


# ================================================================ axial chain: tail tip ... head
AXJ = TAIL[::-1] + [(0, 2.9, -0.75), (0, 2.95, 0.3)] + NECK + [tuple(HEADO + v(0, 0, 0.3))]
AXB = [f'tail{i}' for i in range(8, 0, -1)] + ['hips', 'body', 'chest', 'neck1', 'neck2', 'neck3', 'neck4', 'head']
AXBL = [0] + [0.32] * 7 + [0.5, 0.55, 0.55, 0.6, 0.4, 0.35, 0.33, 0.3]


def axial(P):
    """Arc length along the body and cosine to the dorsal direction, for plates and stripes."""
    J = np.array(AXJ, F)
    seg = np.linalg.norm(np.diff(J, axis=0), axis=1)
    arc = np.concatenate([[0], np.cumsum(seg)])
    best = np.full(len(P), 1e9, F); s = np.zeros(len(P), F); off = np.zeros((len(P), 3), F); tan = np.zeros((len(P), 3), F)
    for i in range(len(seg)):
        ab = J[i + 1] - J[i]
        u = np.clip(((P - J[i]) @ ab) / (ab @ ab), 0, 1)
        r = P - J[i] - u[:, None] * ab
        d = length(r)
        m = d < best
        best = np.where(m, d, best); s = np.where(m, arc[i] + u * seg[i], s)
        off = np.where(m[:, None], r, off); tan = np.where(m[:, None], ab / seg[i], tan)
    dors = np.cross(tan, v(1, 0, 0))   # up for +Z travel
    c = (off * dors).sum(-1) / np.maximum(best, 1e-4)
    return s, c, best


ARC = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.array(AXJ, F), axis=0), axis=1))])
ARC_HEAD = ARC[-2]


def skin(P):
    """Dense bone weights for points on the body skin (x >= 0)."""
    ax, fl, hl, wg, hd, q = parts(P)
    W = np.zeros((len(P), NB), F)
    wa, _ = chain_weights(P, AXJ, AXBL)
    for i, b in enumerate(AXB):
        W[:, bi(b)] += wa[:, i]
    # head is rigid
    h = smooth(0.22, -0.05, hd - np.minimum(ax, 9)) * smooth(-0.75, -0.35, q[:, 2])
    W *= (1 - h)[:, None]; W[:, bi('head')] += h
    def limb(d, others, joints, bones, bl, k):
        m = smooth(k, -k, d - others)
        w, _ = chain_weights(P, joints, bl)
        W[:] = W * (1 - m)[:, None]
        for i, b in enumerate(bones):
            W[:, bi(b)] += w[:, i] * m
    limb(fl, np.minimum(ax, hl), FL + [(1.24, 0.2, 2.3)], ['armU', 'armF', 'paw', 'paw'], [0, 0.28, 0.22, 0.1], 0.34)
    limb(hl, np.minimum(ax, fl), HL + [(1.27, 0.2, -0.5)], ['legU', 'legF', 'foot', 'toes'], [0, 0.32, 0.22, 0.18], 0.36)
    limb(wg, np.minimum(ax, np.minimum(fl, hl)), [SH, EL, WR, (5, 4.1, 1.2)], ['wingU', 'wingF', 'hand'], [0, 0.3, 0.16], 0.26)
    # below the wrist and ankle everything belongs to the paw / foot
    near = fl < np.minimum(hl, ax)
    g = smooth(0.78, 0.46, P[:, 1]) * near
    W *= (1 - g)[:, None]; W[:, bi('paw')] += g
    near = (hl < np.minimum(fl, ax)) & (P[:, 1] < 1.0)
    g = smooth(0.66, 0.42, P[:, 1]) * near
    t = smooth(-1.52, -1.18, P[:, 2])
    W *= (1 - g)[:, None]; W[:, bi('foot')] += g * (1 - t); W[:, bi('toes')] += g * t
    # jaw
    y = q[:, 1] - mouth_y(q[:, 2], q[:, 0])
    back = np.clip(CORNER - q[:, 2], 0, 1)
    b = 0.012 + back * 0.75
    j = smooth(b, -b, y) * smooth(-0.62, 0.02, q[:, 2]) * (hd < ax + 0.3)
    W *= (1 - j)[:, None]; W[:, bi('jaw')] += j
    # brow
    r = smooth(0.20, 0.02, tube(q, BROW[:3], [0.11, 0.17, 0.12], 0.1)) * smooth(0.36, 0.48, q[:, 1]) * smooth(0.04, 0.18, q[:, 0])
    W *= (1 - r * 0.9)[:, None]; W[:, bi('brow')] += r * 0.9
    return W / W.sum(1, keepdims=True)


# ================================================================ explicit parts
PARTS = []
KIND = {k: i for i, k in enumerate(['skin', 'horn', 'spike', 'claw', 'tooth', 'tongue', 'finger', 'lid', 'spade', 'frillbone'])}


def add(kind, V, T, U, bone=None, W=None, L=None):
    if L is None:
        L = loft.sides
    if W is None:
        W = np.zeros((len(V), NB), F); W[:, bi(bone)] = 1
    assert len(L) == len(T)
    PARTS.append(dict(kind=KIND[kind], V=V, T=T, U=U, W=W, L=L))


def head_loft(kind, bone, pts, rad, n=7, seg=8, ry=None, **k):
    p = curve(pts, n) * HS + HEADO
    V, T, U = loft(p, curve(rad, n) * HS, None if ry is None else curve(ry, n) * HS, seg, **k)
    add(kind, V, T, U, bone)


# horns: a proud S sweeping back, ringed at the root
n = 13
hp = curve([(0.44, 0.50, -0.22), (0.66, 1.02, -0.58), (0.92, 1.42, -1.22), (1.06, 1.62, -2.0), (0.98, 2.02, -2.72)], n) * HS + HEADO
hr = curve([0.27, 0.25, 0.20, 0.13, 0.015], n) * HS
hr[1:8:2] *= 1.13
V, T, U = loft(hp, hr, hr * 1.05, 9, sharp=0.15)
add('horn', V, T, U, 'head')
head_loft('horn', 'head', [(0.80, 0.42, -0.42), (1.12, 0.62, -0.78), (1.34, 0.70, -1.25)], [0.14, 0.10, 0.01], 5, 7)
head_loft('horn', 'jaw', [(0.56, -0.52, 0.02), (0.80, -0.66, -0.22), (0.98, -0.70, -0.55)], [0.12, 0.085, 0.01], 5, 6)
head_loft('horn', 'jaw', [(0.0, -0.66, 1.42), (0.0, -0.92, 1.42), (0.0, -1.08, 1.30)], [0.10, 0.07, 0.01], 4, 6, half=True, up=(0, 0, 1))
head_loft('horn', 'head', [(0.0, 0.18, 1.22), (0.0, 0.42, 1.18), (0.0, 0.62, 1.02)], [0.12, 0.08, 0.01], 4, 6, half=True, up=(0, 0, 1), ry=[0.2, 0.12, 0.01])

# teeth
def tooth(bone, x, z, h, r, down=True, lean=0.0):
    y = float(mouth_y(np.array([z]), np.array([x]))[0])
    s = -1 if down else 1
    head_loft('tooth', bone, [(x, y - s * 0.07, z), (x + lean * 0.5, y + s * h * 0.55, z + 0.02), (x + lean, y + s * h, z - 0.02)], [r, r * 0.75, 0.008], 4, 6)


for x, z, h, r, l in ((0.17, 1.80, 0.13, 0.05, 0), (0.40, 1.70, 0.27, 0.085, 0.03), (0.545, 1.36, 0.15, 0.06, 0.02), (0.60, 1.08, 0.18, 0.065, 0.02), (0.63, 0.78, 0.14, 0.055, 0.02)):
    tooth('head', x, z, h, r, True, l)
for x, z, h, r, l in ((0.13, 1.60, 0.12, 0.05, 0), (0.33, 1.56, 0.20, 0.07, 0.03), (0.44, 1.22, 0.13, 0.055, 0.02), (0.49, 0.92, 0.12, 0.05, 0.02)):
    tooth('jaw', x, z, h, r, False, l)

# tongue
tp = curve([(0, -0.40, 0.15), (0, -0.33, 0.55), (0, -0.36, 1.0), (0, -0.42, 1.36)], 7) * HS + HEADO
V, T, U = loft(tp, curve([0.20, 0.25, 0.23, 0.05], 7) * HS, curve([0.07, 0.085, 0.07, 0.03], 7) * HS, 8, half=True)
W = np.zeros((len(V), NB), F); w = smooth(0.1, 0.5, U); W[:, bi('tongue')] = w; W[:, bi('jaw')] = 1 - w
add('tongue', V, T, U, W=W)

# eyelids: thick quarter shells that turn around the eye's own right axis
EX = unit(np.cross(v(0, 1, 0), EYE_F)); EUP = np.cross(EYE_F, EX)
def lid(bone, sgn, a0, a1):
    na, nb, r0, r1 = 9, 6, EYE_R + 0.012, EYE_R + 0.075
    V, U = [], []
    for r in (r1, r0):
        for j in range(nb):
            a = np.radians(a0 + (a1 - a0) * j / (nb - 1)) * sgn
            for i in range(na):
                b = np.radians(-90 + 180 * i / (na - 1))
                rr = r - (0.02 if r == r1 and j == 0 else 0)
                V.append(EYE + EX * (np.sin(b) * rr) + (EYE_F * np.cos(a) + EUP * np.sin(a)) * (np.cos(b) * rr)); U.append(j / (nb - 1))
    T = []
    n = na * nb
    for j in range(nb - 1):
        for i in range(na - 1):
            a, b, c, d = j * na + i, j * na + i + 1, (j + 1) * na + i + 1, (j + 1) * na + i
            T += [[a, b, c], [a, c, d], [n + a, n + c, n + b], [n + a, n + d, n + c]]
    for i in range(na - 1):
        T += [[i, n + i, n + i + 1], [i, n + i + 1, i + 1]]
    V, T = np.array(V, F), np.array(T, np.int32)
    k = T[: (nb - 1) * (na - 1) * 4: 4]
    if ((V[k].mean(1) - EYE) * np.cross(V[k[:, 1]] - V[k[:, 0]], V[k[:, 2]] - V[k[:, 0]])).sum() < 0:
        T = T[:, ::-1]
    q4 = (nb - 1) * (na - 1)
    L = np.concatenate([np.tile([0, 0, 1, 1], q4), np.full(len(T) - q4 * 4, 2)])
    add('lid', V, T.copy(), np.array(U, F), bone, L=L)


lid('lidT', 1, -4, 112)
lid('lidB', -1, -4, 100)

# claws
def claw(bone, a, b, c, r):
    p = curve([a, b, c], 5)
    V, T, U = loft(p, curve([r, r * 0.8, 0.012], 5), curve([r * 1.1, r * 0.85, 0.012], 5), 6)
    add('claw', V, T, U, bone)


for bone, bx, bz, zz in (('paw', 1.24, 1.42, (0.42, 0.56, 0.42)), ('toes', 1.27, -1.16, (0.45, 0.60, 0.45))):
    for dx, dz in zip((-0.30, 0.02, 0.34), zz):
        x, z = bx + dx * 1.15, bz + dz
        claw(bone, (x, 0.20, z + 0.02), (x + dx * 0.25, 0.21, z + 0.27), (x + dx * 0.4, 0.03, z + 0.45), 0.12)
claw('hand', (4.42, 4.12, 1.08), (4.62, 4.32, 1.46), (4.5, 4.22, 1.86), 0.13)

# wing fingers
FR = [[0.15, 0.10, 0.07, 0.02], [0.14, 0.09, 0.06, 0.015], [0.13, 0.085, 0.055, 0.015], [0.12, 0.08, 0.05, 0.015]]
def finger_weights(i, t):
    """t 0..1 along finger i -> dense weights over its three bones."""
    W = np.zeros((len(t), NB), F)
    a, b = smooth(1 / 3 - 0.07, 1 / 3 + 0.07, t), smooth(2 / 3 - 0.07, 2 / 3 + 0.07, t)
    W[:, bi(f'f{i}a')] = 1 - a; W[:, bi(f'f{i}b')] = a * (1 - b); W[:, bi(f'f{i}c')] = a * b
    return W


FINE = [curve(FINGERS[i], 13) for i in range(4)]
for i in range(4):
    r = curve(FR[i], 13)
    r[4] *= 1.25; r[8] *= 1.2
    V, T, U = loft(FINE[i], r, r, 6)
    add('finger', V, T, U, W=finger_weights(i, U))

# dorsal spikes and the tail blade
def dorsal(s):
    """Point on the back at arc length s, with the travel direction and the dorsal normal."""
    J = np.array(AXJ, F)
    i = min(np.searchsorted(ARC, s) - 1, len(J) - 2)
    t = (s - ARC[i]) / (ARC[i + 1] - ARC[i])
    k = curve(AXJ, (len(J) - 1) * 8 + 1); u = (i + t) * 8; j = int(min(u, len(k) - 2))
    c = k[j] + (k[j + 1] - k[j]) * (u - j); tan = unit(k[j + 1] - k[j]); up = np.cross(tan, v(1, 0, 0))
    lo, hi = 0.0, 2.0
    for _ in range(24):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if body((c + up * m)[None])[0] < 0 else (lo, m)
    return c + up * lo, tan, up


spk = []
s = ARC_HEAD + 0.05
while s > 0.35:
    f = s / ARC_HEAD
    neck = smooth(ARC[10], ARC[11] + 0.4, s)
    saddle = (ARC[10] + 0.95 < s < ARC[11] + 0.55)
    size = (0.40 + 0.34 * smooth(0.0, 0.45, f)) * (1 - 0.22 * neck)
    if not saddle:
        spk.append((s, size))
    s -= 0.66 * (0.62 + size * 0.55)
for s, size in spk:
    p, tan, up = dorsal(s)
    pts = curve([p - up * 0.12, p + up * size * 0.55 - tan * size * 0.16, p + up * size * 1.12 - tan * size * 0.78], 5)
    V, T, U = loft(pts, curve([0.13 * size / 0.6, 0.10 * size / 0.6, 0.008], 5), curve([0.33 * size, 0.24 * size, 0.012], 5), 6, up=tuple(tan), half=True, sharp=0.6)
    wa, _ = chain_weights(np.repeat(p[None], len(V), 0), AXJ, AXBL)
    W = np.zeros((len(V), NB), F)
    for i, b in enumerate(AXB):
        W[:, bi(b)] += wa[:, i]
    add('spike', V, T, U, W=W)
te = v(*TAIL[-1])
V, T, U = loft(curve([te + v(0, -0.03, 0.12), te + v(0, 0.03, -0.20), te + v(0, 0.08, -0.45), te + v(0, 0.16, -0.95), te + v(0, 0.24, -1.42)], 9),
               curve([0.12, 0.30, 0.56, 0.34, 0.012], 9), curve([0.12, 0.20, 0.25, 0.17, 0.012], 9), 6, half=True, sharp=0.9)
add('spade', V, T, U, 'tail8')

# ================================================================ membranes (own mesh, uv = flat map of the wing)
MV, MT, MA, MW = [], [], [], []   # A = (across panel 0..1, along 0..1, slack, kind)
def panel(ns, nt, pos, wfn, scallop, kind, tpow=1.0, sag=0.0):
    """Sheet between two edges. pos(s, t) and wfn(s, t) take flat arrays."""
    base = sum(len(a) for a in MV)
    S, Tt = np.meshgrid(np.linspace(0, 1, ns), np.linspace(0, 1, nt), indexing='ij')
    S, Tt = S.ravel().astype(F), Tt.ravel().astype(F)
    te = Tt * (1 - scallop * np.maximum(np.sin(np.pi * S), 0) ** 0.8)
    V = pos(S, te); W = wfn(S, te)
    slack = np.sin(np.pi * S) * np.sin(np.pi * np.clip(Tt * 0.85 + 0.05, 0, 1))
    MV.append(V); MW.append(W); MA.append(np.stack([S, Tt, slack, np.full(len(S), kind)], -1))
    for i in range(ns - 1):
        for j in range(nt - 1):
            a, b, c, d = i * nt + j, (i + 1) * nt + j, (i + 1) * nt + j + 1, i * nt + j + 1
            MT.extend([[base + a, base + b, base + c], [base + a, base + c, base + d]])


def along(pts, t):
    p = np.array(pts, F); u = np.clip(t, 0, 1) * (len(p) - 1); i = np.minimum(u.astype(int), len(p) - 2)
    return p[i] + (p[i + 1] - p[i]) * (u - i)[:, None]


for i in range(3):
    panel(7, 11, lambda s, t, i=i: along(FINE[i], t) * (1 - s)[:, None] + along(FINE[i + 1], t) * s[:, None],
          lambda s, t, i=i: finger_weights(i, t) * (1 - s)[:, None] + finger_weights(i + 1, t) * s[:, None], [0.20, 0.22, 0.24][i], 0)
INNER = curve([WR, (3.4, 4.05, 0.2), EL, (1.45, 3.75, -0.75), (0.72, 3.4, -1.35), (0.42, 2.95, -2.25)], 26)
IW, _ = chain_weights(INNER, [WR, EL, (1.0, 3.6, -0.9), (0.7, 3.4, -1.35), (0.42, 2.95, -2.35)], [0, 0.35, 0.4, 0.3])
def inner_weights(t):
    u = np.clip(t, 0, 1) * (len(INNER) - 1); i = np.minimum(u.astype(int), len(INNER) - 2); f = (u - i)[:, None]
    w = IW[i] * (1 - f) + IW[i + 1] * f
    W = np.zeros((len(t), NB), F)
    W[:, bi('wingF')] = w[:, 0]; W[:, bi('wingU')] = w[:, 1]; W[:, bi('body')] = w[:, 2]; W[:, bi('hips')] = w[:, 3]
    return W


panel(10, 12, lambda s, t: along(FINE[3], t) * (1 - s)[:, None] + along(INNER, t) * s[:, None],
      lambda s, t: finger_weights(3, t) * (1 - s)[:, None] + inner_weights(t) * s[:, None], 0.16, 0)
# small web in front of the elbow
def arm_weights(s, t, k):
    W = np.zeros((len(s), NB), F)
    a = smooth(0.35, 0.65, t)
    W[:, bi('wingU')] = 1 - a; W[:, bi('wingF')] = a
    return W


ARMC = curve([v(0.95, 3.8, 0.55), v(*EL) + v(0, 0, 0.12), v(*WR) + v(-0.1, 0, 0.05)], 12)
LEAD = curve([v(0.95, 3.8, 0.62), v(2.65, 4.05, 0.42), v(*WR) + v(-0.05, 0, 0.16)], 12)
panel(4, 9, lambda s, t: along(ARMC, t) * (1 - s)[:, None] + along(LEAD, t) * s[:, None], lambda s, t: arm_weights(s, t, 0), 0.0, 0)
nwing = sum(len(a) for a in MV)
# frill: five spines fanning from behind the cheek
FO = HEADO + HS * v(0.74, -0.02, -0.42)
FD = [(0.75, 0.95, -0.62, 1.02), (0.98, 0.62, -0.80, 1.22), (1.05, 0.18, -0.95, 1.22), (0.98, -0.25, -0.92, 1.0), (0.75, -0.6, -0.75, 0.74)]
FS = [FO + unit(v(*d[:3])) * d[3] * HS for d in FD]
FBN = [FO + unit(v(*d[:3])) * (0.10) for d in FD]
FM = [(FBN[i] + FS[i]) / 2 + v(0.07, 0.03, 0.05) for i in range(5)]
FC = [curve([FBN[i], FM[i], FS[i]], 7) for i in range(5)]
fw = lambda s, t: np.eye(NB, dtype=F)[np.full(len(s), bi('frill'))]
for i in range(4):
    panel(4, 6, lambda s, t, i=i: along(FC[i], t) * (1 - s)[:, None] + along(FC[i + 1], t) * s[:, None], fw, 0.24, 1)
    V, T, U = loft(FC[i], curve([0.075, 0.05, 0.008], 7), None, 5)
    add('frillbone', V, T, U, 'frill')
V, T, U = loft(FC[4], curve([0.075, 0.05, 0.008], 7), None, 5)
add('frillbone', V, T, U, 'frill')
MV, MT, MA, MW = np.concatenate(MV), np.array(MT, np.int32), np.concatenate(MA), np.concatenate(MW)
# up is the top side
fnrm = np.cross(MV[MT[:, 1]] - MV[MT[:, 0]], MV[MT[:, 2]] - MV[MT[:, 0]])
wingf = MT[:, 0] < nwing
flip = wingf & (fnrm[:, 1] < 0) | ~wingf & ((fnrm @ v(0.3, 0.2, 1)) < 0)
MT[flip] = MT[flip][:, ::-1]
MUV = np.zeros((len(MV), 2), F)
MUV[:nwing] = np.stack([(MV[:nwing, 0] - 0.3) / 8.9, (MV[:nwing, 2] + 4.45) / 5.8], -1)
d = MV[nwing:] - FO
MUV[nwing:] = np.stack([0.80 + (-d[:, 2]) * 0.13, 0.115 + d[:, 1] * 0.075], -1)
log('membrane', len(MT) * 2, 'tris, uv', MUV.min(0), MUV.max(0))

# ================================================================ mesh the skin
V, Q = surface_nets(body, (0, -0.1, -8.1), (4.9, 7.2, 6.6), H, half=True)
log('surface', len(V), 'verts', len(Q), 'quads')
q = (V - HEADO) / HS
keep = np.clip(0.30 + 0.62 * smooth(-0.9, 0.0, q[:, 2]) * (q[:, 1] > -1.3) + 0.15 * smooth(1.2, 0.6, V[:, 1]) + 0.12 * (V[:, 0] > 1.6), 0, 1)
BUDGET = int(option('TRIS', '7600'))
V, T = decimate(V, Q, BUDGET, keep)
V[np.abs(V[:, 0]) < H * 0.4, 0] = 0
# drop collapsed faces
a = np.linalg.norm(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), axis=1)
T = T[a > 1e-7]
N = chunked(lambda p: grad(body, p, 0.02), V)
N[V[:, 0] == 0, 0] = 0
N = unit(N)
W = skin(V)
# relax the weights over the surface so joints bend softly; the face stays crisp
E = np.unique(np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1), axis=0)
free = np.clip(smooth(0.05, 0.35, parts(V)[4]), 0, 1)[:, None] * 0.6
deg = np.bincount(E.ravel(), minlength=len(V))[:, None]
for _ in range(9):
    A = np.zeros_like(W); np.add.at(A, E[:, 0], W[E[:, 1]]); np.add.at(A, E[:, 1], W[E[:, 0]])
    W = W * (1 - free) + A / np.maximum(deg, 1) * free
log('skin mesh', len(V), len(T))
# unwrap regions: seams run where these change, hidden on inner sides and under the chin
def region(P, Nf):
    ax, fl, hl, wg, hd, q = parts(P)
    s, c, r = axial(P)
    L = np.digitize(s, [ARC[5], ARC[8] + 0.3, ARC[10] + 0.6])                       # tail x2, trunk, neck
    L = np.where(hd < ax, 4, L)
    L = np.where((L == 4) & (c < -0.75) & (Nf[:, 1] < -0.5), 5, L)                    # under the jaw
    L = np.where((hd < 0.1) & (length(P - EYE) < 0.43 * HS), 6, L)
    ins = (hd < -0.03) & (length(q * v(1, 1, 0.7)) < 1.7) & (length(P - EYE) > 0.44 * HS) & (q[:, 2] > -0.9)
    L = np.where(ins, np.where(q[:, 1] > mouth_y(q[:, 2], q[:, 0]), 7, 8), L)
    arm = (fl < np.minimum(ax, hl)) & (fl < 0.05); leg = (hl < ax) & (hl < 0.05) & ~arm; win = (wg < ax) & (wg < 0.05)
    for on, base, cx in ((arm, 10, 1.2), (leg, 14, 1.28)):
        low = P[:, 1] < 0.42
        L = np.where(on, np.where(low, np.where(Nf[:, 1] < -0.45, base + 2, base + 3), np.where(P[:, 0] > cx - 0.12 * smooth(1.5, 2.6, P[:, 1]), base, base + 1)), L)
    L = np.where(win, np.where(Nf[:, 1] > -0.1, 18, 19), L)
    return L


cen = V[T].mean(1)
SV, ST, SCN, SW, SU = [V], [T], [N[T]], [W], [np.zeros(len(V), F)]
FK, LB = [np.zeros(len(T), np.int32)], [region(cen, unit(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])))]
# smooth the labels a little so seams are not ragged
nb = {}
for f_, t_ in enumerate(T):
    for a_, b_ in ((0, 1), (1, 2), (2, 0)):
        nb.setdefault((min(t_[a_], t_[b_]), max(t_[a_], t_[b_])), []).append(f_)
adj = [[] for _ in range(len(T))]
for fs in nb.values():
    if len(fs) == 2:
        adj[fs[0]].append(fs[1]); adj[fs[1]].append(fs[0])
lab = LB[0]
for _ in range(6):
    new = lab.copy()
    for f_, ns_ in enumerate(adj):
        l_ = [lab[g_] for g_ in ns_]
        if len(l_) >= 2 and l_.count(lab[f_]) <= 1:
            m_ = max(set(l_), key=l_.count)
            if l_.count(m_) >= 2:
                new[f_] = m_
    lab = new
LB[0] = lab
off = len(V)
for i, p in enumerate(PARTS):
    cn = corner_normals(p['V'], p['T'], 35 if p['kind'] in (KIND['spade'], KIND['spike']) else 60 if p['kind'] == KIND['lid'] else 180)
    onseam = p['V'][p['T']][:, :, 0] == 0
    cn[onseam, 0] = 0
    SV.append(p['V']); ST.append(p['T'] + off); SCN.append(unit(cn)); SW.append(p['W']); SU.append(p['U'])
    FK.append(np.full(len(p['T']), p['kind'])); LB.append(100 + i * 4 + p['L'])
    off += len(p['V'])
V, T, CN, W, U, FK, LB = [np.concatenate(x) for x in (SV, ST, SCN, SW, SU, FK, LB)]
VK = np.zeros(len(V), np.int32); VK[T] = FK[:, None]
log('half mesh', len(V), 'verts', len(T), 'tris; whole dragon', len(T) * 2 + len(MT) * 2)

# more texels for the face: unwrap a copy whose head is blown up; the inside of the mouth and the soles get few
k = 1 + 0.75 * smooth(-0.8, 0.1, (V - HEADO)[:, 2]) * ((V - HEADO)[:, 1] > -1.5)
uvc = unwrap(HEADO + (V - HEADO) * k[:, None], T, LB, quick=SIZE < 1024)
src, T, uv, N = weld(T, uvc, CN)
V, W, U, K = V[src], W[src], U[src], VK[src]
d1, d2 = uv[T[:, 1]] - uv[T[:, 0]], uv[T[:, 2]] - uv[T[:, 0]]
log('after unwrap', len(V), 'verts, uv area', np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]).sum() / 2)

# ================================================================ paint
def paint_fields(P):
    """Everything the painter needs at skin points."""
    ax, fl, hl, wg, hd, q = parts(P)
    s, c, r = axial(P)
    return ax, fl, hl, wg, hd, q, s, c


def plates(P, s, c, ax, fl, hl, wg, hd, q):
    """Belly plates: mask, and height that overlaps like shingles."""
    limb = np.minimum(np.minimum(fl, hl), wg)
    on = smooth(-0.02, 0.10, limb - ax) * smooth(-0.30, 0.0, hd - ax)
    edge = -0.50 + 0.05 * np.sin(s * 2.1)
    m = smooth(edge + 0.045, edge - 0.045, c) * on * smooth(0.5, 1.4, s)
    size = 0.30 + 0.16 * smooth(1, 7, s)
    u = (s + 0.10 * (P[:, 0] ** 2)) / 0.46
    f = u - np.floor(u)
    return m, f, np.floor(u)


def relief(P):
    """Small-scale height in units, painted into the normal map."""
    ax, fl, hl, wg, hd, q, s, c = paint_fields(P)
    m, f, _ = plates(P, s, c, ax, fl, hl, wg, hd, q)
    hp = 0.055 * smooth(0.0, 0.16, f) * (1 - 0.55 * f) + 0.03
    e, f1, _ = cells(P * v(1, 1, 0.72), 3.3, 5, 0.75)
    face = smooth(0.25, -0.05, hd - ax)
    big = smooth(0.0, 0.045, e) * 0.011 * (1 - 0.6 * face)
    big = big * smooth(-0.62, -0.1, c + (np.minimum(np.minimum(fl, hl), wg) < ax) * 1.0)
    g = 0.006 * fbm(P, 7, 3, 2)
    inside = mouth_inside(q, hd)
    return ((hp * m + big * (1 - m)) * (1 - inside) + g).astype(F)


def mouth_inside(q, hd):
    return smooth(-0.045, -0.10, hd) * (q[:, 2] > -0.8) * (length(q * v(1, 1, 0.7)) < 1.6)


def cracks(P):
    w = P + 0.22 * np.stack([fbm(P, 1.7, 40), fbm(P, 1.7, 41), fbm(P, 1.7, 42)], -1)
    e, _, cid = cells(w, 1.05, 11, 0.95)
    e2, _, _ = cells(w, 2.6, 21, 0.95)
    g = fbm(P, 0.75, 9, 3)
    wid = 0.024 * smooth(0.50, 0.68, g)
    a = smooth(wid + 0.022, wid * 0.35, e) * (wid > 0.001)
    b = smooth(0.022, 0.005, e2) * smooth(0.60, 0.72, g) * 0.6
    halo = smooth(0.30, 0.0, e) * smooth(0.45, 0.62, g)
    return np.maximum(a, b), halo


C = {k: hexc(h) for k, h in dict(
    w_back='#1b1519', w_mid='#321519', w_low='#5a1a17', w_plate='#4a1d18', w_plate2='#7d3320', w_edge='#6a3a34', w_horn='#17131a', w_horn2='#4b3a3d', w_claw='#121015',
    w_mouth='#4d0f12', w_tongue='#8a2420', w_tooth='#e8d6b8', w_finger='#24151a', w_crack='#2a0a06',
    t_back='#138a86', t_back2='#0f6d74', t_mid='#ef7d2c', t_low='#f79a45', t_plate='#ffe3ad', t_plate2='#f6b567', t_edge='#ffb867', t_horn='#f3dfb6', t_horn2='#a8713f', t_claw='#5a4038',
    t_mouth='#a8323c', t_tongue='#ff7f7f', t_tooth='#fff6e2', t_finger='#e06a26', t_spike='#1aa79e').items()}


def paint_skin(P, Ng):
    """-> wild rgb, tame rgb, glow mask, roughness, all sRGB 0..1"""
    ax, fl, hl, wg, hd, q, s, c = paint_fields(P)
    m, f, pid = plates(P, s, c, ax, fl, hl, wg, hd, q)
    limb = np.minimum(np.minimum(fl, hl), wg)
    onlimb = smooth(0.12, -0.12, limb - ax)
    face = smooth(0.25, -0.05, hd - ax)
    n1 = fbm(P, 1.1, 60, 3); n2 = fbm(P, 3.5, 70, 3)
    e, f1, cid = cells(P * v(1, 1, 0.72), 3.3, 5, 0.75)
    up = Ng[:, 1]
    # 1 on the back, 0 low on the flank
    hgt = np.where(onlimb > 0.5, 0.35 + 0.5 * up * 0.6 + 0.15 * smooth(1.2, 2.8, P[:, 1]), 0.5 + 0.5 * c)
    hgt = 0.5 + 0.5 * c * (1 - onlimb) + onlimb * (0.42 * up * smooth(1.2, 2.6, P[:, 1]) - 0.12)
    hgt = hgt * (1 - face) + face * (0.52 + 0.85 * (q[:, 1] - 0.18) - 0.10 * q[:, 2])
    hgt = hgt + (n1 - 0.5) * 0.22 + (cid - 0.5) * 0.07
    tone = 1 + (cid - 0.5) * 0.10 + (n2 - 0.5) * 0.10
    # ---- wild
    wild = mix(C['w_low'], C['w_mid'], smooth(0.18, 0.5, hgt))
    wild = mix(wild, np.broadcast_to(C['w_back'], P.shape), smooth(0.42, 0.72, hgt))
    paws = smooth(1.3, 0.35, P[:, 1]) * onlimb
    wild = mix(wild, np.broadcast_to(C['w_back'], P.shape), paws * 0.9)
    wild = mix(wild, np.broadcast_to(C['w_finger'], P.shape), smooth(0.05, -0.1, wg - ax) * smooth(1.2, 2.4, P[:, 0]))
    pl = mix(C['w_plate2'], C['w_plate'], smooth(0.05, 0.8, f)) 
    wild = mix(wild, pl, m)
    wild = wild * tone[:, None]
    # ---- tame: teal saddle-cloth on the back that breaks into stripes, orange flanks, cream belly
    strip = 0.16 * np.sin(s * 2.7 + 0.6) + 0.10 * (n1 - 0.5)
    back = smooth(0.70, 0.80, hgt + strip * (1 - face) * (1 - onlimb))
    tame = mix(C['t_low'], C['t_mid'], smooth(0.2, 0.55, hgt))
    lt = smooth(0.58, 0.72, hgt + strip * (1 - face) * (1 - onlimb))
    tame = mix(tame, np.broadcast_to(C['t_edge'], P.shape), lt * 0.55 * (1 - onlimb))
    tame = mix(tame, mix(C['t_back'], C['t_back2'], smooth(0.8, 1.1, hgt)), back)
    tame = mix(tame, np.broadcast_to(C['t_back'], P.shape), smooth(1.0, 0.45, P[:, 1]) * onlimb * smooth(0.4, -0.4, wg - 9))
    tame = mix(tame, np.broadcast_to(C['t_back'], P.shape), np.clip(smooth(0.75, 0.30, P[:, 1]) * onlimb, 0, 1) * 0.9)
    tame = mix(tame, np.broadcast_to(C['t_finger'], P.shape), smooth(0.05, -0.1, wg - ax) * smooth(1.2, 2.4, P[:, 0]))
    bw = smooth(0.16, 0.05, tube(q, BROW, [0.10, 0.145, 0.14, 0.06], 0.1)) * face
    tame = mix(tame, np.broadcast_to(C['t_mid'], P.shape), bw * 0.9)
    pt = mix(C['t_plate2'], C['t_plate'], smooth(0.0, 0.30, f))
    # cream chin and lips
    chin = face * smooth(-0.30, -0.42, q[:, 1]) 
    tame = mix(tame, np.broadcast_to(C['t_plate'], P.shape), np.maximum(chin * (1 - back), 0))
    tame = mix(tame, pt, m)
    tame = tame * tone[:, None]
    # ---- lava
    cr, halo = cracks(P)
    low = smooth(0.80, 0.35, hgt) * (1 - 0.65 * face)
    cr = cr * low * (1 - m) * smooth(0.6, 1.4, s + onlimb * 9) * (1 - 0.62 * onlimb) * (1 - 0.4 * face)
    seam = m * smooth(0.10, 0.02, np.minimum(f, 1 - f) * 0.46) * smooth(-0.55, -0.80, c)
    seam = np.maximum(seam, m * smooth(0.42, 0.0, np.minimum(f, 1 - f)) * 0.22 * smooth(-0.5, -0.95, c))
    glow = np.maximum(cr, seam)
    wild = mix(wild, np.broadcast_to(C['w_crack'], P.shape), np.clip(glow, 0, 1) * 0.8)
    glow = np.maximum(glow, halo * low * (1 - m) * 0.10)
    rough = 0.50 + 0.16 * n2 - 0.08 * smooth(0.5, 0.8, hgt) + 0.1 * m
    # ---- mouth
    ins = mouth_inside(q, hd)
    wild = mix(wild, np.broadcast_to(C['w_mouth'], P.shape), ins); tame = mix(tame, np.broadcast_to(C['t_mouth'], P.shape), ins)
    lip = smooth(0.09, 0.03, np.abs(q[:, 1] - mouth_y(q[:, 2], q[:, 0]))) * face * (q[:, 2] > CORNER - 0.08) * (1 - ins)
    wild = wild * (1 - 0.35 * lip[:, None]); tame = tame * (1 - 0.28 * lip[:, None])
    nos = smooth(0.13, 0.07, length(q - v(0.36, 0.10, 1.80)))
    wild = wild * (1 - 0.7 * nos[:, None]); tame = tame * (1 - 0.55 * nos[:, None])
    eyed = smooth(0.43 * HS, 0.40 * HS, length(P - EYE))
    wild = wild * (1 - 0.6 * eyed[:, None]); tame = tame * (1 - 0.45 * eyed[:, None])
    glow = glow * (1 - ins)
    rough = rough * (1 - ins) + 0.3 * ins
    return wild, tame, glow, rough


def paint_part(kind, u, P, Ng):
    n = len(u); one = np.ones((n, 3), F)
    k = [a for a, b in KIND.items() if b == kind][0]
    g = np.zeros(n, F); r = np.full(n, 0.45, F)
    j = (fbm(P, 5, 90, 2) - 0.5)
    if k in ('horn', 'frillbone'):
        ring = 1 - 0.22 * (0.5 + 0.5 * np.cos(u * 60)) * (u < 0.62) * (k == 'horn')
        a = mix(C['w_horn2'], C['w_horn'], smooth(0.0, 0.35, u)); b = mix(C['t_horn2'], C['t_horn'], smooth(0.02, 0.55, u))
        if k == 'frillbone':
            a, b = one * C['w_horn2'], mix(C['t_mid'], C['t_horn'], smooth(0.3, 1, u))
        a = a * ring[:, None]; b = b * ring[:, None]
        g = smooth(0.72, 1.0, u) * 0.55 * (k == 'horn'); r[:] = 0.33
    elif k == 'spike':
        a = mix(C['w_low'], C['w_horn'], smooth(0.05, 0.45, u)); b = mix(C['t_back2'], C['t_spike'], smooth(0.1, 0.8, u)); b = mix(b, one * hexc('#8ff0d8'), smooth(0.7, 1, u) * 0.7)
        g = smooth(0.30, 0.0, u) * 0.35; r[:] = 0.34
    elif k == 'spade':
        a = mix(C['w_horn'], hexc('#5a1a10'), smooth(0.2, 1, u)); b = mix(C['t_back'], hexc('#5fe3cf'), smooth(0.1, 0.9, u)); g = smooth(0.10, 0.45, u) * (0.30 + 0.45 * smooth(0.30, 0.75, fbm(P, 2.6, 77, 3)) * smooth(1, 0.6, u)); r[:] = 0.2
    elif k == 'claw':
        a = mix(C['w_horn2'], C['w_claw'], smooth(0, 0.5, u)); b = mix(C['t_horn'], C['t_claw'], smooth(0.1, 0.9, u)); r[:] = 0.3
    elif k == 'tooth':
        a = mix(hexc('#a8825a'), C['w_tooth'], smooth(0.2, 0.7, u)); b = mix(C['t_horn'], C['t_tooth'], smooth(0.2, 0.7, u)); r[:] = 0.28
    elif k == 'tongue':
        a, b = one * C['w_tongue'], one * C['t_tongue']; r[:] = 0.3
    elif k == 'finger':
        a = mix(C['w_finger'], C['w_horn'], u); b = mix(C['t_finger'], C['t_back'], smooth(0.35, 1, u))
    else:
        a = mix(C['w_edge'], C['w_back'], smooth(0.0, 0.22, u)); b = mix(C['t_edge'], C['t_mid'], smooth(0.0, 0.25, u)); r[:] = 0.42
    j = (1 + j * 0.16)[:, None]
    return a * j, b * j, g, r


SS = SIZE * 2
log('raster'); tri, bar = rasterize(uv, T, SS)
mask = tri >= 0
f = tri[mask]; b = bar[mask]
t = T[f]
def lerp3(a):
    return (a[t[:, 0]].T * b[:, 0] + a[t[:, 1]].T * b[:, 1] + a[t[:, 2]].T * b[:, 2]).T.astype(F)


P, Ni, Ut, Kt = lerp3(V), unit(lerp3(N)), lerp3(U), FK[f]
log('texels', len(P))
isk = Kt == 0
Ps = P[isk]
# project skin texels to the true surface
Ns = Ni[isk]
for _ in range(2):
    d = chunked(body, Ps); g = chunked(lambda p: grad(body, p, 0.008), Ps)
    Ps = Ps - g * np.clip(d, -0.06, 0.06)[:, None]
g = chunked(lambda p: grad(body, p, 0.008), Ps)
g[:, 0] = np.where(Ps[:, 0] < 0.01, 0, g[:, 0]); g = unit(g)
ok = (g * Ns).sum(-1) > 0.2
g = np.where(ok[:, None], g, Ns)
log('projected')
e = 0.012
rh = chunked(relief, Ps)
gr = np.stack([(chunked(relief, Ps + F(e) * np.eye(3, dtype=F)[i]) - rh) / e for i in range(3)], -1)
gr = gr - (gr * g).sum(-1, keepdims=True) * g
gn = np.linalg.norm(gr, axis=-1, keepdims=True); gr = gr * np.minimum(1, 1.1 / np.maximum(gn, 1e-6))
nd = unit(g - gr)
log('relief')
ao = chunked(lambda x: occlusion(body, x[:, :3], x[:, 3:]), np.concatenate([Ps, g], -1))
conv = np.clip(1 + chunked(body, Ps - g * F(0.13)) / 0.13, 0, 1)
log('ao')
wild, tame, glow, rough = np.zeros((len(P), 3), F), np.zeros((len(P), 3), F), np.zeros(len(P), F), np.zeros(len(P), F)
aoall = np.ones(len(P), F); nrm = Ni.copy()
res = chunked(lambda x: paint_skin(x[:, :3], x[:, 3:]), np.concatenate([Ps, g], -1), 60000)
wild[isk], tame[isk], glow[isk], rough[isk] = res
aoall[isk] = ao; nrm[isk] = nd
edge = np.zeros(len(P), F); edge[isk] = smooth(0.16, 0.6, conv)
for kk in range(1, len(KIND)):
    m = Kt == kk
    if m.any():
        wild[m], tame[m], glow[m], rough[m] = paint_part(kk, Ut[m], P[m], Ni[m])
        if kk == KIND['tooth']:
            aoall[m] = 0.5 + 0.5 * smooth(0.1, 0.6, Ut[m])
        elif kk != KIND['lid']:
            aoall[m] = 0.55 + 0.45 * smooth(0.0, 0.3, Ut[m])
log('painted')
# KayKit-like light edges and soft dark creases baked into the colour
wild = mix(wild, np.broadcast_to(C['w_edge'], wild.shape), edge * 0.45) * (0.45 + 0.55 * aoall)[:, None]
tame = mix(tame, np.minimum(tame * 1.25 + 0.05, 1), edge * 0.7) * (0.58 + 0.42 * aoall)[:, None] ** np.array([0.8, 1.05, 1.1], F)
tu, tv = tangent_frames(V, T, uv, N)
tn = to_tangent(nrm, Ni, tu[f], tv[f])


atlas = Atlas(mask)
jobs = [POOL.submit(atlas.save, *a) for a in ((wild, f'{OUT}/dragon_wild.png'), (tame, f'{OUT}/dragon_tame.png'), (tn, f'{OUT}/dragon_normal.png', True),
                                              (np.stack([np.clip(glow, 0, 1), rough, aoall], -1), f'{OUT}/dragon_mask.png'))]
[j.result() for j in jobs]
log('images')

# membrane texture: R = finger/edge darkness, G = veins, B = thickness noise
MS = 512
tri, bar = rasterize(MUV, MT, MS * 2)
mm = tri >= 0
t = MT[tri[mm]]; b = bar[mm]
l3 = lambda a: (a[t[:, 0]].T * b[:, 0] + a[t[:, 1]].T * b[:, 1] + a[t[:, 2]].T * b[:, 2]).T.astype(F)
A, P2 = l3(MA), l3(MV)
s_, t_ = A[:, 0], A[:, 1]
iswing = A[:, 3] < 0.5
nz = fbm(P2, 0.9, 5, 3)
rim = np.maximum(smooth(0.93, 0.985, t_), smooth(0.16, 0.0, np.minimum(s_, 1 - s_)) * 0.75)
w = P2 + 0.35 * np.stack([fbm(P2, 0.9, 51), fbm(P2, 0.9, 52), fbm(P2, 0.9, 53)], -1)
e1, _, _ = cells(w, 1.15, 31, 0.9); e2, _, _ = cells(w, 3.0, 33, 0.9)
vein = np.maximum(smooth(0.05, 0.012, e1), smooth(0.035, 0.008, e2) * 0.5) * np.where(iswing, 1, 0.5)
Atlas(mm).save(np.stack([rim, vein, nz], -1), f'{OUT}/dragon_wing.png')

# ================================================================ glow attribute: x = throat and mouth fire, y = how far down the neck (0 mouth .. 1 chest), z = belly
def throat_attr(P, K, U):
    ax, fl, hl, wg, hd, q, s, c = paint_fields(P)
    ins = mouth_inside(q, hd) * (K == 0)
    deep = ins * smooth(1.0, -0.1, q[:, 2])
    under = smooth(-0.25, -0.75, c) * smooth(ARC[10] + 0.1, ARC[10] + 1.2, s) * smooth(0.0, 0.15, np.minimum(np.minimum(fl, hl), wg) - ax) * (K == 0) * (1 - ins)
    under = under * smooth(-0.1, 0.15, hd - ax) 
    path = np.clip((ARC_HEAD + 0.3 - s) / (ARC_HEAD + 0.3 - ARC[10] - 0.4), 0, 1)
    g = np.maximum(deep, under * 0.75)
    g = np.where(K == KIND['tongue'], 0.35, g)
    return np.stack([g, np.where(ins > 0.5, 0, path)], -1).astype(F)


GA = throat_attr(V, K, U)

# ================================================================ eyes: front three quarters of a sphere, uv = gaze plane
ea, eb = 20, 13
EV, EUV, EN = [], [], []
for i in range(eb):
    a = np.radians(118 * i / (eb - 1))
    for j in range(ea):
        ph = 2 * np.pi * j / ea
        d = EYE_F * np.cos(a) + (EX * np.cos(ph) + EUP * np.sin(ph)) * np.sin(a)
        EV.append(EYE + d * EYE_R); EN.append(d); r = a / (np.pi / 2)
        EUV.append((np.cos(ph) * r, np.sin(ph) * r))
ET = []
for i in range(eb - 1):
    for j in range(ea):
        a, b_, c, d = i * ea + j, i * ea + (j + 1) % ea, (i + 1) * ea + (j + 1) % ea, (i + 1) * ea + j
        if i:
            ET.append([a, b_, c])
        ET.append([a, c, d])
EV, EN, EUV, ET = np.array(EV, F), np.array(EN, F), np.array(EUV, F), np.array(ET, np.int32)
if (EN[ET[:, 0]] * np.cross(EV[ET[:, 1]] - EV[ET[:, 0]], EV[ET[:, 2]] - EV[ET[:, 0]])).sum() < 0:
    ET = ET[:, ::-1]
EW = np.zeros((len(EV), NB), F); EW[:, bi('head')] = 1

# ================================================================ mirror + write
SWAP = np.arange(NB)
for n, _, _ in SIDE:
    SWAP[BI[n + 'L']], SWAP[BI[n + 'R']] = BI[n + 'R'], BI[n + 'L']


def mirror(V, T, W, others, nrm=None):
    j, w = top4(W)
    sx = np.array([-1, 1, 1], F)
    out = [np.concatenate([V, V * sx]), np.concatenate([T, T[:, ::-1] + len(V)]), np.concatenate([j, SWAP[j].astype(np.uint8)]), np.concatenate([w, w])]
    if nrm is not None:
        out.append(np.concatenate([nrm, nrm * sx]))
    return out + [np.concatenate([o, o]) for o in others]


mv, mt, mj, mw, mn, muv, mga = mirror(V, T, W, [uv, GA], N)
wn = vertex_normals(MV, MT)
wv, wt, wj, ww, wnn, wuv, wa = mirror(MV, MT, MW, [MUV, np.stack([MA[:, 2], MA[:, 3]], -1).astype(F)], wn)
side = np.concatenate([np.ones(len(EV)), -np.ones(len(EV))]).astype(F)
ev, et, ej, ew, en, euv = mirror(EV, ET, EW, [EUV], EN)
euv2 = np.concatenate([euv, side[:, None]], -1).astype(F)
arrays = dict(body_position=mv, body_normal=mn, body_uv=muv, body_aux=mga, body_joints=mj, body_weights=mw, body_index=mt.astype(np.uint32),
              wing_position=wv, wing_normal=wnn, wing_uv=wuv, wing_aux=wa, wing_joints=wj, wing_weights=ww, wing_index=wt.astype(np.uint32),
              eye_position=ev, eye_normal=en, eye_gaze=euv2, eye_joints=ej, eye_weights=ew, eye_index=et.astype(np.uint32))
rig = dict(bones=[dict(name=n, parent=-1 if p is None else BI[p], pos=[round(float(x), 4) for x in pos]) for n, p, pos in BONES],
           eye=dict(pos=EYE, r=EYE_R, forward=EYE_F, right=EX, up=EUP),
           sockets=dict(mouth=HEADO + HS * v(0, -0.25, 1.55), throat=HEADO + HS * v(0, -0.25, 0.1), saddle=v(0, float(dorsal(ARC[10] + 1.45)[0][1]), float(dorsal(ARC[10] + 1.45)[0][2])), tailTip=te + v(0, 0.2, -1.3)),
           tris=dict(body=len(mt), wing=len(wt), eye=len(et)))
write_raw(f'{OUT}/dragon.raw', dict(name='dragon', rig=rig), arrays)
log('tris', len(mt), len(wt), len(et), 'total', len(mt) + len(wt) + len(et), 'bones', NB)
