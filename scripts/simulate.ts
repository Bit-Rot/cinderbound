import { imprintById, itemById } from '../src/content.ts';
import { diceFaces, health } from '../src/equipment.ts';
import { availableFace, combatDie, enemyPhase, forecastEnemyTurn, legalTargets, planned, queueMove } from '../src/fight.ts';
import {
  act, applyImprint, buy, camp, choices, chooseEvent, commit, currentRoom, fightContext,
  holdDie, imprintPreview, moveGear, newRun, rollDice, setActions, skip, travel, treat,
} from '../src/run.ts';
import type { Face, Fight, Move, Run } from '../src/types.ts';

function scoreFace(face: Face): number {
  const factor = {
    hit:1.5,block:.74,charge:1.35,mark:.76,poison:1.75,weak:1,
    boost:1.2,refresh:3.8,cleanse:.5,redirect:1.1,dodge:2.2,reroll:1.05,
    kill:.9,stun:2.5,undying:2.2,taunt:1.1,grant:1,keyword:1,blank:0,
  }[face.kind];
  return factor * face.pips + (face.tags?.length ?? 0)*.35 +
    (face.tags?.includes('group') || face.tags?.includes('cleave') ? 1 : 0);
}

function value(fight: Fight) {
  let total = 0;
  for (const hero of fight.team) total += hero.hp * 4 + (hero.hp>0 ? 15 : 0) - hero.poison*2;
  for (const enemy of fight.foes) total -= enemy.hp*1.8 + (enemy.hp>0 ? 13+enemy.guard*.5 : 0) - enemy.poison*1.4;
  if (!fight.foes.some(foe=>foe.hp>0) && !fight.reinforcements?.length) total += 45;
  return total + fight.charge*.65;
}

function moves(run: Run) {
  const fight=run.fight!;
  const ctx=fightContext(run);
  const preview=planned(fight,ctx);
  const options: Move[]=[];
  ctx.heroes.forEach((_,source)=>{
    const face=availableFace(preview,ctx,source);
    if (face) for (const target of legalTargets(preview,face,source)) options.push({source,target});
  });
  for (const spell of ctx.spells) if (spell.cost<=preview.charge &&
    !preview.spells.includes(spell.id) && !preview.spent.includes('spell/'+spell.id)) {
    for (const [alt,face] of [[false,spell.face],[true,spell.alt]] as const) {
      if (face) for (const target of legalTargets(preview,face,spell.hero,true)) options.push({source:spell.hero,target,spell:spell.id,alt});
    }
  }
  return options;
}

function sequenceBonus(ctx:ReturnType<typeof fightContext>,fight:Fight,move:Move): number {
  const spell=ctx.spells.find(item=>item.id===move.spell);
  const face=spell?(move.alt?spell.alt:spell.face):ctx.dice[move.source][fight.rolled[move.source]];
  if (!face) return 0;
  if (face.kind==='mark') return (fight.foes[move.target]?.mark??0)*.7;
  if (face.kind==='boost') return fight.used[move.target]===0 ? (fight.team[move.target]?.boost??0)*.85 : 0;
  if (face.kind==='refresh') return fight.used[move.target]===0 ? -1 : 1.4;
  return 0;
}

function simulateTurn(run:Run) {
  const fight=run.fight!;
  const ctx=fightContext(run);
  rollDice(run);
  if (run.phase!=='fight') return;
  for (let i=0;i<2;i++){
    const incoming=forecastEnemyTurn(fight,ctx).intents.reduce((sum,intent)=>sum+intent.value*intent.targets.length,0);
    let blocks=0;
    for(let hero=0;hero<5;hero++){
      const face=combatDie(fight,ctx,hero)[fight.rolled[hero]];
      if(!face||fight.locked[hero]){
        if(face?.kind==='block')blocks+=face.pips;
        continue;
      }
      const utility=scoreFace(face);
      if(face.kind==='block'&&incoming>blocks&&face.pips>=2){holdDie(run,hero);blocks+=face.pips;}
      else if(face.kind==='block'&&incoming===0)continue;
      else if(face.kind==='charge'&&fight.charge>=2)continue;
      else if(utility>= (i===0?2.55:2.15))holdDie(run,hero);
    }
    if(!rollDice(run))break;
    if(run.phase!=='fight')return;
  }
  setActions(run);
  for(let i=0;i<15;i++){
    const baseline=value(enemyPhase(fight,ctx));
    let selected:Move|null=null;
    let best=baseline-.02;
    for(const move of moves(run)){
      const draft=queueMove({...fight,queue:[...fight.queue]},ctx,move);
      if(!draft)continue;
      const mandatory = !move.spell && availableFace(planned(fight,ctx),ctx,move.source)?.tags?.includes('mandatory');
      const result=value(forecastEnemyTurn(draft,ctx).outcome)+sequenceBonus(ctx,draft,move)+(mandatory?100:0);
      if(result>best){best=result;selected=move;}
    }
    if(!selected) break;
    act(run,selected);
    if(run.phase!=='fight')return;
  }
  commit(run);
}

function chooseImprint(run:Run, offers:string[]) {
  let selection:{id:string;hero:number}|null=null;
  let best=.19;
  for(const id of offers) for (let i=0;i<run.heroes.length;i++) {
    const hero=run.heroes[i];
    const next=imprintPreview(hero,id)!;
    const values=(faces:Face[])=>faces.map(scoreFace).sort((a,b)=>b-a).reduce((sum,value,j)=>sum+value*[1,.86,.71,.62,.49,.36][j],0);
    const difference=values(next.faces)-values(hero.faces);
    if(difference>best){best=difference;selection={id,hero:i};}
  }
  if(selection) return applyImprint(run,selection.id,selection.hero);
  return false;
}

function gearScore(run:Run) {
  const dice=diceFaces(run.heroes);
  return dice.reduce((total,faces,hero)=>total+faces.reduce((sum,face)=>sum+scoreFace(face),0)
    + health(run.heroes,hero)*.86,0);
}
function equipOpenSlots(run:Run){
  for (let pass=0;pass<run.heroes.length*3 && run.inventory.length;pass++){
    const baseline=gearScore(run);
    let best=.04;
    let winner:{bag:number;hero:number;slot:number}|null=null;
    for(let bag=0;bag<run.inventory.length;bag++){
      const item=itemById[run.inventory[bag]];
      for(let hero=0;hero<run.heroes.length;hero++){
        const slot=run.heroes[hero].equipment.indexOf(null);
        if(slot<0)continue;
        const copy=structuredClone(run);
        moveGear(copy,{bag},{hero,slot});
        const nudge=item.effects.some(effect=>effect.op==='trigger'||effect.op==='spell') ? .45 : 0;
        const score=gearScore(copy)-baseline+nudge;
        if(score>best){best=score;winner={bag,hero,slot};}
      }
    }
    if(!winner)return;
    moveGear(run,{bag:winner.bag},{hero:winner.hero,slot:winner.slot});
  }
}
export function simulate(seed:string, route:'elite'|'bypass') {
  const run=newRun(seed);
  let steps=0, rooms=0, elites=0;
  while(!['victory','defeat'].includes(run.phase)&&steps++<1200){
    switch(run.phase){
      case 'map':{
        equipOpenSlots(run);
        const room=currentRoom(run);
        const dangerLane=run.map.rooms.find(entry=>entry.type==='elite')!.lane;
        const available=choices(run).map(id=>run.map.rooms.find(entry=>entry.id===id)!);
        const safeLane=available.find(entry=>entry.lane!==dangerLane)?.lane ?? available[0].lane;
        const actElites=run.map.rooms.filter(entry=>entry.type==='elite'&&run.visited.includes(entry.id)).length;
        const injured=run.heroes.some(hero=>hero.wounds>=5);
        const recovery=injured?available.find(entry=>entry.type==='camp'):undefined;
        const safe=available.find(entry=>entry.type==='shop') ??
          available.find(entry=>entry.lane===room?.lane&&entry.lane!==dangerLane) ??
          available.find(entry=>entry.lane===safeLane);
        const next=recovery ?? (route==='elite' && actElites<2 ?
          available.find(entry=>entry.lane===dangerLane)??safe : safe) ?? available[0];
        if(next.type==='elite')elites++;
        travel(run,next.id);
        rooms++;
        break;
      }
      case 'fight': simulateTurn(run);break;
      case 'reward': if(!chooseImprint(run,run.reward!.imprints))skip(run);break;
      case 'event': chooseEvent(run,false);break;
      case 'camp': {
        if(run.heroes.some(hero=>hero.wounds>2))camp(run);
        else {
          const source=diceFaces(run.heroes).flatMap((dice,hero)=>dice.map((face,slot)=>({face,hero,slot})))
            .filter(({face,hero,slot})=>face.kind==='hit' && run.heroes[hero].faces[slot].kind!=='blank')
            .sort((a,b)=>b.face.pips-a.face.pips).find(({face})=>face.pips<6);
          if(!source||!camp(run,source.hero,source.slot))camp(run);
        }
        break;
      }
      case 'shop':{
        const target=run.heroes.findIndex(hero=>hero.wounds>=4);
        if(target>=0)treat(run,target);
        if(run.gold>=55&&run.shop!.items.length&&run.heroes.some(hero=>hero.equipment.includes(null)))buy(run,run.shop!.items[0]);
        if(run.gold>=30)chooseImprint(run,run.shop!.imprints);
        skip(run);
        break;
      }
    }
  }
  return {seed,route,phase:run.phase,act:run.act+1,room:currentRoom(run)?.floor??0,rooms,elites,steps,hp:run.heroes.map((_,i)=>health(run.heroes,i))};
}

if (import.meta.main) {
  const seeds=process.argv.slice(2);
  for(const seed of seeds.length?seeds:['cinder','vault','lantern','crucible','ash','crown']) {
    for(const route of ['elite','bypass'] as const) console.log(JSON.stringify(simulate(seed,route)));
  }
}
