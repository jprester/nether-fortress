"""Export the editable Visuals / Collision collections and gameplay markers."""
import argparse
import json
import os
import sys
from pathlib import Path

import bpy


def arguments():
    parser = argparse.ArgumentParser()
    parser.add_argument('--project-root', required=True)
    return parser.parse_args(sys.argv[sys.argv.index('--') + 1:])


def export_collection(collection, path, merge=False, exclude=None, draco=False, group_prop=None):
    """merge batches by material; group_prop additionally keeps objects with different values of that
    custom property apart (e.g. each door leaf) and tags the batch with it as a glTF extra."""
    # Export disposable copies so the editable .blend keeps its modular objects.
    temporary = bpy.data.collections.new('_Export')
    bpy.context.scene.collection.children.link(temporary)
    try:
        bpy.context.view_layer.update()
        buckets = {}
        skip = set(exclude.all_objects) if exclude else set()
        for source in list(collection.all_objects):
            if source.type != 'MESH' or source in skip:
                continue
            key = tuple(slot.material.name if slot.material else '' for slot in source.material_slots)
            if group_prop:
                key = (str(source.get(group_prop, '')),) + key
            buckets.setdefault(key if merge else (source.name,), []).append(source)
        depsgraph = bpy.context.evaluated_depsgraph_get()
        for index, (bucket, sources) in enumerate(buckets.items()):
            vertices, faces, material_indices, smooth = [], [], [], []
            for source in sources:
                evaluated = source.evaluated_get(depsgraph)
                data = evaluated.to_mesh()
                offset = len(vertices)
                vertices.extend(tuple(source.matrix_world @ vertex.co) for vertex in data.vertices)
                reverse = source.matrix_world.determinant() < 0
                for polygon in data.polygons:
                    indices = list(polygon.vertices)
                    if reverse:
                        indices.reverse()
                    faces.append(tuple(offset + vertex for vertex in indices))
                    material_indices.append(polygon.material_index)
                    smooth.append(polygon.use_smooth)
                evaluated.to_mesh_clear()
            data = bpy.data.meshes.new(f'Batch_{index:02d}')
            data.from_pydata(vertices, [], faces)
            for slot in sources[0].material_slots:
                if slot.material:
                    data.materials.append(slot.material)
            for polygon, mat_index in zip(data.polygons, material_indices):
                polygon.material_index = mat_index
            # Keep per-face smoothing: smooth faces share vertices (smaller files, soft rock light).
            data.polygons.foreach_set('use_smooth', smooth)
            data.update()
            # Unmerged exports keep source names (collision proxies are looked up by name at runtime).
            name = data.name if merge else sources[0].name
            if group_prop:
                name = f'{group_prop}_{bucket[0]}_{index:02d}'
            obj = bpy.data.objects.new(name, data)
            if group_prop:
                obj[group_prop] = bucket[0]
            temporary.objects.link(obj)
        bpy.context.view_layer.update()
        bpy.ops.object.select_all(action='DESELECT')
        for obj in temporary.objects:
            obj.select_set(True)
        print(f'Exporting {len(collection.all_objects)} source objects as {len(temporary.objects)} batches')
        staging = path.with_suffix('.exporting.glb')
        bpy.ops.export_scene.gltf(
            filepath=str(staging), export_format='GLB', use_selection=True,
            export_yup=True, export_apply=True, export_extras=True,
            export_animations=False, export_cameras=False, export_lights=False,
            # Draco shrinks dense meshes (the displaced terrain) roughly tenfold.
            export_draco_mesh_compression_enable=draco,
            export_draco_mesh_compression_level=6,
            export_draco_position_quantization=14,
            export_draco_normal_quantization=10,
        )
        os.replace(staging, path)
    finally:
        for obj in list(temporary.objects):
            mesh = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            if mesh.users == 0:
                bpy.data.meshes.remove(mesh)
        bpy.data.collections.remove(temporary)


def export(root):
    out = root / 'public/models'
    out.mkdir(parents=True, exist_ok=True)
    for name in ['Visuals', 'Collision']:
        if name not in bpy.data.collections:
            raise RuntimeError(f'Missing required Blender collection: {name}')
    terrain = bpy.data.collections.get('Terrain')
    # The dense terrain ships separately, Draco-compressed; the architecture stays plain glTF.
    export_collection(bpy.data.collections['Visuals'], out / 'fortress.glb', merge=True, exclude=terrain)
    if terrain:
        export_collection(terrain, out / 'terrain.glb', merge=True, draco=True)
    doors = bpy.data.collections.get('Doors')
    if doors:
        # Moving parts: one batch per leaf and material, tagged so the runtime can hinge them.
        export_collection(doors, out / 'doors.glb', merge=True, group_prop='door_leaf')
    export_collection(bpy.data.collections['Collision'], out / 'collision.glb', merge=False)
    # Streamed areas: furnishings drawn only near their bounds, each in its own file.
    areas = json.loads(bpy.context.scene.get('areas', '[]'))
    for entry in areas:
        export_collection(bpy.data.collections[entry['collection']], out / f"area-{entry['id']}.glb", merge=True)

    def marker(name):
        obj = bpy.data.objects.get(name)
        if obj is None:
            raise RuntimeError(f'Missing gameplay marker: {name}')
        x, y, z = obj.matrix_world.translation
        return [round(x, 5), round(z, 5), round(-y, 5)]

    def markers(prefix):
        return [marker(obj.name) for obj in sorted(bpy.data.objects, key=lambda o: o.name) if obj.name.startswith(prefix)]

    data = {'spawn': marker('PlayerSpawn'), 'end': marker('GateSeal'), 'torches': markers('Torch_'),
            'candles': markers('Candle_'), 'shafts': markers('Shaft_'),
            'units': 'meters', 'source': 'scenes/nether-fortress.blend'}
    for name, key in [('Lectern', 'lectern'), ('KeepDoor', 'keepDoor'), ('Well', 'well'), ('ChapelLight', 'chapelLight')]:
        if bpy.data.objects.get(name):
            data[key] = marker(name)
    data['areas'] = [{'id': a['id'], 'file': f"area-{a['id']}.glb", 'bounds': a['bounds']} for a in areas]
    data['interactables'] = json.loads(bpy.context.scene.get('interactables', '[]'))
    data['apparitions'] = json.loads(bpy.context.scene.get('apparitions', '[]'))
    data['cultists'] = json.loads(bpy.context.scene.get('cultists', '[]'))
    data['nav'] = json.loads(bpy.context.scene.get('nav', '[]'))
    for name, key in [('HollowSource', 'hollow'), ('VigilSpawn', 'vigilSpawn'), ('DojoHollow', 'dojoHollow'), ('DojoSpawn', 'dojoSpawn')]:
        if bpy.data.objects.get(name):
            data[key] = marker(name)
    if 'interiors' in bpy.context.scene:
        # Flat [xMin, xMax, zMin, zMax, fade] groups of five -> one list per interior volume.
        flat = list(bpy.context.scene['interiors'])
        data['interiors'] = [flat[i:i + 5] for i in range(0, len(flat), 5)]
    staging = out / 'level.exporting.json'
    staging.write_text(json.dumps(data, indent=2) + '\n')
    os.replace(staging, out / 'level.json')
    print(f'\nExported fortress.glb, collision.glb and level.json to {out}')


if __name__ == '__main__':
    export(Path(arguments().project_root))
