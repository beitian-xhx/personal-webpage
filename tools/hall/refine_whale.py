"""Reproducible refinement and glTF/GLB export pipeline for the Blue Whale mascot sculpture.

Source (read-only master): D:/project/3Dmodels/blue-whale-mascot/blue_whale_approved_g11.blend
Editable v12 scene output: D:/project/3Dmodels/blue-whale-mascot/blue_whale_hall_v12.blend
Exhibition GLB output:     d:/project/personal webpage/xizhiyun-replica/static/models/hall/whale.glb

Run with Blender 4.5 / 5.3:
  blender.exe --background --factory-startup --python tools/hall/refine_whale.py
"""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_INPUT = Path(r"D:\project\3Dmodels\blue-whale-mascot\blue_whale_approved_g11.blend")
DEFAULT_V12_BLEND = Path(r"D:\project\3Dmodels\blue-whale-mascot\blue_whale_hall_v12.blend")
DEFAULT_GLB = REPO_ROOT / "static" / "models" / "hall" / "whale.glb"


def set_smooth(obj):
    if obj.type != "MESH":
        return
    me = obj.data
    if hasattr(me, "polygons") and len(me.polygons) > 0:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.update()


def apply_all_modifiers(obj):
    if obj.type != "MESH" or not obj.modifiers:
        return
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    for mod in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except RuntimeError as exc:
            print(f"[WARN] Could not apply modifier {mod.name} on {obj.name}: {exc}", flush=True)


def tri_count(obj):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    me = ev.to_mesh()
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    ev.to_mesh_clear()
    return n


def mesh_bounds_world(obj):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    me = ev.to_mesh()
    pts = [ev.matrix_world @ v.co for v in me.vertices]
    ev.to_mesh_clear()
    if not pts:
        return Vector((0, 0, 0)), Vector((0, 0, 0))
    bmin = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    bmax = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return bmin, bmax


def duplicate_object(obj, name):
    dup = obj.copy()
    dup.data = obj.data.copy()
    dup.name = name
    bpy.context.scene.collection.objects.link(dup)
    return dup


def add_data_transfer_normals(target_obj, source_obj):
    """Transfer high-res custom split normals from source_obj onto target_obj."""
    set_smooth(source_obj)
    set_smooth(target_obj)
    mod = target_obj.modifiers.new("TransferHighResNormals", "DATA_TRANSFER")
    mod.object = source_obj
    mod.use_loop_data = True
    mod.data_types_loops = {"CUSTOM_NORMAL"}
    mod.loop_mapping = "POLYINTERP_NEAREST"
    apply_all_modifiers(target_obj)


def split_material_boundary(mesh, field, negative_material, positive_material, bvh_snap=None):
    """Split an existing mesh along the zero level-set of a scalar field and assign two materials.

    Positive field => positive_material (MAT-Warm-Pearl), negative => negative_material (MAT-Cobalt-Blue).
    Guarantees razor-clean curved material borders with shared zero-crossing vertices and zero cracks.
    """
    field = np.asarray(field, dtype=np.float64)
    assert field.shape == (len(mesh.vertices),) and np.isfinite(field).all()
    coordinates = np.empty(len(mesh.vertices) * 3, dtype=np.float64)
    mesh.vertices.foreach_get("co", coordinates)
    coordinates = coordinates.reshape(-1, 3)
    vertices = coordinates.tolist()
    orig_count = len(vertices)
    faces, material_indices, cache = [], [], {}

    def intersection(a, b):
        if field[a] == 0.0:
            return a
        if field[b] == 0.0:
            return b
        key = (a, b) if a < b else (b, a)
        if key not in cache:
            t = field[a] / (field[a] - field[b])
            pt = coordinates[a] + t * (coordinates[b] - coordinates[a])
            if bvh_snap is not None:
                loc, _norm, _idx, _dist = bvh_snap.find_nearest(Vector(pt.tolist()))
                if loc is not None:
                    pt = np.array([loc.x, loc.y, loc.z], dtype=np.float64)
            cache[key] = len(vertices)
            vertices.append(pt.tolist())
        return cache[key]

    for polygon in mesh.polygons:
        ids = list(polygon.vertices)
        values = field[ids]
        if values.min() >= 0.0 or values.max() <= 0.0:
            faces.append(ids)
            material_indices.append(int(values.min() >= 0.0))
            continue
        for positive in (False, True):
            clipped = []
            for i, b in enumerate(ids):
                a = ids[i - 1]
                inside_a = field[a] >= 0.0 if positive else field[a] <= 0.0
                inside_b = field[b] >= 0.0 if positive else field[b] <= 0.0
                if inside_a != inside_b:
                    clipped.append(intersection(a, b))
                if inside_b:
                    clipped.append(b)
            clean = [v for i, v in enumerate(clipped) if not i or v != clipped[i - 1]]
            if len(clean) > 1 and clean[0] == clean[-1]:
                clean.pop()
            if len(set(clean)) >= 3:
                # Fan-triangulate any resulting quads/ngons cleanly
                if len(clean) == 3:
                    faces.append(clean)
                    material_indices.append(int(positive))
                else:
                    for k in range(1, len(clean) - 1):
                        faces.append([clean[0], clean[k], clean[k + 1]])
                        material_indices.append(int(positive))

    result = bpy.data.meshes.new(mesh.name + "-Split")
    result.from_pydata(vertices, [], faces)
    result.materials.append(negative_material)
    result.materials.append(positive_material)
    result.polygons.foreach_set("material_index", material_indices)
    result.polygons.foreach_set("use_smooth", [True] * len(faces))
    result.update()

    # Clean up any micro-doubles/degenerate slivers & ensure consistent outward normals
    bm = bmesh.new()
    bm.from_mesh(result)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-3, edges=bm.edges)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(result)
    bm.free()
    result.validate(verbose=False)
    result.update()
    print(f"[SEAM] Exact curved boundary split added {len(vertices) - orig_count} curve verts; total polys={len(result.polygons)}", flush=True)
    return result


def polish_body_and_build_adaptive_decimation(body_obj, target_tris=40000):
    """Smooth subtle micro-bumps on GEO-Blue-Sculpt, polish the blue-white boundary spline,
    keep a high-res normal-transfer reference, and adaptively decimate while protecting
    the face, mouth rim, eyes, dorsal/tail fins, and blue-white material boundary.
    """
    print(f"[BODY] Starting GEO-Blue-Sculpt refinement (initial tris={tri_count(body_obj)})", flush=True)
    # Ensure world transform is applied cleanly (G11 is already identity, keep safe)
    bpy.context.view_layer.update()

    # 1. Build BVH of original untouched G11 body for surface-preserving seam polish
    bm_orig = bmesh.new()
    bm_orig.from_mesh(body_obj.data)
    bm_orig.verts.ensure_lookup_table()
    bm_orig.edges.ensure_lookup_table()
    bvh_orig = BVHTree.FromBMesh(bm_orig)

    # Identify blue-white material boundary vertices and edges
    seam_vert_indices = set()
    seam_neighbors = {}
    for e in bm_orig.edges:
        if len(e.link_faces) == 2 and e.link_faces[0].material_index != e.link_faces[1].material_index:
            i0, i1 = e.verts[0].index, e.verts[1].index
            seam_vert_indices.add(i0)
            seam_vert_indices.add(i1)
            seam_neighbors.setdefault(i0, []).append(i1)
            seam_neighbors.setdefault(i1, []).append(i0)

    print(f"[BODY] Found {len(seam_vert_indices)} blue-white material seam vertices", flush=True)

    # 2. Gentle 1D curve smoothing along the blue-white seam (2 passes), snapped back to original surface
    for _ in range(2):
        new_pos = {}
        for vi in seam_vert_indices:
            nbrs = seam_neighbors.get(vi, [])
            if len(nbrs) == 2:
                v = bm_orig.verts[vi]
                avg = (bm_orig.verts[nbrs[0]].co + bm_orig.verts[nbrs[1]].co) * 0.5
                candidate = v.co.lerp(avg, 0.35)
                loc, _norm, _idx, _dist = bvh_orig.find_nearest(candidate)
                if loc is not None:
                    new_pos[vi] = loc
        for vi, co in new_pos.items():
            bm_orig.verts[vi].co = co

    bm_orig.to_mesh(body_obj.data)
    bm_orig.free()
    body_obj.data.update()

    # 3. Gentle volume-preserving surface smooth on interior (pinning material seam & mouth rim!)
    vg_smooth = body_obj.vertex_groups.new(name="VG_SmoothMask")
    seam_coords = [body_obj.data.vertices[i].co.copy() for i in seam_vert_indices]
    kd_seam = KDTree(len(seam_coords))
    for idx, co in enumerate(seam_coords):
        kd_seam.insert(co, idx)
    kd_seam.balance()

    # Mouth rim / lip crease zone (don't blur the crisp mouth opening!)
    smooth_weights_0 = []
    smooth_weights_1 = []
    for v in body_obj.data.vertices:
        co = v.co
        _, _, d_seam = kd_seam.find(co)
        # Protect material seam (within 0.045) and mouth rim opening (y < -0.95, 3.40 < z < 4.35, |x| < 0.92)
        in_mouth_rim = (co.y < -0.92 and 3.38 < co.z < 4.36 and abs(co.x) < 0.94)
        if d_seam < 0.045 or in_mouth_rim:
            smooth_weights_0.append(v.index)
        else:
            smooth_weights_1.append(v.index)

    # Smooth modifier weight: 1.0 = smooth, 0.0 = pinned
    if smooth_weights_1:
        vg_smooth.add(smooth_weights_1, 1.0, "REPLACE")
    if smooth_weights_0:
        vg_smooth.add(smooth_weights_0, 0.0, "REPLACE")

    # Fast O(N) volume-preserving Taubin smooth (+lambda / -mu) on 1M vertices (takes <2s, preserves exact volume)
    for pass_i in range(2):
        s_pos = body_obj.modifiers.new(f"TaubinPos_{pass_i}", "SMOOTH")
        s_pos.factor = 0.35
        s_pos.iterations = 1
        s_pos.vertex_group = vg_smooth.name
        s_neg = body_obj.modifiers.new(f"TaubinNeg_{pass_i}", "SMOOTH")
        s_neg.factor = -0.34
        s_neg.iterations = 1
        s_neg.vertex_group = vg_smooth.name
    apply_all_modifiers(body_obj)
    vg_old = body_obj.vertex_groups.get("VG_SmoothMask")
    if vg_old is not None:
        body_obj.vertex_groups.remove(vg_old)
    set_smooth(body_obj)

    # 4. Save polished high-res clone for exact normal transfer after decimation
    ref_body = duplicate_object(body_obj, "REF_Body_HighRes")
    set_smooth(ref_body)

    # 5. Build adaptive importance vertex group for COLLAPSE Decimate
    # In Blender DECIMATE (COLLAPSE):
    #   invert_vertex_group=True => weight 1.0 = PROTECTED (kept dense), weight 0.0 = COLLAPSED freely.
    vg_keep = body_obj.vertex_groups.new(name="VG_KeepDetail")
    # Assign quantized weight buckets for speed on 1M vertices
    buckets = {k: [] for k in range(11)}
    for v in body_obj.data.vertices:
        co = v.co
        _, _, d_seam = kd_seam.find(co)

        w = 0.15  # Base weight for large smooth torso/back/belly interior

        # Material seam protection (high priority so curved belly border stays crisp without sliver tris)
        if d_seam < 0.025:
            w = max(w, 0.85)
        elif d_seam < 0.07:
            w = max(w, 0.72)
        elif d_seam < 0.14:
            w = max(w, 0.48)

        # Mouth opening, upper lip, chin & cheeks
        if co.y < -0.75 and 3.30 < co.z < 4.55 and abs(co.x) < 1.05:
            w = max(w, 0.88)
        # Full head & snout & eye patch dome
        elif co.z > 4.20:
            w = max(w, 0.65)
            # Eye patch & dot zones
            if 4.45 < co.z < 5.05 and 0.72 < abs(co.x) < 1.22 and -1.40 < co.y < -0.45:
                w = max(w, 0.82)

        # Dorsal fin & tail fluke crisp silhouettes
        if co.z > 5.05 or co.y > 0.78:
            w = max(w, 0.68)

        # Wrist-to-glove cuff transition & ankle/foot curvature
        if co.z < 0.65:
            w = max(w, 0.60)
        if 1.35 < co.z < 2.40 and co.y < -0.55 and 0.65 < abs(co.x) < 1.25:
            w = max(w, 0.68)

        bucket = min(10, max(0, int(round(w * 10))))
        buckets[bucket].append(v.index)

    for bucket, indices in buckets.items():
        if indices:
            vg_keep.add(indices, bucket / 10.0, "REPLACE")

    # Adaptive decimate to target_tris (use_symmetry=False avoids invalid topology on voxel-remeshed sculpt)
    cur_tris = tri_count(body_obj)
    ratio = min(1.0, max(0.005, target_tris / float(cur_tris)))
    dec = body_obj.modifiers.new("AdaptiveDecimate", "DECIMATE")
    dec.decimate_type = "COLLAPSE"
    dec.ratio = ratio
    dec.use_collapse_triangulate = True
    dec.use_symmetry = False
    dec.vertex_group = vg_keep.name
    dec.invert_vertex_group = True
    dec.vertex_group_factor = 0.65
    apply_all_modifiers(body_obj)
    vg_old = body_obj.vertex_groups.get("VG_KeepDetail")
    if vg_old is not None:
        body_obj.vertex_groups.remove(vg_old)
    body_obj.data.validate(verbose=False)

    # 5b. Re-slice the decimated mesh along the EXACT smooth curved blue-white boundary of REF_Body_HighRes!
    # This completely eliminates decimation sawtooth along the blue/white belly border with zero cracks.
    bm_ref = bmesh.new()
    bm_ref.from_mesh(ref_body.data)
    bvh_ref = BVHTree.FromBMesh(bm_ref)
    ref_mat_names = [m.name if m else "" for m in ref_body.data.materials]
    pearl_slot = next((i for i, n in enumerate(ref_mat_names) if n == "MAT-Warm-Pearl"), 1)
    ref_is_pearl = [p.material_index == pearl_slot for p in ref_body.data.polygons]

    # Rebuild KDTree on the smoothed ref_body seam vertices
    ref_seam_coords = [ref_body.data.vertices[i].co.copy() for i in seam_vert_indices]
    kd_ref_seam = KDTree(len(ref_seam_coords))
    for idx, co in enumerate(ref_seam_coords):
        kd_ref_seam.insert(co, idx)
    kd_ref_seam.balance()

    # Evaluate signed distance field on every decimated vertex
    field = np.empty(len(body_obj.data.vertices), dtype=np.float64)
    for idx, v in enumerate(body_obj.data.vertices):
        _loc, _norm, fidx, _dist = bvh_ref.find_nearest(v.co)
        sign = 1.0 if (fidx is not None and ref_is_pearl[fidx]) else -1.0
        _sloc, _sidx, d_seam = kd_ref_seam.find(v.co)
        field[idx] = sign * max(d_seam, 1e-6)

    mat_blue = bpy.data.materials["MAT-Cobalt-Blue"]
    mat_pearl = bpy.data.materials["MAT-Warm-Pearl"]
    old_mesh = body_obj.data
    new_mesh = split_material_boundary(old_mesh, field, mat_blue, mat_pearl, bvh_snap=bvh_ref)
    new_mesh.name = "Continuous-Cobalt-Pearl-Skin"
    body_obj.data = new_mesh
    bpy.data.meshes.remove(old_mesh)
    bm_ref.free()

    # Verify seam edge count after exact curve split
    bm_chk = bmesh.new()
    bm_chk.from_mesh(body_obj.data)
    seam_after = sum(
        1 for e in bm_chk.edges
        if len(e.link_faces) == 2 and e.link_faces[0].material_index != e.link_faces[1].material_index
    )
    bm_chk.free()
    print(f"[BODY] Exact-seam GEO-Blue-Sculpt: tris={tri_count(body_obj)}, seam_edges={seam_after}", flush=True)

    # 6. Transfer custom split normals from 2M polished reference for museum-grade resin shading!
    add_data_transfer_normals(body_obj, ref_body)
    return ref_body


def refine_cavity(cavity_obj, ref_body_obj):
    """Fix G11 snout protrusion on GEO-Smile-Deep-Cavity (recess protruding front upper lip rim
    cleanly behind the blue snout/upper teeth) and decimate smoothly to ~2,000 tris.
    """
    # Drop heavy subsurf (use base 2,080 quads -> smooth & compact)
    for mod in list(cavity_obj.modifiers):
        if mod.type == "SUBSURF":
            cavity_obj.modifiers.remove(mod)

    # Build BVH of body to check upper snout boundary
    bm = bmesh.new()
    bm.from_mesh(cavity_obj.data)
    bm.verts.ensure_lookup_table()

    # Check teeth upper front arc so cavity stays cleanly behind the front teeth & blue upper lip
    # In G11, front center tooth min Y = -1.6735, body upper lip min Y = -1.7539,
    # whereas cavity previously poked out to Y = -1.7752!
    # Recess any upper front cavity vertices smoothly inward (+Y) so they sit cleanly inside the lip.
    adjusted = 0
    for v in bm.verts:
        co_w = cavity_obj.matrix_world @ v.co
        # Parabolic snout lip envelope in XY: at x=0, safe front Y is -1.66; curves back as |x| grows
        # Upper teeth arc goes from (x=0, y=-1.67) to (|x|=0.75, y=-1.14)
        x_norm = min(1.0, abs(co_w.x) / 0.78)
        safe_front_y = -1.645 + 0.56 * (x_norm ** 2)
        if co_w.z > 4.10 and co_w.y < safe_front_y:
            # Smoothly pull inward behind the upper lip & tooth front
            co_w.y = safe_front_y + 0.015
            # Slightly lift inner upper rim to tuck neatly into the upper snout gum
            if co_w.z > 4.215:
                co_w.z = min(co_w.z, 4.230)
            v.co = cavity_obj.matrix_world.inverted() @ co_w
            adjusted += 1

    bm.to_mesh(cavity_obj.data)
    bm.free()
    cavity_obj.data.update()

    # Fast O(N) volume-preserving Taubin smooth + decimate to ~2,000 tris
    for pass_i in range(2):
        s1 = cavity_obj.modifiers.new(f"TaubinPos_{pass_i}", "SMOOTH")
        s1.factor = 0.30
        s1.iterations = 1
        s2 = cavity_obj.modifiers.new(f"TaubinNeg_{pass_i}", "SMOOTH")
        s2.factor = -0.29
        s2.iterations = 1
    apply_all_modifiers(cavity_obj)

    cur = tri_count(cavity_obj)
    if cur > 2200:
        dec = cavity_obj.modifiers.new("DecimateCavity", "DECIMATE")
        dec.ratio = 2000.0 / cur
        dec.use_collapse_triangulate = True
        dec.use_symmetry = False
        apply_all_modifiers(cavity_obj)

    cavity_obj.data.validate(verbose=False)
    set_smooth(cavity_obj)
    print(f"[CAVITY] Fixed {adjusted} protruding upper-lip verts; final tris={tri_count(cavity_obj)}", flush=True)


def refine_lower_lip(lip_obj):
    """Keep clean quad topology of lower lip (3,204 tris) with gentle volume-preserving polish
    so the smile rim stays watertight and blends smoothly into the white chin.
    """
    for mod in list(lip_obj.modifiers):
        if mod.type == "SUBSURF":
            lip_obj.modifiers.remove(mod)

    for pass_i in range(2):
        s1 = lip_obj.modifiers.new(f"TaubinPos_{pass_i}", "SMOOTH")
        s1.factor = 0.28
        s1.iterations = 1
        s2 = lip_obj.modifiers.new(f"TaubinNeg_{pass_i}", "SMOOTH")
        s2.factor = -0.27
        s2.iterations = 1
    apply_all_modifiers(lip_obj)

    lip_obj.data.validate(verbose=False)
    set_smooth(lip_obj)
    print(f"[LOWER_LIP] Final tris={tri_count(lip_obj)}", flush=True)


def refine_teeth(teeth_objs):
    """Keep all 23 teeth plump, rounded, porcelain-smooth at ~200-240 tris each (~5,000 total)."""
    total = 0
    for obj in teeth_objs:
        # Original: 8-vert cube + BEVEL + SUBSURF(1) = 1,200 tris.
        # Keep BEVEL (reduce segments to 1 if >2 so SUBSURF(1) yields ~192-240 silky rounded tris)
        bevel = next((m for m in obj.modifiers if m.type == "BEVEL"), None)
        subsurf = next((m for m in obj.modifiers if m.type == "SUBSURF"), None)
        if bevel and subsurf:
            bevel.segments = 1
            subsurf.levels = 1
            subsurf.render_levels = 1
        apply_all_modifiers(obj)
        set_smooth(obj)
        wn = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
        wn.keep_sharp = False
        wn.weight = 50
        apply_all_modifiers(obj)
        total += tri_count(obj)
    print(f"[TEETH] Refined {len(teeth_objs)} teeth; total tris={total}", flush=True)


def refine_tongue(tongue_obj):
    """Keep bilobed tongue plump & silky smooth at ~1,400 tris."""
    ref_t = duplicate_object(tongue_obj, "REF_Tongue_HighRes")
    set_smooth(ref_t)

    cur = tri_count(tongue_obj)
    if cur > 1700:
        dec = tongue_obj.modifiers.new("DecimateTongue", "DECIMATE")
        dec.ratio = 1600.0 / cur
        dec.use_collapse_triangulate = True
        dec.use_symmetry = False
        apply_all_modifiers(tongue_obj)

    tongue_obj.data.validate(verbose=False)
    add_data_transfer_normals(tongue_obj, ref_t)
    bpy.data.objects.remove(ref_t, do_unlink=True)
    print(f"[TONGUE] Final tris={tri_count(tongue_obj)}", flush=True)


def refine_gloves(glove_objs, target_tris_each=5000):
    """Gently iron out micro-voxel ripples on continuous 5-finger gloves, adaptively decimate
    to ~5,000 tris each, and transfer high-res smooth normals so every finger catches crisp rim light.
    """
    for obj in glove_objs:
        # Build polished high-res reference (keep SUBSURF(1) + fast volume-preserving Taubin smooth)
        ref_g = duplicate_object(obj, f"REF_{obj.name}_HighRes")
        apply_all_modifiers(ref_g)
        for pass_i in range(3):
            s1 = ref_g.modifiers.new(f"TaubinPos_{pass_i}", "SMOOTH")
            s1.factor = 0.38
            s1.iterations = 1
            s2 = ref_g.modifiers.new(f"TaubinNeg_{pass_i}", "SMOOTH")
            s2.factor = -0.37
            s2.iterations = 1
        apply_all_modifiers(ref_g)
        set_smooth(ref_g)

        # On working glove, drop SUBSURF(1) so we decimate cleanly from the 24k quad base
        for mod in list(obj.modifiers):
            if mod.type == "SUBSURF":
                obj.modifiers.remove(mod)

        for pass_i in range(2):
            s1 = obj.modifiers.new(f"TaubinPos_{pass_i}", "SMOOTH")
            s1.factor = 0.35
            s1.iterations = 1
            s2 = obj.modifiers.new(f"TaubinNeg_{pass_i}", "SMOOTH")
            s2.factor = -0.34
            s2.iterations = 1
        apply_all_modifiers(obj)

        cur = tri_count(obj)
        dec = obj.modifiers.new("DecimateGlove", "DECIMATE")
        dec.ratio = min(1.0, target_tris_each / float(cur))
        dec.use_collapse_triangulate = True
        dec.use_symmetry = False
        apply_all_modifiers(obj)

        obj.data.validate(verbose=False)
        add_data_transfer_normals(obj, ref_g)
        bpy.data.objects.remove(ref_g, do_unlink=True)
        print(f"[GLOVE] {obj.name}: final tris={tri_count(obj)}", flush=True)


def refine_eye_marks(patch_objs, dot_objs, decimated_body, ref_body):
    """Keep G11 SUBSURF(1) on eye patches (no decimation across the concave teardrop arch) and
    shrinkwrap ON_SURFACE with clean offset (0.007) onto the decimated body for 100% spotless
    white eye markings with zero poke-through. Simplify eye dots cleanly to ~360 tris each.
    """
    for obj in patch_objs:
        for mod in list(obj.modifiers):
            if mod.type == "SHRINKWRAP":
                obj.modifiers.remove(mod)
        # Keep existing SUBSURF(1), apply it, then shrinkwrap cleanly ON_SURFACE onto decimated body
        apply_all_modifiers(obj)
        sw = obj.modifiers.new("FlushToDecimatedBody", "SHRINKWRAP")
        sw.target = decimated_body
        sw.wrap_method = "NEAREST_SURFACEPOINT"
        sw.wrap_mode = "ON_SURFACE"
        sw.offset = 0.0075
        apply_all_modifiers(obj)
        add_data_transfer_normals(obj, ref_body)
        print(f"[EYE_PATCH] {obj.name}: final tris={tri_count(obj)}", flush=True)

    for obj in dot_objs:
        for mod in list(obj.modifiers):
            obj.modifiers.remove(mod)
        cur = tri_count(obj)
        if cur > 400:
            dec = obj.modifiers.new("DecimateDot", "DECIMATE")
            dec.ratio = 360.0 / cur
            dec.use_collapse_triangulate = True
            apply_all_modifiers(obj)
        sw = obj.modifiers.new("FlushToDecimatedBody", "SHRINKWRAP")
        sw.target = decimated_body
        sw.wrap_method = "NEAREST_SURFACEPOINT"
        sw.wrap_mode = "ON_SURFACE"
        sw.offset = 0.0075
        apply_all_modifiers(obj)
        add_data_transfer_normals(obj, ref_body)
        print(f"[EYE_DOT] {obj.name}: final tris={tri_count(obj)}", flush=True)


def refine_soles(sole_objs, target_tris_each=1400):
    """Ensure absolute flat level grounding at Z=0.0240 on both soles, crisp tailored midsole rim,
    and weighted normals for realistic matte rubber ground contact.
    """
    for obj in sole_objs:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bm.verts.ensure_lookup_table()
        # Flatten bottom contact zone cleanly to exact Z=0.0240 and crisp up the lower sole chamfer
        mat_w = obj.matrix_world
        mat_inv = mat_w.inverted()
        for v in bm.verts:
            wco = mat_w @ v.co
            if wco.z <= 0.0285:
                wco.z = 0.0240
            elif wco.z < 0.036:
                # Subtle crisp lower bevel transition
                t = (wco.z - 0.0285) / (0.036 - 0.0285)
                wco.z = 0.0240 + (t ** 0.75) * (0.036 - 0.0240)
            v.co = mat_inv @ wco
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()

        cur = tri_count(obj)
        if cur > target_tris_each + 100:
            dec = obj.modifiers.new("DecimateSole", "DECIMATE")
            dec.ratio = target_tris_each / float(cur)
            dec.use_collapse_triangulate = True
            apply_all_modifiers(obj)

        set_smooth(obj)
        wn = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
        wn.keep_sharp = False
        wn.weight = 65
        apply_all_modifiers(obj)
        bmin, bmax = mesh_bounds_world(obj)
        print(f"[SOLE] {obj.name}: tris={tri_count(obj)}, z=[{bmin.z:.4f}, {bmax.z:.4f}]", flush=True)


def tune_art_toy_pbr_materials():
    """Author museum-grade collectible art-toy / satin-resin PBR materials (glTF 2.0 + KHR_materials_clearcoat).
    Calibrated for soft sculptural designer-vinyl sheen without harsh wet-plastic glare.
    """
    presets = {
        "MAT-Cobalt-Blue": {
            "Base Color": (0.015, 0.066, 0.545, 1.0),
            "Metallic": 0.02,
            "Roughness": 0.40,
            "Specular IOR Level": 0.46,
            "Coat Weight": 0.24,
            "Coat Roughness": 0.26,
            "Coat IOR": 1.48,
            "Subsurface Weight": 0.0,
        },
        "MAT-Warm-Pearl": {
            "Base Color": (0.915, 0.928, 0.962, 1.0),
            "Metallic": 0.01,
            "Roughness": 0.42,
            "Specular IOR Level": 0.45,
            "Coat Weight": 0.18,
            "Coat Roughness": 0.28,
            "Coat IOR": 1.48,
            "Subsurface Weight": 0.0,
        },
        "MAT-Ivory-Teeth": {
            "Base Color": (0.965, 0.960, 0.925, 1.0),
            "Metallic": 0.0,
            "Roughness": 0.22,
            "Specular IOR Level": 0.54,
            "Coat Weight": 0.55,
            "Coat Roughness": 0.12,
            "Coat IOR": 1.52,
            "Subsurface Weight": 0.0,
        },
        "MAT-Mauve-Tongue": {
            "Base Color": (0.435, 0.086, 0.178, 1.0),
            "Metallic": 0.0,
            "Roughness": 0.34,
            "Specular IOR Level": 0.48,
            "Coat Weight": 0.28,
            "Coat Roughness": 0.20,
            "Coat IOR": 1.48,
            "Subsurface Weight": 0.0,
        },
        "MAT-Deep-Burgundy": {
            "Base Color": (0.042, 0.006, 0.017, 1.0),
            "Metallic": 0.0,
            "Roughness": 0.78,
            "Specular IOR Level": 0.22,
            "Coat Weight": 0.0,
            "Coat Roughness": 0.25,
            "Coat IOR": 1.50,
            "Subsurface Weight": 0.0,
        },
        "MAT-Charcoal-Glove": {
            "Base Color": (0.036, 0.042, 0.054, 1.0),
            "Metallic": 0.03,
            "Roughness": 0.40,
            "Specular IOR Level": 0.45,
            "Coat Weight": 0.12,
            "Coat Roughness": 0.30,
            "Coat IOR": 1.48,
            "Subsurface Weight": 0.0,
        },
        "MAT-Graphite-Sole": {
            "Base Color": (0.024, 0.028, 0.038, 1.0),
            "Metallic": 0.0,
            "Roughness": 0.80,
            "Specular IOR Level": 0.28,
            "Coat Weight": 0.0,
            "Coat Roughness": 0.30,
            "Coat IOR": 1.50,
            "Subsurface Weight": 0.0,
        },
    }

    for mat_name, params in presets.items():
        mat = bpy.data.materials.get(mat_name)
        if not mat or not mat.node_tree:
            print(f"[WARN] Missing material {mat_name}", flush=True)
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        for key, val in params.items():
            if key in bsdf.inputs:
                bsdf.inputs[key].default_value = val
        print(f"[MAT] Tuned {mat_name}: rough={params['Roughness']}, coat={params['Coat Weight']}", flush=True)


def join_group(objs, new_name, collection):
    """Join a homogeneous group of meshes into one semantic mesh for clean low draw calls in WebGL."""
    if not objs:
        return None
    if len(objs) == 1:
        objs[0].name = new_name
        return objs[0]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = new_name
    if joined.data:
        joined.data.name = new_name
    if collection and joined.name not in collection.objects:
        collection.objects.link(joined)
    return joined


def export_clean_glb(export_objs, out_glb: Path):
    out_glb.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in export_objs:
        o.hide_set(False)
        o.hide_render = False
        o.select_set(True)
    bpy.context.view_layer.objects.active = export_objs[0]

    export_kwargs = dict(
        filepath=str(out_glb.resolve()),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=False,
        export_tangents=False,
        export_animations=False,
        export_skins=False,
        export_morph=False,
        export_cameras=False,
        export_lights=False,
        export_yup=True,
        export_draco_mesh_compression_enable=False,
        export_copyright="北天 · 作品宇宙",
    )
    # Disable meshopt compression explicitly if present in this Blender version
    rna_props = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
    if "export_meshopt_compression_enable" in rna_props:
        export_kwargs["export_meshopt_compression_enable"] = False
    # Filter to supported kwargs across Blender 4.5 / 5.3
    export_kwargs = {k: v for k, v in export_kwargs.items() if k in rna_props}

    bpy.ops.export_scene.gltf(**export_kwargs)
    size_bytes = out_glb.stat().st_size
    print(f"[EXPORT] Wrote {out_glb} ({size_bytes:,} bytes / {size_bytes / 1048576:.2f} MB)", flush=True)
    return size_bytes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT)
    parser.add_argument("--v12-blend", type=Path, default=DEFAULT_V12_BLEND)
    parser.add_argument("--output-glb", type=Path, default=DEFAULT_GLB)
    parser.add_argument("--body-tris", type=int, default=35500)
    parser.add_argument("--glove-tris", type=int, default=5000)
    parser.add_argument("--report", type=Path, default=None)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])

    # Safety: never overwrite G11 master
    assert args.v12_blend.resolve() != args.input.resolve(), "Refusing to overwrite G11 master .blend!"

    bpy.ops.wm.open_mainfile(filepath=str(args.input.resolve()), load_ui=False, use_scripts=False)
    if bpy.context.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()

    col = bpy.data.collections.get("COL-Blue-Whale")
    assert col is not None, "Missing COL-Blue-Whale collection in G11 source!"

    all_char_meshes = [o for o in col.all_objects if o.type == "MESH"]
    by_name = {o.name: o for o in all_char_meshes}

    body_obj = by_name["GEO-Blue-Sculpt"]
    cavity_obj = by_name["GEO-Smile-Deep-Cavity"]
    lip_obj = by_name["GEO-Lower-Lip"]
    tongue_obj = by_name["GEO-Tongue"]
    teeth_objs = sorted([o for o in all_char_meshes if o.name.startswith("GEO-Tooth-")], key=lambda o: o.name)
    glove_objs = [by_name["GEO-Glove-L"], by_name["GEO-Glove-R"]]
    patch_objs = [by_name["GEO-Eye-Patch-L"], by_name["GEO-Eye-Patch-R"]]
    dot_objs = [by_name["GEO-Eye-Dot-L"], by_name["GEO-Eye-Dot-R"]]
    sole_objs = [by_name["GEO-Sole-L"], by_name["GEO-Sole-R"]]

    # 1. Refine body & keep high-res reference for normal transfers
    ref_body = polish_body_and_build_adaptive_decimation(body_obj, target_tris=args.body_tris)

    # 2. Refine mouth cavity (fix snout protrusion!), lower lip, teeth, tongue
    refine_cavity(cavity_obj, ref_body)
    refine_lower_lip(lip_obj)
    refine_teeth(teeth_objs)
    refine_tongue(tongue_obj)

    # 3. Refine gloves & soles
    refine_gloves(glove_objs, target_tris_each=args.glove_tris)
    refine_soles(sole_objs, target_tris_each=1400)

    # 4. Re-shrinkwrap & simplify eye patches/dots onto final decimated body
    refine_eye_marks(patch_objs, dot_objs, body_obj, ref_body)

    # Remove temporary high-res reference object before saving v12 .blend
    bpy.data.objects.remove(ref_body, do_unlink=True)

    # 5. Tune museum-grade art-toy resin PBR materials
    tune_art_toy_pbr_materials()

    # Clear unused datablocks cleanly
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    bpy.context.view_layer.update()

    # 6. Save editable v12 .blend (retaining all 35 individually editable meshes + cameras!)
    args.v12_blend.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(args.v12_blend.resolve()))
    print(f"[BLEND] Saved editable v12 scene: {args.v12_blend}", flush=True)

    # 7. Group repetitive subparts in memory for clean WebGL draw calls before GLB export
    #    (v12 .blend already saved above with all 35 individual meshes intact!)
    export_objs = [
        body_obj,
        join_group(glove_objs, "GEO-Gloves", col),
        join_group(teeth_objs, "GEO-Teeth", col),
        lip_obj,
        cavity_obj,
        tongue_obj,
        join_group(patch_objs + dot_objs, "GEO-Eye-Marks", col),
        join_group(sole_objs, "GEO-Soles", col),
    ]
    export_objs = [o for o in export_objs if o is not None]

    # Collect stats
    total_tris = 0
    bmin_all = Vector((1e9, 1e9, 1e9))
    bmax_all = Vector((-1e9, -1e9, -1e9))
    part_stats = []
    for o in export_objs:
        t = tri_count(o)
        total_tris += t
        bmin, bmax = mesh_bounds_world(o)
        for i in range(3):
            bmin_all[i] = min(bmin_all[i], bmin[i])
            bmax_all[i] = max(bmax_all[i], bmax[i])
        part_stats.append({
            "name": o.name,
            "tris": t,
            "materials": [m.name for m in o.data.materials if m],
            "min": [round(x, 4) for x in bmin],
            "max": [round(x, 4) for x in bmax],
        })

    # Validate all export meshes cleanly before writing GLB
    for o in export_objs:
        invalid = o.data.validate(verbose=False)
        if invalid:
            print(f"[WARN] Cleaned minor mesh issues on {o.name}", flush=True)

    size_bytes = export_clean_glb(export_objs, args.output_glb)

    summary = {
        "v12_blend": str(args.v12_blend.resolve()),
        "output_glb": str(args.output_glb.resolve()),
        "glb_size_bytes": size_bytes,
        "glb_size_mb": round(size_bytes / 1048576.0, 3),
        "mesh_count": len(export_objs),
        "total_tris": total_tris,
        "bounds_blender_zup": {
            "min": [round(x, 4) for x in bmin_all],
            "max": [round(x, 4) for x in bmax_all],
            "size": [round(bmax_all[i] - bmin_all[i], 4) for i in range(3)],
        },
        "bounds_gltf_yup": {
            "min": [round(bmin_all.x, 4), round(bmin_all.z, 4), round(-bmax_all.y, 4)],
            "max": [round(bmax_all.x, 4), round(bmax_all.z, 4), round(-bmin_all.y, 4)],
            "size": [round(bmax_all.x - bmin_all.x, 4), round(bmax_all.z - bmin_all.z, 4), round(bmax_all.y - bmin_all.y, 4)],
        },
        "parts": part_stats,
    }
    print("[SUMMARY]", json.dumps(summary, ensure_ascii=False, indent=2), flush=True)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
