/// <reference types="vite/client" />

import type { Face, Kind, Tag } from './types.ts';

// Image IDs come from Reedmark's editor library.
export const effects: Record<Kind, { image: string; text: string }> = {
  hit: { image: 'sword', text: 'Deal damage to an enemy. Block absorbs damage before HP is lost.' },
  block: { image: 'shield', text: 'Give an ally Block against incoming damage.' },
  heal: { image: 'cross_plus', text: 'Restore an ally’s HP up to the amount they had when this battle began.' },
  charge: { image: 'lightning', text: 'Gain Charge to cast spells. You can hold up to 3 Charge.' },
  mark: { image: 'target', text: 'Add this much damage to the next hit against the enemy.' },
  poison: { image: 'drop', text: 'Poison deals its current value as damage before the afflicted side’s next turn. It bypasses Block and then decreases by 1.' },
  weak: { image: 'broken_sword', text: 'Reduce the target’s attack damage by this amount. Weak decreases by 1 each round.' },
  boost: { image: 'tune', text: 'Add pips to an ally’s next action. An ally can hold up to 3 Boost.' },
  refresh: { image: 'spiral', text: 'Ready another ally’s spent die for an additional use.' },
  cleanse: { image: 'sparkle', text: 'Remove Weak and reduce Poison on an ally by the face’s value.' },
  redirect: { image: 'tower_shield', text: 'The user intercepts the next single-target enemy action.' },
  dodge: { image: 'dodge', text: 'The user avoids enemy attack damage this turn.' },
  reroll: { image: 'reroll', text: 'Gain one additional reroll next turn. This bonus applies once each turn.' },
  revive: { image: 'heart', text: 'Heal a standing ally within their battle HP limit. Give them 3 Block if they finish at 3 HP or less.' },
  blank: { image: 'blank', text: 'No action on this face.' },
};

export const keywords: Record<Tag, { image: string; text: string }> = {
  cantrip: { image: 'sparkle', text: 'Only activates automatically when rolled, at most once per turn.' },
  selfBlock: { image: 'buckler', text: 'The user also gains Block equal to the printed pips, up to 2.' },
  selfHeal: { image: 'heart', text: 'The user also heals 1 HP within their battle HP limit.' },
  cleave: { image: 'crossed_swords', text: 'Also affects legal targets directly beside the chosen target.' },
  group: { image: 'wave', text: 'Affects every legal target at once. Effects aimed at the user still affect only the user.' },
  growth: { image: 'leaf', text: 'Gains 1 pip for each turn after the first, up to 2 extra pips.' },
  decay: { image: 'hourglass', text: 'Loses 1 pip for each turn after the first, up to 2 fewer pips.' },
  opening: { image: 'sun', text: 'Gains 2 pips against targets at full HP.' },
  finish: { image: 'scythe', text: 'Gains 2 pips against targets at half HP or less.' },
  full: { image: 'potion', text: 'Gains 1 pip while the user is at full HP.' },
  wounded: { image: 'sword_drop', text: 'Gains 2 pips while the user is at half HP or less.' },
  follow: { image: 'chain', text: 'Gains 2 pips if the previous action had the same base effect.' },
  pair: { image: 'dice', text: 'Gains 2 pips if the previous action had the same printed pips.' },
  charged: { image: 'gem', text: 'Gains 1 pip for each Charge you currently have.' },
  armored: { image: 'armor', text: 'Gains pips equal to the user’s Block, up to 2.' },
  reckless: { image: 'bomb', text: 'The user takes 1 damage that bypasses Block.' },
  exert: { image: 'sleep', text: 'The user skips their next roll.' },
  once: { image: 'key', text: 'This die face can be played once per battle.' },
  echo: { image: 'tune', text: 'Repeat the base effect on the surviving target at half the printed pips, rounded down to at least 1. Once per user each turn.' },
  execute: { image: 'skull', text: 'A damage face deals lethal base damage if the target has no more HP than its pips plus 1. On a kill, hit the next enemy for 1 once per user each turn.' },
  poison: { image: 'drop', text: 'Also apply Poison to enemies, up to 2 based on the resolved pips.' },
  weak: { image: 'broken_sword', text: 'Also apply Weak to enemies, up to 2 based on the resolved pips.' },
  mark: { image: 'target', text: 'Also apply Mark to enemies, up to 2 based on the resolved pips.' },
  charge: { image: 'lightning', text: 'Also gain 1 Charge on faces with another base effect.' },
  cleanse: { image: 'cross_plus', text: 'Also remove all Poison and Weak from affected allies.' },
  pierce: { image: 'spear', text: 'Damage from this face ignores enemy Block.' },
  leech: { image: 'fang', text: 'The user also heals 1 HP within their battle HP limit.' },
  retaliate: { image: 'thorns', text: 'When giving Block, deal up to 2 damage to each living enemy aiming at the protected ally.' },
  channel: { image: 'moon', text: 'Store this face’s Charge for the start of the next turn.' },
  guardHeal: { image: 'shield_flame', text: 'When healing, also give the ally 1 Block.' },
  heavy: { image: 'hammer', text: 'You can only target eligible units with the highest current HP.' },
  light: { image: 'feather', text: 'You can only target eligible units with the lowest current HP.' },
  stagger: { image: 'hammer_crack', text: 'An affected enemy skips its action if its remaining HP is at most twice the resolved pips.' },
  fresh: { image: 'flag', text: 'Gains 1 pip if this is the first action of the turn.' },
  lock: { image: 'web', text: 'This face locks automatically when rolled and stays locked for the rest of the turn.' },
  guardHigh: { image: 'brick_wall', text: 'A hero with this face anywhere on their die carries up to 2 Block into the next turn.' },
  spite: { image: 'flame', text: 'Gains 1 pip for each ally below full HP, up to 2.' },
  onRescue: { image: 'ward', text: 'Also give 2 Block to any affected ally who has 2 HP or less after the action.' },
  dual: { image: 'sword_shield', text: 'The user also gains Block equal to the printed pips, up to 2.' },
};

const variants: Partial<Record<Kind, [Tag, string][]>> = {
  hit: [
    ['poison','sword_drop'], ['cleave','crossed_swords'], ['group','whip'],
    ['selfBlock','sword_shield'], ['dual','sword_shield'], ['pierce','spear'], ['charge','sword_flame'],
  ],
  block: [['retaliate','shield_spikes'], ['guardHigh','brick_wall'], ['group','barrier']],
  charge: [['channel','moon']],
};

export function faceArtwork(face: Face) {
  const tags = [...new Set(face.tags)].sort();
  return {
    image: variants[face.kind]?.find(([tag]) => tags.includes(tag))?.[1] ?? effects[face.kind].image,
    badges: tags.map(tag => keywords[tag].image),
  };
}

export function artworkUrl(image: string): string {
  return `${import.meta.env.BASE_URL}face-art/${image}.webp`;
}
