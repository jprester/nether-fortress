"""Deterministic, editable fortress blockout. Coordinates below use three.js axes.

Regeneration replaces scenes/nether-fortress.blend. Use scene:export for hand edits.
"""
import math
import random
import sys
from pathlib import Path

import bpy
import bmesh

sys.path.insert(0, str(Path(__file__).parent))
from export_scene import arguments, export

rng = random.Random(1049)
root = Path(arguments().project_root)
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


def gothic_window_wall(name, x, z, base, width, height, depth):
    """Hall block with a steep slate roof, eaves pinnacles and lancet rows."""
    box(name, (x, base+height/2, z), (width, height, depth))
    prism(name+' roof', x, base+height, z, width+.8, width*.85, depth+.6, roof)
    lancets(name+' window', x-width/2+.8, x+width/2-.8, base+3, base+height-2, z+depth/2+.04, 2.4, 6.5)
    for sx in [-1, 1]:
        for k in range(int(depth/5)+1):
            pz = z-depth/2+k*depth/max(1, int(depth/5))
            pinnacle(name+' eave pinnacle', x+sx*(width/2+.2), base+height, pz, .55, 2.8)


# Traversal: all walking surfaces at y=0, with separate, simple solid proxies.
box('Passage floor',(0,-.6,98),(8,1.2,30),group=passage,solid=True)
for side in [-1,1]:
    box('Passage wall',(side*4.8,3.8,100),(2,9,27),group=passage,solid=True)
box('Passage roof',(0,7.82,100),(12,1,27.1),group=passage,solid=True)
box('Passage back',(0,3,113),(10,7,1),group=passage,solid=True)
for z in [88,97,106]:
    arch('Passage rib',0,0,z,7.5,7,1,passage)
torch(-3.25,98,2.4,'wall',wall_x=-3.8)
torch(3.25,87,2.4,'wall',wall_x=3.8)
cliff('Starting outcrop',0,104,-65,23,64)

# A modular stone bridge over the chasm.
box('Bridge deck proxy',(0,-.5,45),(7.2,1,80),collision_mat,collision)
for index in range(20):
    z=83-index*4
    box('Bridge module',(0,-.66,z),(7.98,1.3,3.96),group=bridge)
    for lane in range(4):
        box('Deck paving',(-2.7+lane*1.8,-.025,z+rng.uniform(-.04,.04)),(1.76,.10,3.88),group=bridge)
    for side in [-1,1]:
        box('Parapet',(side*3.95,.75,z),(.65,1.5,3.96),group=bridge)
        box('Parapet cap',(side*3.95,1.55,z),(.85,.2,3.92),trim,bridge)
        if index%3==0:
            box('Bridge pier',(side*3.95,1.1,z),(.95,2.2,1),trim,bridge)
            torch(side*3.95,z,2.75,floor=2.2)
    if index%4==1:
        box('Bridge support',(0,-10,z),(5,18,2.2),group=bridge)
for side in [-1,1]:
    box('COL bridge parapet',(side*3.95,.8,45),(.65,1.6,80),collision_mat,collision)
for side in [-1,1]:
    gothic_tower('Outer gatehouse',side*7.2,82,0,15,4.4,spire=9,window_from=6)
    box('Gatehouse passage wall',(side*5.5,3,82),(3,6,6),group=passage,solid=True)
box('Gatehouse lintel',(0,8.2,82),(10,3,3),group=passage,solid=True)
arch('Outer arch',0,0,84,7.3,7,1,passage)

# Arrival court and inaccessible fortress terraces.
box('Forecourt',(0,-.65,-9),(26,1.3,28),group=castle,solid=True)
for side in [-1,1]:
    box('Court parapet',(side*12.6,.7,-9),(.8,1.4,28),group=castle,solid=True)
    box('Court shoulder',(side*8,-.662,5),(9.98,1.3,3),group=castle,solid=True)
    box('Court front wall',(side*8,.69,5),(9,1.38,.7),group=castle,solid=True)
    for z in [-1,-9,-17]:
        pinnacle('Court post',side*12.6,1.4,z,.8,1.6)
    torch(side*8,-15,2.5,'stand')
    # Tall stone braziers guard the portal.
    box('Portal brazier plinth',(side*5.6,.7,-20.6),(1.1,1.4,1.1),trim,castle,solid=True)
    torch(side*5.6,-20.6,2.3,floor=1.4)

    # Twin gate towers with banners and needle spires.
    gothic_tower('Gate tower',side*10,-26,0,31,6.5,spire=24,window_from=19,style='triple',window_mat=gate_window)   # the castle's face
    box('Gate facade',(side*8,7.5,-26),(8,15,7),group=castle,solid=True)
    for z in [-31,-37]:
        box('Gate buttress',(side*14,6,z),(2.2,12,2.5),trim)
        pinnacle('Gate buttress pinnacle',side*14,12,z,1,4)
    box('Banner',(side*10,10.5,-22.62),(2.1,9,.12),cloth)
    box('Banner rod',(side*10,15.1,-22.6),(2.8,.14,.14),dark,props)
    for y in [8.6,12.4]:
        box('Banner sigil',(side*10,y,-22.54),(.5,.5,.04),dark,props)

# Deeply recessed pointed portal: nested archivolts, gable and pinnacles.
box('Gate lintel',(0,13.3,-26),(12,5,7.06))
arch('Main portal',0,0,-22.2,7.8,10,1.5,castle)
arch('Portal archivolt',0,0,-22.75,9.6,12.6,.8,castle)
prism('Portal gable',0,15.8,-23.3,12.5,9,1.4,trim)
prism('Portal gable stone',0,15.8,-24.6,12,8.4,2.6,stone[1])
box('Gable rose',(0,19.2,-22.5),(1.6,1.6,.1),gable_window)
for side in [-1,1]:
    pinnacle('Gable pinnacle',side*6.2,15.8,-23.2,.9,6.5)
needle('Gable finial',0,24.8,-23.3,.35,3.5,trim,4)
battlements('Gate walk merlon',-6,6,15.8,-29.4,.6)
def to_leaf(obj, leaf):
    """Move a part into the Doors collection, tagged with the leaf it swings with."""
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    doors.objects.link(obj)
    obj['door_leaf'] = leaf
    return obj


# Two oak leaves hinged at the jambs (x = +-3.75); they swing inward when the seal breaks.
box('COL_Sealed gate',(0,4.7,-23),(7.5,9.4,.65),collision_mat,collision)
for side, leaf in [(-1,'left'),(1,'right')]:
    to_leaf(box('Gate leaf',(side*1.875,4.7,-23),(3.73,9.4,.65),oak,castle), leaf)
    to_leaf(box('Gate leaf back',(side*1.875,4.7,-23.36),(3.6,9.2,.08),dark,castle), leaf)
    box('Gate frame post',(side*3.84,4.7,-22.64),(.18,9.4,.1),dark)
    for y in [1.6,4.7,7.8]:
        # Strap hinge running from the outer edge toward the seam, with a tapered tip.
        to_leaf(box('Gate strap',(side*2.05,y,-22.62),(3.2,.3,.1),dark), leaf)
        to_leaf(strut('Gate strap tip',(side*.45,y),(side*.18,y),-22.62,.18,.1,dark), leaf)
        for k in range(7):
            to_leaf(box('Gate stud',(side*(3.45-k*.47),y,-22.55),(.11,.11,.08),dark), leaf)
to_leaf(box('Gate leaf seam',(.03,4.7,-22.66),(.1,9.4,.06),dark), 'right')
for side in [-1,1]:
    # Where each leaf rests once open, along the passage wall; unreachable while the gate is sealed.
    box('COL_Open gate leaf',(side*3.72,4.7,-24.9),(.8,9.4,3.9),collision_mat,collision)
box('Gate lintel beam',(0,9.25,-22.62),(7.9,.3,.1),dark)
seal = cylinder('Gate seal',(0,2.3,-22.45),.4,.10,gold,props,sides=4)
seal.rotation_euler.x=math.pi/2
to_leaf(seal, 'seal')
marker('GateSeal',(0,1.5,-23))

# --- The Hall of Arrival: a vaulted antechamber behind the gate -----------------
HALL_X, HALL_Z0, HALL_Z1, WALL_TOP = 8.4, -23.3, -43.4, 14
RIBS = [-31, -37, -42.6]
WINDOWS = [-34, -39.8]            # lancet bays; on the east wall the first one holds the stair doorway
DOOR_Z, DOOR_W, DOOR_H = -34, 2.2, 4.4   # the open, torchlit doorway to the hidden stair
DAIS = 3                          # the dais group sits 3 m nearer the gate than its first layout
COURT_Y, COURT_X, COURT_Z0, COURT_Z1 = 7, 16, HALL_Z1-1.2, -56   # inner court on the keep terrace
STAIR_X0, STAIR_X1, STAIR_Z0, STAIR_Z1 = HALL_X+1.2, HALL_X+4, -35, -46.6
bpy.context.scene['interiors'] = [
    -HALL_X, HALL_X, HALL_Z1, -23.6, 5,                      # hall: x min/max, z min/max, fade (three.js)
    STAIR_X0, STAIR_X1, STAIR_Z1, -32.4, -1.8,               # hidden stair corridor (open at its top, zMin)
]
hall = castle
hall_length = HALL_Z0 - HALL_Z1
hall_mid = (HALL_Z0 + HALL_Z1) / 2
box('Hall floor',(0,-.65,hall_mid),(HALL_X*2+2.4,1.3,hall_length),group=hall,solid=True)
wall_z0, wall_z1 = -29.5, HALL_Z1
for side in [-1,1]:
    wall_x = side*(HALL_X+.6)
    col_x, col_w = side*(HALL_X-.65+1.25), 2.5
    if side < 0:
        # Collision stays one solid slab, inset to clear the wall shafts, rib jambs and capitals
        # (they stand 0.55 m proud of the wall); the visible west wall has real openings for the lancets.
        box('COL_Hall wall west',(col_x,WALL_TOP/2,(wall_z0+wall_z1)/2),(col_w,WALL_TOP,wall_z0-wall_z1),collision_mat,collision)
        box('Hall wall low',(wall_x,2.5,(wall_z0+wall_z1)/2),(1.2,5,wall_z0-wall_z1),group=hall)
        box('Hall wall high',(wall_x,13,(wall_z0+wall_z1)/2),(1.2,2,wall_z0-wall_z1),group=hall)
        edges = [wall_z0] + [e for z in WINDOWS for e in (z+.9, z-.9)] + [wall_z1]
        for a, b in zip(edges[::2], edges[1::2]):
            box('Hall wall pier',(wall_x,8.5,(a+b)/2),(1.2,7,a-b),group=hall)
    else:
        # East wall: the stair doorway, walled above it; collision split the same way.
        d0, d1 = DOOR_Z+DOOR_W/2, DOOR_Z-DOOR_W/2
        for a, b in [(wall_z0, d0), (d1, wall_z1)]:
            box('Hall wall',(wall_x,WALL_TOP/2,(a+b)/2),(1.2,WALL_TOP,a-b),group=hall)
            box('COL_Hall wall east',(col_x,WALL_TOP/2,(a+b)/2),(col_w,WALL_TOP,a-b),collision_mat,collision)
        box('Hall wall over door',(wall_x,(DOOR_H+WALL_TOP)/2,DOOR_Z),(1.2,WALL_TOP-DOOR_H,DOOR_W),group=hall)
        box('COL_Hall wall over door',(col_x,(DOOR_H+WALL_TOP)/2,DOOR_Z),(col_w,WALL_TOP-DOOR_H,DOOR_W),collision_mat,collision)
box('Hall back wall',(0,13,HALL_Z1-.6),(HALL_X*2+2.4,26,1.2),group=hall,solid=True)
box('Hall front wall',(0,20.2,-30),(HALL_X*2+2.4,12.4,1),group=hall)
for side in [-1,1]:
    box('Hall front pier',(side*6.2,7,-30),(4.4,14,1),group=hall,solid=True)
# Steep pointed ceiling under the outer roof, and the roof itself.
for side in [-1,1]:
    strut('Hall vault',(side*(HALL_X+.2),WALL_TOP-.4),(0,24.6),hall_mid-3.4,.5,hall_length-6.8,stone[2])
prism('Hall roof',0,WALL_TOP,hall_mid-3.5,HALL_X*2+3.4,12.4,hall_length-6.4,roof,open_bottom=True)
for side in [-1,1]:
    for z in [-31.5,HALL_Z1+.4]:
        pinnacle('Hall pinnacle',side*(HALL_X+1.3),WALL_TOP,z,.8,4.5)
# Transverse ribs on wall shafts, three bays deep.
for z in RIBS:
    arch('Hall rib',0,0,z,HALL_X*2-1.1,24,.9,hall)
    for side in [-1,1]:
        box('Hall shaft',(side*(HALL_X-.28),6.5,z),(.66,13,1.1),trim)   # 3 cm proud of the rib jambs
        box('Hall capital',(side*(HALL_X-.35),13.1,z),(1,.5,1.4),trim)
        box('Hall base',(side*(HALL_X-.3),.3,z),(1,.6,1.4),trim)
# Moonlit lancets on the west (left) wall, blind lancets opposite; shafts of light fall from the windows.
for z in WINDOWS:
    # Leaded glass set halfway into the wall opening; the lattice and transparency come from the runtime material.
    box('Hall lancet',(-HALL_X-.6,8.5,z),(.04,7,1.8),moon_glass)
    box('Hall lancet sill',(-HALL_X+.05,4.9,z),(.5,.25,2.2),trim)
    box('Hall lancet head',(-HALL_X+.05,12.1,z),(.5,.25,2.2),trim)
    for y in [6.8,8.5,10.2]:
        box('Hall lancet bar',(-HALL_X-.55,y,z),(.1,.09,1.8),dark)
    box('Hall lancet mullion',(-HALL_X-.55,8.5,z),(.13,7,.11),dark)
    box('Hall blind lancet',(HALL_X-.03,8.5,z),(.1,7,1.8),dark)
    marker(f'Shaft_{len([o for o in markers.objects if o.name.startswith("Shaft_")]):02d}',(-HALL_X+.2,8.5,z))
# The stair doorway: stone jambs and a pointed arch, a torch burning just inside on the landing,
# so warm light spills out across the hall floor and draws the eye.
for dz in [-1,1]:
    box('Stair door jamb',(HALL_X+.05,DOOR_H/2,DOOR_Z+dz*(DOOR_W/2+.13)),(.45,DOOR_H,.34),trim)
for dz in [-1,1]:
    # The two halves of the pointed arch, springing from the jambs and meeting above the doorway.
    v0 = (DOOR_Z+dz*(DOOR_W/2+.34), DOOR_H-1.1)
    v1 = (DOOR_Z, DOOR_H+.35)
    pts = [(z, y) for z, y in (v0, v1)]
    v = [(x, y + dy, z) for x in (HALL_X-.2, HALL_X+.35) for (z, y) in pts for dy in (0, .55)]
    mesh('Stair door arch', v, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)], trim, castle)
    # Fill the spandrel between the arch and the square opening with wall stone.
    s = [(HALL_X-.15, DOOR_H, DOOR_Z+dz*DOOR_W/2), (HALL_X-.15, DOOR_H-1.1+.25, DOOR_Z+dz*DOOR_W/2), (HALL_X-.15, DOOR_H, DOOR_Z+dz*.25)]
    s += [(x + 1.3, y, z) for x, y, z in s]
    mesh('Stair door spandrel', s, [(0, 1, 2), (3, 5, 4), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], stone[0], castle)
torch(STAIR_X1-.3, DOOR_Z, 2.5, 'wall', wall_x=STAIR_X1)
# The inner rose window above the dais.
cylinder('Inner rose window',(0,18.2,HALL_Z1+.02),3.4,.2,rose_inner,hall,sides=48).rotation_euler.x=math.pi/2
cylinder('Inner rose ring',(0,18.2,HALL_Z1-.06),3.9,.2,trim,hall,sides=48).rotation_euler.x=math.pi/2
# Dais, lectern and the tome; candles crowd around it.
box('Dais step',(0,.09,-42.6+DAIS),(9,.18,7.6),trim,hall,solid=True)
box('Dais top',(0,.27,-43.4+DAIS),(7,.18,6),trim,hall,solid=True)
box('Lectern pedestal',(0,.86,-43.8+DAIS),(.7,1.0,.55),trim,hall,solid=True)
box('Lectern desk top',(0,1.5,-43.75+DAIS),(1.2,.1,.8),dark)
# An open grimoire: leather cover, two thick page blocks rising from the spine, a ribbon bookmark.
# The page spread texture (public/textures/tome-pages.jpg) is mapped at runtime across both blocks.
box('Tome cover',(0,1.565,-43.72+DAIS),(.8,.03,.54),tome_leather)
for side in [-1,1]:
    block = box('Tome pages',(side*.195,1.608,-43.72+DAIS),(.37,.06,.5),tome_page)
    block.rotation_euler.y = side*.07    # each half lifts toward its fore-edge, dipping at the gutter
    box('Tome board edge',(side*.4,1.575,-43.72+DAIS),(.02,.05,.54),tome_leather)
spine = cylinder('Tome spine',(0,1.56,-43.72+DAIS),.035,.54,tome_leather,props,sides=8)
spine.rotation_euler.x = math.pi/2
box('Tome ribbon',(.06,1.5,-43.455+DAIS),(.028,.2,.006),cloth)
marker('Lectern',(0,1.3,-43.6+DAIS))
candle_spots = [(-1.3,.36,-42.4,.5),(1.4,.36,-42.6,.42),(-.9,.36,-44.6,.34),(1.1,.36,-44.4,.55),(-2.8,.36,-41.2,.3),(2.6,.36,-41.5,.38),
                (-.45,1.55,-43.45,.14),(.5,1.55,-43.5,.12)]
for x, base, z, h in candle_spots:
    cylinder('Candle',(x,base+h/2,z+DAIS),.05 if h < .2 else .07,h,wax,props,sides=6)
    marker(f'Candle_{len([o for o in markers.objects if o.name.startswith("Candle_")]):02d}',(x,base+h+.05,z+DAIS))
for side in [-1,1]:
    # Iron candelabra on each side of the dais (solid, like the braziers).
    box('COL_Candelabrum',(side*3.4,1.6,-44.2+DAIS),(1.3,3.2,.6),collision_mat,collision)
    cylinder('Candelabrum stem',(side*3.4,1.2,-44.2+DAIS),.05,2.4,dark,props)
    box('Candelabrum arm',(side*3.4,2.35,-44.2+DAIS),(1.1,.06,.06),dark)
    for dx in [-.5,0,.5]:
        cylinder('Candle',(side*3.4+dx,2.5,-44.2+DAIS),.05,.22,wax,props,sides=6)
        marker(f'Candle_{len([o for o in markers.objects if o.name.startswith("Candle_")]):02d}',(side*3.4+dx,2.66,-44.2+DAIS))
    # Standing braziers light the hall.
    torch(side*6.4,-36.6,2.4,'stand')


def slab_yz(name, x0, x1, a, b, thickness, mat, group=None):
    """Sloped slab spanning x0..x1, running from (z, y) point a to b (stair ceilings and ramps)."""
    (za, ya), (zb, yb) = a, b
    v = [(x, ya, za) for x in (x0, x1)] + [(x, yb, zb) for x in (x0, x1)]
    v += [(x, y + thickness, z) for (x, y, z) in v]
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    return mesh(name, v, faces, mat, group or castle)


# --- The hidden stair: from the hall's east doorway up to the inner court -----------
stair_mid_x = (STAIR_X0 + STAIR_X1) / 2
stair_w = STAIR_X1 - STAIR_X0
box('Stair landing',(stair_mid_x,-.65,(-32.4+STAIR_Z0)/2),(stair_w,1.3,-32.4-STAIR_Z0),group=hall,solid=True)
steps = 28
run = (STAIR_Z0 - STAIR_Z1) / steps
for k in range(steps):
    top = COURT_Y * (k + 1) / steps - (.006 if k == steps - 1 else 0)   # last tread just under the court paving
    box('Stair step',(stair_mid_x,top/2,STAIR_Z0-run*(k+.5)),(stair_w,top,run+.01),trim if k % 2 else stone[1])
# One smooth ramp under the steps for the capsule; the steps themselves are only visual.
ramp = slab_yz('COL_Stair ramp',STAIR_X0,STAIR_X1,(STAIR_Z0,-.6),(STAIR_Z1,COURT_Y-.6),.6,collision_mat,collision)
box('Stair outer wall',(STAIR_X1+.6,6,(-32.4+STAIR_Z1)/2),(1.2,12,-32.4-STAIR_Z1),group=hall,solid=True)
box('Stair end wall',(stair_mid_x+.6,5,-32.9),(stair_w+1.2,10,1),group=hall,solid=True)
box('Stair inner wall',(HALL_X+.6,9.6,(COURT_Z0+STAIR_Z1)/2),(1.2,5.2,COURT_Z0-STAIR_Z1),group=hall,solid=True)
slab_yz('Stair ceiling',STAIR_X0,STAIR_X1,(STAIR_Z0+.6,4.2),(STAIR_Z1,COURT_Y+4.2),.5,stone[2])
box('Stair ceiling flat',(stair_mid_x,4.45,(-32.4+STAIR_Z0+.6)/2),(stair_w,.5,-32.4-STAIR_Z0-.6),stone[2])
box('Stair portal lintel',(stair_mid_x,COURT_Y+6.2,STAIR_Z1+.24),(stair_w+1.32,4,.6),trim)
torch(STAIR_X1-.55,-40.5,COURT_Y*(STAIR_Z0+40.5)/(STAIR_Z0-STAIR_Z1)+2.3,'wall',wall_x=STAIR_X1)

# --- The inner court, on the keep terrace between the ward halls -------------------
court_mid = (COURT_Z0 + COURT_Z1) / 2
box('Court paving',(0,COURT_Y/2,(STAIR_Z1+COURT_Z1)/2),(COURT_X*2,COURT_Y,STAIR_Z1-COURT_Z1),group=castle,solid=True)
for x0, x1 in [(-COURT_X, STAIR_X0), (STAIR_X1, COURT_X)]:
    box('Court paving front',((x0+x1)/2,COURT_Y/2,(COURT_Z0+STAIR_Z1)/2),(x1-x0,COURT_Y,COURT_Z0-STAIR_Z1),group=castle,solid=True)
# Walls of the court (collision proxies sit inside the decoration, see README).
box('COL_Court keep side',(0,COURT_Y+8,COURT_Z1+1.2),(COURT_X*2,16,2.4),collision_mat,collision)
for side in [-1,1]:
    box('COL_Court ward side',(side*(COURT_X+.8),COURT_Y+8,court_mid),(2.4,16,COURT_Z0-COURT_Z1),collision_mat,collision)
box('COL_Court front arcade',((-COURT_X+STAIR_X0)/2,COURT_Y+3,COURT_Z0-.9),(COURT_X+STAIR_X0,6,1.8),collision_mat,collision)
box('COL_Court front corner',((STAIR_X1+COURT_X)/2,COURT_Y+3,COURT_Z0-.6),(COURT_X-STAIR_X1,6,1.2),collision_mat,collision)
# Blind cloister arcade on the hall's back wall, facing the court.
for x in [-12.5,-7.5,-2.5,2.5]:
    arch('Court arcade',x,COURT_Y,COURT_Z0-.35,3.6,7.5,.7,castle)
box('Court arcade recess',(-5,COURT_Y+3.6,COURT_Z0-.05),(21,7.2,.1),dark)
box('Court front corner wall',((STAIR_X1+1.2+COURT_X)/2,COURT_Y+6,COURT_Z0-.6),(COURT_X-STAIR_X1-1.2,12,1.2))
box('Court front corner wall top',(STAIR_X1+.6,COURT_Y+8.5,COURT_Z0-.6),(1.2,7,1.18))   # above the stair wall (ends at 12 m)
# The well at the heart of the court.
well_z = court_mid - .5
cylinder('Well ring',(0,COURT_Y+.5,well_z),1.55,1,trim,castle,sides=18)
cylinder('Well lip',(0,COURT_Y+1.05,well_z),1.7,.14,trim,castle,sides=18)
cylinder('Well dark',(0,COURT_Y+.98,well_z),1.28,.02,dark,castle,sides=18)
for dx in [-1,1]:
    box('Well post',(dx*1.65,COURT_Y+1.8,well_z),(.22,3.6,.22),oak)
box('Well beam',(0,COURT_Y+3.5,well_z),(3.7,.24,.24),oak)
cylinder('Well chain',(0,COURT_Y+2.4,well_z),.03,2.2,dark,props,sides=4)
box('COL_Well',(0,COURT_Y+.8,well_z),(3.6,1.6,3.4),collision_mat,collision)
marker('Well',(0,COURT_Y-3,well_z))
# A dead tree in the west corner, branches clawing at the sky.
tree_x, tree_z = -11.5, court_mid - 2.5
cylinder('Dead trunk',(tree_x,COURT_Y+2.6,tree_z),.32,5.2,oak,castle,top=.18,sides=7)
for a, b in [((0,3.6),(-1.8,5.6)), ((0,4.4),(1.5,6.4)), ((-1.2,5.0),(-2.4,6.1)), ((.8,5.6),(1.0,7.2)), ((0,5.0),(.3,6.8))]:
    strut('Dead branch',(tree_x+a[0],COURT_Y+a[1]),(tree_x+b[0],COURT_Y+b[1]),tree_z+(a[0]-b[0])*.2,.16,.16,oak)
box('COL_Dead tree',(tree_x,COURT_Y+2,tree_z),(1,4,1),collision_mat,collision)
# Faceless statues along the ward walls: hooded robes, heads worn smooth.
for side in [-1,1]:
    for z in [court_mid+2.2, court_mid-3.4]:
        sx = side*(COURT_X-1.4)
        box('Statue plinth',(sx,COURT_Y+.6,z),(1.4,1.2,1.4),trim)
        cylinder('Statue robe',(sx,COURT_Y+2.5,z),.6,2.6,trim,castle,top=.34,sides=10)
        cylinder('Statue hood',(sx,COURT_Y+4.05,z),.42,.8,trim,castle,top=.08,sides=10)
        box('Statue face',(sx-side*.3,COURT_Y+3.85,z),(.08,.42,.3),dark)
        box('COL_Statue',(sx,COURT_Y+2.2,z),(1.6,4.4,1.6),collision_mat,collision)
# The keep's great door in the west portal, and braziers flanking it.
door_z = -56.15
box('Keep door',(0,COURT_Y+6.6,door_z),(7.6,13.2,.4),oak)
for y in [2.5,6.6,10.7]:
    box('Keep door strap',(0,COURT_Y+y,door_z+.25),(7.4,.35,.1),dark)
    for k in range(13):
        box('Keep door stud',(-3.3+k*.55,COURT_Y+y,door_z+.31),(.12,.12,.08),dark)
box('Keep door seam',(0,COURT_Y+6.6,door_z+.24),(.1,13.2,.06),dark)
for dx in [-.5,.5]:
    cylinder('Keep door ring',(dx,COURT_Y+4.2,door_z+.33),.28,.06,dark,props,sides=12).rotation_euler.x=math.pi/2
marker('KeepDoor',(0,COURT_Y+1.5,door_z))
for side in [-1,1]:
    torch(side*5.6,COURT_Z1+3.6,COURT_Y+2.3,'stand',floor=COURT_Y)
    # Braziers before the cloister arcade light the court's near side.
    torch(side*7.2 - (3 if side > 0 else 0),COURT_Z0-2.4,COURT_Y+2.3,'stand',floor=COURT_Y)

cliff('Fortress bedrock',0,-52,-80,49,78)
for side in [-1,1]:
    cliff('Cliff shoulder',side*28,-24,-68,18,64)
    # Lower curtain with square flanking towers.
    box('Curtain foundation',(side*25,-22,-41),(15.6,44,23.6))
    for z in [-30,-41,-52]:
        strut('Foundation buttress',(side*33.5,-40),(side*33.5,0),z,2.6,2.2)
    box('Lower curtain wall',(side*25,8,-41),(16,16,24))
    box('Lower coping',(side*25,16,-41),(17,.8,25),trim)
    battlements('Curtain merlon',side*17,side*33,16.4,-28.9,.8)
    lancets('Curtain arrow slit',side*18 if side<0 else side*32,side*32 if side<0 else side*18,6,15,-28.95,3.2,5,.35,1.8)
    for i,z in enumerate([-30,-40,-50]):
        gothic_tower('Flanking tower',side*(31+i*1.5),z,12,15+i*5,4.4,spire=10+i*4)
    # Inner ward halls stepping up toward the keep.
    gothic_window_wall('Inner ward hall',side*(COURT_X+6),-48,7,12,23,14)
    gothic_tower('Ward spire',side*24,-58,18,30,5.2,spire=22)
    gothic_tower('Lesser spire',side*36,-68,8,34,4.2,spire=18)
    gothic_tower('High rear spire',side*9,-86,30,40,4.5,spire=24)

box('Keep terrace',(0,-16.03,-66),(46,46,38))   # top 3 cm under the court paving (no z-fighting)

# The cathedral keep: a black west front with twin towers, rose window and crown spire.
box('Cathedral nave',(0,31,-72),(22,48,30))
box('Cathedral west front',(0,30,-57.5),(17,46,3))
prism('Nave roof',0,55,-72,23.5,15,31,roof)
prism('West gable',0,53,-56.6,17,14,1.6,trim)
needle('West gable finial',0,67,-56.6,.5,6,trim,4)
for x in [-5,5]:
    pinnacle('West front pinnacle',x,53,-56.14,.8,7)
arch('West portal',0,7,-55.9,8,24,1.6,castle)
box('West portal recess',(0,17,-56.3),(8,20,.2),dark)
lancets('West portal tracery',-3.6,3.6,10,24,-56.15,1.8,4.2,.45,3.2)
cylinder('Rose window',(0,41,-55.95),4.6,.3,rose,castle,sides=48).rotation_euler.x=math.pi/2
cylinder('Rose ring',(0,41,-56.05),5.3,.3,trim,castle,sides=48).rotation_euler.x=math.pi/2
# The stained glass (with its tracery) is a runtime texture: public/textures/rose-window.jpg.
for x in [-7.5,7.5]:
    box('West front buttress',(x,28,-56),(1.6,44,2.2),trim)
for side in [-1,1]:
    gothic_tower('West tower',side*13,-59,6,62,8,spire=36,window_from=22)
    for k,z in enumerate([-63,-71,-79]):
        px = side*19.5
        box('Flying pier',(px,8+15,z),(2,30,2.2),trim)
        pinnacle('Flying pier pinnacle',px,38,z,1.3,6)
        strut('Flying buttress',(px,36),(side*11,48),z,1.1,1.4)
        strut('Flying buttress',(px,26),(side*11,34),z,1.1,1.4)
        box('Nave clerestory',(side*11.05,42,z+4),(.1,6,1.4),window_single)
    battlements('Nave merlon',-72-14,-72+14,55,side*11.3,.5,along_z=True,spacing=2.5)

# Crossing tower and the crown spire, the tallest point of the fortress.
gothic_tower('Crossing tower',0,-78,55,20,9,pinnacles=True)
cylinder('Crown drum',(0,81,-78),4.2,6,stone[2],castle,sides=8,phase=math.pi/8)
for k in range(8):
    a = k*math.tau/8+math.pi/8
    pinnacle('Crown pinnacle',math.cos(a)*4.6,84,-78+math.sin(a)*4.6,.6,5)
needle('Crown spire',0,84,-78,4,46)

# A lantern tower joined to the keep by an arched sky-bridge.
gothic_tower('Lantern tower',35,-59,4,48,5.5,spire=16,lantern_top=True)
arch('Sky bridge',25.5,4,-59,13,34,3,castle)
box('Sky bridge deck',(25.5,39.5,-59),(15,1.4,3.4),trim)
battlements('Sky bridge merlon',18.5,32,40.2,-57.4,.4,spacing=1.4)
gothic_tower('Gallows tower',-34,-52,0,52,5,spire=26)
arch('Low bridge',-26.06,0,-55,10,26,2.6,castle)
box('Low bridge deck',(-26,27,-55),(11,1.2,3),trim)

# Ruined towers rising out of the abyss on either side of the crossing.
gothic_tower('Abyss tower',-74,-12,-60,78,7,spire=22,window_from=-10)
gothic_tower('Abyss tower',66,28,-70,74,6,spire=18,window_from=-20)

for side in [-1,1]:
    for i in range(5):
        x=side*(40+i*25)
        cliff('Distant mountain',x,-70-rng.uniform(0,100),-100,28+rng.random()*20,85+rng.random()*65)
    for z in [65,28,-5]:
        cliff('Chasm wall',side*(28+rng.random()*14),z,-80,15+rng.random()*7,35+rng.random()*25)

from mountains import fit_mountains
fit_mountains(root)


def craggy(obj, budget):
    """Break a stretched library ridge into crags: subdivide, layer three displacements, decimate.

    Modifiers stay live in the .blend and are applied by the exporter. Sizes scale with the rock,
    so a 150 m mountain gets proportionally larger masses than a 40 m outcrop.
    """
    size = max(obj.dimensions)
    # The library ridges have duplicate vertices along seams; displacing those along their own
    # normals tears visible cracks into the rock, so weld them first.
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.02)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.polygons.foreach_set('use_smooth', [True] * len(obj.data.polygons))
    sub = obj.modifiers.new('Crag subdivide', 'SUBSURF')
    sub.subdivision_type = 'SIMPLE'
    sub.levels = sub.render_levels = 2
    layers = [('Crag mass', 'CLOUDS', .2, .075, 4), ('Crag ledges', 'CLOUDS', .06, .045, 3), ('Crag grit', 'CLOUDS', .018, .013, 2)]
    for name, kind, scale, strength, depth in layers:
        tex = bpy.data.textures.new(f'{obj.name} {name}', kind)
        tex.noise_scale = size * scale
        if kind == 'CLOUDS':
            tex.noise_depth = depth
            tex.noise_basis = 'BLENDER_ORIGINAL'
        disp = obj.modifiers.new(name, 'DISPLACE')
        disp.texture = tex
        disp.texture_coords = 'GLOBAL'
        disp.strength = size * strength
        disp.mid_level = .5
    dec = obj.modifiers.new('Crag budget', 'DECIMATE')
    dec.ratio = budget


for obj in bpy.data.collections['Terrain'].objects:
    # Rocks the player passes close to keep more detail than the distant range.
    craggy(obj, .22 if obj.name.startswith('Distant mountain') else .45)


# --- Enclosing mountain ranges ------------------------------------------------
from mathutils import Vector, noise

RANGE_CENTER = (0, 10)             # three.js x, z: roughly the middle of the route
RANGE_STRETCH = 1.3                # rings are ellipses, longer along the route (z)
# Directions (azimuth in the x-z plane) kept low so the moon and the far world stay visible.
VIEW_GAPS = [(math.atan2(-1, -.66), .5, .55), (math.atan2(-.85, .52), .4, .32)]


def ridge_height(x, z, seed):
    p = Vector((x * .0075 + seed, z * .0075 - seed, seed * .37))
    ridged = noise.ridged_multi_fractal(p, .9, 2.15, 6, 1., 2.3, noise_basis='PERLIN_ORIGINAL')
    detail = noise.noise(Vector((x * .045, z * .045, seed)), noise_basis='PERLIN_ORIGINAL')
    return ridged, detail


def mountain_ring(name, r_in, r_out, crest, base_y, peak, seed, segments, rows):
    """A closed ring of ridged peaks: rises out of the abyss, crests, then falls away behind."""
    cx, cz = RANGE_CENTER
    samples = []
    for j in range(rows + 1):
        t = j / rows
        r = r_in + (r_out - r_in) * t
        envelope = math.sin(min(1, t / crest) * math.pi / 2) if t < crest else 1 - ((t - crest) / (1 - crest)) ** 1.6 * .75
        for i in range(segments):
            a = i / segments * math.tau
            x, z = cx + math.cos(a) * r, cz + math.sin(a) * r * RANGE_STRETCH
            gap = 1.
            for direction, width, depth in VIEW_GAPS:
                d = math.atan2(math.sin(a - direction), math.cos(a - direction))
                gap -= depth * math.exp(-(d * d) / (2 * width * width))
            samples.append((x, z, envelope * gap, *ridge_height(x, z, seed)))
    lo = min(sample[3] for sample in samples)
    hi = max(sample[3] for sample in samples)
    vertices = [(x, base_y + env * peak * (.22 + .78 * ((ridged - lo) / (hi - lo)) ** 1.15) + env * detail * peak * .05, z)
                for x, z, env, ridged, detail in samples]
    faces = [(j * segments + i, j * segments + (i + 1) % segments, (j + 1) * segments + (i + 1) % segments, (j + 1) * segments + i)
             for j in range(rows) for i in range(segments)]
    obj = mesh(name, vertices, faces, range_rock, terrain)
    obj.data.polygons.foreach_set('use_smooth', [True] * len(obj.data.polygons))
    return obj, vertices, segments


mountain_ring('Middle range', 205, 380, .45, -95, 235, 3.1, 520, 30)
mountain_ring('Far range', 400, 530, .5, -60, 330, 7.7, 400, 20)


marker('PlayerSpawn',(0,0,103))
bpy.context.scene.unit_settings.system='METRIC'
bpy.context.scene.unit_settings.scale_length=1
bpy.context.preferences.filepaths.file_preview_type='NONE'
collision.hide_render=True
for obj in collision.objects:
    obj.display_type='WIRE'
    obj.hide_render=True
bpy.context.scene.world.color=(.08,.10,.14)
# Useful initial Blender viewport: entire environment, material-colored solid mode.
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            area.spaces.active.clip_end=1500
            area.spaces.active.shading.color_type='MATERIAL'
            area.spaces.active.region_3d.view_distance=150
bpy.ops.object.select_all(action='DESELECT')
root.joinpath('scenes').mkdir(exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(root/'scenes/nether-fortress.blend'))
export(root)
print('\nEditable scene generated successfully.')
