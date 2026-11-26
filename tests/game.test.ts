import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IMPRINTS, ITEMS, f, imprintById, itemById } from '../src/content.ts';
import { diceFaces, health } from '../src/equipment.ts';
import { availableFace, enemyPhase, planned } from '../src/fight.ts';
import { generateMap } from '../src/map.ts';
import { rng } from '../src/random.ts';
import {
  act, applyImprint, buy, camp, commit, fightContext, holdDie, imprintDraft, imprintPreview, loadRun,
  moveGear, newRun, rollDice, setActions, travel, treat, undo,
} from '../src/run.ts';
import { kinds, tags } from '../src/types.ts';
import type { Face } from '../src/types.ts';

test('all authored catalogue entries are audited and supported by the live schema', () => {
  const rows=readFileSync(new URL('../catalogue-audit.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1);
  assert.equal(rows.length,598);
  assert.equal(IMPRINTS.length,128);
  assert.equal(ITEMS.length,428);
  assert.equal(rows.filter(row=>row.includes(',excluded,')).length,42);
  const ids=new Set([...IMPRINTS,...ITEMS].map(item=>item.id));
  assert.equal(ids.size,556);
  for(const id of ids) assert.equal(rows.filter(row=>row.includes(','+id+',adapted,')).length,1);
  const slots=(indices:number[])=>indices.forEach(slot=>assert.ok(Number.isInteger(slot)&&slot>=0&&slot<6));
  const validateFace=(face:Face)=>{
    assert.ok(kinds.includes(face.kind));
    assert.ok(Number.isInteger(face.pips)&&face.pips>=0&&face.pips<=9);
    for (const tag of face.tags??[]) assert.ok(tags.includes(tag));
  };
  for(const imprint of IMPRINTS){
    assert.ok(imprint.edits.length>=1&&imprint.edits.length<=3);
    const used=imprint.edits.map(edit=>edit.slot);
    assert.equal(new Set(used).size,used.length);
    slots(used);
    for(const edit of imprint.edits)validateFace(edit.face);
  }
  const run=newRun('validation');
  for(const item of ITEMS) {
    run.heroes[0].equipment=[item.id,null,null];
    assert.equal(diceFaces(run.heroes)[0].length,6);
    for(const effect of item.effects) {
      switch(effect.op){
        case 'face': slots(effect.slots??[]); if(effect.tag)assert.ok(tags.includes(effect.tag)); break;
        case 'copy': case 'pipShift':slots([effect.from,effect.to]);break;
        case 'swap':slots(effect.slots);assert.ok(effect.slots.length>=2);break;
        case 'spell':
          validateFace(effect.spell.face);
          if(effect.spell.alt)validateFace(effect.spell.alt);
          assert.ok(effect.spell.cost>=1&&effect.spell.cost<=3);break;
        case 'trigger':validateFace(effect.face);break;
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
      const offers=imprintDraft(draw,elite);
      assert.equal(new Set(offers).size,3);
      for(const id of offers)counts[imprintById[id].rarity]++;
    }
    Object.values(counts).forEach((count,i)=>assert.ok(Math.abs(count/30000-want[i])<.013));
  }
});

test('overlap clears only the affected upgrades and places the full imprint',()=>{
  const run=newRun('imprint');
  const pattern=IMPRINTS.find(entry=>entry.edits.length===3)!;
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

test('forecast matches a committed turn and healing respects the entry cap',()=>{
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
  assert.equal(planned(fight,fightContext(run)).team[3].hp,fight.entry[3]);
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
