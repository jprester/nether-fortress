# Dark Fortress — The Approach

A small first-person dark fantasy environment: passage → gatehouse → bridge → forecourt → sealed gate. This is the first playable blockout, with low-poly architecture, moonlight, fog, braziers, and a gate interaction. Combat and castle interiors are outside this version.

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
| E | Touch the seal when looking at the nearby main gate |
| R | Restart from the passage |
| Escape | Pause / release mouse |

Sound is on by default and starts with your first click or key press (browsers block audio before that); the Sound button mutes it. It is a generated soundscape (`public/audio/`, made locally with Stable Audio 3): wind that grows stronger on the open bridge, spatialized torch fire, footsteps on wet stone, distant moans from the abyss, thunder after lightning, and a very quiet dark-ambient bed. Headphones recommended. Settings (footer) has volume sliders for master, music, ambience and footsteps, mouse sensitivity, invert look, field of view, and a quality preset (high, medium, low); choices are saved in the browser. Stats displays FPS, draw calls, triangles, and position. Desktop keyboard and mouse are required; touch controls are not implemented.

## Automated Blender → three.js workflow

The editable source is `scenes/dark-fortress.blend`. Generated browser assets live in `public/models/`.

### Edit an existing scene

1. Open `scenes/dark-fortress.blend` in Blender.
2. Run `npm run dev` in one terminal.
3. Run `npm run scene:watch` in another terminal.
4. Edit and **save** the Blender file. The watcher starts background Blender, exports the scene, and Vite reloads the browser. Reloading restarts the exploration.

For a single export, use:

```sh
npm run scene:export
```

This reads the saved `.blend`; it does not overwrite it. Save unsaved Blender changes first. The source scene retains its editable modular objects. Exporting evaluates mesh modifiers, bakes world transforms, and batches objects by material in temporary meshes. It writes:

- `fortress.glb`: visible meshes, currently 11 material batches.
- `collision.glb`: simple solid geometry used by the capsule controller.
- `level.json`: spawn, gate target, and torch positions converted to three.js axes.

Files are replaced atomically, so the browser does not read half-written GLBs. The exporter supports mesh geometry; lights, cameras, and animations are deliberately excluded. Lighting and sky are controlled in `src/main.ts`.

### Rebuild from the procedural source

```sh
npm run scene:generate
```

**This replaces `scenes/dark-fortress.blend`, including manual edits.** Use `scene:export` when preserving work in Blender. The procedural source uses a fixed random seed and lives in `scripts/blender/generate_scene.py`.

On macOS the script detects `/Applications/Blender.app/Contents/MacOS/Blender`. Elsewhere it uses `blender` from PATH. Override either with `BLENDER_BIN`:

```sh
BLENDER_BIN=/path/to/blender npm run scene:export
```

### Scene contract

| Collection / marker | Purpose |
| --- | --- |
| `Visuals` | Visible mesh hierarchy: Passage, Bridge, Fortress, Terrain, Details |
| `Collision` | Simple closed collision meshes; separate from the detailed art |
| `PlayerSpawn` | Empty at the player's starting floor position |
| `GateSeal` | Empty at the interaction target inside the main door |
| `Torch_*` | Empties that position runtime firelight and flame accents |

Use meters in Blender. The export converts Blender Z-up to three.js Y-up. The playable floor currently sits at Blender Z = 0. When changing walkable structures, update their **Collision proxies as well as their visible geometry**. Visual meshes do not automatically become collidable. Marker names and the `Visuals` / `Collision` collection names are part of the export contract.

## Verify and build

```sh
npm test
npm run build
npm run preview
```

Tests load the actual exported GLBs and run the actual player controller against their geometry. They check scene completeness, grounded spawn, the full path to the gate, parapet collision, jump and landing, diagonal speed, and restart behavior. They run without a browser or GPU. Browser checks are still needed for rendering, pointer capture, audio playback, and presentation.

`dist/` contains the production site after building.

## Deployment

Every push to `main` runs `.github/workflows/deploy.yml`: it installs, runs the tests, builds, and publishes `dist/` to GitHub Pages at http://www.jankoprester.com/nether-fortress/ (your custom Pages domain). A failing test stops the deploy. Run it manually from the Actions tab with *Run workflow*.

## Look and atmosphere

- **Architecture** (`scripts/blender/generate_scene.py`): gothic helpers such as `gothic_tower`, `needle`, `pinnacle`, `prism` (gables/roofs), `strut` (flying buttresses), `lancets` and `battlements` build the black cathedral-fortress. Window boxes must face +Z to receive the candlelit atlas.
- **Stone textures** (`public/textures/gothic-*`): generated locally with `img --tile`, normals by `texmaps`, roughness derived from height (low spots on the paving stay wet and glossy). Tints and reflectivity live in `GOTHIC` in `src/surfaces.ts`. `gothic-oak*` covers the gate leaves. `rose-window.jpg` is a generated stained-glass window mapped onto the keep's rose disc, which flickers gently. Older unused textures were moved to `archive/` (gitignored).
- **Atmosphere** (`src/atmosphere.ts`): alien storm sky (domain-warped clouds spiralling into a vortex above the keep, a veiled crescent world, low scud, lightning that also flashes the scene lights) with a moon, sky-based reflections, layered abyss mist, instanced billboard fire, rising embers, and bloom with a violet/warm split-tone grade. Low quality disables bloom and shadows.
- **Performance:** rendering is capped at 60 FPS (30 FPS on the title and pause screens), the shadow map is drawn once, a pool of 10 point lights follows the torches ahead of the camera, and the sky is drawn after the scenery so hidden sky pixels are skipped. In dev, `__bench(120)` in the console times GPU frames (ms each).
- **Dev framing:** `?cam=x,y,z,tx,ty,tz&shot` positions the title camera and hides the UI (dev server only); `&nobloom` disables bloom.

## Next art pass

Evaluate the reveal and scale in motion first. Then detail one bridge segment and the main portal, introduce a small shared stone material set, and refine the fortress silhouette. Keep distant structures and mountains cheap. Measure with Stats before adding more shadow-casting lights or effects.
