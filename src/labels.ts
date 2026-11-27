import { tags } from './types.ts';
import type { Face, GearEffect, Intent, Kind, Tag } from './types.ts';
export const icon: Record<Kind, string> = {
  hit:'⚔',block:'⬟',heal:'✚',charge:'✦',mark:'◎',poison:'◆',weak:'▽',boost:'✸',
  refresh:'↻',cleanse:'✧',redirect:'↪',dodge:'◒',reroll:'⟳',revive:'✙',blank:'·',
};
export const kindName: Record<Kind, string> = {
  hit:'Damage',block:'Block',heal:'Heal',charge:'Charge',mark:'Mark',poison:'Poison',weak:'Weak',boost:'Boost',
  refresh:'Refresh',cleanse:'Cleanse',redirect:'Intercept',dodge:'Dodge',reroll:'Extra roll',revive:'Rally',blank:'Blank',
};
const tagLabels = [
  'Auto','Self block','Self heal','Adjacent','All targets','Growth','Decay','Opening','Finish','Full HP','Low HP',
  'Sequence','Match','Charged','Armored','Recoil','Exert','Once per fight','Echo','Execute','Poison','Weak','Mark',
  'Charge','Cleanse','Pierce','Leech','Counter','Delayed','Heal ward','Highest HP','Lowest HP','Stagger','First action',
  'Sticky','Carry block','Spite','Rescue','Self block',
];
export const tagName = Object.fromEntries(tags.map((tag, i) => [tag, tagLabels[i]])) as Record<Tag,string>;

export function facePips(face: Face): string {
  return ['blank','refresh','redirect','dodge','reroll'].includes(face.kind) ? '' : String(face.pips);
}

export function faceText(face: Face): string {
  const value = facePips(face);
  return kindName[face.kind] + (value ? ' ' + value : '') + (face.tags?.length ? ' · ' + face.tags.map(tag => tagName[tag]).join(' · ') : '');
}

export const slotNames = ['Left','Middle','Top','Bottom','Right','Far right'];
export const intentName: Record<Intent['action'], string> = {
  hit:'Attack',group:'Party attack',guard:'Block',poison:'Poison',windup:'Wind-up',summon:'Summon',
};
const moments = {
  start:'Battle start',turn:'Turn start',roll:'On roll',damage:'On damage taken',block:'On block',
  kill:'On kill',down:'On knockout',cast:'On cast',blank:'On blank',end:'Turn end',heal:'On heal',
};
const slots = (list?: number[]) => list?.length ? list.map(i => slotNames[i]).join(', ') : 'All faces';

export function effectText(effect: GearEffect): string {
  switch (effect.op) {
    case 'face': return [
      slots(effect.slots), effect.kind && kindName[effect.kind], effect.filled && 'Full loadout',
      effect.minPips && 'At least ' + effect.minPips + ' pips',
      effect.pip && (effect.pip > 0 ? '+' : '−') + Math.abs(effect.pip) + ' pip',
      effect.tag && tagName[effect.tag], effect.remove && (effect.remove === 'all' ? 'Clear keywords' : 'Clear ' + tagName[effect.remove]),
    ].filter(Boolean).join(' · ');
    case 'hp': return '+' + effect.value + ' max HP';
    case 'swap': return 'Rotate · ' + slots(effect.slots);
    case 'pipShift': return 'Move 1 pip · ' + slotNames[effect.from] + ' → ' + slotNames[effect.to];
    case 'copy': return (effect.typesOnly ? 'Copy face type' : 'Copy face') + ' · ' + (effect.neighbor === -1 ? 'Above · ' : effect.neighbor === 1 ? 'Below · ' : '') + slotNames[effect.from] + ' → ' + slotNames[effect.to];
    case 'borrow': return 'Borrow first eligible effect · ' + (effect.neighbor === -1 ? 'Hero above' : 'Hero below');
    case 'trigger': return moments[effect.when] + ' · ' + faceText(effect.face) + ' · Once per ' + effect.limit;
    case 'spell': return 'Spell · ' + faceText(effect.spell.face) + (effect.spell.alt ? ' / ' + faceText(effect.spell.alt) : '') + ' · ' + effect.spell.cost + ' Charge' + (effect.spell.once ? ' · Once per battle' : '');
  }
}
