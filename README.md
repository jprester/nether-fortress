# Nether Fortress — The Approach

A short first-person walk in the browser: from a torchlit passage, across a bridge over a misty abyss, through the sealed gate of a black gothic cathedral-fortress under an alien storm sky, into a candlelit hall where a tome waits. A torchlit doorway in the hall's east wall leads up a hidden stair to the inner court, at the foot of the keep. Built in three.js, with a procedural Blender scene and locally generated textures and sound.

**Play:** https://www.jankoprester.com/nether-fortress/ (desktop, keyboard and mouse)

This is prototype 01: an atmospheric exploration with one interior and no enemies yet. Direction and next steps are in [`docs/PLAN.md`](docs/PLAN.md).

## Play locally

Requires Node.js 22.12+ (or 20.19+) and npm. The exported models are included, so **Blender is not required just to play**.

```sh
npm install
npm run dev
```

Open the Local URL printed by Vite. Click **Enter the fortress**.

| Input | Action |
| --- | --- |
| WASD / arrow keys | Move |
| Mouse | Look (captured in desktop browsers) |
| Click and drag | Look when an embedded browser blocks mouse capture |
| Shift | Run |
| Space | Jump |
| E | Break the seal at the main gate; read the tome in the hall; try the keep door in the inner court |
| R | Restart from the passage |
| Escape | Pause / release mouse; closes Settings |

**Footer buttons**

- **Sound:** on by default. It starts with the first click or key press, since browsers block audio before that. The button mutes it.
- **Settings:** volume for master, music, ambience and footsteps; mouse sensitivity and invert look; field of view; and a quality preset (high, medium, low). Choices are saved in the browser.
- **Stats:** FPS, draw calls, triangles, quality and camera position.

Touch controls are not implemented.

## Project layout

| Path | What it holds |
| --- | --- |
| `src/main.ts` | Renderer, lights, game loop, input, UI, torch-light pool, frame cap |
| `src/atmosphere.ts` | Sky (clouds, vortex, moon, crescent world, lightning), environment reflections, mist, fire, embers, post-processing |
| `src/surfaces.ts` | Runtime materials: texture set per Blender material, planar UVs, rose window |
| `src/ravine.ts` | Triplanar rock shading and the candlelit window atlas |
| `src/audio.ts` | Web Audio soundscape: music/ambience/footstep buses, spatial torches, moans, thunder |
| `src/settings.ts` | Settings defaults, persistence and panel binding |
| `src/hall.ts` | The hinged gate and its opening, indoor/outdoor blend, moonlight shafts with dust, candle clustering |
| `src/game.ts` | Everything the player can use: hinged doors (barred, slammed), notes, seals, the tome and the keep |
| `src/apparition.ts` | The Tall One: a silhouette seen only in lightning, nearer each flash |
| `src/lore.ts` | The words: prompts, notices and journal text, keyed by interactable id (edit without regenerating) |
| `src/player.ts` | Capsule first-person controller (tested headlessly) |
| `scripts/blender/` | Procedural scene: `kit.py` (collections, materials, the gothic vocabulary), `layout.py` (shared interior coordinates), `generate_scene.py` (the fortress), one module per area (`scriptorium.py`, `ossuary.py`), the exporter and `find_zfighting.py` |
| `scenes/` | Editable `.blend` files (`nether-fortress.pre-gothic.blend` is the original blockout) |
| `public/models/` | Exported `fortress.glb`, `terrain.glb` (Draco), `doors.glb`, `collision.glb`, one `area-*.glb` per streamed area, `level.json` |
| `public/draco/` | Draco decoder from three.js, used to load `terrain.glb` |
| `public/textures/`, `public/audio/` | Generated assets used by the game |
| `archive/` | Unused older textures, kept locally (gitignored) |
| `docs/DESIGN.md` | The settled design: premise, story rules, core mechanics |
| `docs/PLAN.md` | Vision, status, roadmap and open questions |

## Look and atmosphere

- **Architecture** (`scripts/blender/generate_scene.py`): gothic helpers build the cathedral-fortress:
  - `gothic_tower`: square shafts with stepped buttresses, pinnacles and needle spires; optionally a glowing lantern top.
  - `needle` and `pinnacle`: spires and small spikes.
  - `prism`: gables and roofs.
  - `strut`: flying buttresses and sconce braces.
  - `lancets`: rows of windows.
  - `battlements`: merlons along wall tops.
  - `torch`: an iron fire bowl with a visible support (`stand`, `wall` or `surface`).

  Window boxes must face +Z to receive the candlelit atlas.
- **Rocks** (`craggy` in the generator, `shadeRavine` in `src/ravine.ts`): the cliffs and mountains start as low-poly library ridges.
  1. The generator welds their duplicate vertices; unwelded seams tear open when displaced.
  2. It subdivides them and adds three layers of displacement (masses, ledges, grit), sized to each rock.
  3. It decimates them to a budget: 45% for nearby rocks, 22% for distant mountains.

  At runtime the rock is textured triplanarly (colour, roughness and normal projected from three axes), so the dense mesh needs no UVs and shows no stretching.
- **Mountain ranges** (`mountain_ring` in the generator): two closed rings of ridged-noise peaks enclose the castle.
  - The middle ring is 205–380 m out, the far ring 400–530 m.
  - Both are ellipses stretched along the route, and dip toward the moon and the crescent world to keep those views open.
  - They use their own distance haze instead of scene fog: material `Basalt range`, haze in `src/surfaces.ts`. Each layer fades lighter and more violet, and their feet sink into the abyss mist.
  - They cast no shadows. The sky dome (1300 m) and camera range (1500 m) were enlarged to fit them.
- **Textures** (`public/textures/`):
  - `gothic-*` (wall, paving, trim, roof, oak): made with the local image model (`img --tile`), normals by `texmaps`. Roughness is derived from height, so low spots on the paving stay wet and glossy.
  - Tints and reflectivity live in `GOTHIC` in `src/surfaces.ts`.
  - `rose-window.jpg` is a generated stained-glass window mapped onto the keep's rose disc.
  - Architecture gets planar UVs per face, laid along the face itself: "across" runs horizontally on the face and "up" follows its slope. Walls and floors map as plain projections would, and sloped faces (vaults, roof undersides, buttresses) do not stretch.
- **Sky and light** (`src/atmosphere.ts`, `src/main.ts`):
  - Domain-warped clouds spiral into a vortex above the keep; a veiled crescent world hangs low on the right.
  - Lightning every 5–16 s also flashes the scene lights.
  - The visible moon sits behind the keep, but the moonlight is cheated to graze the facades from the upper left.
  - Bloom and a violet/warm split-tone grade finish the image.
- **Sound** (`public/audio/`, generated locally with Stable Audio 3):
  - Wind grows stronger on the open bridge.
  - Torch fire is spatialized.
  - Footsteps are a 10-step sprite.
  - Distant moans sound every 30–70 s; thunder follows lightning.
  - The music is a very quiet dark-ambient bed (226 s loop).
  - Loops are crossfaded. Prompts and alternative takes are not in the repo.

## The gate and the Hall of Arrival

- **Opening the gate:**
  1. Pressing E at the seal makes it flare (a short-lived point light), then shrink away.
  2. After a beat the two oak leaves swing about 93° inward over six seconds, with a heavy first lurch.
  3. Once they are a third of the way open, the collision octree is rebuilt without the `COL_Sealed gate` proxy.
  4. Restarting closes the gate and restores the proxy.
- **The hall** (generator section *The Hall of Arrival*):
  - a 17 × 23 m vaulted antechamber with transverse pointed ribs on wall shafts and a steep pointed ceiling
  - two lancets cut through the west wall, with blind lancets opposite. They are glazed with leaded quarry glass (`Moon glass`, styled in `src/surfaces.ts`): a generated diamond lattice of lead came holding faintly tinted, see-through panes. The wall has real openings, while collision keeps one solid slab.
  - an inner rose window (`Rose glass inner`)
  - a two-step dais with the lectern and tome, candles and two candelabra, and two standing braziers
- **Indoors** (`interiorAmount` in `src/hall.ts`):
  - A 0–1 blend eased across the gate passage dims the sky lights, the reflections and the wind.
  - It brings in the hall room tone, footstep echo and a soft violet bounce light near the windows.
- **Light shafts:** each lancet casts an additive volume swept along the moonlight direction. Its faces fade toward their edges, and dust drifts through it.
- **Candles:** small instanced flames. Nearby candles are clustered into single, dimmer entries in the torch-light pool.
- **The tome:** E at the lectern reads it, an optional story beat. The candles gutter (their lights dip, then recover over about 6 s).
- **The stair doorway:** a pointed stone arch in the hall's east wall, open from the start. A torch burns on the landing just inside, so warm light spills across the hall floor and draws players toward it without a hint.
- **The hidden stair:** a narrow corridor behind the doorway climbs 7 m in 28 steps.
  - The steps are visual; collision is one smooth ramp (`COL_Stair ramp`), under 31°.
  - It counts as indoors, blending back out at its top.
- **The inner court** (generator section *The inner court*): 32 × 11 m on the keep terrace, between the ward halls (moved outward for it).
  - a blind cloister arcade on the hall's back wall
  - a well (its whisper loop was removed: too high and bright against the low drone of everything else)
  - a dead tree and four faceless statues
  - braziers, and the keep's great oak door in the west portal
  - A violet spill light high above the well stands in for moonlight falling between the walls.
- **The Scriptorium** (`scripts/blender/scriptorium.py`): the west ward hall, hollowed out. Its exterior is unchanged.
  - The court's oak door, between two statues, stands open. Inside: oak bookcases with shelves of books in uneven runs (`book-row.jpg`, generated), reading desks with candles, a journal left open, an oak ceiling and a cold iron chandelier.
  - A stair along the south wall climbs to the west gallery, where the first seal waits in an iron reliquary.
  - **Taking the seal** makes the candles gutter; a moment later the court door slams shut and locks.
  - **The way out** is the stairwell in the floor: down 7 m into the undercroft, then east along a passage between the gate buttresses to the hall's west door, barred on this side. Lifting the bar opens it into the hall: a loop back to the start, and a door players have already seen barred from the hall side.
- **The Ossuary Chapel** (`scripts/blender/ossuary.py`): the east ward hall, the Scriptorium's mirror across the court.
  - Its oak door is closed but not locked. Inside: walls of stacked skulls (`ossuary.jpg`, generated) between stone pilasters, broken pews, a collapsed altar with three candles, and two broken clerestory lancets open to the storm.
  - The central aisle leads to a broad stair going down toward the altar, between low stone parapets with candle-topped posts at its head. (It first sat beside the entrance, where players walked into it in the dark and took it for falling through the floor.)
  - The crypt below has two low wings joined round the stair's foot: the north wing ends at an ossuary chest with the second seal (cold blue-white); the south wing holds a page from E. and an iron grate over the dark (the way to the cisterns).
  - Lit only by the altar candles and a dim moon spill; lightning flares through the lancets (a point light driven by the sky's flash).
- **The Tall One** (`src/apparition.ts`), the first glimpse-tier threat:
  - a procedural black silhouette, 3.6 m tall, with arms past its knees, posed differently each time
  - visible **only during lightning**, and only to someone in the nave. While you stand there, strikes come at least every 9 s.
  - At each flash it stands somewhere new, always where you are looking, with a clear line of sight, and nearer: about 11, 9.5, 8, 6.5, then 5 m. After that it is gone, and something exhales close behind you.
  - Once the second seal is taken, the next time you face the chapel door from the nave a strike comes at once and shows it standing in the doorway. The next flash, it is gone.
  - It never moves while seen, never touches you, and is never in steady light.
- **Ending:** E at the keep door presses in the seals carried. With none it describes the three empty hollows; with one it ends the prototype (*"The keep remembers."*). Three would open it.
- **Dev:** `?open` starts with the gate open, for framing interior screenshots. `?calm` turns lightning off for steady brightness measurements. `__teleport(x, z, y?, yaw?)` moves the player (y = 7 for the court and scriptorium, 10.5 for its gallery). `__fortress.game` shows seals, doors and what has been used.

## Debug mode

Add `?debug` to the URL (locally or on the live site) for a panel of places and shortcuts:

| Key | Does |
| --- | --- |
| `1`–`0`, `K` | Jump to a place: passage, bridge, gate, hall, court, Scriptorium, its gallery, undercroft, chapel, crypt; `K` the keep door |
| `F` | Fly: move where you look, through walls, no gravity. `Space` up, `C` down, `Shift` fast |
| `G` | Open the gate instantly |
| `L` | Lightning now (handy for the Tall One) |

A **DEBUG MODE** badge on the title and pause screens shows it is on. The panel shows only while playing, with your position, FPS, draw calls, the indoor blend and seals carried. Places live in `src/debug.ts`.

## Interactables and streamed areas

- **Interactables** are declared in the generator with `interactable(id, kind, at, ...)` and exported to `level.json`. Kinds:
  - `door`: a leaf from `doors.glb` (`door_leaf` = the id) hinged at `hinge`, opening to `swing` radians. Optional `open` (starts open), `barred` (the side the bar is on; only from there can it be lifted, hiding the `bar` part), and `collider` (lifted from the octree while open).
  - `note` opens the reader panel; `seal` hides its `part` and counts toward the keep; `read` is the tome; `keep` is the keep door.
  - The words for each (prompt, locked text, notice, journal) live in `src/lore.ts`; scripted beats, like the slam after the seal, live in `src/game.ts`.
- **Streamed areas:** `area('Name', bounds)` in the generator makes a collection under `Areas`, exported to `area-<id>.glb` with its x/z bounds. The runtime loads areas in the background once the world is ready, compiles their shaders, and draws each only while the camera is within 14 m of its bounds. Put furnishings there; anything seen from outside or walked on stays in `fortress.glb`.
- **Adding an area:** a new module next to `scriptorium.py` (`from kit import *`, `from layout import *`), a `build()` called near the end of `generate_scene.py`, its interior volumes appended to the `interiors` scene property, and a route test. Where it replaces a solid mass, draw one tint from the shared `rng` as the old box did, so the rest of the fortress keeps its look.
- **Flicker budget:**
  - Fire light and flame shapes stay below about 7 Hz. Faster components, like the 13 Hz and 23 Hz terms used before, read as strobing against nearby walls.
  - Candle flames waver at a fifth of a brazier's amplitude and burn 40% less hot. A dozen pulsing flames near the camera, multiplied by bloom, otherwise flicker the whole frame.

## Performance

- Rendering is capped at 60 FPS while playing and 30 FPS on the title and pause screens. 120 Hz displays would otherwise double the GPU work.
- The shadow map is drawn once; nothing that casts shadows moves.
- A pool of 10 point lights follows the torches ahead of the camera, ranked by distance to a point 18 m in front of it. Every flame still glows.
- The sky is drawn after the scenery, so the depth test skips hidden sky pixels.

Measured on an M5 at 2400×1350: about 4.8–5.5 ms of GPU time per frame in play, including the hall, and 8.3 ms on the title view, which is capped at 30 FPS and shows the most rock. The sky (~1.3–1.5 ms) and point lights (~1.2 ms) are the largest costs.

Dev-only helpers:

- `__bench(120)` in the console times GPU frames in ms. `__bench(120, 'nosky' | 'nolights' | 'nobloom' | 'noshadow' | 'nomist' | 'nofx')` isolates a feature's cost.
- `?cam=x,y,z,tx,ty,tz&shot` positions the title camera and hides the UI. `&nobloom` disables bloom.

## Automated Blender → three.js workflow

The editable source is `scenes/nether-fortress.blend`. Generated browser assets live in `public/models/`.

### Edit an existing scene

1. Open `scenes/nether-fortress.blend` in Blender.
2. Run `npm run dev` in one terminal.
3. Run `npm run scene:watch` in another terminal.
4. Edit and **save** the Blender file. The watcher starts background Blender, exports the scene, and Vite reloads the browser. Reloading restarts the exploration.

For a single export, run `npm run scene:export`. This reads the saved `.blend` and does not overwrite it, so save Blender changes first. Exporting evaluates mesh modifiers, bakes world transforms, and batches objects by material in temporary meshes. It writes:

- `fortress.glb`: visible architecture, 13 material batches.
- `terrain.glb`: the displaced rock and mountain ranges (~340k triangles), Draco-compressed to under 1 MB.
- `collision.glb`: simple solid geometry used by the capsule controller.
- `level.json`: spawn, gate target and torch positions in three.js axes.

Files are replaced atomically, so the browser never reads half-written GLBs. Lights, cameras and animations are deliberately not exported. Lighting, sky and effects live in `src/main.ts` and `src/atmosphere.ts`.

### Rebuild from the procedural source

```sh
npm run scene:generate
```

**This replaces `scenes/nether-fortress.blend`, including manual edits.** Use `scene:export` when preserving work in Blender. The procedural source uses a fixed random seed and lives in `scripts/blender/` (start at `generate_scene.py`).

On macOS the script detects `/Applications/Blender.app/Contents/MacOS/Blender`. Elsewhere it uses `blender` from PATH. Override either with `BLENDER_BIN=/path/to/blender`.

### Scene contract

| Collection / marker | Purpose |
| --- | --- |
| `Visuals` | Visible mesh hierarchy: Passage, Bridge, Fortress, Terrain, Details |
| `Collision` | Simple closed collision meshes, separate from the detailed art |
| `PlayerSpawn` | Empty at the player's starting floor position |
| `GateSeal` | Empty at the interaction target inside the main door |
| `Torch_*` | Empties that position runtime fire, light and torch sound |
| `Candle_*` | Empties for small candle flames (clustered into dim lights) |
| `Shaft_*` | Empties at the lancet windows; runtime moonlight shafts start here |
| `Lectern` | Empty at the tome; reading it makes the candles gutter |
| `KeepDoor` | Empty at the keep's door in the inner court |
| Scene properties `interactables`, `areas` | JSON lists exported to `level.json` (see *Interactables and streamed areas*) |
| Scene property `apparitions` | Glimpse-tier entities: `id`, floor `spots`, a `final` place and the room `bounds` (behaviour in `src/apparition.ts`) |
| `ChapelLight` | Where the chapel's moon spill and lightning flash come from |
| `Areas` collection | One child collection per streamed area, each exported to `area-<id>.glb` |
| `Well` | Empty at the bottom of the court's well; its whisper loop plays from here |
| `COL_Stair ramp` | The stair's smooth ramp (the steps themselves are visual only) |
| `Doors` collection | Moving parts, exported to `doors.glb`. Each part's `door_leaf` property becomes a glTF extra: `left`, `right` and `seal` belong to the gate; other values are interactable ids (door leaves, bars, seals) |
| `COL_Door_*` | A door's collision proxy, lifted while it stands open. Export adds a numeric suffix, so the runtime matches the name without it |
| `COL_Sealed gate` | The gate's collision proxy; removed from the octree once the gate opens |
| Scene property `interiors` | Indoor volumes `[xMin, xMax, zMin, zMax, fade]` in three.js axes (`fade` > 0 opens at zMax, < 0 at zMin), exported to `level.json` |

Material names are part of the contract too. `src/surfaces.ts` picks textures by name:

| Material name | Surface |
| --- | --- |
| `Stone_*` | Walls (top faces become paving) |
| `Pale worn edges` | Trim |
| `Spire slate` | Roof |
| `Iron*` | Iron |
| `Gate oak` | Oak |
| `Basalt` | Cliffs (triplanar, exported to `terrain.glb`) |
| `Basalt range` | Mountain ranges (triplanar with their own haze, no shadows) |
| `Distant candlelight` | Windows |
| `Rose glass`, `Rose glass inner` | Rose windows (stained-glass texture, flickering) |
| `Moon glass` | Leaded quarry glass (generated lattice, see-through) |
| `Tome page` | The open grimoire spread (`tome-pages.jpg`, generated) |
| `Book row`, `Book row red`, `Book row green` | Runs of books on real oak shelves: one row of spines (`book-row.jpg`, generated) per run, offset and tinted per material |
| `Ossuary bones` | Stacked skulls (`ossuary.jpg`, generated), 1.6 m per tile |
| `Tome leather`, `Candle wax`, `Journal parchment`, `Seal ember`, `Seal ember cold` | Keep their Blender colours |

Use meters in Blender. The export converts Blender Z-up to three.js Y-up, and the playable floor sits at Blender Z = 0. When changing walkable structures, update their **collision proxies as well as their visible geometry**; visual meshes do not become collidable on their own.

**No coplanar faces.** Two overlapping faces in the same plane, facing the same way, z-fight: they shimmer in hatched stripes as the camera moves. Offset touching parts by a few centimetres instead of making them flush. `npm run scene:zfight` lists every such pair in the saved `.blend`, ignoring faces that point straight down. The remaining pairs it reports are hidden: inside walls, under floors, or facing into solid stone.

**Keep collision at least as far out as the visible geometry.** The player capsule has a 0.34 m radius, and the camera sits on its axis. If decoration (wall shafts, jambs, props, a swung-open door) stands proud of a collision proxy, the camera can end up inside it. From inside, a mesh's faces are culled, so the player sees black, hard-edged holes through the world. Standing braziers, candelabra and the open gate leaves therefore have their own proxies, and the hall's wall proxies are inset to clear the shafts.

## Verify, build and deploy

```sh
npm test
npm run build
npm run preview
```

Tests load the real exported GLBs and run the real player controller against them. They check:

- scene completeness
- grounded spawn
- the full path to the gate
- the gate's named collider, and the route through the opened gate into the hall and onto the dais
- the climb through the east doorway up the hidden stair to the court paving, and the court walls and keep door holding the player
- parapet collision
- jump and landing
- diagonal speed
- restart behaviour

They run without a browser or GPU. Rendering, pointer capture and audio still need a browser check.

Every push to `main` runs `.github/workflows/deploy.yml`, which installs, tests, builds and publishes `dist/` to GitHub Pages at https://www.jankoprester.com/nether-fortress/ (the account's custom Pages domain). A failing test stops the deploy. You can also run it manually from the Actions tab.
