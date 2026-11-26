import imprints from './imprints.json' with { type: 'json' };
import items from './equipment.json' with { type: 'json' };
import type { Face, Hero, Imprint, Item, Intent, Rank } from './types.ts';

export const IMPRINTS = imprints as Imprint[];
export const ITEMS = items as Item[];
export const imprintById = Object.fromEntries(IMPRINTS.map(item => [item.id, item]));
export const itemById = Object.fromEntries(ITEMS.map(item => [item.id, item]));
export const f = (kind: Face['kind'], pips = 0, ...tags: NonNullable<Face['tags']>): Face => tags.length ? { kind, pips, tags } : { kind, pips };

const starters = [
  ['Iona', 'Vanguard', '⚔', '#f28b66', 17, [f('hit', 4), f('hit', 4), f('hit', 3), f('block', 2), f('hit', 2, 'selfBlock'), f('blank')]],
  ['Vale', 'Scout', '◈', '#e9bf70', 14, [f('mark', 2), f('hit', 3), f('hit', 4), f('weak', 2), f('block', 2), f('blank')]],
  ['Neris', 'Warden', '⬡', '#8ed0c4', 19, [f('block', 5), f('block', 4), f('block', 3), f('hit', 2), f('block', 2, 'retaliate'), f('blank')]],
  ['Orin', 'Artificer', '✷', '#a5b7e5', 15, [f('hit', 4), f('boost', 2), f('block', 3), f('hit', 3), f('heal', 2), f('blank')]],
  ['Sable', 'Channeler', '✦', '#c0a0dc', 14, [f('charge', 2), f('charge', 1), f('hit', 3, 'charge'), f('block', 2), f('heal', 2), f('blank')]],
] as const;
export function startingParty(): Hero[] {
  return starters.map(([name, role, icon, color, max, faces], i) => ({
    id: 'hero-' + i, name, role, icon, color, max, wounds: 0, faces: [...faces],
    equipment: [null, null, null], upgrades: [0, 0, 0, 0, 0, 0],
  }));
}

type EnemyDef = { name: string; icon: string; hp: number; dice: [Intent['action'], number][] };
const enemy = (name: string, icon: string, hp: number, ...dice: EnemyDef['dice']): EnemyDef => ({ name, icon, hp, dice: dice.map(([action, value]) => [action, action === 'hit' || action === 'poison' ? Math.max(1,Math.floor(value * .85)) : action === 'group' ? Math.max(1,value - 1) : value]) });

const skulker = enemy('Coal Jackal', '◭', 7, ['hit', 3], ['hit', 4], ['windup', 1]);
const ember = enemy('Lantern Moth', '❖', 6, ['hit', 2], ['group', 2], ['guard', 3]);
const pike = enemy('Clinker Guard', '▣', 12, ['hit', 5], ['guard', 4], ['windup', 2]);
const hound = enemy('Glass Hound', '◭', 12, ['hit', 5], ['hit', 6], ['windup', 2]);
const glass = enemy('Prism Drone', '❖', 10, ['poison', 2], ['group', 2], ['guard', 4]);
const husk = enemy('Mirror Husk', '▣', 17, ['hit', 7], ['guard', 5], ['windup', 3]);
const stalker = enemy('Crown Stalker', '◭', 16, ['hit', 6], ['hit', 8], ['poison', 3]);
const choir = enemy('Dusk Cantor', '❖', 14, ['group', 3], ['guard', 6], ['windup', 2]);
const blade = enemy('Cinder Blade', '▣', 21, ['hit', 9], ['group', 3], ['windup', 3]);

const normal: EnemyDef[][][] = [
  [[skulker], [ember, skulker], [pike, ember], [skulker, skulker, ember]],
  [[hound, glass], [husk], [husk, glass], [hound, hound, glass]],
  [[stalker, choir], [blade, choir], [stalker, stalker, choir], [blade, blade]],
];
const elite: EnemyDef[][][] = [
  [[enemy('Scrap Jury', '♜', 21, ['hit', 8], ['group', 3], ['guard', 5]), ember],
    [enemy('Iron Manticore', '♜', 21, ['poison', 3], ['hit', 8], ['windup', 4]), skulker]],
  [[enemy('Shard Regent', '♜', 35, ['hit', 11], ['group', 4], ['guard', 8]), glass],
    [enemy('Splinter Crown', '♜', 28, ['group', 4], ['hit', 10], ['windup', 4]), hound]],
  [[enemy('Moon Eater', '♜', 39, ['hit', 13], ['group', 4], ['poison', 3]), choir],
    [enemy('Night Tribunal', '♜', 35, ['group', 4], ['guard', 7], ['hit', 11]), stalker]],
];
export const bossInfo = [
  { act: 'The Soot March', name: 'Furnace Keeper', threat: 'Turns 3, 6, 9… · Weakest hero · Damage 10' },
  { act: 'The Glass Vault', name: 'Mirror Choir', threat: 'Turns 3, 6, 9… · Party · Damage 5' },
  { act: 'The Last Ember', name: 'Crown of Ash', threat: 'Turns 3, 6, 9… · Weakest hero · Damage 16' },
];
const bosses = [
  [enemy(bossInfo[0].name, '♛', 40, ['hit', 6], ['windup', 3], ['group', 3]), ember],
  [enemy(bossInfo[1].name, '♛', 48, ['hit', 9], ['guard', 7], ['group', 4]), glass],
  [enemy(bossInfo[2].name, '♛', 62, ['group', 5], ['hit', 12], ['windup', 4]), choir],
];
export function encounter(act: number, rank: Rank, index: number, floor: number): EnemyDef[] {
  if (rank === 'boss') return bosses[act];
  const pool = rank === 'elite' ? elite[act] : normal[act];
  if (act === 0 && rank === 'normal' && floor <= 2) return pool[floor - 1];
  return pool[index % pool.length];
}
export const events = [
  { name: 'Signal Fire', body: 'A courier left a sealed cache beneath the coals.', a: 'Take 20 gold', b: 'Warm the party for 2 HP each' },
  { name: 'The Etcher', body: 'A travelling etcher offers a pattern in exchange for a small fee.', a: 'Pay 10 gold for an imprint draft', b: 'Walk on' },
  { name: 'Buried Toll', body: 'Loose coin glitters under a pile of unstable slag.', a: 'Take 35 gold. The vanguard loses 3 HP.', b: 'Leave the cache' },
];
