/// <reference types="vite/client" />

import { bones } from './enemies.ts';
import type { DisplayFace, Tag } from './types.ts';

// Image IDs come from Reedmark's editor library.
export const effects: Record<DisplayFace['kind'], { image: string; text: string }> = {
  hit: { image: 'sword', text: 'Deal damage to an enemy. Block absorbs damage before HP is lost.' },
  block: { image: 'shield', text: 'Give an ally Block against incoming damage.' },
  charge: { image: 'lightning', text: 'Gain mana equal to the resolved pips.' },
  mark: { image: 'target', text: 'The target takes this much extra damage from each hit this turn.' },
  poison: { image: 'drop', text: 'Apply Poison equal to the resolved pips.' },
  weak: { image: 'broken_sword', text: 'Reduce the target’s pips this turn by the resolved pips.' },
  boost: { image: 'tune', text: 'Add this many pips to all of the target’s faces this turn.' },
  refresh: { image: 'spiral', text: 'Ready another ally’s spent die for an additional use.' },
  cleanse: { image: 'sparkle', text: 'Reduce the target’s negative effects by the resolved pips.' },
  redirect: { image: 'tower_shield', text: 'The user intercepts the next single-target enemy action.' },
  dodge: { image: 'dodge', text: 'The user avoids damage and enemy effects this turn.' },
  reroll: { image: 'reroll', text: 'Gain this many additional rerolls during rolling.' },
  kill: { image: 'skull', text: 'Defeat an enemy at or below the shown HP.' },
  stun: { image: 'hammer_crack', text: 'An enemy with no more HP than the user skips its action.' },
  undying: { image: 'ward', text: 'The target cannot fall below 1 HP this turn.' },
  taunt: { image: 'tower_shield', text: 'Redirect the chosen enemy’s damage and effects to the user.' },
  grant: { image: 'sparkle', text: 'Give the listed keywords to the target’s faces this turn.' },
  keyword: { image: 'sparkle', text: 'Apply the indicated keyword effect to the target.' },
  heal: {image:'heart',text:'Restore HP to the indicated enemies.'},
  summon: {image:'skull',text:'Add enemies to the formation. They first act after the next enemy roll.'},
  blank: { image: 'blank', text: 'No action on this face.' },
};

export const keywords: Record<Tag, { image: string; text: string }> = {
  cantrip: { image: 'sparkle', text: 'Uses this face on a random legal target each time it rolls face-up. You can still use the die manually.' },
  selfBlock: { image: 'buckler', text: 'The user gains Block equal to the resolved pips.' },
  cleave: { image: 'crossed_swords', text: 'Also affects legal targets directly beside the chosen target.' },
  group: { image: 'wave', text: 'Affects every legal target at once. Effects aimed at the user still affect only the user.' },
  growth: { image: 'leaf', text: 'This side gains 1 pip for the fight after each use.' },
  decay: { image: 'hourglass', text: 'This side loses 1 pip for the fight after each use.' },
  opening: { image: 'sun', text: 'Double pips against targets at full HP.' },
  finish: { image: 'scythe', text: 'Double pips against targets at half HP or less.' },
  full: { image: 'potion', text: 'Double pips when the user has full HP.' },
  wounded: { image: 'sword_drop', text: 'Double pips if the user would die this turn.' },
  follow: { image: 'chain', text: 'Gains 2 pips if the previous action had the same base effect.' },
  pair: { image: 'dice', text: 'Double pips when they match the previous die used this turn.' },
  charged: { image: 'gem', text: 'Gain 1 pip for each point of mana you have.' },
  armored: { image: 'armor', text: 'Gain 1 pip per point of current Block on the user.' },
  reckless: { image: 'bomb', text: 'The user takes damage equal to the resolved pips. Block can absorb it.' },
  exert: { image: 'sleep', text: 'The user’s die is blank through the end of the next turn.' },
  once: { image: 'key', text: 'This face becomes blank after use for the rest of the fight.' },
  echo: { image: 'tune', text: 'Repeat the base effect on the surviving target at half the printed pips, rounded down to at least 1. Once per user each turn.' },
  execute: { image: 'skull', text: 'A damage face deals lethal base damage if the target has no more HP than its pips plus 1. On a kill, hit the next enemy for 1 once per user each turn.' },
  poison: { image: 'drop', text: 'Apply Poison equal to the resolved pips.' },
  weak: { image: 'broken_sword', text: 'Reduce the target’s pips this turn by the resolved pips.' },
  mark: { image: 'target', text: 'The target takes this much extra damage from each hit this turn.' },
  charge: { image: 'lightning', text: 'Gain mana equal to the resolved pips.' },
  cleanse: { image: 'cross_plus', text: 'Reduce the target’s negative effects by the resolved pips.' },
  pierce: { image: 'spear', text: 'Damage from this face ignores enemy Block.' },
  retaliate: { image: 'thorns', text: 'Deal damage equal to the resolved pips to each enemy attacking the target.' },
  channel: { image: 'moon', text: 'Gain this face’s mana at the start of the next turn.' },
  heavy: { image: 'hammer', text: 'You can only target eligible units with the highest current HP.' },
  light: { image: 'feather', text: 'You can only target eligible units with the lowest current HP.' },
  stagger: { image: 'hammer_crack', text: 'An affected enemy skips its action if its remaining HP is at most twice the resolved pips.' },
  fresh: { image: 'flag', text: 'Double pips if no other dice have been used this turn.' },
  lock: { image: 'web', text: 'This face locks automatically when rolled and stays locked for the rest of the turn.' },
  guardHigh: { image: 'brick_wall', text: 'A hero with this face anywhere on their die carries up to 2 Block into the next turn.' },
  spite: { image: 'flame', text: 'Gain 1 pip per living enemy below full HP.' },
  onRescue: { image: 'ward', text: 'Reuse this die if the action saves an ally who would have died this turn.' },
  dual: { image: 'sword_shield', text: 'The user gains Block equal to the resolved pips.' },
  ranged: { image: 'spear', text: 'Can target enemies in the back row.' },
  chain: { image: 'chain', text: 'Double pips if this shares a keyword with the previous die used this turn.' },
  inspired: { image: 'tune', text: 'Double pips if the previous die used this turn had more pips.' },
  focus: { image: 'target', text: 'Double pips on the previous die’s target.' },
  trio: { image: 'dice', text: 'Triple pips when they match both of the last two dice used this turn.' },
  copycat: { image: 'chain', text: 'Copy the previous die’s keywords this turn.' },
  copyPips: { image: 'tune', text: 'Copy the previous die’s pips this turn.' },
  duplicate: { image: 'dice', text: 'Copy this face onto all allied sides for this turn.' },
  doubleUse: { image: 'spiral', text: 'This face can be used twice per turn.' },
  quadUse: { image: 'spiral', text: 'This face can be used four times per turn.' },
  hyperUse: { image: 'spiral', text: 'This face can be used as many times as it has pips.' },
  rampage: { image: 'skull', text: 'Reuse the die if this action was lethal.' },
  era: { image: 'hourglass', text: 'Gain 1 pip per elapsed turn.' },
  defy: { image: 'ward', text: 'Gain 1 pip per point of incoming attack damage after Block.' },
  plague: { image: 'drop', text: 'Gain 1 pip per point of Poison on all characters.' },
  smith: { image: 'hammer', text: 'The target’s Damage and Block faces gain these pips this turn.' },
  permaBoost: { image: 'tune', text: 'All of the target’s faces gain these pips for the fight.' },
  fierce: { image: 'scythe', text: 'The target flees if its HP after the action is at most the resolved pips.' },
  selfCleanse: { image: 'sparkle', text: 'Reduce the user’s negative effects by the resolved pips.' },
  stasis: { image: 'web', text: 'This side cannot change.' },
  descend: { image: 'crossed_swords', text: 'Also affects the character directly below the target.' },
  first: { image: 'flag', text: 'Double pips if no other dice have been used this turn.' },
  shifter: { image: 'sparkle', text: 'Each turn, this side gains a random compatible keyword.' },
  inflictPain: { image: 'bomb', text: 'Give the target’s sides Pain this turn.' },
  inflictExert: { image: 'sleep', text: 'Give the target’s sides Exert this turn.' },
  inflictSingleUse: { image: 'key', text: 'Give the target’s sides Single Use this turn.' },
  mandatory: { image: 'flag', text: 'Use this face before ending the turn if it has a legal target.' },
  everyone: { image: 'wave', text: 'Also affects all allies.' },
  enduring: { image: 'brick_wall', text: 'Keep the side’s keywords when it is replaced.' },
  armoured: { image: 'armor', text: 'Double pips while the user has Block.' },
  terminal: { image: 'skull', text: 'Double pips against targets at exactly 1 HP.' },
  death: {image:'skull',text:'The user dies after using this face.'},
  inflictDeath: {image:'skull',text:'Give the target’s sides Death for one turn.'},
  petrify: {image:'brick_wall',text:'Blank one additional side per pip until Cleansed.'},
  selfHeal: {image:'heart',text:'The user regains HP equal to the resolved pips.'},
  vitality: {image:'heart',text:'Increase maximum HP by the resolved pips for this fight.'},
  possessed: {image:'target',text:'This face targets as though it belongs to the other side.'},
  boned: { image: 'skull', text: 'Summon '+bones.name+' when this face is used.' },
  damageEffect: { image: 'sword', text: 'Deal damage to the target equal to the resolved pips.' },
  shieldEffect: { image: 'shield', text: 'Give the target Block equal to the resolved pips.' },
};

const variants: Partial<Record<DisplayFace['kind'], [Tag, string][]>> = {
  hit: [
    ['poison','sword_drop'], ['cleave','crossed_swords'], ['group','whip'],
    ['selfBlock','sword_shield'], ['dual','sword_shield'], ['pierce','spear'], ['ranged','spear'], ['charge','sword_flame'],
  ],
  block: [['retaliate','shield_spikes'], ['guardHigh','brick_wall'], ['group','barrier']],
  charge: [['channel','moon']],
};

export function faceArtwork(face: DisplayFace) {
  const tags = [...new Set([...(face.tags ?? []),...('source' in face ? [] : face.grants ?? [])])].sort();
  return {
    image: (!('source' in face) && face.effects?.[0] ? keywords[face.effects[0]].image : undefined) ?? variants[face.kind]?.find(([tag]) => tags.includes(tag))?.[1] ?? effects[face.kind].image,
    badges: tags.map(tag => keywords[tag].image),
  };
}

export function artworkUrl(image: string): string {
  return `${import.meta.env.BASE_URL}face-art/${image}.webp`;
}
