"""Find z-fighting: faces of different visible objects that are coplanar, face the same way and overlap.

Run:  blender --background scenes/nether-fortress.blend --python scripts/blender/find_zfighting.py
Prints each overlapping pair (object names, plane, overlap area) and exits non-zero if any are found.
"""
import sys
from collections import defaultdict

import bpy
from mathutils import Vector

MIN_AREA = .004          # m^2 of shared surface worth reporting
depsgraph = bpy.context.evaluated_depsgraph_get()
visuals = bpy.data.collections['Visuals']
terrain = bpy.data.collections.get('Terrain')
skip = set(terrain.all_objects) if terrain else set()
doors = bpy.data.collections.get('Doors')
objects = [o for o in visuals.all_objects if o.type == 'MESH' and o not in skip]
objects += [o for o in (doors.all_objects if doors else []) if o.type == 'MESH']

planes = defaultdict(list)   # (normal, offset) -> [(object name, 2D polygon)]
for obj in objects:
    evaluated = obj.evaluated_get(depsgraph)
    mesh = evaluated.to_mesh()
    m = obj.matrix_world
    normal_matrix = m.to_3x3().inverted().transposed()
    for poly in mesh.polygons:
        n = (normal_matrix @ poly.normal).normalized()
        # Faces pointing straight down sit on the ground or inside masses; nobody sees them.
        if n.length < .5 or n.z < -.9:
            continue
        pts = [m @ mesh.vertices[i].co for i in poly.vertices]
        d = n.dot(pts[0])
        key = (round(n.x, 3), round(n.y, 3), round(n.z, 3), round(d, 3))
        # 2D frame on the plane for overlap tests.
        u = n.cross(Vector((0, 0, 1)) if abs(n.z) < .9 else Vector((1, 0, 0))).normalized()
        v = n.cross(u)
        planes[key].append((obj.name, [(p.dot(u), p.dot(v)) for p in pts]))
    evaluated.to_mesh_clear()


def clip(subject, clipper):
    """Sutherland-Hodgman: intersection of two convex polygons (2D)."""
    def inside(p, a, b):
        return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= -1e-9
    def cut(p, q, a, b):
        dx, dy = q[0] - p[0], q[1] - p[1]
        ex, ey = b[0] - a[0], b[1] - a[1]
        den = dx * ey - dy * ex
        if abs(den) < 1e-12:
            return q
        t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / den
        return (p[0] + t * dx, p[1] + t * dy)
    out = subject
    for i in range(len(clipper)):
        a, b = clipper[i], clipper[(i + 1) % len(clipper)]
        src, out = out, []
        for j in range(len(src)):
            p, q = src[j], src[(j + 1) % len(src)]
            if inside(q, a, b):
                if not inside(p, a, b):
                    out.append(cut(p, q, a, b))
                out.append(q)
            elif inside(p, a, b):
                out.append(cut(p, q, a, b))
        if not out:
            return []
    return out


def area(poly):
    return abs(sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1] for i in range(len(poly)))) / 2


def ccw(poly):
    s = sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1] for i in range(len(poly)))
    return poly if s > 0 else poly[::-1]


pairs = defaultdict(float)
for key, faces in planes.items():
    if len({name for name, _ in faces}) < 2:
        continue
    for i in range(len(faces)):
        for j in range(i + 1, len(faces)):
            (na, pa), (nb, pb) = faces[i], faces[j]
            if na == nb:
                continue
            shared = clip(ccw(pa), ccw(pb))
            if len(shared) >= 3:
                a = area(shared)
                if a > MIN_AREA:
                    pairs[(min(na, nb), max(na, nb), key)] += a

def base(name):
    return name.split('.')[0]

summary = defaultdict(lambda: [0, 0.0, None])
for (a, b, key), shared in pairs.items():
    s = summary[(base(a), base(b))]
    s[0] += 1; s[1] += shared; s[2] = s[2] or (a, b, key)
for (a, b), (count, shared, example) in sorted(summary.items(), key=lambda kv: -kv[1][1]):
    ea, eb, key = example
    print(f'ZFIGHT {a:28s} x {b:28s} {count:3d} faces  {shared:7.2f} m2   e.g. {ea} / {eb} plane n=({key[0]},{key[1]},{key[2]}) d={key[3]}')
print(f'ZFIGHT_TOTAL {len(pairs)}')
sys.exit(1 if pairs else 0)
