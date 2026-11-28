"""Shared building kit for the fortress generator: collections, materials and the gothic
vocabulary (boxes, arches, towers, windows, torches). Importing it clears the open Blender file.
"""
import json
import math
import random

import bpy
import bmesh


rng = random.Random(1049)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for collection in list(bpy.data.collections):
    bpy.data.collections.remove(collection)


def collection(name, parent=None):
    c = bpy.data.collections.new(name)
    (parent.children if parent else bpy.context.scene.collection.children).link(c)
    return c


visuals = collection('Visuals')
bridge = collection('Bridge', visuals)
castle = collection('Fortress', visuals)
terrain = collection('Terrain', visuals)
passage = collection('Passage', visuals)
props = collection('Details', visuals)
collision = collection('Collision')
doors = collection('Doors')  # moving parts, exported separately to doors.glb
markers = collection('Markers')


def material(name, color, metallic=0, emission=0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = .9
    bsdf.inputs['Metallic'].default_value = metallic
    if emission:
        bsdf.inputs['Emission Color'].default_value = (*color, 1)
        bsdf.inputs['Emission Strength'].default_value = emission
    return m


stone = [material(f'Stone_{i}', (.18+i*.018, .205+i*.017, .225+i*.017)) for i in range(4)]
trim = material('Pale worn edges', (.32, .35, .36))
dark = material('Iron and recesses', (.045, .055, .067), .35)
rock = material('Basalt', (.095, .12, .145))
range_rock = material('Basalt range', (.08, .09, .11))
roof = material('Spire slate', (.075, .11, .14), .15)
gold = material('Ember', (1, .32, .055), emission=3)
window = material('Distant candlelight', (1, .49, .16), emission=1.8)                 # two lights + trefoil
window_single = material('Distant candlelight single', (1, .49, .16), emission=1.8)   # one tall lancet
window_triple = material('Distant candlelight triple', (1, .49, .16), emission=1.8)   # three lights + oculus
lantern_window = material('Lantern candlelight', (1, .49, .16), emission=1.8)         # belfry: always lit
# Fixed lighting for the gate front: both towers one candle each, the gable a little brighter.
gate_window = material('Distant candlelight triple dim', (1, .49, .16), emission=1.8)
gable_window = material('Distant candlelight low', (1, .49, .16), emission=1.8)
# Height / width of each design; the runtime atlas draws each at exactly this ratio (no stretching).
WINDOW_RATIO = {'single': 3.6, 'pair': 2.5, 'triple': 1.9}
WINDOW_MAT = {'single': window_single, 'pair': window, 'triple': window_triple}
cloth = material('Faded crimson', (.20, .045, .038))
oak = material('Gate oak', (.09, .06, .045))
moon_glass = material('Moon glass', (.26, .2, .7), emission=.9)
rose_inner = material('Rose glass inner', (.85, .16, .07), emission=2.2)
tome_page = material('Tome page', (.72, .64, .5))
tome_leather = material('Tome leather', (.09, .035, .03))
wax = material('Candle wax', (.62, .56, .46))
lantern = material('Lantern glow', (.9, .4, .14), emission=1.3)
rose = material('Rose glass', (.85, .16, .07), emission=2.2)
collision_mat = material('Collision proxy', (.2, .8, .4))


def xyz(p):
    return (p[0], -p[2], p[1])


def mesh(name, vertices, faces, mat, group):
    center = tuple(sum(v[axis] for v in vertices)/len(vertices) for axis in range(3))
    data = bpy.data.meshes.new(name)
    data.from_pydata([xyz(tuple(v[axis]-center[axis] for axis in range(3))) for v in vertices], [], faces)
    data.update()
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(data)
    bm.free()
    obj = bpy.data.objects.new(name, data)
    group.objects.link(obj)
    obj.location = xyz(center)
    obj.data.materials.append(mat)
    return obj


def box(name, center, size, mat=None, group=None, solid=False):
    x, y, z = center
    a, b, c = [s/2 for s in size]
    points = [(x+dx*a, y+dy*b, z+dz*c) for dx, dy, dz in
              [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),
               (-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]]
    faces = [(0,3,2,1),(4,5,6,7),(0,1,5,4),(3,7,6,2),(0,4,7,3),(1,2,6,5)]
    obj = mesh(name, points, faces, mat or rng.choice(stone), group or castle)
    if solid:
        box('COL_' + name, center, size, collision_mat, collision)
    return obj


def cylinder(name, center, radius, height, mat, group, top=None, sides=8, phase=0):
    x, y, z = center
    top = radius if top is None else top
    vertices = [(x+math.cos(a*math.tau/sides+phase)*r, y+h, z+math.sin(a*math.tau/sides+phase)*r)
                for h, r in [(-height/2, radius), (height/2, top)] for a in range(sides)]
    faces = [tuple(range(sides-1,-1,-1)), tuple(range(sides,sides*2))]
    faces += [(i, (i+1)%sides, (i+1)%sides+sides, i+sides) for i in range(sides)]
    return mesh(name, vertices, faces, mat, group)


def marker(name, pos):
    obj = bpy.data.objects.new(name, None)
    markers.objects.link(obj)
    obj.location = xyz(pos)
    obj.empty_display_type = 'PLAIN_AXES'
    obj.empty_display_size = .7
    return obj


def arch(name, x, floor, z, width, rise, depth, group):
    # Segmented pointed arch; the gap remains open from either direction.
    half = width/2
    spring = floor+rise*.54
    for side in [-1, 1]:
        box(name+' jamb', (x+side*(half+.45), floor+rise*.27, z), (.9,rise*.54,depth), trim, group)
    for i in range(12):
        t0, t1 = i/12, (i+1)/12
        def point(t, outer):
            px = (t*2-1)*half
            py = spring+(1-abs(t*2-1))**.7*(rise*.46)
            return (x+px*(1.17 if outer else 1), py+(.65 if outer else 0))
        a,b,c,d = point(t0,False),point(t1,False),point(t1,True),point(t0,True)
        vertices = [(p[0],p[1],z+dz) for dz in [-depth/2,depth/2] for p in [a,b,c,d]]
        mesh(name+' voussoir',vertices,[(0,1,2,3),(4,7,6,5),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)],trim,group)


def tower(name, x, z, base, height, radius=4, pointed=True):
    cylinder(name, (x,base+height/2,z),radius,height,rng.choice(stone),castle)
    for y in [base+1,base+height*.42,base+height*.78,base+height-.5]:
        cylinder(name+' cornice',(x,y,z),radius+.27,.45,trim,castle)
    if pointed:
        cylinder(name+' roof',(x,base+height+radius*1.5,z),radius+.6,radius*3,roof,castle,top=.05)
        cylinder(name+' pinnacle',(x,base+height+radius*3+.7,z),.16,1.7,dark,castle,top=.01)
    else:
        for a in range(8):
            angle = a*math.tau/8
            box(name+' merlon',(x+math.cos(angle)*radius,base+height+.6,z+math.sin(angle)*radius),(1.1,1.7,1.1),trim)
    for y in range(int(base+5),int(base+height-2),6):
        for side in [-1,1]:
            box(name+' window',(x+side*radius*.35,y,z+radius*.94),(.42,1.45,.09),window_single)


def cliff(name,x,z,base,radius,height):
    sides=9
    points=[]
    for level,r in [(base,radius*.7),(base+height*.4,radius),(base+height,radius*.68)]:
        for i in range(sides):
            a=i*math.tau/sides
            scale=rng.uniform(.8,1.2)
            points.append((x+math.cos(a)*r*scale,level+rng.uniform(-1.8,1.8),z+math.sin(a)*r*scale))
    faces=[tuple(range(sides-1,-1,-1)),tuple(range(sides*2,sides*3))]
    faces += [(j*sides+i,j*sides+(i+1)%sides,(j+1)*sides+(i+1)%sides,(j+1)*sides+i) for j in range(2) for i in range(sides)]
    mesh(name,points,faces,rock,terrain)


def torch(x,z,y=2.3,mount='surface',floor=0.,wall_x=None):
    """Iron fire bowl with a visible support: 'stand' (pole from floor), 'wall' (sconce) or 'surface'."""
    cylinder('Iron brazier',(x,y-.25,z),.2,.5,dark,props,top=.42)
    cylinder('Brazier rim',(x,y,z),.44,.07,dark,props)
    cylinder('Living ember',(x,y+.06,z),.3,.35,gold,props,top=.05,sides=6)
    bottom=y-.5
    if mount=='stand':
        # Solid, so the player cannot walk into the bowl (the camera inside it blacks out the screen).
        box('COL_Brazier stand',(x,floor+1.6,z),(.9,3.2,.9),collision_mat,collision)
        cylinder('Brazier pole',(x,(floor+bottom)/2,z),.06,bottom-floor,dark,props)
        cylinder('Brazier collar',(x,bottom-.05,z),.12,.14,dark,props)
        cylinder('Brazier foot',(x,floor+.12,z),.38,.24,trim,props,top=.22)
    elif mount=='wall':
        side=1 if wall_x>x else -1
        box('Sconce arm',((x+wall_x)/2,bottom+.05,z),(abs(wall_x-x)+.1,.1,.1),dark,props)
        strut('Sconce brace',(wall_x,bottom-.75),(x+side*.08,bottom),z,.08,.08,dark)
        box('Sconce plate',(wall_x-side*.03,bottom-.3,z),(.06,1.1,.35),dark,props)
    else:
        cylinder('Brazier stem',(x,(floor+bottom)/2,z),.1,max(.05,bottom-floor),dark,props,top=.16)
    marker(f'Torch_{len([o for o in markers.objects if o.name.startswith("Torch_")]):02d}',(x,y+.25,z))


# --- Gothic vocabulary -------------------------------------------------------
def needle(name, x, y, z, r, h, mat=None, sides=8):
    """Slender spire whose base sits at y."""
    cylinder(name, (x, y+h/2, z), r, h, mat or roof, castle, top=.02, sides=sides, phase=math.pi/sides)
    cylinder(name+' finial', (x, y+h+.55, z), .06, 1.1, dark, castle, top=.004, sides=4)


def pinnacle(name, x, y, z, s=.7, h=3.5):
    box(name, (x, y+s*.8, z), (s, s*1.6, s), trim)
    needle(name+' needle', x, y+s*1.6, z, s*.62, h, trim, sides=4)


def prism(name, x, y0, z, width, height, depth, mat, open_bottom=False):
    """Gable / roof: a triangle in the x-y plane, extruded along z.

    open_bottom leaves out the base face, for roofs over rooms the player can stand in.
    """
    w, d = width/2, depth/2
    v = [(x-w, y0, z+d), (x+w, y0, z+d), (x, y0+height, z+d),
         (x-w, y0, z-d), (x+w, y0, z-d), (x, y0+height, z-d)]
    faces = [(0, 1, 2), (5, 4, 3), (1, 4, 5, 2), (2, 5, 3, 0)] + ([] if open_bottom else [(0, 3, 4, 1)])
    return mesh(name, v, faces, mat, castle)


def strut(name, a, b, z, thickness, depth, mat=None):
    """Beam between two x-y points at fixed z (flying buttresses)."""
    dx, dy = b[0]-a[0], b[1]-a[1]
    length = math.hypot(dx, dy)
    nx, ny = -dy/length*thickness/2, dx/length*thickness/2
    quad = [(a[0]-nx, a[1]-ny), (b[0]-nx, b[1]-ny), (b[0]+nx, b[1]+ny), (a[0]+nx, a[1]+ny)]
    v = [(px, py, z+dz) for dz in [-depth/2, depth/2] for px, py in quad]
    return mesh(name, v, [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], mat or trim, castle)


def gothic_window(name, x, y, z, w, style='pair', mat=None):
    """A +z facing gothic window on a wall face at z: glass (texture atlas at runtime) recessed behind a
    stone surround that stands proud of the wall: jambs, a pointed arch head, a sill and real mullions.

    The arch rises .62*w above the springing, matching the runtime texture. Faces are offset so none
    shares a plane with its neighbours (no z-fighting).
    """
    h = w*WINDOW_RATIO[style]
    rise = .62*w
    spring = y+h-rise
    box(name, (x, y+h/2, z+.04), (w, h, .04), mat or WINDOW_MAT[style])
    d, t = .34, .2                                   # surround depth and stone thickness
    for side in [-1, 1]:
        jx = x+side*(w/2+t/2-.03)
        box(name+' jamb', (jx, (y+spring)/2, z+d/2), (t, spring-y, d), trim)
        # Pointed head in two segments per side, following the texture's curve.
        p0 = (jx, spring-.02)
        p1 = (x+side*(w*.36+t/2), y+h-rise*.3)
        p2 = (x, y+h+t*.55)
        strut(name+' arch', p0, p1, z+d/2+.003, t, d)
        strut(name+' arch', (p1[0]+side*.02, p1[1]-.03), p2, z+d/2-.003, t, d)
    box(name+' sill', (x, y-.09, z+.21), (w+t*2+.16, .2, .42), trim)
    lights = {'single': [], 'pair': [0], 'triple': [-1/6, 1/6]}[style]
    for f in lights:
        box(name+' mullion', (x+f*w, (y+spring)/2-.05, z+.1), (.09, spring-y-.1, .14), trim)


def lancets(name, x0, x1, y0, y1, z, step_x=2.2, step_y=7, w=1.0, h=2.5, style='pair'):
    """Rows of tall lancet windows on a +z facing wall."""
    cols = max(1, int((x1-x0)/step_x))
    for i in range(cols):
        x = x0+(i+.5)*(x1-x0)/cols
        y = y0
        while y+h < y1:
            if w >= .8:
                gothic_window(name, x, y, z-.05, w, style)
            else:
                box(name, (x, y+h/2, z), (w, h, .1), window_single)   # arrow slits and tracery stay plain
            y += step_y


def battlements(name, a0, a1, y, at, depth=.8, along_z=False, spacing=1.7):
    """Merlons from a0 to a1 along x (wall at z=at), or along z (wall at x=at)."""
    n = max(2, int(abs(a1-a0)/spacing))
    for i in range(n+1):
        t = a0+(a1-a0)*i/n
        if along_z:
            box(name, (at, y+.55, t), (depth, 1.1, .9), trim)
        else:
            box(name, (t, y+.55, at), (.9, 1.1, depth), trim)


def gothic_tower(name, x, z, base, height, w, spire=None, window_from=None, lantern_top=False, pinnacles=True, style=None, window_mat=None):
    """Square shaft with stepped corner buttresses, string courses, pinnacles and a needle spire."""
    mat = rng.choice(stone)
    top = base+height
    box(name, (x, base+height/2, z), (w, height, w), mat)
    for sx in [-1, 1]:
        for sz in [-1, 1]:
            bx, bz = x+sx*w/2, z+sz*w/2
            for frac, s in [(.42, w*.26), (.74, w*.2), (1., w*.15)]:
                h = height*frac+(1.4 if frac == 1. else 0)
                box(name+' buttress', (bx, base+h/2, bz), (s, h, s), trim)
            if pinnacles:
                pinnacle(name+' pinnacle', bx, top+1.4, bz, w*.15, w*.75)
    for frac in [.42, .74]:
        box(name+' course', (x, base+height*frac, z), (w+.45, .35, w+.45), trim)
    box(name+' cornice', (x, top+.2, z), (w+.7, .5, w+.7), trim)
    for side in [-1, 1]:
        battlements(name+' merlon', x-w/2+.3, x+w/2-.3, top+.45, z+side*(w/2+.1), .35, spacing=1.2)
    start = base+4 if window_from is None else window_from
    # Each tower keeps one design; wide towers can carry the big three-light window.
    # Chosen by name, so mirrored pairs (built side by side) always match. The shared rng is still
    # drawn from once, so everything generated after this keeps its shape.
    options = ['single', 'pair', 'pair'] + (['triple', 'triple'] if w >= 6 else [])
    rng.choice(options)
    style = style or random.Random(name).choice(options)
    ww = {'single': min(1.0, w*.2), 'pair': min(1.5, max(1.1, w*.22)), 'triple': min(2.2, w*.28)}[style]
    wh = ww*WINDOW_RATIO[style]
    for y in range(int(start), int(top-wh-2.5), 8):
        gothic_window(name+' lancet', x, y, z+w/2, ww, style, window_mat)
    drum_top = top+.45
    if lantern_top:
        # Open belfry glowing from within, like a beacon above the abyss.
        lw = w*.7
        # A dark stone room in the belfry, lit from within through two tall traceried windows.
        core = lw*.8
        box(name+' lantern room', (x, top+3, z), (core, 5.2, core), mat)
        gothic_window(name+' lantern window', x, top+.75, z+core/2, 1.45, 'pair', lantern_window)
        for sx in [-1, 1]:
            for sz in [-1, 1]:
                box(name+' lantern post', (x+sx*lw/2, top+3, z+sz*lw/2), (.45, 5.6, .45), trim)
        box(name+' lantern cap', (x, top+6, z), (lw+.6, .6, lw+.6), trim)
        drum_top = top+6.3
    elif spire:
        cylinder(name+' drum', (x, top+1.6, z), w*.4, 3.2, mat, castle, sides=8, phase=math.pi/8)
        drum_top = top+3.2
    if spire:
        needle(name+' spire', x, drum_top, z, w*.43, spire)


def gothic_window_wall(name, x, z, base, width, height, depth, body=None):
    """Hall block with a steep slate roof, eaves pinnacles and lancet rows."""
    if body:
        body(name, x, z, base, width, height, depth)   # e.g. a hollow interior instead of a solid block
    else:
        box(name, (x, base+height/2, z), (width, height, depth))
    prism(name+' roof', x, base+height, z, width+.8, width*.85, depth+.6, roof)
    lancets(name+' window', x-width/2+.8, x+width/2-.8, base+3, base+height-2, z+depth/2+.04, 2.4, 6.5)
    for sx in [-1, 1]:
        for k in range(int(depth/5)+1):
            pz = z-depth/2+k*depth/max(1, int(depth/5))
            pinnacle(name+' eave pinnacle', x+sx*(width/2+.2), base+height, pz, .55, 2.8)




def to_leaf(obj, leaf):
    """Move a part into the Doors collection, tagged with the leaf it swings with."""
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    doors.objects.link(obj)
    obj['door_leaf'] = leaf
    return obj


def slab_yz(name, x0, x1, a, b, thickness, mat, group=None):
    """Sloped slab spanning x0..x1, running from (z, y) point a to b (stair ceilings and ramps)."""
    (za, ya), (zb, yb) = a, b
    v = [(x, ya, za) for x in (x0, x1)] + [(x, yb, zb) for x in (x0, x1)]
    v += [(x, y + thickness, z) for (x, y, z) in v]
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    return mesh(name, v, faces, mat, group or castle)


def slab_xy(name, z0, z1, a, b, thickness, mat, group=None):
    """Sloped slab spanning z0..z1, running from (x, y) point a to b (stairs that climb along x)."""
    (xa, ya), (xb, yb) = a, b
    v = [(xa, ya, z) for z in (z0, z1)] + [(xb, yb, z) for z in (z0, z1)]
    v += [(x, y + thickness, z) for (x, y, z) in v]
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    return mesh(name, v, faces, mat, group or castle)


def candle(x, y, z, h=.3, group=None):
    """A wax candle standing on a surface at height y, with a flame marker at its wick."""
    cylinder('Candle', (x, y+h/2, z), .05 if h < .2 else .07, h, wax, group or props, sides=6)
    marker(f'Candle_{len([o for o in markers.objects if o.name.startswith("Candle_")]):02d}', (x, y+h+.05, z))


def doorway(x_face, d, z, width, height, floor=0., mat=None):
    """Stone jambs and a pointed arch around a doorway in a wall whose face is at x = x_face.

    d is +1 when the room the doorway is seen from lies toward +x, -1 toward -x.
    """
    for dz in [-1, 1]:
        box('Door jamb', (x_face-d*.05, floor+height/2, z+dz*(width/2+.13)), (.45, height, .34), trim)
    for dz in [-1, 1]:
        # The two halves of the pointed arch, springing from the jambs and meeting above the doorway.
        v0 = (z+dz*(width/2+.34), floor+height-1.1)
        v1 = (z, floor+height+.35)
        v = [(x, y+dy, zz) for x in (x_face+d*.2, x_face-d*.35) for (zz, y) in (v0, v1) for dy in (0, .55)]
        mesh('Door arch', v, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)], trim, castle)
        # Fill the spandrel between the arch and the square opening with wall stone.
        s = [(x_face+d*.15, floor+height, z+dz*width/2), (x_face+d*.15, floor+height-1.1+.25, z+dz*width/2), (x_face+d*.15, floor+height, z+dz*.25)]
        s += [(x-d*1.3, y, zz) for x, y, zz in s]
        mesh('Door spandrel', s, [(0, 1, 2), (3, 5, 4), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], mat or stone[0], castle)


INTERACTABLES = []   # things the player can use; written to level.json (texts live in src/lore.ts)
AREAS = []           # streamed areas: id, collection and the x/z bounds they are drawn near


def interactable(id, kind, at, **extra):
    INTERACTABLES.append({'id': id, 'kind': kind, 'at': [round(v, 3) for v in at], **extra})


def area(name, bounds):
    """A streamed area: its own collection under 'Areas', exported to models/area-<id>.glb.

    bounds is [xMin, xMax, zMin, zMax]; the runtime draws the area only near it.
    """
    areas = bpy.data.collections.get('Areas') or collection('Areas')
    AREAS.append({'id': name.lower(), 'collection': name, 'bounds': bounds})
    return collection(name, areas)


def slab(name, xr, yr, zr, mat, group=None, solid=False):
    """Box from ranges instead of center and size."""
    (x0, x1), (y0, y1), (z0, z1) = sorted(xr), sorted(yr), sorted(zr)
    return box(name, ((x0+x1)/2, (y0+y1)/2, (z0+z1)/2), (x1-x0, y1-y0, z1-z0), mat, group or castle, solid)


def collider(name, xr, yr, zr):
    return slab(name, xr, yr, zr, collision_mat, collision)


def rail(name, xr, zr, y, group):
    """Balustrade on a floor edge at height y: oak top rail and thin balusters, plus a collider."""
    (x0, x1), (z0, z1) = sorted(xr), sorted(zr)
    slab(name, (x0, x1), (y+.95, y+1.05), (z0, z1), oak, group)
    length, along_x = max(x1-x0, z1-z0), (x1-x0) > (z1-z0)
    for k in range(int(length/.45)+1):
        t = min(k*.45, length)
        if along_x:
            slab(name+' baluster', (x0+t-.03, x0+t+.03), (y, y+.95), ((z0+z1)/2-.03, (z0+z1)/2+.03), oak, group)
        else:
            slab(name+' baluster', ((x0+x1)/2-.03, (x0+x1)/2+.03), (y, y+.95), (z0+t-.03, z0+t+.03), oak, group)
    collider('COL_Rail', (x0-.05, x1+.05), (y, y+1.2), (z0-.05, z1+.05))


CULTISTS = []        # the cult's watchers: routes and stances; written to level.json (behaviour in src/cultist.ts)
NAV = []             # walkable points for the cultists; the runtime links those that can see each other


def cultist(id, route, stance='patrol', facing=0.0):
    """A cultist: 'patrol' walks the route (three.js floor points) in a loop; 'pray' kneels at route[0]
    facing `facing` (radians, 0 = toward -z); 'pace' walks the route out and back, pausing at each end."""
    CULTISTS.append({'id': id, 'stance': stance, 'facing': facing,
                     'route': [[round(v, 3) for v in p] for p in route]})


def nav(*points):
    NAV.extend([round(v, 3) for v in p] for p in points)


APPARITIONS = []     # things seen only in glimpses; written to level.json (behaviour in src/apparition.ts)


def apparition(id, spots, final, bounds):
    """Places an apparition may stand (three.js floor points), where it stands last, and the room it haunts."""
    APPARITIONS.append({'id': id, 'spots': [[round(v, 3) for v in p] for p in spots],
                        'final': [round(v, 3) for v in final], 'bounds': bounds})
