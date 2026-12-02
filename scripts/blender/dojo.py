"""The dojo: a bare training hall far under the Vigil, for practising combat. Debug mode only (key T).

Nothing in the game leads here. It is laid out to test one thing at a time: the east half is lit by braziers and
the west half is dark, two pairs of pillars and a low wall give cover, a dais at the south end holds an altar to
kneel at, and a recess behind it is where the Hollow sleeps. The cultists are not placed here: each scenario stages
its own (src/dojo.ts). Everything uses explicit materials: the shared rng is never drawn.
"""
from kit import *     # noqa: F401,F403
from layout import *  # noqa: F401,F403

Y, C, T = DOJO_Y, DOJO_CEIL, .5
X0, X1, Z0, Z1 = DOJO_X0, DOJO_X1, DOJO_Z0, DOJO_Z1
chalk = material('Dojo chalk', (.32, .3, .27))


def build():
    group = area('Dojo', bounds=[X0-6, X1+6, Z1-6, Z0+6, Y-1, C+1])
    mat = stone[2]
    # The hall: north wall open into an entry niche, south wall open into the recess.
    for xr in [(X0-T, -1.5), (1.5, X1+T)]:
        slab('Dojo wall', xr, (Y, C), (Z0, Z0+T), mat, group, solid=True)
    slab('Dojo wall', (-1.5, 1.5), (Y+3.2, C), (Z0, Z0+T), mat, group, solid=True)
    for xr in [(X0-T, -1.2), (1.2, X1+T)]:
        slab('Dojo wall', xr, (Y, C), (Z1-T, Z1), mat, group, solid=True)
    slab('Dojo wall', (-1.2, 1.2), (Y+3.4, C), (Z1-T, Z1), mat, group, solid=True)
    slab('Dojo wall', (X0-T, X0), (Y, C), (Z1-T, Z0+T), mat, group, solid=True)
    slab('Dojo wall', (X1, X1+T), (Y, C), (Z1-T, Z0+T), mat, group, solid=True)
    slab('Dojo floor', (X0-T, X1+T), (Y-.6, Y), (Z1-T, Z0+T), stone[3], group, solid=True)
    slab('Dojo ceiling', (X0-T, X1+T), (C, C+.5), (Z1-T, Z0+T), stone[0], group, solid=True)
    # The entry niche, where you arrive and where you wake.
    n0, n1 = Z0+4, Z0+T
    for xr in [(-2, -1.5), (1.5, 2)]:
        slab('Dojo niche wall', xr, (Y, Y+3.2), (n1, n0), mat, group, solid=True)
    slab('Dojo niche wall', (-2, 2), (Y, Y+3.2), (n0, n0+T), mat, group, solid=True)
    slab('Dojo niche floor', (-2, 2), (Y-.6, Y), (n1, n0+T), stone[3], group, solid=True)
    slab('Dojo niche ceiling', (-2, 2), (Y+3.2, Y+3.7), (n1, n0+T), stone[0], group, solid=True)
    marker('DojoSpawn', (0, Y, n0-1.0))
    # A chalk line down the middle: lit to the east, dark to the west.
    slab('Dojo chalk line', (-.04, .04), (Y, Y+.005), (Z1+4, Z0-.5), chalk, group)
    # Cover: two pairs of pillars, and a low wall in the dark half to crouch behind.
    for x in (-DOJO_PILLARS_X, DOJO_PILLARS_X):
        for z in DOJO_PILLARS_Z:
            slab('Dojo pillar', (x-.45, x+.45), (Y, C), (z-.45, z+.45), stone[1], group, solid=True)
            slab('Dojo pillar base', (x-.58, x+.58), (Y, Y+.4), (z-.58, z+.58), trim, group)
    slab('Dojo low wall', (-8.2, -5.0), (Y, Y+1.0), (-74.2, -73.8), mat, group, solid=True)
    slab('Dojo low wall cap', (-8.3, -4.9), (Y+1.0, Y+1.08), (-74.3, -73.7), trim, group)
    # The dais and altar to kneel at, and the recess behind it.
    slab('Dojo dais', (-4, 4), (Y, Y+.18), (Z1, Z1+3.5), trim, group, solid=True)
    slab('Dojo altar', (-1.2, 1.2), (Y+.18, Y+1.05), (Z1+.6, Z1+1.5), stone[2], group, solid=True)
    r0, r1 = Z1-T, Z1-4.0
    slab('Dojo recess wall', (-1.7, -1.2), (Y, Y+3.4), (r1, r0), stone[0], group, solid=True)
    slab('Dojo recess wall', (1.2, 1.7), (Y, Y+3.4), (r1, r0), stone[0], group, solid=True)
    slab('Dojo recess wall', (-1.7, 1.7), (Y, Y+3.4), (r1-T, r1), stone[0], group, solid=True)
    slab('Dojo recess floor', (-1.7, 1.7), (Y-.6, Y), (r1-T, r0), stone[0], group, solid=True)
    slab('Dojo recess ceiling', (-1.7, 1.7), (Y+3.4, Y+3.9), (r1-T, r0), stone[0], group, solid=True)
    marker('DojoHollow', (0, Y, Z1-2.6))
    # Light: braziers along the east wall and flanking the altar. The west half has none.
    for z in (-66.5, -74.0, -81.0):
        torch(X1-.6, z, Y+2.4, 'stand', floor=Y)
    torch(2.6, Z1+.9, Y+1.9, 'stand', floor=Y+.18)
    # Walkable points; the runtime links any two with a clear, body-wide line.
    nav((0, Y, Z0-.5))
    for x in (-7, 0, 7):
        for z in (-64.5, -68.0, -72.0, -75.8, -79.5):
            nav((x, Y, z))
    nav((-1.8, Y, -82.0), (1.8, Y, -82.0))
