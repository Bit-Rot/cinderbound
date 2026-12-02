import { enemyById } from './enemies.ts';
import type { DisplayFace, GearEffect, Kind, Tag } from './types.ts';
export const icon: Record<Kind, string> = {
  hit:'⚔',block:'⬟',charge:'✦',mark:'◎',poison:'◆',weak:'▽',boost:'✸',
  refresh:'↻',cleanse:'✧',redirect:'↪',dodge:'◒',reroll:'⟳',kill:'⚔',stun:'▽',undying:'⬟',taunt:'↪',grant:'✸',keyword:'✧',blank:'·',
};
export const manaName = 'Mana';

export const kindName: Record<DisplayFace['kind'], string> = {
  hit:'Damage',block:'Block',charge:manaName,mark:'Vulnerable',poison:'Poison',weak:'Weaken',boost:'Boost',
  refresh:'Recharge',cleanse:'Cleanse',redirect:'Intercept',dodge:'Dodge',reroll:'Reroll',kill:'Kill ≤',stun:'Stun',undying:'Undying',taunt:'Redirect',grant:'Grant',keyword:'Keyword',blank:'Blank',heal:'Heal',summon:'Summon',
};
export const tagName: Record<Tag, string> = {
  cantrip:'Cantrip', selfBlock:'Self Shield', cleave:'Cleave', group:'All targets',
  growth:'Growth', decay:'Decay', opening:'Engage', finish:'Cruel', full:'Pristine', wounded:'Deathwish',
  follow:'Sequence', pair:'Pair', charged:'Charged', armored:'Steel', reckless:'Pain',
  exert:'Exert', once:'Single Use', echo:'Repeat', execute:'Execute', poison:'Poison', weak:'Weaken',
  mark:'Vulnerable', charge:'Mana Gain', cleanse:'Cleanse', pierce:'Pierce', retaliate:'Repel',
  channel:'Future', heavy:'Heavy', light:'Eliminate', stagger:'Stagger', fresh:'First',
  lock:'Sticky', guardHigh:'Carry Block', spite:'Bloodlust', onRescue:'Rescue', dual:'Self Shield',
  ranged:'Ranged', chain:'Chain', inspired:'Inspired', focus:'Focus', trio:'Trio',
  copycat:'Copycat', copyPips:'Echo', duplicate:'Duplicate', doubleUse:'Double Use',
  quadUse:'Quad Use', hyperUse:'Hyper Use', rampage:'Rampage', era:'Era', defy:'Defy', plague:'Plague',
  smith:'Smith', permaBoost:'Perma Boost', fierce:'Fierce', selfCleanse:'Self Cleanse', stasis:'Stasis',
  descend:'Descend', first:'First', shifter:'Shifter', inflictPain:'Inflict Pain',
  inflictExert:'Inflict Exert', inflictSingleUse:'Inflict Single Use', mandatory:'Mandatory',
  everyone:'All characters', enduring:'Enduring', armoured:'Armoured', terminal:'Terminal',
  boned:'Boned', damageEffect:'Damage', shieldEffect:'Shield', death:'Death', inflictDeath:'Inflict Death',
  petrify:'Petrify', selfHeal:'Self Heal', vitality:'Vitality', possessed:'Possessed',
};

export function facePips(face: DisplayFace): string {
  if ('source' in face && face.kind==='kill') return '';
  return ['blank','refresh','redirect','dodge','stun','undying','grant'].includes(face.kind) ? '' : String(face.pips);
}

export function faceActionName(face: DisplayFace): string {
  if ('source' in face) {
    if (face.kind==='kill') return 'Kill';
    if (face.kind==='summon' && face.summon) return 'Summon '+enemyById[face.summon].name;
    return kindName[face.kind];
  }
  return face.kind === 'keyword' && face.effects?.length
    ? face.effects.map(tag => tagName[tag]).join(' · ') : kindName[face.kind];
}

export function faceText(face: DisplayFace): string {
  const value = facePips(face);
  const labels = [...(face.tags ?? []),...('source' in face ? [] : face.grants ?? [])].map(tag => tagName[tag]);
  return [faceActionName(face) + (value ? ' ' + value : ''),...labels].join(' · ');
}

export const slotNames = ['Left','Middle','Top','Bottom','Right','Rightmost'];
const moments = {
  start:'Battle start',turn:'Turn start',roll:'On roll',damage:'On damage taken',block:'On block',
  kill:'On kill',down:'On knockout',cast:'On cast',blank:'On blank',end:'Turn end',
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
    case 'spell': return 'Spell · ' + faceText(effect.spell.face) + (effect.spell.alt ? ' / ' + faceText(effect.spell.alt) : '') + ' · ' + effect.spell.cost + ' ' + manaName + (effect.spell.once ? ' · Single Cast' : '');
  }
}
