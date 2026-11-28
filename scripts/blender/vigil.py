"""The Vigil: the cult's watch hall, cut into the rock under the keep. The combat test slice.

A pillared hall with an altar at its far end, where the cult keeps watch over a black recess in the wall.
Three cultists: one walks the aisles, one kneels at the altar with its back to the hall, one paces
between the hall and a sleeping cell. A side passage behind the west door holds a cult tablet (the
slice's goal). The entry end is dark, the middle is lit by two braziers, the altar by its candles.

Whatever lives in the recess comes out when the hall is loud (src/vigil.ts). Its source is exported as
the HollowSource marker. Everything here uses explicit materials: the shared rng is never drawn.
"""
from kit import *     # noqa: F401,F403
from layout import *  # noqa: F401,F403

glyph = material('Cult glyph', (.2, .025, .02), emission=.12)   # burned in, smouldering, not lit
robe_cloth = material('Cult cloth', (.075, .045, .05))
Y, C = VIG_Y, VIG_CEIL
T = .5                                     # wall thickness


def walls(group, mat):
    x0, x1, z0, z1 = VIG_X0, VIG_X1, VIG_Z0, VIG_Z1
    # North wall, open into the entry alcove (x -1.5..1.5, 3.2 m high).
    for xr in [(x0-T, -1.5), (1.5, x1+T)]:
        slab('Vigil wall', xr, (Y, C), (z0, z0+T), mat, group, solid=True)
    slab('Vigil wall', (-1.5, 1.5), (Y+3.2, C), (z0, z0+T), mat, group, solid=True)
    # South wall, open into the recess (x -1.2..1.2, 3.4 m high).
    for xr in [(x0-T, -1.2), (1.2, x1+T)]:
        slab('Vigil wall', xr, (Y, C), (z1-T, z1), mat, group, solid=True)
    slab('Vigil wall', (-1.2, 1.2), (Y+3.4, C), (z1-T, z1), mat, group, solid=True)
    # East wall with the cell door, west wall with the side door (both 1.6 m wide, 3 m high).
    for x_face, door_z in [(x1, VIG_CELL_DOOR_Z), (x0, VIG_SIDE_DOOR_Z)]:
        xr = (x_face, x_face+T) if x_face > 0 else (x_face-T, x_face)
        slab('Vigil wall', xr, (Y, C), (z0+T, door_z+.8), mat, group, solid=True)
        slab('Vigil wall', xr, (Y, C), (door_z-.8, z1-T), mat, group, solid=True)
        slab('Vigil wall', xr, (Y+3, C), (door_z+.8, door_z-.8), mat, group, solid=True)
        slab('Vigil door lintel', (xr[0]-.06, xr[1]+.06), (Y+2.85, Y+3.1), (door_z+.95, door_z-.95), trim, group)
    slab('Vigil floor', (x0-T, x1+T), (Y-.6, Y), (z1-T, z0+T), stone[3], group, solid=True)
    slab('Vigil ceiling', (x0-T, x1+T), (C, C+.5), (z1-T, z0+T), stone[0], group, solid=True)


def alcove(group, mat):
    """The entry: a short, dark passage where the player arrives (the hall's north end)."""
    z0, z1 = VIG_Z0+4.5, VIG_Z0+T
    slab('Vigil alcove wall', (-2, -1.5), (Y, Y+3.2), (z1, z0), mat, group, solid=True)
    slab('Vigil alcove wall', (1.5, 2), (Y, Y+3.2), (z1, z0), mat, group, solid=True)
    slab('Vigil alcove wall', (-2, 2), (Y, Y+3.2), (z0, z0+T), mat, group, solid=True)
    slab('Vigil alcove floor', (-2, 2), (Y-.6, Y), (z1, z0+T), stone[3], group, solid=True)
    slab('Vigil alcove ceiling', (-2, 2), (Y+3.2, Y+3.7), (z1, z0+T), stone[0], group, solid=True)
    slab('Vigil alcove arch', (-1.6, 1.6), (Y+2.95, Y+3.2), (z1-.06, z1+.06), trim, group)
    marker('VigilSpawn', (0, Y, z0-1.0))


def pillars(group):
    for x in (-VIG_PILLARS_X, VIG_PILLARS_X):
        for z in VIG_PILLARS_Z:
            slab('Vigil pillar', (x-.45, x+.45), (Y, C), (z-.45, z+.45), stone[1], group, solid=True)
            slab('Vigil pillar base', (x-.58, x+.58), (Y, Y+.4), (z-.58, z+.58), trim, group)
            slab('Vigil pillar capital', (x-.6, x+.6), (C-.7, C-.45), (z-.6, z+.6), trim, group)
    for z in VIG_PILLARS_Z:
        slab('Vigil beam', (VIG_X0, VIG_X1), (C-.45, C), (z-.3, z+.3), oak, group)


def altar(group):
    """The dais and altar at the far end, the glyph over the recess, and the black recess itself."""
    slab('Vigil dais', (-4, 4), (Y, Y+.18), (VIG_Z1, -78.8), trim, group, solid=True)
    slab('Vigil altar', (-1.3, 1.3), (Y+.18, Y+1.1), (-81.4, -80.4), stone[2], group, solid=True)
    slab('Vigil altar cloth', (-1.0, 1.0), (Y+1.1, Y+1.13), (-81.5, -80.3), robe_cloth, group)
    for x, z, h in [(-1.1, -80.6, .34), (-.8, -81.2, .24), (1.05, -80.65, .3), (.75, -81.25, .2), (0, -81.2, .14)]:
        candle(x, Y+1.13, z, h, group)
    # The glyph: a ring with a broken cross, burned into the wall over the recess.
    ring = cylinder('Vigil glyph', (0, Y+4.6, VIG_Z1+.02), .95, .02, glyph, group, sides=32)
    ring.rotation_euler.x = math.pi/2
    inner = cylinder('Vigil glyph hollow', (0, Y+4.6, VIG_Z1+.03), .8, .02, stone[0], group, sides=32)
    inner.rotation_euler.x = math.pi/2
    slab('Vigil glyph stroke', (-.04, .04), (Y+3.9, Y+5.3), (VIG_Z1+.02, VIG_Z1+.05), glyph, group)
    slab('Vigil glyph stroke', (-.55, .2), (Y+4.66, Y+4.74), (VIG_Z1+.02, VIG_Z1+.05), glyph, group)
    # The recess: low, deep and unlit. Whatever keeps it comes out of here.
    z0, z1 = VIG_Z1-T, VIG_Z1-4.0
    slab('Vigil recess wall', (-1.7, -1.2), (Y, Y+3.4), (z1, z0), stone[0], group, solid=True)
    slab('Vigil recess wall', (1.2, 1.7), (Y, Y+3.4), (z1, z0), stone[0], group, solid=True)
    slab('Vigil recess wall', (-1.7, 1.7), (Y, Y+3.4), (z1-T, z1), stone[0], group, solid=True)
    slab('Vigil recess floor', (-1.7, 1.7), (Y-.6, Y), (z1-T, z0), stone[0], group, solid=True)
    slab('Vigil recess ceiling', (-1.7, 1.7), (Y+3.4, Y+3.9), (z1-T, z0), stone[0], group, solid=True)
    slab('Vigil recess lintel', (-1.35, 1.35), (Y+3.25, Y+3.5), (VIG_Z1-.06, VIG_Z1+.06), trim, group)
    marker('HollowSource', (0, Y, VIG_Z1-2.6))


def cell(group, mat):
    """The sleeping cell east of the hall: two cots and a candle on a stool."""
    x0, x1, z0, z1 = VIG_X1+T, VIG_X1+5, VIG_CELL_DOOR_Z+3.5, VIG_CELL_DOOR_Z-3.5
    slab('Vigil cell wall', (x0, x1+T), (Y, Y+3.5), (z0, z0+T), mat, group, solid=True)
    slab('Vigil cell wall', (x0, x1+T), (Y, Y+3.5), (z1-T, z1), mat, group, solid=True)
    slab('Vigil cell wall', (x1, x1+T), (Y, Y+3.5), (z1, z0), mat, group, solid=True)
    slab('Vigil cell floor', (x0, x1+T), (Y-.6, Y), (z1-T, z0+T), stone[3], group, solid=True)
    slab('Vigil cell ceiling', (x0-T, x1+T), (Y+3.5, Y+4), (z1-T, z0+T), stone[0], group, solid=True)
    for zc in (z0-.9, z1+.9):
        slab('Vigil cot', (x1-2.2, x1-.1), (Y+.3, Y+.42), (zc-.45, zc+.45), oak, group, solid=True)
        slab('Vigil cot blanket', (x1-1.9, x1-.15), (Y+.42, Y+.47), (zc-.42, zc+.42), robe_cloth, group)
        for lx in (x1-2.1, x1-.2):
            slab('Vigil cot leg', (lx-.05, lx+.05), (Y, Y+.3), (zc-.05, zc+.05), oak, group)
    slab('Vigil stool', (x1-.55, x1-.15), (Y, Y+.5), (VIG_CELL_DOOR_Z-.2, VIG_CELL_DOOR_Z+.2), oak, group, solid=True)
    candle(x1-.35, Y+.5, VIG_CELL_DOOR_Z, .18, group)


def passage(group, mat):
    """The side passage west of the hall: it ends at a plinth with the cult's tablet."""
    z0, z1, x1, x0 = VIG_SIDE_DOOR_Z+.9, VIG_SIDE_DOOR_Z-.9, VIG_X0-T, VIG_X0-5.5
    slab('Vigil passage wall', (x0, x1), (Y, Y+3), (z0, z0+T), mat, group, solid=True)
    slab('Vigil passage wall', (x0, x1), (Y, Y+3), (z1-T, z1), mat, group, solid=True)
    slab('Vigil passage wall', (x0-T, x0), (Y, Y+3), (z1-T, z0+T), mat, group, solid=True)
    slab('Vigil passage floor', (x0-T, x1), (Y-.6, Y), (z1-T, z0+T), stone[3], group, solid=True)
    slab('Vigil passage ceiling', (x0-T, x1+T), (Y+3, Y+3.5), (z1-T, z0+T), stone[0], group, solid=True)
    slab('Vigil plinth', (x0+.1, x0+.7), (Y, Y+1.05), (VIG_SIDE_DOOR_Z-.4, VIG_SIDE_DOOR_Z+.4), stone[2], group, solid=True)
    slab('Vigil tablet', (x0+.25, x0+.55), (Y+1.05, Y+1.1), (VIG_SIDE_DOOR_Z-.22, VIG_SIDE_DOOR_Z+.22), glyph, group)
    interactable('vigil_tablet', 'note', (x0+.4, Y+1.15, VIG_SIDE_DOOR_Z), reach=2.0)


def build():
    group = area('Vigil', bounds=[VIG_X0-6, VIG_X1+6, VIG_Z1-5, VIG_Z0+5, Y-1, C+1])
    mat = stone[2]
    walls(group, mat)
    alcove(group, mat)
    pillars(group)
    altar(group)
    cell(group, mat)
    passage(group, mat)
    # Light: two braziers against the side walls mid-hall, two more flanking the altar, and a sconce on each side
    # wall near the entry. The middle aisle behind the pillars and the alcove stay in shadow.
    torch(-5.45, -73.6, Y+2.4, 'stand', floor=Y)
    torch(5.45, -73.6, Y+2.4, 'stand', floor=Y)
    torch(-2.7, -80.9, Y+1.9, 'stand', floor=Y+.18)
    torch(2.7, -80.9, Y+1.9, 'stand', floor=Y+.18)
    torch(VIG_X0+.45, -67.5, Y+2.7, 'wall', wall_x=VIG_X0)
    torch(VIG_X1-.45, -67.5, Y+2.7, 'wall', wall_x=VIG_X1)

    # The cult: one walks the aisles, one kneels at the altar with its back to the hall,
    # one paces between the hall and the sleeping cell.
    cultist('aisle', [(-4.5, Y, -65.6), (-4.5, Y, -78.2), (4.5, Y, -78.2), (4.5, Y, -65.6)], 'patrol')
    cultist('altar', [(0, Y+.18, -79.7)], 'pray', facing=0.0)
    cultist('cell', [(VIG_X1+3.0, Y, VIG_CELL_DOOR_Z), (2.0, Y, -70.2)], 'pace')
    # Walkable points; the runtime links any two with a clear, body-wide line between them.
    nav((0, Y, -61.5), (0, Y, -63.5))
    for x in (-4.5, 0, 4.5):
        for z in (-65.6, -69.5, -73.6, -77.6):
            nav((x, Y, z))
    nav((0, Y, -79.4), (VIG_X1+.9, Y, VIG_CELL_DOOR_Z), (VIG_X1+3.0, Y, VIG_CELL_DOOR_Z),
        (VIG_X0-.9, Y, VIG_SIDE_DOOR_Z), (VIG_X0-3.5, Y, VIG_SIDE_DOOR_Z))

    bpy.context.scene['interiors'] = list(bpy.context.scene['interiors']) + [
        VIG_X0-6, VIG_X1+6, VIG_Z1-5, VIG_Z0+4.5, .5,
    ]
