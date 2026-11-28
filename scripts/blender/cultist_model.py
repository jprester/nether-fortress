"""Build public/models/cultist.glb: a rigged Mixamo body dressed as a cultist, with its animation clips.

Run with `npm run cultist:build`. Sources (outside the repo, in the Mixamo folder; MIXAMO_DIR overrides):

- **Body:** Mixamo's Mannequin (`Mannequin/Ch36_nonPBR.fbx`), else a plain human stand-in. Only the hands and feet
  are kept: the rest is hidden by the robe, and the hood and mask are added in code (src/cultist-rig.ts).
- **Clips:** the first file found in each list of CLIPS below. Clips with no file are left out; the game poses
  those itself (src/cultist-rig.ts).

The robe is generated: the body's torso and arms smoothed and pushed out (so it keeps their skinning), plus a
flared skirt whose weights come from the nearest body vertices, blended toward the hips and smoothed.
"""
import bpy, bmesh, math, os, re, sys
from mathutils import Vector, kdtree

ROOT = sys.argv[sys.argv.index('--project-root') + 1] if '--project-root' in sys.argv else os.getcwd()
MIX = os.environ.get('MIXAMO_DIR', '/Users/jankoprester/Projects/3d-modeling/blender/models/CHARACTERS/MIXAMO')
OUT = os.path.join(ROOT, 'public/models/cultist.glb')

BODY = ['Mannequin/Ch36_nonPBR.fbx', 'Leonard/Ch31_nonPBR.fbx']
# Clip name -> source files, the first that exists wins.
CLIPS = {
    'idle': ['Mannequin/Idle.fbx', 'Paladin/Idle.fbx'],
    'walk': ['Mannequin/Walking.fbx', 'Paladin/Walking.fbx'],
    'run': ['Mannequin/Running.fbx', 'Swat-guy/animations/run.fbx'],
    'strike': ['Mannequin/Stable Sword Outward Slash.fbx', 'Paladin/One Hand Sword Combo.fbx'],
    'ring': ['Mannequin/Ring.fbx', 'Maynard/Standing 1H Magic Attack 01.fbx'],
    'pray': ['Mannequin/Praying.fbx'],
    'death': ['Mannequin/Falling Back Death.fbx'],
    'stunned': ['Mannequin/Getting Hit.fbx'],
    'search': ['Mannequin/search.fbx'],
    'cower': ['Mannequin/Terrified.fbx'],
}
# Frame ranges to keep from long clips (the first blow of the Paladin's sword combo).
TRIM = {'One Hand Sword Combo.fbx': (1, 40)}
# Clips that keep their travel over the ground: the game does not move a falling body.
TRAVEL = {'death'}

def clean(name): return re.sub(r'^mixamorig\d*:', '', name)

def find_base():
    return next(os.path.join(MIX, f) for f in BODY if os.path.exists(os.path.join(MIX, f)))

def import_fbx(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path)
    return [o for o in bpy.data.objects if o not in before]

def rename_bones(arm):
    for b in arm.data.bones: b.name = clean(b.name)   # also fixes the paths in its action

def fcurves(action):
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags: yield from bag.fcurves

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30

# --- The body --------------------------------------------------------------------------------------------------
base_path = find_base()
print('cultist: body from', base_path)
objs = import_fbx(base_path)
arm = next(o for o in objs if o.type == 'ARMATURE')
arm.name = 'Cultist'
rename_bones(arm)
meshes = [o for o in objs if o.type == 'MESH']
body = next((o for o in meshes if o.name.lower().endswith('body')), None) or max(meshes, key=lambda o: len(o.data.vertices))
# A clothed stand-in has no skin under its clothes: join the clothes in so the body is whole. Hair goes.
skip = ('hair', 'eyelash', 'eye', 'teeth', 'tongue', 'beard')
others = [o for o in meshes if o is not body and not any(k in o.name.lower() for k in skip)]
for o in meshes:
    if o is not body and o not in others: bpy.data.objects.remove(o)
if others:
    with bpy.context.temp_override(active_object=body, selected_editable_objects=[body, *others]): bpy.ops.object.join()
for a in list(bpy.data.actions): bpy.data.actions.remove(a)
arm.animation_data_clear()
body.name = 'Body'
for g in body.vertex_groups: g.name = clean(g.name)
world = body.matrix_world

def groups_of(obj):
    names = {g.index: g.name for g in obj.vertex_groups}
    return [{names[g.group]: g.weight for g in v.groups} for v in obj.data.vertices]

def share(weights, keys):
    return sum(w for n, w in weights.items() if any(n.startswith(k) for k in keys))

HAND = ('LeftHand', 'RightHand')
FOOT = ('LeftFoot', 'RightFoot', 'LeftToe', 'RightToe')
HEAD = ('Head', 'Neck', 'HeadTop')
body_weights = groups_of(body)
body_points = [world @ v.co for v in body.data.vertices]

# A smoothed, inflated copy of the torso and arms: the robe's upper half and sleeves.
upper = body.copy(); upper.data = body.data.copy(); upper.name = 'Robe'
scene.collection.objects.link(upper)
bm = bmesh.new(); bm.from_mesh(upper.data)
bm.verts.ensure_lookup_table()
drop = [v for v in bm.verts if share(body_weights[v.index], HAND) > .5 or share(body_weights[v.index], HEAD) > .55
        or body_points[v.index].z < .55]
bmesh.ops.delete(bm, geom=drop, context='VERTS')
for _ in range(20):   # rub out the anatomy
    bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if not v.is_boundary], factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
bm.normal_update()
dl = bm.verts.layers.deform.active
names = {g.index: g.name for g in upper.vertex_groups}
for v in bm.verts:
    w = {names[k]: x for k, x in v[dl].items()} if dl else {}
    sleeve = share(w, ('LeftForeArm', 'RightForeArm')) + .4 * share(w, ('LeftArm', 'RightArm'))
    v.co += v.normal * (.085 + .11 * sleeve)          # heavy, roomy cloth; sleeves widening toward the wrist
bm.to_mesh(upper.data); bm.free()

# --- Generated cloth: hood, mantle and skirt -----------------------------------------------------------------------
# Each is a tube of rings (top to bottom) shaped by a function, given thickness, UVs in metres for a tiling cloth
# texture, and skin weights from the nearest body vertices (or a fixed bone near the head), smoothed over the mesh.
tree = kdtree.KDTree(len(body_points))
for i, p in enumerate(body_points): tree.insert(p, i)
tree.balance()
rand = __import__('random').Random(13)

def bone_z(name): return (arm.matrix_world @ arm.data.bones[name].head_local).z
HIPS, NECK, HEAD_Z, TOP = bone_z('Hips'), bone_z('Neck'), bone_z('Head'), bone_z('HeadTop_End')

def transfer(co, skip=HEAD + HAND, k=12):
    acc = {}
    near = tree.find_n(co, k)
    total = sum(1 / (d + .01) for _, _, d in near)
    for _, i, d in near:
        for n, w in body_weights[i].items():
            if not n.startswith(skip): acc[n] = acc.get(n, 0) + w / (d + .01) / total
    return acc

def blend(a, b, t):
    out = {n: w * (1 - t) for n, w in a.items()}
    for n, w in b.items(): out[n] = out.get(n, 0) + w * t
    return out

def cloth(name, rings, segs, at, weigh, smooth=4, thickness=.012, inward=None):
    """at(t, u) -> (x, y, z) with t 0..1 from the top ring down and u 0..1 round the tube (0 = front)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new()
    grid = [[bm.verts.new(at(r / rings, s / segs)) for s in range(segs)] for r in range(rings + 1)]
    length = [0.0]
    for r in range(1, rings + 1): length.append(length[-1] + (grid[r][0].co - grid[r - 1][0].co).length)
    for r in range(rings):
        girth = sum((grid[r][s].co - grid[r][(s + 1) % segs].co).length for s in range(segs))
        step = (grid[r][1].co - grid[r][0].co).length
        for s in range(segs):
            # An opening (the hood's face) leaves a wide gap between the last column and the first: no cloth there.
            if s == segs - 1 and (grid[r][s].co - grid[r][0].co).length > 2.5 * step: continue
            f = bm.faces.new((grid[r][s], grid[r][(s + 1) % segs], grid[r + 1][(s + 1) % segs], grid[r + 1][s]))
            for loop, (du, dr) in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
                loop[uv].uv = ((s + du) / segs * girth, -length[r + dr])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thickness)
    # Faces turned toward the inside get the lining (material 1): the dark of the hood, the inside of the robe.
    for f in bm.faces:
        c = f.calc_center_median()
        out = inward(c) if inward else Vector((c.x, c.y - .01, 0))
        f.material_index = 1 if f.normal.dot(out) < 0 else 0
    mesh = bpy.data.meshes.new(name); bm.to_mesh(mesh); bm.free()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    weights = [weigh(v.co) for v in mesh.vertices]
    links = [[] for _ in mesh.vertices]
    for e in mesh.edges:
        a, b = e.vertices; links[a].append(b); links[b].append(a)
    for _ in range(smooth):
        nxt = []
        for i, w in enumerate(weights):
            acc = dict(w)
            for j in links[i]:
                for n, x in weights[j].items(): acc[n] = acc.get(n, 0) + x
            nxt.append({n: x / (len(links[i]) + 1) for n, x in acc.items()})
        weights = nxt
    for i, w in enumerate(weights):
        top4 = sorted(w.items(), key=lambda kv: -kv[1])[:4]
        total = sum(x for _, x in top4)
        for n, x in top4:
            if x / total < .02: continue
            g = obj.vertex_groups.get(n) or obj.vertex_groups.new(name=n)
            g.add([i], x / total, 'REPLACE')
    obj.parent = arm
    obj.modifiers.new('Armature', 'ARMATURE').object = arm
    obj.matrix_parent_inverse = arm.matrix_world.inverted()
    for p in mesh.polygons: p.use_smooth = True
    return obj

def smoothstep(a, b, x):
    t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)

# The hood: a deep cowl round the head, open at the face, its rim reaching forward past the mask; below the chin it
# closes round the throat and falls in folds onto the shoulders.
HC = HEAD_Z + .45 * (TOP - HEAD_Z)                      # the middle of the head
H_TOP, H_BOTTOM = TOP + .07, HEAD_Z - .26
def hood_at(t, u):
    z = H_TOP + (H_BOTTOM - H_TOP) * t
    if z > HC: R = .15 * math.sqrt(max(0, 1 - ((z - HC) / (H_TOP - HC)) ** 2)) + .004
    elif z > HEAD_Z - .04: R = .15 - .012 * smoothstep(HC, HEAD_Z - .04, z)
    else:
        d = smoothstep(HEAD_Z - .04, H_BOTTOM, z); R = .138 + .2 * d ** 1.2
    face = smoothstep(HEAD_Z - .07, HEAD_Z + .02, z) * (1 - smoothstep(HC + .04, HC + .13, z))
    opening = 1.0 * face
    a = opening + u * (2 * math.pi - 2 * opening)       # 0 = straight ahead (-y)
    drape = smoothstep(HEAD_Z - .04, H_BOTTOM, z)
    R *= 1 + .05 * drape * math.sin(a * 7 + 1.1) + .012 * math.sin(a * 13 + z * 40)
    x = R * math.sin(a) * (1 + .18 * drape)
    y = -R * 1.12 * math.cos(a) + .025 + .02 * (1 - face) * (z > HC)
    y -= .06 * face * max(0, math.cos(a)) ** 1.5          # the rim reaches forward round the face
    return (x, y, z)
def hood_weigh(co):
    head = {'Head': 1.0}
    if co.z > HEAD_Z - .02: return head
    if co.z > NECK - .02: return blend(head, {'Neck': 1.0}, smoothstep(HEAD_Z - .02, NECK - .02, co.z))
    return blend({'Neck': 1.0}, transfer(co), smoothstep(NECK - .02, H_BOTTOM + .05, co.z))
hood = cloth('Hood', 26, 40, hood_at, hood_weigh, smooth=3, thickness=.014,
             inward=lambda c: c - Vector((0, .02, HC)) if c.z > HEAD_Z - .04 else Vector((c.x, c.y - .02, 0)))

# The mantle: a heavy outer cloak over the shoulders and arms, falling straight to mid-thigh in deep folds. It is
# weighted mostly to the chest and hips, and only partly to the arms, so it hangs instead of flaring when they move.
M_TOP, M_HEM = HEAD_Z - .13, HEAD_Z - .86
ARMS = ('LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftShoulder', 'RightShoulder')
ragged = [rand.uniform(0, 1) for _ in range(56)]
def mantle_at(t, u):
    s = int(u * 56) % 56
    hem = t ** 4 * (.02 + .07 * ragged[s] * (1 if s % 2 else .5))
    z = M_TOP + (M_HEM - M_TOP) * t + hem
    a = 2 * math.pi * u
    R = .2 + .14 * smoothstep(0, .2, t) + .03 * t          # the shoulder slope, then straight down
    R *= 1 + .075 * smoothstep(.1, .5, t) * math.sin(a * 11 + .7) + .02 * math.sin(a * 23)
    return (R * math.sin(a), -R * .8 * math.cos(a) + .015, z)
def mantle_weigh(co):
    w = transfer(co, HEAD + HAND)
    arms = .9 if co.z > M_TOP - .1 else .35               # the shoulders carry it; below, the arms only nudge it
    w = {n: x * (arms if n in ARMS else 1) for n, x in w.items()}
    t = (M_TOP - co.z) / (M_TOP - M_HEM)
    return blend(w, {'Spine2': 1.0}, .45 * (1 - max(0, min(1, t))))
mantle = cloth('Mantle', 18, 56, mantle_at, mantle_weigh, smooth=8)

# The skirt: from the hips to the floor, hanging in long folds, the hem worn ragged.
S_TOP, S_HEM = HIPS + .04, .02
tatter = [rand.uniform(0, 1) for _ in range(48)]
def skirt_at(t, u):
    s = int(u * 48) % 48
    z = S_TOP + (S_HEM - S_TOP) * t + t ** 6 * .09 * tatter[s] * (1 if s % 3 else .3)
    a = 2 * math.pi * u
    R = 1 + .065 * t * math.sin(a * 11 + .4) + .02 * t * math.sin(a * 23)
    return (R * (.26 + .18 * t ** 1.1) * math.sin(a), -R * (.21 + .16 * t ** 1.1) * math.cos(a) + .01, z)
def skirt_weigh(co):
    t = (S_TOP - co.z) / (S_TOP - S_HEM)
    legs = .65 * min(1, max(0, t) * 1.4)                 # the hem moves with the legs, the waist with the hips
    return blend({'Hips': 1.0}, transfer(co), legs)
skirt = cloth('Skirt', 18, 48, skirt_at, skirt_weigh, smooth=10)

# What shows of the body: hands and feet only.
bm = bmesh.new(); bm.from_mesh(body.data); bm.verts.ensure_lookup_table()
drop = [v for v in bm.verts if share(body_weights[v.index], HAND + FOOT) < .35]
bmesh.ops.delete(bm, geom=drop, context='VERTS')
bm.to_mesh(body.data); bm.free()

for obj, name in ((body, 'Skin'), (upper, 'Robe'), (skirt, 'Robe'), (mantle, 'Robe'), (hood, 'Robe')):
    obj.data.materials.clear()
    obj.data.materials.append(bpy.data.materials.get(name) or bpy.data.materials.new(name))
for obj in (skirt, mantle, hood):
    obj.data.materials.append(bpy.data.materials.get('Lining') or bpy.data.materials.new('Lining'))
# The feet are wrapped in dark cloth (a stand-in's shoes, or the Mannequin's bare feet).
body.data.materials.append(bpy.data.materials.new('Wrap'))
groups = {g.index: g.name for g in body.vertex_groups}
for p in body.data.polygons:
    foot = sum(share({groups[g.group]: g.weight for g in body.data.vertices[i].groups}, FOOT) for i in p.vertices) / len(p.vertices)
    p.material_index = 1 if foot > .5 else 0
for p in upper.data.polygons: p.use_smooth = True

# --- The clips -------------------------------------------------------------------------------------------------
def clip_path(name):
    return next((os.path.join(MIX, f) for f in CLIPS[name] if os.path.exists(os.path.join(MIX, f))), None)

arm.animation_data_create()
for name in CLIPS:
    path = clip_path(name)
    if not path: print('cultist: no clip for', name); continue
    print('cultist: clip', name, 'from', path)
    known = set(bpy.data.actions)
    new = import_fbx(path)
    src = next(o for o in new if o.type == 'ARMATURE')
    rename_bones(src)
    action = next(a for a in bpy.data.actions if a not in known)
    action.name = name
    for fc in fcurves(action):
        # In place: the hips keep their height but not their travel (the game moves the figure).
        if name not in TRAVEL and fc.data_path.endswith('"Hips"].location') and fc.array_index != 1:
            for k in fc.keyframe_points: k.co[1] = 0; k.handle_left[1] = 0; k.handle_right[1] = 0
    if os.path.basename(path) in TRIM:
        a, b = TRIM[os.path.basename(path)]
        for fc in fcurves(action):
            for k in [k for k in fc.keyframe_points if not a <= k.co[0] <= b][::-1]: fc.keyframe_points.remove(k)
    action.use_fake_user = True
    for o in new:
        if o.type == 'ARMATURE': o.animation_data_clear()
        bpy.data.objects.remove(o)
    track = arm.animation_data.nla_tracks.new(); track.name = name
    strip = track.strips.new(name, int(action.frame_range[0]), action)
    if len(action.slots): strip.action_slot = action.slots[0]
    track.mute = False

for o in list(bpy.data.objects):
    if o not in (arm, body, upper, skirt, mantle, hood): bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='DESELECT')
for o in (arm, body, upper, skirt, mantle, hood): o.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animation_mode='NLA_TRACKS',
                          export_skins=True, export_morph=False, export_materials='EXPORT', export_image_format='NONE',
                          export_optimize_animation_size=True, export_apply=False, export_yup=True)
print('cultist: wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')
