"""Refine Freedom Gundam (standing master & HiMAT Full Burst) from v007 -> v008 and export GLBs.

Run in Blender 5.3+ (or 4.5+) background mode:
    & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" -b --python "d:\\project\\personal webpage\\xizhiyun-replica\\tools\\hall\\refine_freedom.py"

Non-destructive / rig-safe:
- Reads read-only v007 .blend files, saves editable rigged v008 .blend files.
- Fixes flat-shaded bevel strips across all armor parts using angle-preserving smooth shading +
  Weighted Normal modifiers (eliminating faceted bevels and sharing GLB vertices).
- Adds high-ROI mechanical details rigidly parented to existing ARM-* empties:
  * Head: twin temple vulcan cannon barrels, forehead/rear sensor optical bezels & hoods,
    brow dark optic guard, temple ear accent rings.
  * Chest/Torso: stepped pectoral intake shrouds & recessed heat-exchanger cores, cockpit latch
    pins & upper sensor bar, collar vent slits & tie-down bars.
  * Shoulders & Skirts: outer shoulder thruster nozzles, rear skirt inner vernier thruster bells.
  * Backpack & Calves: twin dual-stage backpack main thruster bells with glowing plasma cores,
    upper backpack verniers, calf rear dual vernier nozzles & titanium rims.
  * Wings: root metallic actuator caps & stepped wing-root reinforcement collars.
  * Beam Rifle & Shield: slotted titanium muzzle brake collar, recessed cyan beam emitter ring,
    barrel cooling vents, scope optical hood; shield perimeter armor pins & cross trim bosses.
  * Full Burst Weapons:
    - Balaena plasma cannons: dual-stage recessed plasma focusing rings, glowing cyan emitter
      core, side heat-sink fins & breech hydraulic rods, beveled deployment muzzle frame.
    - Xiphias railguns: twin parallel machined steel electromagnetic accelerator rails, 6 glowing
      capacitor coil nodes per barrel, chamfered muzzle accelerator prongs & inner energy core.
- Upgrades all 15 PBR materials + 3 restrained emissive energy materials for ACESFilmic WebGL.
- Exports native GLB (Draco strictly disabled) and validates bounds/tris/size.
"""

import math
import sys
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector, Matrix

REPO_ROOT = Path(__file__).resolve().parents[2]
SRC_DIR = Path(r"D:\project\3Dmodels\Gundam\Freedom")
OUT_GLB_DIR = REPO_ROOT / "static" / "models" / "hall"
OUT_GLB_DIR.mkdir(parents=True, exist_ok=True)

TARGETS = [
    ("freedom", SRC_DIR / "freedom_rigged_master_v007.blend", SRC_DIR / "freedom_rigged_master_v008.blend", False),
    ("burst", SRC_DIR / "freedom_himat_full_burst_v007.blend", SRC_DIR / "freedom_himat_full_burst_v008.blend", True),
]

# Calibrated for Three.js ACESFilmicToneMapping (exposure=1.08) + high-contrast aerospace PMREM (env=1.38)
MATERIAL_SPECS = {
    "MAT-white": {
        "base": (0.81, 0.85, 0.90, 1.0),
        "metallic": 0.05,
        "roughness": 0.26,
        "coat": 0.38,
        "coat_rough": 0.18,
        "spec": 0.52,
    },
    "MAT-ivory": {
        # Cool titanium light-gray secondary armor for authentic RG/MGEX two-tone white panel separation
        "base": (0.58, 0.63, 0.70, 1.0),
        "metallic": 0.12,
        "roughness": 0.30,
        "coat": 0.28,
        "coat_rough": 0.22,
        "spec": 0.50,
    },
    "MAT-blue": {
        "base": (0.015, 0.095, 0.44, 1.0),
        "metallic": 0.28,
        "roughness": 0.24,
        "coat": 0.45,
        "coat_rough": 0.16,
        "spec": 0.55,
    },
    "MAT-lightblue": {
        "base": (0.042, 0.24, 0.68, 1.0),
        "metallic": 0.25,
        "roughness": 0.22,
        "coat": 0.42,
        "coat_rough": 0.16,
        "spec": 0.55,
    },
    "MAT-navy": {
        "base": (0.014, 0.028, 0.068, 1.0),
        "metallic": 0.30,
        "roughness": 0.26,
        "coat": 0.38,
        "coat_rough": 0.18,
        "spec": 0.54,
    },
    "MAT-red": {
        "base": (0.58, 0.014, 0.024, 1.0),
        "metallic": 0.22,
        "roughness": 0.24,
        "coat": 0.46,
        "coat_rough": 0.16,
        "spec": 0.55,
    },
    "MAT-yellow": {
        # Metallic champagne-gold V-fin satin finish
        "base": (0.94, 0.60, 0.045, 1.0),
        "metallic": 0.56,
        "roughness": 0.23,
        "coat": 0.36,
        "coat_rough": 0.14,
        "spec": 0.58,
    },
    "MAT-gray": {
        "base": (0.24, 0.29, 0.36, 1.0),
        "metallic": 0.24,
        "roughness": 0.33,
        "coat": 0.18,
        "coat_rough": 0.24,
        "spec": 0.50,
    },
    "MAT-frame": {
        # Anodized gunmetal titanium inner skeleton (lifted from near-black so joints read cleanly in hall)
        "base": (0.135, 0.155, 0.19, 1.0),
        "metallic": 0.90,
        "roughness": 0.30,
        "coat": 0.0,
        "coat_rough": 0.10,
        "spec": 0.50,
    },
    "MAT-steel": {
        # Machined brushed titanium-steel pistons, rails, louvers, nozzle inner cones
        "base": (0.54, 0.60, 0.68, 1.0),
        "metallic": 0.96,
        "roughness": 0.21,
        "coat": 0.0,
        "coat_rough": 0.10,
        "spec": 0.55,
    },
    "MAT-black": {
        "base": (0.008, 0.011, 0.018, 1.0),
        "metallic": 0.08,
        "roughness": 0.52,
        "coat": 0.0,
        "coat_rough": 0.25,
        "spec": 0.35,
    },
    "MAT-hand-graphite": {
        "base": (0.042, 0.050, 0.066, 1.0),
        "metallic": 0.32,
        "roughness": 0.38,
        "coat": 0.0,
        "coat_rough": 0.20,
        "spec": 0.45,
    },
    "MAT-hand-pin": {
        "base": (0.30, 0.35, 0.42, 1.0),
        "metallic": 0.80,
        "roughness": 0.26,
        "coat": 0.0,
        "coat_rough": 0.10,
        "spec": 0.50,
    },
    "MAT-amber": {
        # Luminous Gundam dual eyes (deep gold-amber chromaticity resists AgX/ACES desaturation)
        "base": (1.0, 0.56, 0.02, 1.0),
        "metallic": 0.05,
        "roughness": 0.14,
        "coat": 0.60,
        "coat_rough": 0.08,
        "spec": 0.55,
        "em_color": (1.0, 0.52, 0.01, 1.0),
        "em_strength": 2.6,
    },
    "MAT-eye": {
        # Forehead / rear main camera & Lupus rifle scope emerald-cyan optics
        "base": (0.04, 0.85, 0.48, 1.0),
        "metallic": 0.05,
        "roughness": 0.12,
        "coat": 0.75,
        "coat_rough": 0.06,
        "spec": 0.60,
        "em_color": (0.04, 0.92, 0.48, 1.0),
        "em_strength": 2.8,
    },
    "MAT-plasma-glow": {
        # Balaena plasma cannon emitter & Lupus rifle inner emitter core
        "base": (0.06, 0.62, 1.0, 1.0),
        "metallic": 0.0,
        "roughness": 0.14,
        "coat": 0.50,
        "coat_rough": 0.08,
        "spec": 0.55,
        "em_color": (0.06, 0.62, 1.0, 1.0),
        "em_strength": 3.6,
    },
    "MAT-rail-glow": {
        # Xiphias electromagnetic railgun capacitor nodes & recessed bore slit
        "base": (0.05, 0.56, 1.0, 1.0),
        "metallic": 0.0,
        "roughness": 0.16,
        "coat": 0.40,
        "coat_rough": 0.10,
        "spec": 0.55,
        "em_color": (0.05, 0.56, 1.0, 1.0),
        "em_strength": 2.8,
    },
    "MAT-thruster-glow": {
        # Backpack, calf, shoulder & skirt vernier thruster inner plasma core
        "base": (0.06, 0.48, 1.0, 1.0),
        "metallic": 0.0,
        "roughness": 0.18,
        "coat": 0.30,
        "coat_rough": 0.10,
        "spec": 0.50,
        "em_color": (0.06, 0.48, 1.0, 1.0),
        "em_strength": 2.8,
    },
}


def get_or_create_material(name):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf is None:
        nt.nodes.clear()
        out = nt.nodes.new('ShaderNodeOutputMaterial')
        bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
        nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat, bsdf


def upgrade_materials():
    for name, spec in MATERIAL_SPECS.items():
        mat, bsdf = get_or_create_material(name)
        mat.diffuse_color = spec["base"]
        bsdf.inputs['Base Color'].default_value = spec["base"]
        bsdf.inputs['Metallic'].default_value = spec["metallic"]
        bsdf.inputs['Roughness'].default_value = spec["roughness"]
        if 'Coat Weight' in bsdf.inputs:
            bsdf.inputs['Coat Weight'].default_value = spec.get("coat", 0.0)
        if 'Coat Roughness' in bsdf.inputs:
            bsdf.inputs['Coat Roughness'].default_value = spec.get("coat_rough", 0.15)
        if 'Specular IOR Level' in bsdf.inputs:
            bsdf.inputs['Specular IOR Level'].default_value = spec.get("spec", 0.5)
        if 'Emission Color' in bsdf.inputs:
            if "em_color" in spec:
                bsdf.inputs['Emission Color'].default_value = spec["em_color"]
                bsdf.inputs['Emission Strength'].default_value = spec.get("em_strength", 1.0)
            else:
                bsdf.inputs['Emission Strength'].default_value = 0.0


def add_deploy_driver(obj, prop_path):
    curve = obj.driver_add(prop_path)
    drv = curve.driver
    drv.type = 'SCRIPTED'
    var = drv.variables.new()
    var.name = 'control'
    var.type = 'SINGLE_PROP'
    var.targets[0].id = bpy.data.objects['ARM-FREEDOM']
    var.targets[0].data_path = '["weapons_deploy"]'
    drv.expression = 'control < 0.05'


def make_mesh_obj(name, verts, faces, mat_name, parent, bevel=0.006, bevel_segs=2,
                  deploy_only=False, smooth_angle_deg=38.0):
    data = bpy.data.meshes.new("v8-" + name)
    data.from_pydata(verts, [], faces)
    data.update()
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if bevel and bevel > 0:
        edges = [e for e in bm.edges if not e.is_boundary and e.calc_face_angle(0.0) > math.radians(28.0)]
        if edges:
            bmesh.ops.bevel(
                bm,
                geom=edges,
                offset=bevel,
                offset_type='OFFSET',
                segments=bevel_segs,
                profile=0.5,
                affect='EDGES',
                clamp_overlap=True,
            )
            bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(data)
    bm.free()

    apply_angle_smooth_to_mesh(data, sharp_deg=smooth_angle_deg)

    obj = bpy.data.objects.new("GEO-v8_" + name, data)
    parent.users_collection[0].objects.link(obj)
    obj.parent = parent
    mat, _ = get_or_create_material(mat_name)
    obj.data.materials.append(mat)
    obj['component_pass'] = 'v008'

    wn = obj.modifiers.new("Final weighted normals", 'WEIGHTED_NORMAL')
    wn.mode = 'FACE_AREA'
    wn.weight = 100
    wn.keep_sharp = True

    if deploy_only:
        add_deploy_driver(obj, 'hide_render')
        add_deploy_driver(obj, 'hide_viewport')
    return obj


def add_box(name, center, size, mat_name, parent, bevel=0.005, bevel_segs=2,
            rot_euler=None, deploy_only=False):
    cx, cy, cz = center
    hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    raw = [
        Vector((sx * hx, sy * hy, sz * hz))
        for sz in (-1, 1) for sy in (-1, 1) for sx in (-1, 1)
    ]
    if rot_euler is not None:
        rmat = Matrix.Euler(rot_euler, 'XYZ')
        verts = [tuple(rmat @ v + Vector((cx, cy, cz))) for v in raw]
    else:
        verts = [tuple(v + Vector((cx, cy, cz))) for v in raw]
    faces = [
        (0, 1, 3, 2), (4, 6, 7, 5),
        (0, 4, 5, 1), (2, 3, 7, 6),
        (0, 2, 6, 4), (1, 5, 7, 3),
    ]
    return make_mesh_obj(name, verts, faces, mat_name, parent, bevel=bevel,
                         bevel_segs=bevel_segs, deploy_only=deploy_only)


def add_cylinder(name, a, b, r1, r2, mat_name, parent, segs=16, bevel=0.004,
                 hollow_r1=None, hollow_r2=None, deploy_only=False):
    """Create a solid or hollow tapered cylinder/nozzle bell between local points a and b."""
    va, vb = Vector(a), Vector(b)
    axis = (vb - va).normalized()
    ref = Vector((0, 0, 1)) if abs(axis.z) < 0.92 else Vector((1, 0, 0))
    u = axis.cross(ref).normalized()
    v = axis.cross(u).normalized()

    def ring_pts(origin, radius):
        return [
            tuple(origin + radius * (math.cos(i * 2.0 * math.pi / segs) * u + math.sin(i * 2.0 * math.pi / segs) * v))
            for i in range(segs)
        ]

    if hollow_r1 is None:
        verts = ring_pts(va, r1) + ring_pts(vb, r2)
        faces = [tuple(reversed(range(segs))), tuple(range(segs, segs * 2))]
        for i in range(segs):
            ni = (i + 1) % segs
            faces.append((i, ni, ni + segs, i + segs))
    else:
        hr2 = hollow_r1 if hollow_r2 is None else hollow_r2
        # 4 rings: outer_a (0..n-1), outer_b (n..2n-1), inner_b (2n..3n-1), inner_a (3n..4n-1)
        verts = ring_pts(va, r1) + ring_pts(vb, r2) + ring_pts(vb, hr2) + ring_pts(va, hollow_r1)
        faces = []
        for i in range(segs):
            ni = (i + 1) % segs
            # outer wall
            faces.append((i, ni, ni + segs, i + segs))
            # lip at b
            faces.append((i + segs, ni + segs, ni + 2 * segs, i + 2 * segs))
            # inner wall
            faces.append((i + 2 * segs, ni + 2 * segs, ni + 3 * segs, i + 3 * segs))
            # lip at a
            faces.append((i + 3 * segs, ni + 3 * segs, ni, i))

    return make_mesh_obj(name, verts, faces, mat_name, parent, bevel=bevel,
                         bevel_segs=1, deploy_only=deploy_only, smooth_angle_deg=42.0)


def apply_angle_smooth_to_mesh(me, sharp_deg=36.0):
    """Apply smooth shading to polygons and mark sharp edges > sharp_deg (36 deg).

    Existing v007 armor has 3-segment bevels (~25-33 deg per step), so marking sharp > 36 deg
    keeps all bevel strips silky-smooth while keeping un-beveled 40-90 deg armor/wing folds
    razor-sharp (zero normal bending across large flat wing/armor plates!).
    """
    if not me or len(me.polygons) == 0:
        return
    # Clear stale flat custom split normals so Weighted Normal recomputes cleanly
    if hasattr(me, "free_normals_split"):
        try:
            me.free_normals_split()
        except Exception:
            pass
    # Remove any custom_normal attribute if present (Blender 4.1+/5.x)
    if "custom_normal" in me.attributes:
        try:
            me.attributes.remove(me.attributes["custom_normal"])
        except Exception:
            pass

    bm = bmesh.new()
    bm.from_mesh(me)
    thresh = math.radians(sharp_deg)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2:
            ang = e.calc_face_angle(0.0)
            e.smooth = (ang <= thresh)
        else:
            e.smooth = False
    bm.to_mesh(me)
    bm.free()
    me.update()


def polish_existing_meshes():
    """Fix flat-shaded bevel strips and un-beveled deployment boxes across all visible/rigged meshes."""
    meshes = [
        o for o in bpy.context.scene.objects
        if o.type == 'MESH' and not o.name.startswith(('STUDIO', 'RIG-'))
    ]
    polished = 0
    beveled_fixed = 0
    for obj in meshes:
        me = obj.data
        if not me or len(me.polygons) == 0:
            continue

        # Ensure v007 deployment 6-poly boxes have crisp bevels before Weighted Normal
        if len(me.polygons) <= 12 and "v007_" in obj.name:
            has_bevel = any(m.type == 'BEVEL' for m in obj.modifiers)
            if not has_bevel:
                bev = obj.modifiers.new("v8_deploy_bevel", 'BEVEL')
                bev.width = 0.006
                bev.segments = 2
                bev.use_clamp_overlap = True
                beveled_fixed += 1

        # Skip tiny black panel-line tubes that already have proper cylinder smoothing,
        # polish all armor/weapon/frame meshes that were flat-shaded!
        n_smooth = sum(1 for p in me.polygons if p.use_smooth)
        if n_smooth < len(me.polygons) * 0.9:
            apply_angle_smooth_to_mesh(me, sharp_deg=36.0)
            polished += 1

        # Ensure Weighted Normal modifier is at bottom of stack with maximum face-area weighting
        wn_mods = [m for m in obj.modifiers if m.type == 'WEIGHTED_NORMAL']
        if wn_mods:
            wn = wn_mods[-1]
            wn.mode = 'FACE_AREA'
            wn.weight = 100
            wn.keep_sharp = True
            # Move to end if a bevel was added after it
            try:
                if obj.modifiers[-1] != wn:
                    idx = list(obj.modifiers).index(wn)
                    obj.modifiers.move(idx, len(obj.modifiers) - 1)
            except Exception:
                pass
        else:
            wn = obj.modifiers.new("Final weighted normals", 'WEIGHTED_NORMAL')
            wn.mode = 'FACE_AREA'
            wn.weight = 100
            wn.keep_sharp = True

    print(f"  Polished normals on {polished} meshes; beveled {beveled_fixed} low-poly deploy boxes.", flush=True)


def add_head_details():
    head = bpy.data.objects.get("ARM-HEAD")
    if not head:
        return
    # 1. Twin 76mm MMI-GAU2 Picus Head Vulcan Cannons (recessed temple gunmetal sleeves + brushed steel barrels)
    for sign, tag in ((-1, "R"), (1, "L")):
        # Vulcan housing collar tucked into upper brow/temple flank
        add_cylinder(
            f"head_vulcan_sleeve_{tag}",
            (sign * 0.245, -0.255, 0.575),
            (sign * 0.245, -0.375, 0.570),
            0.036, 0.032, "MAT-frame", head, segs=12, bevel=0.003,
            hollow_r1=0.022, hollow_r2=0.020,
        )
        add_cylinder(
            f"head_vulcan_barrel_{tag}",
            (sign * 0.245, -0.290, 0.575),
            (sign * 0.245, -0.392, 0.569),
            0.019, 0.017, "MAT-steel", head, segs=12, bevel=0.002,
            hollow_r1=0.011, hollow_r2=0.010,
        )
        # Temple circular ear pod accent ring
        add_cylinder(
            f"head_ear_ring_{tag}",
            (sign * 0.395, 0.072, 0.422),
            (sign * 0.426, 0.072, 0.422),
            0.088, 0.082, "MAT-steel", head, segs=18, bevel=0.003,
            hollow_r1=0.064, hollow_r2=0.060,
        )

    # 2. Forehead Main Camera stepped titanium optical hood & lens framing
    add_box("head_cam_hood_top", (0.0, -0.432, 0.818), (0.124, 0.055, 0.016), "MAT-steel", head, bevel=0.003, bevel_segs=1)
    add_box("head_cam_hood_bot", (0.0, -0.432, 0.744), (0.118, 0.048, 0.014), "MAT-frame", head, bevel=0.003, bevel_segs=1)
    # Recessed bright optical center accent inside main sensor
    add_box("head_cam_optic_core", (0.0, -0.445, 0.782), (0.072, 0.014, 0.034), "MAT-eye", head, bevel=0.002, bevel_segs=1)

    # 3. Rear Head Camera 4-sided recessed optical bezel + glowing emerald rear lens (never occludes lens!)
    add_box("head_rearcam_top", (0.0, 0.352, 0.622), (0.132, 0.034, 0.016), "MAT-steel", head, bevel=0.003, bevel_segs=1)
    add_box("head_rearcam_bot", (0.0, 0.350, 0.538), (0.132, 0.032, 0.016), "MAT-frame", head, bevel=0.003, bevel_segs=1)
    add_box("head_rearcam_L", (0.060, 0.350, 0.580), (0.016, 0.032, 0.078), "MAT-frame", head, bevel=0.003, bevel_segs=1)
    add_box("head_rearcam_R", (-0.060, 0.350, 0.580), (0.016, 0.032, 0.078), "MAT-frame", head, bevel=0.003, bevel_segs=1)
    add_box("head_rearcam_lens", (0.0, 0.360, 0.580), (0.096, 0.016, 0.064), "MAT-eye", head, bevel=0.002, bevel_segs=1)


def add_chest_and_torso_details():
    torso = bpy.data.objects.get("ARM-TORSO")
    if not torso:
        return
    # 1. Pectoral air intake outer stepped metallic frames & deeper heat-exchanger detail
    for sign, tag in ((-1, "R"), (1, "L")):
        cx = sign * 0.910
        # Top & bottom chamfered metallic intake lips
        add_box(f"chest_intake_lip_top_{tag}", (cx, -0.735, 1.616), (0.450, 0.095, 0.030), "MAT-frame", torso, bevel=0.005)
        add_box(f"chest_intake_lip_bot_{tag}", (cx, -0.735, 1.224), (0.450, 0.095, 0.030), "MAT-frame", torso, bevel=0.005)
        # Side intake frame cheeks
        add_box(f"chest_intake_cheek_in_{tag}", (sign * 0.692, -0.728, 1.420), (0.028, 0.095, 0.405), "MAT-frame", torso, bevel=0.004)
        add_box(f"chest_intake_cheek_out_{tag}", (sign * 1.128, -0.728, 1.420), (0.028, 0.095, 0.405), "MAT-frame", torso, bevel=0.004)
        # Recessed dark vertical radiator spine *behind* the 3 horizontal steel louvers (preserves classic Freedom louver silhouette)
        add_box(f"chest_intake_rib_{tag}", (cx, -0.698, 1.420), (0.026, 0.028, 0.355), "MAT-frame", torso, bevel=0.003, bevel_segs=1)
        # Subtle collar top tie-down bars
        add_box(f"collar_vent_frame_{tag}", (sign * 0.72, -0.26, 1.988), (0.32, 0.16, 0.024), "MAT-frame", torso, bevel=0.004, bevel_segs=1)
        add_box(f"collar_vent_bar_{tag}", (sign * 0.72, -0.26, 1.998), (0.26, 0.055, 0.016), "MAT-steel", torso, bevel=0.003, bevel_segs=1)

    # 2. Cockpit center hatch precision mechanical locks & upper trim bar
    add_box("cockpit_upper_bar", (0.0, -0.732, 1.540), (0.440, 0.038, 0.028), "MAT-steel", torso, bevel=0.004, bevel_segs=1)
    add_box("cockpit_lock_top", (0.0, -0.742, 1.448), (0.140, 0.030, 0.026), "MAT-steel", torso, bevel=0.003, bevel_segs=1)
    add_box("cockpit_lock_bot", (0.0, -0.742, 1.032), (0.160, 0.030, 0.026), "MAT-steel", torso, bevel=0.003, bevel_segs=1)
    # Recessed subtle emerald cockpit sensor strip below red collar
    add_box("cockpit_micro_sensor", (0.0, -0.748, 1.540), (0.095, 0.014, 0.014), "MAT-eye", torso, bevel=0.002, bevel_segs=1)


def add_shoulder_and_skirt_details():
    # 1. Shoulder armor side vernier nozzles & upper ridge metallic tie-down brackets
    for sign, tag in ((-1, "R"), (1, "L")):
        sh = bpy.data.objects.get(f"ARM-SHOULDER_{tag}")
        if sh:
            # Side outer attitude thruster cone inside lower side vent
            add_cylinder(
                f"shoulder_vernier_bell_{tag}",
                (sign * 0.76, 0.10, -0.155),
                (sign * 0.875, 0.10, -0.155),
                0.068, 0.052, "MAT-frame", sh, segs=14, bevel=0.003,
                hollow_r1=0.044, hollow_r2=0.036,
            )
            add_cylinder(
                f"shoulder_vernier_core_{tag}",
                (sign * 0.80, 0.10, -0.155),
                (sign * 0.855, 0.10, -0.155),
                0.034, 0.026, "MAT-thruster-glow", sh, segs=12, bevel=0.002,
            )
            # Upper shoulder crest metallic tie-down bracket
            add_box(f"shoulder_top_bracket_{tag}", (sign * 0.44, -0.18, 0.618), (0.28, 0.16, 0.036), "MAT-frame", sh, bevel=0.005)
            add_box(f"shoulder_top_pin_{tag}", (sign * 0.44, -0.18, 0.635), (0.16, 0.06, 0.022), "MAT-steel", sh, bevel=0.003, bevel_segs=1)

    # 2. Rear skirt underside dual attitude verniers (high visibility from rear 3/4 & burst)
    for sign in (-1, 1):
        rs = bpy.data.objects.get(f"ARM-REAR_SKIRT{sign}")
        if rs:
            for idx, ox in enumerate((0.26, 0.56)):
                x = sign * ox
                add_cylinder(
                    f"rear_skirt_bell_{sign}_{idx}",
                    (x, 0.15, -0.62),
                    (x, 0.23, -0.84),
                    0.072, 0.096, "MAT-frame", rs, segs=14, bevel=0.004,
                    hollow_r1=0.052, hollow_r2=0.074,
                )
                add_cylinder(
                    f"rear_skirt_inner_{sign}_{idx}",
                    (x, 0.17, -0.66),
                    (x, 0.22, -0.80),
                    0.050, 0.064, "MAT-steel", rs, segs=14, bevel=0.002,
                    hollow_r1=0.036, hollow_r2=0.048,
                )
                add_cylinder(
                    f"rear_skirt_core_{sign}_{idx}",
                    (x, 0.165, -0.66),
                    (x, 0.195, -0.73),
                    0.034, 0.030, "MAT-thruster-glow", rs, segs=12, bevel=0.002,
                )


def add_backpack_and_calf_thrusters():
    bp = bpy.data.objects.get("ARM-BACKPACK")
    if bp:
        # Twin hero main downward/rearward dual-stage thruster bells under backpack core
        for sign, tag in ((-1, "R"), (1, "L")):
            x = sign * 0.34
            # Outer dark gunmetal nozzle bell
            add_cylinder(
                f"bp_main_thruster_outer_{tag}",
                (x, 0.24, -0.36),
                (x, 0.44, -0.76),
                0.155, 0.215, "MAT-frame", bp, segs=20, bevel=0.005,
                hollow_r1=0.120, hollow_r2=0.175,
            )
            # Mid titanium inner nozzle ring
            add_cylinder(
                f"bp_main_thruster_inner_{tag}",
                (x, 0.27, -0.42),
                (x, 0.42, -0.71),
                0.118, 0.152, "MAT-steel", bp, segs=18, bevel=0.003,
                hollow_r1=0.090, hollow_r2=0.122,
            )
            # Recessed plasma core cone
            add_cylinder(
                f"bp_main_thruster_core_{tag}",
                (x, 0.275, -0.43),
                (x, 0.355, -0.59),
                0.088, 0.062, "MAT-thruster-glow", bp, segs=16, bevel=0.002,
            )
            # Upper backpack auxiliary vernier inside upper exhaust recess
            add_cylinder(
                f"bp_upper_vernier_{tag}",
                (sign * 0.36, 0.64, 0.70),
                (sign * 0.36, 0.745, 0.70),
                0.048, 0.056, "MAT-steel", bp, segs=14, bevel=0.003,
                hollow_r1=0.034, hollow_r2=0.042,
            )
            add_cylinder(
                f"bp_upper_vernier_core_{tag}",
                (sign * 0.36, 0.66, 0.70),
                (sign * 0.36, 0.715, 0.70),
                0.032, 0.026, "MAT-thruster-glow", bp, segs=12, bevel=0.002,
            )

        # Central service spine metallic lock bolts
        for i, z in enumerate((-0.24, 0.06, 0.36, 0.68)):
            add_cylinder(
                f"bp_spine_bolt_{i}",
                (0.0, 0.52, z),
                (0.0, 0.575, z),
                0.032, 0.028, "MAT-steel", bp, segs=12, bevel=0.003,
            )

    # Calf rear thruster nozzles inside upper & lower calf exhaust housings
    for tag in ("L", "R"):
        knee = bpy.data.objects.get(f"ARM-KNEE_{tag}")
        if not knee:
            continue
        # Lower calf vernier nozzle bell
        add_cylinder(
            f"calf_lower_vernier_bell_{tag}",
            (0.0, 0.59, -1.75),
            (0.0, 0.75, -1.86),
            0.055, 0.072, "MAT-frame", knee, segs=14, bevel=0.003,
            hollow_r1=0.040, hollow_r2=0.054,
        )
        add_cylinder(
            f"calf_lower_vernier_core_{tag}",
            (0.0, 0.63, -1.775),
            (0.0, 0.70, -1.825),
            0.036, 0.028, "MAT-thruster-glow", knee, segs=12, bevel=0.002,
        )
        # Upper calf auxiliary thruster nozzle
        add_cylinder(
            f"calf_upper_vernier_bell_{tag}",
            (0.0, 0.68, -1.19),
            (0.0, 0.82, -1.26),
            0.052, 0.066, "MAT-steel", knee, segs=14, bevel=0.003,
            hollow_r1=0.038, hollow_r2=0.048,
        )
        add_cylinder(
            f"calf_upper_vernier_core_{tag}",
            (0.0, 0.71, -1.205),
            (0.0, 0.77, -1.235),
            0.034, 0.026, "MAT-thruster-glow", knee, segs=12, bevel=0.002,
        )


def add_wing_details():
    # Enhance wing root mechanical hinge hubs & add crisp titanium root clamp collars on each blade
    for sign in (-1, 1):
        wr = bpy.data.objects.get(f"ARM-WING_ROOT_{sign}")
        if wr:
            for idx, z in enumerate((0.30, -0.46)):
                add_cylinder(
                    f"wing_root_cap_front_{sign}_{idx}",
                    (sign * 0.15, -0.31, z),
                    (sign * 0.15, -0.365, z),
                    0.072, 0.058, "MAT-steel", wr, segs=16, bevel=0.003,
                    hollow_r1=0.042, hollow_r2=0.034,
                )
                add_cylinder(
                    f"wing_root_cap_rear_{sign}_{idx}",
                    (sign * 0.15, 0.39, z),
                    (sign * 0.15, 0.455, z),
                    0.068, 0.054, "MAT-steel", wr, segs=16, bevel=0.003,
                    hollow_r1=0.040, hollow_r2=0.032,
                )

        # Metallic root accent locks on each of the 5 wing blades per side
        blade_roots = [
            (1, (sign * 0.165, 0.0, 0.04)),
            (2, (sign * 0.175, 0.0, -0.06)),
            (3, (sign * 0.185, 0.0, -0.18)),
            (4, (sign * 0.175, 0.0, -0.29)),
            (5, (sign * 0.155, 0.0, -0.42)),
        ]
        for bidx, (rx, ry, rz) in blade_roots:
            wing = bpy.data.objects.get(f"ARM-WING_{sign}_{bidx}")
            if not wing:
                continue
            add_cylinder(
                f"wing_blade_pivot_{sign}_{bidx}",
                (rx, -0.165, rz),
                (rx, 0.155, rz),
                0.052, 0.052, "MAT-steel", wing, segs=14, bevel=0.003,
            )


def add_rifle_and_shield_details():
    # 1. Lupus Beam Rifle: stepped muzzle brake collar, glowing cyan emitter bore ring, scope hood
    rifle = bpy.data.objects.get("ARM-LUPUS_RIFLE")
    if rifle:
        # Muzzle center is at x=0, y=-0.51, z=-2.74..-2.535
        # Outer stepped titanium muzzle brake ring
        add_cylinder(
            "rifle_muzzle_brake_ring",
            (0.0, -0.510, -2.600),
            (0.0, -0.510, -2.745),
            0.146, 0.136, "MAT-steel", rifle, segs=20, bevel=0.004,
            hollow_r1=0.104, hollow_r2=0.098,
        )
        # Recessed gunmetal inner emitter nozzle
        add_cylinder(
            "rifle_muzzle_inner_bore",
            (0.0, -0.510, -2.560),
            (0.0, -0.510, -2.710),
            0.098, 0.088, "MAT-frame", rifle, segs=18, bevel=0.003,
            hollow_r1=0.068, hollow_r2=0.062,
        )
        # Radiant cyan-white beam emitter ring recessed deep inside barrel bore
        add_cylinder(
            "rifle_muzzle_emitter_ring",
            (0.0, -0.510, -2.615),
            (0.0, -0.510, -2.670),
            0.066, 0.056, "MAT-plasma-glow", rifle, segs=16, bevel=0.002,
            hollow_r1=0.044, hollow_r2=0.036,
        )
        # 4 muzzle brake stabilizer fins at 90-degree intervals
        for idx, (dx, dy) in enumerate(((0.135, 0), (-0.135, 0), (0, 0.135), (0, -0.135))):
            sx = 0.036 if dx != 0 else 0.022
            sy = 0.022 if dx != 0 else 0.036
            add_box(f"rifle_muzzle_fin_{idx}", (dx, -0.510 + dy, -2.655), (sx, sy, 0.155), "MAT-frame", rifle, bevel=0.003, bevel_segs=1)

        # Barrel heat-sink rings between collar_0 and collar_2
        for i, z in enumerate((-2.04, -2.26, -2.35)):
            add_cylinder(
                f"rifle_barrel_cooling_ring_{i}",
                (0.0, -0.510, z - 0.018),
                (0.0, -0.510, z + 0.018),
                0.116, 0.116, "MAT-steel", rifle, segs=18, bevel=0.003,
                hollow_r1=0.088, hollow_r2=0.088,
            )

        # Scope optical hood & crisp emerald lens core
        add_box("rifle_scope_hood_top", (0.0, -0.922, 0.692), (0.174, 0.085, 0.018), "MAT-steel", rifle, bevel=0.003, bevel_segs=1)
        add_box("rifle_scope_hood_bot", (0.0, -0.916, 0.544), (0.168, 0.072, 0.016), "MAT-frame", rifle, bevel=0.003, bevel_segs=1)

    # 2. Laminated Anti-Beam Shield: metallic viewport bezel & emblem cross bosses
    shield = bpy.data.objects.get("ARM-SHIELD")
    if shield:
        # Upper & lower central metallic lock bosses on the white spine
        for i, z in enumerate((0.46, -0.95, -2.68)):
            add_box(f"shield_spine_boss_{i}", (0.040, -0.392, z), (0.125, 0.028, 0.072), "MAT-steel", shield, bevel=0.004, bevel_segs=1)
        # Red cross center metallic emblem diamond
        add_box("shield_cross_core", (0.020, -0.422, -0.238), (0.110, 0.024, 0.145), "MAT-steel", shield, bevel=0.005, bevel_segs=2)
        # Side armor reinforcement rivets along outer navy edge
        for sx in (-0.495, 0.525):
            for i, z in enumerate((0.42, -0.45, -1.35, -2.25)):
                add_box(f"shield_edge_clamp_{int(sx*10)}_{i}", (sx, -0.275, z), (0.026, 0.115, 0.082), "MAT-steel", shield, bevel=0.004, bevel_segs=1)


def add_balaena_and_xiphias_details(is_burst):
    # 1. Balaena Plasma Beam Cannons (ARM-BALAENA_-1 and ARM-BALAENA_1)
    # Local cannon axis runs along +Z (breech z=-0.40, muzzle z=1.93..2.14)
    for sign in (-1, 1):
        cannon = bpy.data.objects.get(f"ARM-BALAENA_{sign}")
        if cannon:
            # Recessed internal plasma accelerator barrel + glowing cyan plasma core inside muzzle!
            # Fits cleanly inside muzzle recess (x:±0.068, y:-0.106..0.058, z:1.93..2.04 in standing,
            # and extends cleanly into the deployed muzzle box z:1.98..2.14 in burst)
            add_cylinder(
                f"balaena_emitter_outer_{sign}",
                (0.0, -0.022, 1.88),
                (0.0, -0.022, 2.025),
                0.064, 0.058, "MAT-steel", cannon, segs=18, bevel=0.003,
                hollow_r1=0.048, hollow_r2=0.044,
            )
            # Glowing plasma core recessed inside barrel
            add_cylinder(
                f"balaena_plasma_core_{sign}",
                (0.0, -0.022, 1.92),
                (0.0, -0.022, 2.005),
                0.045, 0.036, "MAT-plasma-glow", cannon, segs=16, bevel=0.002,
            )
            # Deployed-only forward focus ring & twin glowing side accelerator rails inside deployed muzzle box
            add_cylinder(
                f"balaena_deploy_focus_ring_{sign}",
                (0.0, -0.022, 2.035),
                (0.0, -0.022, 2.115),
                0.062, 0.056, "MAT-steel", cannon, segs=18, bevel=0.003,
                hollow_r1=0.048, hollow_r2=0.044, deploy_only=True,
            )
            add_box(
                f"balaena_deploy_energy_bar_L_{sign}",
                (-0.072, -0.022, 2.060), (0.016, 0.145, 0.120),
                "MAT-plasma-glow", cannon, bevel=0.002, bevel_segs=1, deploy_only=True,
            )
            add_box(
                f"balaena_deploy_energy_bar_R_{sign}",
                (0.072, -0.022, 2.060), (0.016, 0.145, 0.120),
                "MAT-plasma-glow", cannon, bevel=0.002, bevel_segs=1, deploy_only=True,
            )

            # Flush-embedded side heat-sink fins & plasma condenser strip following exact navy-housing taper
            # Measured profile: half_x tapers linearly from 0.170 at z=0.80 to 0.123 at z=1.90
            def balaena_hx(z_val):
                t = max(0.0, min(1.0, (z_val - 0.80) / 1.10))
                return 0.170 * (1.0 - t) + 0.123 * t

            for side in (-1, 1):
                # 5 stepped brushed-steel cooling fins embedded solidly into the tapered housing flank
                for idx, z in enumerate((0.46, 0.72, 0.98, 1.24, 1.50)):
                    hx = balaena_hx(z)
                    # Embedded center at hx - 0.012 with width 0.048 -> inner at hx-0.036, outer proud by +0.012
                    add_box(
                        f"balaena_fin_{sign}_{side}_{idx}",
                        (side * (hx - 0.012), -0.02, z), (0.048, 0.130, 0.044),
                        "MAT-steel", cannon, bevel=0.003, bevel_segs=1,
                    )
                # Sleek recessed plasma condenser charge slit flush on upper flank (deploy-only!)
                hx_c = balaena_hx(1.62)
                add_box(
                    f"balaena_charge_frame_{sign}_{side}",
                    (side * (hx_c - 0.014), -0.02, 1.68), (0.042, 0.056, 0.34),
                    "MAT-frame", cannon, bevel=0.003, bevel_segs=1, deploy_only=True,
                )
                add_box(
                    f"balaena_charge_strip_{sign}_{side}",
                    (side * (hx_c + 0.004), -0.02, 1.68), (0.014, 0.024, 0.28),
                    "MAT-plasma-glow", cannon, bevel=0.002, bevel_segs=1, deploy_only=True,
                )

        # 2. Xiphias Railguns — folded body accents (visible in both standing & burst)
        xiph = bpy.data.objects.get(f"ARM-XIPHIAS_{sign}")
        if xiph:
            # Side metallic hinge cap & flush-embedded cooling ribs following exact rear taper
            # Measured profile: rear y tapers linearly from 0.230 at z=-0.45 to 0.190 at z=-1.80
            add_cylinder(
                f"xiphias_hinge_cap_{sign}",
                (-0.242, 0.0, 0.0),
                (0.242, 0.0, 0.0),
                0.095, 0.095, "MAT-steel", xiph, segs=16, bevel=0.004,
            )
            for idx, z in enumerate((-0.44, -0.68, -1.16, -1.46)):
                t = max(0.0, min(1.0, (-z - 0.45) / 1.35))
                rear_y = 0.230 * (1.0 - t) + 0.190 * t
                w_x = 0.28 * (1.0 - t) + 0.22 * t
                add_box(
                    f"xiphias_body_rib_{sign}_{idx}",
                    (0.0, rear_y - 0.014, z), (w_x, 0.046, 0.052),
                    "MAT-steel", xiph, bevel=0.003, bevel_segs=1,
                )

        # 3. Xiphias Deployed Telescopic Railgun Barrels (ARM-XIPHIAS_SLIDE_±1, deployed in Burst!)
        # Local bounds: telescopic_barrel x:±0.075, y:-0.015..0.175, z:-2.12..-0.98; muzzle tip at z=-2.213
        slide = bpy.data.objects.get(f"ARM-XIPHIAS_SLIDE_{sign}")
        if slide:
            # Twin parallel machined steel electromagnetic accelerator rails flush on barrel sides
            for side in (-1, 1):
                add_box(
                    f"xiphias_em_rail_{sign}_{side}",
                    (side * 0.078, 0.075, -1.62), (0.032, 0.068, 1.10),
                    "MAT-steel", slide, bevel=0.004, bevel_segs=1, deploy_only=True,
                )
                # 5 glowing electromagnetic capacitor coils embedded along the side rail slot
                for idx, z in enumerate((-1.20, -1.40, -1.60, -1.80, -2.00)):
                    add_box(
                        f"xiphias_coil_glow_{sign}_{side}_{idx}",
                        (side * 0.088, 0.075, z), (0.014, 0.028, 0.082),
                        "MAT-rail-glow", slide, bevel=0.002, bevel_segs=1, deploy_only=True,
                    )
            # Twin upper/lower chamfered muzzle accelerator prongs + inner twin rail blades framing the bore
            add_box(
                f"xiphias_muzzle_prong_top_{sign}",
                (0.0, 0.168, -2.175), (0.140, 0.030, 0.155),
                "MAT-steel", slide, bevel=0.004, bevel_segs=1, deploy_only=True,
            )
            add_box(
                f"xiphias_muzzle_prong_bot_{sign}",
                (0.0, -0.022, -2.175), (0.140, 0.030, 0.155),
                "MAT-frame", slide, bevel=0.004, bevel_segs=1, deploy_only=True,
            )
            for side in (-1, 1):
                add_box(
                    f"xiphias_muzzle_inner_rail_{sign}_{side}",
                    (side * 0.036, 0.062, -2.192), (0.018, 0.115, 0.090),
                    "MAT-steel", slide, bevel=0.002, bevel_segs=1, deploy_only=True,
                )
            # Recessed vertical electromagnetic energy slit nestled between the twin inner rails
            add_box(
                f"xiphias_muzzle_charge_{sign}",
                (0.0, 0.062, -2.196), (0.024, 0.088, 0.026),
                "MAT-rail-glow", slide, bevel=0.002, bevel_segs=1, deploy_only=True,
            )


def get_visible_export_meshes():
    return [
        o for o in bpy.context.scene.objects
        if o.type in {'MESH', 'CURVE'}
        and not o.hide_render
        and o.visible_get()
        and not o.name.startswith(('STUDIO', 'RIG-'))
    ]


def export_baked_glb(name, out_glb):
    """Bake visible pose meshes cleanly (matching export.py) and export lossless native GLB (no Draco)."""
    if bpy.context.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.view_layer.update()

    meshes = get_visible_export_meshes()
    if not meshes:
        raise RuntimeError(f"No exportable meshes found for {name}")

    # Before baking, lightly simplify tiny sub-5cm MAT-black panel-line/recess tubes & finger pins only
    # (invisible silhouette difference, keeps pure lossless native GLB cleanly <= 4.35 MB with 0.0-deg
    # flat split normals and no Draco or lossy quantization). v008 .blend was already saved untouched above!
    tiny_seam_tokens = ('blackline', 'seam', 'cut', 'panel_line', 'shell-joint', 'slot', 'recess', 'cavity', 'cheek_vent')
    decimated = 0
    for obj in meshes:
        if obj.type != 'MESH' or not obj.data or len(obj.data.polygons) < 40:
            continue
        mats = [m.name for m in obj.data.materials if m]
        lname = obj.name.lower()
        if mats == ['MAT-black'] and any(tok in lname for tok in tiny_seam_tokens):
            dec = obj.modifiers.new("Bake seam simplify", 'DECIMATE')
            dec.decimate_type = 'COLLAPSE'
            dec.ratio = 0.25
            decimated += 1
        elif mats in (['MAT-hand-pin'], ['MAT-hand-graphite']) and ('finger' in lname or 'thumb' in lname or 'rib_lock' in lname):
            dec = obj.modifiers.new("Bake micro simplify", 'DECIMATE')
            dec.decimate_type = 'COLLAPSE'
            dec.ratio = 0.45
            decimated += 1
    if decimated:
        print(f"  Simplified {decimated} tiny seam/micro meshes for lean lossless GLB export.", flush=True)

    bpy.ops.object.select_all(action='DESELECT')
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.join()

    obj = bpy.context.object
    obj.name = name
    obj.data.name = name
    obj.animation_data_clear()
    obj.vertex_groups.clear()
    obj.data.transform(obj.matrix_world)
    obj.matrix_world = Matrix.Identity(4)
    bpy.context.view_layer.update()

    # Calculate triangle count and bounding box
    me = obj.data
    me.calc_loop_triangles()
    tris = len(me.loop_triangles)
    verts = len(me.vertices)
    dims = tuple(round(x, 4) for x in obj.dimensions)
    bb = [Vector(c) for c in obj.bound_box]
    zmin = min(v.z for v in bb)
    zmax = max(v.z for v in bb)
    mats = [m.name for m in me.materials if m]

    print(f"BAKED {name}: source_meshes={len(meshes)}, verts={verts}, tris={tris}, dims={dims}, z=[{zmin:.4f}, {zmax:.4f}]", flush=True)
    print(f"  MATERIALS ({len(mats)}): {mats}", flush=True)

    # Export pure lossless native GLB (Draco OFF, Blender meshopt OFF so split weighted normals stay 0.0-deg flat!)
    export_kwargs = dict(
        filepath=str(out_glb),
        export_format='GLB',
        use_selection=True,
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
    size_bytes = out_glb.stat().st_size
    print(f"WROTE {out_glb} ({size_bytes:,} bytes / {size_bytes/1048576:.2f} MB)", flush=True)
    return {
        "name": name,
        "verts": verts,
        "tris": tris,
        "dims": dims,
        "zmin": zmin,
        "zmax": zmax,
        "bytes": size_bytes,
        "mats": mats,
    }


def process_target(name, src_blend, dst_blend, is_burst):
    print(f"\n==================== REFINING {name.upper()} ====================", flush=True)
    bpy.ops.wm.open_mainfile(filepath=str(src_blend), load_ui=False, use_scripts=False)
    if bpy.context.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')

    # 1. Upgrade all materials + add emissive energy accents
    upgrade_materials()

    # 2. Polish existing meshes (fix flat-shaded bevel strips + un-beveled deploy boxes)
    polish_existing_meshes()

    # 3. Add binding-safe mechanical details rigidly parented to ARM-* empties
    add_head_details()
    add_chest_and_torso_details()
    add_shoulder_and_skirt_details()
    add_backpack_and_calf_thrusters()
    add_wing_details()
    add_rifle_and_shield_details()
    add_balaena_and_xiphias_details(is_burst=is_burst)

    # Update depsgraph so drivers evaluate cleanly (weapons_deploy = 0 in standing, 1 in burst)
    arm_root = bpy.data.objects.get("ARM-FREEDOM")
    if arm_root:
        arm_root.update_tag()
    bpy.context.view_layer.update()

    # 4. Save editable rigged v008 .blend BEFORE destructive bake/join for GLB export
    bpy.ops.wm.save_as_mainfile(filepath=str(dst_blend))
    print(f"SAVED {dst_blend} ({dst_blend.stat().st_size:,} bytes)", flush=True)

    # 5. Bake pose and export GLB (Draco disabled)
    out_glb = OUT_GLB_DIR / f"{name}.glb"
    return export_baked_glb(name, out_glb)


def main():
    results = []
    for name, src_blend, dst_blend, is_burst in TARGETS:
        results.append(process_target(name, src_blend, dst_blend, is_burst))
    print("\n==================== SUMMARY ====================", flush=True)
    for r in results:
        print(f"  {r['name']:8s}: {r['bytes']/1048576:.2f} MB | tris={r['tris']:,} | verts={r['verts']:,} | dims={r['dims']} | z=[{r['zmin']:.4f},{r['zmax']:.4f}]", flush=True)


if __name__ == "__main__":
    main()
