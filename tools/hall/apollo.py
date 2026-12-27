"""Create the Golden Dragon gallery mesh and Cycles views from the artist's IE_Studio.

Start Blender in background mode with the source .blend and --disable-autoexec.
Only the live process is changed. The source .blend is never written.
"""
import argparse
import json
import math
from pathlib import Path
import sys
import time

import bpy
from mathutils import Vector

cli = argparse.ArgumentParser()
cli.add_argument('job', choices=('probe', 'render', 'mesh'))
cli.add_argument('output', type=Path)
cli.add_argument('--cpu', action='store_true')
args = cli.parse_args(sys.argv[sys.argv.index('--') + 1:])
args.output.mkdir(exist_ok=True, parents=True)
scene = bpy.data.scenes['IE_Studio']
bpy.context.window.scene = scene
scene.frame_set(1)
START = time.monotonic()
TARGET = Vector((0, 0, .56))
DISTANCE = 9
WIDTH = 6.18
# Azimuth is measured in Three.js from +Z towards +X. In Blender +Z is vertical.
RINGS = [(10, 24, 1024, 576), (39, 12, 896, 832), (83, 1, 832, 832)]
PROBES = [(10, 21, 640, 360), (39, 2, 600, 557), (83, 0, 544, 544)]


def configure_cycles(probe):
    scene.render.engine = 'CYCLES'
    cycles = scene.cycles
    if args.cpu:
        cycles.device = 'CPU'
        cycles.denoiser = 'OPENIMAGEDENOISE'
    else:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'OPTIX'
        devices = prefs.get_devices_for_type('OPTIX')
        if not any(d.type == 'OPTIX' for d in devices):
            raise RuntimeError('No OptiX device. Pass --cpu to use CPU rendering.')
        for device in devices:
            device.use = device.type == 'OPTIX'
        print('PREP OptiX', [d.name for d in devices if d.use], flush=True)
        cycles.device = 'GPU'
        cycles.denoiser = 'OPTIX'
    cycles.samples = 12 if probe else 48
    cycles.use_denoising = True
    cycles.use_adaptive_sampling = True
    cycles.adaptive_threshold = .055 if probe else .032
    cycles.adaptive_min_samples = 6 if probe else 12
    cycles.max_bounces = 8
    scene.render.use_persistent_data = True
    scene.render.use_motion_blur = False
    scene.render.film_transparent = True
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.color_depth = '8'
    scene.render.pixel_aspect_x = scene.render.pixel_aspect_y = 1
    scene.render.use_compositing = False
    scene.render.use_sequencer = False
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = -.45
    scene.view_settings.gamma = 1
    # The original floor and light cards still contribute to secondary rays.
    for name in ['IE-StudioFloor', 'IE-StudioCyclorama']:
        scene.objects[name].visible_camera = False
    data = bpy.data.cameras.new('Gallery projection camera')
    data.type = 'PERSP'
    data.sensor_fit = 'HORIZONTAL'
    data.sensor_width = 36
    data.lens = data.sensor_width * DISTANCE / WIDTH
    data.dof.use_dof = False
    camera = bpy.data.objects.new('Gallery projection rig', data)
    scene.collection.objects.link(camera)
    scene.camera = camera
    return camera


def render_views(probe):
    camera = configure_cycles(probe)
    views = PROBES if probe else [(e, i, w, h) for e, n, w, h in RINGS for i in range(n)]
    report = []
    for e, i, w, h in views:
        count = next(n for angle, n, _, _ in RINGS if e == angle)
        a, b = i * math.tau / count, math.radians(e)
        direction = Vector((math.sin(a)*math.cos(b), -math.cos(a)*math.cos(b), math.sin(b)))
        camera.location = TARGET + direction*DISTANCE
        camera.rotation_euler = (-direction).to_track_quat('-Z', 'Y').to_euler()
        scene.render.resolution_x, scene.render.resolution_y = w, h
        filename = ('probe-' if probe else 'v') + f'{e:02}-{i:02}.png'
        scene.render.filepath = str(args.output / filename)
        t = time.monotonic()
        bpy.ops.render.render(write_still=True, scene=scene.name)
        seconds = round(time.monotonic() - t, 3)
        report.append({'image': filename, 'yaw': a, 'pitch': b, 'size': [w, h], 'seconds': seconds})
        print('DONE', filename, seconds, flush=True)
    (args.output / ('probe.json' if probe else 'views.json')).write_text(json.dumps({
        'blender': bpy.app.version_string, 'engine': scene.render.engine, 'device': scene.cycles.device,
        'samples': scene.cycles.samples, 'denoise': scene.cycles.denoiser,
        'color': [scene.view_settings.view_transform, scene.view_settings.look, scene.view_settings.exposure],
        'distance': DISTANCE, 'width': WIDTH, 'target': list(TARGET), 'views': report
    }, indent=2), encoding='utf-8')


def export_shell():
    # The WebGL surface supplies continuous parallax for the pre-rendered views.
    # Keep authored normals and trim, reserving most triangles for the silhouette.
    candidates = [obj for obj in scene.objects if obj.type == 'MESH' and not obj.hide_render
                  and obj.visible_get() and obj.parent and obj.name.startswith('IE-')]
    if len(candidates) < 700:
        raise RuntimeError(f'Incomplete body ({len(candidates)} parts)')
    bpy.ops.object.select_all(action='DESELECT')
    deps = bpy.context.evaluated_depsgraph_get()
    counts = {o.name: sum(len(p.vertices) - 2 for p in o.evaluated_get(deps).data.polygons)
              for o in candidates}
    for obj in candidates:
        n = counts[obj.name]
        group = obj.users_collection[0].name
        ratio = 1
        if group == 'IE_Grilles' and n > 30000:
            # Fine-wire geometry lives in the Cycles photos. Reduce only dense wire grids.
            ratio = .012
        elif n > 3000:
            ratio = max(.15, 1350 / n)
        elif n > 450:
            ratio = .52
        if ratio < 1:
            mod = obj.modifiers.new('Viewport density', 'DECIMATE')
            mod.ratio = ratio
            mod.use_collapse_triangulate = True
        obj.select_set(True)
    print('PREP parts', len(candidates), 'source triangles', sum(counts.values()), flush=True)
    bpy.context.view_layer.objects.active = candidates[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.join()
    body = bpy.context.object
    body.name = 'Apollo IE · Golden Dragon'
    body.data.name = body.name
    body.animation_data_clear()
    body.data.transform(body.matrix_world)
    body.matrix_world.identity()
    # Keep material IDs for the fallback pass; procedural textures stay in the Cycles plates.
    for mat in body.data.materials:
        if mat:
            mat.use_nodes = False
            mat.diffuse_color = (.1, .1, .1, 1)
    bpy.context.view_layer.update()
    print('BAKED', len(body.data.polygons), tuple(body.dimensions), flush=True)
    bpy.ops.export_scene.gltf(filepath=str(args.output / 'apollo.glb'), export_format='GLB',
                              use_selection=True, export_cameras=False, export_lights=False,
                              export_materials='EXPORT', export_texcoords=False, export_animations=False,
                              export_skins=False, export_morph=False, export_copyright='北天 · Apollo IE Golden Dragon')


if args.job == 'mesh':
    export_shell()
else:
    render_views(args.job == 'probe')
print('FINISH', args.job, round(time.monotonic() - START, 2), flush=True)
