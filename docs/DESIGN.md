# Nether Fortress — Design

*One page. Last updated: 28 November 2026. Decisions here override older ideas in [PLAN.md](PLAN.md).*

## Premise

You are a member of an **Order** that guards the realms against eldritch magic. Its usual work is small: village hauntings, minor heretics. You have been sent after a **cult** that has gained an artifact letting it reach a vast entity, which is slowly building a pathway into the world. This is far beyond anything the Order has faced, and you are out of your depth.

The teleport that brought you here stripped your memory. You remember the mission slowly, piece by piece, as the place forces it back.

**The goal is plain and stays plain:** stop the summoning. There is no twist in which you secretly serve the cult. The doors open easily because the cult never imagined anyone would get this far, or for no reason anyone will ever know.

## How the story is told

- **No voices, no human speech.** Text only. The silence of people is part of the atmosphere.
- **Few notes, and rarely human.** Most writing belongs to the cult, and the cult is barely human: its inscriptions are alien glyphs, translated only in part, and the translation can improve as you remember more.
- **E.** is the human exception: the Order's previous agent, sent before you. Their pages are plain language, rare, and the closest thing to a guide. They are also a warning about what happens to the people who come here.
- **The place tells the rest:** rooms that show who lived and died in them. The entity is never explained, only its effects and the cult's attempts to describe it.

## Core rules

1. **No killing what isn't human.** The cultists are people: they can be fought, and they die. The things in the fortress cannot be fought: you avoid them, wait them out, and use the place against them. Your blade works on everything except what matters. *(Settled after the Vigil trial, 2 December 2026.)*
2. **Threats are indifferent, not hunting.** They have their own purposes and react only if you blunder into their perception. Seen as little as possible: presence, then glimpses, and only rare chases (see *Threats* in PLAN.md).
3. **Sound and light are what you manage.** Every action spends one or creates the other. The game carries its information through them, not through interface.
4. **Death is waking again on the bridge.** No reload and no fail screen. The fortress is a little worse each time.
5. **Memory is progression.** Remembering parts of the mission brings back what you were trained to do. The first ability planned is the ward sign, which seals a door for a while.
6. **Slow movement:** 3 m/s walking, 5.4 m/s running. Spaces are sized for careful exploration, not speed.

## Combat (settled: the Vigil)

Combat stays. It was tried in the Vigil, a hall under the keep reached down a long stair from the undercroft (branch `combat-slice`), and kept on 2 December 2026: fighting the cult did not make the fortress feel smaller, because the things in it still cannot be fought.

- **Fighting costs sound and light.** A quiet cut from behind kills an unaware cultist. Facing you, it takes two cuts, and the struggle carries through stone.
- **Two abilities, no more:** the blade (left click) and the **light rite** (right click). The rite burns a cultist close in front of you, blinds the others who see it, and makes the eldritch recoil. It is the loudest thing you can do and takes 30 seconds to return (a small sigil in the corner of the screen fills as it returns, and flares when it is ready).
- **Cultists see by light and hear through stone.** Darkness hides you unless you are within arm's reach; crouching (`C`) is slow and quiet. A cultist that is sure of you rings the bell at its belt (no voices), and the others come. Two blows and you die.
- **Noise wakes what cannot be fought.** Fights, the bell and the rite disturb the Hollow, which sleeps in the recess behind the altar. It drifts to the last loud sound, smothering the light as it comes, lingers, and goes back. Even in shadow it shows as a shape: a tall, long-armed darkness edged in faint violet, trailing ash, with a quiet sound of its own. If it reaches you, you die. The cultists kneel while it passes.
- **Death** wakes you at the hall's entry, the hall as it was (in the full game: on the bridge).
- **Cultists** are Mixamo's Mannequin, rigged and animated, dressed in a generated draped hood, heavy mantle and layered robes, with gloves and a bronze mask.

## The seals and the keep

The keep's great door holds the cult's inner sanctum, where the summoning takes place. It opens only to **three seals**, the cult's own keys:

1. **The Scriptorium:** taking it slams the court door behind you.
2. **The Ossuary Chapel:** the Tall One stands in its doorway as you leave.
3. **The Cisterns**, below the crypt's grate (still to build).

With all three, the keep opens, and the last act is reaching the ritual and stopping it.

## Interface

Minimal and shrinking. There is no health or sanity meter. Today the game shows an `[E]` prompt, the location name and the seals carried. The prompt stays until reading the place makes it unnecessary; the others may go.

## Open questions

- What exactly is the artifact, and how is the summoning stopped: destroyed, reversed, sealed, or carried out?
- What does each remembered memory restore, and in what order?
- How does the translation mechanic work: glyph by glyph, or whole phrases unlocking?
- What does "a little worse each time" mean concretely after a death?
- Where does the Vigil join the fortress, and where else does the cult appear?
