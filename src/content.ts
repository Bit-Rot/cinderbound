import imprints from './levelled-imprints.json' with { type: 'json' };
import items from './equipment.json' with { type: 'json' };
import { imprintId, imprintLevels, imprintName, type Imprint, type ImprintCatalogue, type Item } from './types.ts';

const { templates, aliases } = imprints as unknown as ImprintCatalogue;
export const IMPRINTS: Imprint[] = templates.flatMap(template => imprintLevels.map((level, index) => ({
  id: imprintId(template.id, level), templateId: template.id, sourceKit: template.sourceKit,
  name: imprintName(template.sourceKit, level), rarity: template.rarity, level,
  edits: template.edits.map(({ slot, face }, i) => ({ slot, face: { ...face, pips: template.pips[index][i] } })),
})));
export const imprintAliases: Record<string, string> = aliases;
export const ITEMS = items as Item[];
export const imprintById = Object.fromEntries(IMPRINTS.map(item => [item.id, item]));
export const itemById = Object.fromEntries(ITEMS.map(item => [item.id, item]));
export { f, startingParty } from './starting-party.ts';

export const events = [
  { name: 'Signal Fire', body: 'A courier left a sealed cache beneath the coals.', a: 'Take 20 gold', b: 'Warm the party for 2 HP each' },
  { name: 'The Etcher', body: 'A travelling etcher offers a pattern in exchange for a small fee.', a: 'Pay 10 gold for an imprint draft', b: 'Walk on' },
  { name: 'Buried Toll', body: 'Loose coin glitters under a pile of unstable slag.', a: 'Take 35 gold. The vanguard loses 3 HP.', b: 'Leave the cache' },
];
