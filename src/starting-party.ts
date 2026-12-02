import starters from './starter-dice.json' with { type: 'json' };
import type { Face, Hero } from './types.ts';

export const f = (kind: Face['kind'], pips = 0, ...tags: NonNullable<Face['tags']>): Face => tags.length ? { kind, pips, tags } : { kind, pips };

export function startingParty(): Hero[] {
  return starters.map(({ name, role, icon, color, max, faces }, i) => ({
    id: 'hero-' + i, name, role, icon, color, max, wounds: 0, faces: structuredClone(faces as Face[]),
    equipment: [null, null, null], upgrades: [0, 0, 0, 0, 0, 0],
  }));
}
