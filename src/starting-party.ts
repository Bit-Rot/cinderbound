import starterDice from './starter-dice.json' with { type: 'json' };
import type { Face, Hero } from './types.ts';

export const f = (kind: Face['kind'], pips = 0, ...tags: NonNullable<Face['tags']>): Face => tags.length ? { kind, pips, tags } : { kind, pips };

const starters = starterDice.map((starter, index) => ({ ...starter, id: 'hero-' + index }));
export const starterNameById = new Map(starters.map(({ id, sourceKit }) => [id, sourceKit]));

export function startingParty(): Hero[] {
  return starters.map(({ id, sourceKit, role, icon, color, max, faces }) => ({
    id, name: sourceKit, role, icon, color, max, wounds: 0, faces: structuredClone(faces as Face[]),
    equipment: [null, null, null], upgrades: [0, 0, 0, 0, 0, 0],
  }));
}
