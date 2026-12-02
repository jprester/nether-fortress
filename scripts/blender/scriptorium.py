"""The Scriptorium: the west ward hall, hollowed into a two-level library.

The loop: the court's oak door leads in; the first seal waits in an iron reliquary on the west gallery.
Taking it slams the court door, so the way out is the stairwell in the floor: down into the undercroft
and east along a passage between the gate buttresses, to the hall's west door, barred on this side.

The shell, floors, stairs and passage are part of fortress.glb (they are seen from outside or carry
the player). The furnishings are a streamed area (area-scriptorium.glb), drawn only nearby.
Coordinates are three.js (see layout.py). Shared rng draws are preserved where this module replaces
solid masses that used to draw a stone tint, so the rest of the fortress keeps its look.
"""
import random

from kit import *     # noqa: F401,F403
from layout import *  # noqa: F401,F403

# Book runs in three leather tints (one texture, src/surfaces.ts), so neighbouring runs never match.
book_mats = [material('Book row', (.35, .25, .2)), material('Book row red', (.4, .18, .14)), material('Book row green', (.2, .24, .18))]
shelf_rng = random.Random(77)   # its own sequence: the fortress's shared rng is untouched
parchment = material('Journal parchment', (.6, .54, .42))
seal_glow = material('Seal ember', (1, .42, .14), emission=1.1)   # warm, not a brazier: it should invite, not blaze


# --- Replacements for solid masses ---------------------------------------------------

def shell(name, x, z, base, width, height, depth):
    """The ward hall's body as walls instead of a solid block; the exterior is unchanged."""
    mat = rng.choice(stone)                       # the solid block drew one tint
    x0, x1, z0, z1, top = x-width/2, x+width/2, z+depth/2, z-depth/2, base+height
    slab(name+' west wall', (x0, SCR_X0), (base, top), (z1, z0), mat, solid=True)
    slab(name+' north wall', (SCR_X0, x1), (base, top), (SCR_Z0, z0), mat, solid=True)
    slab(name+' south wall', (SCR_X0, x1), (base, top), (z1, SCR_Z1), mat, solid=True)
    # East wall, facing the court: an opening for the oak door (collision comes from the court wall proxy).
    d0, d1 = COURT_DOOR_Z+COURT_DOOR_W/2, COURT_DOOR_Z-COURT_DOOR_W/2
    for a, b in [(SCR_Z0, d0), (d1, SCR_Z1)]:
        slab(name+' east wall', (SCR_X1, x1), (base, top), (a, b), mat)
    slab(name+' east wall', (SCR_X1, x1), (base+COURT_DOOR_H, top), (d0, d1), mat)
    # Floor (with the stairwell down to the undercroft) and the oak ceiling under the roof space.
    slab(name+' floor', (SCR_X0, UND_X0), (base-.6, base), (SCR_Z1, SCR_Z0), mat, solid=True)
    slab(name+' floor', (UND_X1, x1), (base-.6, base), (SCR_Z1, SCR_Z0), mat, solid=True)
    slab(name+' floor', (UND_X0, UND_X1), (base-.6, base), (SCR_Z1, UND_Z1), mat, solid=True)
    slab(name+' ceiling', (SCR_X0, SCR_X1), (SCR_CEIL, SCR_CEIL+.5), (SCR_Z1, SCR_Z0), oak)
    doorway(x1, 1, COURT_DOOR_Z, COURT_DOOR_W, COURT_DOOR_H, floor=base)


def curtain():
    """The west lower curtain, split around the undercroft passage and the scriptorium above it."""
    mat = rng.choice(stone)                       # the solid curtain drew one tint
    w0, w1 = UND_X0-.55, UND_X1+.55               # undercroft stair walls, outer faces
    for xr, yr, zr in [
        ((-33, -17), (0, 16), (-32.25, -29)),       # in front of the passage (the gate walk side)
        ((-33, -17), (5.25, 16), (-35.75, -32.25)), # over the passage
        ((-33, w0), (0, 5.25), (-35.75, -32.25)),   # west of the passage's end wall
        ((-33, -28), (0, 16), (-53, -35.75)),       # the strip west of the scriptorium
        ((-28, w0), (0, 16), (-41, -35.75)),        # beside the undercroft stair
        ((w1, -17), (0, 16), (-41, -35.75)),
        ((w0, w1), (7.5, 16), (-41, -35.75)),       # over the stair's ceiling
        ((-28, w0), (0, 6.4), (-53, -41)),          # under the scriptorium floor
        ((w1, -16.8), (0, 6.4), (-53, -41)),
        ((w0, w1), (0, 6.4), (-53, UND_Z1)),
    ]:
        slab('Lower curtain wall', xr, yr, zr, mat)
    slab('Lower coping', (-33.5, -16.5), (15.6, 16.4), (-41, -28.5), trim)
    slab('Lower coping', (-33.5, -28), (15.6, 16.4), (-53.5, -41), trim)


def hall_west_wall(wall_x, col_x, col_w, z0, z1):
    """The hall's low west wall and its collision, with the barred door to the undercroft."""
    mat = rng.choice(stone)                       # the unbroken wall drew one tint
    d0, d1 = DOOR_Z+DOOR_W/2, DOOR_Z-DOOR_W/2
    for a, b in [(z0, d0), (d1, z1)]:
        collider('COL_Hall wall west', (col_x-col_w/2, col_x+col_w/2), (0, WALL_TOP), (a, b))
        slab('Hall wall low', (wall_x-.6, wall_x+.6), (0, 5), (a, b), mat)
    collider('COL_Hall wall over west door', (col_x-col_w/2, col_x+col_w/2), (WEST_DOOR_H, WALL_TOP), (d0, d1))
    slab('Hall wall over west door', (wall_x-.6, wall_x+.6), (WEST_DOOR_H, 5), (d0, d1), mat)
    doorway(-HALL_X, 1, DOOR_Z, DOOR_W, WEST_DOOR_H)
    # The oak leaf, barred on the undercroft side. Leaves are hinged at the north jamb.
    for part, xr in [('West door leaf', (-9.07, -8.93))]:
        to_leaf(slab(part, xr, (0, WEST_DOOR_H-.04), (d1+.03, d0-.03), oak), 'west_door')
    for y in [.6, 1.8, 3.0]:
        for x in [-8.915, -9.085]:
            to_leaf(slab('West door strap', (x-.015, x+.015), (y-.1, y+.1), (d1+.12, d0-.12), dark), 'west_door')
    to_leaf(slab('West door bar', (-9.4, -9.22), (1.5, 1.72), (d1-.12, d0+.12), oak), 'west_bar')
    collider('COL_Door_west', (-9.4, -8.6), (0, WEST_DOOR_H), (d1, d0))
    collider('COL_Door west open', (-8.4, -6.8), (0, WEST_DOOR_H), (d0-.75, d0))   # where the open leaf rests
    interactable('west_door', 'door', (-9.0, 1.6, DOOR_Z), hinge=[-9.0, d0-.03], swing=-1.45,
                 open=False, barred=[-1, 0], bar='west_bar', collider='COL_Door_west', reach=3.0)


def court_wall_collider():
    """The court's west wall proxy, with a gap for the scriptorium door."""
    d0, d1 = COURT_DOOR_Z+COURT_DOOR_W/2, COURT_DOOR_Z-COURT_DOOR_W/2
    xr, top = (-17, -15.6), COURT_Y+16
    for a, b in [(SCR_Z0, d0), (d1, COURT_Z1)]:
        collider('COL_Court ward side', xr, (COURT_Y, top), (a, b))
    collider('COL_Court ward side over door', xr, (COURT_Y+COURT_DOOR_H, top), (d0, d1))


# --- The undercroft: stair and passage --------------------------------------------------

def undercroft():
    mat, roof = stone[1], stone[2]
    w0, w1 = UND_X0-.55, UND_X1+.55
    # The passage between the gate buttresses, east to the hall's barred west door.
    slab('Undercroft floor', (w0, PASS_X1), (-1, 0), (PASS_Z0-.5, PASS_Z1+.5), mat, solid=True)
    slab('Undercroft wall', (w0, PASS_X1), (0, 4.6), (PASS_Z1, PASS_Z1+.5), mat, solid=True)
    # The south wall, open where the descent to the Vigil begins (built in vigil.py).
    slab('Undercroft wall', (UND_X1, DESC_X0), (0, 4.6), (PASS_Z0-.5, PASS_Z0), mat, solid=True)
    slab('Undercroft wall', (DESC_X1, PASS_X1), (0, 4.6), (PASS_Z0-.5, PASS_Z0), mat, solid=True)
    slab('Undercroft wall', (DESC_X0, DESC_X1), (DESC_DOOR_H, 4.6), (PASS_Z0-.5, PASS_Z0), mat, solid=True)
    slab('Undercroft wall', (w0, UND_X0), (0, 4.6), (PASS_Z0, PASS_Z1), mat, solid=True)
    slab('Undercroft roof', (w0, PASS_X1), (4.6, 5.2), (PASS_Z0-.5, PASS_Z1+.5), roof, solid=True)
    # The stair up to the scriptorium floor, under its own sloped ceiling until the stairwell opens.
    steps = 28
    run = (UND_Z0-UND_Z1)/steps
    for k in range(steps):
        top = COURT_Y*(k+1)/steps - (.006 if k == steps-1 else 0)
        slab('Undercroft step', (UND_X0, UND_X1), (0, top), (UND_Z0-run*k, UND_Z0-run*(k+1)-.01), trim if k % 2 else mat)
    slab_yz('COL_Undercroft ramp', UND_X0, UND_X1, (UND_Z0, -.6), (UND_Z1, COURT_Y-.6), .6, collision_mat, collision)
    # Stair walls stop just under the scriptorium floor slab (its edge forms the stairwell's top), and the
    # ceiling ends under the north wall: nothing shares a plane around the stairwell.
    slab('Undercroft stair wall', (w0, UND_X0), (-1, COURT_Y-.62), (UND_Z1, PASS_Z0), mat, solid=True)
    slab('Undercroft stair wall', (UND_X1, w1), (-1, COURT_Y-.62), (UND_Z1, PASS_Z0-.5), mat, solid=True)
    slab_yz('Undercroft stair ceiling', w0, w1, (PASS_Z0, 4.6), (SCR_Z0, 6.45), .5, roof)
    # One torch at the foot of the stair, where the passage turns, and a candle E. left by the barred door.
    torch(UND_X0+.35, (PASS_Z0+PASS_Z1)/2, 2.7, 'wall', wall_x=UND_X0)
    candle(PASS_X1-.9, 0, PASS_Z1-.35, .32)
    candle(PASS_X1-1.15, 0, PASS_Z1-.5, .18)


# --- The furnished room (streamed) ------------------------------------------------------

def shelf(name, xr, yr, zr, group, face, solid=True):
    """A bookcase against a wall, facing `face` ('+x', '-x', '+z' or '-z'): an oak carcass (sides, back,
    plinth, cornice, shelf boards) holding runs of books of varied width, height and depth, with gaps."""
    (x0, x1), (y0, y1), (z0, z1) = sorted(xr), sorted(yr), sorted(zr)
    along_x = face in ('+z', '-z')
    lo, hi = (x0, x1) if along_x else (z0, z1)          # the length axis
    depth = (z1-z0) if along_x else (x1-x0)
    back = {'+x': x0, '-x': x1, '+z': z0, '-z': z1}[face]
    sign = 1 if face[0] == '+' else -1

    def part(n, u0, u1, d0, d1, b0, b1, mat):
        """u along the case, d out from the wall, b up from the floor."""
        dr = (back+sign*d0, back+sign*d1)
        if along_x:
            return slab(n, (u0, u1), (b0, b1), dr, mat, group)
        return slab(n, dr, (b0, b1), (u0, u1), mat, group)

    side, board, plinth, cornice = .05, .035, .12, .1
    part(name+' back', lo, hi, 0, .03, y0, y1, oak)
    for u0, u1 in ((lo, lo+side), (hi-side, hi)):
        part(name+' side', u0, u1, .02, depth, y0, y1+.002, oak)
    part(name+' plinth', lo+side, hi-side, .03, depth-.03, y0, y0+plinth, dark)
    part(name+' cornice', lo-.04, hi+.04, .02, depth+.04, y1, y1+cornice, oak)
    rows = max(1, int((y1-y0-plinth)/.44))
    row = (y1-y0-plinth)/rows
    for r in range(rows):
        floor = y0+plinth+r*row
        if r:
            part(name+' board', lo+side-.002, hi-side+.002, .03, depth-.01, floor-board, floor, oak)
        u = lo+side+.01
        while u < hi-side-.12:
            w = min(shelf_rng.uniform(.2, .8), hi-side-.01-u)
            if shelf_rng.random() < .12:                  # a gap where books were taken
                u += shelf_rng.uniform(.08, .3)
                continue
            h = min(shelf_rng.uniform(.25, .37), row-board-.04)
            front = depth-.03-shelf_rng.uniform(0, .09)     # some runs pushed back
            deep = shelf_rng.uniform(.19, .27)
            part(name+' books', u, u+w, front-deep, front, floor, floor+h, shelf_rng.choice(book_mats))
            u += w+shelf_rng.uniform(.004, .03)
    if solid:
        collider('COL_Bookcase', (x0-.05, x1+.05), (y0, y1+cornice), (z0-.05, z1+.05))


def desk(x, z, w, d, group):
    y = COURT_Y
    slab('Desk top', (x-w/2, x+w/2), (y+.74, y+.8), (z-d/2, z+d/2), oak, group)
    for sx in (-1, 1):
        for sz in (-1, 1):
            slab('Desk leg', (x+sx*(w/2-.1)-.04, x+sx*(w/2-.1)+.04), (y, y+.74), (z+sz*(d/2-.08)-.04, z+sz*(d/2-.08)+.04), dark, group)
    collider('COL_Desk', (x-w/2, x+w/2), (y, y+.9), (z-d/2, z+d/2))


def build():
    group = area('Scriptorium', bounds=[-28, PASS_X1, -55, PASS_Z1+.5])
    base = COURT_Y
    undercroft()

    # The court door: oak, hinged at its north jamb, standing open into the room.
    d0, d1 = COURT_DOOR_Z+COURT_DOOR_W/2, COURT_DOOR_Z-COURT_DOOR_W/2
    to_leaf(slab('Scriptorium door leaf', (-16.46, -16.34), (base, base+COURT_DOOR_H-.04), (d1+.03, d0-.03), oak), 'scriptorium_door')
    for y in [.8, 2.0, 3.2]:
        for x in [-16.325, -16.475]:
            to_leaf(slab('Scriptorium door strap', (x-.015, x+.015), (base+y-.1, base+y+.1), (d1+.12, d0-.12), dark), 'scriptorium_door')
    ring = cylinder('Scriptorium door ring', (-16.3, base+1.9, d1+.45), .16, .04, dark, props, sides=10)
    ring.rotation_euler.y = math.pi/2
    to_leaf(ring, 'scriptorium_door')
    collider('COL_Door_scriptorium', (-16.8, -16.0), (base, base+COURT_DOOR_H), (d1, d0))
    collider('COL_Scriptorium door open', (-18.6, -16.8), (base, base+COURT_DOOR_H), (d0-.7, d0))
    interactable('scriptorium_door', 'door', (-16.4, base+1.6, COURT_DOOR_Z), hinge=[-16.4, d0-.03], swing=1.5,
                 open=True, collider='COL_Door_scriptorium', reach=2.6)

    # The west gallery on oak posts, with a balustrade, reached by a stair along the south wall.
    slab('Gallery floor', (SCR_X0, GALLERY_X), (GALLERY_Y-.3, GALLERY_Y), (SCR_Z1, SCR_Z0), oak, group, solid=True)
    for z in [-42.6, -45.4, -48.2, -51.0]:
        slab('Gallery post', (GALLERY_X-.3, GALLERY_X), (base, GALLERY_Y-.3), (z-.15, z+.15), oak, group, solid=True)
    rail('Gallery rail', (GALLERY_X-.1, GALLERY_X), (SCR_Z0, GSTAIR_Z0), GALLERY_Y, group)
    steps = 14
    run = (GSTAIR_X0-GALLERY_X)/steps
    for k in range(steps):
        x = GSTAIR_X0-run*k
        slab('Gallery step', (x-run-.01, x), (base, base+(GALLERY_Y-base)*(k+1)/steps), (GSTAIR_Z1, GSTAIR_Z0), oak if k % 2 else dark, group)
    slab_xy('COL_Gallery stair ramp', GSTAIR_Z1, GSTAIR_Z0, (GSTAIR_X0, base-.6), (GALLERY_X, GALLERY_Y-.6), .6, collision_mat, collision)
    strut('Gallery stair rail', (GSTAIR_X0, base+1.0), (GALLERY_X, GALLERY_Y+1.0), GSTAIR_Z0+.05, .08, .08, oak)
    for k in range(1, steps, 2):
        x = GSTAIR_X0-run*(k+.5)
        y = base+(GALLERY_Y-base)*(k+1)/steps
        slab('Gallery stair baluster', (x-.03, x+.03), (y, y+.9), (GSTAIR_Z0+.02, GSTAIR_Z0+.08), oak, group)
    collider('COL_Gallery stair side', (GALLERY_X, GSTAIR_X0-.8), (base, GALLERY_Y+1.2), (GSTAIR_Z0, GSTAIR_Z0+.2))
    # Balustrades round the stairwell down to the undercroft (open at its south end, where the stair tops out).
    rail('Stairwell rail', (UND_X0-.1, UND_X0), (SCR_Z0, UND_Z1), base, group)
    rail('Stairwell rail', (UND_X1, UND_X1+.1), (SCR_Z0, UND_Z1), base, group)

    # Bookcases: under and on the gallery, along the north wall either side of the stairwell, on the east wall.
    shelf('Bookcase', (SCR_X0, SCR_X0+.55), (base, GALLERY_Y-.35), (-51.2, -42.2), group, '+x')
    shelf('Bookcase', (-25.1, -22.3), (base, base+4.2), (SCR_Z0-.55, SCR_Z0), group, '-z')
    shelf('Bookcase', (-18.4, SCR_X1), (base, base+4.2), (SCR_Z0-.55, SCR_Z0), group, '-z')
    shelf('Bookcase', (SCR_X1-.55, SCR_X1), (base, base+3.6), (-45.0, -42.6), group, '-x')
    shelf('Bookcase', (SCR_X1-.55, SCR_X1), (base, base+3.6), (-49.3, -46.6), group, '-x')
    shelf('Bookcase', (SCR_X0, SCR_X0+.5), (GALLERY_Y, GALLERY_Y+4), (-46.4, -43.8), group, '+x')
    shelf('Bookcase', (SCR_X0, SCR_X0+.5), (GALLERY_Y, GALLERY_Y+4), (-51.2, -48.2), group, '+x')

    # Reading desks, candles, and the predecessor's journal left open.
    desk(-23.5, -49.0, 2.2, 1.0, group)
    desk(-23.5, -44.8, 2.0, .9, group)
    for x, z, h in [(-24.3, -48.75, .3), (-22.7, -49.25, .22), (-22.9, -44.6, .28), (-24.2, -45.0, .18)]:
        candle(x, base+.8, z, h, group)
    slab('Journal cover', (-23.85, -23.15), (base+.8, base+.83), (-49.2, -48.7), tome_leather, group)
    for x0, x1 in [(-23.82, -23.51), (-23.49, -23.18)]:
        slab('Journal pages', (x0, x1), (base+.83, base+.865), (-49.17, -48.73), parchment, group)
    for x, z, h, w in [(-24.4, -44.55, .09, .32), (-24.4, -44.55, .17, .28), (-22.6, -45.0, .08, .3)]:
        slab('Closed book', (x-w/2, x+w/2), (base+.8, base+.8+h), (z-.2, z+.2), tome_leather if h < .15 else cloth, group)
    interactable('journal', 'note', (-23.5, base+.85, -48.95), reach=2.2)

    # The reliquary at the gallery's north end: a stone pedestal, an iron cage, and the first seal.
    sx, sz, sy = -26.0, -42.7, GALLERY_Y
    slab('Reliquary pedestal', (sx-.35, sx+.35), (sy, sy+.9), (sz-.35, sz+.35), trim, group)
    collider('COL_Reliquary', (sx-.4, sx+.4), (sy, sy+1.8), (sz-.4, sz+.4))
    slab('Reliquary plate', (sx-.4, sx+.4), (sy+.9, sy+.96), (sz-.4, sz+.4), dark, group)
    for cx in (-1, 1):
        for cz in (-1, 1):
            slab('Reliquary bar', (sx+cx*.3-.02, sx+cx*.3+.02), (sy+.96, sy+1.66), (sz+cz*.3-.02, sz+cz*.3+.02), dark, group)
    slab('Reliquary cap', (sx-.36, sx+.36), (sy+1.66, sy+1.72), (sz-.36, sz+.36), dark, group)
    # Upright, facing down the gallery toward the player who comes for it: an ember disc in an iron rim.
    seal = cylinder('Scriptorium seal', (sx, sy+1.26, sz-.01), .13, .04, seal_glow, props, sides=20)
    seal.rotation_euler.x = math.pi/2
    to_leaf(seal, 'seal_scriptorium')
    rim = cylinder('Scriptorium seal rim', (sx, sy+1.26, sz+.02), .19, .03, dark, props, sides=20)
    rim.rotation_euler.x = math.pi/2
    to_leaf(rim, 'seal_scriptorium')
    for k in range(6):
        a = k*math.tau/6
        to_leaf(slab('Scriptorium seal tooth', (sx+math.cos(a)*.2-.025, sx+math.cos(a)*.2+.025),
                     (sy+1.26+math.sin(a)*.2-.025, sy+1.26+math.sin(a)*.2+.025), (sz, sz+.04), dark), 'seal_scriptorium')
    candle(-26.7, sy, -43.5, .45, group)
    candle(-25.65, sy, -43.4, .3, group)
    interactable('seal_scriptorium', 'seal', (sx, sy+1.26, sz), reach=2.2, part='seal_scriptorium')

    # Fire: a torch over the court door outside, one inside it, one on the gallery.
    torch(-15.65, COURT_DOOR_Z, base+6.4, 'wall', wall_x=-16)
    torch(SCR_X1-.35, -45.8, base+2.6, 'wall', wall_x=SCR_X1)
    torch(SCR_X0+.35, -47.3, GALLERY_Y+2.4, 'wall', wall_x=SCR_X0)

    # Oak beams under the ceiling, and a cold iron wheel of candle stubs hanging on a chain.
    for z in [-43.6, -46.6, -49.6, -52.6]:
        slab('Ceiling beam', (SCR_X0, SCR_X1), (SCR_CEIL-.45, SCR_CEIL), (z-.18, z+.18), oak, group)
    cylinder('Chandelier', (-21.5, 14.2, -48.0), 1.1, .08, dark, group, sides=16)
    cylinder('Chandelier chain', (-21.5, 16.1, -48.0), .03, 3.8, dark, group, sides=4)
    for k in range(8):
        a = k*math.tau/8
        cylinder('Candle stub', (-21.5+math.cos(a)*.95, 14.32, -48.0+math.sin(a)*.95), .045, .16, wax, group, sides=6)

    # Indoor volumes: the room, the stair and the passage (which reaches into the hall's doorway).
    bpy.context.scene['interiors'] = list(bpy.context.scene['interiors']) + [
        SCR_X0, SCR_X1, SCR_Z1, SCR_Z0, .5,
        UND_X0-.55, UND_X1+.55, UND_Z1, UND_Z0, .5,
        UND_X0-.55, PASS_X1+1.4, PASS_Z0, PASS_Z1, .5,
    ]
