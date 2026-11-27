/**
 * Words for everything the player can use, keyed by the interactable ids in level.json.
 * Positions and mechanics come from the Blender scene; the writing lives here, so editing it
 * never needs a scene regeneration.
 */
export type Story = {
  prompt?: string;          // shown with [E] when usable
  lockedPrompt?: string;    // a door that will not open from this side
  lockedText?: string;
  notice?: string;          // shown once used
  title?: string;           // notes: the reader panel
  body?: string;
};

export const STORY: Record<string, Story> = {
  tome: {
    prompt: 'Read the tome',
    notice: 'The words crawl across the page, and the candles bow. It knows your name now.',
  },
  keep: { prompt: 'Try the door' },
  journal: {
    prompt: 'Read the journal',
    title: 'A journal, left open on the desk',
    body: `The keep will not open to me. There are three hollows cut into its door, each the shape of a seal, and the door is patient. It has waited longer than this fortress has had a name.

I have found where one of the seals sleeps. It is here, above the copyists' desks, in a cage of iron on the gallery. I have not touched it. I have watched it for four nights, and on the fourth night it watched me back.

The other two lie deeper. One where the dead were stacked to make room for more of the dead. One where the water goes down and does not come up.

If you are reading this, you came for the same thing I did. Take the seal. Then do not go back the way you came. The bar on the old door below is on this side, and I have left it so.

Do not trust the candles. When they bend, something has noticed you.

— E.`,
  },
  seal_scriptorium: {
    prompt: 'Take the seal',
    notice: 'The first seal. It is warm, like something that was recently alive.',
  },
  scriptorium_door: {
    lockedPrompt: 'Try the door',
    lockedText: 'It will not move. Something holds it shut.',
  },
  west_door: {
    prompt: 'Lift the bar',
    lockedPrompt: 'Try the door',
    lockedText: 'Barred from the other side.',
    notice: 'The bar lifts, and the door swings into the hall of arrival.',
  },
};

/** What the keep door says as seals are pressed into it. */
export function keepText(placed: number, justPlaced: number) {
  if (placed === 0) return 'Three hollows are cut into the door, each the shape of a seal. All three are empty.';
  if (justPlaced) return `You press the seal into its hollow. It fits, and it holds. ${['', 'One', 'Two', 'Three'][placed]} of three.`;
  return `${['', 'One', 'Two', 'Three'][placed]} of the three hollows ${placed === 1 ? 'holds a seal' : 'hold seals'}. The door waits.`;
}
