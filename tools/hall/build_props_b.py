"""Build 4 museum-grade exhibit centerpiece sculptures (Group B) in Blender 5.3+ and export native GLBs.

Run in Blender background mode:
    & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" -b --python "d:\\project\\personal webpage\\xizhiyun-replica\\tools\\hall\\build_props_b.py"

Outputs (native lossless GLB, NO Draco, NO Meshopt, minY=0, facing +Z in glTF Y-up):
    static/models/hall/props/exhibit-paper.glb     (10 排版工坊, H ~2.55m)
    static/models/hall/props/exhibit-ledger.glb    (11 月度账本, H ~2.55m)
    static/models/hall/props/exhibit-essay.glb     (13 水与陆地, H ~2.45m, D ~3.10m)
    static/models/hall/props/exhibit-homepage.glb  (14 建站手记, H ~2.95m, W ~2.95m)

Coordinate convention:
    In Blender Z-up, we author facing -Y with floor at Z=0.
    glTF export (export_yup=True) maps Blender (X, Y, Z) -> glTF (X, Z, -Y),
    so the exported GLB sits strictly on minY=0 and faces +Z!
"""

import json
import math
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = REPO_ROOT / "static" / "models" / "hall" / "props"
OUT_DIR.mkdir(parents=True, exist_ok=True)


# ---------------------------------------------------------------------------
# Shared PBR Material Library (ACESFilmic + Aerospace PMREM calibrated)
# ---------------------------------------------------------------------------
MAT_LIBRARY = {
    "MAT-obsidian": dict(base=(0.022, 0.026, 0.034, 1.0), met=0.18, rough=0.28, coat=0.35, coat_r=0.16),
    "MAT-basalt": dict(base=(0.055, 0.062, 0.072, 1.0), met=0.05, rough=0.68, coat=0.0),
    "MAT-basalt-wet": dict(base=(0.035, 0.044, 0.054, 1.0), met=0.08, rough=0.26, coat=0.45, coat_r=0.14),
    "MAT-slate": dict(base=(0.11, 0.13, 0.16, 1.0), met=0.12, rough=0.48, coat=0.08, coat_r=0.28),
    "MAT-limestone": dict(base=(0.34, 0.32, 0.28, 1.0), met=0.0, rough=0.72, coat=0.0),
    "MAT-moss-stone": dict(base=(0.14, 0.21, 0.16, 1.0), met=0.0, rough=0.76, coat=0.0),
    "MAT-marble-ivory": dict(base=(0.76, 0.74, 0.70, 1.0), met=0.02, rough=0.28, coat=0.30, coat_r=0.18),
    "MAT-marble-dark": dict(base=(0.085, 0.095, 0.112, 1.0), met=0.08, rough=0.26, coat=0.38, coat_r=0.15),
    "MAT-plaster": dict(base=(0.86, 0.84, 0.79, 1.0), met=0.0, rough=0.44, coat=0.12, coat_r=0.26),
    "MAT-paper-warm": dict(base=(0.90, 0.87, 0.80, 1.0), met=0.0, rough=0.52, coat=0.0),
    "MAT-walnut": dict(base=(0.15, 0.072, 0.034, 1.0), met=0.02, rough=0.36, coat=0.28, coat_r=0.20),
    "MAT-teak": dict(base=(0.24, 0.135, 0.068, 1.0), met=0.0, rough=0.54, coat=0.08, coat_r=0.30),
    "MAT-brass": dict(base=(0.78, 0.56, 0.20, 1.0), met=0.94, rough=0.24, coat=0.12, coat_r=0.14),
    "MAT-gold-champagne": dict(base=(0.86, 0.67, 0.30, 1.0), met=0.96, rough=0.20, coat=0.18, coat_r=0.12),
    "MAT-rose-copper": dict(base=(0.78, 0.36, 0.24, 1.0), met=0.94, rough=0.24, coat=0.15, coat_r=0.14),
    "MAT-bronze-dark": dict(base=(0.18, 0.13, 0.075, 1.0), met=0.86, rough=0.34, coat=0.0),
    "MAT-titanium": dict(base=(0.56, 0.60, 0.66, 1.0), met=0.95, rough=0.22, coat=0.10, coat_r=0.15),
    "MAT-pewter": dict(base=(0.24, 0.26, 0.30, 1.0), met=0.88, rough=0.34, coat=0.0),
    "MAT-gunmetal": dict(base=(0.10, 0.12, 0.15, 1.0), met=0.90, rough=0.32, coat=0.0),
    "MAT-blued-steel": dict(base=(0.04, 0.10, 0.28, 1.0), met=0.92, rough=0.20, coat=0.20, coat_r=0.12),
    "MAT-ruby": dict(base=(0.68, 0.02, 0.06, 1.0), met=0.08, rough=0.12, coat=0.80, coat_r=0.06),
    "MAT-lighthouse-red": dict(base=(0.58, 0.055, 0.045, 1.0), met=0.04, rough=0.34, coat=0.22, coat_r=0.20),
    "MAT-lighthouse-white": dict(base=(0.86, 0.85, 0.81, 1.0), met=0.02, rough=0.38, coat=0.15, coat_r=0.24),
    "MAT-book-navy": dict(base=(0.035, 0.075, 0.18, 1.0), met=0.04, rough=0.48, coat=0.08, coat_r=0.25),
    "MAT-book-burgundy": dict(base=(0.30, 0.038, 0.055, 1.0), met=0.04, rough=0.46, coat=0.10, coat_r=0.24),
    "MAT-book-forest": dict(base=(0.042, 0.15, 0.10, 1.0), met=0.04, rough=0.48, coat=0.08, coat_r=0.25),
    "MAT-glass-tint": dict(base=(0.52, 0.72, 0.86, 1.0), met=0.10, rough=0.08, coat=0.90, coat_r=0.04, alpha=0.34),
    # Restrained emissive accents (calibrated for ACESFilmic)
    "MAT-warm-glow": dict(base=(1.0, 0.78, 0.42, 1.0), met=0.0, rough=0.18, em=(1.0, 0.72, 0.30, 1.0), em_s=2.4),
    "MAT-beacon-glow": dict(base=(1.0, 0.80, 0.36, 1.0), met=0.0, rough=0.12, coat=0.6, coat_r=0.06, em=(1.0, 0.74, 0.28, 1.0), em_s=3.4),
    "MAT-tech-cyan": dict(base=(0.12, 0.72, 1.0, 1.0), met=0.0, rough=0.16, em=(0.14, 0.74, 1.0, 1.0), em_s=2.6),
    "MAT-tech-emerald": dict(base=(0.08, 0.85, 0.52, 1.0), met=0.0, rough=0.16, em=(0.08, 0.88, 0.54, 1.0), em_s=2.4),
}


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_mat(name):
    mat = bpy.data.materials.get(name)
    if mat is not None:
        return mat
    spec = MAT_LIBRARY[name]
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = spec['base']
    bsdf.inputs['Metallic'].default_value = spec.get('met', 0.0)
    bsdf.inputs['Roughness'].default_value = spec.get('rough', 0.4)
    if 'Coat Weight' in bsdf.inputs:
        bsdf.inputs['Coat Weight'].default_value = spec.get('coat', 0.0)
    if 'Coat Roughness' in bsdf.inputs:
        bsdf.inputs['Coat Roughness'].default_value = spec.get('coat_r', 0.15)
    if 'Alpha' in bsdf.inputs and 'alpha' in spec:
        bsdf.inputs['Alpha'].default_value = spec['alpha']
        mat.blend_method = 'BLEND' if hasattr(mat, 'blend_method') else None
    if 'em' in spec and 'Emission Color' in bsdf.inputs:
        bsdf.inputs['Emission Color'].default_value = spec['em']
        bsdf.inputs['Emission Strength'].default_value = spec.get('em_s', 1.5)
    mat.diffuse_color = spec['base']
    return mat


# ---------------------------------------------------------------------------
# Mesh / BMesh Geometry Primitives (clean normals, beveled edges, zero bloat)
# ---------------------------------------------------------------------------
class Builder:
    def __init__(self, prefix):
        self.prefix = prefix
        self.objs = []
        self.groups = {}
        self.active_group = "Static"
        self.counter = 0

    def set_group(self, group_name):
        self.active_group = group_name

    def _finish_bm(self, bm, name, mat_name, sharp_deg=38.0, weighted=True):
        self.counter += 1
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        thresh = math.radians(sharp_deg)
        for f in bm.faces:
            f.smooth = True
        for e in bm.edges:
            if len(e.link_faces) == 2:
                e.smooth = (e.calc_face_angle(0.0) <= thresh)
            else:
                e.smooth = False
        me = bpy.data.meshes.new(f"{self.prefix}_{self.counter}_{name}")
        bm.to_mesh(me)
        bm.free()
        me.update()
        obj = bpy.data.objects.new(f"{self.prefix}_{self.counter}_{name}", me)
        bpy.context.scene.collection.objects.link(obj)
        obj.data.materials.append(get_mat(mat_name))
        if weighted:
            wn = obj.modifiers.new("WN", 'WEIGHTED_NORMAL')
            wn.mode = 'FACE_AREA'
            wn.weight = 100
            wn.keep_sharp = True
        self.objs.append(obj)
        self.groups.setdefault(self.active_group, []).append(obj)
        return obj

    def _bevel_bm(self, bm, width, segs=2, angle_deg=26.0):
        if not width or width <= 0:
            return
        thresh = math.radians(angle_deg)
        edges = [e for e in bm.edges if not e.is_boundary and e.calc_face_angle(0.0) > thresh]
        if edges:
            bmesh.ops.bevel(
                bm, geom=edges, offset=width, offset_type='OFFSET',
                segments=segs, profile=0.5, affect='EDGES', clamp_overlap=True
            )

    def box(self, name, center, size, mat, bevel=0.008, segs=2, rot=None, mat_xform=None):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        sx, sy, sz = size
        for v in bm.verts:
            v.co.x *= sx
            v.co.y *= sy
            v.co.z *= sz
        self._bevel_bm(bm, bevel, segs)
        m = Matrix.Translation(Vector(center))
        if rot is not None:
            m = m @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        if mat_xform is not None:
            m = mat_xform @ m
        bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
        return self._finish_bm(bm, name, mat)

    def cyl(self, name, a, b, r1, r2, mat, segs=24, bevel=0.005, bev_segs=1,
            hollow_r1=None, hollow_r2=None, cap=True, mat_xform=None):
        va, vb = Vector(a), Vector(b)
        axis = (vb - va).normalized()
        ref = Vector((0, 0, 1)) if abs(axis.z) < 0.92 else Vector((1, 0, 0))
        u = axis.cross(ref).normalized()
        v = axis.cross(u).normalized()

        bm = bmesh.new()
        def ring(orig, rad):
            return [bm.verts.new(orig + rad * (math.cos(i * 2 * math.pi / segs) * u + math.sin(i * 2 * math.pi / segs) * v))
                    for i in range(segs)]

        if hollow_r1 is None:
            ra = ring(va, r1)
            rb = ring(vb, r2)
            for i in range(segs):
                ni = (i + 1) % segs
                bm.faces.new((ra[i], ra[ni], rb[ni], rb[i]))
            if cap:
                bm.faces.new(list(reversed(ra)))
                bm.faces.new(rb)
        else:
            hr2 = hollow_r1 if hollow_r2 is None else hollow_r2
            oa, ob = ring(va, r1), ring(vb, r2)
            ib, ia = ring(vb, hr2), ring(va, hollow_r1)
            for i in range(segs):
                ni = (i + 1) % segs
                bm.faces.new((oa[i], oa[ni], ob[ni], ob[i]))
                bm.faces.new((ob[i], ob[ni], ib[ni], ib[i]))
                bm.faces.new((ib[i], ib[ni], ia[ni], ia[i]))
                bm.faces.new((ia[i], ia[ni], oa[ni], oa[i]))

        if bevel and bevel > 0:
            self._bevel_bm(bm, bevel, bev_segs, angle_deg=35.0)
        if mat_xform is not None:
            bmesh.ops.transform(bm, matrix=mat_xform, verts=bm.verts)
        return self._finish_bm(bm, name, mat, sharp_deg=44.0)

    def torus_arc(self, name, center, major_r, minor_r, mat, major_segs=48, minor_segs=12,
                  start_rad=0.0, end_rad=2.0 * math.pi, rot=None, mat_xform=None, closed=None):
        """Swept ring or arch in local XY plane (or rotated by rot)."""
        if closed is None:
            closed = abs((end_rad - start_rad) - 2.0 * math.pi) < 1e-4
        bm = bmesh.new()
        rings = []
        n_steps = major_segs if closed else major_segs + 1
        for i in range(n_steps):
            t = i / major_segs
            ang = start_rad + (end_rad - start_rad) * t
            ca, sa = math.cos(ang), math.sin(ang)
            c_pt = Vector((major_r * ca, major_r * sa, 0.0))
            rad_dir = Vector((ca, sa, 0.0))
            up_dir = Vector((0.0, 0.0, 1.0))
            r_verts = []
            for j in range(minor_segs):
                phi = j * 2.0 * math.pi / minor_segs
                pt = c_pt + minor_r * (math.cos(phi) * rad_dir + math.sin(phi) * up_dir)
                r_verts.append(bm.verts.new(pt))
            rings.append(r_verts)
        seg_count = major_segs if closed else major_segs
        for i in range(seg_count):
            r0 = rings[i]
            r1 = rings[(i + 1) % len(rings)]
            for j in range(minor_segs):
                nj = (j + 1) % minor_segs
                bm.faces.new((r0[j], r1[j], r1[nj], r0[nj]))
        if not closed:
            bm.faces.new(list(reversed(rings[0])))
            bm.faces.new(rings[-1])
        m = Matrix.Translation(Vector(center))
        if rot is not None:
            m = m @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        if mat_xform is not None:
            m = mat_xform @ m
        bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
        return self._finish_bm(bm, name, mat, sharp_deg=55.0, weighted=False)

    def prism_poly(self, name, pts_2d, z0, z1, mat, bevel=0.008, segs=2, mat_xform=None):
        """Extrude a 2D polygon [(x,y), ...] from z0 to z1 with optional bevel."""
        bm = bmesh.new()
        bot = [bm.verts.new((x, y, z0)) for x, y in pts_2d]
        top = [bm.verts.new((x, y, z1)) for x, y in pts_2d]
        n = len(pts_2d)
        bm.faces.new(list(reversed(bot)))
        bm.faces.new(top)
        for i in range(n):
            ni = (i + 1) % n
            bm.faces.new((bot[i], bot[ni], top[ni], top[i]))
        self._bevel_bm(bm, bevel, segs, angle_deg=25.0)
        if mat_xform is not None:
            bmesh.ops.transform(bm, matrix=mat_xform, verts=bm.verts)
        return self._finish_bm(bm, name, mat)

    def gear(self, name, center, outer_r, root_r, thickness, teeth, mat,
             hole_r=0.04, spokes=5, rot=None):
        """Swiss horology spoked gear with real teeth and chamfered edges."""
        bm = bmesh.new()
        # Build toothed outer ring perimeter (4 points per tooth)
        pts = []
        step = 2.0 * math.pi / teeth
        for i in range(teeth):
            a0 = i * step
            a1 = a0 + step * 0.20
            a2 = a0 + step * 0.34
            a3 = a0 + step * 0.66
            a4 = a0 + step * 0.80
            pts.append((root_r * math.cos(a0), root_r * math.sin(a0)))
            pts.append((root_r * math.cos(a1), root_r * math.sin(a1)))
            pts.append((outer_r * math.cos(a2), outer_r * math.sin(a2)))
            pts.append((outer_r * math.cos(a3), outer_r * math.sin(a3)))
            pts.append((root_r * math.cos(a4), root_r * math.sin(a4)))
        n = len(pts)
        inner_r = root_r * 0.78
        hz = thickness * 0.5
        ob = [bm.verts.new((x, y, -hz)) for x, y in pts]
        ot = [bm.verts.new((x, y, hz)) for x, y in pts]
        ib = []
        it = []
        for i in range(n):
            ang = math.atan2(pts[i][1], pts[i][0])
            ib.append(bm.verts.new((inner_r * math.cos(ang), inner_r * math.sin(ang), -hz)))
            it.append(bm.verts.new((inner_r * math.cos(ang), inner_r * math.sin(ang), hz)))
        for i in range(n):
            ni = (i + 1) % n
            bm.faces.new((ob[i], ob[ni], ot[ni], ot[i]))
            bm.faces.new((ot[i], ot[ni], it[ni], it[i]))
            bm.faces.new((ib[i], ib[ni], ob[ni], ob[i]))
            bm.faces.new((it[i], it[ni], ib[ni], ib[i]))

        m = Matrix.Translation(Vector(center))
        if rot is not None:
            m = m @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
        self._finish_bm(bm, name + "_rim", mat, sharp_deg=45.0)

        # Hub + spokes
        hub_r = max(hole_r * 2.1, root_r * 0.24)
        self.cyl(name + "_hub", (0, 0, -hz * 1.25), (0, 0, hz * 1.25),
                 hub_r, hub_r, mat, segs=20, bevel=0.002, hollow_r1=hole_r, hollow_r2=hole_r, mat_xform=m)
        for s in range(spokes):
            ang = s * 2.0 * math.pi / spokes
            mid_r = (hub_r + inner_r) * 0.5
            span = (inner_r - hub_r) + 0.012
            self.box(
                f"{name}_sp{s}",
                (mid_r * math.cos(ang), mid_r * math.sin(ang), 0.0),
                (span, max(0.016, root_r * 0.09), thickness * 0.78),
                mat, bevel=0.002, segs=1, rot=(0, 0, ang), mat_xform=m
            )

    def reeded_coin_stack(self, name, base_xy, z_start, count, radius, coin_h, mat,
                          reed_count=32, jitter_seed=0):
        """Build a realistic stack of individually beveled, reeded-edge bullion coins."""
        bm = bmesh.new()
        cx, cy = base_xy
        for c in range(count):
            # Subtle museum-curated organic micro-shift per coin so stack feels real, not rigid tube
            phase = jitter_seed * 3.7 + c * 1.618
            ox = cx + math.sin(phase) * (radius * 0.028)
            oy = cy + math.cos(phase * 1.3) * (radius * 0.028)
            z0 = z_start + c * (coin_h + 0.0025)
            z1 = z0 + coin_h
            zr0 = z0 + coin_h * 0.14
            zr1 = z1 - coin_h * 0.14
            r_in = radius * 0.84
            r_emb = radius * 0.50

            # Alternating reeded outer radius for crisp serrated coin edge catchlights!
            n_pts = reed_count * 2
            ring_b_in, ring_b_out, ring_m0, ring_m1, ring_t_out, ring_t_in = [], [], [], [], [], []
            for i in range(n_pts):
                ang = i * 2.0 * math.pi / n_pts
                ca, sa = math.cos(ang), math.sin(ang)
                r_reed = radius * (1.0 if i % 2 == 0 else 0.968)
                ring_b_in.append(bm.verts.new((ox + r_in * ca, oy + r_in * sa, z0)))
                ring_b_out.append(bm.verts.new((ox + radius * 0.955 * ca, oy + radius * 0.955 * sa, z0)))
                ring_m0.append(bm.verts.new((ox + r_reed * ca, oy + r_reed * sa, zr0)))
                ring_m1.append(bm.verts.new((ox + r_reed * ca, oy + r_reed * sa, zr1)))
                ring_t_out.append(bm.verts.new((ox + radius * 0.955 * ca, oy + radius * 0.955 * sa, z1)))
                ring_t_in.append(bm.verts.new((ox + r_in * ca, oy + r_in * sa, z1)))

            for i in range(n_pts):
                ni = (i + 1) % n_pts
                # Lower rim chamfer, reeded vertical edge, upper rim chamfer
                bm.faces.new((ring_b_out[i], ring_b_out[ni], ring_m0[ni], ring_m0[i]))
                bm.faces.new((ring_m0[i], ring_m0[ni], ring_m1[ni], ring_m1[i]))
                bm.faces.new((ring_m1[i], ring_m1[ni], ring_t_out[ni], ring_t_out[i]))
                # Raised outer bezel ring on top & bottom
                bm.faces.new((ring_t_out[i], ring_t_out[ni], ring_t_in[ni], ring_t_in[i]))
                bm.faces.new((ring_b_in[i], ring_b_in[ni], ring_b_out[ni], ring_b_out[i]))

            # Cap top coin with embossed medallion detail; cap intermediate coins simply
            if c == count - 1:
                z_rec = z1 - coin_h * 0.16
                z_med = z1 - coin_h * 0.04
                rec_ring = [bm.verts.new((ox + r_in * math.cos(i * 2 * math.pi / n_pts),
                                          oy + r_in * math.sin(i * 2 * math.pi / n_pts), z_rec)) for i in range(n_pts)]
                med_b = [bm.verts.new((ox + r_emb * math.cos(i * 2 * math.pi / n_pts),
                                       oy + r_emb * math.sin(i * 2 * math.pi / n_pts), z_rec)) for i in range(n_pts)]
                med_t = [bm.verts.new((ox + r_emb * 0.88 * math.cos(i * 2 * math.pi / n_pts),
                                       oy + r_emb * 0.88 * math.sin(i * 2 * math.pi / n_pts), z_med)) for i in range(n_pts)]
                for i in range(n_pts):
                    ni = (i + 1) % n_pts
                    bm.faces.new((ring_t_in[i], ring_t_in[ni], rec_ring[ni], rec_ring[i]))
                    bm.faces.new((rec_ring[i], rec_ring[ni], med_b[ni], med_b[i]))
                    bm.faces.new((med_b[i], med_b[ni], med_t[ni], med_t[i]))
                bm.faces.new(med_t)
            else:
                bm.faces.new(ring_t_in)
            if c == 0:
                bm.faces.new(list(reversed(ring_b_in)))

        return self._finish_bm(bm, name, mat, sharp_deg=35.0, weighted=False)

    def join_ground_and_export(self, glb_name, target_height=None, scale_uniform=1.0, group_pivots=None):
        """Join objects per semantic group, ground minZ=0, set exact local pivot origins, and export GLB.

        If group_pivots is None, all objects are joined into one single mesh (e.g. exhibit-essay).
        If group_pivots is a dict {group_name: pivot_blender_xyz_or_None}, each group becomes its own
        named glTF node with local origin at the scaled/grounded pivot!
        """
        bpy.context.view_layer.update()
        # Evaluate global Z bounds across all source objects before joining
        zmin, zmax = 1e9, -1e9
        for o in self.objs:
            for c in o.bound_box:
                w = o.matrix_world @ Vector(c)
                if w.z < zmin:
                    zmin = w.z
                if w.z > zmax:
                    zmax = w.z
        cur_h = zmax - zmin
        s = scale_uniform
        if target_height is not None and cur_h > 1e-4:
            s = target_height / cur_h
        mat_ground = Matrix.Scale(s, 4) @ Matrix.Translation(Vector((0.0, 0.0, -zmin)))

        exported_objs = []
        node_info = {}

        if group_pivots is None:
            groups_to_build = [(glb_name, self.objs, None)]
        else:
            groups_to_build = []
            for gname, gobjs in self.groups.items():
                if not gobjs:
                    continue
                groups_to_build.append((gname, gobjs, group_pivots.get(gname, None)))

        for gname, gobjs, raw_pivot in groups_to_build:
            bpy.ops.object.select_all(action='DESELECT')
            for o in gobjs:
                o.select_set(True)
            bpy.context.view_layer.objects.active = gobjs[0]
            bpy.ops.object.convert(target='MESH')
            if len(gobjs) > 1:
                bpy.ops.object.join()
            obj = bpy.context.active_object
            obj.name = gname
            obj.data.name = gname
            bpy.context.view_layer.update()

            # Bake any world matrix + ground/scale into mesh data
            obj.data.transform(mat_ground @ obj.matrix_world)
            obj.matrix_world = Matrix.Identity(4)
            bpy.context.view_layer.update()

            if raw_pivot is not None:
                if raw_pivot == "CENTER":
                    bb = [Vector(c) for c in obj.bound_box]
                    piv = Vector((
                        0.5 * (min(v.x for v in bb) + max(v.x for v in bb)),
                        0.5 * (min(v.y for v in bb) + max(v.y for v in bb)),
                        0.5 * (min(v.z for v in bb) + max(v.z for v in bb)),
                    ))
                elif raw_pivot == "BOTTOM_CENTER":
                    bb = [Vector(c) for c in obj.bound_box]
                    piv = Vector((
                        0.5 * (min(v.x for v in bb) + max(v.x for v in bb)),
                        0.5 * (min(v.y for v in bb) + max(v.y for v in bb)),
                        min(v.z for v in bb),
                    ))
                else:
                    piv = mat_ground @ Vector(raw_pivot)
                obj.data.transform(Matrix.Translation(-piv))
                obj.location = piv
                bpy.context.view_layer.update()
            else:
                piv = Vector((0.0, 0.0, 0.0))

            exported_objs.append(obj)
            # glTF Y-up position: (x, z, -y)
            node_info[gname] = [round(piv.x, 4), round(piv.z, 4), round(-piv.y, 4)]

        # Compute overall stats across all exported objects
        bmin = Vector((1e9, 1e9, 1e9))
        bmax = Vector((-1e9, -1e9, -1e9))
        tris = 0
        verts = 0
        mats_set = []
        bpy.ops.object.select_all(action='DESELECT')
        for obj in exported_objs:
            obj.select_set(True)
            me = obj.data
            me.calc_loop_triangles()
            tris += len(me.loop_triangles)
            verts += len(me.vertices)
            for m in me.materials:
                if m and m.name not in mats_set:
                    mats_set.append(m.name)
            for c in obj.bound_box:
                w = obj.matrix_world @ Vector(c)
                bmin.x = min(bmin.x, w.x); bmin.y = min(bmin.y, w.y); bmin.z = min(bmin.z, w.z)
                bmax.x = max(bmax.x, w.x); bmax.y = max(bmax.y, w.y); bmax.z = max(bmax.z, w.z)
        bpy.context.view_layer.objects.active = exported_objs[0]

        gmin = [round(bmin.x, 4), round(bmin.z, 4), round(-bmax.y, 4)]
        gmax = [round(bmax.x, 4), round(bmax.z, 4), round(-bmin.y, 4)]
        gsize = [round(gmax[i] - gmin[i], 4) for i in range(3)]

        out_path = OUT_DIR / f"{glb_name}.glb"
        export_kwargs = dict(
            filepath=str(out_path),
            export_format='GLB',
            use_selection=True,
            export_yup=True,
            export_cameras=False,
            export_lights=False,
            export_texcoords=False,
            export_animations=False,
            export_skins=False,
            export_morph=False,
            export_draco_mesh_compression_enable=False,
            export_copyright='北天 · 作品宇宙',
            export_materials='EXPORT',
        )
        rna_props = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
        if 'export_meshopt_compression_enable' in rna_props:
            export_kwargs['export_meshopt_compression_enable'] = False
        bpy.ops.export_scene.gltf(**export_kwargs)

        nbytes = out_path.stat().st_size
        print(f"EXPORTED {glb_name}.glb | {nbytes:,} B ({nbytes/1024:.1f} KB) | tris={tris:,} | verts={verts:,} | "
              f"nodes={len(exported_objs)} | gltf_size={gsize} | gltf_min={gmin} | gltf_max={gmax}", flush=True)
        return {
            "file": f"{glb_name}.glb",
            "bytes": nbytes,
            "tris": tris,
            "verts": verts,
            "scale": round(s, 6),
            "gltfMin": gmin,
            "gltfMax": gmax,
            "gltfSize": gsize,
            "materials": mats_set,
            "nodes": node_info,
        }


# ===========================================================================
# 1. EXHIBIT-PAPER (10 排版工坊 · Typesetting & Editorial Architecture Desk)
# ===========================================================================
def build_paper():
    reset_scene()
    b = Builder("paper")
    b.set_group("Paper_Static")

    # 1. Architectural tiered basalt & brass plinth (z: 0..0.14)
    b.box("plinth_low", (0, 0, 0.045), (2.34, 1.66, 0.09), "MAT-obsidian", bevel=0.012, segs=2)
    b.box("plinth_trim", (0, 0, 0.095), (2.26, 1.58, 0.022), "MAT-brass", bevel=0.005, segs=1)
    b.box("plinth_top", (0, 0, 0.125), (2.18, 1.50, 0.045), "MAT-slate", bevel=0.008, segs=2)
    for sx in (-1.04, 1.04):
        for sy in (-0.70, 0.70):
            b.cyl(f"plinth_stud_{sx}_{sy}", (sx, sy, 0.142), (sx, sy, 0.165),
                  0.032, 0.024, "MAT-brass", segs=16, bevel=0.003)

    # 2. Sculpted A-frame walnut & bronze architectural drafting desk trestle (z: 0.14..1.14)
    # Positive X rotation tilts desk cleanly DOWN toward viewer (-Y in Blender = +Z in glTF)
    # and UP toward rear (+Y), so viewer sees movable type tray & open codex face-on!
    desk_tilt = 0.24
    desk_z0 = 1.05
    for sx in (-0.86, 0.86):
        # Foot beam grounded solidly on plinth top (z=0.148)
        b.box(f"foot_beam_{sx}", (sx, 0.0, 0.185), (0.11, 1.26, 0.075), "MAT-walnut", bevel=0.008)
        b.box(f"foot_cap_f_{sx}", (sx, -0.61, 0.185), (0.124, 0.075, 0.086), "MAT-brass", bevel=0.006, segs=1)
        b.box(f"foot_cap_b_{sx}", (sx, 0.61, 0.185), (0.124, 0.075, 0.086), "MAT-brass", bevel=0.006, segs=1)
        # Front & rear solid angled walnut legs connecting foot beam squarely into cradle rail
        # Desk underside at y=-0.38 is ~0.91; at y=+0.38 is ~1.10
        b.cyl(f"leg_f_{sx}", (sx, -0.46, 0.185), (sx, -0.32, 0.94), 0.056, 0.048, "MAT-walnut", segs=8, bevel=0.006)
        b.cyl(f"leg_b_{sx}", (sx, 0.46, 0.185), (sx, 0.34, 1.12), 0.056, 0.048, "MAT-walnut", segs=8, bevel=0.006)
        # Brass joint collars at leg tops & bottoms
        b.cyl(f"leg_collar_f_{sx}", (sx, -0.34, 0.84), (sx, -0.32, 0.94), 0.056, 0.054, "MAT-bronze-dark", segs=8, bevel=0.004)
        b.cyl(f"leg_collar_b_{sx}", (sx, 0.36, 1.02), (sx, 0.34, 1.12), 0.056, 0.054, "MAT-bronze-dark", segs=8, bevel=0.004)
        # Upper bronze cradle rail flush underneath tilted desk board
        cradle_M = Matrix.Translation(Vector((sx, 0.0, desk_z0 - 0.060))) @ Euler((desk_tilt, 0.0, 0.0), 'XYZ').to_matrix().to_4x4()
        b.box(f"cradle_{sx}", (0, 0, 0), (0.105, 1.16, 0.068), "MAT-bronze-dark", bevel=0.006, mat_xform=cradle_M)
        # Diagonal brass stabilizer strut & tilt-lock wheel connecting front/rear legs cleanly
        b.cyl(f"brace_{sx}", (sx, -0.40, 0.48), (sx, 0.38, 0.82), 0.016, 0.016, "MAT-brass", segs=12, bevel=0.002)
        b.cyl(f"knob_{sx}", (sx + (0.04 if sx > 0 else -0.04), -0.34, 0.86),
              (sx + (0.10 if sx > 0 else -0.10), -0.34, 0.86),
              0.044, 0.040, "MAT-gold-champagne", segs=20, bevel=0.004)

    # Central horizontal brass tension stretcher & turnbuckle
    b.cyl("stretcher_bar", (-0.86, 0.02, 0.42), (0.86, 0.02, 0.42), 0.024, 0.024, "MAT-brass", segs=18, bevel=0.003)
    b.cyl("turnbuckle", (-0.16, 0.02, 0.42), (0.16, 0.02, 0.42), 0.042, 0.042, "MAT-gold-champagne", segs=8, bevel=0.004)
    # Lower folio reference shelf suspended cleanly on stretcher
    b.box("lower_shelf", (0.0, 0.02, 0.46), (1.64, 0.64, 0.036), "MAT-walnut", bevel=0.006)
    b.box("lower_shelf_trim", (0.0, -0.295, 0.46), (1.64, 0.018, 0.040), "MAT-brass", bevel=0.003, segs=1)
    # Bound reference volumes neatly stacked on lower shelf
    for idx, (bx, bw, bd, bh, bmat) in enumerate([
        (-0.50, 0.34, 0.44, 0.055, "MAT-book-navy"),
        (-0.48, 0.31, 0.41, 0.048, "MAT-book-burgundy"),
        (0.46, 0.36, 0.44, 0.058, "MAT-book-forest"),
    ]):
        bz = 0.505 if idx != 1 else 0.558
        b.box(f"ref_book_{idx}", (bx, 0.02, bz), (bw, bd, bh), bmat, bevel=0.005, segs=1, rot=(0, 0, 0.08 * (idx - 1)))
        b.box(f"ref_pages_{idx}", (bx + 0.006, 0.02, bz), (bw - 0.022, bd - 0.024, bh - 0.014), "MAT-paper-warm", bevel=0.002, segs=1, rot=(0, 0, 0.08 * (idx - 1)))

    # 3. Tilted Architectural Drafting Table Surface (sloping down toward viewer -Y!)
    desk_M = Matrix.Translation(Vector((0.0, 0.0, desk_z0))) @ Euler((desk_tilt, 0.0, 0.0), 'XYZ').to_matrix().to_4x4()
    b.box("desk_board", (0, 0, 0), (2.22, 1.32, 0.064), "MAT-walnut", bevel=0.010, segs=2, mat_xform=desk_M)
    # Brass edge frame binding around desk
    b.box("desk_trim_f", (0, -0.665, 0.012), (2.24, 0.026, 0.086), "MAT-brass", bevel=0.004, segs=1, mat_xform=desk_M)
    b.box("desk_trim_b", (0, 0.662, 0.0), (2.24, 0.022, 0.072), "MAT-brass", bevel=0.004, segs=1, mat_xform=desk_M)
    b.box("desk_trim_l", (-1.112, 0, 0.0), (0.024, 1.34, 0.072), "MAT-brass", bevel=0.004, segs=1, mat_xform=desk_M)
    b.box("desk_trim_r", (1.112, 0, 0.0), (0.024, 1.34, 0.072), "MAT-brass", bevel=0.004, segs=1, mat_xform=desk_M)
    # Slate drafting inlay mat
    b.box("desk_mat", (0, -0.02, 0.034), (2.06, 1.14, 0.010), "MAT-obsidian", bevel=0.003, segs=1, mat_xform=desk_M)

    # 4. Movable-Type Composing Tray (活字排版格盘, desk left-front)
    tray_M = desk_M @ Matrix.Translation(Vector((-0.52, -0.10, 0.042))) @ Euler((0, 0, 0.04), 'XYZ').to_matrix().to_4x4()
    b.box("tray_base", (0, 0, 0.012), (0.78, 0.56, 0.024), "MAT-walnut", bevel=0.004, segs=1, mat_xform=tray_M)
    # Outer walnut/brass tray walls
    for (tx, ty, tw, td) in [(0, -0.275, 0.78, 0.024), (0, 0.275, 0.78, 0.024), (-0.382, 0, 0.024, 0.56), (0.382, 0, 0.024, 0.56)]:
        b.box(f"tray_wall_{tx:.2f}_{ty:.2f}", (tx, ty, 0.036), (tw, td, 0.056), "MAT-brass", bevel=0.003, segs=1, mat_xform=tray_M)
    # 4x5 internal brass dividers
    for ix in (-0.19, 0.0, 0.19):
        b.box(f"tray_divx_{ix:.2f}", (ix, 0, 0.034), (0.010, 0.53, 0.046), "MAT-brass", bevel=0.002, segs=1, mat_xform=tray_M)
    for iy in (-0.13, 0.0, 0.13):
        b.box(f"tray_divy_{iy:.2f}", (0, iy, 0.034), (0.75, 0.010, 0.046), "MAT-brass", bevel=0.002, segs=1, mat_xform=tray_M)
    # Populate movable type blocks (pewter + brass hero blocks) using a single merged bmesh for crispness & speed!
    bm_pewter = bmesh.new()
    bm_brass_t = bmesh.new()
    for cell_x in range(4):
        for cell_y in range(4):
            cx = -0.285 + cell_x * 0.19
            cy = -0.195 + cell_y * 0.13
            for r in range(3):
                for c in range(2):
                    seed = cell_x * 17 + cell_y * 7 + r * 3 + c
                    if seed % 7 == 0:
                        continue  # natural editorial spacing
                    bx = cx - 0.048 + r * 0.046
                    by = cy - 0.026 + c * 0.050
                    bh = 0.040 + (seed % 4) * 0.007
                    bw = 0.028 + (seed % 2) * 0.006
                    bd = 0.030
                    target_bm = bm_brass_t if (seed % 5 == 0) else bm_pewter
                    ret = bmesh.ops.create_cube(target_bm, size=1.0)
                    verts = ret['verts']
                    for v in verts:
                        v.co.x = v.co.x * bw + bx
                        v.co.y = v.co.y * bd + by
                        v.co.z = (v.co.z + 0.5) * bh + 0.022
                    bmesh.ops.transform(target_bm, matrix=tray_M, verts=verts)
    b._bevel_bm(bm_pewter, 0.0025, 1)
    b._finish_bm(bm_pewter, "type_blocks_pewter", "MAT-pewter")
    b._bevel_bm(bm_brass_t, 0.0025, 1)
    b._finish_bm(bm_brass_t, "type_blocks_brass", "MAT-gold-champagne")

    # Brass composing stick resting in front of tray
    b.box("comp_stick", (-0.52, -0.49, 0.056), (0.58, 0.068, 0.024), "MAT-gold-champagne", bevel=0.003, segs=1, rot=(0, 0, -0.04), mat_xform=desk_M)
    b.box("comp_slider", (-0.34, -0.49, 0.070), (0.042, 0.080, 0.038), "MAT-brass", bevel=0.003, segs=1, rot=(0, 0, -0.04), mat_xform=desk_M)

    # 5. Open Collector's Codex Book resting on desk right-front
    book_M = desk_M @ Matrix.Translation(Vector((0.46, -0.18, 0.046))) @ Euler((0, 0, -0.08), 'XYZ').to_matrix().to_4x4()
    b.box("codex_cover_l", (-0.21, 0, 0.012), (0.40, 0.52, 0.020), "MAT-book-navy", bevel=0.004, segs=1, rot=(0, -0.08, 0), mat_xform=book_M)
    b.box("codex_cover_r", (0.21, 0, 0.012), (0.40, 0.52, 0.020), "MAT-book-navy", bevel=0.004, segs=1, rot=(0, 0.08, 0), mat_xform=book_M)
    b.cyl("codex_spine", (0, -0.26, 0.004), (0, 0.26, 0.004), 0.028, 0.028, "MAT-gold-champagne", segs=14, bevel=0.002, mat_xform=book_M)
    # Sculpted curved open pages (left & right arched page blocks)
    for side in (-1, 1):
        bm_p = bmesh.new()
        nx, ny = 10, 4
        w, h = 0.37, 0.48
        grid_t, grid_b = [], []
        for ix in range(nx + 1):
            t = ix / nx
            px = side * (0.014 + t * w)
            # Gentle open-book page arch curve
            arch = 0.048 * math.sin(t * math.pi) + 0.012 * (1.0 - t)
            row_t, row_b = [], []
            for iy in range(ny + 1):
                py = -h * 0.5 + (iy / ny) * h
                row_t.append(bm_p.verts.new((px, py, 0.036 + arch)))
                row_b.append(bm_p.verts.new((px, py, 0.018 + arch * 0.35)))
            grid_t.append(row_t)
            grid_b.append(row_b)
        for ix in range(nx):
            for iy in range(ny):
                bm_p.faces.new((grid_t[ix][iy], grid_t[ix + 1][iy], grid_t[ix + 1][iy + 1], grid_t[ix][iy + 1]))
                bm_p.faces.new((grid_b[ix][iy], grid_b[ix][iy + 1], grid_b[ix + 1][iy + 1], grid_b[ix + 1][iy]))
        for ix in range(nx):
            bm_p.faces.new((grid_b[ix][0], grid_b[ix + 1][0], grid_t[ix + 1][0], grid_t[ix][0]))
            bm_p.faces.new((grid_b[ix + 1][ny], grid_b[ix][ny], grid_t[ix][ny], grid_t[ix + 1][ny]))
        for iy in range(ny):
            bm_p.faces.new((grid_b[0][iy + 1], grid_b[0][iy], grid_t[0][iy], grid_t[0][iy + 1]))
            bm_p.faces.new((grid_b[nx][iy], grid_b[nx][iy + 1], grid_t[nx][iy + 1], grid_t[nx][iy]))
        bmesh.ops.transform(bm_p, matrix=book_M, verts=bm_p.verts)
        b._finish_bm(bm_p, f"codex_pages_{side}", "MAT-paper-warm", sharp_deg=42.0)
    # Brass page-weight bar across right page
    b.cyl("page_weight", (0.14, -0.22, 0.095), (0.34, 0.20, 0.095), 0.012, 0.012, "MAT-gold-champagne", segs=14, bevel=0.002, mat_xform=book_M)

    # 6. Five Floating Sculpted Plaster / Ivory Relief Book Pages (independent Paper_Sheet_0..4!)
    folio_specs = [
        # (center_world, rot_xyz, w, h, has_cols)
        ((-0.56, 0.24, 1.62), (1.36, 0.08, 0.22), 0.44, 0.58, 2),
        ((-0.14, 0.32, 1.92), (1.42, -0.04, 0.05), 0.50, 0.66, 2),
        ((0.36, 0.28, 1.78), (1.38, -0.10, -0.20), 0.46, 0.60, 1),
        ((-0.34, 0.40, 2.08), (1.48, 0.06, 0.12), 0.38, 0.50, 1),
        ((0.68, 0.18, 1.56), (1.30, -0.12, -0.28), 0.38, 0.50, 2),
    ]
    sheet_pivots = {"Paper_Static": None}
    for idx, (pos, rot, fw, fh, cols) in enumerate(folio_specs):
        fm = Matrix.Translation(Vector(pos)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        # Keep slender brass mounting pin on Paper_Static so floating sheets glide cleanly above desk
        b.set_group("Paper_Static")
        desk_surface_z = desk_z0 + pos[1] * math.sin(desk_tilt) + 0.02
        pin_bot = Vector((pos[0], pos[1] + 0.02, desk_surface_z))
        pin_top = Vector((pos[0], pos[1], pos[2] - 0.18))
        b.cyl(f"folio_pin_{idx}", pin_bot, pin_top, 0.008, 0.006, "MAT-brass", segs=12, bevel=0.001)
        b.cyl(f"folio_pin_base_{idx}", pin_bot - Vector((0, 0, 0.015)), pin_bot + Vector((0, 0, 0.032)),
              0.024, 0.016, "MAT-gold-champagne", segs=16, bevel=0.002)

        # Articulated sheet node with local pivot at exact page center!
        sname = f"Paper_Sheet_{idx}"
        b.set_group(sname)
        sheet_pivots[sname] = pos
        # Curved plaster folio plate with crisp beveled edges
        b.box(f"folio_plate_{idx}", (0, 0, 0), (fw, fh, 0.022), "MAT-plaster", bevel=0.005, segs=2, mat_xform=fm)
        # Golden-ratio thin brass header rule & margin rule
        b.box(f"folio_rule_top_{idx}", (0, fh * 0.34, 0.013), (fw * 0.78, 0.012, 0.006), "MAT-gold-champagne", bevel=0.0015, segs=1, mat_xform=fm)
        b.box(f"folio_dropcap_{idx}", (-fw * 0.28, fh * 0.20, 0.015), (fw * 0.16, fh * 0.13, 0.010), "MAT-brass", bevel=0.002, segs=1, mat_xform=fm)
        # Raised 3D plaster relief text lines
        bm_txt = bmesh.new()
        n_lines = 7
        for li in range(n_lines):
            ly = fh * 0.24 - li * (fh * 0.088)
            if cols == 2 and li >= 2:
                for cx_off in (-fw * 0.19, fw * 0.19):
                    lw = fw * 0.32 * (0.78 if li == n_lines - 1 else 1.0)
                    ret = bmesh.ops.create_cube(bm_txt, size=1.0)
                    for v in ret['verts']:
                        v.co.x = v.co.x * lw + cx_off
                        v.co.y = v.co.y * 0.016 + ly
                        v.co.z = v.co.z * 0.008 + 0.014
            else:
                x_start = -fw * 0.14 if li < 2 else -fw * 0.38
                x_end = fw * 0.38 * (0.75 if li == n_lines - 1 else 1.0)
                lw = max(0.06, x_end - x_start)
                cx_off = (x_start + x_end) * 0.5
                ret = bmesh.ops.create_cube(bm_txt, size=1.0)
                for v in ret['verts']:
                    v.co.x = v.co.x * lw + cx_off
                    v.co.y = v.co.y * 0.016 + ly
                    v.co.z = v.co.z * 0.008 + 0.014
        bmesh.ops.transform(bm_txt, matrix=fm, verts=bm_txt.verts)
        b._bevel_bm(bm_txt, 0.0015, 1)
        b._finish_bm(bm_txt, f"folio_relief_{idx}", "MAT-marble-ivory")

    b.set_group("Paper_Static")

    # 7. Graceful Brass Arched Calibration Frame, Golden-Ratio Ruler & Loupe (z: 1.15..2.98 -> scaled to 2.55)
    # Rear stanchions anchored SOLIDLY into desk rear edge (y=+0.48 -> desk z = 1.05 + 0.48*sin(0.24) = 1.164!)
    arch_y = 0.48
    arch_z_base = desk_z0 + arch_y * math.sin(desk_tilt) - 0.02
    arch_spring_z = 2.04
    arch_r = 1.02
    for sx in (-arch_r, arch_r):
        b.cyl(f"arch_col_{sx}", (sx, arch_y, arch_z_base), (sx, arch_y, arch_spring_z), 0.028, 0.024, "MAT-brass", segs=20, bevel=0.003)
        b.cyl(f"arch_collar_{sx}", (sx, arch_y, arch_z_base - 0.01), (sx, arch_y, arch_z_base + 0.11), 0.052, 0.040, "MAT-bronze-dark", segs=20, bevel=0.004)
        b.cyl(f"arch_cap_{sx}", (sx, arch_y, arch_spring_z - 0.04), (sx, arch_y, arch_spring_z + 0.04), 0.042, 0.042, "MAT-gold-champagne", segs=20, bevel=0.004)
    # Sweeping semicircular brass calibration arch peaking at arch_spring_z + arch_r
    b.torus_arc("calib_arch_outer", (0.0, arch_y, arch_spring_z), arch_r, 0.025, "MAT-gold-champagne",
                major_segs=48, minor_segs=14, start_rad=0.0, end_rad=math.pi, rot=(math.pi / 2, 0, 0))
    b.torus_arc("calib_arch_inner", (0.0, arch_y, arch_spring_z), 0.92, 0.013, "MAT-brass",
                major_segs=44, minor_segs=10, start_rad=0.06, end_rad=math.pi - 0.06, rot=(math.pi / 2, 0, 0))
    # Radial golden-ratio calibration tick struts between outer & inner arch
    for i in range(15):
        ang = 0.12 + (math.pi - 0.24) * (i / 14.0)
        p0 = Vector((0.92 * math.cos(ang), arch_y, arch_spring_z + 0.92 * math.sin(ang)))
        p1 = Vector((arch_r * math.cos(ang), arch_y, arch_spring_z + arch_r * math.sin(ang)))
        b.cyl(f"arch_tick_{i}", p0, p1, 0.007, 0.007, "MAT-bronze-dark", segs=10, bevel=0.001)
    # Overhead horizontal vernier calibration rail CONNECTED DIRECTLY into left & right arch curves!
    rail_z = 2.48
    dz = rail_z - arch_spring_z
    rail_half_w = math.sqrt(max(0.1, arch_r * arch_r - dz * dz))
    b.box("vernier_rail", (0.0, arch_y, rail_z), (rail_half_w * 2.0 + 0.02, 0.056, 0.036), "MAT-brass", bevel=0.005, segs=1)
    b.box("vernier_glow", (0.0, arch_y, rail_z - 0.024), (rail_half_w * 1.75, 0.022, 0.012), "MAT-warm-glow", bevel=0.002, segs=1)
    for sx in (-rail_half_w, rail_half_w):
        b.cyl(f"rail_clamp_{sx:.2f}", (sx, arch_y - 0.038, rail_z), (sx, arch_y + 0.038, rail_z),
              0.038, 0.038, "MAT-bronze-dark", segs=16, bevel=0.003)
    # Hanging brass proofreading loupe anchored solidly to vernier rail
    b.cyl("loupe_stem", (0.20, arch_y, rail_z), (0.20, 0.14, 2.34), 0.011, 0.009, "MAT-brass", segs=12, bevel=0.001)
    b.cyl("loupe_ring", (0.20, 0.15, 2.35), (0.20, 0.08, 2.29), 0.120, 0.120, "MAT-gold-champagne",
          segs=32, bevel=0.004, hollow_r1=0.098, hollow_r2=0.098)
    b.cyl("loupe_glass", (0.20, 0.13, 2.33), (0.20, 0.10, 2.31), 0.096, 0.096, "MAT-glass-tint", segs=28, bevel=0.002)

    # 8. Sculpted Golden-Ratio Brass Proportional Divider Calipers poised on right desk edge
    cal_M = desk_M @ Matrix.Translation(Vector((0.88, -0.34, 0.068))) @ Euler((0, 0, 0.42), 'XYZ').to_matrix().to_4x4()
    b.box("cal_arm_a", (0.0, 0.0, 0.0), (0.026, 0.56, 0.012), "MAT-gold-champagne", bevel=0.003, segs=1, rot=(0, 0, 0.24), mat_xform=cal_M)
    b.box("cal_arm_b", (0.0, 0.0, 0.014), (0.026, 0.56, 0.012), "MAT-gold-champagne", bevel=0.003, segs=1, rot=(0, 0, -0.24), mat_xform=cal_M)
    b.box("cal_arm_c", (0.05, -0.06, 0.026), (0.022, 0.36, 0.010), "MAT-brass", bevel=0.002, segs=1, rot=(0, 0, 0.62), mat_xform=cal_M)
    b.cyl("cal_pivot", (0, 0, -0.010), (0, 0, 0.036), 0.024, 0.024, "MAT-bronze-dark", segs=16, bevel=0.003, mat_xform=cal_M)

    info = b.join_ground_and_export("exhibit-paper", target_height=2.55, group_pivots=sheet_pivots)
    s = info["scale"]
    info["anchors"] = {
        "deskCenter": [0.0, round(desk_z0 * s, 4), 0.0],
        "floatingPagesCenter": [0.0, round(1.82 * s, 4), round(-0.28 * s, 4)],
        "archCrown": [0.0, 2.55, round(-arch_y * s, 4)],
    }
    return info


# ===========================================================================
# 2. EXHIBIT-LEDGER (11 月度账本 · Swiss Horology Tourbillon Balance & Bullion)
# ===========================================================================
def build_ledger():
    reset_scene()
    b = Builder("ledger")
    b.set_group("Ledger_Static")

    # 1. Stepped Obsidian & Champagne-Gold Vault Podium (z: 0..0.34)
    b.cyl("plinth_0", (0, 0, 0.0), (0, 0, 0.11), 1.18, 1.14, "MAT-obsidian", segs=16, bevel=0.012, bev_segs=2)
    b.cyl("plinth_ring_0", (0, 0, 0.105), (0, 0, 0.132), 1.15, 1.13, "MAT-gold-champagne", segs=32, bevel=0.004)
    b.cyl("plinth_1", (0, 0, 0.13), (0, 0, 0.24), 1.04, 1.00, "MAT-marble-dark", segs=16, bevel=0.010, bev_segs=2)
    b.cyl("plinth_ring_1", (0, 0, 0.235), (0, 0, 0.262), 1.01, 0.99, "MAT-brass", segs=32, bevel=0.004)
    b.cyl("plinth_2", (0, 0, 0.26), (0, 0, 0.34), 0.90, 0.88, "MAT-obsidian", segs=32, bevel=0.008, bev_segs=2)
    # 12 Monthly Horological Dial Index Bars around podium perimeter
    for m in range(12):
        ang = m * 2.0 * math.pi / 12.0
        r_mid = 0.82
        is_q = (m % 3 == 0)
        b.box(f"month_tick_{m}", (r_mid * math.cos(ang), r_mid * math.sin(ang), 0.346),
              (0.11 if is_q else 0.07, 0.024 if is_q else 0.014, 0.014),
              "MAT-gold-champagne" if is_q else "MAT-brass", bevel=0.002, segs=1, rot=(0, 0, ang))

    # 2. Central Horology Tourbillon Gear Pillar (z: 0.34..2.02)
    # Twin vertical titanium columns offset cleanly behind tourbillon gear plane (y=+0.075) so
    # Ledger_Tourbillon can rotate freely 360 deg around [0, 1.26, 0] with ZERO bridge collision!
    b.cyl("hub_base", (0, 0, 0.34), (0, 0, 0.56), 0.28, 0.21, "MAT-gunmetal", segs=24, bevel=0.008)
    b.cyl("hub_collar_0", (0, 0, 0.54), (0, 0, 0.60), 0.24, 0.24, "MAT-gold-champagne", segs=24, bevel=0.005)
    for sx in (-0.135, 0.135):
        b.cyl(f"bridge_col_{sx}", (sx, 0.075, 0.58), (sx, 0.075, 1.92), 0.032, 0.026, "MAT-titanium", segs=18, bevel=0.003)
        for cz in (0.82, 1.26, 1.68):
            b.cyl(f"bridge_ring_{sx}_{cz}", (sx, 0.075, cz - 0.018), (sx, 0.075, cz + 0.018),
                  0.044, 0.044, "MAT-gold-champagne", segs=16, bevel=0.003)
    # Static outer skeletonized tourbillon frame ring (R=0.38 clears rotating gears cleanly!)
    cage_c = (0.0, 0.0, 1.26)
    b.torus_arc("tourb_outer", cage_c, 0.38, 0.022, "MAT-gold-champagne",
                major_segs=40, minor_segs=12, rot=(math.pi / 2, 0, 0))
    # Rear bridge bar tying outer tourbillon ring to twin columns
    b.box("tourb_rear_bridge", (0, 0.075, 1.26), (0.74, 0.024, 0.048), "MAT-gunmetal", bevel=0.004, segs=1)

    # --- Articulated Node: Ledger_Tourbillon (rotates freely around [0, 1.26, 0]!) ---
    b.set_group("Ledger_Tourbillon")
    b.torus_arc("tourb_inner", (0.0, -0.010, 1.26), 0.28, 0.014, "MAT-titanium",
                major_segs=36, minor_segs=10, rot=(math.pi / 2, 0, 0.35))
    b.gear("gear_main", (0.0, -0.010, 1.26), 0.215, 0.186, 0.030, 24, "MAT-gold-champagne",
           hole_r=0.028, spokes=5, rot=(math.pi / 2, 0, 0))
    b.gear("gear_upper", (0.088, -0.042, 1.465), 0.115, 0.096, 0.024, 16, "MAT-titanium",
           hole_r=0.018, spokes=4, rot=(math.pi / 2, 0, 0.22))
    b.gear("gear_lower", (-0.096, 0.018, 1.035), 0.125, 0.105, 0.026, 18, "MAT-rose-copper",
           hole_r=0.020, spokes=5, rot=(math.pi / 2, 0, 0.4))
    for jname, jpos, jr in [("main", (0, -0.010, 1.26), 0.034), ("up", (0.088, -0.042, 1.465), 0.022), ("lo", (-0.096, 0.018, 1.035), 0.024)]:
        b.cyl(f"ruby_{jname}", (jpos[0], jpos[1] - 0.030, jpos[2]), (jpos[0], jpos[1] + 0.030, jpos[2]),
              jr, jr, "MAT-ruby", segs=16, bevel=0.003)
        b.cyl(f"blued_{jname}", (jpos[0], jpos[1] - 0.038, jpos[2]), (jpos[0], jpos[1] + 0.038, jpos[2]),
              jr * 0.45, jr * 0.45, "MAT-blued-steel", segs=12, bevel=0.001)
    b.box("tourb_front_bridge", (0, -0.056, 1.26), (0.34, 0.018, 0.042), "MAT-gunmetal", bevel=0.003, segs=1)

    # 3. Fulcrum & Vernier Arc (Static) + Articulated Balance Beam & Pans!
    b.set_group("Ledger_Static")
    b.box("fulcrum_block", (0, 0.02, 1.94), (0.32, 0.18, 0.12), "MAT-gunmetal", bevel=0.008)
    b.cyl("fulcrum_jewel", (0, -0.085, 1.98), (0, 0.085, 1.98), 0.042, 0.042, "MAT-ruby", segs=18, bevel=0.004)
    b.torus_arc("vernier_arc", (0, 0, 1.98), 0.36, 0.012, "MAT-gold-champagne",
                major_segs=24, minor_segs=10, start_rad=math.pi * 0.32, end_rad=math.pi * 0.68, rot=(math.pi / 2, 0, 0))
    for ang in (math.pi * 0.33, math.pi * 0.67):
        p_arc = Vector((0.36 * math.cos(ang), 0.0, 1.98 + 0.36 * math.sin(ang)))
        p_base = Vector((0.12 * (1 if math.cos(ang) > 0 else -1), 0.0, 1.99))
        b.cyl(f"vernier_strut_{ang:.2f}", p_base, p_arc, 0.008, 0.007, "MAT-brass", segs=8, bevel=0.001)

    # --- Articulated Node: Ledger_BalanceBeam (level rest pose, pivot strictly at [0, 0, 1.98]) ---
    b.set_group("Ledger_BalanceBeam")
    beam_M = Matrix.Translation(Vector((0.0, 0.0, 1.98)))
    b.box("beam_main", (0, 0, 0), (1.58, 0.072, 0.068), "MAT-gold-champagne", bevel=0.010, segs=2, mat_xform=beam_M)
    b.box("beam_rib_top", (0, 0, 0.042), (1.28, 0.034, 0.024), "MAT-titanium", bevel=0.004, segs=1, mat_xform=beam_M)
    b.box("beam_rib_bot", (0, 0, -0.042), (1.16, 0.034, 0.024), "MAT-brass", bevel=0.004, segs=1, mat_xform=beam_M)
    b.cyl("pointer_needle", (0, 0, 0.04), (0, 0, 0.34), 0.016, 0.004, "MAT-blued-steel", segs=10, bevel=0.001, mat_xform=beam_M)
    for side in (-1, 1):
        anchor_world = beam_M @ Vector((side * 0.76, 0.0, -0.02))
        b.cyl(f"stirrup_cap_{side}", anchor_world + Vector((0, 0, 0.06)), anchor_world - Vector((0, 0, 0.05)),
              0.032, 0.024, "MAT-gold-champagne", segs=16, bevel=0.004)

    # --- Articulated Nodes: Ledger_Pan_L & Ledger_Pan_R (pivots at each stirrup hook [±0.76, 0, 1.96]) ---
    for side, pan_group in ((-1, "Ledger_Pan_L"), (1, "Ledger_Pan_R")):
        b.set_group(pan_group)
        anchor_world = beam_M @ Vector((side * 0.76, 0.0, -0.02))
        pan_z = anchor_world.z - 0.56
        for k in range(3):
            ang = k * 2.0 * math.pi / 3.0 + (math.pi / 6.0)
            p_top = anchor_world + Vector((0, 0, -0.03))
            p_bot = Vector((anchor_world.x + 0.22 * math.cos(ang), anchor_world.y + 0.22 * math.sin(ang), pan_z + 0.015))
            b.cyl(f"rod_{side}_{k}", p_top, p_bot, 0.007, 0.007, "MAT-brass", segs=8, bevel=0.001)
        b.cyl(f"pan_dish_{side}", (anchor_world.x, anchor_world.y, pan_z - 0.028),
              (anchor_world.x, anchor_world.y, pan_z + 0.018),
              0.16, 0.25, "MAT-titanium", segs=28, bevel=0.005)
        b.cyl(f"pan_rim_{side}", (anchor_world.x, anchor_world.y, pan_z + 0.008),
              (anchor_world.x, anchor_world.y, pan_z + 0.026),
              0.255, 0.255, "MAT-gold-champagne", segs=28, bevel=0.003, hollow_r1=0.232, hollow_r2=0.232)
        if side == -1:
            for ix, (ox, oy, oz) in enumerate([(-0.055, -0.03, 0.034), (0.055, -0.03, 0.034), (0.0, 0.02, 0.080)]):
                b.box(f"ingot_{ix}", (anchor_world.x + ox, anchor_world.y + oy, pan_z + oz),
                      (0.095, 0.165, 0.044), "MAT-gold-champagne", bevel=0.008, segs=2, rot=(0, 0, 0.15 * (ix - 1)))
        else:
            for wx, (ox, oy, wr, wh) in enumerate([(-0.06, -0.02, 0.052, 0.105), (0.06, 0.03, 0.042, 0.082), (0.01, -0.07, 0.032, 0.062)]):
                b.cyl(f"wt_body_{wx}", (anchor_world.x + ox, anchor_world.y + oy, pan_z + 0.018),
                      (anchor_world.x + ox, anchor_world.y + oy, pan_z + 0.018 + wh),
                      wr, wr * 0.90, "MAT-brass", segs=18, bevel=0.004)
                b.cyl(f"wt_knob_{wx}", (anchor_world.x + ox, anchor_world.y + oy, pan_z + 0.018 + wh),
                      (anchor_world.x + ox, anchor_world.y + oy, pan_z + 0.042 + wh),
                      wr * 0.35, wr * 0.52, "MAT-gold-champagne", segs=14, bevel=0.003)

    # 4. Three Articulated Bullion Coin Column Clusters (BOTTOM_CENTER pivots on podium y=0.340!)
    # Ledger_Coins_Food (Gold 44%), Ledger_Coins_Other (Copper 33%), Ledger_Coins_Transit (Silver 23%)
    coin_clusters = [
        ("Ledger_Coins_Food",    "gold_a",   (-0.54, -0.44), 14, 0.118, 0.040, "MAT-gold-champagne", 1),
        ("Ledger_Coins_Food",    "gold_b",   (-0.34, -0.58), 10, 0.105, 0.038, "MAT-gold-champagne", 2),
        ("Ledger_Coins_Food",    "gold_c",   (-0.68, -0.22), 7,  0.098, 0.036, "MAT-gold-champagne", 3),
        ("Ledger_Coins_Transit", "silver_a", (0.54, -0.42),  11, 0.114, 0.040, "MAT-titanium", 4),
        ("Ledger_Coins_Transit", "silver_b", (0.34, -0.58),  8,  0.102, 0.038, "MAT-titanium", 5),
        ("Ledger_Coins_Transit", "silver_c", (0.68, -0.18),  5,  0.095, 0.036, "MAT-titanium", 6),
        ("Ledger_Coins_Other",   "copper_a", (-0.36, 0.54),  10, 0.110, 0.040, "MAT-rose-copper", 7),
        ("Ledger_Coins_Other",   "copper_b", (0.04, 0.62),   12, 0.116, 0.040, "MAT-rose-copper", 8),
        ("Ledger_Coins_Other",   "copper_c", (0.40, 0.50),   7,  0.100, 0.038, "MAT-rose-copper", 9),
    ]
    for grp, cname, xy, cnt, rad, ch, mat, seed in coin_clusters:
        b.set_group(grp)
        b.reeded_coin_stack(f"coins_{cname}", xy, 0.340, cnt, rad, ch, mat, reed_count=16, jitter_seed=seed)

    # 5. Open Dual-Meridian Protective Induction Frame (Static, peaks strictly at z=2.55 so scale=1.000!)
    b.set_group("Ledger_Static")
    b.torus_arc("guard_arch_x", (0, 0, 1.37), 1.14, 0.022, "MAT-bronze-dark",
                major_segs=44, minor_segs=12, start_rad=-0.22, end_rad=math.pi + 0.22, rot=(math.pi / 2, 0, 0))
    b.torus_arc("guard_arch_y", (0, 0, 1.37), 1.14, 0.018, "MAT-gold-champagne",
                major_segs=44, minor_segs=12, start_rad=-0.22, end_rad=math.pi + 0.22, rot=(math.pi / 2, 0, math.pi / 2))
    b.torus_arc("guard_equator", (0, 0, 1.18), 1.13, 0.016, "MAT-brass", major_segs=56, minor_segs=10)
    for k in range(4):
        ang = k * math.pi * 0.5
        px, py = 1.13 * math.cos(ang), 1.13 * math.sin(ang)
        b.cyl(f"pylon_{k}", (px, py, 0.12), (px, py, 1.24), 0.036, 0.026, "MAT-gunmetal", segs=14, bevel=0.004)
        b.cyl(f"pylon_cap_{k}", (px, py, 1.15), (px, py, 1.22), 0.044, 0.044, "MAT-gold-champagne", segs=14, bevel=0.003)
        b.box(f"pylon_glow_{k}", (px * 0.96, py * 0.96, 1.18), (0.022, 0.022, 0.080),
              "MAT-warm-glow" if k % 2 == 0 else "MAT-tech-emerald", bevel=0.003, segs=1, rot=(0, 0, ang))
    b.cyl("crown_collar", (0, 0, 2.48), (0, 0, 2.53), 0.085, 0.055, "MAT-gold-champagne", segs=24, bevel=0.005)
    b.cyl("crown_gem", (0, 0, 2.52), (0, 0, 2.55), 0.036, 0.014, "MAT-warm-glow", segs=16, bevel=0.002)

    ledger_pivots = {
        "Ledger_Static": None,
        "Ledger_BalanceBeam": (0.0, 0.0, 1.98),
        "Ledger_Pan_L": (-0.76, 0.0, 1.96),
        "Ledger_Pan_R": (0.76, 0.0, 1.96),
        "Ledger_Tourbillon": (0.0, -0.010, 1.26),
        "Ledger_Coins_Food": "BOTTOM_CENTER",
        "Ledger_Coins_Transit": "BOTTOM_CENTER",
        "Ledger_Coins_Other": "BOTTOM_CENTER",
    }
    info = b.join_ground_and_export("exhibit-ledger", target_height=2.55, group_pivots=ledger_pivots)
    info["anchors"] = {
        "tourbillonCenter": info["nodes"]["Ledger_Tourbillon"],
        "balancePivot": info["nodes"]["Ledger_BalanceBeam"],
        "leftPanHook": info["nodes"]["Ledger_Pan_L"],
        "rightPanHook": info["nodes"]["Ledger_Pan_R"],
        "coinsFoodBase": info["nodes"]["Ledger_Coins_Food"],
        "coinsTransitBase": info["nodes"]["Ledger_Coins_Transit"],
        "coinsOtherBase": info["nodes"]["Ledger_Coins_Other"],
    }
    return info


# ===========================================================================
# 3. EXHIBIT-ESSAY (13 水与陆地 · Zen Contoured Island & Architectural Lighthouse)
# ===========================================================================
def build_essay():
    reset_scene()
    b = Builder("essay")

    # 1. Monumental Chamfered 24-Sided Basalt Architectural Water Basin (D=3.10m, z: 0..0.46)
    # Recessed shadow plinth (z: 0..0.10)
    b.cyl("basin_foot", (0, 0, 0.0), (0, 0, 0.10), 1.44, 1.48, "MAT-obsidian", segs=24, bevel=0.010, bev_segs=2)
    # Main basalt stone basin wall (hollow ring, outer R=1.55, inner R=1.37, z=0.09..0.46)
    b.cyl("basin_wall", (0, 0, 0.09), (0, 0, 0.46), 1.55, 1.55, "MAT-basalt",
          segs=24, bevel=0.014, bev_segs=2, hollow_r1=1.37, hollow_r2=1.37)
    # Recessed hairline bronze water-level coping inlay along top rim
    b.cyl("basin_bronze_inlay", (0, 0, 0.456), (0, 0, 0.468), 1.475, 1.475, "MAT-brass",
          segs=24, bevel=0.002, hollow_r1=1.445, hollow_r2=1.445)
    # Submerged wet-basalt stepped seabed floor (z: 0.09..0.22)
    b.cyl("basin_floor", (0, 0, 0.09), (0, 0, 0.17), 1.40, 1.40, "MAT-basalt-wet", segs=40, bevel=0.006)
    b.cyl("seabed_step_1", (-0.12, 0.14, 0.16), (-0.12, 0.14, 0.22), 1.06, 1.02, "MAT-basalt-wet", segs=36, bevel=0.008)
    # 4 cardinal bronze overflow weir plates & Zen depth gauge notches
    for k in range(4):
        ang = k * math.pi * 0.5
        rx, ry = 1.46 * math.cos(ang), 1.46 * math.sin(ang)
        b.box(f"weir_plate_{k}", (rx, ry, 0.455), (0.19, 0.14, 0.026), "MAT-bronze-dark", bevel=0.004, segs=1, rot=(0, 0, ang))
        b.box(f"weir_slot_{k}", (1.37 * math.cos(ang), 1.37 * math.sin(ang), 0.36), (0.028, 0.08, 0.16), "MAT-brass", bevel=0.003, segs=1, rot=(0, 0, ang))

    # 2. Organically Sculpted Layered Topographic Contour Reef Island (z: 0.20..1.04)
    # Main island center at (-0.16, +0.20) in Blender (back-left in glTF) so pier & open water breathe in front!
    def organic_contour(cx, cy, rx, ry, n_pts, seed, amp1=0.14, amp2=0.07):
        pts = []
        for i in range(n_pts):
            ang = i * 2.0 * math.pi / n_pts
            wobble = (1.0
                      + amp1 * math.sin(2.0 * ang + seed)
                      + amp2 * math.cos(3.0 * ang - seed * 1.7)
                      + 0.04 * math.sin(5.0 * ang + seed * 0.6))
            pts.append((cx + rx * wobble * math.cos(ang), cy + ry * wobble * math.sin(ang)))
        return pts

    strata = [
        # (cx, cy, rx, ry, z0, z1, mat, seed)
        (-0.14, 0.18, 0.94, 0.84, 0.18, 0.30, "MAT-basalt-wet", 0.4),
        (-0.16, 0.20, 0.84, 0.74, 0.29, 0.40, "MAT-basalt-wet", 0.65),
        (-0.17, 0.21, 0.74, 0.65, 0.39, 0.50, "MAT-basalt", 0.9),
        (-0.18, 0.22, 0.65, 0.57, 0.49, 0.60, "MAT-basalt", 1.15),
        (-0.19, 0.23, 0.56, 0.50, 0.59, 0.70, "MAT-slate", 1.35),
        (-0.19, 0.24, 0.48, 0.43, 0.69, 0.79, "MAT-limestone", 1.55),
        (-0.20, 0.24, 0.41, 0.37, 0.78, 0.88, "MAT-limestone", 1.75),
        (-0.20, 0.24, 0.34, 0.32, 0.87, 0.96, "MAT-moss-stone", 1.95),
    ]
    for idx, (cx, cy, rx, ry, z0, z1, mat, seed) in enumerate(strata):
        pts = organic_contour(cx, cy, rx, ry, 56, seed)
        b.prism_poly(f"island_stratum_{idx}", pts, z0, z1, mat, bevel=0.016, segs=2)

    # Secondary Zen Tidal Skerry Islet on front-right (x=+0.68, y=-0.42 in Blender -> front-right in glTF)
    for idx, (rx, ry, z0, z1, mat, sd) in enumerate([
        (0.36, 0.28, 0.16, 0.30, "MAT-basalt-wet", 2.3),
        (0.28, 0.21, 0.29, 0.41, "MAT-basalt", 2.5),
        (0.19, 0.15, 0.40, 0.50, "MAT-limestone", 2.7),
    ]):
        pts = organic_contour(0.66, -0.44, rx, ry, 36, sd, amp1=0.16, amp2=0.08)
        b.prism_poly(f"skerry_{idx}", pts, z0, z1, mat, bevel=0.014, segs=2)
    # Miniature Zen bronze coastal lantern perched atop the tidal skerry islet!
    b.cyl("skerry_lan_base", (0.66, -0.44, 0.49), (0.66, -0.44, 0.55), 0.068, 0.050, "MAT-basalt", segs=12, bevel=0.004)
    b.cyl("skerry_lan_post", (0.66, -0.44, 0.54), (0.66, -0.44, 0.67), 0.024, 0.022, "MAT-bronze-dark", segs=12, bevel=0.002)
    b.cyl("skerry_lan_glow", (0.66, -0.44, 0.67), (0.66, -0.44, 0.74), 0.036, 0.036, "MAT-warm-glow", segs=12, bevel=0.002)
    b.cyl("skerry_lan_roof", (0.66, -0.44, 0.735), (0.66, -0.44, 0.79), 0.082, 0.012, "MAT-bronze-dark", segs=6, bevel=0.004)

    # Natural coastal rock boulders tucked around shoreline
    for idx, (bx, by, bz, br, bmat) in enumerate([
        (-0.84, -0.18, 0.30, 0.13, "MAT-basalt"),
        (-0.72, -0.34, 0.28, 0.09, "MAT-basalt-wet"),
        (0.46, 0.56, 0.31, 0.12, "MAT-basalt"),
        (0.56, -0.18, 0.26, 0.08, "MAT-basalt-wet"),
        (-0.48, 0.78, 0.29, 0.10, "MAT-basalt"),
        (0.86, -0.30, 0.26, 0.085, "MAT-basalt"),
    ]):
        bm_r = bmesh.new()
        bmesh.ops.create_icosphere(bm_r, subdivisions=3, radius=br)
        for v in bm_r.verts:
            v.co.z *= 0.62
            v.co.x *= 1.15 + 0.15 * math.sin(v.co.y * 12.0 + idx)
            v.co += Vector((bx, by, bz))
        b._finish_bm(bm_r, f"boulder_{idx}", bmat, sharp_deg=60.0, weighted=False)

    # 3. Warm Teak Wooden Pier, Pilings & Winding Ascent Steps (z: 0.17..0.96)
    pier_x = -0.14
    pier_z = 0.425
    for dx in (-0.11, 0.11):
        b.box(f"pier_stringer_{dx}", (pier_x + dx, -0.86, pier_z - 0.025), (0.036, 0.86, 0.042), "MAT-walnut", bevel=0.004, segs=1)
    for py in (-0.52, -0.72, -0.92, -1.12, -1.26):
        for dx in (-0.135, 0.135):
            top_z = pier_z + (0.095 if py < -1.20 else 0.055)
            b.cyl(f"piling_{py:.2f}_{dx:.2f}", (pier_x + dx, py, 0.16), (pier_x + dx, py, top_z),
                  0.026, 0.024, "MAT-walnut", segs=16, bevel=0.003)
            b.cyl(f"piling_cap_{py:.2f}_{dx:.2f}", (pier_x + dx, py, top_z - 0.005), (pier_x + dx, py, top_z + 0.014),
                  0.028, 0.024, "MAT-brass", segs=16, bevel=0.002)
    for i in range(13):
        py = -0.46 - i * 0.066
        b.box(f"plank_{i}", (pier_x, py, pier_z + 0.010), (0.31, 0.052, 0.022), "MAT-teak", bevel=0.003, segs=1)

    # Winding stepped stone/wood staircase embedded solidly into the contour terraces!
    steps = [
        (-0.14, -0.37, 0.48, 0.0),
        (-0.08, -0.27, 0.55, -0.22),
        (0.01, -0.17, 0.63, -0.52),
        (0.08, -0.05, 0.71, -0.95),
        (0.09, 0.07, 0.79, -1.35),
        (0.04, 0.17, 0.87, -1.75),
        (-0.05, 0.22, 0.94, -2.10),
    ]
    for i, (sx, sy, sz, srot) in enumerate(steps):
        b.box(f"step_{i}", (sx, sy, sz - 0.025), (0.22, 0.15, 0.085), "MAT-teak", bevel=0.004, segs=1, rot=(0, 0, srot))

    # 4. High-Detail Red-and-White Architectural Lighthouse (center=(-0.20, 0.24), z: 0.94..2.45)
    # STRICTLY NO OPAQUE CYLINDER OR SOLID BEAM! Open lantern mullions + translucent crystal Fresnel lens!
    lx, ly = -0.20, 0.24
    # Circular masonry terrace parapet & curb
    b.cyl("lh_terrace", (lx, ly, 0.93), (lx, ly, 1.00), 0.31, 0.29, "MAT-limestone", segs=24, bevel=0.008)
    b.cyl("lh_plinth_ring", (lx, ly, 0.99), (lx, ly, 1.04), 0.25, 0.23, "MAT-basalt", segs=24, bevel=0.006)

    # 5 alternating crisp architectural red & ivory-white tapered tower bands (z: 1.03..2.00)
    bands = [
        (1.03, 1.22, 0.218, 0.205, "MAT-lighthouse-white"),
        (1.22, 1.42, 0.205, 0.192, "MAT-lighthouse-red"),
        (1.42, 1.62, 0.192, 0.179, "MAT-lighthouse-white"),
        (1.62, 1.81, 0.179, 0.166, "MAT-lighthouse-red"),
        (1.81, 2.00, 0.166, 0.153, "MAT-lighthouse-white"),
    ]
    for idx, (z0, z1, r0, r1, mat) in enumerate(bands):
        b.cyl(f"lh_band_{idx}", (lx, ly, z0), (lx, ly, z1), r0, r1, mat, segs=32, bevel=0.004, bev_segs=1)
        if idx > 0:
            # Subtle recessed bronze architectural masonry joint trim ring
            b.cyl(f"lh_joint_{idx}", (lx, ly, z0 - 0.006), (lx, ly, z0 + 0.006),
                  r0 + 0.004, r0 + 0.004, "MAT-bronze-dark", segs=32, bevel=0.001)

    # Arched bronze doorway at lighthouse base (facing front-right toward steps)
    door_ang = -0.55
    dm = Matrix.Translation(Vector((lx, ly, 1.13))) @ Euler((0, 0, door_ang), 'XYZ').to_matrix().to_4x4()
    b.box("lh_door_frame", (0, -0.205, 0), (0.115, 0.045, 0.195), "MAT-bronze-dark", bevel=0.005, segs=1, mat_xform=dm)
    b.box("lh_door_leaf", (0, -0.214, -0.004), (0.082, 0.024, 0.168), "MAT-walnut", bevel=0.003, segs=1, mat_xform=dm)
    # 3 staggered recessed porthole windows with brass bezels & warm cabin glow
    for idx, (wz, wang) in enumerate([(1.32, 0.15), (1.53, -0.75), (1.72, 0.45)]):
        t_h = (wz - 1.03) / 0.97
        wr = 0.218 * (1.0 - t_h) + 0.153 * t_h
        wm = Matrix.Translation(Vector((lx, ly, wz))) @ Euler((0, 0, wang), 'XYZ').to_matrix().to_4x4()
        b.cyl(f"lh_win_bezel_{idx}", (0, -wr + 0.015, 0), (0, -wr - 0.018, 0),
              0.040, 0.038, "MAT-brass", segs=16, bevel=0.003, hollow_r1=0.028, hollow_r2=0.026, mat_xform=wm)
        b.cyl(f"lh_win_glow_{idx}", (0, -wr + 0.005, 0), (0, -wr - 0.006, 0),
              0.027, 0.027, "MAT-warm-glow", segs=14, bevel=0.001, mat_xform=wm)

    # Cantilevered Gallery Deck (z=2.00..2.05) + 12 Corbel Brackets + Open Wrought-Iron Railing!
    b.cyl("lh_gallery_slab", (lx, ly, 2.00), (lx, ly, 2.048), 0.228, 0.236, "MAT-basalt", segs=32, bevel=0.006)
    b.cyl("lh_gallery_lip", (lx, ly, 2.042), (lx, ly, 2.058), 0.240, 0.240, "MAT-brass", segs=32, bevel=0.003,
          hollow_r1=0.224, hollow_r2=0.224)
    for k in range(12):
        ang = k * 2.0 * math.pi / 12.0
        ca, sa = math.cos(ang), math.sin(ang)
        # Sculpted under-gallery corbel bracket
        b.box(f"corbel_{k}", (lx + 0.185 * ca, ly + 0.185 * sa, 1.975),
              (0.075, 0.020, 0.062), "MAT-bronze-dark", bevel=0.003, segs=1, rot=(0, 0, ang))
        # Open railing vertical baluster post
        b.cyl(f"baluster_{k}", (lx + 0.222 * ca, ly + 0.222 * sa, 2.048),
              (lx + 0.222 * ca, ly + 0.222 * sa, 2.165), 0.007, 0.007, "MAT-bronze-dark", segs=8, bevel=0.001)
    # Twin horizontal circular gallery handrails
    b.torus_arc("rail_top", (lx, ly, 2.165), 0.222, 0.009, "MAT-brass", major_segs=36, minor_segs=8)
    b.torus_arc("rail_mid", (lx, ly, 2.108), 0.222, 0.006, "MAT-bronze-dark", major_segs=36, minor_segs=8)

    # Open Lantern Room (z: 2.048..2.29): bronze base drum + 8 slim mullions + glowing Fresnel prism core!
    b.cyl("lantern_base", (lx, ly, 2.048), (lx, ly, 2.105), 0.148, 0.148, "MAT-lighthouse-red", segs=24, bevel=0.004)
    for k in range(8):
        ang = k * 2.0 * math.pi / 8.0
        mx, my = lx + 0.138 * math.cos(ang), ly + 0.138 * math.sin(ang)
        b.cyl(f"mullion_{k}", (mx, my, 2.102), (mx, my, 2.288), 0.008, 0.008, "MAT-bronze-dark", segs=8, bevel=0.001)
    # Stacked glowing crystal Fresnel lens rings inside open lantern room
    b.cyl("fresnel_pedestal", (lx, ly, 2.102), (lx, ly, 2.145), 0.075, 0.062, "MAT-brass", segs=18, bevel=0.003)
    b.cyl("fresnel_core", (lx, ly, 2.145), (lx, ly, 2.255), 0.068, 0.068, "MAT-beacon-glow", segs=20, bevel=0.004)
    for fz in (2.165, 2.200, 2.235):
        b.torus_arc(f"fresnel_ring_{fz:.3f}", (lx, ly, fz), 0.082, 0.011, "MAT-gold-champagne", major_segs=24, minor_segs=8)
    # Lantern cornice & ribbed brushed-brass cupola dome + lightning spire finial (z: 2.28..2.45)
    b.cyl("lantern_cornice", (lx, ly, 2.280), (lx, ly, 2.308), 0.168, 0.156, "MAT-bronze-dark", segs=24, bevel=0.004)
    # Sculpted domed cupola
    bm_d = bmesh.new()
    n_u, n_v = 24, 8
    d_rings = []
    for iv in range(n_v + 1):
        t = iv / n_v
        ang = t * (math.pi * 0.5)
        r = 0.146 * math.cos(ang)
        z = 2.306 + 0.102 * math.sin(ang)
        if iv == n_v:
            top_v = bm_d.verts.new((lx, ly, z))
        else:
            d_rings.append([bm_d.verts.new((lx + r * math.cos(iu * 2 * math.pi / n_u),
                                            ly + r * math.sin(iu * 2 * math.pi / n_u), z)) for iu in range(n_u)])
    for iv in range(len(d_rings) - 1):
        for iu in range(n_u):
            niu = (iu + 1) % n_u
            bm_d.faces.new((d_rings[iv][iu], d_rings[iv][niu], d_rings[iv + 1][niu], d_rings[iv + 1][iu]))
    for iu in range(n_u):
        niu = (iu + 1) % n_u
        bm_d.faces.new((d_rings[-1][iu], d_rings[-1][niu], top_v))
    b._finish_bm(bm_d, "cupola_dome", "MAT-brass", sharp_deg=60.0, weighted=False)
    # Ventilation sphere & lightning finial spire peaking at 2.45
    bm_sp = bmesh.new()
    bmesh.ops.create_uvsphere(bm_sp, u_segments=16, v_segments=10, radius=0.024)
    bmesh.ops.transform(bm_sp, matrix=Matrix.Translation((lx, ly, 2.416)), verts=bm_sp.verts)
    b._finish_bm(bm_sp, "cupola_ball", "MAT-gold-champagne", sharp_deg=60.0, weighted=False)
    b.cyl("cupola_spire", (lx, ly, 2.432), (lx, ly, 2.485), 0.008, 0.002, "MAT-gold-champagne", segs=10, bevel=0.001)

    info = b.join_ground_and_export("exhibit-essay", target_height=2.45)
    # Compute exact glTF anchor coords after uniform scaling (2.45 / 2.485 = ~0.9859)
    s = 2.45 / 2.485
    info["anchors"] = {
        "waterSurfaceY": round(0.35 * s, 4),
        "basinInnerRadius": round(1.36 * s, 4),
        "beaconCenter": [round(lx * s, 4), round(2.20 * s, 4), round(-ly * s, 4)],
        "pierTip": [round(pier_x * s, 4), round(pier_z * s, 4), round(1.26 * s, 4)],
    }
    return info


# ===========================================================================
# 4. EXHIBIT-HOMEPAGE (14 建站手记 · Five-Story Website Universe Slice Tower)
# ===========================================================================
def build_homepage():
    reset_scene()
    b = Builder("homepage")
    b.set_group("Homepage_Static")

    # 1. Monumental Marble & Champagne-Gold Stepped Plinth (Static, z: 0..0.32)
    b.box("plinth_0", (0, 0, 0.055), (2.94, 2.34, 0.11), "MAT-marble-dark", bevel=0.012, segs=2)
    b.box("plinth_trim_0", (0, 0, 0.118), (2.84, 2.24, 0.022), "MAT-gold-champagne", bevel=0.004, segs=1)
    b.box("plinth_1", (0, 0, 0.175), (2.74, 2.14, 0.10), "MAT-marble-ivory", bevel=0.010, segs=2)
    b.box("plinth_trim_1", (0, 0, 0.232), (2.64, 2.04, 0.020), "MAT-brass", bevel=0.004, segs=1)
    b.box("plinth_2", (0, 0, 0.280), (2.56, 1.96, 0.080), "MAT-obsidian", bevel=0.008, segs=2)
    # Grand front architectural approach steps (facing -Y in Blender = +Z front in glTF!)
    for i in range(4):
        sy = -1.20 + i * 0.085
        sz = 0.04 + i * 0.072
        b.box(f"front_step_{i}", (0, sy, sz), (1.16 - i * 0.04, 0.12, 0.068), "MAT-marble-ivory", bevel=0.005, segs=1)
        b.box(f"front_step_nosing_{i}", (0, sy - 0.056, sz + 0.026), (1.16 - i * 0.04, 0.014, 0.014), "MAT-gold-champagne", bevel=0.002, segs=1)

    # 2. Four Slender Brushed-Gold Structural Corner Guide Columns + Rear Data-Spine Core (Static)
    col_xy = [(-1.14, -0.84), (1.14, -0.84), (-1.14, 0.84), (1.14, 0.84)]
    floor_zs = [0.32, 0.82, 1.32, 1.82, 2.32]  # 5 distinct articulated architectural slices!
    for idx, (cx, cy) in enumerate(col_xy):
        b.cyl(f"col_{idx}", (cx, cy, 0.30), (cx, cy, 2.66), 0.048, 0.042, "MAT-gold-champagne", segs=16, bevel=0.004)
        b.cyl(f"col_shoe_{idx}", (cx, cy, 0.29), (cx, cy, 0.40), 0.086, 0.068, "MAT-bronze-dark", segs=16, bevel=0.005)
        b.cyl(f"col_finial_{idx}", (cx, cy, 2.65), (cx, cy, 2.75), 0.056, 0.018, "MAT-gold-champagne", segs=16, bevel=0.003)
    # Rear central architectural service/data spine connecting all 5 floors
    b.box("core_spine", (0, 0.72, 1.48), (0.44, 0.16, 2.28), "MAT-gunmetal", bevel=0.008)
    for sx, cmat in [(-0.11, "MAT-tech-cyan"), (0.0, "MAT-warm-glow"), (0.11, "MAT-tech-cyan")]:
        b.box(f"core_conduit_{sx}", (sx, 0.635, 1.48), (0.020, 0.018, 2.12), cmat, bevel=0.002, segs=1)

    # Helper to create each floor's architectural cantilevered deck slab + sliding brass column collars!
    def add_floor_slab(idx, z, w, d, top_mat):
        b.set_group(f"Homepage_Tier_{idx}")
        b.box(f"slab_base_{idx}", (0, 0, z), (w, d, 0.056), "MAT-marble-ivory", bevel=0.008, segs=2)
        b.box(f"slab_fascia_{idx}", (0, -d * 0.502, z), (w + 0.02, 0.020, 0.044), "MAT-gold-champagne", bevel=0.003, segs=1)
        b.box(f"slab_inlay_{idx}", (0, -0.02, z + 0.030), (w - 0.24, d - 0.24, 0.010), top_mat, bevel=0.002, segs=1)
        for sx in (-1, 1):
            b.box(f"slab_beam_{idx}_{sx}", (sx * 1.14, 0, z - 0.026), (0.044, 1.70, 0.034), "MAT-bronze-dark", bevel=0.003, segs=1)
        if idx > 1:
            for c_i, (cx, cy) in enumerate(col_xy):
                b.cyl(f"tier_collar_{idx}_{c_i}", (cx, cy, z - 0.04), (cx, cy, z + 0.04),
                      0.072, 0.072, "MAT-brass", segs=16, bevel=0.004)

    # ---- FLOOR 1: Server Room & Infrastructure Layer (z=0.32..0.80) ----
    add_floor_slab(1, 0.32, 2.46, 1.84, "MAT-obsidian")
    # 6 miniature server rack cabinets in symmetrical hot/cold aisle rows
    for row_x in (-0.72, -0.34, 0.34, 0.72):
        for row_y in (-0.28, 0.20):
            if abs(row_x) < 0.5 and row_y < 0:
                continue  # 6 racks leaving clear front center gateway aisle!
            b.box(f"rack_{row_x:.2f}_{row_y:.2f}", (row_x, row_y, 0.55), (0.24, 0.32, 0.38), "MAT-gunmetal", bevel=0.005, segs=1)
            b.box(f"rack_frame_{row_x:.2f}_{row_y:.2f}", (row_x, row_y - 0.162, 0.55), (0.20, 0.012, 0.34), "MAT-obsidian", bevel=0.002, segs=1)
            for bl in range(4):
                bz = 0.42 + bl * 0.082
                b.box(f"blade_{row_x:.2f}_{row_y:.2f}_{bl}", (row_x, row_y - 0.168, bz), (0.17, 0.010, 0.042), "MAT-titanium", bevel=0.002, segs=1)
                b.box(f"led_{row_x:.2f}_{row_y:.2f}_{bl}", (row_x + 0.062, row_y - 0.174, bz), (0.022, 0.006, 0.010),
                      "MAT-tech-emerald" if bl % 2 == 0 else "MAT-tech-cyan", bevel=0.001, segs=1)
    # Central aisle glass/metal server console terminal & overhead cable tray
    b.box("srv_console", (0.0, -0.18, 0.48), (0.34, 0.20, 0.26), "MAT-slate", bevel=0.005, segs=1)
    b.box("srv_screen", (0.0, -0.22, 0.63), (0.26, 0.020, 0.12), "MAT-tech-cyan", bevel=0.002, segs=1, rot=(-0.45, 0, 0))
    b.box("cable_tray", (0.0, -0.04, 0.74), (1.76, 0.16, 0.018), "MAT-brass", bevel=0.002, segs=1)

    # ---- FLOOR 2: Study & Notes Layer (书房手记层, z=0.82..1.30) ----
    add_floor_slab(2, 0.82, 2.38, 1.78, "MAT-walnut")
    # Twin symmetrical architectural walnut bookcases flanking the study
    for sx in (-0.82, 0.82):
        b.box(f"bookcase_{sx}", (sx, 0.12, 1.07), (0.26, 0.96, 0.42), "MAT-walnut", bevel=0.006, segs=1)
        for sz in (0.94, 1.08, 1.22):
            b.box(f"shelf_{sx}_{sz}", (sx - (0.02 if sx > 0 else -0.02), 0.12, sz), (0.24, 0.90, 0.016), "MAT-brass", bevel=0.002, segs=1)
        # Miniature hardcover book clusters on shelves
        book_mats = ["MAT-book-navy", "MAT-book-burgundy", "MAT-book-forest", "MAT-plaster"]
        for sh_i, sz in enumerate((0.99, 1.13)):
            for bi in range(6):
                by = -0.24 + bi * 0.135
                bh = 0.082 + ((bi + sh_i) % 3) * 0.014
                b.box(f"bk_{sx}_{sh_i}_{bi}", (sx - (0.06 if sx > 0 else -0.06), by, sz),
                      (0.14, 0.042, bh), book_mats[(bi + sh_i) % 4], bevel=0.002, segs=1)
    # Central cantilevered walnut writing desk, open manuscript & glowing banker's lamp!
    b.box("study_desk", (0.0, -0.14, 1.00), (0.86, 0.46, 0.042), "MAT-walnut", bevel=0.006, segs=1)
    for dx in (-0.36, 0.36):
        b.box(f"desk_leg_{dx}", (dx, -0.14, 0.915), (0.048, 0.40, 0.15), "MAT-bronze-dark", bevel=0.004, segs=1)
    b.box("desk_manuscript", (-0.08, -0.16, 1.032), (0.30, 0.22, 0.018), "MAT-paper-warm", bevel=0.002, segs=1, rot=(0, 0, 0.08))
    # Miniature glowing architectural banker's lamp
    b.cyl("lamp_base", (0.28, -0.04, 1.022), (0.28, -0.04, 1.055), 0.062, 0.048, "MAT-gold-champagne", segs=14, bevel=0.003)
    b.cyl("lamp_stem", (0.28, -0.04, 1.05), (0.28, -0.04, 1.19), 0.010, 0.010, "MAT-brass", segs=10, bevel=0.001)
    b.box("lamp_shade", (0.28, -0.05, 1.20), (0.14, 0.085, 0.056), "MAT-warm-glow", bevel=0.008, segs=1)

    # ---- FLOOR 3: Gallery & Media Layer (画廊影像层, z=1.32..1.80) ----
    add_floor_slab(3, 1.32, 2.30, 1.72, "MAT-slate")
    # 3 architectural gallery partition walls displaying 6 framed miniature artworks
    wall_specs = [
        ((-0.68, 0.08, 1.56), (0.055, 0.92, 0.40), 0.28),
        ((0.68, 0.08, 1.56),  (0.055, 0.92, 0.40), -0.28),
        ((0.0, 0.34, 1.56),   (0.96, 0.055, 0.40), 0.0),
    ]
    for wi, (wpos, wsize, wrot) in enumerate(wall_specs):
        wm = Matrix.Translation(Vector(wpos)) @ Euler((0, 0, wrot), 'XYZ').to_matrix().to_4x4()
        b.box(f"gal_wall_{wi}", (0, 0, 0), wsize, "MAT-marble-ivory", bevel=0.005, segs=1, mat_xform=wm)
        # 2 framed miniature artworks per wall
        if wi < 2:
            side_n = 1.0 if wi == 0 else -1.0
            for ai, ay in enumerate((-0.24, 0.24)):
                b.box(f"gal_frame_{wi}_{ai}", (side_n * 0.036, ay, 0.02), (0.018, 0.30, 0.24), "MAT-gold-champagne", bevel=0.003, segs=1, mat_xform=wm)
                b.box(f"gal_art_{wi}_{ai}", (side_n * 0.044, ay, 0.02), (0.010, 0.24, 0.18),
                      "MAT-blued-steel" if ai == 0 else "MAT-book-burgundy", bevel=0.002, segs=1, mat_xform=wm)
        else:
            for ai, ax in enumerate((-0.26, 0.26)):
                b.box(f"gal_frame_{wi}_{ai}", (ax, -0.036, 0.02), (0.34, 0.018, 0.24), "MAT-gold-champagne", bevel=0.003, segs=1, mat_xform=wm)
                b.box(f"gal_art_{wi}_{ai}", (ax, -0.044, 0.02), (0.28, 0.010, 0.18),
                      "MAT-tech-cyan" if ai == 0 else "MAT-warm-glow", bevel=0.002, segs=1, mat_xform=wm)
    # Miniature museum pedestal & golden abstract ring sculpture in gallery center
    b.box("gal_pedestal", (0, -0.22, 1.44), (0.26, 0.26, 0.18), "MAT-obsidian", bevel=0.006, segs=1)
    b.torus_arc("gal_sculpt", (0, -0.22, 1.62), 0.105, 0.018, "MAT-gold-champagne",
                major_segs=28, minor_segs=10, rot=(math.pi * 0.42, 0.35, 0.2))

    # ---- FLOOR 4: Miniature Orbital Space Station Layer (迷你轨道空间站缩微层, z=1.82..2.29) ----
    add_floor_slab(4, 1.82, 2.22, 1.64, "MAT-obsidian")
    # Twin curved miniature orbital hall structural ribs sized strictly UNDER Floor 5 slab (max z = 2.26 < 2.32!)
    for rx in (-0.64, 0.0, 0.64):
        b.torus_arc(f"mini_rib_{rx}", (rx, 0.0, 1.85), 0.40, 0.016, "MAT-titanium",
                    major_segs=28, minor_segs=10, start_rad=0.10, end_rad=math.pi - 0.10,
                    rot=(math.pi / 2, 0, math.pi / 2))
    # Central miniature station observatory turntable + miniature winged mecha silhouette!
    b.cyl("mini_dais", (0, -0.04, 1.85), (0, -0.04, 1.895), 0.34, 0.30, "MAT-slate", segs=24, bevel=0.005)
    b.torus_arc("mini_dais_glow", (0, -0.04, 1.892), 0.31, 0.009, "MAT-tech-cyan", major_segs=32, minor_segs=8)
    # Miniature stylized winged mecha totem on central dais (compact H=0.28, zero ceiling clash!)
    b.box("mini_mecha_body", (0, -0.04, 2.02), (0.085, 0.055, 0.22), "MAT-marble-ivory", bevel=0.004, segs=1)
    b.box("mini_mecha_chest", (0, -0.05, 2.06), (0.095, 0.062, 0.07), "MAT-blued-steel", bevel=0.003, segs=1)
    b.box("mini_mecha_vfin", (0, -0.06, 2.15), (0.085, 0.012, 0.016), "MAT-gold-champagne", bevel=0.002, segs=1)
    for sx in (-1, 1):
        for wi, ang in enumerate((0.42, 0.85, 1.28)):
            b.box(f"mini_wing_{sx}_{wi}", (sx * (0.14 + wi * 0.035), 0.02, 2.07 + (1 - wi) * 0.045),
                  (0.22, 0.012, 0.036), "MAT-blued-steel", bevel=0.002, segs=1, rot=(0, sx * (ang - 0.8), 0))
    # Miniature sleek starship silhouette hovering in the left drydock bay
    b.box("mini_ship_hull", (-0.68, -0.04, 2.02), (0.13, 0.54, 0.068), "MAT-titanium", bevel=0.008, segs=1)
    b.box("mini_ship_wings", (-0.68, 0.06, 2.02), (0.40, 0.13, 0.016), "MAT-slate", bevel=0.003, segs=1)
    b.cyl("mini_ship_glow", (-0.68, 0.21, 2.02), (-0.68, 0.24, 2.02), 0.030, 0.026, "MAT-tech-cyan", segs=14, bevel=0.001)
    # Miniature orbital globe & brass ring observatory on right bay
    b.cyl("mini_globe", (0.68, -0.04, 1.96), (0.68, -0.04, 2.08), 0.085, 0.085, "MAT-gold-champagne", segs=20, bevel=0.006)
    b.torus_arc("mini_orbit", (0.68, -0.04, 2.02), 0.19, 0.009, "MAT-brass", major_segs=28, minor_segs=8, rot=(0.45, 0.3, 0))

    # ---- FLOOR 5: Grand Welcome Arch Crown Layer (Homepage_Tier_5, lifts freely skyward with ZERO clash!) ----
    add_floor_slab(5, 2.32, 2.16, 1.56, "MAT-marble-dark")
    b.set_group("Homepage_Tier_5")
    # Twin monumental ivory-and-gold triumphal welcome arch piers grounded solidly on Floor 5 slab
    for sx in (-0.62, 0.62):
        b.box(f"arch_base_{sx}", (sx, -0.04, 2.37), (0.34, 0.38, 0.06), "MAT-brass", bevel=0.005, segs=1)
        b.box(f"arch_pier_{sx}", (sx, -0.04, 2.60), (0.26, 0.32, 0.42), "MAT-marble-ivory", bevel=0.010, segs=2)
        b.box(f"arch_pier_band_{sx}", (sx, -0.04, 2.78), (0.31, 0.36, 0.046), "MAT-gold-champagne", bevel=0.005, segs=1)
        b.box(f"arch_buttress_{sx}", (sx * 1.32, -0.04, 2.48), (0.42, 0.14, 0.058), "MAT-marble-ivory", bevel=0.006, segs=1)
        b.box(f"arch_buttress_trim_{sx}", (sx * 1.32, -0.112, 2.48), (0.42, 0.016, 0.042), "MAT-gold-champagne", bevel=0.003, segs=1)
    b.torus_arc("crown_arch_ring", (0, -0.04, 2.36), 0.62, 0.048, "MAT-gold-champagne",
                major_segs=40, minor_segs=14, start_rad=0.14, end_rad=math.pi - 0.14, rot=(math.pi / 2, 0, 0))
    b.box("crown_entab", (0, -0.04, 2.84), (1.68, 0.34, 0.072), "MAT-marble-ivory", bevel=0.010, segs=2)
    b.box("crown_entab_trim", (0, -0.04, 2.885), (1.76, 0.38, 0.026), "MAT-gold-champagne", bevel=0.005, segs=1)
    b.cyl("halo_pin_top", (0, -0.04, 2.75), (0, -0.04, 2.84), 0.010, 0.010, "MAT-gold-champagne", segs=10, bevel=0.001)
    b.cyl("halo_pin_bot", (0, -0.04, 2.34), (0, -0.04, 2.42), 0.010, 0.010, "MAT-gold-champagne", segs=10, bevel=0.001)
    b.torus_arc("crown_halo_outer", (0, -0.04, 2.58), 0.19, 0.014, "MAT-warm-glow",
                major_segs=32, minor_segs=10, rot=(math.pi / 2, 0, 0))
    b.torus_arc("crown_halo_inner", (0, -0.04, 2.58), 0.115, 0.010, "MAT-tech-cyan",
                major_segs=28, minor_segs=8, rot=(math.pi / 2, 0, 0))
    b.cyl("summit_base", (0, -0.04, 2.89), (0, -0.04, 2.95), 0.15, 0.085, "MAT-bronze-dark", segs=20, bevel=0.005)
    b.cyl("summit_spire", (0, -0.04, 2.94), (0, -0.04, 3.08), 0.036, 0.005, "MAT-gold-champagne", segs=16, bevel=0.002)

    homepage_pivots = {
        "Homepage_Static": None,
        "Homepage_Tier_1": (0.0, 0.0, 0.32),
        "Homepage_Tier_2": (0.0, 0.0, 0.82),
        "Homepage_Tier_3": (0.0, 0.0, 1.32),
        "Homepage_Tier_4": (0.0, 0.0, 1.82),
        "Homepage_Tier_5": (0.0, 0.0, 2.32),
    }
    info = b.join_ground_and_export("exhibit-homepage", target_height=2.95, group_pivots=homepage_pivots)
    s = info["scale"]
    info["anchors"] = {
        "floorYs": [info["nodes"][f"Homepage_Tier_{i}"][1] for i in range(1, 6)],
        "archHaloCenter": [0.0, round(2.58 * s, 4), round(0.04 * s, 4)],
        "summitTop": [0.0, 2.95, round(0.04 * s, 4)],
    }
    return info


def main():
    results = []
    results.append(build_paper())
    results.append(build_ledger())
    results.append(build_essay())
    results.append(build_homepage())

    print("\n================ GROUP B SUMMARY ================", flush=True)
    print(json.dumps(results, indent=2, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
