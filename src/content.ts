import imprints from './imprints.json' with { type: 'json' };
import items from './equipment.json' with { type: 'json' };
import type { Face, Hero, Imprint, Item } from './types.ts';

export const IMPRINTS = imprints as Imprint[];
export const ITEMS = items as Item[];
export const imprintById = Object.fromEntries(IMPRINTS.map(item => [item.id, item]));
export const itemById = Object.fromEntries(ITEMS.map(item => [item.id, item]));
export const f = (kind: Face['kind'], pips = 0, ...tags: NonNullable<Face['tags']>): Face => tags.length ? { kind, pips, tags } : { kind, pips };

const starters = [
  ['Iona', 'Vanguard', '⚔', '#f28b66', 17, [f('hit', 4), f('hit', 4), f('hit', 3), f('block', 2), f('hit', 2, 'selfBlock'), f('blank')]],
  ['Vale', 'Scout', '◈', '#e9bf70', 14, [f('mark', 2), f('hit', 3), f('hit', 4), f('weak', 2), f('block', 2), f('blank')]],
  ['Neris', 'Warden', '⬡', '#8ed0c4', 19, [f('block', 5), f('block', 4), f('block', 3), f('hit', 2), f('block', 2, 'retaliate'), f('blank')]],
  ['Orin', 'Artificer', '✷', '#a5b7e5', 15, [f('hit', 4), f('boost', 2), f('block', 3), f('hit', 3), f('block', 2), f('blank')]],
  ['Sable', 'Channeler', '✦', '#c0a0dc', 14, [f('charge', 2), f('charge', 1), f('hit', 3, 'charge'), f('block', 2), f('block', 2), f('blank')]],
] as const;
export function startingParty(): Hero[] {
  return starters.map(([name, role, icon, color, max, faces], i) => ({
    id: 'hero-' + i, name, role, icon, color, max, wounds: 0, faces: [...faces],
    equipment: [null, null, null], upgrades: [0, 0, 0, 0, 0, 0],
  }));
}

export const events = [
  { name: 'Signal Fire', body: 'A courier left a sealed cache beneath the coals.', a: 'Take 20 gold', b: 'Warm the party for 2 HP each' },
  { name: 'The Etcher', body: 'A travelling etcher offers a pattern in exchange for a small fee.', a: 'Pay 10 gold for an imprint draft', b: 'Walk on' },
  { name: 'Buried Toll', body: 'Loose coin glitters under a pile of unstable slag.', a: 'Take 35 gold. The vanguard loses 3 HP.', b: 'Leave the cache' },
];
