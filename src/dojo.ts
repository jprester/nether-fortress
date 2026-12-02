import type { CultistData } from './cultist';

/**
 * The dojo's scenarios: each stages its own cultists in the training hall (scripts/blender/dojo.py), so one thing
 * can be practised at a time. Debug mode only. Positions are floor points in the hall, which lies at y = floor:
 * x -10..10 (lit east of the chalk line, dark west of it), z -62 (the entry) to -86 (the dais and the recess).
 */
export type Scenario = {
  name: string;
  brief: string;
  cultists: CultistData[];
  /** How close the Hollow starts to waking (it wakes at 1). */
  restless?: number;
  /** Cultists that start out hunting you, without a bell. */
  hunting?: string[];
};

export function scenarios(floor: number): Scenario[] {
  const at = (x: number, z: number, y = floor) => [x, y, z];
  const dais = floor + .18;
  return [
    {
      name: 'Back cut',
      brief: 'One walks away from you down the dark side. Come up behind it: one quiet cut.',
      cultists: [{ id: 'walker', stance: 'pace', facing: 0, route: [at(-7, -66), at(-7, -80)] }],
    },
    {
      name: 'Duel',
      brief: 'One is already coming for you, knife out. Facing you it takes two cuts, and it strikes back.',
      cultists: [{ id: 'duelist', stance: 'patrol', facing: Math.PI, route: [at(0, -72)] }],
      hunting: ['duelist'],
    },
    {
      name: 'Kneeler',
      brief: 'One kneels at the altar in the light, its back to the hall. Reach it without a sound.',
      cultists: [{ id: 'kneeler', stance: 'pray', facing: 0, route: [at(0, -83.3, dais)] }],
    },
    {
      name: 'Light and shadow',
      brief: 'Two stand in the lit half watching the dark one, and one walks the middle. Cross to the altar unseen.',
      cultists: [
        { id: 'east-1', stance: 'patrol', facing: Math.PI / 2, route: [at(7, -68)] },
        { id: 'east-2', stance: 'patrol', facing: Math.PI / 2, route: [at(7, -79.5)] },
        { id: 'middle', stance: 'pace', facing: 0, route: [at(0, -66), at(0, -80)] },
      ],
    },
    {
      name: 'The bell',
      brief: 'Three. The first that is sure of you rings the bell and the rest come. Cut the ringer, or burn them.',
      cultists: [
        { id: 'patrol', stance: 'patrol', facing: 0, route: [at(-7, -66), at(-7, -80), at(7, -80), at(7, -66)] },
        { id: 'guard-1', stance: 'patrol', facing: Math.PI, route: [at(-1.8, -81.5)] },
        { id: 'guard-2', stance: 'patrol', facing: Math.PI, route: [at(1.8, -81.5)] },
      ],
    },
    {
      name: 'The Hollow',
      brief: 'No cult, and it is almost awake: one loud sound will bring it. Get out of its way, or turn it with the rite.',
      cultists: [],
      restless: .9,
    },
    {
      name: 'Everything',
      brief: 'Three cultists and a restless Hollow, as in the Vigil but in the open.',
      cultists: [
        { id: 'patrol', stance: 'patrol', facing: 0, route: [at(-7, -66), at(-7, -80), at(7, -80), at(7, -66)] },
        { id: 'kneeler', stance: 'pray', facing: 0, route: [at(0, -83.3, dais)] },
        { id: 'pacer', stance: 'pace', facing: 0, route: [at(7, -64.5), at(0, -75.8)] },
      ],
      restless: .5,
    },
  ];
}
