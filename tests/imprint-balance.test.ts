import assert from 'node:assert/strict';
import test from 'node:test';
import report from '../catalogue/imprint-balance-report.json' with { type: 'json' };
import coverage from '../catalogue/imprint-coverage.json' with { type: 'json' };
import sourceData from '../src/imprints.json' with { type: 'json' };
import { IMPRINTS, f, imprintAliases, imprintById } from '../src/content.ts';
import { generateMap } from '../src/map.ts';
import { rng } from '../src/random.ts';
import { act, applyImprint, chooseEvent, imprintDraft, loadRun, newRun, travel } from '../src/run.ts';
import { imprintId, imprintLevels, type SourceImprint, type Tag } from '../src/types.ts';
import { faceValue, pipBounds } from '../scripts/imprint-value.ts';

const source = sourceData as SourceImprint[];
const byLevel = (legacyId: string, level: typeof imprintLevels[number]) => imprintById[imprintId(imprintAliases[legacyId], level)];
const shape = (imprint: SourceImprint) => imprint.edits.map(({slot,face:{pips,...face}}) => ({slot,face}));

test('the baseline scores complete eligible dice and retains their source tier statistics', () => {
  assert.deepEqual(report.sourceTiers.map(tier=>tier.eligibleCount),[15,31,23]);
  assert.deepEqual(report.sourceTiers.map(tier=>tier.kitCount),[32,48,48]);
  for (const tier of report.sourceTiers) {
    const kits = coverage.filter(kit=>kit.tier===tier.tier);
    assert.deepEqual(tier.eligibleKits,kits.filter(kit=>!kit.balanceExclusions.length).map(kit=>kit.hero));
    assert.deepEqual(tier.excludedKits.map(kit=>kit.hero),kits.filter(kit=>kit.balanceExclusions.length).map(kit=>kit.hero));
    assert.ok(Math.abs(tier.dieAverage-tier.slotAverages.reduce((sum,value)=>sum+value,0))<1e-5);
  }
  for (let slot=0;slot<6;slot++) {
    const values=report.targets.map(target=>target.slots[slot]);
    assert.ok(values.every((value,index)=>index===0||value>=values[index-1]));
    assert.ok(Math.abs(values[3]-2*values[2]+values[1])<1e-5);
  }
});

test('all raw imprints resolve to a deduplicated family with four monotone versions', () => {
  assert.equal(IMPRINTS.length,700);
  assert.equal(report.templates.length,175);
  assert.equal(Object.keys(imprintAliases).length,208);
  assert.equal(new Set(report.templates.map(template=>template.template)).size,175);
  assert.equal(new Set(report.templates.map(template=> {
    const imprint=imprintById[template.levels[0].id];
    return JSON.stringify([imprint.rarity,shape(imprint)]);
  })).size,175);
  for (const original of source) {
    let previous: number[]=[];
    for (const level of imprintLevels) {
      const variant = byLevel(original.id,level);
      assert.equal(variant.level,level);
      assert.equal(variant.rarity,original.rarity);
      assert.deepEqual(shape(variant),shape(original));
      const pips=variant.edits.map(edit=>edit.face.pips);
      assert.ok(pips.every((pip,index)=>Number.isInteger(pip)&&pip>=(previous[index]??0)));
      previous=pips;
    }
  }
  assert.equal(imprintAliases['imprint-veteran-rare'],imprintAliases['imprint-fighter-rare']);
  assert.equal(byLevel('imprint-tainted-rare',2).edits[0].face.kind,'blank');
  assert.ok(report.templates.some(template=>template.slots.length===1));
  for (const template of report.templates) {
    const [kit] = template.sources[0].kits;
    assert.equal(template.sourceKit,kit);
    for (const row of template.levels) {
      assert.equal(imprintById[row.id].sourceKit,kit);
      assert.equal(imprintById[row.id].name,kit+' · Lv. '+row.level);
      const slotBudgets=report.targets[row.level-1].slots;
      assert.ok(Math.abs(row.target-template.slots.reduce((total,slot)=>total+slotBudgets[slot],0))<1e-5);
    }
  }
});

test('fixed effects, conditional zeros, and interacting keywords have distinct pricing', () => {
  const stun=IMPRINTS.find(imprint=>imprint.edits.every(edit=>edit.face.kind==='stun'))!;
  assert.ok(stun);
  assert.equal(faceValue(f('stun')),faceValue(f('stun',6)));
  for (const level of imprintLevels) {
    assert.deepEqual(imprintById[imprintId(stun.templateId,level)].edits,stun.edits);
    assert.equal(byLevel('imprint-reflection-rare',level).edits[1].face.pips,0);
  }
  assert.ok(faceValue(f('hit',0,'charged'))>0);
  assert.equal(pipBounds(f('charge',0,'charged'),true)[0],0);
  assert.equal(pipBounds(f('charge',0),true)[0],1);
  assert.equal(faceValue(f('hit',2,'once','growth','cantrip','doubleUse')),faceValue(f('hit',2,'once')));
  const mixed=faceValue(f('hit',2,'cleave','selfBlock'));
  const independent=faceValue(f('hit',2,'cleave'))+faceValue(f('hit',2,'selfBlock'))-faceValue(f('hit',2));
  assert.equal(mixed,independent);
  assert.ok(faceValue(f('charge',2,'boned'))<faceValue(f('charge',2)));
  assert.throws(()=>faceValue(f('hit',2,'unsupported' as Tag)),/Missing keyword/);
});

test('battle, elite, merchant and Etcher drafts all use their current act level', () => {
  for (let chapter=0;chapter<3;chapter++) {
    const verify = (offers: string[]) => {
      assert.equal(offers.length,3);
      assert.equal(new Set(offers).size,3);
      assert.ok(offers.every(id=>imprintById[id].level===chapter+2));
    };
    for (const rank of ['normal','elite','shop','event'] as const) {
      const run=newRun('draft-channels');
      run.act=chapter;
      run.map=generateMap(run.seed,chapter);
      const room=run.map.rooms.find(room=>room.type===rank)!;
      run.map.starts=[room.id];
      if (rank==='event') room.content=1;
      assert.ok(travel(run,room.id));
      if (rank==='normal'||rank==='elite') {
        const battle=run.fight!;
        battle.foes.slice(1).forEach(enemy=>{ enemy.hp=0; });
        Object.assign(battle.foes[0],{hp:1,guard:0,traits:[],backRow:false});
        battle.stage='act';
        battle.rolled[0]=0;
        assert.ok(act(run,{source:0,target:0}));
        verify(run.reward!.imprints);
        assert.equal(!!run.reward!.item,rank==='elite');
      } else if (rank==='shop') {
        verify(run.shop!.imprints);
      } else {
        run.gold=10;
        assert.ok(chooseEvent(run,true));
        verify(run.reward!.imprints);
      }
    }
    verify(imprintDraft(rng('draw-level'),false,chapter));
  }
});


test('legacy offers migrate in place, keep rarity through merged duplicates, and preserve purchases', () => {
  const run=newRun('migrate-levels');
  run.act=2;
  run.map=generateMap(run.seed,run.act);
  run.phase='shop';
  run.heroes[0].faces[4]=f('hit',8);
  run.heroes[0].upgrades[4]=1;
  const original=source.find(imprint=>imprint.id!==imprintAliases[imprint.id])!;
  const levelled=byLevel(original.id,4);
  const preserved=IMPRINTS.find(imprint=>imprint.level===4&&imprint.templateId!==levelled.templateId)!;
  run.shop={items:[],imprints:[original.id,imprintId(levelled.templateId,2),preserved.id],treated:true};
  const snapshot=JSON.stringify(run);
  const next=loadRun(snapshot)!;
  const offers=next.shop!.imprints;
  assert.equal(offers[0],levelled.id);
  assert.equal(offers[2],preserved.id);
  assert.equal(imprintById[offers[1]].rarity,levelled.rarity);
  assert.equal(new Set(offers).size,3);
  assert.ok(offers.every(id=>imprintById[id].level===4));
  assert.deepEqual(next.heroes,run.heroes);
  assert.deepEqual(next,loadRun(snapshot));
  assert.deepEqual(next,loadRun(JSON.stringify(next)));
  next.gold=100;
  assert.ok(applyImprint(next,offers[0],0));
  assert.deepEqual(loadRun(JSON.stringify(next))!.shop!.imprints,offers.slice(1));
});
