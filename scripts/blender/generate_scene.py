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
window = material('Distant candlelight', (1, .49, .16), emission=1.8)
cloth = material('Faded crimson', (.20, .045, .038))
oak = material('Gate oak', (.09, .06, .045))
lantern = material('Lantern glow', (1, .42, .12), emission=6)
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
            box(name+' window',(x+side*radius*.35,y,z+radius*.94),(.42,1.45,.09),window)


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


def prism(name, x, y0, z, width, height, depth, mat):
    """Gable / roof: a triangle in the x-y plane, extruded along z."""
    w, d = width/2, depth/2
    v = [(x-w, y0, z+d), (x+w, y0, z+d), (x, y0+height, z+d),
         (x-w, y0, z-d), (x+w, y0, z-d), (x, y0+height, z-d)]
    return mesh(name, v, [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], mat, castle)


def strut(name, a, b, z, thickness, depth, mat=None):
    """Beam between two x-y points at fixed z (flying buttresses)."""
    dx, dy = b[0]-a[0], b[1]-a[1]
    length = math.hypot(dx, dy)
    nx, ny = -dy/length*thickness/2, dx/length*thickness/2
    quad = [(a[0]-nx, a[1]-ny), (b[0]-nx, b[1]-ny), (b[0]+nx, b[1]+ny), (a[0]+nx, a[1]+ny)]
    v = [(px, py, z+dz) for dz in [-depth/2, depth/2] for px, py in quad]
    return mesh(name, v, [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], mat or trim, castle)


def lancets(name, x0, x1, y0, y1, z, step_x=2.2, step_y=7, w=.6, h=2.6):
    """Rows of tall lancet windows on a +z facing wall."""
    cols = max(1, int((x1-x0)/step_x))
    for i in range(cols):
        x = x0+(i+.5)*(x1-x0)/cols
        y = y0
        while y+h < y1:
            box(name, (x, y+h/2, z), (w, h, .1), window)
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


def gothic_tower(name, x, z, base, height, w, spire=None, window_from=None, lantern_top=False, pinnacles=True):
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
    for y in range(int(start), int(top-4), 6):
        box(name+' lancet', (x, y+1.3, z+w/2+.04), (max(.45, w*.12), 2.6, .1), window)
    drum_top = top+.45
    if lantern_top:
        # Open belfry glowing from within, like a beacon above the abyss.
        lw = w*.7
        box(name+' lantern core', (x, top+3, z), (lw*.8, 5.2, lw*.8), lantern)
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
box('Passage roof',(0,7.8,100),(12,1,27),group=passage,solid=True)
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
    box('Bridge module',(0,-.65,z),(8,1.3,3.96),group=bridge)
    for lane in range(4):
        box('Deck paving',(-2.7+lane*1.8,-.025,z+rng.uniform(-.04,.04)),(1.76,.10,3.88),group=bridge)
    for side in [-1,1]:
        box('Parapet',(side*3.95,.75,z),(.65,1.5,3.96),group=bridge)
        box('Parapet cap',(side*3.95,1.55,z),(.85,.2,3.96),trim,bridge)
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
    box('Court shoulder',(side*8,-.65,5),(10,1.3,3),group=castle,solid=True)
    box('Court front wall',(side*8,.7,5),(9,1.4,.7),group=castle,solid=True)
    for z in [-1,-9,-17]:
        pinnacle('Court post',side*12.6,1.4,z,.8,1.6)
    torch(side*8,-15,2.5,'stand')
    # Tall stone braziers guard the portal.
    box('Portal brazier plinth',(side*5.6,.7,-20.6),(1.1,1.4,1.1),trim,castle,solid=True)
    torch(side*5.6,-20.6,2.3,floor=1.4)

    # Twin gate towers with banners and needle spires.
    gothic_tower('Gate tower',side*10,-26,0,31,6.5,spire=24,window_from=19)
    box('Gate facade',(side*8,7.5,-26),(8,15,7),group=castle,solid=True)
    for z in [-31,-37]:
        box('Gate buttress',(side*14,6,z),(2.2,12,2.5),trim)
        pinnacle('Gate buttress pinnacle',side*14,12,z,1,4)
    box('Banner',(side*10,10.5,-22.62),(2.1,9,.12),cloth)
    box('Banner rod',(side*10,15.1,-22.6),(2.8,.14,.14),dark,props)
    for y in [8.6,12.4]:
        box('Banner sigil',(side*10,y,-22.54),(.5,.5,.04),dark,props)

# Deeply recessed pointed portal: nested archivolts, gable and pinnacles.
box('Gate lintel',(0,13.3,-26),(12,5,7))
arch('Main portal',0,0,-22.2,7.8,10,1.5,castle)
arch('Portal archivolt',0,0,-22.75,9.6,12.6,.8,castle)
prism('Portal gable',0,15.8,-23.3,12.5,9,1.4,trim)
prism('Portal gable stone',0,15.8,-24.6,12,8.4,2.6,stone[1])
box('Gable rose',(0,19.2,-22.5),(1.6,1.6,.1),window)
for side in [-1,1]:
    pinnacle('Gable pinnacle',side*6.2,15.8,-23.2,.9,6.5)
needle('Gable finial',0,24.8,-23.3,.35,3.5,trim,4)
battlements('Gate walk merlon',-6,6,15.8,-29.4,.6)
box('Sealed gate',(0,4.7,-23),(7.5,9.4,.65),oak,castle,solid=True)
box('Gate leaf seam',(0,4.7,-22.66),(.12,9.4,.06),dark)
for side in [-1,1]:
    box('Gate frame post',(side*3.72,4.7,-22.64),(.18,9.4,.1),dark)
    for y in [1.6,4.7,7.8]:
        # Strap hinge running from the outer edge toward the seam, with a tapered tip.
        box('Gate strap',(side*2.05,y,-22.62),(3.2,.3,.1),dark)
        strut('Gate strap tip',(side*.45,y),(side*.18,y),-22.62,.18,.1,dark)
        for k in range(7):
            box('Gate stud',(side*(3.45-k*.47),y,-22.55),(.11,.11,.08),dark)
box('Gate lintel beam',(0,9.25,-22.62),(7.5,.3,.1),dark)
cylinder('Gate seal',(0,2.3,-22.45),.4,.10,gold,props,sides=4).rotation_euler.x=math.pi/2
marker('GateSeal',(0,1.5,-23))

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
    gothic_window_wall('Inner ward hall',side*19,-48,7,12,23,14)
    gothic_tower('Ward spire',side*24,-58,18,30,5.2,spire=22)
    gothic_tower('Lesser spire',side*36,-68,8,34,4.2,spire=18)
    gothic_tower('High rear spire',side*9,-86,30,40,4.5,spire=24)

box('Keep terrace',(0,-16,-66),(46,46,38))
battlements('Terrace merlon',-22,22,7,-47.4,.7,spacing=2.2)

# The cathedral keep: a black west front with twin towers, rose window and crown spire.
box('Cathedral nave',(0,31,-72),(22,48,30))
box('Cathedral west front',(0,30,-57.5),(17,46,3))
prism('Nave roof',0,55,-72,23.5,15,31,roof)
prism('West gable',0,53,-56.6,17,14,1.6,trim)
needle('West gable finial',0,67,-56.6,.5,6,trim,4)
for x in [-5,5]:
    pinnacle('West front pinnacle',x,53,-56.2,.8,7)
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
        box('Nave clerestory',(side*11.05,42,z+4),(.1,6,1.4),window)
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
arch('Low bridge',-26,0,-55,10,26,2.6,castle)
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
