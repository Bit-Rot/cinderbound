import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import coverageData from '../catalogue/imprint-coverage.json' with { type: 'json' };
import sourceData from '../src/imprints.json' with { type: 'json' };
import starterLineup from '../catalogue/starter-lineup.json' with { type: 'json' };
import { imprintId, imprintLevels, imprintName, type Face, type ImprintCatalogue, type ImprintTemplate, type SourceImprint } from '../src/types.ts';
import { faceValue, pairTolerance, pipBounds, scorePrecision } from './imprint-value.ts';

const source = sourceData as SourceImprint[];
const sourceById = new Map(source.map(imprint => [imprint.id, imprint]));
type Kit = {
  hero: string; tier: 1 | 2 | 3; balanceExclusions: { slot: number; effects: string[] }[];
  slots: { slot: number; action: string; imprint?: string }[];
};
const coverage = coverageData as Kit[];
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const average = (values: number[]) => scorePrecision(sum(values) / values.length);
const slots = [0, 1, 2, 3, 4, 5];

function kitSlotFace(kit: Kit, slot: Kit['slots'][number]): Face {
  if (slot.action === 'blank' && !slot.imprint) return { kind: 'blank', pips: 0 };
  const face = slot.imprint && sourceById.get(slot.imprint)?.edits.find(edit => edit.slot === slot.slot)?.face;
  assert.ok(face, 'Missing source face for ' + kit.hero + ', slot ' + slot.slot);
  return face;
}

const starterDice = starterLineup.map(starter => {
  const kit = coverage.find(kit => kit.hero === starter.sourceKit);
  assert.ok(kit?.tier === 1 && !kit.balanceExclusions.length, 'Ineligible starter kit: ' + starter.sourceKit);
  assert.deepEqual(kit.slots.map(slot => slot.slot), slots);
  const faces = kit.slots.map(slot => {
    const face = kitSlotFace(kit, slot);
    assert.ok(face.pips <= 3, 'Starter face exceeds three pips: ' + kit.hero + ', slot ' + slot.slot);
    for (const effect of [face.kind, ...(face.tags ?? []), ...(face.grants ?? []), ...(face.effects ?? [])]) {
      assert.ok(effect !== 'weak' && effect !== 'mark', 'Starter face uses ' + effect + ': ' + kit.hero + ', slot ' + slot.slot);
    }
    return face;
  });
  return { ...starter, faces };
});

const sourceTiers = ([1, 2, 3] as const).map(tier => {
  const all = coverage.filter(kit => kit.tier === tier);
  const allowed = all.filter(kit => !kit.balanceExclusions.length);
  assert.ok(allowed.length, 'No eligible source kits at tier ' + tier);
  const values = allowed.map(kit => kit.slots.map(slot => faceValue(kitSlotFace(kit, slot), kit.hero + ', slot ' + slot.slot)));
  const slotAverages = slots.map(slot => average(values.map(kit => kit[slot])));
  return {
    tier, kitCount: all.length, eligibleCount: allowed.length, dieAverage: average(values.map(sum)), slotAverages,
    eligibleKits: allowed.map(kit => kit.hero),
    excludedKits: all.filter(kit => kit.balanceExclusions.length).map(({ hero, balanceExclusions }) => ({ hero, slots: balanceExclusions })),
  };
});

const targets: number[][] = [];
for (const { slotAverages } of sourceTiers) {
  targets.push(slotAverages.map((value, slot) => Math.max(value, targets.at(-1)?.[slot] ?? 0)));
}
targets.push(targets[2].map((value, slot) => scorePrecision(value + (value - targets[1][slot]))));

function stripPips(imprint: SourceImprint): ImprintTemplate['edits'] {
  return imprint.edits.map(({ slot, face: { pips, ...face } }) => ({ slot, face }));
}

const chunksBySource = new Map(source.map(({ id }) => [id, [] as string[]]));
for (const kit of coverage) {
  for (const id of new Set(kit.slots.flatMap(slot => slot.imprint ? [slot.imprint] : []))) {
    const chunks = chunksBySource.get(id);
    assert.ok(chunks, 'Unknown source imprint for ' + kit.hero + ': ' + id);
    chunks.push(kit.hero);
  }
}

const buckets = new Map<string, SourceImprint[]>();
for (const imprint of source) {
  const key = JSON.stringify([imprint.rarity, stripPips(imprint)]);
  const bucket = buckets.get(key);
  if (bucket) bucket.push(imprint);
  else buckets.set(key, [imprint]);
}

function sourceShares(bucket: SourceImprint[]) {
  const splits = bucket.flatMap(imprint => {
    const values = imprint.edits.map(({ face }) => faceValue(face, imprint.id));
    const total = sum(values);
    const sources = chunksBySource.get(imprint.id)!;
    assert.ok(sources.length, 'Missing source links for ' + imprint.id);
    return total ? sources.map(() => values.map(value => value / total)) : [];
  });
  return splits.length ? bucket[0].edits.map((_, i) => average(splits.map(split => split[i]))) : null;
}

function lowestRank(left: number[], right: number[]) {
  const firstDifference = left.findIndex((value, index) => value !== right[index]);
  return firstDifference >= 0 && left[firstDifference] < right[firstDifference];
}

type PipChoice = { pips: number; value: number };
function choosePips(options: PipChoice[][], budget: number, shares: number[]) {
  const candidates = options.reduce<PipChoice[][]>((rows, slot) => rows.flatMap(row => slot.map(choice => [...row, choice])), [[]]);
  let best = candidates[0];
  let bestRank: number[] = [];
  for (const candidate of candidates) {
    const actual = scorePrecision(sum(candidate.map(({ value }) => value)));
    const difference = scorePrecision(actual - budget);
    const shape = scorePrecision(sum(candidate.map(({ value }, i) => Math.abs(value - budget * shares[i]))));
    const fits = Math.abs(difference) <= pairTolerance;
    const rank = [Number(!fits), fits ? shape : Math.abs(difference), Math.max(0, difference), Math.abs(difference),
      ...candidate.map(({ pips }) => -pips)];
    if (!bestRank.length || lowestRank(rank, bestRank)) {
      best = candidate;
      bestRank = rank;
    }
  }
  return best;
}

const starters = starterDice.map(hero => ({ name: hero.sourceKit, values: hero.faces.map(face => faceValue(face)) }));
const catalogue: ImprintCatalogue = { templates: [], aliases: {} };
const variants = [];
for (const bucket of buckets.values()) {
  // The exact catalogue has a stable order independent of balance settings.
  const [base] = bucket;
  const [sourceKit] = chunksBySource.get(base.id)!;
  assert.ok(sourceKit, 'Missing naming source for ' + base.id);
  const edits = stripPips(base);
  const shares = sourceShares(bucket);
  const options = base.edits.map(({ face }, index) => {
    const authoredZero = bucket.every(imprint => imprint.edits[index].face.pips === 0);
    const [min, max] = pipBounds(face, authoredZero);
    return Array.from({ length: max - min + 1 }, (_, i) => {
      const pips = min + i;
      return { pips, value: faceValue({ ...face, pips }, base.id) };
    });
  });
  let previous = edits.map(() => 0);
  const reports = imprintLevels.map((level, index) => {
    const slotTargets = edits.map(({ slot }) => targets[index][slot]);
    const target = scorePrecision(sum(slotTargets));
    const feasible = options.map((slot, i) => slot.filter(({ pips }) => pips >= previous[i]));
    const split = shares ?? slotTargets.map(value => target ? value / target : 1 / slotTargets.length);
    const best = choosePips(feasible, target, split);
    const pips = best.map(choice => choice.pips);
    const value = scorePrecision(sum(best.map(choice => choice.value)));
    const gap = scorePrecision(value - target);
    const repeated = index > 0 && pips.every((pip, i) => pip === previous[i]);
    previous = pips;
    return {
      id: imprintId(base.id, level), name: imprintName(sourceKit, level), level, pips, target, value, gap, repeated,
      slotValues: best.map(choice => choice.value),
      outsideTolerance: Math.abs(gap) > pairTolerance,
      starterDeltas: Object.fromEntries(starters.map(({ name, values }) =>
        [name, scorePrecision(value - sum(edits.map(({ slot }) => values[slot])))])),
    };
  });
  const [one, two, three, four] = reports;
  catalogue.templates.push({ id: base.id, sourceKit, rarity: base.rarity, edits,
    pips: [one.pips, two.pips, three.pips, four.pips] });
  for (const imprint of bucket) catalogue.aliases[imprint.id] = base.id;
  variants.push({
    template: base.id, sourceKit, rarity: base.rarity, slots: edits.map(({ slot }) => slot),
    sources: bucket.map(({ id }) => ({ id, kits: chunksBySource.get(id) })),
    sourceShares: shares, pipBounds: options.map(slot => [slot[0].pips, slot.at(-1)!.pips]),
    fixedSlots: edits.flatMap(({ slot }, i) => options[i].length === 1 ? [slot] : []),
    levels: reports,
  });
}

const starterUpgrades = imprintLevels.map((level, index) => ({
  level,
  rarities: ['common', 'uncommon', 'rare'].map(rarity => {
    const candidates = variants.filter(entry => entry.rarity === rarity);
    const offers = candidates.map(entry => entry.levels[index]);
    return { rarity, total: offers.length,
      upgrades: offers.filter(offer => Object.values(offer.starterDeltas).some(delta => delta > 0)).length,
      outsideTolerance: offers.filter(offer => offer.outsideTolerance).length };
  }),
}));
const targetRows = imprintLevels.map((level, i) => ({
  level, slots: targets[i],
  pairs: { rare: scorePrecision(targets[i][0] + targets[i][1]), uncommon: scorePrecision(targets[i][2] + targets[i][3]),
    common: scorePrecision(targets[i][4] + targets[i][5]) },
}));

function rows<T>(entries: T[]) {
  return '[\n' + entries.map(entry => '    ' + JSON.stringify(entry)).join(',\n') + '\n  ]';
}

const output = [
  ['../src/starter-dice.json', JSON.stringify(starterDice, null, 2) + '\n'],
  ['../src/levelled-imprints.json',
    '{\n  "templates": ' + rows(catalogue.templates) + ',\n  "aliases": ' + JSON.stringify(catalogue.aliases, null, 2)
      .replaceAll('\n', '\n  ') + '\n}\n'],
  ['../catalogue/imprint-balance-report.json',
    '{\n  "sourceTiers": ' + rows(sourceTiers) + ',\n  "targets": ' + rows(targetRows)
      + ',\n  "starterUpgrades": ' + rows(starterUpgrades) + ',\n  "templates": ' + rows(variants) + '\n}\n'],
];
for (const [path, data] of output) {
  const target = new URL(path, import.meta.url);
  if (process.argv.includes('--check')) assert.equal(readFileSync(target, 'utf8').replaceAll('\r\n', '\n'), data, path);
  else writeFileSync(target, data, 'utf8');
}

console.log('Scored ' + sourceTiers.map(tier => tier.eligibleCount).join('/') + ' eligible source kits by tier.');
console.log(catalogue.templates.length + ' imprint templates, ' + catalogue.templates.length * imprintLevels.length + ' versions.');
for (const row of targetRows) {
  console.log('Level ' + row.level + ' targets (common/uncommon/rare): '
    + [row.pairs.common, row.pairs.uncommon, row.pairs.rare].map(value => value.toFixed(2)).join('/'));
}
const actOne = starterUpgrades[1];
console.log('Act I upgrades for at least one starter: ' + actOne.rarities.map(({ rarity, upgrades, total }) =>
  rarity + ' ' + upgrades + '/' + total).join(', '));
