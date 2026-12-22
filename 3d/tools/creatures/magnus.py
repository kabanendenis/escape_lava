"""Магнус the lava giant and his separate hands. Rebuild: tools/creatures/build.sh magnus
A smooth molten core (skinned) under chiselled boulders. Every boulder is rigid to one bone.
Units: lava surface y = 0, crown about y = 62, he faces +Z. The single hand stands on y = 0, fingers up, palm to +Z."""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sdf import *  # noqa: E402,F403

OUT = option('OUT', '/tmp/el3d-creatures')
RND = np.random.default_rng(11)

# ================================================================ boulders
class Rocks:
    def __init__(self):
        self.V, self.T, self.N, self.C, self.D, self.J, self.A, self.n = [], [], [], [], [], [], [], 0
        self.count = 0

    def add(self, planes_n, planes_d, lo, hi, tris, bone, out, k=0.5, kind=0, heat=None, seed=0, shade=1.0, extra=None):
        """Convex boulder = intersection of half spaces n.p < d, edges rounded by k. out = direction it drifts away from the body."""
        n_, d_ = np.array(planes_n, F), np.array(planes_d, F)

        def fn(P):
            s = P @ n_.T - d_
            # soft maximum over the planes: rounded edges, flat faces
            m = s.max(1)
            r = np.log(np.exp(np.clip((s - m[:, None]) / (k * 0.32), -40, 0)).sum(1)) * (k * 0.32) + m
            if extra is not None:
                r = extra(P, r)
            return r.astype(F)
        size = np.max(np.array(hi) - np.array(lo))
        V, Q = surface_nets(fn, np.array(lo) - 0.6, np.array(hi) + 0.6, max(size / 21, 0.12))
        if len(Q) < 30:
            return False
        V, T = decimate(V, Q, tris)
        a = np.linalg.norm(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), axis=1)
        T = T[a > 1e-6]
        CN = corner_normals(V, T, 38)
        # shade: dark where it faces the body, light on convex tops
        self.count += 1
        tint = RND.random()
        cen = V.mean(0)
        o = unit(np.array(out, F))
        depth = (V - cen) @ o; depth = (depth - depth.min()) / max(np.ptp(depth), 1e-6)
        h = np.zeros(len(V), F) if heat is None else heat(V)
        col = np.stack([np.clip((0.35 + 0.65 * smooth(0.0, 0.6, depth)) * shade, 0, 1), np.full(len(V), tint), np.clip(h, 0, 1), np.full(len(V), kind / 255 * 64)], -1)
        fn_ = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
        fax = np.repeat(np.abs(fn_).argmax(1), 3)                  # texture axis per face: no stretched streaks on slanted sides
        key = np.concatenate([T.reshape(-1, 1), np.round(CN.reshape(-1, 3) * 14), fax[:, None]], 1).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        src = T.reshape(-1)[first]
        self.V.append(V[src]); self.N.append(CN.reshape(-1, 3)[first]); self.T.append(inv.reshape(-1, 3) + self.n)
        self.C.append((col[src] * 255).astype(np.uint8)); self.J.append(np.full(len(src), bone)); self.A.append(fax[first])
        self.D.append(np.concatenate([np.repeat(o[None], len(src), 0), np.full((len(src), 1), tint * 2 - 1)], 1)); self.n += len(src)
        return True

    def arrays(self):
        V, T, N, C, D, J = [np.concatenate(x) for x in (self.V, self.T, self.N, self.C, self.D, self.J)]
        # box projection for the tiling rock texture, one axis per face so it never swims
        W = np.zeros((len(V), 4), np.uint8); W[:, 0] = 255
        ax = np.concatenate(self.A)
        a = np.where(ax == 0, V[:, 2], V[:, 0]); b = np.where(ax == 1, V[:, 2], V[:, 1])
        off = (D[:, 3:4] * 7.3)
        uv = np.stack([a, b], -1) / 9.0 + off
        return dict(position=V.astype(F), normal=N.astype(F), uv=uv.astype(F), color=C, dir=D.astype(F), joints=np.stack([J, J * 0, J * 0, J * 0], -1).astype(np.uint8), weights=W, index=T.astype(np.uint32))


def jitter(n, deg, rnd=RND):
    return unit(np.array(n, F) + rnd.normal(0, np.sin(np.radians(deg)), 3).astype(F))


def box_rock(R, c, h, M=None, tris=150, bone=0, out=(0, 0, 1), k=None, chip=0.22, wob=7, kind=0, heat=None, taper=None, shade=1.0):
    """Hand-placed boulder: a box with wobbly faces and random chipped corners. taper=(axis, amount) narrows it along +axis."""
    c, h = np.array(c, F), np.array(h, F)
    M = np.eye(3, dtype=F) if M is None else M
    ns, ds = [], []
    for i in range(3):
        for s in (-1, 1):
            n = np.zeros(3, F); n[i] = s
            if taper and taper[0] != i:
                n[taper[0]] = taper[1]
            n = jitter(n, wob); n = n / np.linalg.norm(n)
            w = M @ n
            ns.append(w); ds.append(w @ c + h[i] * (0.94 + 0.1 * RND.random()) * (1 if not taper or taper[0] == i else 0.92))
    cor = [(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    for s in cor:
        n = unit(np.array(s, F) / h * h.min() + RND.normal(0, 0.18, 3)); w = M @ n
        reach = (np.abs(n) * h).sum()
        ns.append(w); ds.append(w @ c + reach * (1 - chip * (0.6 + 0.9 * RND.random())))
    for i in range(3):                      # a few edge chips
        for s in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
            if RND.random() < 0.6:
                n = np.zeros(3, F); n[(i + 1) % 3], n[(i + 2) % 3] = s[0] / h[(i + 1) % 3], s[1] / h[(i + 2) % 3]
                n = jitter(unit(n), 5); w = M @ n
                ns.append(w); ds.append(w @ c + (np.abs(n) * h).sum() * (1 - chip * (0.35 + 0.6 * RND.random())))
    ext = np.abs(M) @ h * 1.25
    return R.add(ns, ds, c - ext, c + ext, tris, bone, out, k if k is not None else h.min() * 0.35, kind, heat, shade=shade)


# ================================================================ fitted plates over a smooth body
def plates(R, fn, mesh, radius, gap, thick, bone_of, tris, group=None, skip=None, deep=1.6, heatfn=None, clip=None):
    """Voronoi boulders covering the surface fn == 0. radius(P) = wanted plate radius."""
    V, N = mesh
    order = RND.permutation(len(V))
    seeds, sn, sr = [], [], []
    rad = radius(V)
    for i in order:
        if skip is not None and skip(V[i:i + 1], N[i:i + 1])[0]:
            continue
        if seeds:
            d = np.linalg.norm(np.array(seeds) - V[i], axis=1)
            if (d < (np.array(sr) + rad[i]) * 0.98).any():
                continue
        seeds.append(V[i]); sn.append(N[i]); sr.append(rad[i])
    S, SN, SR = np.array(seeds, F), np.array(sn, F), np.array(sr, F)
    # fill the largest holes, evening out the sizes between insertions
    for _ in range(4):
        while True:
            d = np.linalg.norm(V[:, None] - S[None], axis=2) / SR[None]
            i = d.min(1).argmax()
            if d[i].min() < 1.42:
                break
            S, SN, SR = np.concatenate([S, V[i:i + 1]]), np.concatenate([SN, N[i:i + 1]]), np.concatenate([SR, rad[i:i + 1].astype(F)])
        own = d.argmin(1)
        for i in range(len(S)):
            m = own == i
            if m.sum() > 3:
                c = V[m].mean(0); j = np.linalg.norm(V[m] - c, axis=1).argmin(); S[i] = V[m][j]; SN[i] = N[m][j]
    bones = bone_of(S)
    made = 0
    for i in range(len(S)):
        r = SR[i]
        d = np.linalg.norm(S - S[i], axis=1)
        nb = np.nonzero((d > 1e-3) & (d < r * 4.2) & (SN @ SN[i] > -0.45))[0]
        ns, ds = [], []
        for j in nb:
            w = unit(S[j] - S[i]); mid = S[i] + (S[j] - S[i]) * (SR[i] / (SR[i] + SR[j]))
            w = jitter(w, 5); ns.append(w); ds.append(w @ mid - gap * (0.6 + 0.8 * RND.random()) / 2)
        m = np.nonzero(np.linalg.norm(V - S[i], axis=1) < r * 1.15)[0]
        t = thick * (0.65 + 0.7 * RND.random())
        for j in [None] + list(RND.choice(m, min(7, len(m)), replace=False)):
            p, n = (S[i], SN[i]) if j is None else (V[j], N[j])
            n2 = jitter(n, 6); ns.append(n2); ds.append(max(n2 @ (p + n * t) + 0.25, n2 @ S[i] + t * 0.8))
        ns.append(-SN[i]); ds.append(-SN[i] @ (S[i] - SN[i] * deep))
        for c_n, c_d in (clip(S[i]) if clip else ()):
            ns.append(c_n); ds.append(c_d)
        for a in range(6):                                    # never wider than its share
            an = a * np.pi / 3 + 0.3; u = unit(np.cross(SN[i], v(0.3, 1, 0.2))); w = np.cross(SN[i], u); q = unit(u * np.cos(an) + w * np.sin(an))
            ns.append(q); ds.append(q @ S[i] + r * 1.75)
        e = r * 1.7 + t
        heat = (lambda P, f=fn: smooth(1.5, -0.6, f(P))) if heatfn is None else heatfn
        ok = bool(R.add(ns, ds, S[i] - e, S[i] + e, tris(S[i], SN[i]) if callable(tris) else tris, int(bones[i]), SN[i], k=0.55 * min(1, r / 3.5), heat=heat))
        made += ok
        if not ok:
            log('  lost', S[i].round(1), 'r', r, 'near', np.sort(d)[1:4].round(1))
    log('plates', made, 'of', len(S), 'biggest hole', float((np.linalg.norm(V[:, None] - S[None], axis=2) / SR[None]).min(1).max()))


# ================================================================ one hand, canonical: wrist at the origin, fingers +Y, palm +Z, left hand (thumb on -X)
FX = [-2.35, 0.0, 2.3]
FL1, FL2 = [2.9, 3.2, 2.7], [2.7, 2.9, 2.5]
FBY = [6.0, 6.35, 5.8]
TH = [v(-3.0, 1.9, 0.5), v(-4.75, 3.7, 1.25), v(-5.85, 5.7, 1.75)]


def hand_bones(P):
    """name, parent, canonical position."""
    b = [(P + 'hand', None, v(0, 0, 0))]
    for i in range(3):
        lean = FX[i] * 0.05
        b += [(f'{P}f{i}a', P + 'hand', v(FX[i], FBY[i], 0)), (f'{P}f{i}b', f'{P}f{i}a', v(FX[i] + lean * FL1[i], FBY[i] + FL1[i], 0.12))]
    b += [(P + 'ta', P + 'hand', TH[0]), (P + 'tb', P + 'ta', TH[1])]
    return b


def hand_core(q):
    d = box(q, (0, 3.1, -0.1), (2.75, 3.1, 0.95), 0.8)
    d = smin(d, cone(q, (0, -2.5, 0), (0, 1.0, 0), 1.9, 1.9), 1.2)
    for i in range(3):
        x = FX[i]; l = x * 0.05
        d = smin(d, cone(q, (x, FBY[i] - 0.4, 0), (x + l * (FL1[i] + FL2[i]), FBY[i] + FL1[i] + FL2[i] - 0.8, 0.05), 0.70, 0.45), 0.3)
    d = smin(d, tube(q, TH, [0.85, 0.65, 0.42], 0.3), 0.4)
    return d


def hand_rocks(R, place, rot_, bid, P, scale, heat):
    """place(p) canonical -> model space, rot_ = its rotation."""
    def rock(c, h, M=np.eye(3, dtype=F), bone='hand', out=(0, 0, -1), tris=120, **k):
        box_rock(R, place(np.array(c, F)[None])[0], np.array(h) * scale, rot_ @ np.asarray(M, F), tris=tris, bone=bid[P + bone], out=rot_ @ np.array(out, F), heat=heat, **k)
    for i in range(3):
        x, l = FX[i], FX[i] * 0.05
        a = np.degrees(np.arctan(l))
        rock((x + l * 1.2, FBY[i] + FL1[i] * 0.52, -0.05), (1.22, FL1[i] * 0.50, 1.18), rot(0, 0, -a), f'f{i}a', chip=0.26, tris=130)
        rock((x + l * (FL1[i] + 1.2), FBY[i] + FL1[i] + FL2[i] * 0.50, 0.08), (1.08, FL2[i] * 0.52, 1.06), rot(4, 0, -a), f'f{i}b', chip=0.30, tris=130, taper=(1, 0.10))
        rock((x * 1.02, FBY[i] - 0.35, -1.0), (1.22, 1.05, 1.0), rot(-10, 0, 0), 'hand', out=(0, 0.3, -1), chip=0.3, tris=120)       # knuckle
    d0, d1 = unit(TH[1] - TH[0]), unit(TH[2] - TH[1])
    def along_(d):
        y = d; x = unit(np.cross(y, v(0, 0, 1))); return np.stack([x, y, np.cross(x, y)], 1)
    rock((TH[0] + TH[1]) / 2 + d0 * 0.15, (1.18, 1.35, 1.15), along_(d0), 'ta', out=(-1, 0, 0), chip=0.26, tris=130)
    rock(TH[1] + d1 * 1.45, (1.05, 1.42, 1.02), along_(d1), 'tb', out=(-1, 0, 0), chip=0.30, tris=130, taper=(1, 0.10))
    rock((-1.75, 3.1, -1.25), (1.75, 1.95, 0.85), rot(2, -6, 4), out=(0, 0, -1), tris=130)       # back of the hand
    rock((1.75, 3.0, -1.3), (1.70, 2.05, 0.85), rot(-2, 7, -3), out=(0, 0, -1), tris=130)
    rock((1.72, 1.75, 0.95), (1.62, 1.95, 0.75), rot(0, 6, 2), out=(0, 0, 1), tris=120)               # palm pads
    rock((-1.75, 1.75, 0.95), (1.62, 1.9, 0.8), rot(0, -6, -4), out=(0, 0, 1), tris=120)
    rock((-1.62, 4.75, 0.9), (1.55, 0.98, 0.7), rot(4, -3, 4), out=(0, 0, 1), tris=100)
    rock((1.55, 4.7, 0.9), (1.60, 0.98, 0.7), rot(4, 3, -3), out=(0, 0, 1), tris=100)
    for s_ in (-1, 1):                                                                           # sides of the palm
        rock((3.05 * s_, 3.9 if s_ > 0 else 4.6, -0.1), (0.55, 1.6 if s_ > 0 else 0.9, 0.95), rot(0, 0, -3 * s_), out=(s_, 0, 0), tris=80)
    for i in range(6):                                                                         # cuff
        a = i * np.pi / 3 + 0.4
        rock((np.sin(a) * 2.2, -0.95 + 0.35 * (i % 2), np.cos(a) * 1.95), (1.25, 1.35, 0.95), rot(0, np.degrees(a), 8 * (-1) ** i), out=(np.sin(a), 0, np.cos(a)), tris=100, chip=0.3)


# ================================================================ the giant
WA, CH, HE, JA = v(0, 3, 0), v(0, 19, -1), v(0, 40.5, 2.5), v(0, 45.0, 3.6)
SHD, ELB, WRI = v(19.5, 36.5, -0.5), v(31.5, 21.5, 1.0), v(29.0, 9.0, 13.5)
EYEC, EYER = v(4.35, 50.4, 12.9), 2.25
BONES = [('waist', None, WA), ('chest', 'waist', CH), ('head', 'chest', HE), ('jaw', 'head', JA)]
HS_ = 1.42                                                       # hand scale on the giant
HROT = {1: rot(90, 0, 0), -1: rot(90, 0, 0)}
for s, c in ((1, 'L'), (-1, 'R')):
    m = np.array([s, 1, 1], F)
    BONES += [('brow' + c, 'head', v(5.0, 53.6, 13.5) * m), ('lidT' + c, 'head', EYEC * m), ('lidB' + c, 'head', EYEC * m), ('armU' + c, 'chest', SHD * m), ('armF' + c, 'armU' + c, ELB * m)]
    for n, p, pos in hand_bones(c):
        q = (HROT[1] @ (pos * HS_)) * m + WRI * m
        BONES.append((n if n != c + 'hand' else c + 'hand', 'armF' + c if p is None else p, q))
BI = {b[0]: i for i, b in enumerate(BONES)}


def core_parts(P):
    q = P.copy(); q[:, 0] = np.abs(q[:, 0])
    t = ell(q, (0, 4, -1), (13.5, 13, 10.5))
    t = smin(t, ell(q, (0, 15, 0), (15.5, 11, 12)), 5)
    t = smin(t, ell(q, (0, 29, -1), (19, 11.5, 11.5)), 6)
    t = smin(t, ell(q, (13, 36.5, -1.5), (9.5, 6.5, 8.0)), 5)
    t = smin(t, cone(q, (0, 36, 0), (0, 43, 2), 9.0, 8.0), 4)
    a = smin(sphere(q, SHD, 7.6), cone(q, SHD, ELB, 6.4, 5.4), 2.5)
    a = smin(a, sphere(q, ELB, 5.9), 2)
    a = smin(a, cone(q, ELB, WRI, 5.8, 3.6), 2)
    h = ell(q, (0, 50.5, 3.5), (10.3, 9.4, 9.0))
    h = smin(h, box(q, (0, 45.2, 6.0), (8.6, 4.2, 6.6), 2.6), 2)
    j = box(q, (0, 41.0, 7.6), (8.4, 2.5, 7.6), 1.9)
    cav = box(q, (0, 44.0, 9.2), (6.6, 1.9, 8.8), 1.4)
    crater = cone(q, (0, 56.5, 2.0), (0, 66, 1.5), 3.6, 6.6)
    return t, a, h, j, cav, crater, q


def hand_can(P, s=1):
    q = P.copy(); q[:, 0] = np.abs(q[:, 0])
    return ((q - WRI) @ HROT[1]) / F(HS_)


def core(P):
    t, a, h, j, cav, cr, q = core_parts(P)
    hj = smax(smin(h, j, 1.0), -cav, 0.8)
    hj = smax(hj, -cr, 0.8)
    d = smin(t, hj, 2.5)
    d = np.where(cav < 1.5, np.maximum(d, -cav), d)
    d = smin(d, a, 3.0)
    return smin(d, hand_can(P) * 0 + 1 if False else hand_core(hand_can(P)) * HS_, 0.8).astype(F)


def body_surface(fn, lo, hi, h, n):
    V, Q = surface_nets(fn, lo, hi, h)
    V, T = decimate(V, Q, n)
    return V, T, chunked(lambda p: grad(fn, p, 0.05), V)


log('start')
V, T, N = body_surface(core, (-42, -8, -16), (42, 64, 32), 0.9, 7000)
log('core', len(V), len(T))
R = Rocks()
hot = lambda P: smooth(0.7, -0.9, core(P))
torso = lambda P: core_parts(P)[0].astype(F)
arm = lambda P: core_parts(P)[1].astype(F)
skull = lambda P: core_parts(P)[2].astype(F)


def dense(fn, lo, hi, h=1.5, n=5000, keep=None):
    V, Q = surface_nets(fn, lo, hi, h)
    N = chunked(lambda p: grad(fn, p, 0.05), V)
    if keep is not None:
        m = keep(V, N); V, N = V[m], N[m]
    s = RND.permutation(len(V))[:n]
    return V[s], N[s]


# trunk: big slabs in front, a few huge ones behind, nothing under the shoulders and neck
tm = dense(torso, (-28, -4, -16), (28, 46, 16), keep=lambda P, N: (P[:, 1] > 0.5) & (P[:, 1] < 41) & (arm(P) > -0.5) & (skull(P) > 0.5) & ~((P[:, 2] > 0) & (np.abs(P[:, 0]) < 9.5) & (P[:, 1] > 35)))
plates(R, torso, tm, lambda P: np.where(P[:, 2] < -3, 5.2, 3.6 + 1.3 * smooth(12, 30, P[:, 1])), 0.8, 2.3, lambda S: np.where(S[:, 1] > 14.5, BI['chest'], BI['waist']), lambda s, n: 110 if s[2] < -3 else 150, deep=3.4, clip=lambda s: [(v(0, 1, 0), 36.6)] if s[2] > 0 and abs(s[0]) < 9.5 else [])
for s, c in ((1, 'L'), (-1, 'R')):
    am = dense(arm, (10, 4, -12) if s > 0 else (-42, 4, -12), (42, 48, 24) if s > 0 else (-10, 48, 24), keep=lambda P, N: (torso(P) > 0.2) & (hand_core(hand_can(P)) > 1.6))
    def bone_arm(S):
        w, _ = chain_weights(np.abs(S) * v(1, 1, 1) if s < 0 else S, [SHD, ELB, WRI], [0, 0.01]); return np.where(w[:, 1] > 0.5, BI['armF' + c], BI['armU' + c])
    def bone_arm(S):
        q = S * v(s, 1, 1); d = unit(ELB - SHD); e = unit(WRI - ELB); return np.where((q - ELB) @ unit(d + e) > 0, BI['armF' + c], BI['armU' + c])
    plates(R, arm, am, lambda P: np.where(P[:, 1] < 15, 3.3, np.where(P[:, 2] < -3, 4.6, 4.2)), 0.75, 2.1, bone_arm, 130, deep=4.6)
    # shoulder crags
    m = np.array([s, 1, 1], F)
    for p, h, r, o in (((20.5, 45.2, -1.5), (4.8, 3.4, 4.4), (8, 10, -22), (0.4, 1, 0)), ((26.2, 41.8, 0.5), (3.6, 3.4, 3.8), (0, 20, -38), (1, 0.8, 0)), ((15.0, 45.0, -4.0), (3.4, 3.0, 3.2), (-6, 0, 6), (0, 1, -0.2)), ((22.5, 48.6, -2.6), (2.0, 3.2, 2.0), (-8, 0, -16), (0.3, 1, -0.2))):
        box_rock(R, v(*p) * m, h, rot(r[0], r[1] * s, r[2] * s), 150, BI['armU' + c] if p[0] > 16 else BI['chest'], np.array(o) * m, heat=hot, chip=0.3, wob=9, shade=1.0)
    hand_rocks(R, lambda p: ((p * HS_) @ HROT[1].T) * m + WRI * m, np.diag(m) @ HROT[1] if s > 0 else np.diag(m) @ HROT[1], BI, c, HS_, hot)
log('body rocks', R.count, sum(len(t) for t in R.T))

# skull plates on top, sides and back; the face is placed by hand
sm = dense(skull, (-13, 38, -9), (13, 62, 16), 1.0, keep=lambda P, N: (P[:, 1] > 44) & ((P[:, 2] < 6.5) | (P[:, 1] > 55.5)) & (core_parts(P)[5] > 1.4) & (torso(P) > 0.4))
plates(R, skull, sm, lambda P: np.where(P[:, 2] < 0, 3.6, 2.7), 0.6, 1.5, lambda S: np.full(len(S), BI['head']), 120, deep=2.8)
HB, JB = BI['head'], BI['jaw']
fr = (0, 0, 1)
dark = lambda P: P[:, 0] * 0
# the dark mask the eyes sit in
box_rock(R, (0, 50.6, 10.3), (9.3, 3.7, 2.0), rot(-4, 0, 0), 150, HB, fr, chip=0.16, wob=3, heat=dark, shade=0.30)
# nose: one big potato of a boulder
box_rock(R, (0.15, 48.0, 15.7), (2.75, 2.35, 2.7), rot(-14, 4, 4), 220, HB, fr, k=1.7, chip=0.36, heat=dark)
box_rock(R, (0, 52.1, 13.9), (1.45, 1.9, 1.5), rot(-10, 0, 3), 120, HB, fr, chip=0.25, heat=dark)
for s in (1, -1):
    m = np.array([s, 1, 1], F)
    box_rock(R, v(7.7, 47.0, 11.6) * m, (3.3, 2.3, 3.0), rot(0, 28 * s, -10 * s), 170, HB, fr, k=1.3, chip=0.3, heat=hot)          # cheek
    box_rock(R, v(10.9, 51.4, 6.6) * m, (1.9, 4.0, 3.0), rot(0, 12 * s, -6 * s), 140, HB, (s, 0, 0.3), chip=0.3, heat=hot)         # temple
    box_rock(R, v(12.7, 48.6, 2.4) * m, (1.7, 2.7, 2.3), rot(10, -14 * s, -14 * s), 140, HB, (s, 0, 0), chip=0.3, heat=hot)        # ear
    box_rock(R, v(13.6, 51.6, 1.4) * m, (1.0, 1.5, 1.3), rot(0, 0, -20 * s), 80, HB, (s, 0.5, 0), chip=0.3, heat=hot)
    # brow: heavy slab on its own bone
    box_rock(R, v(4.9, 54.2, 13.4) * m, (4.6, 1.55, 2.6), rot(8, 14 * s, -5 * s), 220, BI['brow' + ('L' if s > 0 else 'R')], (0, 0.6, 1), chip=0.26, wob=8, heat=dark)
    # upper lip and its two buck teeth
    box_rock(R, v(4.0, 45.9, 14.0) * m, (3.7, 1.15, 2.1), rot(6, 14 * s, 5 * s), 150, HB, fr, chip=0.28, heat=hot)
    # jaw sides, chin halves
    box_rock(R, v(8.3, 41.3, 9.0) * m, (2.5, 2.9, 5.4), rot(0, 10 * s, 6 * s), 180, JB, (s, 0, 0.3), chip=0.26, heat=hot)
    box_rock(R, v(4.0, 40.0, 16.4) * m, (3.9, 2.35, 2.3), rot(-8, 16 * s, 3 * s), 190, JB, (0, -0.3, 1), chip=0.28, heat=hot)
    box_rock(R, v(4.4, 37.6, 10.6) * m, (3.6, 1.2, 4.4), rot(0, 6 * s, 8 * s), 120, JB, (0, -1, 0), chip=0.28, heat=hot)
box_rock(R, (0.3, 38.2, 17.2), (2.5, 1.8, 2.0), rot(-14, 5, 3), 150, JB, (0, -0.4, 1), chip=0.32, k=1.0, heat=hot)
# teeth: an underbite with two proud blocks, one of them chipped
for x, z, w, h, r, b in ((-6.0, 15.0, 1.15, 2.3, 7, JB), (5.7, 15.2, 1.25, 1.9, -8, JB), (-3.2, 17.0, 1.0, 1.25, 3, JB), (-0.7, 17.5, 1.05, 1.45, -2, JB), (2.3, 17.2, 0.95, 1.05, 4, JB)):
    box_rock(R, (x, 42.3 + h * 0.62, z), (w, h, 0.85), rot(-6, x * 3.5, r), 110, b, (0, 1, 0), chip=0.22, wob=5, kind=1, heat=dark, taper=(1, 0.07), k=0.5)
for x, z, w, h, r in ((-2.3, 14.9, 0.95, 1.05, 2), (2.9, 14.8, 0.9, 0.9, -3)):
    box_rock(R, (x, 44.6 - h * 0.5, z), (w, h, 0.7), rot(4, x * 3, r), 90, HB, (0, -1, 0), chip=0.22, wob=5, kind=1, heat=dark, k=0.45)
# the crown is a volcano rim: tall ragged stones round a crater
for i in range(9):
    a = i * 2 * np.pi / 9 + 0.25; big = [1.0, 0.72, 1.15, 0.7, 1.05, 0.85, 1.2, 0.68, 0.95][i]
    p = v(np.sin(a) * 6.5, 59.0 + 1.5 * big, 1.7 + np.cos(a) * 5.7)
    box_rock(R, p, (2.0, 2.3 + 1.2 * big, 1.35), rot(0, np.degrees(a), 0) @ rot(-20, 0, (-1) ** i * 7), 140, HB, (np.sin(a), 0.5, np.cos(a)), chip=0.32, wob=8, taper=(1, 0.16), heat=lambda P: np.maximum(hot(P), smooth(5.4, 3.8, np.hypot(P[:, 0], P[:, 2] - 1.7))))

# eyelids: thick stone shells, built round the eye, forward = +Z
def lid(bone, c, sgn, r0, r1, a1):
    na, nb = 11, 7
    P, C = [], []
    for r in (r1, r0):
        for j in range(nb):
            a = np.radians(-3 + (a1 + 3) * j / (nb - 1)) * sgn
            for i in range(na):
                b = np.radians(-90 + 18 * i); q = r + (0.12 * np.sin(i * 2.1 + j * 1.7) if r == r1 else 0)
                P.append(c + v(np.sin(b) * q, np.sin(a) * np.cos(b) * q, np.cos(a) * np.cos(b) * q)); C.append(0.85 - 0.35 * j / nb)
    n = na * nb; T = []
    for j in range(nb - 1):
        for i in range(na - 1):
            a, b, c_, d = j * na + i, j * na + i + 1, (j + 1) * na + i + 1, (j + 1) * na + i
            T += [[a, b, c_], [a, c_, d], [n + a, n + c_, n + b], [n + a, n + d, n + c_]]
    for i in range(na - 1):
        T += [[i, n + i, n + i + 1], [i, n + i + 1, i + 1]]
    P, T = np.array(P, F), np.array(T)
    k = T[: (nb - 1) * (na - 1) * 4: 4]
    if ((P[k].mean(1) - c) * np.cross(P[k[:, 1]] - P[k[:, 0]], P[k[:, 2]] - P[k[:, 0]])).sum() < 0:
        T = T[:, ::-1]
    CN = corner_normals(P, T, 24)
    m = len(T) * 3
    R.V.append(P[T].reshape(-1, 3)); R.N.append(CN.reshape(-1, 3)); R.T.append(np.arange(m).reshape(-1, 3) + R.n)
    R.C.append((np.stack([np.array(C)[T].reshape(-1), np.full(m, 0.5), np.zeros(m), np.zeros(m)], -1) * 255).astype(np.uint8)); R.J.append(np.full(m, BI[bone])); R.A.append(np.repeat(np.abs(CN.reshape(-1, 3, 3).mean(1)).argmax(1), 3))
    R.D.append(np.concatenate([np.repeat(v(0, 0, 0)[None], m, 0), np.zeros((m, 1))], 1)); R.n += m


ER = {1: EYER * 1.06, -1: EYER * 0.94}                            # one eye a bit bigger: he is not the sharpest rock
for s, c in ((1, 'L'), (-1, 'R')):
    e = EYEC * v(s, 1, 1)
    lid('lidT' + c, e, 1, ER[s] + 0.08, ER[s] + 0.55, 110); lid('lidB' + c, e, -1, ER[s] + 0.08, ER[s] + 0.5, 100)
log('all rocks', R.count, 'tris', sum(len(t) for t in R.T))


# ---------------------------------------------------------------- core skin
def core_weights(P):
    t, a, h, j, cav, cr, q = core_parts(P)
    W = np.zeros((len(P), len(BONES)), F)
    up = smooth(11, 19, P[:, 1]); W[:, BI['chest']] = up; W[:, BI['waist']] = 1 - up
    hd = smooth(39.0, 42.5, P[:, 1] + 0.25 * q[:, 2]) * (np.abs(P[:, 0]) < 14)
    W *= (1 - hd)[:, None]; W[:, BI['head']] += hd
    ja = smooth(0.7, -0.7, P[:, 1] - 44.0) * smooth(0.5, 5.5, P[:, 2]) * smooth(37.5, 39.0, P[:, 1] + 0.1 * P[:, 2]) * (np.abs(P[:, 0]) < 11)
    W *= (1 - ja)[:, None]; W[:, BI['jaw']] += ja
    hc = hand_core(hand_can(P)) * HS_
    for s, c in ((1, 'L'), (-1, 'R')):
        side = P[:, 0] * s > 0
        m = smooth(3.0, -3.0, np.minimum(a, hc) - t) * side
        w, _ = chain_weights(q, [SHD, ELB, WRI, WRI + v(0, 0, 8)], [0, 3.2, 1.6])
        W *= (1 - m)[:, None]; W[:, BI['armU' + c]] += w[:, 0] * m; W[:, BI['armF' + c]] += w[:, 1] * m; W[:, BI[c + 'hand']] += w[:, 2] * m
        finger_weights(W, hand_can(P), side, c, BI)
    return W / W.sum(1, keepdims=True)


def finger_weights(W, k, side, c, bid):
    for i in range(3):
        on = side & (k[:, 1] > FBY[i] - 1.2) & (np.abs(k[:, 0] - FX[i] * (1 + 0.05 * np.maximum(k[:, 1] - FBY[i], 0))) < 1.16) & (np.abs(k[:, 2]) < 3)
        a = smooth(FBY[i] - 0.7, FBY[i] + 0.6, k[:, 1]) * on; b = smooth(FBY[i] + FL1[i] - 0.6, FBY[i] + FL1[i] + 0.6, k[:, 1]) * on
        W *= (1 - a)[:, None]; W[:, bid[f'{c}f{i}a']] += a * (1 - b); W[:, bid[f'{c}f{i}b']] += a * b
    d = np.minimum(cone(k, TH[0], TH[1], 1, 1), cone(k, TH[1], TH[2], 1, 1)); d2 = box(k, (0, 3.1, 0), (3.0, 3.2, 1.25), 1.0)
    w, _ = chain_weights(k, TH, [0, 0.6])
    a = smooth(0.4, -0.6, d - d2) * side * smooth(-2.7, -3.3, k[:, 0]) * smooth(2.4, 0.9, d)
    W *= (1 - a)[:, None]; W[:, bid[c + 'ta']] += a * w[:, 0]; W[:, bid[c + 'tb']] += a * w[:, 1]


W = core_weights(V)
t_, a_, h_, j_, cav_, cr_, q_ = core_parts(V)
# x = furnace: how deep in the mouth or crater, y = noise seed
deepm = smooth(0.6, -0.2, cav_) * smooth(17, 4, V[:, 2]); deepc = smooth(0.8, -0.2, cr_)
aux = np.stack([np.maximum(deepm, deepc), smooth(6, 0, V[:, 1])], -1).astype(F)
j, w = top4(W)
rk = R.arrays()

# eyes
EV, EN, EG, EJ, ET = [], [], [], [], []
for s in (1, -1):
    b0 = sum(len(x) for x in EV); na, nb = 20, 12
    P = [np.array([np.cos(p) * np.sin(a), np.sin(p) * np.sin(a), np.cos(a)]) for a in np.radians(np.linspace(0, 112, nb)) for p in np.arange(na) * 2 * np.pi / na]
    P = np.array(P, F); r = np.arccos(np.clip(P[:, 2], -1, 1)) / (np.pi / 2); xy = P[:, :2] / np.maximum(np.linalg.norm(P[:, :2], axis=1, keepdims=True), 1e-6)
    EV.append(EYEC * v(s, 1, 1) + P * ER[s]); EN.append(P); EG.append(np.concatenate([xy * r[:, None], np.full((len(P), 1), s)], 1))
    for i in range(nb - 1):
        for k in range(na):
            a, b, c, d = i * na + k, i * na + (k + 1) % na, (i + 1) * na + (k + 1) % na, (i + 1) * na + k
            if i:
                ET.append([b0 + a, b0 + c, b0 + b])
            ET.append([b0 + a, b0 + d, b0 + c])
EV, EN, EG, ET = np.concatenate(EV), np.concatenate(EN), np.concatenate(EG), np.array(ET)
if (EN[ET[:, 0]] * np.cross(EV[ET[:, 1]] - EV[ET[:, 0]], EV[ET[:, 2]] - EV[ET[:, 0]])).sum() < 0:
    ET = ET[:, ::-1]
EJ = np.zeros((len(EV), 4), np.uint8); EJ[:, 0] = BI['head']; EW = np.zeros((len(EV), 4), np.uint8); EW[:, 0] = 255
arrays = {f'rock_{k}': a for k, a in rk.items()}
arrays.update(core_position=V, core_normal=N, core_aux=aux, core_joints=j, core_weights=w, core_index=T.astype(np.uint32),
              eye_position=EV, eye_normal=EN, eye_gaze=EG, eye_joints=EJ, eye_weights=EW, eye_index=ET.astype(np.uint32))
rig = dict(bones=[dict(name=n, parent=-1 if p is None else BI[p], pos=[round(float(x), 4) for x in pos]) for n, p, pos in BONES],
           sockets=dict(mouth=v(0, 44, 15), chin=v(0, 37, 17), crater=v(0, 58, 2), nose=v(0, 47.5, 18.5), palmL=(HROT[1] @ v(0, 4, 1.6)) + WRI, palmR=((HROT[1] @ v(0, 4, 1.6)) + WRI) * v(-1, 1, 1)))
write_raw(f'{OUT}/magnus.raw', dict(name='magnus', rig=rig), arrays)
log('magnus tris: rocks', len(rk['index']), 'core', len(T), 'eyes', len(ET), 'total', len(rk['index']) + len(T) + len(ET), 'verts', len(rk['position']), 'bones', len(BONES))

# ================================================================ the separate hand: 12 units, with a forearm that comes out of the lava
HB2 = [('arm', None, v(0, -9, 0))] + [(n, 'arm' if p is None else p, q) for n, p, q in hand_bones('L')]
BH = {b[0]: i for i, b in enumerate(HB2)}


def hcore(P):
    d = hand_core(P)
    return smin(d, tube(P, [(0, -1, 0), (0, -7, -0.6), (0, -16, -1.0)], [1.9, 2.9, 4.2], 0.6), 1.2).astype(F)


V, T, N = body_surface(hcore, (-8, -15, -6), (6, 13.5, 6), 0.34, 1900)
R = Rocks()
hot2 = lambda P: smooth(0.45, -0.6, hcore(P))
hand_rocks(R, lambda p: p, np.eye(3, dtype=F), BH, 'L', 1.0, hot2)
am = dense(hcore, (-6, -14, -6), (6, -1.5, 6), 0.7, keep=lambda P, N: (P[:, 1] < -2.6) & (P[:, 1] > -13))
plates(R, hcore, am, lambda P: 1.9 + 0 * P[:, 0], 0.6, 0.95, lambda S: np.full(len(S), BH['arm']), 110, heatfn=hot2)
W = np.zeros((len(V), len(HB2)), F); u = smooth(-2.6, 0.6, V[:, 1]); W[:, BH['Lhand']] = u; W[:, BH['arm']] = 1 - u
finger_weights(W, V, np.ones(len(V), bool), 'L', BH)
j, w = top4(W)
rk = R.arrays()
arrays = {f'rock_{k}': a for k, a in rk.items()}
arrays.update(core_position=V, core_normal=N, core_aux=np.stack([V[:, 0] * 0, smooth(-6, -12, V[:, 1])], -1).astype(F), core_joints=j, core_weights=w, core_index=T.astype(np.uint32))
rig = dict(bones=[dict(name=n[1:] if n != 'arm' else n, parent=-1 if p is None else BH[p], pos=[round(float(x), 4) for x in pos]) for n, p, pos in HB2], sockets=dict(palm=v(0, 3.5, 1.8)))
write_raw(f'{OUT}/hand.raw', dict(name='hand', rig=rig), arrays)
log('hand tris: rocks', len(rk['index']), 'core', len(T), 'verts', len(rk['position']))

# ================================================================ tiling textures
n = 512
gy, gx = np.meshgrid(np.arange(n) / n, np.arange(n) / n, indexing='ij')


def pnoise(u, v_, f, seed):
    r = np.random.default_rng(seed).random((f, f)); x, y = u * f, v_ * f; i, j_ = np.floor(x).astype(int), np.floor(y).astype(int); a, b = x - i, y - j_
    a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b); g = lambda p, q: r[p % f, q % f]
    return (g(i, j_) * (1 - a) + g(i + 1, j_) * a) * (1 - b) + (g(i, j_ + 1) * (1 - a) + g(i + 1, j_ + 1) * a) * b


def pfbm(u, v_, f, seed, o=5):
    return sum(pnoise(u, v_, f * 2 ** k, seed + k) * 0.5 ** (k + 1) for k in range(o)) / (1 - 0.5 ** o)


def pcells(u, v_, f, seed):
    r = np.random.default_rng(seed); ox, oy, oh = r.random((f, f)), r.random((f, f)), r.random((f, f))
    x, y = u * f, v_ * f; i, j_ = np.floor(x).astype(int), np.floor(y).astype(int); f1 = np.full(u.shape, 9.0); f2 = f1.copy(); h = f1 * 0
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            p, q = (i + a) % f, (j_ + b) % f; d = np.hypot(i + a + ox[p, q] - x, j_ + b + oy[p, q] - y); near = d < f1
            f2 = np.where(near, f1, np.minimum(f2, d)); h = np.where(near, oh[p, q], h); f1 = np.where(near, d, f1)
    return (f2 - f1) / 2, h


wx, wy = gx + 0.05 * (pfbm(gx, gy, 4, 1) - 0.5), gy + 0.05 * (pfbm(gx, gy, 4, 9) - 0.5)
e, hh = pcells(wx % 1, wy % 1, 6, 5)
e2, h2 = pcells(wx % 1, wy % 1, 17, 6)
height = 0.55 * hh * smooth(0, 0.12, e) + 0.16 * h2 * smooth(0, 0.10, e2) + 0.55 * pfbm(gx, gy, 6, 20) + 0.12 * pfbm(gx, gy, 40, 30, 3)
dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * n / 2 * 0.045; dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * n / 2 * 0.045
nn = np.stack([-dx, -dy, np.ones_like(dx)], -1); nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
gate = smooth(0.46, 0.62, pfbm(gx, gy, 3, 44, 3))
crack = smooth(0.055, 0.012, e) * gate
flow = pfbm(gx, gy, 4, 60, 5)
full = np.ones((n, n), bool)
import OpenImageIO as oiio  # noqa: E402
for name, im in (('magnus_rock', np.stack([nn[..., 0] * 0.5 + 0.5, nn[..., 1] * 0.5 + 0.5, height / height.max()], -1)), ('magnus_lava', np.stack([crack, flow, pcells(wx % 1, wy % 1, 5, 77)[0] * 2.2], -1))):
    o = oiio.ImageOutput.create(f'{OUT}/{name}.png'); o.open(f'{OUT}/{name}.png', oiio.ImageSpec(n, n, 3, 'uint8')); o.write_image(np.ascontiguousarray(np.clip(im * 255 + 0.5, 0, 255).astype(np.uint8)[::-1])); o.close()
log('done')
