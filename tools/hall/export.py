"""Bake only visible exhibit meshes. Run from the repository with Blender 4.5 in background mode."""
import sys
from pathlib import Path
import bpy
from mathutils import Matrix

ROOT = Path(__file__).resolve().parents[2]
SOURCE = Path(sys.argv[sys.argv.index('--') + 1])
MODELS = ROOT / "static" / "models"
DEST = MODELS / "hall"
DEST.mkdir(exist_ok=True)


def bake(name, path):
    if path.suffix == '.blend':
        bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=False, use_scripts=False)
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(path))
    if bpy.context.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.view_layer.update()
    meshes = [o for o in bpy.context.scene.objects if o.type in {'MESH', 'CURVE'}
              and not o.hide_render and o.visible_get() and not o.name.startswith(('STUDIO', 'RIG-'))]
    if not meshes:
        raise ValueError(f"No mesh in {path}")
    bpy.ops.object.select_all(action='DESELECT')
    for obj in meshes:
        obj.select_set(True)
        if name == 'whale' and len(obj.data.polygons) > 10000:
            mod = obj.modifiers.new('Game mesh', 'DECIMATE')
            mod.ratio = max(0.054, 3900 / len(obj.data.polygons))
            mod.use_collapse_triangulate = True
    # Evaluate armatures and other modifiers at the artist's saved pose before joining.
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
    print("BAKED", name, len(meshes), tuple(obj.dimensions), [m.name for m in obj.data.materials if m], flush=True)
    path = DEST / (name + '.glb')
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True,
                              export_cameras=False, export_lights=False, export_texcoords=False,
                              export_animations=False, export_skins=False, export_morph=False,
                              export_copyright='北天 · 作品宇宙', export_materials='EXPORT')
    print("WROTE", path, path.stat().st_size, flush=True)


for name, pose in [('freedom', 'rigged_master'), ('burst', 'himat_full_burst')]:
    bake(name, SOURCE / 'Gundam' / 'Freedom' / f'freedom_{pose}_v007.blend')
bake('whale', MODELS / 'blue-whale.glb')
