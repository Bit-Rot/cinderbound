import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import starterLineup from '../catalogue/starter-lineup.json' with { type: 'json' };
import exactSource from '../src/imprints.json' with { type: 'json' };
import { IMPRINTS, ITEMS, f, imprintAliases, imprintById, itemById } from '../src/content.ts';
import { diceFaces, health } from '../src/equipment.ts';
import { availableFace, combatDie, combatEnemyDie, enemyPhase, enemyTargets, forecastEnemyTurn, legalTargets, planned } from '../src/fight.ts';
import { bones, enemyRoster, encounter } from '../src/enemies.ts';
import { tagName } from '../src/labels.ts';
import { generateMap } from '../src/map.ts';
import { rng } from '../src/random.ts';
import {
  act, applyImprint, buy, camp, commit, fightContext, holdDie, imprintDraft, imprintPreview, loadRun,
  moveGear, newRun, rollDice, setActions, travel, treat, undo,
} from '../src/run.ts';
import { imprintId, kinds, tags } from '../src/types.ts';
import type { EnemyFace, Face, Rarity, SourceImprint, Tag } from '../src/types.ts';

const sourceImprints = exactSource as SourceImprint[];
const sourceImprintById = Object.fromEntries(sourceImprints.map(imprint => [imprint.id, imprint]));

test('all authored catalogue entries are audited and supported by the live schema', () => {
  const rows=readFileSync(new URL('../catalogue-audit.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1);
  const ids=new Set([...sourceImprints,...ITEMS].map(item=>item.id));
  assert.equal(ids.size,sourceImprints.length+ITEMS.length);
  assert.ok(ITEMS.length<428);
  assert.ok(sourceImprints.length>128);
  assert.equal(rows.filter(row=>row.startsWith('Items.md,')).length,470);
  for(const id of ids) assert.equal(rows.filter(row=>row.includes(','+id+',adapted,')).length,1);
  assert.equal(new Set(sourceImprints.map(imprint=>JSON.stringify(imprint.edits))).size,sourceImprints.length);
  const slots=(indices:number[])=>indices.forEach(slot=>assert.ok(Number.isInteger(slot)&&slot>=0&&slot<6));
  const validateFace=(face:Face)=>{
    assert.ok(kinds.includes(face.kind));
    assert.ok(Number.isInteger(face.pips)&&face.pips>=0&&face.pips<=9);
    for (const tag of face.tags??[]) assert.ok(tags.includes(tag));
  };
  for(const imprint of IMPRINTS){
    assert.ok(imprint.edits.length>=1&&imprint.edits.length<=2);
    const used=imprint.edits.map(edit=>edit.slot);
    assert.equal(new Set(used).size,used.length);
    slots(used);
    for(const {face} of imprint.edits) {
      validateFace(face);
      for (const tag of [...(face.grants ?? []),...(face.effects ?? [])]) assert.ok(tags.includes(tag));
      if (face.kind==='grant') assert.ok(face.grants?.length,imprint.name);
      if (face.kind==='keyword') assert.ok(face.effects?.length && face.target,imprint.name);
    }
  }
  const run=newRun('validation');
  for(const item of ITEMS) {
    run.heroes[0].equipment=[item.id,null,null];
    const live=diceFaces(run.heroes)[0];
    assert.equal(live.length,6);
    live.forEach(validateFace);
    for(const effect of item.effects) {
      switch(effect.op){
        case 'face':
          slots(effect.slots??[]);
          if(effect.kind) assert.ok(kinds.includes(effect.kind));
          if(effect.tag) assert.ok(tags.includes(effect.tag));
          if(effect.remove && effect.remove!=='all') assert.ok(tags.includes(effect.remove));
          break;
        case 'copy': case 'pipShift':slots([effect.from,effect.to]);break;
        case 'swap':slots(effect.slots);assert.ok(effect.slots.length>=2);break;
        case 'spell':
          validateFace(effect.spell.face);
          if(effect.spell.alt)validateFace(effect.spell.alt);
          assert.ok(effect.spell.cost>=1&&effect.spell.cost<=3);break;
        case 'trigger':validateFace(effect.face);assert.notEqual(effect.when,'heal');break;
        case 'borrow':case 'hp':break;
        default:assert.fail('Unsupported equipment operation');
      }
    }
  }
});

test('16-room maps give a full elite route and a full bypass in each act',()=>{
  for(let seed=0;seed<100;seed++)for(let actIndex=0;actIndex<3;actIndex++){
    const map=generateMap('validation-'+seed,actIndex);
    assert.deepEqual(map,generateMap('validation-'+seed,actIndex));
    const eliteLane=map.rooms.find(room=>room.type==='elite')!.lane;
    const routes=[eliteLane,(eliteLane+1)%3];
    for(const lane of routes){
      let id=map.starts[lane], floors=0, elite=0;
      while(id){
        const room=map.rooms.find(room=>room.id===id)!;
        assert.equal(room.floor,++floors);
        if(room.type==='elite')elite++;
        if(room.floor===15)assert.equal(room.type,'camp');
        id=room.next[0];
      }
      assert.equal(floors,16);
      assert.equal(elite,lane===eliteLane?3:0);
    }
  }
});

test('elite and regular offer probabilities use the same catalogue',()=>{
  for(const [elite,want] of [[false,[.65,.27,.08]],[true,[.6,.3,.1]]] as const){
    const draw=rng('offers'+elite);
    const counts={common:0,uncommon:0,rare:0};
    for(let i=0;i<10000;i++){
      const offers=imprintDraft(draw,elite,0);
      assert.equal(new Set(offers).size,3);
      for(const id of offers)counts[imprintById[id].rarity]++;
    }
    Object.values(counts).forEach((count,i)=>assert.ok(Math.abs(count/30000-want[i])<.013));
  }
});

test('overlap clears only the affected upgrades and places the full imprint',()=>{
  const run=newRun('imprint');
  const pattern=IMPRINTS.find(entry=>entry.level===2&&entry.edits.length===2)!;
  run.phase='reward';
  run.reward={imprints:[pattern.id],item:null};
  const hero=run.heroes[0];
  hero.upgrades.fill(1);
  const draft=imprintPreview(hero,pattern.id)!;
  assert.notDeepEqual(hero,draft);
  assert.ok(applyImprint(run,pattern.id,0));
  assert.equal(run.phase,'map');
  assert.deepEqual(run.heroes[0],draft);
  hero.faces.forEach((face,slot)=>{
    const override=pattern.edits.find(entry=>entry.slot===slot);
    assert.deepEqual(draft.faces[slot],override?.face??face);
    assert.equal(draft.upgrades[slot],override?0:1);
  });
});

test('equipment order, removal, and transfer preserve underlying faces and wounds',()=>{
  const run=newRun('gear');
  run.heroes[0].wounds=4;
  const copy=ITEMS.find(item=>item.effects.length===1&&item.effects[0].op==='copy'&&!item.effects[0].neighbor)!;
  const transform=copy.effects[0];
  assert.ok(transform.op==='copy');
  const high=ITEMS.find(item=>item.effects.some(effect=>effect.op==='hp'))!;
  const hero=run.heroes[0];
  hero.faces[transform.from]=f('hit',4);
  hero.faces[transform.to]=f('block',2);
  run.inventory.push(copy.id,high.id);
  assert.ok(moveGear(run,{bag:0},{hero:0,slot:0}));
  assert.ok(moveGear(run,{bag:0},{hero:0,slot:1}));
  assert.equal(diceFaces(run.heroes)[0][transform.to].kind,'hit');
  assert.equal(hero.faces[transform.to].kind,'block');
  assert.ok(moveGear(run,{hero:0,slot:0},{hero:1,slot:0}));
  assert.equal(diceFaces(run.heroes)[0][transform.to].kind,'block');
  assert.ok(moveGear(run,{hero:0,slot:1},null));
  assert.equal(health(run.heroes,0),hero.max-4);
  assert.equal(hero.wounds,4);
});

test('rolled dice, targeted moves, spells and undo survive a reload',()=>{
  const run=newRun('reload');
  travel(run,run.map.starts[0]);
  rollDice(run);
  holdDie(run,0);
  const retained=run.fight!.rolled[0];
  rollDice(run);
  assert.equal(run.fight!.rolled[0],retained);
  setActions(run);
  const fight=run.fight!;
  fight.rolled[0]=0;
  fight.charge=2;
  assert.ok(act(run,{source:0,target:0}));
  assert.ok(act(run,{source:4,target:0,spell:'starter',alt:true}));
  const restored=loadRun(JSON.stringify(run))!;
  assert.deepEqual(restored,run);
  const ctx=fightContext(restored);
  const draft=planned(restored.fight!,ctx);
  assert.equal(draft.charge,0);
  assert.ok(draft.team[0].guard>=2);
  assert.ok(undo(restored));
  assert.equal(restored.fight!.rolled[0],0);
  assert.deepEqual(restored.fight!.queue,[{source:0,target:0}]);
  assert.equal(planned(restored.fight!,ctx).charge,2);
});

test('forecast matches a committed turn and starter block never restores HP',()=>{
  const run=newRun('forecast');
  run.heroes[3].wounds=6;
  travel(run,run.map.starts[0]);
  rollDice(run);
  setActions(run);
  const fight=run.fight!;
  fight.rolled[3]=4;
  assert.ok(availableFace(fight,fightContext(run),3));
  fight.team[3].hp--;
  assert.ok(act(run,{source:3,target:3}));
  assert.equal(planned(fight,fightContext(run)).team[3].hp,fight.entry[3]-1);
  assert.equal(planned(fight,fightContext(run)).team[3].guard,run.heroes[3].faces[4].pips);
  const prediction=enemyPhase(fight,fightContext(run));
  assert.ok(commit(run));
  assert.deepEqual(run.fight?.team.map(hero=>hero.hp),prediction.team.map(hero=>hero.hp));
});

test('elite gear is awarded once and shop purchases or treatment are limited',()=>{
  const run=newRun('elite-reward');
  const elite=run.map.rooms.find(room=>room.type==='elite')!;
  run.room=run.map.rooms.find(room=>room.next.includes(elite.id))!.id;
  assert.ok(travel(run,elite.id));
  rollDice(run);setActions(run);
  run.fight!.foes.forEach(foe=>foe.hp=0);
  assert.ok(commit(run));
  assert.equal(run.gold,30);
  assert.equal(run.reward?.imprints.length,3);
  assert.ok(itemById[run.reward!.item!]);
  assert.deepEqual(run.inventory,[run.reward!.item]);
  assert.ok(!commit(run));
  run.gold=100;
  run.phase='shop';
  run.shop={items:[ITEMS[0].id],imprints:[],treated:false};
  run.heroes[0].wounds=5;
  assert.ok(buy(run,ITEMS[0].id));
  assert.ok(!buy(run,ITEMS[0].id));
  assert.ok(treat(run,0));
  assert.ok(!treat(run,0));
  assert.equal(run.gold,25);
  run.phase='camp';
  assert.ok(camp(run));
  assert.equal(run.heroes[0].wounds,0);
});

type SourceSlot = {
  slot:number; position:string; rarity:Rarity; decision:string; authored:boolean; template:string|null;
  imprint?:string; sourcePips:number|null; action:string; targeting:string; sourceKeywords:string[]; grants:string[];
};
const coverage = JSON.parse(readFileSync(new URL('../catalogue/imprint-coverage.json',import.meta.url),'utf8')) as
  {hero:string; tier:number; balanceExclusions:unknown[]; sourceFile:string; sourceLine:number; slots:SourceSlot[]}[];
const sourceToKind = {
  damage:'hit',shield:'block',mana:'charge',blank:'blank',recharge:'refresh',redirect:'taunt',
  kill:'kill',reroll:'reroll',dodge:'dodge',undying:'undying',stun:'stun',grant:'grant',keyword:'keyword',
} as const;
const faceFor = (hero:string,slot:number) => {
  const id=coverage.find(entry=>entry.hero===hero)!.slots[slot].imprint!;
  return sourceImprintById[id].edits.find(edit=>edit.slot===slot)!.face;
};

test('the raw imprint catalogue exactly matches independently checked source slots',()=>{
  const archive = JSON.parse(readFileSync(new URL('../catalogue/retired-imprint-chunks.json',import.meta.url),'utf8')) as
    {hero:string;rarity:Rarity;reason:string;blockers:Record<string,string[]>;slots:SourceSlot[]}[];
  const names = new Set<string>();
  const referenced = new Map<string,Set<number>>();
  const pairBands = [[0,1,'rare'],[2,3,'uncommon'],[4,5,'common']] as const;
  const canonical = (tags:Tag[]=[])=>tags.map(tag=>tagName[tag].toLowerCase().replaceAll(' ','')).sort();
  for (const {hero,slots,sourceFile,sourceLine} of coverage) {
    assert.ok(!names.has(hero));
    names.add(hero);
    assert.match(sourceFile,/^HeroTypeBlob/);
    assert.ok(sourceLine>0);
    assert.deepEqual(slots.map(slot=>slot.slot),[0,1,2,3,4,5]);
    for (const [a,b,rarity] of pairBands) {
      const pair = [slots[a],slots[b]];
      for (const slot of pair) assert.equal(slot.rarity,rarity);
      const ids = new Set(pair.flatMap(slot=>slot.imprint ? [slot.imprint] : []));
      assert.ok(ids.size<=1);
      if (!ids.size) {
        const retired = archive.find(row=>row.hero===hero && row.rarity===rarity);
        assert.ok(retired,hero);
        assert.deepEqual(retired.slots,pair);
        if (retired.reason==='excluded') assert.ok(Object.keys(retired.blockers).length);
      }
      for (const slot of pair) {
        if (!slot.imprint) {
          assert.ok(!ids.size || !slot.authored || slot.template==='blankUnset');
          continue;
        }
        assert.ok(slot.authored && slot.template && slot.template!=='blankUnset');
        const imprint=sourceImprintById[slot.imprint];
        assert.equal(imprint.rarity,rarity);
        const face=imprint.edits.find(edit=>edit.slot===slot.slot)!.face;
        assert.equal(face.kind,sourceToKind[slot.action as keyof typeof sourceToKind],hero);
        assert.equal(face.pips,slot.sourcePips ?? 0,hero+' '+slot.position);
        const isGroup=slot.targeting==='everyone'||slot.targeting.startsWith('all ');
        assert.equal(!!face.tags?.includes('group'),isGroup,hero);
        assert.equal(!!face.tags?.includes('everyone'),slot.targeting==='everyone',hero);
        const actual=face.kind==='keyword' ? face.effects : face.tags?.filter(tag=>tag!=='group'&&tag!=='everyone');
        const expected=slot.sourceKeywords.map(key=>key.toLowerCase()).sort();
        assert.deepEqual(canonical(actual),expected,hero+' '+slot.position);
        assert.deepEqual(canonical(face.grants),slot.grants.map(key=>key.toLowerCase()).sort(),hero);
        if (face.kind==='keyword') assert.equal(face.target,slot.targeting,hero);
        const seen=referenced.get(imprint.id) ?? new Set();
        seen.add(slot.slot);
        referenced.set(imprint.id,seen);
      }
    }
  }
  assert.equal(names.size,128);
  assert.equal(referenced.size,sourceImprints.length);
  for (const imprint of sourceImprints) assert.deepEqual([...referenced.get(imprint.id)!].sort(),imprint.edits.map(edit=>edit.slot));
  assert.deepEqual(archive.find(row=>row.hero==='Coffin'&&row.rarity==='common')?.blockers,{right:['Pain'],rightmost:['Pain']});
  assert.equal(archive.find(row=>row.hero==='Hoarder'&&row.rarity==='rare')?.slots[1].decision,'excluded');
  assert.equal(archive.find(row=>row.hero==='Statue'&&row.rarity==='common')?.reason,'blank-only');
  assert.equal(archive.find(row=>row.hero==='Mimic'&&row.rarity==='rare')?.reason,'unset or padding');
  assert.deepEqual(faceFor('Tainted',0),f('blank',0,'stasis'));
  assert.deepEqual(faceFor('Weaver',5),f('blank'));
});

test('each encounter uses six provenance-backed faces and seeded rolls survive reload',()=>{
  const units=new Set<string>();
  for(let index=0;index<120;index++)for(let act=0;act<3;act++) {
    const map=generateMap('coverage-'+index,act);
    assert.deepEqual(generateMap('coverage-'+index,act),map);
    const combat=map.rooms.filter(room=>['normal','elite','boss'].includes(room.type));
    assert.equal(new Set(combat.map(room=>room.encounterId!.split('/').sort().join('/'))).size,combat.length);
    for (const room of combat) {
      const foes=encounter(act,room.type as 'normal'|'elite'|'boss',room.content,room.floor,room.encounterId);
      assert.ok(foes.length>0 && foes.length<=4);
      for (const foe of foes) {
        units.add(foe.id);
        const copies=foes.filter(other=>other.id===foe.id).length;
        assert.ok(copies>=foe.minPerFight && copies<=foe.maxPerFight);
      }
    }
  }
  assert.deepEqual([...units].sort(),enemyRoster.map(foe=>foe.id).sort());
  for (const foe of enemyRoster) {
    assert.equal(foe.dice.length,6);
    for (const face of foe.dice) {
      assert.equal(face.source.monster,foe.source.monster);
      assert.equal(face.source.pips,face.pips);
      assert.ok(face.source.line && face.source.file && face.source.template);
    }
  }
  const run=newRun('enemy-seed');
  travel(run,run.map.starts[0]);
  const state=run.fight!;
  const snapshot=state.foes.map(enemy=>[enemy.rolled,enemy.targets]);
  assert.ok(state.foes.every(enemy=>enemy.rolled>=0&&enemy.rolled<6));
  rollDice(run);
  rollDice(run);
  assert.deepEqual(loadRun(JSON.stringify(run))?.fight?.foes.map(enemy=>[enemy.rolled,enemy.targets]),snapshot);
  assert.equal(loadRun(JSON.stringify({...run,version:1})),null);
});

test('enemy targeting supports weakest, strongest, adjacent, party and blank',()=>{
  const run=newRun('enemy-targets');
  travel(run,run.map.starts[0]);
  const team=run.fight!.team;
  const face=run.fight!.foes[0].dice[0];
  const targets=(tags:EnemyFace['tags'],at=0)=>enemyTargets({...face,tags},team,()=>at);
  [5,2,9,6,4].forEach((hp,index)=>team[index].hp=hp);
  assert.deepEqual(targets(['light']),[1]);
  assert.deepEqual(targets(['heavy']),[2]);
  assert.deepEqual(targets(['cleave'],2),[2,1,3]);
  team[1].hp=0;
  assert.deepEqual(targets(['cleave'],1),[2,0,3]);
  assert.deepEqual(targets(['group']),[0,2,3,4]);
  assert.deepEqual(enemyTargets({...face,kind:'blank'},team,()=>0),[]);
});

test('enemy forecast tracks redirection, status stacks, stagger and poison knockouts',()=>{
  const run=newRun('enemy-status');
  travel(run,run.map.starts[0]);
  const battle=run.fight!;
  const enemy=battle.foes[0];
  const ctx=fightContext(run);
  enemy.targets=[0];
  enemy.dice=[...enemy.dice];
  enemy.dice[enemy.rolled]={...enemy.dice[enemy.rolled],pips:2,tags:['poison','weak','selfBlock']};
  battle.team[1].guard=2;
  battle.team[1].redirect=true;
  const result=forecastEnemyTurn(battle,ctx);
  assert.deepEqual(result.intents[0].targets,[1]);
  assert.ok(result.intents[0].redirected);
  assert.equal(result.outcome.team[0].hp,battle.team[0].hp);
  assert.equal(result.outcome.team[1].hp,battle.team[1].hp-2);
  assert.equal(result.outcome.team[1].poison,2);
  assert.equal(result.outcome.team[1].weak,2);
  assert.equal(result.outcome.foes[0].guard,2);
  assert.ok(battle.team[1].redirect);
  enemy.skipped=true;
  assert.equal(forecastEnemyTurn(battle,ctx).intents[0].state,'staggered');
  enemy.poison=enemy.hp;
  assert.equal(forecastEnemyTurn(battle,ctx).outcome.foes[0].hp,0);
});

test('the last reroll goes straight to assigning dice',()=>{
  const run=newRun('last-reroll');
  travel(run,run.map.starts[0]);
  const fight=run.fight!;
  assert.ok(rollDice(run));
  assert.equal(fight.rerolls,2);
  assert.ok(rollDice(run));
  assert.equal(fight.stage,'roll');
  assert.ok(rollDice(run));
  assert.equal(fight.rerolls,0);
  assert.equal(fight.stage,'act');
  assert.ok(!rollDice(run));
  assert.ok(!undo(run));
});

test('lethal moves resolve the room immediately without a pending enemy turn',()=>{
  const run=newRun('finisher');
  travel(run,run.map.starts[0]);
  run.heroes[0].faces[0]=f('block',3,'reckless');
  run.heroes[1].faces[1]=f('hit',3);
  rollDice(run);
  setActions(run);
  const fight=run.fight!;
  fight.foes[0].hp=3;
  fight.foes[0].targets=[0];
  fight.rolled[0]=0;
  fight.rolled[1]=1;
  assert.ok(act(run,{source:0,target:0}));
  assert.equal(run.phase,'fight');
  assert.ok(act(run,{source:1,target:0}));
  assert.equal(run.phase,'reward');
  assert.equal(run.fight,null);
  assert.equal(run.heroes[0].wounds,0);
  assert.equal(run.gold,15);
  assert.ok(!commit(run));
});

test('a lethal automatic roll ends the fight before later dice resolve',()=>{
  const run=newRun('cantrip-finisher');
  run.heroes[0].faces.fill(f('hit',3,'cantrip'));
  travel(run,run.map.starts[0]);
  const fight=run.fight!;
  fight.foes[0].hp=3;
  assert.ok(rollDice(run));
  assert.equal(run.phase,'reward');
  assert.notEqual(fight.rolled[0],-1);
  assert.equal(fight.rolled[1],-1);
});

test('exhausted die slots preview as blank, undo cleanly, and stay blank in later turns and saves',()=>{
  const run=newRun('exhaust-face');
  run.heroes[0].faces[0]=f('hit',1,'once');
  travel(run,run.map.starts[0]);
  rollDice(run);
  setActions(run);
  const fight=run.fight!;
  const ctx=fightContext(run);
  fight.rolled[0]=0;
  assert.ok(act(run,{source:0,target:0}));
  assert.equal(combatDie(planned(fight,ctx),ctx,0)[0].kind,'blank');
  assert.ok(undo(run));
  assert.equal(combatDie(planned(fight,ctx),ctx,0)[0].kind,'hit');
  assert.ok(act(run,{source:0,target:0}));
  assert.ok(commit(run));
  const restored=loadRun(JSON.stringify(run))!;
  assert.equal(combatDie(restored.fight!,ctx,0)[0].kind,'blank');
  assert.equal(restored.heroes[0].faces[0].kind,'hit');
});

test('automatic exhaust faces become blank in the same roll phase',()=>{
  const run=newRun('exhaust-auto');
  run.heroes[0].faces.fill(f('hit',1,'cantrip','once'));
  travel(run,run.map.starts[0]);
  assert.ok(rollDice(run));
  const fight=run.fight!;
  const faces=combatDie(fight,fightContext(run),0);
  assert.equal(faces[fight.rolled[0]].kind,'blank');
  assert.equal(faces.filter(face=>face.kind==='blank').length,1);
});

test('Cantrip fires on every roll and leaves the die available to play manually',()=>{
  const run=newRun('repeat-cantrip');
  run.heroes[0].faces.fill(f('hit',2,'cantrip'));
  travel(run,run.map.starts[0]);
  const fight=run.fight!;
  fight.foes[0].hp=20;
  for (const remaining of [2,1,0]) {
    assert.ok(rollDice(run));
    assert.equal(fight.rerolls,remaining);
    assert.equal(fight.foes[0].hp,14+remaining*2);
    assert.equal(fight.used[0],0);
  }
  assert.ok(availableFace(fight,fightContext(run),0));
  assert.ok(act(run,{source:0,target:0}));
  assert.equal(planned(fight,fightContext(run)).foes[0].hp,12);
});

function keywordFight(...faces:Face[]) {
  const run=newRun('keyword-fixture');
  faces.forEach((face,source)=>{ run.heroes[source].faces[0]=face; });
  travel(run,run.map.starts[0]);
  rollDice(run);
  setActions(run);
  const fight=run.fight!;
  fight.rolled.fill(0);
  fight.foes[0].hp=fight.foes[0].max=70;
  return {run,fight,ctx:fightContext(run)};
}

test('Reroll Cantrip replenishes the current roll phase, even on the last reroll',()=>{
  const run=newRun('reroll-cantrip');
  run.heroes[0].faces.fill(f('reroll',1,'cantrip'));
  travel(run,run.map.starts[0]);
  const fight=run.fight!;
  assert.ok(rollDice(run));
  assert.equal(fight.rerolls,3);
  fight.rerolls=1;
  assert.ok(rollDice(run));
  assert.equal(fight.rerolls,1);
  assert.equal(fight.stage,'roll');
  assert.ok(setActions(run));
  assert.equal(availableFace(fight,fightContext(run),0),undefined);
});

test('Steel uses all current Block while Armoured doubles the base pips',()=>{
  const {run,fight,ctx}=keywordFight(f('hit',3,'armored'),f('hit',3,'armoured'));
  fight.team[0].guard=15;
  fight.team[1].guard=1;
  assert.ok(act(run,{source:0,target:0}));
  assert.equal(planned(fight,ctx).foes[0].hp,52);
  assert.ok(act(run,{source:1,target:0}));
  assert.equal(planned(fight,ctx).foes[0].hp,46);
});

test('Growth and Decay change the used slot and Double Use grants exactly two actions',()=>{
  const {run,fight,ctx}=keywordFight(f('hit',2,'growth','doubleUse'),f('hit',2,'decay'));
  fight.foes[0].targets=[];
  assert.ok(act(run,{source:0,target:0}));
  assert.ok(act(run,{source:0,target:0}));
  assert.ok(!act(run,{source:0,target:0}));
  assert.ok(act(run,{source:1,target:0}));
  assert.equal(planned(fight,ctx).foes[0].hp,63);
  assert.equal(combatDie(planned(fight,ctx),ctx,0)[0].pips,4);
  assert.ok(commit(run));
  assert.equal(combatDie(run.fight!,ctx,0)[0].pips,4);
  assert.equal(combatDie(run.fight!,ctx,1)[0].pips,1);
});

test('Echo, Copycat and Focus use the last die without counting spells',()=>{
  const {run,fight,ctx}=keywordFight(f('hit',4,'selfBlock'),f('hit',1,'copyPips','copycat'),f('hit',3,'focus'));
  fight.charge=2;
  assert.ok(act(run,{source:0,target:0}));
  assert.ok(act(run,{source:4,target:0,spell:'starter'}));
  assert.ok(act(run,{source:1,target:0}));
  assert.ok(act(run,{source:2,target:0}));
  const draft=planned(fight,ctx);
  assert.equal(draft.foes[0].hp,54);
  assert.equal(draft.team[0].guard,4);
  assert.equal(draft.team[1].guard,4);
});

test('Ranged can select the back row and Cleave can hit it indirectly',()=>{
  const {run,fight,ctx}=keywordFight(f('hit',3,'cleave'),f('hit',4,'ranged'));
  fight.foes.push({...structuredClone(fight.foes[0]),backRow:true});
  assert.deepEqual(legalTargets(fight,availableFace(fight,ctx,0)!,0),[0]);
  assert.deepEqual(legalTargets(fight,availableFace(fight,ctx,1)!,1),[0,1]);
  assert.ok(act(run,{source:0,target:0}));
  assert.equal(planned(fight,ctx).foes[1].hp,67);
});

test('Vulnerable lasts for all hits and Poison and Weaken apply all resolved pips',()=>{
  const {run,fight,ctx}=keywordFight(f('hit',4,'poison','mark','weak'),f('hit',3,'doubleUse'));
  assert.ok(act(run,{source:0,target:0}));
  assert.ok(act(run,{source:1,target:0}));
  assert.ok(act(run,{source:1,target:0}));
  const draft=planned(fight,ctx);
  assert.equal(draft.foes[0].hp,52);
  assert.equal(draft.foes[0].poison,4);
  assert.equal(draft.foes[0].weak,4);
  assert.ok(commit(run));
  assert.equal(run.fight?.foes[0].hp,48);
  assert.equal(run.fight?.foes[0].poison,4);
  assert.equal(run.fight?.foes[0].mark,0);
  assert.equal(run.fight?.foes[0].weak,0);
});

test('Inflict Single Use blanks the used enemy slot and Inflict Exert blanks the next enemy roll',()=>{
  const {run,fight}=keywordFight(f('hit',1,'inflictSingleUse'),f('hit',1,'inflictExert'));
  const used=fight.foes[0].rolled;
  assert.ok(act(run,{source:0,target:0}));
  assert.ok(act(run,{source:1,target:0}));
  assert.ok(commit(run));
  assert.ok(combatEnemyDie(run.fight!,0).every(face=>face.kind==='blank'));
  assert.ok(rollDice(run));
  assert.ok(setActions(run));
  assert.ok(commit(run));
  const faces=combatEnemyDie(run.fight!,0);
  assert.equal(faces[used].kind,'blank');
  assert.ok(faces.some(face=>face.kind!=='blank'));
});

test('unspent charge carries over and delayed charge respects the shared cap',()=>{
  const run=newRun('charge-bank');
  travel(run,run.map.starts[0]);
  rollDice(run);
  setActions(run);
  run.fight!.charge=2;
  assert.ok(commit(run));
  assert.equal(run.fight?.charge,2);
  rollDice(run);
  setActions(run);
  run.fight!.reserved=2;
  assert.ok(commit(run));
  assert.equal(run.fight?.charge,3);
});

test('existing saves resume after a final reroll or a queued finisher',()=>{
  const run=newRun('legacy-turn');
  run.heroes[0].faces[0]=f('hit',4);
  travel(run,run.map.starts[0]);
  rollDice(run);
  const fight=run.fight!;
  fight.rerolls=0;
  assert.equal(loadRun(JSON.stringify(run))?.fight?.stage,'act');
  fight.stage='act';
  fight.rolled[0]=0;
  fight.foes[0].hp=4;
  fight.queue=[{source:0,target:0}];
  const loaded=loadRun(JSON.stringify(run));
  assert.equal(loaded?.phase,'reward');
  assert.equal(loaded?.gold,15);
});

test('starter dice match six verified level-one source slots without Weak or Vulnerable',()=>{
  const run=newRun('starter-kits');
  assert.equal(run.heroes.length,starterLineup.length);
  for (const [index, starter] of starterLineup.entries()) {
    const kit=coverage.find(hero=>hero.hero===starter.sourceKit)!;
    const hero=run.heroes[index];
    assert.equal(hero.name,starter.sourceKit);
    assert.equal(kit.tier,1);
    assert.deepEqual(kit.balanceExclusions,[]);
    assert.equal(hero.faces.length,6);
    assert.deepEqual(hero.faces,kit.slots.map(slot=>slot.imprint ? faceFor(kit.hero,slot.slot) : f('blank')));
    for (const face of hero.faces) {
      assert.ok(face.pips<=3);
      assert.ok([face.kind,...(face.tags??[]),...(face.grants??[]),...(face.effects??[])]
        .every(effect=>effect!=='weak'&&effect!=='mark'));
    }
  }
  run.heroes[0].name='Iona';
  run.heroes[0].faces[0]=f('hit',4);
  const resumed=loadRun(JSON.stringify(run))!.heroes[0];
  assert.equal(resumed.name,'Fighter');
  assert.equal(resumed.faces[0].pips,4);
  assert.equal(newRun('fresh-kits').heroes[0].faces[0].pips,2);
});

test('authored zero pips survive application and loading and use their conditional values',()=>{
  const weaver=faceFor('Weaver',0);
  const sparky=faceFor('Sparky',2);
  const reflection=faceFor('Reflection',1);
  assert.deepEqual(weaver,f('charge',0,'charged'));
  assert.deepEqual(sparky,f('hit',0,'charged','once'));
  assert.deepEqual(reflection,f('hit',0,'copyPips','once'));
  const reward=newRun('echo-draft');
  const oldId=coverage.find(h=>h.hero==='Reflection')!.slots[1].imprint!;
  const id=imprintId(imprintAliases[oldId],2);
  reward.phase='reward';
  reward.reward={imprints:[id],item:null};
  assert.ok(applyImprint(reward,id,0));
  assert.deepEqual(loadRun(JSON.stringify(reward))?.heroes[0].faces[1],reflection);
  const {run,fight,ctx}=keywordFight(weaver,sparky,reflection);
  assert.ok(act(run,{source:0,target:0}));
  assert.equal(planned(fight,ctx).charge,0);
  fight.charge=2;
  assert.equal(planned(fight,ctx).charge,4);
  assert.ok(act(run,{source:1,target:0}));
  assert.ok(act(run,{source:2,target:0}));
  assert.equal(planned(fight,ctx).foes[0].hp,62);
});

test('Alien applies only the stated keyword effects and grants do not leak into Copycat',()=>{
  const {run,fight,ctx}=keywordFight(faceFor('Alien',0),faceFor('Alien',1),faceFor('Alien',2),
    {kind:'grant',pips:0,grants:['selfBlock']},f('hit',2,'copycat'));
  assert.ok(act(run,{source:0,target:0}));
  assert.equal(planned(fight,ctx).foes[0].hp,70);
  assert.equal(planned(fight,ctx).foes[0].poison,2);
  assert.ok(act(run,{source:1,target:0}));
  assert.ok(act(run,{source:2,target:1}));
  assert.ok(act(run,{source:3,target:1}));
  assert.ok(act(run,{source:4,target:0}));
  const draft=planned(fight,ctx);
  assert.equal(draft.foes[0].hp,65);
  assert.equal(draft.team[1].guard,3);
  assert.equal(draft.team[4].guard,0);
  assert.deepEqual(draft.team[1].granted,['selfBlock']);
});

test('Boned triggers on rolls and manual uses, previews overflow, and survives reload and undo',()=>{
  const entry=faceFor('Meddler',4);
  assert.deepEqual(entry,f('charge',1,'boned','cantrip'));
  const run=newRun('boned-roll');
  run.heroes[0].faces.fill(entry);
  travel(run,run.map.starts[0]);
  const fight=run.fight!;
  fight.foes[0].hp=99;
  for(const _ of [0,1,2]) assert.ok(rollDice(run));
  assert.equal(fight.charge,3);
  assert.equal(fight.foes.filter(foe=>foe.summoned).length,3);
  assert.ok(fight.foes.filter(foe=>foe.summoned).every(foe=>foe.rolled===-1));
  const ctx=fightContext(run);
  assert.ok(act(run,{source:0,target:0}));
  assert.equal(planned(fight,ctx).reinforcements?.length,1);
  const reloaded=loadRun(JSON.stringify(run))!;
  assert.equal(planned(reloaded.fight!,ctx).reinforcements?.length,1);
  assert.ok(undo(reloaded));
  assert.equal(planned(reloaded.fight!,ctx).reinforcements?.length,0);
  assert.ok(commit(run));
  assert.equal(run.fight!.reinforcements?.length,1);
  assert.ok(run.fight!.foes.filter(foe=>foe.summoned).every(foe=>foe.rolled>=0));
  assert.deepEqual(bones.dice.map(face=>face.pips),[4,4,4,4,3,3]);
});

test('Bones deaths chain through adjacent enemies and fill the open slots',()=>{
  const {run,fight,ctx}=keywordFight(f('hit',4));
  fight.foes[0].hp=1;
  fight.foes[0].targets=[];
  fight.foes[0].traits=[];
  const summon={...fight.foes[0],...bones,summoned:true,rolled:-1};
  fight.foes.push({...summon,key:'enemy-1',hp:1},{...summon,key:'enemy-2'});
  fight.pendingBones=1;
  assert.ok(act(run,{source:0,target:2}));
  const draft=planned(fight,ctx);
  assert.deepEqual(draft.foes.map(enemy=>enemy.hp),[0,0,0,4]);
  assert.equal(draft.reinforcements?.length,0);
  assert.equal(run.phase,'fight');
  assert.equal(forecastEnemyTurn(draft,ctx).intents[3].state,'pending');
});

test('old runs keep installed faces and get current offers in pending drafts',()=>{
  const run=newRun('pending-catalogue');
  const valid=IMPRINTS.find(imprint=>imprint.level===2)!.id;
  const retired='imprint-193';
  assert.ok(!imprintById[retired]);
  run.phase='reward';
  run.heroes[0].faces[4]=f('block',3,'reckless');
  run.heroes[0].faces[5]=f('charge',0);
  run.reward={imprints:[retired,valid],item:null};
  const snapshot=JSON.stringify(run);
  const loaded=loadRun(snapshot)!;
  assert.deepEqual(loaded.heroes,run.heroes);
  assert.equal(loaded.reward?.imprints.length,2);
  assert.ok(loaded.reward?.imprints.includes(valid));
  assert.ok(loaded.reward?.imprints.every(id=>imprintById[id]));
  assert.deepEqual(loaded.reward,loadRun(snapshot)?.reward);
  run.phase='shop';
  run.reward=null;
  run.shop={imprints:[retired,valid],items:[],treated:false};
  const shopSave=JSON.stringify(run);
  const offers=loadRun(shopSave)!.shop!.imprints;
  assert.equal(offers.length,2);
  assert.equal(offers[1],valid);
  assert.ok(offers.every(id=>imprintById[id]));
  assert.deepEqual(loadRun(shopSave)?.shop?.imprints,offers);
});
