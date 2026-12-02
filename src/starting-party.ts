import type { Face, Hero } from './types.ts';

export const f = (kind: Face['kind'], pips = 0, ...tags: NonNullable<Face['tags']>): Face => tags.length ? { kind, pips, tags } : { kind, pips };

const starters = [
  ['Iona', 'Vanguard', '⚔', '#f28b66', 17, [f('hit', 4), f('hit', 3), f('hit', 2), f('block', 2), f('hit', 1), f('blank')]],
  ['Vale', 'Scout', '◈', '#e9bf70', 14, [f('hit', 4), f('hit', 3), f('hit', 2), f('mark', 2), f('weak', 1), f('blank')]],
  ['Neris', 'Warden', '⬡', '#8ed0c4', 19, [f('block', 4), f('block', 3), f('block', 1, 'retaliate'), f('hit', 2), f('block', 1), f('blank')]],
  ['Orin', 'Artificer', '✷', '#a5b7e5', 15, [f('hit', 4), f('boost', 2), f('block', 2), f('hit', 2), f('block', 1), f('blank')]],
  ['Sable', 'Channeler', '✦', '#c0a0dc', 14, [f('charge', 2), f('hit', 1, 'charge'), f('charge', 1), f('block', 2), f('hit', 1), f('blank')]],
] as const;
export function startingParty(): Hero[] {
  return starters.map(([name, role, icon, color, max, faces], i) => ({
    id: 'hero-' + i, name, role, icon, color, max, wounds: 0, faces: [...faces],
    equipment: [null, null, null], upgrades: [0, 0, 0, 0, 0, 0],
  }));
}
