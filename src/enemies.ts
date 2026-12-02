import catalogue from './enemy-catalogue.json' with {type:'json'};
import { rng } from './random.ts';
import type { EnemyDie, EnemyTrait, Rank, Room } from './types.ts';

export type EnemyDef = {
  id:string; name:string; icon:string; hp:number; dice:EnemyDie; traits:EnemyTrait[];
  size:'small'|'reg'|'big'|'huge'; maxPerFight:number; minPerFight:number;
  source:{monster:string; file:string; line:number; traits:string[]};
};
export const enemyRoster = catalogue.enemies as EnemyDef[];
export const enemyById = Object.fromEntries(enemyRoster.map(foe => [foe.id,foe])) as Record<string,EnemyDef>;
const sourceId = Object.fromEntries(enemyRoster.map(foe => [foe.source.monster,foe.id]));
export const bones = enemyById[sourceId.Bones];
const ids = (...names:string[]) => names.map(name => sourceId[name]);
const trait = (id:string, kind:EnemyTrait['kind']) => enemyById[id].traits.some(ability => ability.kind === kind);
const unique = <T>(values:T[]) => [...new Set(values)];
const sigils = enemyRoster.slice(-3).map(foe => foe.id);
const actNames = ['The Soot March','The Glass Vault','The Last Ember'];

const opening = ids('Rat','Bee','Slimelet','Wolf','Goblin','Boar');
const fallback = [
  ids('Rat','Bee','Wolf','Boar','Archer','Goblin','Spider','Slimelet'),
  ids('Bones','Snake','Blind','Fanatic','Shade','Quartz','Goblin','Slimer','Imp','Sniper','Golem'),
  ids('Caw','Hydra','Troll','Wisp','Banshee','Demon','Ghost','Chomp','Basilisk'),
];
const zonePools = [
  unique([...catalogue.zones.Forest,...catalogue.zones.Dungeon,...ids('Spider','Slimelet')]),
  unique([...catalogue.zones.Catacombs,...catalogue.zones.Dungeon,...ids('Gnoll','Wizz')]),
  unique([...catalogue.zones.Lair,...catalogue.zones.Pit,...ids('Saber','Wisp','Demon','Thorn')]),
];
const supports = ids('Log','Barrel','Fountain','Chest','Warchief','Sarcophagus','Grave','Seed');
const bossPools = actNames.map((_,act) => catalogue.bosses.filter(template => template.act === act));
const formationKey = (line:string[]) => [...line].sort().join('/');
const activeCap = 4;

function allowed(line:string[]) {
  if (!line.length || line.length > activeCap || line.every(id => trait(id,'back'))) return false;
  if (line.length === 1 && (supports.includes(line[0]) || trait(line[0],'fleeAlone'))) return false;
  if (line[0]===sourceId.Barrel || line.at(-1)===sourceId.Barrel) return false;
  if (line.includes(sourceId.Warchief) && line.length<=2) return false;
  if (line.includes(sourceId.Bandit) && (line.includes(sourceId.Slate) || line.includes(sourceId.Slimer))) return false;
  if (line.includes(sourceId.Log) && line.includes(sourceId.Goblin)) return false;
  return [...new Set(line)].every(id => {
    const count=line.filter(entry => entry===id).length;
    const foe=enemyById[id];
    return count>=foe.minPerFight && count<=foe.maxPerFight;
  });
}

function pick<T>(pool:readonly T[], draw:(limit:number)=>number):T {
  return pool[draw(pool.length)];
}

function makeLine(pool:string[], size:number, draw:(limit:number)=>number, first?:string) {
  const line = first ? [first] : [];
  while (line.length<size) line.push(pick(pool,draw));
  return line;
}

function bossLine(act:number, draw:(limit:number)=>number):string[] {
  const template=pick(bossPools[act],draw);
  // Use the boss role to build a Cinderbound formation and keep escorts within the active board.
  const leaders=unique(template.leaders);
  const originalEscorts=new Set(template.escorts);
  const support=zonePools[act].filter(id => !leaders.includes(id) && !originalEscorts.has(id)
    && !supports.includes(id) && enemyById[id].size==='small');
  const escort=pick(support.length ? support : fallback[act].filter(id => !leaders.includes(id)),draw);
  const lineup=[...leaders,escort];
  return allowed(lineup) ? lineup : leaders;
}

function candidate(act:number, rank:Rank, floor:number, draw:(limit:number)=>number) {
  if (rank==='boss') return bossLine(act,draw);
  if (act===0 && floor===1) return [pick(opening,draw)];
  if (act===0 && floor<=3) return makeLine(opening,2,draw);
  const pool=zonePools[act];
  if (rank==='elite') {
    if (act===2 && floor>=12 && draw(3)===0) {
      const sigil=pick(sigils,draw);
      // The lethal seal appears in optional fights without another enemy shielding it.
      return sigil===sigils[0] ? [sigil] : [sigil,pick(fallback[act],draw)];
    }
    const anchor=pick(pool.filter(id => ['big','reg'].includes(enemyById[id].size) && !supports.includes(id)),draw);
    return makeLine(pool,act===0 ? 2+draw(2) : 3+draw(2),draw,anchor);
  }
  const size=act===0 ? 2+draw(2) : floor<6 ? 2 : 2+draw(2);
  return makeLine(pool,size,draw);
}

function assign(seed:string, act:number, rank:Rank, floor:number, room:string, seen:Set<string>) {
  const draw=rng(seed+'/encounter/'+act+'/'+room);
  for(let attempt=0;attempt<160;attempt++) {
    const line=candidate(act,rank,floor,draw);
    if (!allowed(line) || seen.has(formationKey(line))) continue;
    seen.add(formationKey(line));
    return line.join('/');
  }
  // Exhaust a stable legal set before declaring an unfillable node.
  const pool=act===0 && floor<=3 ? opening : fallback[act];
  for (const first of pool) for (const second of pool) for (const third of [...pool,'']) {
    const line=[first,second,...(third ? [third] : [])];
    if (!allowed(line) || seen.has(formationKey(line))) continue;
    seen.add(formationKey(line));
    return line.join('/');
  }
  throw new Error('No legal encounter for '+room);
}

export function assignEncounters(rooms:Room[],seed:string,act:number):void {
  const seen=new Set(rooms.flatMap(room=>room.encounterId ? [formationKey(room.encounterId.split('/'))] : []));
  // Reserve the terminal fight before drawing regular rooms.
  for (const room of [...rooms].sort((a,b)=>Number(b.type==='boss')-Number(a.type==='boss'))) {
    if (!room.encounterId && (room.type==='normal'||room.type==='elite'||room.type==='boss')) {
      room.encounterId=assign(seed,act,room.type,room.floor,room.id,seen);
    }
  }
}

export function encounter(act:number,rank:Rank,index:number,floor:number,id?:string):EnemyDef[] {
  const line=id?.split('/') ?? assign('legacy/'+index,act,rank,floor,'fixture',new Set()).split('/');
  return line.map(key => enemyById[key]);
}

export function bossInfo(act:number,id?:string) {
  const leaders=encounter(act,'boss',0,16,id);
  const lead=leaders[0];
  const highest=lead.dice.filter(face=>face.kind==='hit').sort((a,b)=>b.pips-a.pips)[0];
  return {act:actNames[act], name:lead.name, threat:lead.dice.some(face=>face.kind==='kill') ? 'Kill side' : highest ? 'Damage '+highest.pips : 'Boss encounter'};
}
