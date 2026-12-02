import settings from '../catalogue/face-balance.json' with { type: 'json' };
import type { Face, Tag } from '../src/types.ts';

export const { pairTolerance } = settings;
type TagWeights = Partial<Record<Tag, number>>;
const expectedPips: TagWeights = settings.expectedPips;
const activation: TagWeights = settings.activation;
const conditional: TagWeights = settings.conditional;
const targeting: TagWeights = settings.targeting;
const coverage: TagWeights = settings.coverage;
const targetedPerPip: TagWeights = settings.targetedPerPip;
const untargetedPerPip: TagWeights = settings.untargetedPerPip;
const targetedFlat: TagWeights = settings.targetedFlat;
const perActivation: TagWeights = settings.perActivation;
const grantValues: TagWeights = settings.grantValues;
const keywordCaps: TagWeights = settings.keywordCaps;
const fixedActions: Partial<Record<Face['kind'], number>> = settings.fixedActions;

const supported = new Set([...Object.keys(expectedPips), ...Object.keys(activation), ...Object.keys(conditional),
  ...Object.keys(targeting), ...Object.keys(coverage), ...Object.keys(targetedPerPip), ...Object.keys(untargetedPerPip),
  ...Object.keys(targetedFlat), ...Object.keys(perActivation), 'copyPips']);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const weight = (tags: Tag[], table: TagWeights) => sum(tags.map(tag => table[tag] ?? 0));

export const scorePrecision = (value: number) => Math.round(value * 1e6) / 1e6;

export function pipBounds(face: Face, authoredZero: boolean): [number, number] {
  const [, limit] = settings.kinds[face.kind];
  if (!limit || face.tags?.includes('copyPips')) return [face.pips, face.pips];
  const cap = face.kind === 'keyword'
    ? Math.min(limit, ...(face.effects ?? []).map(tag => keywordCaps[tag] ?? limit))
    : limit;
  const conditionalZero = authoredZero && face.tags?.some(tag => expectedPips[tag] !== undefined);
  return [conditionalZero ? 0 : 1, cap];
}

export function faceValue(face: Face, location: string = face.kind): number {
  const numeric = settings.kinds[face.kind];
  if (!numeric) throw new Error('Missing action value for ' + location);
  const tags = [...new Set([...(face.tags ?? []), ...(face.effects ?? [])])];
  for (const tag of tags) if (!supported.has(tag)) throw new Error('Missing keyword value for ' + tag + ' on ' + location);
  const grants = (face.grants ?? []).map(tag => {
    const value = grantValues[tag];
    if (value === undefined) throw new Error('Missing grant value for ' + tag + ' on ' + location);
    return value;
  }).sort((a,b) => b - a);
  if (face.kind === 'blank') return 0;

  const has = (tag: Tag) => tags.includes(tag);
  const printed = has('copyPips') ? settings.priorDiePips : face.pips;
  const conditionalLift = sum(tags.map(tag => (conditional[tag] ?? 1) - 1));
  const pips = (printed + weight(tags, expectedPips)) * Math.min(settings.maxConditionalMultiplier, 1 + conditionalLift);
  const [basePerPip] = numeric;
  const precision = Math.min(1, ...tags.map(tag => targeting[tag] ?? 1));
  const breadth = Math.max(1, ...tags.map(tag => coverage[tag] ?? 1));
  const overlap = tags.filter(tag => tag !== face.kind);
  const targeted = (face.kind === 'charge' || face.kind === 'reroll' ? 0 : basePerPip * pips)
    + (fixedActions[face.kind] ?? 0)
    + (grants[0] ?? 0) + settings.extraGrantWeight * sum(grants.slice(1))
    + weight(overlap, targetedPerPip) * pips + weight(tags, targetedFlat);
  const selfTags = overlap.filter(tag => tag !== 'dual' || !has('selfBlock'));
  const untargeted = (face.kind === 'charge' || face.kind === 'reroll' ? basePerPip * pips : 0)
    + weight(selfTags, untargetedPerPip) * pips;

  // Single Use and Exert prevent an extra manual use after an automatic activation.
  const single = has('once') && !has('stasis');
  const exert = has('exert');
  const manual = single || exert ? 1 : Math.max(1, has('doubleUse') ? settings.activation.doubleUse : 1,
    has('quadUse') ? settings.activation.quadUse : 1);
  const automatic = !single && !exert && has('cantrip') ? settings.activation.cantrip - 1 : 0;
  const availability = (single ? settings.activation.once : 1) * (exert ? settings.activation.exert : 1);
  const persistent = single || has('stasis') ? tags.filter(tag => tag !== 'growth' && tag !== 'decay') : tags;
  return scorePrecision(Math.max(0, (manual + automatic) * availability
    * (targeted * precision * breadth + untargeted + weight(persistent, perActivation))));
}
