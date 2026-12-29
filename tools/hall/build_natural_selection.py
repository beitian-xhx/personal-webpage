r"""
Natural Selection (自然选择号) — v3 Minimalist Sculptural Interstellar Flagship
==============================================================================
"Subtraction to the extreme — win the entire room with a handful of continuous,
 razor-clean sculptural lines."

Key Architectural & Surfacing Principles:
  - Single unbroken C2-smooth chiseled stealth fuselage from stern (-858) to twin
    split light-blade prow (+852) with ZERO seams and ZERO internal septum walls
  - Low-slung flush aerodynamic canopy spine (no boxy tower) with crisp wrap-around
    recessed ice-blue visor slit (`win`)
  - Integrated blended-body swept stealth delta wings with recessed deep-graphite
    trailing bevel & whisper-thin ice-blue edge filament (`dotBlue`)
  - Two ultra-clean recessed shoulder shadow channels revealing restrained brushed
    champagne-gold structural spars (`mliGold`)
  - Sculptural wide bow-arched thin-lip stern cowl framing a deep pitch-black obsidian
    negative-space void with 5 suspended minimalist concentric-ring reactionless fusion
    radiation drive units (`driveGlow` / `auxDriveGlow`)

Outputs:
  - Editable Blender source: D:\project\3Dmodels\NaturalSelection\natural_selection_v3.blend
  - WebGL GLB deliverable:   d:\project\personal webpage\xizhiyun-replica\static\models\hall\ship.glb
  - Multi-view QC renders & metrics JSON (optional via --render-dir)
"""

import argparse
import json
import math
import os
import sys
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

# =============================================================================
# GLOBAL PARAMETERS & PROPORTIONS (Predatory Low-Slung Stealth Blade)
# =============================================================================
SHIP_PARAMS = {
    "version": "v3c_sculptural_minimal_final",
    "bow_x": 852.0,
    "stern_x": -862.0,
    "wing_span_y": 344.0,
    # 5 suspended minimalist concentric-ring fusion radiation drive units
    # Comfortably framed inside the wide arched stern cowl with generous dark negative space!
    # (name, y_blender, z_blender, x_lip, r_outer, r_core)
    "nozzles": [
        ("port_outer",  116.0,  4.0, -836.0, 22.0, 15.5),
        ("port_inner",   59.0,  8.5, -844.0, 25.0, 17.8),
        ("center_main",   0.0, 11.5, -852.0, 28.5, 20.5),
        ("stbd_inner",  -59.0,  8.5, -844.0, 25.0, 17.8),
        ("stbd_outer", -116.0,  4.0, -836.0, 22.0, 15.5),
    ],
}


# =============================================================================
# ULTRA-RESTRAINED 4-TONE MUSEUM AEROSPACE TITANIUM PALETTE
# =============================================================================
def srgb_to_linear(hex_rgb: int):
    r = ((hex_rgb >> 16) & 0xFF) / 255.0
    g = ((hex_rgb >> 8) & 0xFF) / 255.0
    b = (hex_rgb & 0xFF) / 255.0

    def conv(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (conv(r), conv(g), conv(b), 1.0)


MATERIAL_SPECS = {
    # Refined cool lunar matte titanium + deep slate + graphite + obsidian
    "plate":        dict(color=0x9AA7B6, metallic=0.66, roughness=0.31, coat=0.10, coat_rough=0.24),
    "plateB":       dict(color=0x667486, metallic=0.72, roughness=0.29, coat=0.08, coat_rough=0.26),
    "plateC":       dict(color=0x2B3442, metallic=0.68, roughness=0.34, coat=0.06, coat_rough=0.28),
    "dark":         dict(color=0x0B0E14, metallic=0.68, roughness=0.46),
    "trim":         dict(color=0xD4DCE6, metallic=0.90, roughness=0.17),
    # Restrained brushed champagne-gold (tucked inside shoulder shadow slots & thin engine collars)
    "mliGold":      dict(color=0xD2B06E, metallic=0.93, roughness=0.24),
    # Cold, pure ice-blue optical & sensor accents
    "win":          dict(color=0x28A8EE, metallic=0.08, roughness=0.10, emit=0x5CE0FF, emit_str=4.4),
    "dotBlue":      dict(color=0x28BAFF, metallic=0.10, roughness=0.18, emit=0x48D0FF, emit_str=3.2),
    # Core 5-unit fusion radiation drive materials (EXACT names required by exhibits.ts!)
    "driveGlow":    dict(color=0x6AF2FF, metallic=0.04, roughness=0.16, emit=0x4EEAFF, emit_str=4.8),
    "auxDriveGlow": dict(color=0xB0FAFF, metallic=0.06, roughness=0.20, emit=0x9AF6FF, emit_str=3.0),
}


def build_materials():
    mats = {}
    for name, spec in MATERIAL_SPECS.items():
        mat = bpy.data.materials.new(name=name)
        if bpy.app.version < (5, 0, 0):
            mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = srgb_to_linear(spec["color"])
        bsdf.inputs["Metallic"].default_value = spec["metallic"]
        bsdf.inputs["Roughness"].default_value = spec["roughness"]
        if "coat" in spec and "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = spec["coat"]
            bsdf.inputs["Coat Roughness"].default_value = spec.get("coat_rough", 0.25)
        if "emit" in spec:
            bsdf.inputs["Emission Color"].default_value = srgb_to_linear(spec["emit"])
            bsdf.inputs["Emission Strength"].default_value = spec["emit_str"]
        mats[name] = mat
    return mats


# =============================================================================
# SMOOTH MONOTONE SPLINE & INTERPOLATION HELPERS
# =============================================================================
def clamp(v: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return lo if v < lo else (hi if v > hi else v)


def smoothstep(e0: float, e1: float, x: float) -> float:
    t = clamp((x - e0) / (e1 - e0))
    return t * t * (3.0 - 2.0 * t)


def smootherstep(e0: float, e1: float, x: float) -> float:
    t = clamp((x - e0) / (e1 - e0))
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


def catmull_rom_eval(points, x_val: float) -> float:
    """Fritsch-Carlson monotone piecewise cubic Hermite spline (C1-smooth, zero overshoot)."""
    n = len(points)
    if x_val <= points[0][0]:
        return points[0][1]
    if x_val >= points[-1][0]:
        return points[-1][1]
    idx = 0
    for i in range(n - 1):
        if points[i][0] <= x_val <= points[i + 1][0]:
            idx = i
            break
    x0, y0 = points[idx]
    x1, y1 = points[idx + 1]
    dx = x1 - x0
    t = (x_val - x0) / dx if abs(dx) > 1e-8 else 0.0

    def slope(i):
        return (points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0])

    d = [slope(i) for i in range(n - 1)]
    m = [0.0] * n
    m[0] = d[0]
    m[-1] = d[-1]
    for i in range(1, n - 1):
        m[i] = 0.0 if (d[i - 1] * d[i] <= 0.0) else 0.5 * (d[i - 1] + d[i])

    m0, m1 = m[idx], m[idx + 1]
    t2 = t * t
    t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * dx * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * dx * m1


# =============================================================================
# HIGH-PRECISION SCULPTURAL SURFACING BUILDER
# =============================================================================
class SculptBuilder:
    """Builds liquid-smooth surfaces paired with razor-sharp sculptural character creases."""

    def __init__(self, name: str, mats: dict, collection):
        self.name = name
        self.mats = mats
        self.collection = collection
        self.bm = bmesh.new()
        self.mat_list = []
        self.mat_idx_map = {}

    def mat_index(self, mat_name: str) -> int:
        if mat_name not in self.mat_idx_map:
            self.mat_idx_map[mat_name] = len(self.mat_list)
            self.mat_list.append(self.mats[mat_name])
        return self.mat_idx_map[mat_name]

    def _merge_sub(self, sub: bmesh.types.BMesh, mat_name: str, smooth: bool = True, sharp_angle_deg: float = 46.0):
        bmesh.ops.recalc_face_normals(sub, faces=sub.faces)
        idx = self.mat_index(mat_name)
        vmap = {v: self.bm.verts.new(v.co) for v in sub.verts}

        sharp_pairs = set()
        thresh = math.radians(sharp_angle_deg)
        for e in sub.edges:
            is_sharp = (not e.smooth)
            if not is_sharp and len(e.link_faces) == 2:
                if e.calc_face_angle(0.0) > thresh:
                    is_sharp = True
            if is_sharp:
                va, vb = vmap[e.verts[0]], vmap[e.verts[1]]
                sharp_pairs.add((va, vb))
                sharp_pairs.add((vb, va))

        for f in sub.faces:
            try:
                nf = self.bm.faces.new([vmap[v] for v in f.verts])
                nf.material_index = idx
                nf.smooth = smooth
            except ValueError:
                pass

        for e in self.bm.edges:
            if (e.verts[0], e.verts[1]) in sharp_pairs:
                e.smooth = False

        sub.free()

    def add_loft(
        self,
        sections,
        mat_name: str,
        cap_start=True,
        cap_end=True,
        smooth=True,
        sharp_ring_indices=(),
        sharp_cap_rings=True,
        mirror_y=False,
        sharp_angle_deg=48.0,
    ):
        n_ring = len(sections[0])
        signs = [1, -1] if mirror_y else [1]
        sharp_set = set(sharp_ring_indices)

        for s in signs:
            sub = bmesh.new()
            rings = []
            for sec in sections:
                pts = [(p[0], p[1] * s, p[2]) for p in sec]
                if s == -1:
                    pts = list(reversed(pts))
                rings.append([sub.verts.new(p) for p in pts])

            for i in range(len(rings) - 1):
                r0, r1 = rings[i], rings[i + 1]
                for j in range(n_ring):
                    jn = (j + 1) % n_ring
                    try:
                        sub.faces.new([r0[j], r0[jn], r1[jn], r1[j]])
                    except ValueError:
                        pass

            if cap_start:
                try:
                    sub.faces.new(list(reversed(rings[0])))
                except ValueError:
                    pass
            if cap_end:
                try:
                    sub.faces.new(rings[-1])
                except ValueError:
                    pass

            if sharp_set:
                mapped_sharp = {(n_ring - 1 - k) if s == -1 else k for k in sharp_set}
                for i in range(len(rings) - 1):
                    for k in mapped_sharp:
                        e = sub.edges.get((rings[i][k], rings[i + 1][k]))
                        if e:
                            e.smooth = False

            if sharp_cap_rings:
                for ring_cap in (rings[0] if cap_start else [], rings[-1] if cap_end else []):
                    for j in range(len(ring_cap)):
                        e = sub.edges.get((ring_cap[j], ring_cap[(j + 1) % len(ring_cap)]))
                        if e:
                            e.smooth = False

            self._merge_sub(sub, mat_name, smooth=smooth, sharp_angle_deg=sharp_angle_deg)

    def add_open_ribbon_tube(self, spine_pts, half_w, half_h, mat_name: str, mirror_y=False, smooth=True, segs=8):
        n = len(spine_pts)
        sections = []
        for i, p in enumerate(spine_pts):
            pv = Vector(p)
            if i == 0:
                t = (Vector(spine_pts[1]) - pv).normalized()
            elif i == n - 1:
                t = (pv - Vector(spine_pts[-2])).normalized()
            else:
                t = (Vector(spine_pts[i + 1]) - Vector(spine_pts[i - 1])).normalized()
            up = Vector((0, 0, 1))
            if abs(t.dot(up)) > 0.95:
                up = Vector((0, 1, 0))
            side = t.cross(up).normalized()
            nrm = side.cross(t).normalized()
            hw = half_w[i] if isinstance(half_w, (list, tuple)) else half_w
            hh = half_h[i] if isinstance(half_h, (list, tuple)) else half_h
            ring = []
            for k in range(segs):
                ang = 2.0 * math.pi * k / segs
                pt = pv + side * (hw * math.cos(ang)) + nrm * (hh * math.sin(ang))
                ring.append((pt.x, pt.y, pt.z))
            sections.append(ring)
        self.add_loft(sections, mat_name, cap_start=True, cap_end=True, smooth=smooth, mirror_y=mirror_y)

    def add_ring_tube(
        self,
        center,
        axis,
        r_outer: float,
        r_inner: float,
        length: float,
        mat_name: str,
        segs: int = 48,
        bevel: float = 0.0,
        smooth=True,
        mirror_y=False,
    ):
        cx, cy, cz = center
        ax = Vector(axis).normalized()
        signs = [1, -1] if (mirror_y and abs(cy) > 1e-4) else [1]
        for s in signs:
            c_vec = Vector((cx, cy * s, cz))
            a_vec = Vector((ax.x, ax.y * s, ax.z)).normalized()
            sub = bmesh.new()
            hl = length * 0.5
            o0, o1, i0, i1 = [], [], [], []
            for k in range(segs):
                ang = 2.0 * math.pi * k / segs
                ca, sa = math.cos(ang), math.sin(ang)
                o0.append(sub.verts.new((r_outer * ca, r_outer * sa, -hl)))
                o1.append(sub.verts.new((r_outer * ca, r_outer * sa,  hl)))
                i0.append(sub.verts.new((r_inner * ca, r_inner * sa, -hl)))
                i1.append(sub.verts.new((r_inner * ca, r_inner * sa,  hl)))
            for k in range(segs):
                kn = (k + 1) % segs
                sub.faces.new([o0[k], o0[kn], o1[kn], o1[k]])
                sub.faces.new([i1[k], i1[kn], i0[kn], i0[k]])
                sub.faces.new([o1[k], o1[kn], i1[kn], i1[k]])
                sub.faces.new([i0[k], i0[kn], o0[kn], o0[k]])
            bmesh.ops.recalc_face_normals(sub, faces=sub.faces)
            if bevel > 0.0:
                edges = [e for e in sub.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > 1.0]
                if edges:
                    bmesh.ops.bevel(sub, geom=edges, offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
            quat = Vector((0, 0, 1)).rotation_difference(a_vec)
            mat = Matrix.Translation(c_vec) @ quat.to_matrix().to_4x4()
            bmesh.ops.transform(sub, matrix=mat, verts=sub.verts)
            self._merge_sub(sub, mat_name, smooth=smooth, sharp_angle_deg=52.0)

    def add_lathe_x(self, center, profile_xr, mat_name: str, segs: int = 44, smooth: bool = True, mirror_y: bool = False):
        cx, cy, cz = center
        signs = [1, -1] if (mirror_y and abs(cy) > 1e-4) else [1]
        for s in signs:
            sub = bmesh.new()
            ring_verts = []
            for lx, r in profile_xr:
                if r <= 1e-4:
                    ring_verts.append([sub.verts.new((lx, 0.0, 0.0))])
                else:
                    ring = []
                    for k in range(segs):
                        ang = 2.0 * math.pi * k / segs
                        ring.append(sub.verts.new((lx, r * math.cos(ang), r * math.sin(ang))))
                    ring_verts.append(ring)
            for i in range(len(ring_verts) - 1):
                r0, r1 = ring_verts[i], ring_verts[i + 1]
                if len(r0) == 1 and len(r1) == segs:
                    for k in range(segs):
                        kn = (k + 1) % segs
                        sub.faces.new([r0[0], r1[k], r1[kn]])
                elif len(r0) == segs and len(r1) == 1:
                    for k in range(segs):
                        kn = (k + 1) % segs
                        sub.faces.new([r0[k], r1[0], r0[kn]])
                elif len(r0) == segs and len(r1) == segs:
                    for k in range(segs):
                        kn = (k + 1) % segs
                        sub.faces.new([r0[k], r1[k], r1[kn], r0[kn]])
            mat = Matrix.Translation((cx, cy * s, cz))
            bmesh.ops.transform(sub, matrix=mat, verts=sub.verts)
            self._merge_sub(sub, mat_name, smooth=smooth, sharp_angle_deg=55.0)

    def add_box(self, center, size, mat_name: str, rot=(0.0, 0.0, 0.0), bevel: float = 0.0, mirror_y=False):
        cx, cy, cz = center
        sx, sy, sz = size
        rx, ry, rz = rot
        signs = [1, -1] if (mirror_y and abs(cy) > 1e-4) else [1]
        for s in signs:
            sub = bmesh.new()
            bmesh.ops.create_cube(sub, size=1.0)
            bmesh.ops.scale(sub, vec=(sx, sy, sz), verts=sub.verts)
            if bevel > 0.0:
                b = min(bevel, min(sx, sy, sz) * 0.38)
                if b > 0.05:
                    bmesh.ops.bevel(sub, geom=list(sub.edges), offset=b, segments=2, affect='EDGES', clamp_overlap=True)
            m_rot = Euler((rx * s, ry, rz * s), 'XYZ').to_matrix().to_4x4()
            m_tr = Matrix.Translation((cx, cy * s, cz))
            bmesh.ops.transform(sub, matrix=m_tr @ m_rot, verts=sub.verts)
            self._merge_sub(sub, mat_name, smooth=True, sharp_angle_deg=48.0)

    def finalize(self):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for mat in self.mat_list:
            mesh.materials.append(mat)
        obj = bpy.data.objects.new(self.name, mesh)
        self.collection.objects.link(obj)

        mod_es = obj.modifiers.new(name="CreaseSplit", type='EDGE_SPLIT')
        mod_es.use_edge_angle = False
        mod_es.use_edge_sharp = True
        return obj


# =============================================================================
# MASTER CONTINUOUS SPLINE CURVES — ULTRA-SLEEK CHISELED STEALTH PROPORTIONS
# =============================================================================
HULL_WIDTH_CTRL = [
    (-858.0, 162.0),   # Generous wide sculpted bow-arch framing all 5 engines cleanly!
    (-795.0, 170.0),
    (-680.0, 162.0),
    (-500.0, 132.0),
    (-280.0, 106.0),
    ( -80.0, 104.0),
    ( 120.0, 104.0),
    ( 300.0,  92.0),
    ( 480.0,  70.0),
    ( 660.0,  46.0),
    ( 790.0,  28.0),
    ( 852.0,  17.5),
]

HULL_TOP_CTRL = [
    (-858.0,  60.0),
    (-780.0,  66.0),
    (-600.0,  70.0),
    (-320.0,  74.0),
    (-100.0,  86.0),
    (  40.0,  88.0),
    ( 220.0,  72.0),
    ( 420.0,  48.0),
    ( 620.0,  26.0),
    ( 770.0,  12.0),
    ( 852.0,   4.2),
]

HULL_BOT_CTRL = [
    (-858.0, -47.0),
    (-780.0, -52.0),
    (-600.0, -56.0),
    (-320.0, -56.0),
    ( -40.0, -58.0),
    ( 200.0, -54.0),
    ( 420.0, -40.0),
    ( 620.0, -23.0),
    ( 770.0, -10.5),
    ( 852.0,  -3.2),
]

HULL_CHINE_CTRL = [
    (-858.0,   7.5),
    (-700.0,   8.5),
    (-400.0,   5.0),
    (   0.0,   6.0),
    ( 320.0,   7.0),
    ( 640.0,   4.0),
    ( 852.0,   0.8),
]


def hull_w(x: float) -> float:
    return catmull_rom_eval(HULL_WIDTH_CTRL, x)


def hull_top(x: float) -> float:
    return catmull_rom_eval(HULL_TOP_CTRL, x)


def hull_bot(x: float) -> float:
    return catmull_rom_eval(HULL_BOT_CTRL, x)


def hull_chine(x: float) -> float:
    return catmull_rom_eval(HULL_CHINE_CTRL, x)


def split_half_gap(x: float) -> float:
    """Smooth C2 inner split opening along the twin light-blade prow (zero step!)."""
    if x <= 375.0:
        return 0.0
    t_open = smootherstep(375.0, 505.0, x)
    t_tip = smootherstep(680.0, 852.0, x)
    return 14.2 * t_open - 3.6 * t_tip


def stern_lip_sweep(x: float, y_norm: float) -> float:
    """Graceful architectural bow-arch sweep at the stern cowl lip."""
    if x >= -765.0:
        return 0.0
    t_aft = smootherstep(-765.0, -858.0, x)
    return 15.0 * (abs(y_norm) ** 1.85) * t_aft


def port_profile_points(x: float):
    """
    Returns the 11 outer Port (+Y) profile points from dorsal crest (0) to ventral keel (10)
    at longitudinal station x. Shared identically by main hull, split prow, and stern lip
    for 100.000% C2 geometric continuity with ZERO seams!
    """
    w = hull_w(x)
    zt = hull_top(x)
    zb = hull_bot(x)
    zc = hull_chine(x)
    y_in = split_half_gap(x)
    w = max(w, y_in + 5.8)

    # Recessed upper-shoulder shadow channel along X in [-560, +320]
    slot_t = smootherstep(-580.0, -480.0, x) * (1.0 - smootherstep(240.0, 345.0, x))
    # Broaden stern arch smoothly between X = -640 and -858 so ALL 5 rings sit inside generous dark negative space!
    stern_t = smootherstep(-620.0, -810.0, x)

    def sx(y_val):
        yn = clamp(y_val / max(w, 1.0), 0.0, 1.0)
        return x + stern_lip_sweep(x, yn)

    def y_at(u):
        return y_in + (w - y_in) * u

    # Shoulder ridge flares gently outward toward the stern arch (0.56 -> 0.74)
    u_sh = 0.56 + 0.18 * stern_t
    u_fl = 0.76 + 0.14 * stern_t
    u_lo = 0.68 + 0.16 * stern_t

    y0 = y_at(0.0)
    y1 = y_at(0.32 + 0.08 * stern_t)
    y2 = y_at(u_sh)
    y3 = y_at(u_fl)
    y4 = y_at(1.0)

    z0 = zt
    z1 = zt - (zt - zc) * (0.08 - 0.03 * stern_t)
    z2 = zc + (zt - zc) * (0.72 + 0.14 * stern_t)     # Broad arched roof at stern!
    z3_hi = zc + (zt - zc) * (0.44 + 0.12 * stern_t)
    z3_in = zc + (zt - zc) * (0.36 + 0.10 * stern_t)

    y2_slot = y2 - 6.5 * slot_t
    y3_slot = y3 - 5.5 * slot_t

    zb1 = zc + (zb - zc) * (0.44 + 0.30 * stern_t)    # Generous lower arch at stern!
    zb2 = zc + (zb - zc) * (0.88 + 0.06 * stern_t)
    zb3 = zb

    return [
        (sx(y0),      y0,             z0),                          # 0: dorsal crest / inner top
        (sx(y1),      y1,             z1),                          # 1: dorsal crown
        (sx(y2),      y2,             z2),                          # 2: SHARP stealth shoulder ridge
        (sx(y2_slot), y2_slot,        z2 - 5.5 * slot_t - 0.8),     # 3: shadow slot upper
        (sx(y3_slot), y3_slot,        z3_in),                       # 4: shadow slot lower
        (sx(y3),      y3,             z3_hi - 6.0 * slot_t),        # 5: flank bevel
        (sx(y4),      y4,             zc + 1.6 + 6.0 * stern_t),    # 6: SHARP outer chine top
        (sx(y4),      y4,             zc - 1.6 - 6.0 * stern_t),    # 7: SHARP outer chine bottom
        (sx(y_at(u_lo)), y_at(u_lo),  zb1),                         # 8: lower stealth flank
        (sx(y_at(0.32 + 0.12 * stern_t)), y_at(0.32 + 0.12 * stern_t), zb2),  # 9: ventral chine
        (sx(y0),      y0,             zb3),                         # 10: ventral keel / inner bottom
    ]


def full_hull_ring(x: float):
    """
    Full closed 20-vertex ring (Port + Starboard, NO internal Y=0 septum wall!)
    for X <= +375.
    """
    port = port_profile_points(x)
    # Append mirrored starboard points excluding shared center points 0 and 10
    full = list(port)
    for p in reversed(port[1:-1]):
        full.append((p[0], -p[1], p[2]))
    return full


# =============================================================================
# PART 1: UNIFIED SEAMLESS CHISELED STEALTH FUSELAGE + SPLIT LIGHT-BLADE PROW
# =============================================================================
def build_sculpted_fuselage(mats, col):
    mb = SculptBuilder("01_Sculpted_Fuselage", mats, col)

    # 1A) Full Unbroken Fuselage Shell from Hollow Stern Lip (-858) to Prow Split (+375)
    # ZERO internal Y=0 center septum! Hollow rear opening connects identically to Part 4!
    xs_stern = [-858.0 + (-755.0 - (-858.0)) * (i / 10.0) for i in range(10)]
    xs_body  = [-755.0 + ( 375.0 - (-755.0)) * (i / 38.0) for i in range(39)]
    xs_main = xs_stern + xs_body
    # Sharp creases on full 20-vertex ring:
    # Port: 2, 3, 4, 6, 7, 9  |  Starboard mirrored: 11, 13, 14, 16, 17, 18
    sharp_full = (2, 3, 4, 6, 7, 9, 11, 13, 14, 16, 17, 18)
    mb.add_loft(
        [full_hull_ring(x) for x in xs_main],
        "plate",
        cap_start=False,   # Connects seamlessly to Part 4 silver lip & pitch-black obsidian chamber!
        cap_end=False,     # Connects seamlessly to twin split prow blades at X = +375!
        smooth=True,
        sharp_ring_indices=sharp_full,
        sharp_cap_rings=True,
        sharp_angle_deg=44.0,
    )

    # 1B) Twin Sculpted Light-Blade Split Prow Prongs (X = +375 to +852, mirrored Port & Starboard)
    # Uses the EXACT same port_profile_points(x) at X=+375 -> 100.000% invisible C2 handoff!
    def prow_blade_ring(x: float):
        port = port_profile_points(x)
        y_in = split_half_gap(x)
        zc = hull_chine(x)
        # Close inner split wall smoothly
        return port + [
            (x, y_in + 1.0, zc - 2.6),
            (x, y_in + 1.0, zc + 2.6),
        ]

    xs_prow = [375.0 + (852.0 - 375.0) * (i / 30.0) for i in range(31)]
    mb.add_loft(
        [prow_blade_ring(x) for x in xs_prow],
        "plate",
        cap_start=True,
        cap_end=True,
        smooth=True,
        sharp_ring_indices=(0, 2, 6, 7, 9, 10),
        sharp_cap_rings=True,
        mirror_y=True,
        sharp_angle_deg=44.0,
    )

    # 1C) Smooth-Tapering Dark Graphite Two-Tone Belly Plate (melts seamlessly into prow, zero step!)
    def belly_ring(x: float):
        w = hull_w(x) * 0.62
        t_fade = 1.0 - smootherstep(245.0, 370.0, x)
        zb = hull_bot(x) - 1.2 * t_fade + 2.5 * (1.0 - t_fade)
        zc = hull_chine(x) - 14.0
        return [
            (x, -w * (0.4 + 0.6 * t_fade), zc + (zb - zc) * 0.45),
            (x, -w * 0.45 * (0.4 + 0.6 * t_fade), zb + 0.6),
            (x,  0.0, zb),
            (x,  w * 0.45 * (0.4 + 0.6 * t_fade), zb + 0.6),
            (x,  w * (0.4 + 0.6 * t_fade), zc + (zb - zc) * 0.45),
            (x,  w * 0.45, zc),
            (x, -w * 0.45, zc),
        ]

    xs_b = [-755.0 + (370.0 - (-755.0)) * (i / 38.0) for i in range(39)]
    mb.add_loft([belly_ring(x) for x in xs_b], "plateC", cap_start=True, cap_end=True, smooth=True, sharp_ring_indices=(0, 4))

    # 1D) Prow Central Split Obsidian Trough & Single Whisper-Thin Ice-Blue Sensor Filament
    def cleft_ring(x: float):
        g = max(3.5, split_half_gap(x) + 1.2)
        zt = hull_top(x) * 0.30
        zb = hull_bot(x) * 0.45
        return [(x, -g, zt), (x, g, zt), (x, g, zb), (x, -g, zb)]

    xs_cleft = [375.0 + (790.0 - 375.0) * (i / 18.0) for i in range(19)]
    mb.add_loft([cleft_ring(x) for x in xs_cleft], "dark", cap_start=True, cap_end=True, smooth=False)

    fil_xs = [410.0 + (825.0 - 410.0) * (i / 20.0) for i in range(21)]
    fil_pts = [(x, 0.0, hull_chine(x) + 1.8) for x in fil_xs]
    fil_hw = [2.4 * (1.0 - 0.65 * (i / 20.0)) for i in range(21)]
    fil_hh = [1.7 * (1.0 - 0.55 * (i / 20.0)) for i in range(21)]
    mb.add_open_ribbon_tube(fil_pts, fil_hw, fil_hh, "dotBlue", smooth=True)

    blade_xs = [445.0 + (846.0 - 445.0) * (i / 18.0) for i in range(19)]
    blade_pts = [(x, split_half_gap(x) + 0.6, hull_chine(x) + 1.2) for x in blade_xs]
    mb.add_open_ribbon_tube(blade_pts, 1.1, 1.9, "trim", mirror_y=True, smooth=True)

    return mb.finalize()


# =============================================================================
# PART 2: SLEEK CHISELED DORSAL CANOPY RIDGE, GLOWING ICE-BLUE VISOR SLIT
#         & RESTRAINED BRUSHED CHAMPAGNE-GOLD SHOULDER CHANNEL SPARS
# =============================================================================
def build_canopy_and_accents(mats, col):
    mb = SculptBuilder("02_Canopy_And_Accents", mats, col)

    def canopy_z_profile(x: float) -> float:
        fwd = 1.0 - smootherstep(45.0, 275.0, x)
        aft = smootherstep(-520.0, -40.0, x)
        return hull_top(x) + 27.5 * (fwd ** 1.15) * (aft ** 1.35)

    def canopy_half_w(x: float) -> float:
        fwd = 1.0 - smootherstep(45.0, 285.0, x)
        aft = smootherstep(-530.0, -60.0, x)
        return 6.0 + 44.0 * (fwd ** 0.9) * (aft ** 1.1)

    def canopy_ring(x: float):
        zt = canopy_z_profile(x)
        zb = hull_top(x) - 10.0
        hw = canopy_half_w(x)
        return [
            (x,  0.0,       zt + 0.8),
            (x, -hw * 0.44, zt - 1.4),
            (x, -hw * 0.86, zb + (zt - zb) * 0.46),
            (x, -hw,        zb + 2.0),
            (x, -hw * 0.80, zb - 6.0),
            (x,  hw * 0.80, zb - 6.0),
            (x,  hw,        zb + 2.0),
            (x,  hw * 0.86, zb + (zt - zb) * 0.46),
            (x,  hw * 0.44, zt - 1.4),
        ]

    xs_can = [-525.0 + (280.0 - (-525.0)) * (i / 48.0) for i in range(49)]
    mb.add_loft(
        [canopy_ring(x) for x in xs_can],
        "plateB",
        cap_start=True,
        cap_end=True,
        smooth=True,
        sharp_ring_indices=(1, 3, 6, 8),
    )

    # Flush Dark Graphite Dorsal Spine Cap
    def cap_ring(x: float):
        zt = canopy_z_profile(x) + 1.1
        hw = canopy_half_w(x) * 0.36
        return [
            (x, -hw, zt - 1.2), (x, 0.0, zt), (x, hw, zt - 1.2),
            (x, hw * 0.8, zt - 4.5), (x, -hw * 0.8, zt - 4.5),
        ]

    xs_cap = [-480.0 + (95.0 - (-480.0)) * (i / 30.0) for i in range(31)]
    mb.add_loft([cap_ring(x) for x in xs_cap], "plateC", cap_start=True, cap_end=True, smooth=True, sharp_ring_indices=(0, 2))

    # 2B) CRISP GLOWING ICE-BLUE WRAP-AROUND BRIDGE VISOR SLIT (cleanly proud of dark bezel!)
    n_vis = 29
    bezel_pts = []
    glow_pts = []
    for i in range(n_vis):
        a = -1.0 + 2.0 * (i / (n_vis - 1))
        vx = 186.0 - 92.0 * (a * a)
        hw_at_x = canopy_half_w(vx)
        vy = a * hw_at_x * (0.64 + 0.14 * abs(a))
        zt = canopy_z_profile(vx)
        zb = hull_top(vx) - 10.0
        u_lat = clamp(abs(vy) / max(hw_at_x, 1.0), 0.0, 1.0)
        if u_lat <= 0.44:
            z_surf = zt + 0.8 - (2.2 * (u_lat / 0.44))
        else:
            t_ch = (u_lat - 0.44) / 0.42
            z_surf = (zt - 1.4) + ((zb + (zt - zb) * 0.46) - (zt - 1.4)) * clamp(t_ch)

        nx = 0.68 * (1.0 - 0.65 * (a * a))
        ny = 0.72 * a
        nz = 0.46
        n_vec = Vector((nx, ny, nz)).normalized()
        p_base = Vector((vx, vy, z_surf))
        p_bezel = p_base + n_vec * 1.4
        p_glow = p_base + n_vec * 4.5
        bezel_pts.append((p_bezel.x, p_bezel.y, p_bezel.z))
        glow_pts.append((p_glow.x, p_glow.y, p_glow.z))

    mb.add_open_ribbon_tube(bezel_pts, 4.4, 3.6, "dark", smooth=True, segs=8)
    mb.add_open_ribbon_tube(glow_pts, 2.0, 1.85, "win", smooth=True, segs=8)

    # 2C) RESTRAINED BRUSHED CHAMPAGNE-GOLD INNER STRUCTURAL SPARS IN THE UPPER SHOULDER CHANNELS
    xs_slot = [-545.0 + (310.0 - (-545.0)) * (i / 36.0) for i in range(37)]
    dark_slot_pts = []
    gold_rib_pts = []
    for x in xs_slot:
        w = hull_w(x)
        zt = hull_top(x)
        zc = hull_chine(x)
        slot_t = smootherstep(-570.0, -480.0, x) * (1.0 - smootherstep(235.0, 330.0, x))
        y_base = w * 0.65 - 5.8 * slot_t
        z_base = zc + (zt - zc) * 0.56
        dark_slot_pts.append((x, y_base - 1.2, z_base))
        gold_rib_pts.append((x, y_base + 1.8, z_base + 0.3))

    slot_w = [4.6 * smootherstep(-545.0, -475.0, x) * (1.0 - smootherstep(235.0, 310.0, x)) + 0.4 for x in xs_slot]
    gold_w = [1.55 * smootherstep(-530.0, -460.0, x) * (1.0 - smootherstep(220.0, 295.0, x)) + 0.15 for x in xs_slot]
    mb.add_open_ribbon_tube(dark_slot_pts, slot_w, [4.2] * len(xs_slot), "dark", mirror_y=True, smooth=True)
    mb.add_open_ribbon_tube(gold_rib_pts, gold_w, [1.65] * len(xs_slot), "mliGold", mirror_y=True, smooth=True)

    return mb.finalize()


# =============================================================================
# PART 3: INTEGRATED BLENDED-BODY SWEPT STEALTH RAZOR WINGS
# =============================================================================
def build_blended_wings(mats, col):
    mb = SculptBuilder("03_Blended_Wings", mats, col)

    n_span = 40
    y_root = 82.0
    y_tip = SHIP_PARAMS["wing_span_y"]  # 344.0

    def wing_le_x(s: float) -> float:
        return 170.0 - 805.0 * (s ** 1.08)

    def wing_te_x(s: float) -> float:
        base = -758.0 + 36.0 * s
        scallop = 48.0 * math.sin(math.pi * (s ** 0.90))
        return base + scallop

    def wing_z_center(s: float) -> float:
        return 7.0 - 10.0 * smootherstep(0.0, 1.0, s)

    def wing_half_thick(s: float) -> float:
        return 2.6 + 22.5 * ((1.0 - s) ** 2.2)

    def wing_front_ring(s: float):
        y = y_root + (y_tip - y_root) * s
        x_le = wing_le_x(s)
        x_te = wing_te_x(s)
        chord = max(28.0, x_le - x_te)
        zc = wing_z_center(s)
        ht = wing_half_thick(s)

        def prof(u):
            if u <= 0.36:
                return math.sin((u / 0.36) * math.pi * 0.5) ** 0.86
            return math.sin(((1.0 - u) / 0.64) * math.pi * 0.5) ** 0.90

        us_top = [0.0, 0.08, 0.18, 0.28, 0.36, 0.48, 0.60, 0.72]
        pts = [(x_le - chord * u, y, zc + ht * prof(u) * 1.04) for u in us_top]
        for u in reversed(us_top[1:]):
            pts.append((x_le - chord * u, y, zc - ht * prof(u) * 0.82))
        return pts

    mb.add_loft(
        [wing_front_ring(i / (n_span - 1)) for i in range(n_span)],
        "plate",
        cap_start=True,
        cap_end=True,
        smooth=True,
        sharp_ring_indices=(0, 4, 7, 8),
        mirror_y=True,
    )

    def wing_rear_ring(s: float):
        y = y_root + (y_tip - y_root) * s
        x_le = wing_le_x(s)
        x_te = wing_te_x(s)
        chord = max(28.0, x_le - x_te)
        zc = wing_z_center(s)
        ht = wing_half_thick(s) * 0.92

        def prof(u):
            return math.sin(((1.0 - u) / 0.64) * math.pi * 0.5) ** 0.90

        us = [0.68, 0.78, 0.89, 1.00]
        pts = [(x_le - chord * u, y, zc + ht * prof(u) * 1.02) for u in us]
        for u in reversed(us[:-1]):
            pts.append((x_le - chord * u, y, zc - ht * prof(u) * 0.80))
        return pts

    mb.add_loft(
        [wing_rear_ring(i / (n_span - 1)) for i in range(n_span)],
        "plateC",
        cap_start=True,
        cap_end=True,
        smooth=True,
        sharp_ring_indices=(0, 3),
        mirror_y=True,
    )

    for z_sign in (1.0, -1.0):
        pts = []
        for i in range(25):
            s = 0.16 + (0.94 - 0.16) * (i / 24.0)
            y = y_root + (y_tip - y_root) * s
            x_le = wing_le_x(s)
            x_te = wing_te_x(s)
            chord = max(28.0, x_le - x_te)
            u = 0.72
            x = x_le - chord * u
            p = math.sin(((1.0 - u) / 0.64) * math.pi * 0.5) ** 0.90
            z = wing_z_center(s) + z_sign * (wing_half_thick(s) * p * (1.03 if z_sign > 0 else 0.81) + 0.45)
            pts.append((x, y, z))
        hw = [1.25 * math.sin(math.pi * (i / 24.0)) + 0.2 for i in range(25)]
        mb.add_open_ribbon_tube(pts, hw, [0.65] * 25, "dotBlue", mirror_y=True, smooth=True, segs=6)

    return mb.finalize()


# =============================================================================
# PART 4: SEAMLESS WIDE ARCHED STERN LIP, PITCH-BLACK OBSIDIAN VOID &
#         5 SUSPENDED MINIMALIST CONCENTRIC-RING FUSION DRIVES
# =============================================================================
def build_stern_cowl_and_drives(mats, col):
    mb = SculptBuilder("04_Stern_Drives", mats, col)

    # 4A) Exact Matched Thin-Wall Stern Lip & Deep Obsidian Negative-Space Cavity!
    # Uses the IDENTICAL full_hull_ring(-858.0) outer ring as Part 1 -> 100% seamless, ZERO poke-through!
    def inset_ring(ring, inset_y: float, inset_z: float, dx: float = 0.0):
        cz = 7.0
        out = []
        for (px, py, pz) in ring:
            sy = max(0.0, abs(py) - inset_y) * (1.0 if py >= 0 else -1.0)
            dz = pz - cz
            sz = cz + max(0.0, abs(dz) - inset_z) * (1.0 if dz >= 0 else -1.0)
            out.append((px + dx, sy, sz))
        return out

    lip_outer = full_hull_ring(-858.0)
    lip_mid   = inset_ring(lip_outer, 2.8, 2.6, dx=-2.5)
    lip_inner = inset_ring(lip_outer, 6.4, 6.0, dx=2.0)

    # Razor machined satin-silver architectural lip framing the wide arched stern opening
    mb.add_loft([lip_outer, lip_mid, lip_inner], "trim", cap_start=False, cap_end=False, smooth=True)

    # Deep pitch-black obsidian negative-space chamber receding cleanly to X = -755 (with rear cap!)
    xs_cav = [-856.0, -836.0, -808.0, -780.0, -756.0]
    cav_rings = [inset_ring(full_hull_ring(x), 6.8, 6.4) for x in xs_cav]
    # Reversed ring order makes all cavity walls + rear bulkhead face inward toward the stern viewer!
    mb.add_loft(list(reversed(cav_rings)), "dark", cap_start=True, cap_end=False, smooth=True, sharp_cap_rings=True)

    # 4B) 5 SUSPENDED MINIMALIST CONCENTRIC-RING FUSION RADIATION DRIVE UNITS
    # Pure cantilevered thin-wall concentric geometry floating inside the dark obsidian void (ZERO poking fins!)
    for (unit_name, ny, nz, x_lip, r_outer, r_core) in SHIP_PARAMS["nozzles"]:
        # 1) Deep dark recessed cantilevered sleeve anchored invisibly into the rear obsidian bulkhead (-756)
        sleeve_len = abs(x_lip + 10.0 - (-756.0))
        mb.add_ring_tube(
            (x_lip + 10.0 + sleeve_len * 0.5, ny, nz),
            (1, 0, 0),
            r_outer - 1.2,
            r_outer - 3.8,
            sleeve_len,
            "dark",
            segs=44,
            smooth=True,
        )

        # 2) Outer ultra-sleek machined titanium thin-walled primary ring
        mb.add_ring_tube(
            (x_lip + 10.0, ny, nz),
            (1, 0, 0),
            r_outer,
            r_outer - 2.2,
            23.0,
            "plateB",
            segs=48,
            bevel=0.45,
            smooth=True,
        )
        # Razor satin-silver exit rim halo
        mb.add_ring_tube(
            (x_lip - 1.5, ny, nz),
            (1, 0, 0),
            r_outer + 0.3,
            r_outer - 1.9,
            3.5,
            "trim",
            segs=48,
            bevel=0.3,
            smooth=True,
        )

        # 3) Recessed thin brushed champagne-gold magnetic confinement collar
        mb.add_ring_tube(
            (x_lip + 23.0, ny, nz),
            (1, 0, 0),
            r_outer + 0.7,
            r_outer - 1.2,
            4.0,
            "mliGold",
            segs=48,
            bevel=0.25,
            smooth=True,
        )

        # 4) 4 Ultra-slim dark-titanium radial suspension spider blades
        for k in range(4):
            ang = math.radians(k * 90.0 + 45.0)
            r_mid = (r_outer - 1.8 + r_core + 2.0) * 0.5
            span_r = (r_outer - 1.8) - (r_core + 1.6) + 2.0
            vy = ny + r_mid * math.cos(ang)
            vz = nz + r_mid * math.sin(ang)
            mb.add_box(
                (x_lip + 14.0, vy, vz),
                (14.0, span_r, 1.3),
                "dark",
                rot=(ang, 0.0, 0.0),
                bevel=0.2,
            )

        # 5) AUXILIARY STEADY-STATE CONTAINMENT HALO RINGS (`auxDriveGlow`)
        mb.add_ring_tube(
            (x_lip + 8.5, ny, nz),
            (1, 0, 0),
            r_core + 2.2,
            r_core + 0.4,
            4.4,
            "auxDriveGlow",
            segs=48,
            bevel=0.2,
            smooth=True,
        )
        mb.add_ring_tube(
            (x_lip + 20.5, ny, nz),
            (1, 0, 0),
            r_core + 1.1,
            r_core - 0.6,
            3.5,
            "auxDriveGlow",
            segs=44,
            smooth=True,
        )

        # 6) INCANDESCENT ICE-BLUE NUCLEAR FUSION RADIATION CORE (`driveGlow`)
        core_prof = [
            (-5.0,  0.0),
            (-3.8,  r_core * 0.36),
            ( 0.0,  r_core * 0.72),
            ( 5.5,  r_core * 0.96),
            (13.0,  r_core * 0.98),
            (18.0,  r_core * 0.72),
            (21.0,  0.0),
        ]
        mb.add_lathe_x((x_lip + 25.5, ny, nz), core_prof, "driveGlow", segs=40, smooth=True)

    return mb.finalize()


# =============================================================================
# SCENE ASSEMBLY, GALLERY LIGHTING & 5-VIEW CYCLES STUDIO RENDERING
# =============================================================================
def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def build_ship():
    clear_scene()
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0

    ship_col = bpy.data.collections.new("NaturalSelection_v3")
    scene.collection.children.link(ship_col)

    mats = build_materials()

    objs = [
        build_sculpted_fuselage(mats, ship_col),
        build_canopy_and_accents(mats, ship_col),
        build_blended_wings(mats, ship_col),
        build_stern_cowl_and_drives(mats, ship_col),
    ]

    root = bpy.data.objects.new("NaturalSelection_Root", None)
    root.empty_display_type = 'PLAIN_AXES'
    root.empty_display_size = 50.0
    ship_col.objects.link(root)
    for o in objs:
        o.parent = root

    return root, objs, mats


def setup_studio_and_render(render_dir: str, objs):
    os.makedirs(render_dir, exist_ok=True)
    scene = bpy.context.scene

    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 56
    scene.cycles.use_denoising = True
    scene.cycles.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 2
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = 0.25

    world = bpy.data.worlds.new("OrbitalMuseumStudio")
    scene.world = world
    if bpy.app.version < (5, 0, 0):
        world.use_nodes = True
    wn = world.node_tree.nodes
    wl = world.node_tree.links
    wn.clear()
    out = wn.new("ShaderNodeOutputWorld")
    bg = wn.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.015, 0.022, 0.036, 1.0)
    bg.inputs["Strength"].default_value = 0.85
    wl.new(bg.outputs["Background"], out.inputs["Surface"])

    studio_col = bpy.data.collections.new("_RenderStudio")
    scene.collection.children.link(studio_col)

    def add_area_light(name, loc, target, energy, size_x, size_y, color):
        ldata = bpy.data.lights.new(name=name, type='AREA')
        ldata.shape = 'RECTANGLE'
        ldata.energy = energy
        ldata.size = size_x
        ldata.size_y = size_y
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = loc
        direction = Vector(target) - Vector(loc)
        lobj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        studio_col.objects.link(lobj)
        return lobj

    add_area_light("TopStripKey",  (120, -900, 1150),  (0, 0, 10),   9.0e7, 1600, 300, (1.0, 0.97, 0.94))
    add_area_light("CoolRimFill",  (-500, 1150, 520),  (0, 0, 10),   4.4e7, 1200, 420, (0.70, 0.86, 1.0))
    add_area_light("SternAccent",  (-1500, -480, 460), (-600, 0, 10), 6.2e7, 560, 320, (0.72, 0.90, 1.0))
    add_area_light("BellyBounce",  (100, -360, -820),  (0, 0, -15),  2.8e7, 1100, 460, (0.86, 0.91, 1.0))

    cam_data = bpy.data.cameras.new("RenderCam")
    cam_data.clip_start = 5.0
    cam_data.clip_end = 15000.0
    cam_obj = bpy.data.objects.new("RenderCam", cam_data)
    studio_col.objects.link(cam_obj)
    scene.camera = cam_obj

    views = [
        ("01_stern_hero_3q.png",   (-1480, -1040,  400), (-90, 0, 10), 36.0),
        ("02_bow_hero_3q.png",     ( 1480,  -940,  420), ( 80, 0, 14), 36.0),
        ("03_side_silhouette.png", (  -10, -2160,   30), (-10, 0, 18), 38.0),
        ("04_top_silhouette.png",  (  -15,   -10, 2320), (-15, 0,  0), 35.0),
        ("05_closeup_engines.png", (-1255,  -195,   78), (-815, 0, 10), 38.0),
    ]

    rendered = []
    for fname, loc, target, lens in views:
        cam_data.lens = lens
        cam_obj.location = loc
        direction = Vector(target) - Vector(loc)
        cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        out_path = os.path.join(render_dir, fname)
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        rendered.append(out_path)

    bpy.data.collections.remove(studio_col)
    return rendered


def export_glb(glb_path: str, ship_objects):
    os.makedirs(os.path.dirname(glb_path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in ship_objects:
        o.select_set(True)
    if ship_objects:
        bpy.context.view_layer.objects.active = ship_objects[0]

    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_materials='EXPORT',
        export_draco_mesh_compression_enable=False,
    )


def compute_metrics_and_nozzles(objs):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    total_verts = 0
    total_tris = 0
    bmin = Vector((1e9, 1e9, 1e9))
    bmax = Vector((-1e9, -1e9, -1e9))

    for o in objs:
        eo = o.evaluated_get(depsgraph)
        me = eo.to_mesh()
        me.calc_loop_triangles()
        total_verts += len(me.vertices)
        total_tris += len(me.loop_triangles)
        for v in me.vertices:
            wco = eo.matrix_world @ v.co
            bmin.x = min(bmin.x, wco.x)
            bmin.y = min(bmin.y, wco.y)
            bmin.z = min(bmin.z, wco.z)
            bmax.x = max(bmax.x, wco.x)
            bmax.y = max(bmax.y, wco.y)
            bmax.z = max(bmax.z, wco.z)
        eo.to_mesh_clear()

    glb_min = [round(bmin.x, 3), round(bmin.z, 3), round(-bmax.y, 3)]
    glb_max = [round(bmax.x, 3), round(bmax.z, 3), round(-bmin.y, 3)]
    glb_size = [round(glb_max[i] - glb_min[i], 3) for i in range(3)]
    glb_center = [round((glb_min[i] + glb_max[i]) * 0.5, 3) for i in range(3)]

    nozzles_glb = []
    for (unit_name, ny, nz, x_lip, r_outer, r_core) in SHIP_PARAMS["nozzles"]:
        nozzles_glb.append({
            "name": unit_name,
            "x": round(x_lip, 3),
            "coreX": round(x_lip + 21.5, 3),
            "y": round(nz, 3),
            "z": round(-ny, 3),
            "radius": round(r_core, 3),
            "outerRadius": round(r_outer, 3),
        })

    return {
        "authoredVerts": total_verts,
        "authoredTris": total_tris,
        "boundsMin": glb_min,
        "boundsMax": glb_max,
        "size": glb_size,
        "center": glb_center,
        "nozzles": nozzles_glb,
    }


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1:]
    else:
        argv = []
    p = argparse.ArgumentParser()
    p.add_argument("--blend", default=r"D:\project\3Dmodels\NaturalSelection\natural_selection_v3.blend")
    p.add_argument("--glb", default=r"d:\project\personal webpage\xizhiyun-replica\static\models\hall\ship.glb")
    p.add_argument("--render-dir", default="")
    p.add_argument("--metrics", default="")
    return p.parse_args(argv)


def main():
    args = parse_args()
    root, objs, mats = build_ship()

    metrics = compute_metrics_and_nozzles(objs)

    export_glb(args.glb, objs)
    metrics["glbBytes"] = os.path.getsize(args.glb)

    os.makedirs(os.path.dirname(args.blend), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=args.blend)

    if args.render_dir:
        rendered = setup_studio_and_render(args.render_dir, objs)
        metrics["renders"] = rendered

    if args.metrics:
        os.makedirs(os.path.dirname(args.metrics), exist_ok=True)
        with open(args.metrics, "w", encoding="utf-8") as f:
            json.dump(metrics, f, indent=2, ensure_ascii=False)

    print("=== NATURAL SELECTION V3C BUILD COMPLETE ===")
    print(json.dumps(metrics, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
