r"""
Museum-Grade Exhibit Sculptures — Group A (Blender 5.3 Reproducible Generator)
==============================================================================
Generates 3 high-precision industrial-design GLB centerpiece sculptures for
independent orbital hall galleries:
  1. exhibit-photo.glb    (12 ACG Gallery — Leica/Fuji-grade retro rangefinder camera, ZERO pink!)
  2. exhibit-news.glb     (08 Hot Hits — Aerospace brass armillary & sculpted relief globe)
  3. exhibit-tracking.glb (09 Tracking Lab — Cinema-grade optical mocap gantry & 3-axis gimbal rig)

Standards:
  - Exported glTF Y-up coordinate system:
      * Ground origin strictly minY = 0.000 (Blender minZ = 0.000)
      * Front facing +Z in glTF (Blender -Y)
      * Centered symmetrically around X = 0
  - NO Draco compression (`export_draco_mesh_compression_enable=False`)
  - Target density: 15k ~ 45k triangles, 400 KB ~ 1.2 MB per GLB
  - Crisp hard-surface shading: smooth curves + explicit sharp character creases (`EDGE_SPLIT`)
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
# SHARED PBR MATERIAL LIBRARY (Museum Gallery Lighting Tuned, ZERO Pink!)
# =============================================================================
def srgb_to_linear(hex_rgb: int):
    r = ((hex_rgb >> 16) & 0xFF) / 255.0
    g = ((hex_rgb >> 8) & 0xFF) / 255.0
    b = (hex_rgb & 0xFF) / 255.0

    def conv(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (conv(r), conv(g), conv(b), 1.0)


MATERIAL_SPECS = {
    # Refined gallery metals & architectural materials
    "titaniumSilver":  dict(color=0xCDD5DE, metallic=0.88, roughness=0.22, coat=0.08, coat_rough=0.20),
    "brushedSteel":    dict(color=0x9AA5B2, metallic=0.85, roughness=0.28),
    "champagneGold":   dict(color=0xD8B470, metallic=0.93, roughness=0.22, coat=0.06, coat_rough=0.22),
    "warmBrass":       dict(color=0xC99E52, metallic=0.92, roughness=0.25),
    "darkMetal":       dict(color=0x222832, metallic=0.78, roughness=0.34),
    "carbonFiber":     dict(color=0x1B2028, metallic=0.45, roughness=0.36, coat=0.18, coat_rough=0.24),
    "obsidianLeather": dict(color=0x181B20, metallic=0.06, roughness=0.68),
    "basaltStone":     dict(color=0x2B313B, metallic=0.14, roughness=0.62),
    "warmWalnut":      dict(color=0x6B442A, metallic=0.04, roughness=0.44, coat=0.14, coat_rough=0.30),
    "globeOcean":      dict(color=0x1B2D44, metallic=0.62, roughness=0.30, coat=0.22, coat_rough=0.18),
    # Optical glass & multi-coated lenses (deep smoky Leica/ARRI sapphire-indigo AR sheen — ZERO pink!)
    "lensGlass":       dict(color=0x0B1526, metallic=0.18, roughness=0.04, coat=0.95, coat_rough=0.03),
    "lensCoatingBlue": dict(color=0x0B1E46, metallic=0.36, roughness=0.04, coat=1.00, coat_rough=0.02, emit=0x154296, emit_str=0.12),
    "lensCoatingVio":  dict(color=0x1E1652, metallic=0.42, roughness=0.05, coat=0.98, coat_rough=0.03, emit=0x2B227C, emit_str=0.12),
    "darkGlass":       dict(color=0x0C1018, metallic=0.15, roughness=0.08, coat=0.80, coat_rough=0.06),
    # Crisp restrained micro-emissive indicators
    "cyanAccent":      dict(color=0x46CEFF, metallic=0.10, roughness=0.18, emit=0x3CC8FF, emit_str=2.6),
    "amberAccent":     dict(color=0xFFB658, metallic=0.10, roughness=0.22, emit=0xFF9F38, emit_str=2.2),
    "irGlow":          dict(color=0xB81824, metallic=0.15, roughness=0.18, emit=0xFF1F32, emit_str=2.8),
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
# HIGH-PRECISION HARD-SURFACE BMESH BUILDER
# =============================================================================
class PropBuilder:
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

    def _merge(self, sub: bmesh.types.BMesh, mat_name: str, smooth=True, sharp_angle_deg=40.0, matrix=None):
        if matrix is not None:
            bmesh.ops.transform(sub, matrix=matrix, verts=sub.verts)
        bmesh.ops.recalc_face_normals(sub, faces=sub.faces)
        idx = self.mat_index(mat_name)
        vmap = {v: self.bm.verts.new(v.co) for v in sub.verts}

        sharp_pairs = set()
        thresh = math.radians(sharp_angle_deg)
        for e in sub.edges:
            is_sharp = (not e.smooth)
            if not is_sharp and len(e.link_faces) == 2 and e.calc_face_angle(0.0) > thresh:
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

    def add_box(self, center, size, mat_name: str, rot=(0, 0, 0), bevel=0.0, segs=2, mirror_x=False, smooth=True):
        cx, cy, cz = center
        sx, sy, sz = size
        rx, ry, rz = rot
        signs = [1, -1] if (mirror_x and abs(cx) > 1e-5) else [1]
        for s in signs:
            sub = bmesh.new()
            bmesh.ops.create_cube(sub, size=1.0)
            bmesh.ops.scale(sub, vec=(sx, sy, sz), verts=sub.verts)
            if bevel > 0.0:
                b = min(bevel, min(sx, sy, sz) * 0.42)
                if b > 1e-4:
                    bmesh.ops.bevel(sub, geom=list(sub.edges), offset=b, segments=segs, affect='EDGES', clamp_overlap=True)
            m = Matrix.Translation((cx * s, cy, cz)) @ Euler((rx, ry * s, rz * s), 'XYZ').to_matrix().to_4x4()
            self._merge(sub, mat_name, smooth=smooth, sharp_angle_deg=42.0, matrix=m)

    def add_rounded_rect_z(self, center, size_xy, height, corner_r, mat_name: str, corner_segs=6, bevel_z=0.0, rot=(0, 0, 0)):
        """Extruded rounded-corner rectangle along Z with optional top/bottom chamfers."""
        cx, cy, cz = center
        sx, sy = size_xy
        hx, hy = sx * 0.5, sy * 0.5
        r = min(corner_r, hx * 0.85, hy * 0.85)
        ring_2d = []
        corners = [
            ( hx - r,  hy - r, 0.0),
            (-hx + r,  hy - r, math.pi * 0.5),
            (-hx + r, -hy + r, math.pi),
            ( hx - r, -hy + r, math.pi * 1.5),
        ]
        for (ox, oy, a0) in corners:
            for k in range(corner_segs + 1):
                ang = a0 + (math.pi * 0.5) * (k / corner_segs)
                ring_2d.append((ox + r * math.cos(ang), oy + r * math.sin(ang)))

        sub = bmesh.new()
        hz = height * 0.5
        v_bot = [sub.verts.new((x, y, -hz)) for (x, y) in ring_2d]
        v_top = [sub.verts.new((x, y,  hz)) for (x, y) in ring_2d]
        n = len(ring_2d)
        for i in range(n):
            inext = (i + 1) % n
            sub.faces.new([v_bot[i], v_bot[inext], v_top[inext], v_top[i]])
        sub.faces.new(list(reversed(v_bot)))
        sub.faces.new(v_top)
        bmesh.ops.recalc_face_normals(sub, faces=sub.faces)
        if bevel_z > 0.0:
            cap_edges = [e for e in sub.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4]
            bmesh.ops.bevel(sub, geom=cap_edges, offset=min(bevel_z, hz * 0.45), segments=2, affect='EDGES', clamp_overlap=True)
        m = Matrix.Translation((cx, cy, cz)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        self._merge(sub, mat_name, smooth=True, sharp_angle_deg=44.0, matrix=m)

    def add_cylinder(self, p0, p1, r0, r1, mat_name: str, segs=32, bevel=0.0, mirror_x=False, smooth=True):
        v0, v1 = Vector(p0), Vector(p1)
        signs = [1, -1] if (mirror_x and (abs(v0.x) > 1e-5 or abs(v1.x) > 1e-5)) else [1]
        for s in signs:
            a = Vector((v0.x * s, v0.y, v0.z))
            b = Vector((v1.x * s, v1.y, v1.z))
            dv = b - a
            length = dv.length
            if length < 1e-5:
                continue
            sub = bmesh.new()
            bmesh.ops.create_cone(sub, cap_ends=True, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=length)
            if bevel > 0.0:
                cap_edges = [e for e in sub.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4]
                if cap_edges:
                    bmesh.ops.bevel(sub, geom=cap_edges, offset=min(bevel, min(r0, r1, length) * 0.35), segments=2, affect='EDGES', clamp_overlap=True)
            mid = (a + b) * 0.5
            quat = Vector((0, 0, 1)).rotation_difference(dv.normalized())
            mat = Matrix.Translation(mid) @ quat.to_matrix().to_4x4()
            self._merge(sub, mat_name, smooth=smooth, sharp_angle_deg=44.0, matrix=mat)

    def add_knurled_dial(self, center, axis, radius, height, teeth, mat_name: str, tooth_depth=0.008, bevel=0.004):
        """Machined cylindrical dial with real geometric radial knurling grooves!"""
        c_vec = Vector(center)
        a_vec = Vector(axis).normalized()
        sub = bmesh.new()
        hl = height * 0.5
        n_pts = teeth * 2
        v_bot, v_top = [], []
        for k in range(n_pts):
            ang = 2.0 * math.pi * k / n_pts
            r = radius if (k % 2 == 0) else (radius - tooth_depth)
            v_bot.append(sub.verts.new((r * math.cos(ang), r * math.sin(ang), -hl)))
            v_top.append(sub.verts.new((r * math.cos(ang), r * math.sin(ang),  hl)))
        for k in range(n_pts):
            kn = (k + 1) % n_pts
            sub.faces.new([v_bot[k], v_bot[kn], v_top[kn], v_top[k]])
        sub.faces.new(list(reversed(v_bot)))
        sub.faces.new(v_top)
        bmesh.ops.recalc_face_normals(sub, faces=sub.faces)
        if bevel > 0.0:
            cap_edges = [e for e in sub.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-5]
            bmesh.ops.bevel(sub, geom=cap_edges, offset=min(bevel, hl * 0.4), segments=1, affect='EDGES', clamp_overlap=True)
        quat = Vector((0, 0, 1)).rotation_difference(a_vec)
        mat = Matrix.Translation(c_vec) @ quat.to_matrix().to_4x4()
        self._merge(sub, mat_name, smooth=False, sharp_angle_deg=35.0, matrix=mat)

    def add_ring_tube(self, center, axis, r_outer, r_inner, length, mat_name: str, segs=48, bevel=0.0, rot_mat=None, mirror_x=False, smooth=True):
        cx, cy, cz = center
        ax = Vector(axis).normalized()
        signs = [1, -1] if (mirror_x and abs(cx) > 1e-5) else [1]
        for s in signs:
            c_vec = Vector((cx * s, cy, cz))
            a_vec = Vector((ax.x * s, ax.y, ax.z)).normalized()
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
                    bmesh.ops.bevel(sub, geom=edges, offset=min(bevel, (r_outer - r_inner) * 0.35, hl * 0.35), segments=1, affect='EDGES', clamp_overlap=True)
            if rot_mat is not None:
                mat = Matrix.Translation(c_vec) @ rot_mat
            else:
                quat = Vector((0, 0, 1)).rotation_difference(a_vec)
                mat = Matrix.Translation(c_vec) @ quat.to_matrix().to_4x4()
            self._merge(sub, mat_name, smooth=smooth, sharp_angle_deg=48.0, matrix=mat)

    def add_arc_beam(self, center, radius, ang_start, ang_end, width_r, thick_n, mat_name: str, rot_euler=(0, 0, 0), segs=36, bevel=0.0):
        """Sweeps a rectangular/beveled structural arc in local XY around Z, then rotates & translates."""
        sub = bmesh.new()
        rings = []
        hw = width_r * 0.5
        ht = thick_n * 0.5
        for i in range(segs + 1):
            ang = ang_start + (ang_end - ang_start) * (i / segs)
            ca, sa = math.cos(ang), math.sin(ang)
            r0, r1 = radius - hw, radius + hw
            ring = [
                sub.verts.new((r0 * ca, r0 * sa, -ht)),
                sub.verts.new((r1 * ca, r1 * sa, -ht)),
                sub.verts.new((r1 * ca, r1 * sa,  ht)),
                sub.verts.new((r0 * ca, r0 * sa,  ht)),
            ]
            rings.append(ring)
        for i in range(segs):
            r0, r1 = rings[i], rings[i + 1]
            for j in range(4):
                jn = (j + 1) % 4
                sub.faces.new([r0[j], r0[jn], r1[jn], r1[j]])
        sub.faces.new(list(reversed(rings[0])))
        sub.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(sub, faces=sub.faces)
        if bevel > 0.0:
            edges = [e for e in sub.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > 1.0]
            if edges:
                bmesh.ops.bevel(sub, geom=edges, offset=min(bevel, hw * 0.35, ht * 0.35), segments=1, affect='EDGES', clamp_overlap=True)
        mat = Matrix.Translation(center) @ Euler(rot_euler, 'XYZ').to_matrix().to_4x4()
        self._merge(sub, mat_name, smooth=True, sharp_angle_deg=45.0, matrix=mat)

    def add_lathe_axis(self, center, axis, profile_ar, mat_name: str, segs=44, smooth=True):
        """Revolves (axial_coord, radius) pairs around `axis` translated to `center`."""
        c_vec = Vector(center)
        a_vec = Vector(axis).normalized()
        sub = bmesh.new()
        ring_verts = []
        for la, r in profile_ar:
            if r <= 1e-5:
                ring_verts.append([sub.verts.new((0.0, 0.0, la))])
            else:
                ring = []
                for k in range(segs):
                    ang = 2.0 * math.pi * k / segs
                    ring.append(sub.verts.new((r * math.cos(ang), r * math.sin(ang), la)))
                ring_verts.append(ring)
        for i in range(len(ring_verts) - 1):
            r0, r1 = ring_verts[i], ring_verts[i + 1]
            if len(r0) == 1 and len(r1) == segs:
                for k in range(segs):
                    sub.faces.new([r0[0], r1[k], r1[(k + 1) % segs]])
            elif len(r0) == segs and len(r1) == 1:
                for k in range(segs):
                    sub.faces.new([r0[k], r1[0], r0[(k + 1) % segs]])
            elif len(r0) == segs and len(r1) == segs:
                for k in range(segs):
                    kn = (k + 1) % segs
                    sub.faces.new([r0[k], r1[k], r1[kn], r0[kn]])
        quat = Vector((0, 0, 1)).rotation_difference(a_vec)
        mat = Matrix.Translation(c_vec) @ quat.to_matrix().to_4x4()
        self._merge(sub, mat_name, smooth=smooth, sharp_angle_deg=48.0, matrix=mat)

    def add_sphere(self, center, radius, mat_name: str, segs=32, rings=20, scale=(1, 1, 1), mirror_x=False, smooth=True):
        cx, cy, cz = center
        signs = [1, -1] if (mirror_x and abs(cx) > 1e-5) else [1]
        for s in signs:
            sub = bmesh.new()
            bmesh.ops.create_uvsphere(sub, u_segments=segs, v_segments=rings, radius=radius)
            bmesh.ops.scale(sub, vec=scale, verts=sub.verts)
            mat = Matrix.Translation((cx * s, cy, cz))
            self._merge(sub, mat_name, smooth=smooth, sharp_angle_deg=60.0, matrix=mat)

    def add_loft(self, sections, mat_name: str, cap_start=True, cap_end=True, smooth=True, mirror_x=False):
        n_ring = len(sections[0])
        signs = [1, -1] if mirror_x else [1]
        for s in signs:
            sub = bmesh.new()
            rings = []
            for sec in sections:
                pts = [(p[0] * s, p[1], p[2]) for p in sec]
                if s == -1:
                    pts = list(reversed(pts))
                rings.append([sub.verts.new(p) for p in pts])
            for i in range(len(rings) - 1):
                r0, r1 = rings[i], rings[i + 1]
                for j in range(n_ring):
                    jn = (j + 1) % n_ring
                    sub.faces.new([r0[j], r0[jn], r1[jn], r1[j]])
            if cap_start:
                sub.faces.new(list(reversed(rings[0])))
            if cap_end:
                sub.faces.new(rings[-1])
            self._merge(sub, mat_name, smooth=smooth, sharp_angle_deg=44.0)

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
# SCULPTURE 1: exhibit-photo.glb (Modern-Retro Rangefinder Camera, ZERO Pink!)
# Front lens faces Blender -Y -> glTF +Z | Ground minZ = 0.000 -> glTF minY = 0.000
# =============================================================================
def build_photo_camera(mats, col):
    objs = []

    # --- 1A) Sculpted Tripod-Fluid Gimbal Gallery Pedestal (Z = 0.00 .. 1.04 m) ---
    ped = PropBuilder("Photo_TripodPedestal", mats, col)
    # Heavy chamfered dark-anodized circular base ring (strictly Z=0.000 bottom!)
    base_prof = [
        (0.000, 0.000), (0.000, 0.560), (0.025, 0.560), (0.055, 0.530),
        (0.065, 0.440), (0.085, 0.420), (0.095, 0.140), (0.095, 0.000),
    ]
    ped.add_lathe_axis((0, 0, 0), (0, 0, 1), base_prof, "darkMetal", segs=48)
    # Champagne-gold recessed inlay ring on pedestal base
    ped.add_ring_tube((0, 0, 0.066), (0, 0, 1), 0.485, 0.460, 0.014, "champagneGold", segs=48)

    # Central precision carbon/titanium elevator column
    ped.add_cylinder((0, 0, 0.08), (0, 0, 0.92), 0.072, 0.064, "carbonFiber", segs=32)
    ped.add_ring_tube((0, 0, 0.56), (0, 0, 1), 0.098, 0.065, 0.075, "titaniumSilver", segs=36, bevel=0.006)
    ped.add_knurled_dial((0, 0, 0.65), (0, 0, 1), 0.092, 0.055, 32, "champagneGold", tooth_depth=0.006)

    # 3 Sculpted Tapered Tripod Legs (symmetric: 1 aft +Y, 2 forward-angled at ±60° toward -Y)
    for k in range(3):
        ang = math.radians(90.0 + k * 120.0)
        ca, sa = math.cos(ang), math.sin(ang)
        p_foot = (0.44 * ca, 0.44 * sa, 0.055)
        p_mid  = (0.28 * ca, 0.28 * sa, 0.480)
        p_top  = (0.11 * ca, 0.11 * sa, 0.840)
        ped.add_cylinder(p_foot, p_mid, 0.036, 0.044, "carbonFiber", segs=20)
        ped.add_cylinder(p_mid,  p_top, 0.046, 0.052, "darkMetal", segs=20)
        ped.add_ring_tube(p_mid, (p_top[0] - p_foot[0], p_top[1] - p_foot[1], p_top[2] - p_foot[2]),
                          0.052, 0.038, 0.045, "champagneGold", segs=20)
        ped.add_cylinder((0.44 * ca, 0.44 * sa, 0.035), (0.44 * ca, 0.44 * sa, 0.080), 0.052, 0.044, "titaniumSilver", segs=20, bevel=0.005)
        # Inner spreader brace strut
        ped.add_cylinder((0.28 * ca, 0.28 * sa, 0.44), (0.07 * ca, 0.07 * sa, 0.44), 0.018, 0.018, "brushedSteel", segs=14)

    # Fluid-head ball gimbal & Arca-Swiss quick-release dovetail cradle (Z = 0.84 .. 1.06 m)
    ped.add_cylinder((0, 0, 0.82), (0, 0, 0.90), 0.145, 0.135, "darkMetal", segs=36, bevel=0.008)
    ped.add_ring_tube((0, 0, 0.875), (0, 0, 1), 0.148, 0.134, 0.018, "titaniumSilver", segs=36)
    ped.add_sphere((0, 0, 0.955), 0.095, "brushedSteel", segs=28, rings=16)
    ped.add_knurled_dial((0.155, 0, 0.92), (1, 0, 0), 0.042, 0.065, 24, "champagneGold", tooth_depth=0.005)
    ped.add_box((0, 0, 1.035), (0.56, 0.34, 0.058), "darkMetal", bevel=0.010)
    ped.add_box((0, 0, 1.065), (0.50, 0.28, 0.016), "champagneGold", bevel=0.004)
    objs.append(ped.finalize())

    # --- 1B) Leica / Fuji X100VI-Inspired Rangefinder Body (Z = 1.07 .. 2.35 m) ---
    body = PropBuilder("Photo_RangefinderBody", mats, col)
    # Brushed anodized titanium-silver bottom plate (Z = 1.07 .. 1.18 m)
    body.add_rounded_rect_z((0, 0, 1.125), (1.64, 0.52), 0.11, 0.14, "titaniumSilver", corner_segs=8, bevel_z=0.014)
    # Matte obsidian leatherette wrapped main chassis (Z = 1.17 .. 1.92 m)
    body.add_rounded_rect_z((0, 0, 1.545), (1.62, 0.50), 0.75, 0.135, "obsidianLeather", corner_segs=8, bevel_z=0.008)
    # Brushed anodized titanium-silver top plate (Z = 1.91 .. 2.13 m)
    body.add_rounded_rect_z((0, 0, 2.020), (1.64, 0.52), 0.22, 0.14, "titaniumSilver", corner_segs=8, bevel_z=0.018)
    # Crisp subtle champagne-gold parting line trim below top plate
    body.add_rounded_rect_z((0, 0, 1.910), (1.632, 0.512), 0.016, 0.138, "champagneGold", corner_segs=8)

    # Sculpted Warm Walnut Ergonomic Right-Hand Grip (front-right: X < 0 when looking at -Y front!)
    # Wait: when viewer looks at front (-Y in Blender = +Z in glTF), camera's right hand grip is on viewer's LEFT (-X)!
    # Let's check: holding a camera pointing along -Y (forward) with +Z up, photographer's RIGHT hand is on -X side!
    # YES! (-X) is photographer's right hand (shutter button + walnut grip side!), (+X) is photographer's left hand (viewfinder side)!
    grip_secs = []
    for i in range(13):
        t = i / 12.0
        gz = 1.185 + 0.715 * t
        bulge = math.sin(math.pi * t) ** 0.45
        y_pro = -0.24 - 0.115 * bulge
        ring = [
            (-0.79, -0.20, gz),
            (-0.79,  y_pro + 0.05, gz),
            (-0.68,  y_pro - 0.02, gz),
            (-0.56,  y_pro + 0.01, gz),
            (-0.48, -0.23, gz),
            (-0.48, -0.18, gz),
        ]
        grip_secs.append(ring)
    body.add_loft(grip_secs, "warmWalnut", cap_start=True, cap_end=True, smooth=True)
    # Warm walnut subtle back thumb rest on +Y rear face
    body.add_box((-0.62, 0.275, 1.88), (0.34, 0.055, 0.085), "warmWalnut", bevel=0.018)

    # Front Rangefinder Optical Viewfinder Window (photographer's left = +X side, facing -Y!)
    body.add_box(( 0.50, -0.258, 2.01), (0.28, 0.045, 0.155), "darkMetal", bevel=0.010)
    body.add_box(( 0.50, -0.272, 2.01), (0.24, 0.026, 0.125), "titaniumSilver", bevel=0.006)
    body.add_box(( 0.50, -0.278, 2.01), (0.20, 0.018, 0.098), "lensCoatingBlue", bevel=0.003)
    # Secondary Rangefinder Illumination & Patch Windows
    body.add_box(( 0.22, -0.260, 2.01), (0.14, 0.036, 0.125), "darkMetal", bevel=0.008)
    body.add_box(( 0.22, -0.274, 2.01), (0.10, 0.018, 0.095), "lensGlass", bevel=0.003)
    # Signature Sculpted Champagne-Gold Gallery Crest Medallion on front top-left
    body.add_cylinder((-0.56, -0.250, 2.01), (-0.56, -0.280, 2.01), 0.058, 0.054, "champagneGold", segs=32, bevel=0.006)
    body.add_cylinder((-0.56, -0.275, 2.01), (-0.56, -0.286, 2.01), 0.038, 0.036, "darkMetal", segs=24)
    # Front Optical Assist Emitter / Self-Timer Lever
    body.add_cylinder((-0.36, -0.248, 2.01), (-0.36, -0.276, 2.01), 0.024, 0.020, "titaniumSilver", segs=20)
    body.add_cylinder((-0.36, -0.274, 2.01), (-0.36, -0.282, 2.01), 0.014, 0.012, "amberAccent", segs=16)

    # Rear Gallery LCD Screen & Precision Back Controls (facing +Y rear)
    body.add_box(( 0.10, 0.255, 1.54), (0.94, 0.032, 0.62), "darkMetal", bevel=0.012)
    body.add_box(( 0.10, 0.268, 1.54), (0.86, 0.014, 0.54), "darkGlass", bevel=0.004)
    # Rear EVF eyepiece cup
    body.add_cylinder((0.50, 0.24, 2.01), (0.50, 0.31, 2.01), 0.082, 0.072, "darkMetal", segs=28, bevel=0.008)
    body.add_cylinder((0.50, 0.29, 2.01), (0.50, 0.315, 2.01), 0.056, 0.056, "lensGlass", segs=24)
    # Rear control dial & buttons
    body.add_knurled_dial((-0.54, 0.265, 1.56), (0, 1, 0), 0.095, 0.028, 28, "darkMetal", tooth_depth=0.004)
    body.add_cylinder((-0.54, 0.272, 1.56), (-0.54, 0.286, 1.56), 0.042, 0.040, "titaniumSilver", segs=24)

    # Top Deck Precision Knurled Dials, Hot Shoe & Film Advance Lever (Z = 2.13 .. 2.35 m)
    # Centered Hot Shoe
    body.add_box((0.0, 0.0, 2.155), (0.24, 0.24, 0.048), "titaniumSilver", bevel=0.008)
    body.add_box((0.0, 0.0, 2.165), (0.16, 0.18, 0.036), "darkMetal", bevel=0.004)
    # Shutter Speed Knurled Champagne-Gold Dial (right hand side X = -0.32)
    body.add_knurled_dial((-0.32, 0.02, 2.195), (0, 0, 1), 0.125, 0.115, 36, "champagneGold", tooth_depth=0.008, bevel=0.005)
    body.add_cylinder((-0.32, 0.02, 2.248), (-0.32, 0.02, 2.264), 0.105, 0.098, "darkMetal", segs=32, bevel=0.004)
    # Exposure Compensation Knurled Dial (X = -0.60) + Raised Mechanical Shutter Release Button (top Z = 2.345 m!)
    body.add_knurled_dial((-0.59, -0.04, 2.185), (0, 0, 1), 0.095, 0.095, 30, "titaniumSilver", tooth_depth=0.007, bevel=0.005)
    body.add_cylinder((-0.59, -0.04, 2.230), (-0.59, -0.04, 2.325), 0.044, 0.038, "champagneGold", segs=28, bevel=0.006)
    body.add_cylinder((-0.59, -0.04, 2.315), (-0.59, -0.04, 2.350), 0.056, 0.050, "champagneGold", segs=28, bevel=0.008)
    # Left Deck ISO / Rewind Crank Dial (X = +0.54)
    body.add_knurled_dial(( 0.54, 0.01, 2.190), (0, 0, 1), 0.118, 0.105, 36, "titaniumSilver", tooth_depth=0.008, bevel=0.005)
    body.add_box((0.54, 0.01, 2.255), (0.14, 0.042, 0.024), "champagneGold", rot=(0, 0, 0.4), bevel=0.005)
    # Sculpted Winding Lever curving behind shutter dial
    body.add_arc_beam((-0.32, 0.02, 2.150), 0.18, math.radians(-15), math.radians(78), 0.042, 0.022, "titaniumSilver", segs=18, bevel=0.004)
    # Side Machined Strap Lugs (X = ±0.83)
    body.add_ring_tube((0.835, 0.0, 1.88), (0, 1, 0), 0.052, 0.028, 0.026, "brushedSteel", segs=24, mirror_x=True)
    objs.append(body.finalize())

    # --- 1C) Hero Large-Aperture Multi-Coated Prime/Zoom Lens (pointing along -Y = glTF +Z!) ---
    lens = PropBuilder("Photo_OpticalLens", mats, col)
    lc = (0.0, 0.0, 1.545)  # Optical axis center
    # Brushed stainless bayonet flange seated into front body (Y = -0.25 .. -0.34)
    lens.add_cylinder((0, -0.24, 1.545), (0, -0.34, 1.545), 0.365, 0.352, "titaniumSilver", segs=48, bevel=0.010)
    # Step 1: Aperture Ring with true 40-tooth knurling + champagne-gold focus index ring
    lens.add_knurled_dial((0, -0.405, 1.545), (0, -1, 0), 0.356, 0.115, 40, "darkMetal", tooth_depth=0.009, bevel=0.005)
    lens.add_ring_tube((0, -0.480, 1.545), (0, -1, 0), 0.352, 0.310, 0.026, "champagneGold", segs=48, bevel=0.004)
    # Step 2: Sculpted anodized lens barrel + focal scale window
    lens.add_cylinder((0, -0.49, 1.545), (0, -0.62, 1.545), 0.348, 0.362, "darkMetal", segs=48, bevel=0.006)
    lens.add_box((0, -0.555, 1.902), (0.18, 0.075, 0.018), "titaniumSilver", bevel=0.004)
    lens.add_box((0, -0.555, 1.912), (0.14, 0.050, 0.008), "darkGlass")
    # Step 3: Wide Precision 48-Tooth Knurled Manual Focus Ring
    lens.add_knurled_dial((0, -0.710, 1.545), (0, -1, 0), 0.372, 0.175, 48, "darkMetal", tooth_depth=0.010, bevel=0.006)
    lens.add_ring_tube((0, -0.810, 1.545), (0, -1, 0), 0.366, 0.315, 0.024, "titaniumSilver", segs=48, bevel=0.004)
    # Step 4: Front Filter Ring & Sculpted Slotted Cinema/Rangefinder Lens Hood (Y = -0.82 .. -1.03)
    lens.add_ring_tube((0, -0.875, 1.545), (0, -1, 0), 0.355, 0.295, 0.110, "darkMetal", segs=48, bevel=0.006)
    # 4 Petal Hood Shields with beveled vents
    for k in range(4):
        ang = math.radians(k * 90.0)
        span_deg = 52.0 if k % 2 == 0 else 44.0
        lens.add_arc_beam(
            (0, -0.975, 1.545), 0.342,
            math.radians(k * 90.0 - span_deg * 0.5),
            math.radians(k * 90.0 + span_deg * 0.5),
            0.022, 0.115, "darkMetal",
            rot_euler=(math.pi * 0.5, 0, 0), segs=12, bevel=0.004
        )
    # Multi-Element Curved Optical Glass Front Element + Violet/Blue Anti-Reflective Coating + Deep Iris!
    lens.add_ring_tube((0, -0.860, 1.545), (0, -1, 0), 0.296, 0.268, 0.022, "champagneGold", segs=48)
    # Convex optical front glass dome (revolved smoothly along -Y)
    glass_prof = [
        (0.000, 0.270), (0.018, 0.245), (0.036, 0.195), (0.048, 0.125), (0.055, 0.055), (0.058, 0.000)
    ]
    lens.add_lathe_axis((0, -0.835, 1.545), (0, -1, 0), glass_prof, "lensCoatingBlue", segs=44)
    # Recessed inner secondary sapphire-violet optical coating ring + deep iris blades
    lens.add_ring_tube((0, -0.785, 1.545), (0, -1, 0), 0.245, 0.175, 0.016, "lensCoatingVio", segs=40)
    lens.add_cylinder((0, -0.74, 1.545), (0, -0.77, 1.545), 0.19, 0.19, "darkGlass", segs=36)
    objs.append(lens.finalize())

    anchors = {
        "lensFrontCenter": [0.0, 1.545, 0.98],   # glTF Y-up space
        "topDialPeak": [0.0, 2.35, 0.0],
        "cameraBackCenter": [0.0, 1.545, -0.27],
    }
    return objs, anchors


# =============================================================================
# SCULPTURE 2: exhibit-news.glb (Precision Brass Armillary & Relief Globe)
# Front faces Blender -Y -> glTF +Z | Ground minZ = 0.000 | ZERO giant spheres!
# =============================================================================
def build_news_armillary(mats, col):
    objs = []
    globe_c = Vector((0.0, 0.0, 1.44))
    globe_r = 0.43

    # --- 2A) Architectural Basalt & Brass Observatory Pedestal (Z = 0.00 .. 0.84 m) ---
    base = PropBuilder("News_ObservatoryPedestal", mats, col)
    ped_prof = [
        (0.000, 0.000), (0.000, 0.720), (0.055, 0.720), (0.095, 0.675),
        (0.115, 0.560), (0.195, 0.530), (0.240, 0.440), (0.310, 0.420),
        (0.360, 0.250), (0.580, 0.210), (0.640, 0.260), (0.680, 0.240), (0.680, 0.000),
    ]
    base.add_lathe_axis((0, 0, 0), (0, 0, 1), ped_prof, "basaltStone", segs=48)
    # Recessed brushed-brass azimuth compass degree ring + 24 radial brass ticks
    base.add_ring_tube((0, 0, 0.105), (0, 0, 1), 0.655, 0.575, 0.018, "champagneGold", segs=48, bevel=0.003)
    base.add_ring_tube((0, 0, 0.315), (0, 0, 1), 0.432, 0.395, 0.016, "warmBrass", segs=48)
    for k in range(24):
        ang = math.radians(k * 15.0)
        ca, sa = math.cos(ang), math.sin(ang)
        tlen = 0.055 if k % 3 == 0 else 0.030
        base.add_box((0.615 * ca, 0.615 * sa, 0.118), (tlen, 0.010, 0.008), "titaniumSilver", rot=(0, 0, ang))
    # 4 Sculpted Architectural Buttress Arms sweeping up to the meridian cradle
    for k in range(4):
        ang = math.radians(k * 90.0 + 45.0)
        ca, sa = math.cos(ang), math.sin(ang)
        base.add_cylinder((0.46 * ca, 0.46 * sa, 0.22), (0.22 * ca, 0.22 * sa, 0.66), 0.036, 0.026, "darkMetal", segs=16)
        base.add_cylinder((0.46 * ca, 0.46 * sa, 0.22), (0.22 * ca, 0.22 * sa, 0.66), 0.018, 0.014, "champagneGold", segs=12)

    # Outer Heavy Full-360° Structural Meridian Gimbal Ring (solidly supports BOTH left & right radar wings, ZERO stubs!)
    base.add_ring_tube(globe_c, (0, 1, 0), 0.816, 0.764, 0.044, "darkMetal", segs=64, bevel=0.006)
    base.add_ring_tube(globe_c, (0, 1, 0), 0.798, 0.782, 0.050, "champagneGold", segs=64)
    # Continuous polar pivot axle shafts penetrating cleanly into the globe poles (Z = 1.44 ± 0.43 -> ZERO air gap!)
    base.add_cylinder((0, 0, 0.63), (0, 0, 1.06), 0.042, 0.024, "warmBrass", segs=24, bevel=0.004)
    base.add_cylinder((0, 0, 1.82), (0, 0, 2.25), 0.024, 0.044, "warmBrass", segs=24, bevel=0.004)
    base.add_ring_tube((0, 0, 1.015), (0, 0, 1), 0.046, 0.022, 0.024, "champagneGold", segs=24)
    base.add_ring_tube((0, 0, 1.865), (0, 0, 1), 0.046, 0.022, 0.024, "champagneGold", segs=24)
    base.add_ring_tube((0, 0, 2.23), (0, 0, 1), 0.088, 0.040, 0.048, "darkMetal", segs=28, bevel=0.006)
    objs.append(base.finalize())

    # --- 2B) Sculpted Metallic Relief Globe (center Z = 1.44 m, R = 0.43 m) ---
    globe = PropBuilder("News_ReliefGlobe", mats, col)
    # Deep satin orbital slate-navy ocean core
    globe.add_sphere(globe_c, globe_r, "globeOcean", segs=48, rings=32)

    # Fine raised brushed-titanium latitude & longitude meridian wire rings
    for lat_deg in (-60, -30, 0, 30, 60):
        lat = math.radians(lat_deg)
        rz = globe_r * math.sin(lat)
        rr = globe_r * math.cos(lat)
        mat_l = "champagneGold" if lat_deg == 0 else "brushedSteel"
        th = 0.009 if lat_deg == 0 else 0.0055
        globe.add_ring_tube((0, 0, globe_c.z + rz), (0, 0, 1), rr + th, rr - 0.003, th * 1.4, mat_l, segs=48)
    for lon_deg in range(0, 180, 30):
        rot_m = Euler((math.pi * 0.5, 0, math.radians(lon_deg)), 'XYZ').to_matrix().to_4x4()
        globe.add_ring_tube(globe_c, (0, 0, 1), globe_r + 0.005, globe_r - 0.003, 0.007, "brushedSteel", segs=48, rot_mat=rot_m)

    # Stylized Sculpted Raised Champagne-Gold Continental Relief Clusters (conformed cleanly to sphere surface!)
    # (lon_deg, lat_deg, rad_deg_lon, rad_deg_lat) — stylized architectural landmasses!
    continents = [
        # Eurasia & East Asia
        (  95,  38, 34, 18), ( 116,  32, 22, 16), (  55,  50, 28, 14), (  80,  20, 16, 14),
        # Europe & Africa
        (  15,  48, 18, 12), (  22,  10, 20, 22), (  26, -18, 14, 16),
        # Americas
        (-102,  42, 26, 18), ( -86,  18, 14, 12), ( -62, -16, 18, 22),
        # Oceania
        ( 136, -24, 18, 12),
    ]
    for (lon_d, lat_d, dl, da) in continents:
        # Build a curved 2-layer stepped relief patch directly on sphere radius r = 0.432 -> 0.443
        lon0, lat0 = math.radians(lon_d), math.radians(lat_d)
        sub = bmesh.new()
        n_rim = 16
        r_base = globe_r - 0.004
        r_top = globe_r + 0.011
        v_bot, v_top = [], []
        for k in range(n_rim):
            a = 2.0 * math.pi * k / n_rim
            # Slight organic coastal modulation
            mod = 1.0 + 0.16 * math.sin(a * 3.0 + lon_d) + 0.10 * math.cos(a * 5.0 - lat_d)
            lo = lon0 + math.radians(dl * mod) * math.cos(a)
            la = clamp_val(lat0 + math.radians(da * mod) * math.sin(a), -1.42, 1.42)
            nx = math.cos(la) * math.cos(lo)
            ny = math.cos(la) * math.sin(lo)
            nz = math.sin(la)
            v_bot.append(sub.verts.new((nx * r_base, ny * r_base, globe_c.z + nz * r_base)))
            v_top.append(sub.verts.new((nx * r_top,  ny * r_top,  globe_c.z + nz * r_top)))
        # Center dome vertex on outer relief face so it hugs sphere curvature cleanly
        cnx = math.cos(lat0) * math.cos(lon0)
        cny = math.cos(lat0) * math.sin(lon0)
        cnz = math.sin(lat0)
        vc = sub.verts.new((cnx * (r_top + 0.003), cny * (r_top + 0.003), globe_c.z + cnz * (r_top + 0.003)))
        for k in range(n_rim):
            kn = (k + 1) % n_rim
            sub.faces.new([v_bot[k], v_bot[kn], v_top[kn], v_top[k]])
            sub.faces.new([v_top[k], v_top[kn], vc])
        globe._merge(sub, "warmBrass", smooth=True, sharp_angle_deg=45.0)

    # Subtle micro-scale glowing cyan hotspot beacons (ONLY 1.6cm pins — NEVER giant spheres!)
    for (lon_d, lat_d) in [(116, 39), (139, 35), (-74, 40), (0, 51), (103, 1), (-122, 37)]:
        lo, la = math.radians(lon_d), math.radians(lat_d)
        dir_v = Vector((math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la)))
        p0 = globe_c + dir_v * (globe_r + 0.005)
        p1 = globe_c + dir_v * (globe_r + 0.036)
        globe.add_cylinder(p0, p1, 0.006, 0.004, "titaniumSilver", segs=10)
        globe.add_sphere(p1, 0.015, "cyanAccent", segs=12, rings=8)
    objs.append(globe.finalize())

    # --- 2C) 3 Precision Calibrated Brass Armillary Rings, Radar Wings & Delicate Spire ---
    rings = PropBuilder("News_ArmillaryRings", mats, col)
    ring_specs = [
        # (radius, tilt_euler_deg, mat, thickness, width, sat_ang_deg)
        (0.555, ( 23.5,  14.0,  10.0), "champagneGold", 0.014, 0.036,  35.0),
        (0.650, (-34.0,  22.0, -25.0), "warmBrass",     0.015, 0.034, 155.0),
        (0.735, ( 18.0, -32.0,  40.0), "titaniumSilver",0.013, 0.030, 265.0),
    ]
    for (rad, (rx, ry, rz), mat_r, th, wd, sat_a) in ring_specs:
        eul = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), 'XYZ')
        rmat = eul.to_matrix().to_4x4()
        rings.add_ring_tube(globe_c, (0, 0, 1), rad + wd * 0.5, rad - wd * 0.5, th, mat_r, segs=64, bevel=0.003, rot_mat=rmat)
        # 16 precision calibration tick bosses around each armillary ring
        for k in range(16):
            a = math.radians(k * 22.5)
            lp = rmat @ Vector(((rad + wd * 0.5 + 0.006) * math.cos(a), (rad + wd * 0.5 + 0.006) * math.sin(a), 0.0))
            wp = globe_c + lp
            rings.add_sphere(wp, 0.0085, "champagneGold" if k % 4 == 0 else "darkMetal", segs=8, rings=6)
        # Sleek micro-satellite relay node mounted cleanly on the orbital track
        sa = math.radians(sat_a)
        sp_loc = rmat @ Vector((rad * math.cos(sa), rad * math.sin(sa), 0.0))
        sp_w = globe_c + sp_loc
        rings.add_box(sp_w, (0.042, 0.042, 0.034), "darkMetal", rot=(math.radians(rx), math.radians(ry), math.radians(rz)), bevel=0.005)
        rings.add_box(sp_w, (0.115, 0.016, 0.008), "champagneGold", rot=(math.radians(rx), math.radians(ry), math.radians(rz)), bevel=0.002)
        rings.add_sphere(sp_w + (rmat @ Vector((0, 0, 0.024))), 0.012, "cyanAccent", segs=10, rings=8)

    # Sculpted Curved Radar Collector Wing Arcs flanking the meridian cradle (X = ±0.88 m)
    for side in (-1.0, 1.0):
        rot_wing = (math.pi * 0.5, 0.0, math.pi * 0.5 if side > 0 else -math.pi * 0.5)
        # Pair of sleek skeletal collector ribs per side
        for off_y in (-0.075, 0.075):
            rings.add_arc_beam(
                (side * 0.14, off_y, globe_c.z), 0.85,
                math.radians(-32), math.radians(32),
                0.018, 0.014, "titaniumSilver",
                rot_euler=(math.pi * 0.5, 0, 0 if side > 0 else math.pi), segs=24, bevel=0.003
            )
        # Structural bridge tying radar wing back into meridian cradle
        rings.add_cylinder((side * 0.79, 0.0, globe_c.z), (side * 0.99, 0.0, globe_c.z), 0.022, 0.016, "darkMetal", segs=14)
        rings.add_cylinder((side * 0.98, -0.09, globe_c.z), (side * 0.98, 0.09, globe_c.z), 0.012, 0.012, "champagneGold", segs=12)

    # Delicate Needle-Sharp Star-Transceiver Spire at Top Pole (Z = 2.24 .. 2.65 m — ZERO opaque giant balls!)
    spire_prof = [
        (0.000, 0.056), (0.045, 0.042), (0.110, 0.026), (0.240, 0.014), (0.375, 0.006), (0.395, 0.000)
    ]
    rings.add_lathe_axis((0, 0, 2.24), (0, 0, 1), spire_prof, "champagneGold", segs=24)
    # 3 delicate star-dipole cross-fins descending in span toward the spire tip
    for z_f, span_f in [(2.34, 0.16), (2.44, 0.115), (2.53, 0.072)]:
        rings.add_box((0, 0, z_f), (span_f, 0.009, 0.009), "titaniumSilver", bevel=0.002)
        rings.add_box((0, 0, z_f), (0.009, span_f, 0.009), "titaniumSilver", bevel=0.002)
    # Delicate 2.2 cm faceted optical cyan crystal tip (Z = 2.64 m!)
    rings.add_sphere((0, 0, 2.635), 0.022, "cyanAccent", segs=12, rings=8)
    objs.append(rings.finalize())

    anchors = {
        "globeCenter": [0.0, 1.44, 0.0],
        "globeRadius": 0.43,
        "spireTip": [0.0, 2.635, 0.0],
    }
    return objs, anchors


def clamp_val(v, lo, hi):
    return lo if v < lo else (hi if v > hi else v)


# =============================================================================
# SCULPTURE 3: exhibit-tracking.glb (Cinema Optical Mocap Gantry & Gimbal Rig)
# Front faces Blender -Y -> glTF +Z | Ground minZ = 0.000
# =============================================================================
def build_tracking_gantry(mats, col):
    objs = []

    # --- 3A) Precision Laser Calibration Floor Ring & Carbon-Fiber Twin Portal Arch ---
    arch = PropBuilder("Tracking_MocapGantry", mats, col)

    # Precision calibration floor deck ring (strictly Z = 0.000 bottom!)
    arch.add_ring_tube((0, 0, 0.022), (0, 0, 1), 0.92, 0.72, 0.044, "darkMetal", segs=64, bevel=0.006)
    arch.add_ring_tube((0, 0, 0.046), (0, 0, 1), 0.85, 0.825, 0.008, "titaniumSilver", segs=64)
    arch.add_ring_tube((0, 0, 0.046), (0, 0, 1), 0.77, 0.752, 0.008, "champagneGold", segs=64)
    # 12 precision azimuth calibration ticks around floor ring
    for k in range(12):
        ang = math.radians(k * 30.0)
        ca, sa = math.cos(ang), math.sin(ang)
        arch.add_box((0.80 * ca, 0.80 * sa, 0.048), (0.085, 0.014, 0.008), "cyanAccent" if k % 3 == 0 else "titaniumSilver", rot=(0, 0, ang))

    # Heavy chamfered cast-aluminum twin column base footings (X = ±1.04 m, strictly Z=0.000!)
    arch.add_box((1.04, 0.0, 0.060), (0.34, 0.54, 0.120), "darkMetal", bevel=0.018, mirror_x=True)
    arch.add_box((1.04, 0.0, 0.130), (0.26, 0.44, 0.024), "titaniumSilver", bevel=0.006, mirror_x=True)
    # Cross tie beam linking footings cleanly into floor ring
    arch.add_box((0.92, 0.0, 0.028), (0.24, 0.14, 0.044), "darkMetal", bevel=0.008, mirror_x=True)

    # Sculpted Tapered Carbon-Fiber Twin Gantry Columns (swept gracefully inward from X=±1.04 to ±0.94, Z=0.13..2.40 m)
    col_secs = []
    for i in range(9):
        t = i / 8.0
        cz = 0.13 + 2.29 * t
        cx = 1.04 - 0.10 * (t ** 1.2)
        hw = 0.085 - 0.018 * t
        hd = 0.145 - 0.032 * t
        ch = 0.025
        col_secs.append([
            (cx - hw + ch, -hd, cz), (cx + hw - ch, -hd, cz),
            (cx + hw, -hd + ch, cz), (cx + hw,  hd - ch, cz),
            (cx + hw - ch,  hd, cz), (cx - hw + ch,  hd, cz),
            (cx - hw,  hd - ch, cz), (cx - hw, -hd + ch, cz),
        ])
    arch.add_loft(col_secs, "carbonFiber", cap_start=True, cap_end=True, smooth=True, mirror_x=True)

    # Brushed-silver precision linear actuator guide rails & subtle cyan calibration strips along inner pillars
    arch.add_cylinder((0.945, -0.055, 0.22), (0.855, -0.055, 2.34), 0.015, 0.015, "titaniumSilver", segs=16, mirror_x=True)
    arch.add_cylinder((0.945,  0.055, 0.22), (0.855,  0.055, 2.34), 0.015, 0.015, "titaniumSilver", segs=16, mirror_x=True)
    # Subtle recessed optical alignment scale strip
    arch.add_cylinder((0.96, -0.125, 0.35), (0.88, -0.105, 2.22), 0.008, 0.008, "cyanAccent", segs=10, mirror_x=True)

    # Beveled Overhead Twin-Rail Camera Bridge Truss (Z = 2.34 .. 2.55 m, spanning X = -1.04 .. +1.04)
    arch.add_box((0, -0.068, 2.455), (2.06, 0.058, 0.115), "carbonFiber", bevel=0.012)
    arch.add_box((0,  0.068, 2.455), (2.06, 0.058, 0.115), "carbonFiber", bevel=0.012)
    arch.add_box((0,  0.000, 2.525), (2.12, 0.220, 0.042), "darkMetal", bevel=0.010)
    arch.add_box((0,  0.000, 2.548), (1.88, 0.140, 0.012), "champagneGold", bevel=0.003)
    # Diagonal truss cross-ribs inside overhead bridge
    for rx in (-0.82, -0.41, 0.0, 0.41, 0.82):
        arch.add_box((rx, 0.0, 2.455), (0.045, 0.175, 0.105), "titaniumSilver", bevel=0.006)
    # Angled chamfered corner gusset shoulders
    arch.add_box((0.92, 0.0, 2.34), (0.20, 0.23, 0.18), "darkMetal", rot=(0, -0.45, 0), bevel=0.014, mirror_x=True)
    objs.append(arch.finalize())

    # --- 3B) 4 High-Detail Infrared Optical Motion-Capture Camera Pods (along overhead bridge) ---
    pods = PropBuilder("Tracking_InfraredPods", mats, col)
    capture_target = Vector((0.0, -0.10, 1.32))
    for px in (-0.74, -0.26, 0.26, 0.74):
        mount = Vector((px, -0.05, 2.38))
        pod_c = Vector((px, -0.09, 2.25))
        aim = (capture_target - pod_c).normalized()
        # Mounting stem + ball joint
        pods.add_cylinder(mount, pod_c + Vector((0, 0, 0.05)), 0.020, 0.016, "titaniumSilver", segs=14)
        pods.add_sphere(pod_c + Vector((0, 0, 0.045)), 0.026, "champagneGold", segs=16, rings=10)

        # Build camera pod oriented strictly along `aim`!
        quat = Vector((0, 0, 1)).rotation_difference(aim)
        rmat = quat.to_matrix().to_4x4()
        tmat = Matrix.Translation(pod_c) @ rmat

        # Chamfered CNC aluminum housing (local +Z = aim forward)
        sub_body = bmesh.new()
        bmesh.ops.create_cube(sub_body, size=1.0)
        bmesh.ops.scale(sub_body, vec=(0.135, 0.115, 0.145), verts=sub_body.verts)
        bmesh.ops.bevel(sub_body, geom=list(sub_body.edges), offset=0.018, segments=2, affect='EDGES', clamp_overlap=True)
        pods._merge(sub_body, "darkMetal", smooth=True, matrix=tmat)

        # Cooling fin sleeve around mid-body
        pods.add_ring_tube(pod_c, aim, 0.068, 0.055, 0.042, "titaniumSilver", segs=24, bevel=0.003)
        # Front infrared optical bezel + deep lens + ring of 10 tiny IR LED beads!
        front_p = pod_c + aim * 0.078
        pods.add_ring_tube(front_p, aim, 0.054, 0.032, 0.022, "darkMetal", segs=28, bevel=0.003)
        pods.add_cylinder(pod_c + aim * 0.062, pod_c + aim * 0.082, 0.031, 0.029, "lensCoatingBlue", segs=24)
        # Ring of 10 ruby-red IR emitter beads around lens
        for k in range(10):
            ang = 2.0 * math.pi * k / 10
            lp = Vector((0.043 * math.cos(ang), 0.043 * math.sin(ang), 0.088))
            wp = tmat @ lp
            pods.add_sphere(wp, 0.0065, "irGlow", segs=8, rings=6)
    objs.append(pods.finalize())

    # --- 3C) Central 3-Axis CNC Gimbal Tracking Arm & Pro Cinema Camera (Z = 0.04 .. 1.62 m) ---
    rig = PropBuilder("Tracking_CinemaGimbalRig", mats, col)
    # Sleek rear-offset cantilevered robotic pedestal base (Y = +0.34 m, grounded strictly at Z = 0.000!)
    rig.add_cylinder((0, 0.34, 0.000), (0, 0.34, 0.085), 0.24, 0.21, "darkMetal", segs=36, bevel=0.010)
    rig.add_ring_tube((0, 0.34, 0.088), (0, 0, 1), 0.20, 0.16, 0.016, "champagneGold", segs=36)
    rig.add_cylinder((0, 0.34, 0.085), (0, 0.34, 0.880), 0.105, 0.082, "carbonFiber", segs=32)
    rig.add_ring_tube((0, 0.34, 0.520), (0, 0, 1), 0.112, 0.085, 0.055, "titaniumSilver", segs=32, bevel=0.005)

    # Axis 1: Motorized Yaw Brushless Drum (at Y = +0.34, Z = 0.92) + Cantilevered Sweep Arm forward to Y = 0.0
    rig.add_cylinder((0, 0.34, 0.86), (0, 0.34, 0.98), 0.118, 0.118, "darkMetal", segs=36, bevel=0.008)
    rig.add_ring_tube((0, 0.34, 0.92), (0, 0, 1), 0.122, 0.110, 0.020, "champagneGold", segs=36)
    rig.add_box((0, 0.17, 0.94), (0.11, 0.42, 0.068), "darkMetal", bevel=0.012)
    rig.add_box((0, 0.17, 0.98), (0.05, 0.34, 0.014), "titaniumSilver", bevel=0.003)

    # Axis 2: Roll & Pitch U-Shaped CNC Gimbal Yoke cradling the Pro Cinema Camera at (0, 0, 1.32)!
    rig.add_cylinder((0, 0.0, 0.96), (0, 0.0, 1.04), 0.085, 0.085, "darkMetal", segs=28, bevel=0.006)
    rig.add_box((0, 0.0, 1.055), (0.58, 0.095, 0.055), "darkMetal", bevel=0.010)
    # Twin vertical pitch yoke arms (X = ±0.275, Z = 1.06 .. 1.36) with circular pitch motor drums
    rig.add_box((0.275, 0.0, 1.21), (0.055, 0.095, 0.31), "carbonFiber", bevel=0.010, mirror_x=True)
    rig.add_cylinder((0.24, 0.0, 1.33), (0.32, 0.0, 1.33), 0.072, 0.072, "darkMetal", segs=28, bevel=0.006, mirror_x=True)
    rig.add_ring_tube((0.305, 0.0, 1.33), (1, 0, 0), 0.075, 0.058, 0.016, "champagneGold", segs=28, mirror_x=True)

    # Pro Cinema Camera Body (ARRI Alexa / RED inspired, centered at (0, 0.04, 1.33), pointing along -Y = glTF +Z!)
    rig.add_box((0, 0.05, 1.33), (0.34, 0.44, 0.28), "darkMetal", bevel=0.022)
    rig.add_box((0, 0.05, 1.33), (0.352, 0.22, 0.16), "carbonFiber", bevel=0.012)
    # Machined top cheese-plate carry handle + side wireless follow-focus monitor
    rig.add_box((0, 0.04, 1.50), (0.14, 0.34, 0.024), "titaniumSilver", bevel=0.005)
    rig.add_cylinder((0, -0.07, 1.49), (0, -0.07, 1.58), 0.020, 0.020, "darkMetal", segs=16)
    rig.add_cylinder((0,  0.15, 1.49), (0,  0.15, 1.58), 0.020, 0.020, "darkMetal", segs=16)
    rig.add_box((0, 0.04, 1.59), (0.068, 0.32, 0.042), "darkMetal", bevel=0.012)
    # Cinema status tally light (crisp amber/cyan indicator)
    rig.add_box((0, -0.175, 1.44), (0.065, 0.016, 0.018), "cyanAccent", bevel=0.003)
    # Rear V-mount cinema battery pack (+Y back)
    rig.add_box((0, 0.32, 1.33), (0.24, 0.12, 0.23), "carbonFiber", bevel=0.014)

    # Dual 15mm Carbon Support Rails extending forward beneath the cinema lens
    rig.add_cylinder((0.085, -0.12, 1.155), (0.085, -0.58, 1.155), 0.014, 0.014, "titaniumSilver", segs=14, mirror_x=True)
    # Cinema Prime Lens Barrel with geared focus rings
    rig.add_cylinder((0, -0.17, 1.33), (0, -0.44, 1.33), 0.115, 0.118, "darkMetal", segs=36, bevel=0.005)
    rig.add_knurled_dial((0, -0.27, 1.33), (0, -1, 0), 0.128, 0.045, 36, "champagneGold", tooth_depth=0.006)
    rig.add_knurled_dial((0, -0.37, 1.33), (0, -1, 0), 0.126, 0.040, 36, "titaniumSilver", tooth_depth=0.005)
    # Iconic Flared Trapezoidal Cinema Matte-Box (Y = -0.44 .. -0.62) + Hinged Top French Flag!
    mb_secs = [
        [(-0.145, -0.43, 1.21), ( 0.145, -0.43, 1.21), ( 0.145, -0.43, 1.45), (-0.145, -0.43, 1.45)],
        [(-0.225, -0.60, 1.16), ( 0.225, -0.60, 1.16), ( 0.225, -0.60, 1.50), (-0.225, -0.60, 1.50)],
    ]
    # Hollow matte box walls (top, bottom, left, right thin beveled plates)
    rig.add_box((0, -0.515, 1.475), (0.43, 0.17, 0.018), "carbonFiber", rot=( 0.28, 0, 0), bevel=0.004)
    rig.add_box((0, -0.515, 1.185), (0.43, 0.17, 0.018), "carbonFiber", rot=(-0.28, 0, 0), bevel=0.004)
    rig.add_box((0.185, -0.515, 1.33), (0.018, 0.17, 0.30), "carbonFiber", rot=(0, 0,  0.42), bevel=0.004, mirror_x=True)
    # Hinged Top French Flag visor angling gracefully forward
    rig.add_box((0, -0.655, 1.555), (0.45, 0.15, 0.014), "darkMetal", rot=(0.42, 0, 0), bevel=0.003)
    # Deep coated front cinema lens glass inside matte box
    rig.add_cylinder((0, -0.41, 1.33), (0, -0.46, 1.33), 0.102, 0.098, "lensCoatingBlue", segs=32)
    rig.add_ring_tube((0, -0.46, 1.33), (0, -1, 0), 0.108, 0.094, 0.014, "champagneGold", segs=32)
    objs.append(rig.finalize())

    anchors = {
        "captureCenter": [0.0, 1.33, 0.65],      # glTF Y-up space (right in front of cinema matte-box!)
        "cinemaLensFront": [0.0, 1.33, 0.58],
        "gantryTopCenter": [0.0, 2.55, 0.0],
    }
    return objs, anchors


# =============================================================================
# STUDIO RENDERING, EXPORT & METRICS PIPELINE
# =============================================================================
def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def compute_glb_metrics(objs, anchors):
    deps = bpy.context.evaluated_depsgraph_get()
    total_verts = 0
    total_tris = 0
    bmin = Vector((1e9, 1e9, 1e9))
    bmax = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        eo = o.evaluated_get(deps)
        me = eo.to_mesh()
        me.calc_loop_triangles()
        total_verts += len(me.vertices)
        total_tris += len(me.loop_triangles)
        for v in me.vertices:
            w = eo.matrix_world @ v.co
            bmin.x = min(bmin.x, w.x); bmin.y = min(bmin.y, w.y); bmin.z = min(bmin.z, w.z)
            bmax.x = max(bmax.x, w.x); bmax.y = max(bmax.y, w.y); bmax.z = max(bmax.z, w.z)
        eo.to_mesh_clear()

    # Blender Z-up -> glTF Y-up: (x_g, y_g, z_g) = (x_b, z_b, -y_b)
    gmin = [round(bmin.x, 4), round(bmin.z, 4), round(-bmax.y, 4)]
    gmax = [round(bmax.x, 4), round(bmax.z, 4), round(-bmin.y, 4)]
    gsize = [round(gmax[i] - gmin[i], 4) for i in range(3)]
    return {
        "verts": total_verts,
        "tris": total_tris,
        "boundsMin": gmin,
        "boundsMax": gmax,
        "size": gsize,
        "anchors": anchors,
    }


def export_glb(glb_path: str, objs):
    os.makedirs(os.path.dirname(glb_path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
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


def render_preview(render_path: str, target_z: float, cam_loc, lens_mm=45.0):
    os.makedirs(os.path.dirname(render_path), exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    scene.cycles.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
    scene.cycles.max_bounces = 6
    scene.render.resolution_x = 960
    scene.render.resolution_y = 800
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = 0.2

    world = bpy.data.worlds.new("PropStudio")
    scene.world = world
    if bpy.app.version < (5, 0, 0):
        world.use_nodes = True
    wn = world.node_tree.nodes
    wl = world.node_tree.links
    wn.clear()
    out = wn.new("ShaderNodeOutputWorld")
    bg = wn.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.022, 0.028, 0.038, 1.0)
    bg.inputs["Strength"].default_value = 0.9
    wl.new(bg.outputs["Background"], out.inputs["Surface"])

    studio_col = bpy.data.collections.new("_Studio")
    scene.collection.children.link(studio_col)

    # Subtle museum floor disc
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=3.5, depth=0.04, location=(0, 0, -0.02))
    fl = bpy.context.active_object
    fl.name = "_StudioFloor"
    for c in list(fl.users_collection):
        c.objects.unlink(fl)
    studio_col.objects.link(fl)
    fmat = bpy.data.materials.new("_FloorMat")
    bsdf = fmat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.04, 0.045, 0.055, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.35
    bsdf.inputs["Metallic"].default_value = 0.2
    fl.data.materials.append(fmat)

    def add_light(name, loc, target, energy, sx, sy, col_rgb):
        ld = bpy.data.lights.new(name=name, type='AREA')
        ld.shape = 'RECTANGLE'
        ld.energy = energy
        ld.size = sx
        ld.size_y = sy
        ld.color = col_rgb
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        lo.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        studio_col.objects.link(lo)

    add_light("Key",  (2.8, -3.4, 3.6), (0, 0, target_z), 720, 2.2, 1.4, (1.0, 0.95, 0.88))
    add_light("Fill", (-3.2, -2.0, 2.2), (0, 0, target_z), 340, 2.4, 1.8, (0.76, 0.88, 1.0))
    add_light("Rim",  (-1.8, 3.6, 3.0), (0, 0, target_z), 480, 2.0, 1.2, (0.95, 0.90, 0.82))

    cd = bpy.data.cameras.new("Cam")
    cd.lens = lens_mm
    co = bpy.data.objects.new("Cam", cd)
    co.location = cam_loc
    co.rotation_euler = (Vector((0, 0, target_z)) - Vector(cam_loc)).to_track_quat('-Z', 'Y').to_euler()
    studio_col.objects.link(co)
    scene.camera = co

    scene.render.filepath = render_path
    bpy.ops.render.render(write_still=True)
    bpy.data.collections.remove(studio_col)


def build_one(key: str, builder_fn, out_dir: str, render_dir: str, cam_loc, target_z: float):
    clear_scene()
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    col = bpy.data.collections.new(f"Exhibit_{key}")
    scene.collection.children.link(col)

    mats = build_materials()
    objs, anchors = builder_fn(mats, col)
    metrics = compute_glb_metrics(objs, anchors)

    glb_path = os.path.join(out_dir, f"exhibit-{key}.glb")
    export_glb(glb_path, objs)
    metrics["glbPath"] = glb_path
    metrics["glbBytes"] = os.path.getsize(glb_path)

    if render_dir:
        rpath = os.path.join(render_dir, f"prop_{key}_hero3q.png")
        render_preview(rpath, target_z, cam_loc, lens_mm=44.0)
        metrics["render"] = rpath

    return metrics


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out-dir", default=r"d:\project\personal webpage\xizhiyun-replica\static\models\hall\props")
    p.add_argument("--render-dir", default="")
    p.add_argument("--metrics", default="")
    return p.parse_args(argv)


def main():
    args = parse_args()
    results = {}
    # Front faces -Y in Blender (= +Z in glTF); show walnut-grip hero 3/4 on photo (-X, -Y) & classic 3/4 on news/tracking
    results["photo"] = build_one("photo", build_photo_camera, args.out_dir, args.render_dir, (-2.15, -2.75, 1.95), 1.28)
    results["news"] = build_one("news", build_news_armillary, args.out_dir, args.render_dir, (2.35, -2.95, 1.85), 1.34)
    results["tracking"] = build_one("tracking", build_tracking_gantry, args.out_dir, args.render_dir, (2.55, -3.15, 1.85), 1.30)

    if args.metrics:
        os.makedirs(os.path.dirname(args.metrics), exist_ok=True)
        with open(args.metrics, "w", encoding="utf-8") as f:
            json.dump(results, f, indent=2, ensure_ascii=False)

    print("=== GROUP A PROPS BUILD COMPLETE ===")
    print(json.dumps(results, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
