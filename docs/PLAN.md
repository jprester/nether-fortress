# Nether Fortress — Project Plan

*Last updated: 2 December 2026. The settled design (premise, story, core rules) is in [DESIGN.md](DESIGN.md); it overrides older ideas below.*

## Vision

A first-person **psychological horror** game in the spirit of Amnesia, set in dark gothic castles and Lovecraftian realms.

You play a member of an **Order** that guards the realms, sent after a cult that is summoning a vast entity, and far out of your depth. You cannot fight what lives here; you avoid it, outlast it, and use the place against it. No voices: the story is told through the place, rare notes and half-translated alien writing. (Details in [DESIGN.md](DESIGN.md).)

### Pillars

1. **Leave it to the imagination.** What is unseen is scarier than any model. Use sound, light, silhouettes and suggestion before showing anything. (Settled decision: visible monsters were tried and removed.)
2. **Fragile, not powerful.** The player survives through stealth, light management and escape. Only the cultists, who are human, can be fought, and every fight is loud and bright (settled after the Vigil trial; see [DESIGN.md](DESIGN.md#combat-settled-the-vigil)).
3. **Magic is a bargain.** Every spell buys safety now and costs something later, such as sanity, attention or corruption.
4. **The place is the main character.** Black gothic architecture, an alien storm sky and a sense of a faraway, wrong world.
5. **Atmosphere first, then systems.** Each new feature must keep the current mood intact and the frame rate high.

### Early mechanic ideas (to be designed)

- **Sanity:** drained by darkness, by looking at wrong things, and by using magic. Low sanity distorts the world: the sky shifts, whispers grow, and torches gutter.
- **Defensive spells:**
  - Light that holds things back but draws attention.
  - A ward that seals a door for a while.
  - Veil-walking to hide briefly.
- **The artifact as antagonist:** the deeper you go, the more it helps you, and the more you become its instrument.

## Current state: Prototype 01, "The Approach"

Live at https://www.jankoprester.com/nether-fortress/. It is a short walk from the passage, across the bridge, to the sealed gate.

**Done**

- [x] Gothic cathedral-fortress generated in Blender:
  - square towers with buttresses, pinnacles and needle spires
  - flying buttresses and a rose window
  - a lantern tower with a sky-bridge
  - foundations into the cliffs
- [x] Generated texture set (black stone, wet paving, trim, slate, oak) and a stained-glass rose window.
- [x] Gothic windows in three designs (single lancet; two lights with a trefoil; three lights with a quatrefoil oculus), recessed behind real stone jambs, pointed arch heads, mullions and sills. The leaded glass is lit at different strengths per window: candle hot spots, curtains, some rooms dark. The lantern tower is a dark belfry room behind a lit traceried window.
- [x] Alien storm sky:
  - vortex clouds, moon and a crescent world
  - lightning that lights the scene
  - layered abyss mist
- [x] Fire (instanced billboards), rising embers, bloom, colour grade, wet-stone reflections.
- [x] Oak gate with iron strapwork; every torch has a visible support.
- [x] Generated soundscape:
  - wind, spatial torches, footsteps
  - moans and thunder
  - dark-ambient music
  - on by default
- [x] Settings menu: volumes, sensitivity, invert look, field of view, quality preset; saved per browser.
- [x] Performance pass: 60/30 FPS cap, static shadows, light pool, sky drawn last.
- [x] Tests for the controller and route; GitHub Pages deploy on push to `main`.
- [x] Project renamed to Nether Fortress, including the `.blend` files.
- [x] The gate opens: the seal flares and breaks, the oak leaves grind open, and the collision lifts.
- [x] The Hall of Arrival: a vaulted antechamber with moonlight shafts, an inner rose window, a candlelit dais and a lectern with a tome. It has its own indoor lighting and sound, and reading the tome ends the prototype.
- [x] A torchlit doorway in the hall's east wall (open from the start, so players find it without a hint) leads up a hidden stair to the inner court: cloister arcade, whispering well, dead tree, faceless statues, and the keep's great door, which ends the prototype for now.
- [x] **The Scriptorium**, the first area beyond the court: a two-level library in the west ward hall. The first seal waits on its gallery; taking it slams the court door, and the way out is down through the undercroft to the hall's barred west door (a loop back to the start). A predecessor's journal (signed "E.") points to the other two seals.
- [x] **Groundwork for more areas:**
  - the generator split into a shared kit, a layout file and one module per area
  - streamed areas (`area-*.glb`), loaded in the background and drawn only nearby
  - a data-driven interaction system (doors that bar, lock and slam; notes in a reader panel; seals; the keep), with all text in `src/lore.ts`
- [x] **The Ossuary Chapel**, the Scriptorium's mirror across the court: a chapel of stacked skulls with broken pews and a collapsed altar under storm-lit lancets, and a crypt reached by a stair down the central aisle, with the second seal, a second page from E., and a whispering grate that points to the cisterns.
- [x] **The Tall One**, the first glimpse-tier threat: a too-tall silhouette seen only in lightning, nearer at each flash, gone after the fifth. After the second seal it stands once in the chapel doorway.
- [x] The keep door takes seals (three hollows, placeholder for whatever finally opens it). Pressing in the first seal ends the prototype for now.
- [x] Enclosing mountain ranges: two hazy rings of ridged peaks, with dips that keep the moon and crescent world visible.
- [x] Detailed rocks: welded, subdivided, displaced and decimated cliffs, textured triplanarly. Shipped as a Draco-compressed `terrain.glb` (~0.9 MB).

## Roadmap

### Next up

1. ~~Write a one-page game design~~ Done: [DESIGN.md](DESIGN.md). Its open questions (the artifact, the order of memories, how translation works, what worsens after a death) come next.
2. **Movement feel for horror:**
   - ~~slower walk~~ done (3 m/s walking, 5.4 running); subtle head bob
   - a lean or peek
   - quieter footsteps on different surfaces
   - ~~a crouch that is quieter and slower~~ done (`C`, 1.5 m/s, footsteps carry 1.2 m instead of 3.5)
3. **The last seal: the Cisterns**, below the crypt's grate and the court's well: "where the water goes down and does not come up". The big horror set-piece: total darkness except what you carry, so it likely needs the first carried light (a candle or lantern, maybe the first spell). A good home for the second glimpse-tier entity (the Hollow, which swallows light).
   - Then **the nave** inside the keep, the largest volume in the silhouette.
   - Settled: the three seals are the cult's own keys to its inner sanctum in the keep, where the summoning happens.
4. **Combat: the Vigil** (branch `combat-slice`; combat kept on 2 December 2026). A pillared hall under the keep with three cultists, the blade, the light rite and the Hollow. It is reached by **the descent**: an open doorway in the undercroft passage's south wall, marked by the cult's glyph and a few candles, then two long flights with a torchlit landing and a corridor into the Vigil's entry alcove (the bedrock is carved out along it at export). Debug `V` still jumps there. The cultists are a rigged Mixamo body in a generated robe (`npm run cultist:build`, `scripts/blender/cultist_model.py`); it uses Mixamo's Mannequin and its clips (idle, walk, praying, search, slash, getting hit, falling back death) from the `Mannequin/` folder, borrows the run and the bell gesture from other characters, and poses cowering in code. Next: merge the branch to `main`, and decide where else the cult appears.
   - **The dojo** (debug mode only, `T` to go and come back): a bare training hall far below everything (y -120, under the deepest bedrock), with a lit east half, a dark west half, pillars, a low wall, an altar and a recess for the Hollow. Keys `1` to `7` stage scenarios (`src/dojo.ts`): back cut, duel, kneeler, light and shadow, the bell, the Hollow, everything. `I` turns death off, `O` makes the rite ready. The debug panel lists each cultist's state. The same rules run as in the Vigil (`src/vigil.ts` takes a zone).
5. **An intro moment.** A short arrival sequence: a slow camera drift over the abyss to the passage, the music swelling, a line of narration or a journal entry setting up the apprentice's purpose.

### Threats: seen as little as possible

Agreed 27 November 2026. A monster is scariest before the player gets a good look at it, so threats come in three tiers:

1. **Presence** (most of the game): never seen. Candles gutter, doors slam, footsteps overhead, breathing behind a shelf. Built from systems that exist already: the gutter, the slam, positional sound.
2. **Glimpses:** brief or partial. Abstract entities, procedurally modelled and animated by shaders rather than rigs:
   - *The Tall One:* a too-thin figure with wrongly bending limbs, seen only in lightning flashes or at the edge of torchlight. It never runs; it is simply closer each time.
   - *The Hollow:* a darkness that swallows light. Torches gutter and colours drain as it passes.
   - *The Choir:* pale, smooth masks hanging in the air, turning one by one to face you.
   - *The Mass:* writhing tendrils pouring through a doorway or up a well; never a body.
   - *The Watcher:* moves only while off screen.
3. **Hunts** (rare set-pieces): something that moves and searches; the player hides until it gives up.
   - Possibly a rigged Mixamo character (Paladin, Drake or Maynard are downloaded), darkened and mostly kept in shadow. The Paladin as a fallen guardian of the keep (what E. became?) fits the story.
   - Pipeline: a Blender script merges each character's FBX clips into one GLB with one skeleton and compressed textures; three.js plays them with an animation mixer.
   - AI: a state machine (dormant, wandering, investigating, hunting, searching, giving up); sight as a cone plus line of sight against the collision octree; hearing from footsteps, doors and the bar; darkness from the torch positions; a waypoint graph placed as Blender markers.

**First step (done):** the Tall One, in the Ossuary Chapel. Next: see how it plays before adding a second glimpse (the Hollow in the cisterns) or any hunt AI.

### Later

- **Sanity system v1:** a meter (diegetic if possible), visual and audio distortion, recovery in light.
- **First spell:** a light spell with a trade-off.
- **First hunt** (tier 3 above), once a glimpse has proved the tone: a hunter that reacts to light and noise, and only needs to hunt, lose the player and give up.
- **Journals and lore pickups** that tell the apprentice's story and the realm's.
- **Hiding places:** closets, alcoves, shadows.
- **Save and checkpoint system.**
- **Polish:**
  - an HTTPS redirect for the site
  - a loading screen for slower connections
  - action versions bumped off Node 20 (harmless CI warning today)

### Ideas parked (not now)

- Quake-style combat and weapons: replaced by the horror direction.
- Visible monsters and creatures: removed; see pillar 1.
- Weather variants (rain, blood moon), a descent into catacombs, secret areas under the bridge.
- Story hints in the ranges: a distant ruined watchtower with one lit window, or a far waterfall. A first attempt was removed because nearer cliffs hid it from the bridge. It needs a placement chosen from the player's actual sightlines.
- Close-up hero rocks from scanned CC0 assets (for example Poly Haven) where the player can walk right up to stone.

## Open questions

- What is the artifact, and what does the apprentice want from it?
- Is sanity a visible meter or only expressed through the world?
- How long is the first chapter, and where does it end?
- Will the game stay in the browser, or move to a desktop build later?

## Known issues

- Mist layers show hard lines where they cut through cliffs. A soft-particle fade would need a depth texture.
- `http://` is not redirected to `https://` on the custom domain. Fix it with *Enforce HTTPS* in the `jprester.github.io` repo's Pages settings.
- Touch and mobile are not supported.
- `npm run scene:generate` overwrites manual edits in `scenes/nether-fortress.blend` by design.

## Asset generation notes

- **Images and textures:** `img "<material>" --tile -s <seed>`, then `texmaps <file>.png` for normal and height maps; roughness derived from height. Look at the 2×2 preview before using a texture.
- **Audio:** `sa3 "<prompt>" <seconds> sm-sfx|medium --seed N --out <absolute path>`. Always pass an absolute `--out` path; relative paths land in the model's own folder.
  - Loops get an equal-power crossfade and are normalized before MP3 encoding.
  - Footsteps were sliced from a generated walk by onset detection.
- **Screenshots for review:** the dev server, `?cam=…&shot`, and a headless Chrome (Playwright) script.
