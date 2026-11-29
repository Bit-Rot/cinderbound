import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IMPRINTS, ITEMS, f, imprintById, itemById } from '../src/content.ts';
import { diceFaces, health } from '../src/equipment.ts';
import { availableFace, combatDie, enemyPhase, enemyTargets, forecastEnemyTurn, planned } from '../src/fight.ts';
import { encounter } from '../src/enemies.ts';
import { generateMap } from '../src/map.ts';
import { rng } from '../src/random.ts';
import {
  act, applyImprint, buy, camp, commit, fightContext, holdDie, imprintDraft, imprintPreview, loadRun,
  moveGear, newRun, rollDice, setActions, travel, treat, undo,
} from '../src/run.ts';
import { kinds, tags } from '../src/types.ts';
import type { EnemyFace, Face } from '../src/types.ts';

test('all authored catalogue entries are audited and supported by the live schema', () => {
  const rows=readFileSync(new URL('../catalogue-audit.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1);
  const ids=new Set([...IMPRINTS,...ITEMS].map(item=>item.id));
  assert.equal(ids.size,IMPRINTS.length+ITEMS.length);
  assert.ok(ITEMS.length<428);
  assert.ok(IMPRINTS.length>128);
  assert.equal(rows.filter(row=>row.startsWith('Items.md,')).length,470);
  for(const id of ids) assert.equal(rows.filter(row=>row.includes(','+id+',adapted,')).length,1);
  assert.equal(new Set(IMPRINTS.map(imprint=>JSON.stringify(imprint.edits))).size,IMPRINTS.length);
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

test('all six source slots are accounted for, including retired Pain and Death recipes',()=>{
  const cover=JSON.parse(readFileSync(new URL('../catalogue/imprint-coverage.json',import.meta.url),'utf8')) as {
    hero:string;slots:{slot:number;decision:string;imprint?:string;retiredImprint?:string;sourcePips:number|null;sourceKeywords:string[];face?:Face}[];
  }[];
  const retired=JSON.parse(readFileSync(new URL('../catalogue/source-healing.json',import.meta.url),'utf8'));
  const pain=JSON.parse(readFileSync(new URL('../catalogue/retired-pain-imprints.json',import.meta.url),'utf8')) as {
    imprint:{id:string;name:string;edits:{face:Face}[]}; sourceFaces:{hero:string;pips:number;keywords:string[]}[];
  }[];
  const selfKill=JSON.parse(readFileSync(new URL('../catalogue/retired-self-kill-imprints.json',import.meta.url),'utf8')) as typeof pain;
  assert.equal(pain.length,21);
  assert.equal(selfKill.length,5);
  assert.equal(selfKill.flatMap(item=>item.sourceFaces).filter(face=>face.keywords.includes('death')).length,6);
  for (const {imprint} of selfKill) assert.ok(!imprintById[imprint.id]);
  assert.ok(pain.some(item=>item.imprint.name==='Ember Engraving' && item.sourceFaces.some(face=>face.hero==='Coffin' && face.keywords.includes('pain'))));
  for (const {imprint} of pain) {
    assert.ok(imprint.edits.some(edit=>edit.face.tags?.includes('reckless')));
    assert.ok(!imprintById[imprint.id]);
  }
  assert.equal(cover.length,128);
  assert.ok(cover.some(record=>new Set(record.slots.map(slot=>slot.imprint).filter(Boolean)).size>1));
  assert.ok(cover.some(record=>record.slots.some(slot=>slot.decision==='shared')));
  for(const {hero,slots} of cover) {
    assert.deepEqual(slots.map(slot=>slot.slot),[0,1,2,3,4,5]);
    for(const slot of slots) {
      if(slot.decision==='healing') {
        assert.equal(slot.imprint,undefined);
        assert.ok(retired.some((row:{hero?:string;slot:string})=>row.hero===hero));
        continue;
      }
      if(slot.decision==='blank') { assert.equal(slot.imprint,undefined); continue; }
      if(slot.decision==='pain'||slot.decision==='self-kill') {
        assert.equal(slot.imprint,undefined);
        const archive=slot.decision==='self-kill'?selfKill:pain;
        assert.ok(archive.some(row=>row.imprint.id===slot.retiredImprint && row.sourceFaces.some(face=>face.hero===hero)));
        continue;
      }
      assert.ok(!slot.sourceKeywords.includes('death'));
      const imprinted=imprintById[slot.imprint!].edits.find(edit=>edit.slot===slot.slot);
      assert.deepEqual(imprinted?.face,slot.face);
    }
  }
  assert.ok(cover.find(record=>record.hero==='Leader')?.slots.some(slot=>slot.face?.kind==='refresh'));
  const shipped=JSON.parse(readFileSync(new URL('../catalogue/shipped-healing.json',import.meta.url),'utf8'));
  assert.equal(shipped.starters.length,2);
  assert.equal(shipped.imprints.length,31);
  assert.ok(shipped.imprints.some((item:{edits:{face:{tags?:string[]}}[]})=>
    item.edits.some(edit=>edit.face.tags?.includes('selfHeal'))));
  assert.ok(shipped.equipment.every(({id}:{id:string})=>!itemById[id]));
});

test('each encounter uses six provenance-backed faces and seeded rolls survive reload',()=>{
  const units=new Set<string>();
  for(let index=0;index<60;index++)for(let act=0;act<3;act++)for(const rank of ['normal','elite','boss'] as const) {
    for(const unit of encounter(act,rank,index,9)) {
      units.add(unit.name);
      assert.equal(unit.dice.length,6);
      unit.dice.forEach(face=>{
        assert.ok(face.source.monster && face.source.template);
        assert.ok(Number.isInteger(face.source.pips));
        assert.ok(['hit','blank'].includes(face.kind));
        assert.ok(face.kind!=='blank'||face.pips===0);
      });
    }
  }
  assert.equal(units.size,18);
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
  assert.deepEqual(targets(['cleave'],1),[2,3]);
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
  assert.equal(result.outcome.team[1].poison,1);
  assert.equal(result.outcome.team[1].weak,2);
  assert.equal(result.outcome.foes[0].guard,2);
  assert.ok(battle.team[1].redirect);
  enemy.skipped=true;
  assert.equal(forecastEnemyTurn(battle,ctx).intents[0].state,'staggered');
  enemy.poison=enemy.hp;
  assert.equal(forecastEnemyTurn(battle,ctx).intents[0].state,'down');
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
  assert.equal(run.heroes[0].wounds,1);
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

test('starter dice and imprint recipes follow their corresponding slot budgets',()=>{
  const model=JSON.parse(readFileSync(new URL('../catalogue/face-balance.json',import.meta.url),'utf8'));
  const budgetAudit=JSON.parse(readFileSync(new URL('../catalogue/imprint-budgets.json',import.meta.url),'utf8'));
  const estimates=(face:Face)=>{
    if(face.kind==='blank')return 0;
    const [weight,cap]=model.kinds[face.kind];
    const tags=face.tags??[];
    return weight*Math.min(face.pips,cap)+tags.reduce((value,tag)=>value+(model.fixedAdjustments[tag]??0),0);
  };
  for(const hero of newRun('slot-budget').heroes){
    hero.faces.forEach((face,slot)=>assert.ok(Math.abs(estimates(face)-model.starterSlots[slot])<=.5,
      hero.name+' slot '+slot));
    assert.equal(hero.faces[5].kind,'blank');
  }
  assert.equal(Object.keys(budgetAudit).length,IMPRINTS.length);
  for(const imprint of IMPRINTS){
    assert.ok(imprint.edits.every(edit=>!edit.face.tags?.includes('reckless')));
    const total=imprint.edits.reduce((sum,edit)=>sum+model.starterSlots[edit.slot]*model.imprintMultiplier,0);
    const bonus=(imprint.edits.length-1)*model.extraValuePerAdditionalSlot;
    const target=Math.max(model.minimumImprintValue,total+bonus);
    const audit=budgetAudit[imprint.id];
    assert.equal(audit.target,target);
    assert.ok(Math.abs(audit.value-target)<=model.maximumBudgetDeviation,imprint.name);
    assert.equal(audit.faces.length,imprint.edits.length);
    imprint.edits.forEach((edit,index)=>{
      const desired=model.starterSlots[edit.slot]*model.imprintMultiplier+bonus/imprint.edits.length;
      assert.ok(Math.abs(audit.faces[index]-desired)<=model.maximumSlotDeviation+.01,imprint.name+' slot '+edit.slot);
    });
  }
});

test('old runs keep installed faces and get current offers in pending drafts',()=>{
  const run=newRun('pending-catalogue');
  const valid=IMPRINTS[0].id;
  const retired='imprint-193';
  assert.ok(!imprintById[retired]);
  run.phase='reward';
  run.heroes[0].faces[4]=f('block',3,'reckless');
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
  assert.deepEqual(loadRun(JSON.stringify(run))?.shop?.imprints,[valid]);
});
