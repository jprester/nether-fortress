"""Shared layout of the fortress interiors, in three.js coordinates (x right, y up, z toward the bridge)."""

HALL_X, HALL_Z0, HALL_Z1, WALL_TOP = 8.4, -23.3, -43.4, 14
RIBS = [-31, -37, -42.6]
WINDOWS = [-34, -39.8]            # lancet bays; on the east wall the first one holds the stair doorway
DOOR_Z, DOOR_W, DOOR_H = -34, 2.2, 4.4   # the open, torchlit doorway to the hidden stair
DAIS = 3                          # the dais group sits 3 m nearer the gate than its first layout
COURT_Y, COURT_X, COURT_Z0, COURT_Z1 = 7, 16, HALL_Z1-1.2, -56   # inner court on the keep terrace
STAIR_X0, STAIR_X1, STAIR_Z0, STAIR_Z1 = HALL_X+1.2, HALL_X+4, -35, -46.6

# The Scriptorium: the hollowed west ward hall, entered from the court, left through the undercroft.
SCR_X0, SCR_X1, SCR_Z0, SCR_Z1 = -27.2, -16.8, -41.8, -53.4   # interior; the shell is x -28..-16, z -41..-55
SCR_CEIL = 18                                     # oak ceiling; the hall's roof rises above it to 30 m
GALLERY_Y, GALLERY_X = 10.5, -25.2                # west gallery floor height and its railing line
COURT_DOOR_Z, COURT_DOOR_W, COURT_DOOR_H = -50.9, 2.2, 4   # oak door between the court statues
GSTAIR_X0, GSTAIR_Z0, GSTAIR_Z1 = -19.5, -51.4, -53.4      # gallery stair foot (x) along the south wall
UND_X0, UND_X1, UND_Z0, UND_Z1 = -21.8, -19.0, -35.2, -46.8  # undercroft stair: from the passage (y 0) up to the floor
PASS_Z0, PASS_Z1, PASS_X1 = -35.2, -32.8, -(HALL_X+1.2)    # undercroft passage, east to the hall's west wall
WEST_DOOR_H = 3.6                                 # the barred hall door, low enough to clear the lancet sill

# The Ossuary Chapel: the hollowed east ward hall, the Scriptorium's mirror across the court.
OSS_X0, OSS_X1, OSS_Z0, OSS_Z1 = 16.8, 27.2, -41.8, -53.4   # interior; the shell is x 16..28, z -41..-55
OSS_CEIL = 24
CHAPEL_WINDOWS, WINDOW_Y0, WINDOW_Y1 = [-44.6, -50.6], 16.8, 22.4   # broken clerestory lancets, above the curtain outside
CRYPT_X0, CRYPT_Z0, CRYPT_Y = 21.0, -44.0, 4.0                   # the crypt: x 21..27.2, z -44..-53.4, under the east half
# The crypt stair runs down the central aisle toward the altar: from x 21.6 (y 7) to x 26 (the crypt floor).
CSTAIR_X0, CSTAIR_X1, CSTAIR_Z0, CSTAIR_Z1 = 21.6, 26.0, -46.8, -48.4   # 1.6 m wide, room to pass the pews

# The Vigil: the cult's watch hall, cut into the rock under the keep (the combat test slice).
# Reached from the debug panel for now; nothing above it can see in, and its lights stay down here.
VIG_Y = -14.0                                         # floor height, 21 m under the court
VIG_X0, VIG_X1, VIG_Z0, VIG_Z1 = -6.0, 6.0, -64.0, -82.0   # the hall's interior
VIG_CEIL = VIG_Y+6.5
VIG_PILLARS_X, VIG_PILLARS_Z = 3.4, [-67.5, -71.5, -75.5]
VIG_CELL_DOOR_Z, VIG_SIDE_DOOR_Z = -71.0, -77.5       # east door to the sleeping cell, west door to the tablet

# The descent: from the undercroft passage's south wall, two long flights down to the Vigil's entry alcove,
# then a short corridor east that comes into the alcove from the side.
DESC_X0, DESC_X1 = -14.8, -13.2                       # stair width 1.6, behind the hall's west wall
DESC_DOOR_H = 2.6
DESC_TOP_Z, DESC_LAND_Z0, DESC_LAND_Z1 = PASS_Z0-1.0, -47.0, -49.0   # first step; the mid landing (y halfway)
DESC_CORR_Z0, DESC_CORR_Z1 = -60.1, -61.9             # the corridor at the bottom, x DESC_X0 .. the alcove
DESC_HEAD = 3.0                                       # clearance over the step line

# The dojo: a bare training hall far under the Vigil, reached only in debug mode (T). Lit east half, dark west half.
DOJO_Y = -120.0                                       # below the deepest bedrock (-102), so no rock cuts in
DOJO_X0, DOJO_X1, DOJO_Z0, DOJO_Z1 = -10.0, 10.0, -62.0, -86.0
DOJO_CEIL = DOJO_Y+7.0
DOJO_PILLARS_X, DOJO_PILLARS_Z = 3.5, [-70.0, -77.5]
