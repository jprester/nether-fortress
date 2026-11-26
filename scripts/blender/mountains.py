"""Fit ridges from the bundled mountain library to the terrain layout."""
import bpy
from mathutils import Vector
from math import sin, cos

def fit_mountains(root):
    with bpy.data.libraries.load(str(root/'scenes/mountain-library.blend')) as (available, loaded):
        loaded.meshes = sorted(available.meshes)
    for index, obj in enumerate(sorted(bpy.data.collections['Terrain'].objects, key=lambda o:o.name)):
        if obj.get('ridge_source'):
            continue
        source = loaded.meshes[index % len(loaded.meshes)]
        old = obj.data
        material = old.materials[0]
        lo = Vector([min(v.co[a] for v in old.vertices) for a in range(3)])
        hi = Vector([max(v.co[a] for v in old.vertices) for a in range(3)])
        ridge = source.copy()
        angle = index * 1.37
        for v in ridge.vertices:
            x,y,z = v.co
            v.co = (cos(angle)*x-sin(angle)*y,sin(angle)*x+cos(angle)*y,z)
        bounds = [(min(v.co[a] for v in ridge.vertices),max(v.co[a] for v in ridge.vertices)) for a in range(3)]
        for v in ridge.vertices:
            for a,(low,high) in enumerate(bounds):
                v.co[a] = lo[a]+(hi[a]-lo[a])*(v.co[a]-low)/(high-low)
        ridge.materials.clear()
        ridge.materials.append(material)
        for face in ridge.polygons:
            face.material_index=0
        obj.data=ridge
        obj['ridge_source']=source.name
        if not old.users: bpy.data.meshes.remove(old)
