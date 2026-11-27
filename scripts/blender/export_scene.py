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


def export_collection(collection, path, merge=False, exclude=None, draco=False):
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
            buckets.setdefault(key if merge else (source.name,), []).append(source)
        depsgraph = bpy.context.evaluated_depsgraph_get()
        for index, sources in enumerate(buckets.values()):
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
            obj = bpy.data.objects.new(data.name, data)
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
    export_collection(bpy.data.collections['Collision'], out / 'collision.glb', merge=True)

    def marker(name):
        obj = bpy.data.objects.get(name)
        if obj is None:
            raise RuntimeError(f'Missing gameplay marker: {name}')
        x, y, z = obj.matrix_world.translation
        return [round(x, 5), round(z, 5), round(-y, 5)]

    torches = [marker(obj.name) for obj in bpy.data.objects if obj.name.startswith('Torch_')]
    data = {'spawn': marker('PlayerSpawn'), 'end': marker('GateSeal'), 'torches': torches,
            'units': 'meters', 'source': 'scenes/nether-fortress.blend'}
    staging = out / 'level.exporting.json'
    staging.write_text(json.dumps(data, indent=2) + '\n')
    os.replace(staging, out / 'level.json')
    print(f'\nExported fortress.glb, collision.glb and level.json to {out}')


if __name__ == '__main__':
    export(Path(arguments().project_root))
