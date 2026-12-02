import { f, itemById } from './content.ts';
import type { Face, GearEffect, Hero, Spell } from './types.ts';

export type EquippedEffect = { id: string; name: string; effect: GearEffect };

function borrowed(hero: number, heroes: Hero[], neighbor: number): GearEffect | undefined {
  const candidate = heroes[hero + neighbor] ?? heroes[hero - neighbor];
  return candidate?.equipment.flatMap(id => id ? itemById[id].effects : [])
    .find(effect => effect.op !== 'borrow' && effect.op !== 'spell');
}

export function equipmentAt(heroes: Hero[], hero: number): EquippedEffect[] {
  return heroes[hero].equipment.flatMap((itemId, slot) => {
    if (!itemId) return [];
    const item = itemById[itemId];
    return item.effects.flatMap((operation, effectIndex) => {
      const effect = operation.op === 'borrow' ? borrowed(hero, heroes, operation.neighbor ?? 1) : operation;
      return effect ? [{ id: hero + '/' + slot + '/' + effectIndex, name: item.name, effect }] : [];
    });
  });
}

export function maximum(heroes: Hero[], hero: number): number {
  return heroes[hero].max + equipmentAt(heroes, hero).reduce((total, { effect }) => total + (effect.op === 'hp' ? effect.value : 0), 0);
}

export function health(heroes: Hero[], hero: number): number {
  return Math.max(1, maximum(heroes, hero) - heroes[hero].wounds);
}

function replaceFace(current: Face, replacement: Face): Face {
  return current.tags?.includes('enduring')
    ? { ...replacement, tags: [...new Set([...(replacement.tags ?? []),...current.tags])] }
    : replacement;
}

export function diceFaces(heroes: Hero[]): Face[][] {
  const dice = heroes.map(hero => hero.faces.map((face, slot) => face.kind === 'blank'
    ? face : { ...face, pips: Math.min(9, face.pips + hero.upgrades[slot]) }));
  for (let index = 0; index < heroes.length; index++) {
    const faces = dice[index];
    const slots = heroes[index].equipment;
    for (const { effect } of equipmentAt(heroes, index)) {
      if (effect.op === 'face') {
        if (effect.filled && slots.some(slot => slot === null)) continue;
        faces.forEach((face, slot) => {
          if (face.kind === 'blank' || face.tags?.includes('stasis') || (effect.slots && !effect.slots.includes(slot)) ||
              (effect.kind && face.kind !== effect.kind) || face.pips < (effect.minPips ?? 0)) return;
          const tags = (face.tags ?? []).filter(tag => effect.remove !== 'all' && tag !== effect.remove);
          if (effect.tag && !tags.includes(effect.tag)) tags.push(effect.tag);
          const {tags:previousTags,...printed} = face;
          faces[slot] = { ...printed, pips: Math.max(0, Math.min(9, face.pips + (effect.pip ?? 0))),
            ...(tags.length ? {tags} : {}) };
        });
      } else if (effect.op === 'copy') {
        const source = effect.neighbor ? dice[index + effect.neighbor] ?? dice[index - effect.neighbor] : faces;
        const snapshot = [...source];
        const copied = snapshot[effect.from];
        const current = faces[effect.to];
        if (current.tags?.includes('stasis')) continue;
        faces[effect.to] = effect.typesOnly ? { ...current, kind: copied.kind } : replaceFace(current,copied);
      } else if (effect.op === 'swap') {
        const snapshot = [...faces];
        effect.slots.forEach((target, i) => {
          const from = effect.slots[(i + effect.slots.length - 1) % effect.slots.length];
          if (!faces[target].tags?.includes('stasis')) faces[target] = replaceFace(faces[target],snapshot[from]);
        });
      } else if (effect.op === 'pipShift') {
        if (!faces[effect.from].tags?.includes('stasis') && !faces[effect.to].tags?.includes('stasis') && faces[effect.from].kind !== 'blank' && faces[effect.to].kind !== 'blank' && faces[effect.from].pips > 1) {
          faces[effect.from] = { ...faces[effect.from], pips: faces[effect.from].pips - 1 };
          faces[effect.to] = { ...faces[effect.to], pips: Math.min(9, faces[effect.to].pips + 1) };
        }
      }
    }
  }
  return dice;
}

export type AvailableSpell = Spell & { id: string; hero: number; name: string };
export function spellsFor(heroes: Hero[]): AvailableSpell[] {
  const starter: AvailableSpell = { id: 'starter', hero: 4, name: 'Kindle', cost: 2, face: f('hit', 2), alt: f('block', 2) };
  return [starter, ...heroes.flatMap((_, hero) => equipmentAt(heroes, hero).flatMap(({ id, name, effect }) =>
    effect.op === 'spell' ? [{ ...effect.spell, id, hero, name }] : []))];
}
