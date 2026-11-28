"""The Ossuary Chapel: the east ward hall, hollowed into a chapel of bones with a crypt beneath.

The court's oak door (closed, not locked) faces the Scriptorium's across the court. The altar stands at
the east end under two broken lancets open to the storm; walls of skull niches line the nave. The central
aisle leads straight to a broad stair going down toward the altar, between low parapets with candles at
its head: the crypt beneath, where the second seal rests on an ossuary chest at the end of the north wing,
and another page from E. lies in the south wing by a grate that whispers (the way to the cisterns).

Something stands in the nave when lightning breaks (src/apparition.ts): the Tall One, seen only in the
flashes, a little nearer each time. Its places are exported from here.
"""
from kit import *     # noqa: F401,F403
from layout import *  # noqa: F401,F403

bones = material('Ossuary bones', (.5, .44, .35))
seal_cold = material('Seal ember cold', (.16, .32, 1), emission=.7)   # the second seal burns cold blue
parchment = bpy.data.materials['Journal parchment']                     # shared with the scriptorium's journal


def shell(name, x, z, base, width, height, depth):
    """The ward hall as walls; the outer wall has two broken lancets. The exterior is otherwise unchanged."""
    mat = rng.choice(stone)                       # the solid block drew one tint
    x0, x1, z0, z1, top = x-width/2, x+width/2, z+depth/2, z-depth/2, base+height
    # Outer (abyss) wall, cut by the two lancets.
    slab(name+' outer wall', (OSS_X1, x1), (base, WINDOW_Y0), (z1, z0), mat)
    slab(name+' outer wall', (OSS_X1, x1), (WINDOW_Y1, top), (z1, z0), mat)
    edges = [z0] + [e for wz in CHAPEL_WINDOWS for e in (wz+.8, wz-.8)] + [z1]
    for a, b in zip(edges[::2], edges[1::2]):
        slab(name+' outer wall', (OSS_X1, x1), (WINDOW_Y0, WINDOW_Y1), (a, b), mat)
    collider('COL_Ossuary outer wall', (OSS_X1, x1), (base, top), (z1, z0))
    slab(name+' north wall', (x0, OSS_X1), (base, top), (OSS_Z0, z0), mat, solid=True)
    slab(name+' south wall', (x0, OSS_X1), (base, top), (z1, OSS_Z1), mat, solid=True)
    # Court wall with the door opening (collision from the court wall proxy).
    d0, d1 = COURT_DOOR_Z+COURT_DOOR_W/2, COURT_DOOR_Z-COURT_DOOR_W/2
    for a, b in [(OSS_Z0, d0), (d1, OSS_Z1)]:
        slab(name+' court wall', (x0, OSS_X0), (base, top), (a, b), mat)
    slab(name+' court wall', (x0, OSS_X0), (base+COURT_DOOR_H, top), (d0, d1), mat)
    # Floor, open over the crypt stair in the aisle, and a stone ceiling.
    slab(name+' floor', (x0, OSS_X1), (base-.6, base), (CSTAIR_Z0, OSS_Z0), mat, solid=True)
    slab(name+' floor', (x0, OSS_X1), (base-.6, base), (OSS_Z1, CSTAIR_Z1), mat, solid=True)
    slab(name+' floor', (x0, CSTAIR_X0), (base-.6, base), (CSTAIR_Z1, CSTAIR_Z0), mat, solid=True)
    slab(name+' floor', (CSTAIR_X1, OSS_X1), (base-.6, base), (CSTAIR_Z1, CSTAIR_Z0), mat, solid=True)
    slab(name+' ceiling', (OSS_X0, OSS_X1), (OSS_CEIL, OSS_CEIL+.5), (OSS_Z1, OSS_Z0), stone[2])
    doorway(x0, -1, COURT_DOOR_Z, COURT_DOOR_W, COURT_DOOR_H, floor=base)
    # The broken lancets: sills, a few bars (one bent), and a little leaded glass left at the bottom.
    for wz in CHAPEL_WINDOWS:
        slab('Chapel lancet sill', (OSS_X1-.3, x1+.05), (WINDOW_Y0-.2, WINDOW_Y0+.02), (wz-1.0, wz+1.0), trim)
        slab('Chapel lancet head', (OSS_X1-.3, x1+.05), (WINDOW_Y1-.02, WINDOW_Y1+.25), (wz-1.0, wz+1.0), trim)
        slab('Chapel lancet glass', (27.58, 27.62), (WINDOW_Y0, WINDOW_Y0+1.4), (wz-.8, wz+.8), moon_glass)
        slab('Chapel lancet bar', (27.55, 27.65), (WINDOW_Y0, WINDOW_Y1), (wz-.03, wz+.03), dark)
        slab('Chapel lancet bar', (27.55, 27.65), (WINDOW_Y0+2.4, WINDOW_Y0+2.46), (wz-.8, wz+.8), dark)


def curtain():
    """The east lower curtain, split around the chapel and the crypt beneath it."""
    mat = rng.choice(stone)                       # the solid curtain drew one tint
    for xr, yr, zr, solid in [
        ((17, 33), (0, 16), (-41, -29), False),            # north of the hall
        ((28, 33), (0, 16), (-53, -41), False),            # the strip outside the outer wall
        ((16, 28), (0, 6.4), (CRYPT_Z0, -41), True),        # under the chapel floor: north of the crypt
        ((16, CRYPT_X0), (0, 6.4), (OSS_Z1, CRYPT_Z0), True),   # west of the crypt
        ((CRYPT_X0, OSS_X1), (0, CRYPT_Y), (OSS_Z1, CRYPT_Z0), True),   # the crypt floor
        ((OSS_X1, 28), (0, 7), (-55, -41), True),           # behind the crypt's east wall
        ((16, OSS_X1), (0, 7), (-55, OSS_Z1), True),         # behind its south wall
    ]:
        slab('Lower curtain wall', xr, yr, zr, mat, solid=solid)
    slab('Lower coping', (16.5, 33.5), (15.6, 16.4), (-41, -28.5), trim)
    slab('Lower coping', (28, 33.5), (15.6, 16.4), (-53.5, -41), trim)


def court_wall_collider():
    """The court's east wall proxy, with a gap for the chapel door."""
    d0, d1 = COURT_DOOR_Z+COURT_DOOR_W/2, COURT_DOOR_Z-COURT_DOOR_W/2
    xr, top = (15.6, 17), COURT_Y+16
    for a, b in [(OSS_Z0, d0), (d1, COURT_Z1)]:
        collider('COL_Court ward side', xr, (COURT_Y, top), (a, b))
    collider('COL_Court ward side over door', xr, (COURT_Y+COURT_DOOR_H, top), (d0, d1))


def niches(name, xr, zr, y0, y1, face, group, pilasters=5):
    """A wall of stacked skulls between stone pilasters, on a wall facing `face` (+1 = +z, -1 = -z)."""
    (x0, x1), (z0, z1) = sorted(xr), sorted(zr)
    slab(name, (x0, x1), (y0, y1), (z0, z1), bones, group)
    zf = z1 if face > 0 else z0
    for k in range(pilasters):
        px = x0+(x1-x0)*k/(pilasters-1)
        slab(name+' pilaster', (px-.2, px+.2), (y0-.2, y1+.35), (zf-.25, zf+.25), trim, group)
    slab(name+' cornice', (x0-.25, x1+.25), (y1, y1+.4), (zf-.3, zf+.3), trim, group)


def pew(x, zr, group, fallen=False):
    z0, z1 = sorted(zr)
    y = COURT_Y
    if fallen:
        # Tipped over onto its back.
        slab('Pew back', (x-.55, x+.25), (y, y+.08), (z0, z1), oak, group)
        slab('Pew seat', (x+.25, x+.33), (y, y+.45), (z0, z1), oak, group)
        collider('COL_Pew', (x-.6, x+.4), (y, y+.6), (z0, z1))
        return
    slab('Pew seat', (x-.25, x+.2), (y+.42, y+.5), (z0, z1), oak, group)
    slab('Pew back', (x+.2, x+.28), (y+.42, y+1.25), (z0, z1), oak, group)
    for zz in (z0, z1):
        slab('Pew end', (x-.27, x+.3), (y, y+1.3), (zz-.04, zz+.04), oak, group)
    collider('COL_Pew', (x-.3, x+.32), (y, y+1.3), (z0-.05, z1+.05))


def heap(x, y, z, r, h, group):
    """A heap of bones: a lumpy cone of skulls."""
    cylinder('Bone heap', (x, y+h/2, z), r, h, bones, group, top=r*.2, sides=9, phase=x)
    collider('COL_Bone heap', (x-r*.7, x+r*.7), (y, y+h), (z-r*.7, z+r*.7))


def build():
    group = area('Ossuary', bounds=[16, 28, -55, -41])
    base = COURT_Y
    d0, d1 = COURT_DOOR_Z+COURT_DOOR_W/2, COURT_DOOR_Z-COURT_DOOR_W/2

    # The court door: oak, closed but not locked, hinged at its north jamb; it swings into the chapel.
    to_leaf(slab('Ossuary door leaf', (16.34, 16.46), (base, base+COURT_DOOR_H-.04), (d1+.03, d0-.03), oak), 'ossuary_door')
    for y in [.8, 2.0, 3.2]:
        for x in [16.325, 16.475]:
            to_leaf(slab('Ossuary door strap', (x-.015, x+.015), (base+y-.1, base+y+.1), (d1+.12, d0-.12), dark), 'ossuary_door')
    ring = cylinder('Ossuary door ring', (16.3, base+1.9, d1+.45), .16, .04, dark, props, sides=10)
    ring.rotation_euler.y = math.pi/2
    to_leaf(ring, 'ossuary_door')
    collider('COL_Door_ossuary', (16.0, 16.8), (base, base+COURT_DOOR_H), (d1, d0))
    collider('COL_Ossuary door open', (16.8, 18.6), (base, base+COURT_DOOR_H), (d0-.7, d0))
    interactable('ossuary_door', 'door', (16.4, base+1.6, COURT_DOOR_Z), hinge=[16.4, d0-.03], swing=-1.5,
                 open=False, collider='COL_Door_ossuary', reach=2.6)

    # The nave: skull niches along both walls, broken pews either side of the aisle, the altar at the
    # east end. The south side by the door is left open, so the entrance never feels cramped.
    niches('Ossuary niches', (17.6, 26.4), (OSS_Z0-.3, OSS_Z0), base+.2, base+3.4, -1, group)
    collider('COL_Ossuary niches', (OSS_X0, OSS_X1), (base, base+4), (OSS_Z0-.6, OSS_Z0))
    niches('Ossuary niches', (22.4, 26.4), (OSS_Z1, OSS_Z1+.3), base+.2, base+3.4, 1, group, pilasters=3)
    collider('COL_Ossuary niches', (21.9, OSS_X1), (base, base+4), (OSS_Z1, OSS_Z1+.6))
    pew(18.4, (-45.9, -43.0), group)
    pew(20.2, (-45.9, -43.0), group)
    pew(23.4, (-45.3, -43.0), group, fallen=True)
    pew(23.2, (-52.1, -49.9), group)
    pew(25.0, (-52.1, -49.9), group)
    slab('Altar', (26.3, 27.1), (base, base+1.0), (-48.8, -46.4), trim, group)
    top = slab('Altar slab', (26.2, 27.18), (base+1.0, base+1.16), (-48.95, -46.25), trim, group)
    top.rotation_euler.y = .04
    collider('COL_Altar', (26.2, OSS_X1), (base, base+1.3), (-48.95, -46.25))
    for x, z, h in [(26.6, -46.6, .4), (26.85, -46.9, .26), (26.7, -48.5, .3), (26.9, -48.2, .18)]:
        candle(x, base+1.16, z, h, group)
    heap(26.3, base, -43.0, 1.0, .9, group)
    heap(17.7, base, -43.0, .8, .6, group)
    heap(26.4, base, -52.6, .8, .7, group)
    # Candles along the north niches' cornice, a brazier in the open corner by the door, and a torch
    # over the door on the court side.
    for x in (18.7, 21.0, 23.3, 25.6):
        candle(x, base+3.8, OSS_Z0-.15, .22, group)
    torch(17.6, -52.6, base+2.4, 'stand', floor=base)
    torch(15.65, COURT_DOOR_Z, base+6.4, 'wall', wall_x=16)
    for z in (-44.2, -47.6, -51.0):
        slab('Chapel rib', (OSS_X0, OSS_X1), (OSS_CEIL-.5, OSS_CEIL), (z-.22, z+.22), trim, group)

    # The crypt stair: down the aisle toward the altar, between low stone parapets, candles on posts at
    # its head. Twelve steps (the last is the crypt floor itself) over a smooth ramp.
    for side, z0, z1 in [(1, CSTAIR_Z0, CSTAIR_Z0+.28), (-1, CSTAIR_Z1-.28, CSTAIR_Z1)]:
        slab('Crypt parapet', (CSTAIR_X0, CSTAIR_X1+.28), (base, base+.95), (z0, z1), trim, group)
        slab('Crypt parapet cap', (CSTAIR_X0-.05, CSTAIR_X1+.33), (base+.95, base+1.05), (z0-.04, z1+.04), stone[2], group)
        post_z = (z0+z1)/2
        slab('Crypt post', (CSTAIR_X0-.42, CSTAIR_X0+.02), (base, base+1.25), (post_z-.22, post_z+.22), trim, group)
        candle(CSTAIR_X0-.2, base+1.25, post_z, .3, group)
    collider('COL_Crypt parapet', (CSTAIR_X0-.42, CSTAIR_X1+.28), (base, base+1.2), (CSTAIR_Z0, CSTAIR_Z0+.32))
    collider('COL_Crypt parapet', (CSTAIR_X0-.42, CSTAIR_X1+.28), (base, base+1.2), (CSTAIR_Z1-.32, CSTAIR_Z1))
    slab('Crypt parapet', (CSTAIR_X1, CSTAIR_X1+.28), (base, base+.95), (CSTAIR_Z1, CSTAIR_Z0), trim, group)
    collider('COL_Crypt parapet', (CSTAIR_X1, CSTAIR_X1+.3), (base, base+1.2), (CSTAIR_Z1, CSTAIR_Z0))
    steps = 12
    run = (CSTAIR_X1-CSTAIR_X0)/steps
    for k in range(steps-1):
        x = CSTAIR_X0+run*k
        inset = .004 if k % 2 else 0      # neighbours overlap 1 cm; their side faces must not share a plane
        slab('Crypt step', (x, x+run+.01), (CRYPT_Y-.01, base-(base-CRYPT_Y)*(k+1)/steps), (CSTAIR_Z1+inset, CSTAIR_Z0-inset), trim if k % 2 else stone[1])
    slab_xy('COL_Crypt ramp', CSTAIR_Z1, CSTAIR_Z0, (CSTAIR_X0, base-.6), (CSTAIR_X1, CRYPT_Y-.6), .6, collision_mat, collision)

    # The crypt: two low wings either side of the stair, joined round its foot. The north wing ends at the
    # ossuary chest with the second seal; the south wing holds E.'s page and the whispering grate.
    niches('Crypt niches', (23.0, 26.9), (CRYPT_Z0, CRYPT_Z0-.3), CRYPT_Y+.1, CRYPT_Y+2.0, -1, group, pilasters=3)
    slab('Crypt niches', (OSS_X1-.3, OSS_X1), (CRYPT_Y+.1, CRYPT_Y+2.1), (-53.1, -44.3), bones, group)
    slab('Crypt niches', (CRYPT_X0, CRYPT_X0+.3), (CRYPT_Y+.1, CRYPT_Y+2.1), (-53.1, -49.0), bones, group)
    slab('Ossuary chest', (21.3, 22.6), (CRYPT_Y, CRYPT_Y+.85), (-45.6, -44.4), trim, group)
    slab('Ossuary chest lid', (21.22, 22.68), (CRYPT_Y+.85, CRYPT_Y+.97), (-45.68, -44.32), stone[2], group)
    collider('COL_Ossuary chest', (CRYPT_X0, 22.7), (CRYPT_Y, CRYPT_Y+1.1), (-45.7, CRYPT_Z0))
    sx, sy, sz = 22.0, CRYPT_Y+1.3, -45.0
    slab('Seal stand', (sx-.03, sx+.03), (CRYPT_Y+.97, sy-.1), (sz-.03, sz+.03), dark, group)
    # Upright, facing east along the wing toward the player who comes for it.
    seal = cylinder('Ossuary seal', (sx+.01, sy, sz), .13, .04, seal_cold, props, sides=20)
    seal.rotation_euler.y = math.pi/2
    to_leaf(seal, 'seal_ossuary')
    rim = cylinder('Ossuary seal rim', (sx-.02, sy, sz), .19, .03, dark, props, sides=20)
    rim.rotation_euler.y = math.pi/2
    to_leaf(rim, 'seal_ossuary')
    interactable('seal_ossuary', 'seal', (sx, sy, sz), reach=2.2, part='seal_ossuary')
    # Candles apart from the chest (clustered on it, their light would burn the seal white).
    for x, z, h in [(23.4, -44.4, .3), (26.8, -45.6, .26), (26.8, -51.6, .3), (23.2, -50.3, .2)]:
        candle(x, CRYPT_Y, z, h, group)
    slab('Crypt page', (23.75, 24.07), (CRYPT_Y+.005, CRYPT_Y+.015), (-50.95, -50.5), parchment, group)
    cylinder('Crypt page skull', (23.95, CRYPT_Y+.1, -50.6), .09, .17, bones, group, top=.05, sides=7)
    interactable('journal_2', 'note', (23.9, CRYPT_Y+.1, -50.7), reach=2.0)
    slab('Crypt grate', (21.7, 23.1), (CRYPT_Y+.003, CRYPT_Y+.006), (-52.9, -51.5), dark, group)
    for k in range(5):
        gx = 21.75+k*.32
        slab('Crypt grate bar', (gx-.025, gx+.025), (CRYPT_Y, CRYPT_Y+.05), (-52.95, -51.45), dark, group)
    marker('Whisper_00', (22.4, CRYPT_Y-5, -52.2))
    heap(26.6, CRYPT_Y, -52.7, .6, .5, group)

    # The storm's light: a dim moon spill through the lancets, flared by lightning at runtime.
    marker('ChapelLight', (26.0, 17.0, -47.6))
    # The Tall One: where it may stand in the nave between flashes, and in the court doorway at the last.
    apparition('tall_one', spots=[(26.1, base, -44.6), (26.0, base, -50.9), (24.9, base, -44.6), (21.0, base, -47.6),
                                   (19.6, base, -49.3), (17.9, base, -47.4), (19.4, base, -52.3), (21.6, base, -45.0)],
               final=(17.3, base, COURT_DOOR_Z), bounds=[OSS_X0, OSS_X1, OSS_Z1, OSS_Z0])

    bpy.context.scene['interiors'] = list(bpy.context.scene['interiors']) + [
        OSS_X0, OSS_X1, OSS_Z1, OSS_Z0, .5,
        CRYPT_X0, OSS_X1, OSS_Z1, CRYPT_Z0, .5,
    ]
