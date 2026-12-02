import { f } from './content.ts';
import { bones, encounter, enemyById, type EnemyDef } from './enemies.ts';
import { diceFaces, equipmentAt, health, maximum, spellsFor } from './equipment.ts';
import { rng } from './random.ts';
import type { Enemy, EnemyFace, EnemyIntent, EnemyTrait, Face, Fight, Hero, Moment, Move, Rank, Tag, Unit } from './types.ts';

const hostile = new Set<Face['kind']>(['hit', 'mark', 'poison', 'weak', 'kill', 'stun', 'taunt']);
const self = new Set<Face['kind']>(['charge', 'dodge', 'reroll']);
export const isHostile = (face: Face) => {
  const normal = face.kind === 'keyword' ? face.target === 'enemy' : hostile.has(face.kind);
  return face.tags?.includes('possessed') && !isSelf(face) ? !normal : normal;
};
export const isSelf = (face: Face) => self.has(face.kind);
const has = (face: Pick<Face,'tags'>, tag: NonNullable<Face['tags']>[number]) => face.tags?.includes(tag) ?? false;
const living = (unit: Unit) => unit.hp > 0;
export const hasEnemies = (fight: Fight) => (fight.pendingBones ?? 0) > 0 || !!fight.reinforcements?.length || fight.foes.some(living);
export const battleEnded = (fight: Fight) => !fight.team.some(living) || !hasEnemies(fight);

// Foe indices stay stable for queued actions and saves. Summons enter at the front.
export function enemyOrder(fight: Fight): number[] {
  return fight.foes.map((_,i) => i).sort((a,b) => {
    const position = (i:number) => fight.foes[i].position ?? (fight.foes[i].summoned ? -i-1 : i);
    return position(a)-position(b);
  });
}

function adjacentEnemies(fight: Fight, index: number) {
  const formation = enemyOrder(fight).filter(i => i === index || living(fight.foes[i]));
  const position = formation.indexOf(index);
  return [formation[position-1],formation[position+1]];
}

const ability = (enemy:Enemy,kind:EnemyTrait['kind']) => enemy.traits?.find(trait=>trait.kind===kind)?.value;
const strength = (enemy:Enemy,kind:EnemyTrait['kind']) => Number(ability(enemy,kind) ?? 0);
const anyAbility = (fight:Fight,kind:EnemyTrait['kind']) => fight.foes.some(foe=>living(foe) && !!ability(foe,kind));
const auraStrength = (fight:Fight,kind:EnemyTrait['kind']) =>
  fight.foes.reduce((amount,foe)=>amount+(living(foe) ? strength(foe,kind) : 0),0);
const livingIndices = (units:Unit[])=>units.flatMap((unit,i)=>living(unit)?[i]:[]);
const positional = (mode:string, units:Unit[]) => {
  const live=livingIndices(units);
  const at=mode==='top' ? 0 : mode==='middle' ? Math.floor(live.length/2) : live.length-1;
  return mode==='outer' ? [...new Set([live[0],live.at(-1)])].filter(i=>i!==undefined)
    : live.length ? [live[at]] : [];
};
const petrifyOrder=[2,0,1,4,5,3];
function petrify(target:Unit,count:number,side?:number) {
  if (count<=0) return;
  const slots=target.petrified??=([]);
  for (let i=0;i<count;i++) slots.push(side!==undefined
    ? (slots.includes(side)?null:side)
    : petrifyOrder.find(slot=>!slots.includes(slot))??null);
}

const exhaustKey = (source: number, slot: number) => 'once/' + source + '/' + slot;
function combatFace(fight: Fight, ctx: Context, source: number, slot: number): Face | undefined {
  const printed = ctx.dice[source]?.[slot];
  if (!printed) return;
  const actor = fight.team[source];
  if (actor.skipped || fight.exert[source] || fight.spent.includes(exhaustKey(source,slot)) ||
      (!has(printed,'stasis') && actor.petrified?.includes(slot))) return f('blank');
  const face = has(printed,'stasis') ? printed : fight.duplicated ?? printed;
  const {tags:printedTags,...base} = face;
  const legacyGrant = face.kind === 'grant' && !face.grants;
  const tags = new Set(legacyGrant ? [] : printedTags);
  if (!has(printed,'stasis')) {
    for (const tag of [...(has(printed,'enduring') ? printed.tags ?? [] : []), ...(actor.granted ?? []), ...(actor.inflicted ?? [])]) {
      tags.add(tag);
    }
    if (face.kind!=='blank') {
      for (const foe of fight.foes) {
        const aura=ability(foe,'heroKeyword');
        if (living(foe) && typeof aura==='string') tags.add(aura as Tag);
      }
      if (!isSelf(face) && source===fight.team.findIndex((hero,i)=>living(hero) && i!==4) && anyAbility(fight,'possess')) {
        tags.add('possessed');
        tags.add('mandatory');
      }
    }
  }
  if (tags.has('shifter')) {
    const options: Tag[] = ['armored','charged','era','growth','once','exert','cantrip','pair','full','decay',
      'first','defy','plague','selfBlock','selfCleanse','copycat','copyPips','spite','doubleUse','quadUse','charge'];
    if (isHostile(face)) options.push('opening','finish','ranged','weak','mark','poison','rampage','focus','fierce');
    if (!isSelf(face) && !isHostile(face)) options.push('retaliate','cleanse','onRescue','smith','permaBoost');
    const choices = options.filter(tag => !tags.has(tag));
    if (choices.length) tags.add(choices[rng(ctx.seed+'/shifter/'+ctx.room+'/'+fight.turn+'/'+source+'/'+slot)(choices.length)]);
  }
  const delta = face === printed && !has(printed,'stasis') ? fight.faceDelta?.[source+'/'+slot] ?? 0 : 0;
  return {...base, pips:Math.max(0,face.pips+delta),
    ...(legacyGrant && printedTags ? {grants:printedTags} : {}),
    ...(tags.size ? {tags:[...tags]} : {})};
}

export function combatDie(fight: Fight, ctx: Context, source: number): Face[] {
  return ctx.dice[source].map((_,slot)=>combatFace(fight,ctx,source,slot)!);
}
const boundedLog = (fight: Fight, message: string) => {
  fight.log.push(message);
  if (fight.log.length > 12) fight.log.shift();
};
const unit = (hp: number, max: number): Unit => ({
  hp, max, guard: 0, mark: 0, poison: 0, weak: 0, boost: 0, dodge: false, redirect: false, skipped: false,
});

function spawnEnemy(def:EnemyDef,index:number,position:number,summoned=false):Enemy {
  const enemy:Enemy = {
    ...unit(def.hp,def.hp), id:def.id, key:'enemy-'+index, name:def.name, icon:def.icon, dice:def.dice,
    traits:def.traits, position, rolled:-1, targets:[],
    ...(summoned ? {summoned:true} : {}),
  };
  enemy.guard=strength(enemy,'startGuard');
  enemy.poison=strength(enemy,'startPoison');
  enemy.backRow=!!(ability(enemy,'back') || (ability(enemy,'loot')===1));
  return enemy;
}

function enqueueEnemy(fight:Fight,id:string,count:number,after?:number) {
  const queue=fight.reinforcements??=[];
  if (after===undefined) {
    for(let n=0;n<count;n++) queue.push({id});
    return;
  }
  const position=fight.foes[after].position??after;
  const occupied=[...fight.foes.map((foe,i)=>foe.position??i),...queue.flatMap(entry=>entry.position??[])];
  const next=Math.min(position+1,...occupied.filter(slot=>slot>position));
  const step=(next-position)/(count+1);
  for(let n=1;n<=count;n++) queue.push({id,position:position+step*n});
}

function fillEnemySlots(fight: Fight): void {
  // Translate the former Bones-only queue when a saved fight resumes.
  if (fight.pendingBones) {
    enqueueEnemy(fight,bones.id,fight.pendingBones);
    delete fight.pendingBones;
  }
  let openSlots = 4 - fight.foes.filter(living).length;
  while (openSlots>0 && fight.reinforcements?.length) {
    const next=fight.reinforcements.shift()!;
    const position=next.position??Math.min(0,...fight.foes.map((foe,i)=>foe.position??i))-1;
    fight.foes.push(spawnEnemy(enemyById[next.id],fight.foes.length,position,true));
    openSlots--;
  }
}

type Context = {
  heroes: Hero[]; dice: Face[][]; seed: string; act: number; room: string;
  equipment: ReturnType<typeof equipmentAt>[]; spells: ReturnType<typeof spellsFor>;
};
export const context = (heroes: Hero[], seed: string, act: number, room: string): Context =>
  ({ heroes, dice: diceFaces(heroes), seed, act, room, equipment: heroes.map((_, index) => equipmentAt(heroes,index)), spells: spellsFor(heroes) });

export function startFight(ctx: Context, rank: Rank, content: number, floor: number, encounterId?:string): Fight {
  const entry = ctx.heroes.map((_, hero) => health(ctx.heroes, hero));
  const team = entry.map((hp, i) => unit(hp, maximum(ctx.heroes, i)));
  const foes = encounter(ctx.act,rank,content,floor,encounterId).map((def,i)=>spawnEnemy(def,i,i));
  const fight: Fight = {
    turn: 0, rank, team, entry, foes, rolled: [], locked: [], rerolls: 0, stage: 'roll',
    charge: 0, reserved: 0, used: [], exert: team.map(() => false), spells: [], spent: [],
    triggers: [], queue: [], last: null, log: [],
  };

  beginTurn(fight, ctx);
  ctx.heroes.forEach((_, i) => { if (!battleEnded(fight)) trigger(fight, ctx, i, 'start'); });
  return fight;
}

export function enemyTargets(face: EnemyFace, team: Unit[], draw: (count:number)=>number): number[] {
  if (face.kind==='blank'||face.kind==='summon'||face.targeting==='none') return [];
  if (face.targeting && ['outer','top','middle','bottom'].includes(face.targeting)) return positional(face.targeting,team);
  const alive=livingIndices(team);
  if (!alive.length || has(face,'group') || face.targeting==='everyone') return alive;
  const strongest=has(face,'heavy');
  const weakest=has(face,'light');
  const hp=alive.map(index=>team[index].hp);
  const wanted=strongest?Math.max(...hp):Math.min(...hp);
  const eligible=strongest||weakest?alive.filter(index=>team[index].hp===wanted):alive;
  const primary=eligible[draw(eligible.length)];
  const pos=alive.indexOf(primary);
  const adjacent=has(face,'cleave')?[alive[pos-1],alive[pos+1]]:has(face,'descend')?[alive[pos+1]]:[];
  return [primary,...adjacent.filter(i=>i!==undefined)];
}

export function combatEnemyDie(fight: Fight, index: number): EnemyFace[] {
  const enemy = fight.foes[index];
  return enemy.dice.map((face,slot) => {
    if (enemy.exerted || enemy.stunThrough === fight.turn || enemy.petrified?.includes(slot)
        || fight.spent.includes('enemy-once/'+index+'/'+slot)) {
      return {...face,kind:'blank',pips:0,tags:undefined};
    }
    const tags=[...new Set([...(face.tags??[]),...(enemy.inflicted??[]),...(ability(enemy,'era')?['era' as const]:[])])];
    return tags.length ? {...face,tags} : face;
  });
}

function rollEnemy(fight: Fight, ctx: Context, enemy: Enemy, index:number) {
  if (!living(enemy)) {
    enemy.rolled=-1;
    enemy.targets=[];
    return;
  }
  const key=ctx.seed+'/'+ctx.act+'/'+ctx.room+'/'+fight.turn+'/'+index;
  enemy.rolled=rng(key+'/enemy-die')(6);
  const face=combatEnemyDie(fight,index)[enemy.rolled];
  enemy.targets = face.targeting==='self' ? [index] : face.targeting==='foes'
    ? enemyTargets(face,fight.foes,rng(key+'/enemy-target'))
    : enemyTargets(face,fight.team,rng(key+'/enemy-target'));
}

function beginTurn(fight: Fight, ctx: Context): void {
  fillEnemySlots(fight);
  fight.turn++;
  fight.rerolls = 2 + (fight.extraRerolls ?? (fight.spent.includes('next-roll') ? 1 : 0));
  fight.extraRerolls = 0;
  fight.spent = fight.spent.filter(key => key !== 'next-roll');
  fight.charge = Math.min(3, fight.charge + fight.reserved);
  fight.reserved = 0;
  fight.stage = 'roll';
  fight.rollAttempts = 0;
  fight.last = null;
  fight.previous = [];
  delete fight.duplicated;
  fight.rolled = ctx.heroes.map(() => -1);
  fight.locked = ctx.heroes.map(() => false);
  fight.used = ctx.heroes.map(() => 0);
  fight.spells = [];
  fight.queue = [];
  fight.triggers = fight.triggers.filter(id => id.startsWith('fight/'));
  fight.team.forEach((hero, i) => {
    hero.guard = (combatDie(fight,ctx,i).some(face => has(face, 'guardHigh')) ? Math.min(2, hero.guard) : 0);
    hero.dodge = false;
    hero.undying = false;
    hero.boost = 0;
    hero.smith = 0;
    hero.granted = [];
    hero.cleansed = 0;
    hero.redirect = false;
    hero.skipped = fight.exert[i];
    fight.exert[i] = false;
  });
  fight.foes.forEach((enemy, i) => {
    if (ability(enemy,'retreat')) enemy.backRow=false;
    enemy.boost = 0;
    enemy.wasHit = false;
    enemy.hits = 0;
    enemy.inflicted = [];
    rollEnemy(fight, ctx, enemy, i);
    delete enemy.interceptedBy;
  });
  ctx.heroes.forEach((_, i) => { if (!battleEnded(fight)) trigger(fight, ctx, i, 'turn'); });
}

export function roll(fight: Fight, ctx: Context): boolean {
  if (fight.stage !== 'roll') return false;
  const initial = !fight.rolled.some(slot => slot >= 0);
  if (!initial && (!fight.rerolls || !fight.team.some((hero, i) => living(hero) && !hero.skipped && !fight.locked[i]))) return false;
  if (!initial) fight.rerolls--;
  const count = initial ? 'first' : String(fight.rerolls);
  const attempt = fight.rollAttempts ?? 0;
  fight.rollAttempts = attempt + 1;
  for (const [index,hero] of fight.team.entries()) {
    if (battleEnded(fight)) break;
    if (!living(hero) || hero.skipped || fight.locked[index]) continue;
    const draw = rng(ctx.seed + '/roll/' + ctx.act + '/' + ctx.room + '/' + fight.turn + '/' + count + '/' + index + (attempt > 2 ? '/'+attempt : ''));
    const slot = draw(6);
    fight.rolled[index] = slot;
    const face = combatFace(fight,ctx,index,slot)!;
    if (has(face, 'lock')) fight.locked[index] = true;
    trigger(fight, ctx, index, 'roll');
    if (battleEnded(fight)) break;
    if (face.kind === 'blank') trigger(fight, ctx, index, 'blank');
    if (battleEnded(fight)) break;
    const action = actionFace(fight,face);
    if (has(action,'cantrip') && living(fight.team[index])) {
      const targets = legalTargets(fight,action,index);
      if (targets.length) useDie(fight,ctx,action,index,targets[draw(targets.length)],true);
    }
  }
  return true;
}

export function prepare(fight: Fight): boolean {
  if (fight.stage !== 'roll' || !fight.rolled.some(slot => slot >= 0) &&
    fight.team.some(hero => living(hero) && !hero.skipped) && fight.foes.some(living)) return false;
  fight.stage = 'act';
  return true;
}

export function legalTargets(fight: Fight, face: Face, source: number, spell=false): number[] {
  if (face.kind === 'blank') return [];
  if (isSelf(face)) return [source];
  const pool = isHostile(face) ? fight.foes : fight.team;
  const front = isHostile(face) && fight.foes.some(enemy => living(enemy) && !enemy.backRow);
  let targets = pool.flatMap((entry, i) => {
    const accessible = !front || has(face,'ranged') || has(face,'group') || !fight.foes[i]?.backRow;
    const valid = living(entry) && accessible && (!spell || !isHostile(face) || !ability(fight.foes[i],'spellImmune'))
      && (face.kind !== 'stun' || entry.hp <= fight.team[source].hp)
      && (face.kind !== 'kill' || entry.hp <= valueFor(face,fight,source,entry));
    return valid && (face.kind !== 'refresh' || i !== source && fight.used[i] > 0) ? [i] : [];
  });
  if (targets.length && (has(face, 'heavy') || has(face, 'light'))) {
    const ordered = [...targets].sort((a,b) => pool[b].hp - pool[a].hp);
    const hp = pool[has(face,'heavy') ? ordered[0] : ordered[ordered.length - 1]].hp;
    targets = targets.filter(index => pool[index].hp === hp);
  }
  return targets;
}

function actionFace(fight: Fight, face: Face): Face {
  const previous = fight.previous?.at(-1);
  if (!previous) return face;
  const tags = [...new Set([...(face.tags ?? []), ...(has(face,'copycat') ? previous.tags : [])])];
  return {...face,pips:has(face,'copyPips') ? previous.pips : face.pips, ...(tags.length ? {tags} : {})};
}

function valueFor(face: Face, fight: Fight, source: number, target: Unit, ctx?: Context, spell=false): number {
  const caster = fight.team[source];
  const previous = fight.previous?.at(-1);
  const targetIndex = (isHostile(face) ? fight.foes : fight.team).indexOf(target);
  let pips = face.pips + caster.boost + (caster.permanentBoost ?? 0) + (spell ? 0 : auraStrength(fight,'heroPips'));
  if (face.kind === 'hit' || face.kind === 'block') pips += caster.smith ?? 0;
  pips = Math.max(0,pips - caster.weak);
  const comparable = pips;
  if (has(face,'charged')) pips += fight.charge;
  if (has(face,'armored')) pips += caster.guard;
  if (has(face,'spite')) pips += fight.foes.filter(enemy => living(enemy) && enemy.hp < enemy.max).length;
  if (has(face,'era')) pips += fight.turn - 1;
  if (has(face,'plague')) pips += [...fight.team,...fight.foes].reduce((sum,unit) => sum + unit.poison,0);
  if (ctx && has(face,'defy')) pips += forecastEnemyTurn(fight,ctx,false).incomingDamage[source];
  if (has(face,'opening') && target.hp === target.max) pips *= 2;
  if (has(face,'finish') && target.hp * 2 <= target.max) pips *= 2;
  if (has(face,'full') && caster.hp === caster.max) pips *= 2;
  if (has(face,'armoured') && caster.guard > 0) pips *= 2;
  if (has(face,'terminal') && target.hp === 1) pips *= 2;
  if (ctx && has(face,'wounded') && forecastEnemyTurn(fight,ctx,false).outcome.team[source].hp === 0) pips *= 2;
  if (has(face,'chain') && face.tags?.some(tag => previous?.tags.includes(tag))) pips *= 2;
  if (has(face,'focus') && previous?.target === targetIndex && previous.hostile === isHostile(face)) pips *= 2;
  if (has(face,'inspired') && previous && previous.pips > comparable) pips *= 2;
  if (has(face,'pair') && previous?.pips === comparable) pips *= 2;
  if (has(face,'trio') && previous?.pips === comparable && fight.previous?.at(-2)?.pips === comparable) pips *= 3;
  if ((has(face,'fresh') || has(face,'first')) && !previous) pips *= 2;
  if (has(face,'follow') && fight.last?.kind === face.kind) pips += 2;
  return pips;
}

function trigger(fight: Fight, ctx: Context, source: number, when: Moment): void {
  if (!living(fight.team[source]) && when !== 'down') return;
  for (const { id, name, effect } of ctx.equipment[source]) {
    if (effect.op !== 'trigger' || effect.when !== when) continue;
    const key = effect.limit + '/' + id;
    if (fight.triggers.includes(key)) continue;
    const target = legalTargets(fight, effect.face, source);
    const aimed = isHostile(effect.face) ? target[0] : target.includes(source) ? source : target[0];
    if (aimed === undefined) continue;
    fight.triggers.push(key);
    playFace(fight, ctx, effect.face, source, aimed, false);
    boundedLog(fight, name + ' activated');
  }
}

function hitHero(fight: Fight, ctx: Context, index: number, amount: number, events: boolean, direct = false): void {
  const target = fight.team[index];
  if (!living(target) || (!direct && target.dodge)) return;
  const block = direct ? 0 : Math.min(target.guard, amount);
  target.guard -= block;
  target.hp = Math.max(target.undying ? 1 : 0, target.hp - (amount - block));
  if (events) {
    if (block > 0) trigger(fight, ctx, index, 'block');
    if (amount > block) trigger(fight, ctx, index, living(target) ? 'damage' : 'down');
  }
}

function cleanse(unit: Unit, pips: number) {
  unit.poison = Math.max(0,unit.poison-pips);
  unit.weak = Math.max(0,unit.weak-pips);
  if (pips>0) {
    unit.inflicted?.splice(0,pips);
    unit.petrified?.splice(-pips);
  }
  unit.cleansed = (unit.cleansed ?? 0) + pips;
}

const inflicted: Partial<Record<Tag,Tag>> = {
  inflictDeath:'death', inflictPain:'reckless', inflictExert:'exert', inflictSingleUse:'once',
};

type Hit = {ctx:Context; hero?:number; enemy?:number; spell?:boolean; ranged?:boolean; events:boolean};
const hpPips=(enemy:Enemy,value:EnemyTrait['value']|undefined):number[] =>
  value==='all' ? Array.from({length:enemy.max},(_,i)=>i) : Array.isArray(value)
    ? value.filter((pip):pip is number=>typeof pip==='number' && pip<enemy.max) : [];
const crosses=(points:number[],before:number,after:number)=>points.filter(pip=>before>pip && after<=pip);
function flee(enemy:Enemy) { enemy.hp=0; enemy.fled=true; }
function settleFlee(fight:Fight) {
  if (anyAbility(fight,'fleeGuard')) return;
  const alive=fight.foes.filter(living);
  for (const foe of alive) {
    if (ability(foe,'fleeAlone') && alive.length===1 ||
        ability(foe,'fleeKind') && alive.every(ally=>ally.id===foe.id)) flee(foe);
  }
}

function enemyHpEvents(fight:Fight,index:number,before:number,hit?:Hit) {
  const enemy=fight.foes[index];
  const threshold=Math.min(before,enemy.nextHpThreshold??enemy.max);
  enemy.nextHpThreshold=Math.min(threshold,enemy.hp);
  for (const trait of enemy.traits??[]) {
    const value=trait.value;
    if (trait.kind==='hpAttack' && Array.isArray(value) && hit) {
      const [position,damage,...pips]=value;
      for (const _ of crosses(hpPips(enemy,pips),threshold,enemy.hp)) {
        const [target]=positional(String(position),fight.team);
        if (target!==undefined) hitHero(fight,hit.ctx,target,Number(damage),hit.events);
      }
      continue;
    }
    if (trait.kind==='hpSummon' && Array.isArray(value)) {
      const triggers=crosses(hpPips(enemy,value.slice(0,-1)),threshold,enemy.hp).length;
      if (triggers) enqueueEnemy(fight,String(value.at(-1)),triggers,index);
      continue;
    }
    if (!['hpMana','hpStun','hpPips','hpKill','ghost','deathPip'].includes(trait.kind)) continue;
    const triggered=crosses(hpPips(enemy,value),threshold,enemy.hp);
    if (!triggered.length) continue;
    switch(trait.kind) {
      case 'hpMana': fight.charge+=triggered.length; break;
      case 'hpPips': enemy.positivePips=(enemy.positivePips??0)+triggered.length; break;
      case 'hpStun': enemy.stunThrough=fight.turn; break;
      case 'ghost': enemy.immuneThrough=fight.turn; break;
      case 'deathPip': if (triggered.includes(enemy.hp)) enemy.hp=0; break;
      case 'hpKill': {
        const [target]=positional('top',fight.team);
        if (target!==undefined && !fight.team[target].undying) fight.team[target].hp=0;
        break;
      }
    }
  }
}

function loseEnemyHp(fight: Fight, index: number, amount: number, hit?:Hit, instant=false): void {
  const enemy = fight.foes[index];
  if (!living(enemy) || !amount || (!instant && (enemy.immuneThrough??0)>=fight.turn)) return;
  const before=enemy.hp;
  enemy.hp=Math.max(0,before-amount);
  enemy.wasHit=true;
  if (!instant && enemy.hp!==before) enemyHpEvents(fight,index,before,hit);
  if (living(enemy)) return;
  if (ability(enemy,'loot')) fight.treasure=(fight.treasure??0)+1;
  const adjacent=adjacentEnemies(fight,index).filter(i=>i!==undefined);
  const burst=strength(enemy,'burst') || (enemy.summoned && !enemy.id ? 1 : 0);
  for (const i of adjacent) {
    const overkill=strength(fight.foes[i],'overkillFlee');
    if (overkill && amount-before>=overkill && !anyAbility(fight,'fleeGuard')) flee(fight.foes[i]);
    if (burst) hitEnemy(fight,i,burst,false,true,hit && {...hit,hero:undefined,enemy:undefined,spell:false});
  }
  settleFlee(fight);
}

function protectPips(enemy:Enemy,amount:number,hit?:Hit) {
  const before=Math.min(enemy.hp,enemy.nextHpThreshold??enemy.max);
  for (const kind of ['stone','dicePip'] as const) {
    if (kind==='dicePip' && (hit?.hero!==undefined || hit?.enemy!==undefined) && !hit.spell) continue;
    const barrier=hpPips(enemy,ability(enemy,kind)).filter(pip=>pip<before).at(-1);
    if (barrier===undefined) continue;
    const prior=enemy.hp-barrier-1;
    amount=Math.min(amount,kind==='stone' && prior===0?1:prior);
  }
  return Math.max(0,amount);
}

function hitEnemy(fight: Fight, index: number, amount: number, pierce = false, vulnerable = true, hit?:Hit): void {
  const enemy=fight.foes[index];
  if (!living(enemy) || amount<=0 || (enemy.immuneThrough??0)>=fight.turn || hit?.spell && ability(enemy,'spellImmune')) return;
  const attack=amount+(vulnerable ? enemy.mark : 0);
  const damage=Math.max(0,attack-((hit?.hero!==undefined || hit?.enemy!==undefined)?strength(enemy,'armour'):0));
  const block=pierce?0:Math.min(enemy.guard,damage);
  enemy.guard-=block;
  let lost=protectPips(enemy,damage-block,hit);
  if (lost>0 && lost===strength(enemy,'chip') && !enemy.chipUsed) {
    enemy.chipUsed=true;
    lost*=2;
  }
  if (lost>0) {
    enemy.hits=(enemy.hits??0)+1;
    const hitLimit=strength(enemy,'deathHits');
    const brittle=strength(enemy,'brittleHit');
    if ((hitLimit && enemy.hits>=hitLimit) || (brittle && lost>=brittle)) lost=Math.max(lost,enemy.hp);
    if (ability(enemy,'retreat')) enemy.backRow=true;
  }
  if (hit?.hero!==undefined) {
    const actor=fight.team[hit.hero];
    const counter=strength(enemy,'counterKill');
    if (counter && lost>=counter && !actor.undying) actor.hp=0;
    if (!hit.ranged) {
      const reflected=lost*strength(enemy,'mirror')+(hit.spell?0:strength(enemy,'spikes'));
      if (reflected) hitHero(fight,hit.ctx,hit.hero,reflected,hit.events);
      if (!hit.spell && ability(enemy,'petrifyAttacker')) petrify(actor,1,fight.rolled[hit.hero]);
    }
  }
  if (hit?.enemy!==undefined) {
    const attacker=fight.foes[hit.enemy];
    const counter=strength(enemy,'counterKill');
    if (counter && lost>=counter) loseEnemyHp(fight,hit.enemy,attacker.hp,undefined,true);
    else if (!hit.ranged) {
      const reflected=lost*strength(enemy,'mirror')+strength(enemy,'spikes');
      if (reflected) hitEnemy(fight,hit.enemy,reflected,false,true,{ctx:hit.ctx,events:hit.events});
      if (ability(enemy,'petrifyAttacker')) petrify(attacker,1,attacker.rolled);
    }
  }
  loseEnemyHp(fight,index,lost,hit);
}

function gainShield(fight:Fight,unit:Unit,pips:number,hero?:number) {
  unit.guard+=pips;
  if (hero===undefined || anyAbility(fight,'fleeGuard')) return;
  for (const foe of fight.foes) {
    const threshold=strength(foe,'shieldFlee');
    if (living(foe) && threshold && foe.targets.includes(hero) && unit.guard>=threshold) flee(foe);
  }
}

function playFace(fight: Fight, ctx: Context, face: Face, source: number, index: number, events = true, spell = false) {
  const actor = fight.team[source];
  const enemySide = isHostile(face);
  const pool = enemySide ? fight.foes : fight.team;
  const primary = pool[index];
  const pips = valueFor(face,fight,source,primary,ctx,spell);
  const neighbors = enemySide ? adjacentEnemies(fight,index) : [index-1,index+1];
  const adjacent = has(face,'cleave') ? neighbors : has(face,'descend') ? neighbors.slice(1) : [];
  const indices = has(face,'group') ? legalTargets(fight,face,source)
    : [index,...adjacent.filter((i): i is number => i !== undefined && !!pool[i] && living(pool[i]))];
  const targets = indices.map(target => ({entry:pool[target],target,hostile:enemySide}));
  if (has(face,'everyone')) fight.team.forEach((entry,target) => {
    if (living(entry)) targets.push({entry,target,hostile:false});
  });
  const dead = fight.foes.filter(enemy => !living(enemy)).length;
  if (has(face,'boned')) {
    enqueueEnemy(fight,bones.id,1);
    fillEnemySlots(fight);
  }
  const danger = has(face,'onRescue') ? forecastEnemyTurn(fight,ctx,false).outcome.team.map(hero => !living(hero)) : undefined;
  const effects = new Set([...(face.tags ?? []),...(face.effects ?? [])]);
  const damageContext={ctx,hero:source,spell,ranged:has(face,'ranged'),events};
  for (const {entry,target,hostile} of targets) {
    if (!living(entry) || hostile && spell && ability(fight.foes[target],'spellImmune')) continue;
    const value = entry === primary ? pips : valueFor(face,fight,source,entry,ctx,spell);
    switch (face.kind) {
      case 'hit':
        if (hostile) {
          const hit = has(face,'execute') && entry.hp <= value + 1 ? entry.hp : value;
          hitEnemy(fight,target,hit,has(face,'pierce'),true,damageContext);
        } else hitHero(fight,ctx,target,value,events);
        break;
      case 'block': gainShield(fight,entry,value,hostile?undefined:target); break;
      case 'charge':
        if (has(face,'channel')) fight.reserved += value;
        else fight.charge += value;
        break;
      case 'mark': entry.mark += value; break;
      case 'poison': entry.poison += value; break;
      case 'weak': entry.weak += value; break;
      case 'boost': entry.boost += value; break;
      case 'refresh': fight.used[target] = 0; break;
      case 'cleanse': cleanse(entry,value); break;
      case 'redirect': actor.redirect = true; break;
      case 'taunt': entry.interceptedBy = source; break;
      case 'dodge': entry.dodge = true; break;
      case 'undying': entry.undying = true; break;
      case 'reroll':
        if (fight.stage === 'roll' && !has(face,'channel')) fight.rerolls += value;
        else fight.extraRerolls = (fight.extraRerolls ?? 0) + value;
        break;
      case 'kill': if (entry.hp <= value) { if (hostile) loseEnemyHp(fight,target,entry.hp,damageContext,true); else if (!entry.undying) entry.hp=0; } break;
      case 'stun': entry.skipped = true; break;
      case 'grant': entry.granted = [...new Set([...(entry.granted ?? []),...(face.grants ?? [])])]; break;
      case 'keyword': case 'blank': break;
    }
    if (effects.has('damageEffect')) {
      if (hostile) hitEnemy(fight,target,value,has(face,'pierce'),true,damageContext);
      else hitHero(fight,ctx,target,value,events);
    }
    if (effects.has('shieldEffect')) gainShield(fight,entry,value,hostile?undefined:target);
    if (effects.has('poison') && face.kind !== 'poison') entry.poison += value;
    if (has(face,'weak') && face.kind !== 'weak') entry.weak += value;
    if (has(face,'mark') && face.kind !== 'mark') entry.mark += value;
    if (effects.has('cleanse') && face.kind !== 'cleanse') cleanse(entry,value);
    if (has(face,'smith')) entry.smith = (entry.smith ?? 0) + value;
    if (has(face,'permaBoost')) entry.permanentBoost = (entry.permanentBoost ?? 0) + value;
    if (has(face,'fierce') && hostile && living(entry) && entry.hp<=value && !anyAbility(fight,'fleeGuard')) flee(fight.foes[target]);
    if (has(face,'stagger') && hostile && entry.hp <= value * 2) entry.skipped = true;
    if (has(face,'retaliate') && !hostile) fight.foes.forEach((enemy,i) => {
      if (living(enemy) && !enemy.skipped && (enemy.interceptedBy !== undefined ? enemy.interceptedBy === target : enemy.targets.includes(target))) hitEnemy(fight,i,value,false,true,{ctx,events});
    });
    for (const tag of face.tags ?? []) {
      const effect = inflicted[tag];
      if (effect) entry.inflicted = [...new Set([...(entry.inflicted ?? []),effect])];
    }
    if (events && hostile && !living(entry)) trigger(fight,ctx,source,'kill');
  }
  if (has(face,'selfBlock') || has(face,'dual')) gainShield(fight,actor,pips,source);
  if (has(face,'selfCleanse')) cleanse(actor,pips);
  if (has(face,'charge') && face.kind !== 'charge') fight.charge += pips;
  if (has(face,'reckless')) hitHero(fight,ctx,source,pips,events);
  if (has(face,'exert')) fight.exert[source] = true;
  if (has(face,'death') && !actor.undying) actor.hp=0;
  if (has(face,'duplicate')) fight.duplicated = face;
  if (events && (has(face,'echo') || has(face,'execute'))) {
    const key = 'extra/'+fight.turn+'/'+source;
    if (!fight.spent.includes(key)) {
      const target = has(face,'echo') && living(primary) ? index : enemySide && !living(primary) ? fight.foes.findIndex(living) : -1;
      if (target >= 0) {
        fight.spent.push(key);
        playFace(fight,ctx,f(face.kind,has(face,'echo') ? Math.max(1,Math.floor(face.pips/2)) : 1),source,target,false);
      }
    }
  }
  const killed = fight.foes.filter(enemy => !living(enemy)).length > dead;
  const saved = danger?.some(Boolean) && forecastEnemyTurn(fight,ctx,false).outcome.team
    .some((hero,i) => danger[i] && living(hero));
  fillEnemySlots(fight);
  return {pips,reuse:has(face,'rampage') && killed || saved};
}

function useDie(fight: Fight, ctx: Context, face: Face, source: number, target: number, automatic = false) {
  const slot = fight.rolled[source];
  const key = source+'/'+slot;
  if (!automatic) fight.used[source]++;
  if (has(face,'once') && !has(face,'stasis')) fight.spent.push(exhaustKey(source,slot));
  const {pips,reuse} = playFace(fight,ctx,face,source,target);
  const delta = Number(has(face,'growth')) - Number(has(face,'decay'));
  if (delta && !has(face,'stasis')) {
    fight.faceDelta ??= {};
    const base = ctx.dice[source][slot].pips;
    fight.faceDelta[key] = Math.max(-base,(fight.faceDelta[key] ?? 0) + delta);
  }
  if (reuse && !automatic) fight.used[source]--;
  fight.last = face;
  fight.previous = [...(fight.previous ?? []).slice(-1),{pips,tags:[...(face.tags ?? []),...(face.effects ?? [])],target,hostile:isHostile(face)}];
}

export function availableFace(fight: Fight, ctx: Context, source: number): Face | undefined {
  const slot = fight.rolled[source];
  if (slot < 0 || !fight.team[source] || !living(fight.team[source])) return;
  const printed = combatFace(fight,ctx,source,slot);
  if (!printed || printed.kind === 'blank' || printed.kind === 'reroll') return;
  const face = actionFace(fight,printed);
  const uses = has(face,'quadUse') ? 4 : has(face,'doubleUse') ? 2 : has(face,'hyperUse') ? face.pips : 1;
  if (fight.used[source] < uses) return face;
}

function applyMove(fight: Fight, ctx: Context, move: Move): boolean {
  const { source, target } = move;
  if (!fight.team[source] || !living(fight.team[source])) return false;
  const spell = move.spell ? ctx.spells.find(item => item.id === move.spell && item.hero === source) : undefined;
  if (move.spell && !spell) return false;
  if (spell && (spell.cost > fight.charge || fight.spells.includes(spell.id) || fight.spent.includes('spell/' + spell.id))) return false;
  const face = spell ? (move.alt ? spell.alt : spell.face) : availableFace(fight,ctx,source);
  if (!face || !legalTargets(fight,face,source,!!spell).includes(target)) return false;
  if (spell) {
    fight.charge -= spell.cost;
    fight.spells.push(spell.id);
    if (spell.once) fight.spent.push('spell/' + spell.id);
    for (const foe of fight.foes.filter(living)) {
      const [bottom]=positional('bottom',fight.team);
      if (bottom!==undefined && ability(foe,'spellCost')) hitHero(fight,ctx,bottom,spell.cost,true);
    }
    playFace(fight,ctx,face,source,target,true,true);
    for (const foe of fight.foes.filter(living)) {
      const amount=strength(foe,'afterSpell');
      if (amount) livingIndices(fight.team).forEach(i=>hitHero(fight,ctx,i,amount,true));
    }
    trigger(fight,ctx,source,'cast');
  } else useDie(fight,ctx,face,source,target);
  boundedLog(fight, ctx.heroes[source].name + ' · ' + (spell?.name ?? face.kind));
  return true;
}

export function planned(fight: Fight, ctx: Context): Fight {
  const preview = structuredClone(fight);
  for (const move of fight.queue) {
    if (battleEnded(preview)) break;
    applyMove(preview,ctx,move);
  }
  preview.queue = [];
  return preview;
}

export function queueMove(fight: Fight, ctx: Context, move: Move): Fight | undefined {
  if (fight.stage !== 'act') return;
  const draft=planned(fight,ctx);
  if (battleEnded(draft) || !applyMove(draft,ctx,move)) return;
  fight.queue.push(move);
  return draft;
}

function recover(unit:Unit,pips:number) {
  if (living(unit)) unit.hp=Math.min(unit.max,unit.hp+pips);
}

function applyEnemyStatus(face:EnemyFace,target:Unit,pips:number) {
  const severity=Math.max(0,pips-(target.cleansed??0));
  if (has(face,'poison')) target.poison+=severity;
  if (has(face,'weak')) target.weak+=severity;
  if (has(face,'petrify')) petrify(target,severity);
  if (severity>0 && !target.cleansed) for (const tag of face.tags??[]) {
    const effect=inflicted[tag];
    if (effect) target.inflicted=[...new Set([...(target.inflicted??[]),effect])];
  }
}

function actEnemy(fight:Fight,ctx:Context,index:number,intent:EnemyIntent,incoming:number[],events:boolean) {
  const enemy=fight.foes[index];
  if (!living(enemy)) return;
  const face=combatEnemyDie(fight,index)[enemy.rolled];
  if (enemy.skipped || enemy.stunThrough===fight.turn) intent.state='staggered';
  else if (enemy.rolled<0) intent.state='pending';
  else if (!face || face.kind==='blank') intent.state='blank';
  else {
    const tags=new Set(face.tags);
    let pips=Math.max(0,face.pips+enemy.boost+(enemy.positivePips??0)
      +auraStrength(fight,'enemyPips')-enemy.weak);
    if (tags.has('armored')) pips+=enemy.guard;
    if (tags.has('era')) pips+=fight.turn-1;
    if (tags.has('spite')) pips+=fight.team.filter(hero=>living(hero)&&hero.hp<hero.max).length;
    intent.value=pips;
    const hit={ctx,enemy:index,events};
    const source=face.targeting==='self';
    const heal=face.kind==='heal';
    if (face.kind==='summon' && face.summon) {
      intent.state='summon';
      enqueueEnemy(fight,face.summon,pips,index);
    } else if (heal) {
      intent.state='heal';
      intent.allies=source?[index]:enemy.targets.filter(i=>living(fight.foes[i]));
      for (const target of intent.allies) {
        const ally=fight.foes[target];
        recover(ally,pips);
        if (tags.has('vitality')) ally.max+=pips;
      }
    } else {
      intent.state='no-target';
      const single=!tags.has('group')&&!tags.has('cleave')&&!tags.has('descend')
        && !['outer','everyone'].includes(face.targeting??'');
      const redirect=enemy.interceptedBy;
      const redirected=redirect!==undefined && living(fight.team[redirect]);
      const aimedAt=redirected?[redirect]:enemy.targets;
      for (const aimed of aimedAt) {
        if (!living(fight.team[aimed])) continue;
        const interceptor=single ? fight.team.findIndex(hero=>hero.redirect&&living(hero)) : -1;
        const target=interceptor<0?aimed:interceptor;
        if (interceptor>=0) fight.team[interceptor].redirect=false;
        intent.redirected ||= redirected || target!==aimed;
        intent.targets.push(target);
        intent.state=face.kind==='kill'?'kill':'attack';
        const hero=fight.team[target];
        if (hero.dodge) continue;
        const hp=hero.hp;
        if (face.kind==='kill') {
          if (!hero.undying) hero.hp=0;
        } else hitHero(fight,ctx,target,pips,events);
        incoming[target]+=hp-hero.hp;
        if (living(hero)) applyEnemyStatus(face,hero,pips);
      }
      if (face.targeting==='everyone') {
        intent.allies=livingIndices(fight.foes);
        for (const target of intent.allies) {
          hitEnemy(fight,target,pips,false,true,hit);
          if (living(fight.foes[target])) applyEnemyStatus(face,fight.foes[target],pips);
        }
      }
    }
    if (intent.state!=='no-target') {
      if (tags.has('selfBlock')) enemy.guard+=pips;
      if (tags.has('selfHeal')) recover(enemy,pips);
      if (tags.has('reckless')) hitEnemy(fight,index,pips,false,false,hit);
      if (tags.has('death')) loseEnemyHp(fight,index,enemy.hp,hit,true);
      if (tags.has('once')) fight.spent.push('enemy-once/'+index+'/'+enemy.rolled);
      enemy.exerted=tags.has('exert');
    } else enemy.exerted=false;
  }
  if (intent.state==='blank'||intent.state==='staggered') enemy.exerted=false;
  enemy.skipped=false;
  enemy.weak=0;
  enemy.mark=0;
  fillEnemySlots(fight);
}

export function forecastEnemyTurn(draft: Fight, ctx: Context, events = true): { outcome:Fight; intents:EnemyIntent[]; incomingDamage:number[] } {
  const outcome=structuredClone(draft);
  fillEnemySlots(outcome);
  const incomingDamage=outcome.team.map(()=>0);
  // Prior enemy debuffs have finished affecting this turn's player actions.
  outcome.team.forEach(hero=>{hero.weak=0; hero.inflicted=[];});
  const intents:EnemyIntent[]=outcome.foes.map(()=>({targets:[],value:0,redirected:false,state:'down'}));
  if (battleEnded(outcome)) return {outcome,intents,incomingDamage};
  outcome.foes.forEach(enemy=>{if (!ability(enemy,'startGuard')) enemy.guard=0;});
  for (const index of enemyOrder(outcome)) {
    if (!outcome.team.some(living)) break;
    actEnemy(outcome,ctx,index,intents[index],incomingDamage,events);
  }
  const monsterWasHit=outcome.foes.some(enemy=>enemy.wasHit);
  outcome.foes.forEach((enemy,i)=>{
    if (!living(enemy)) return;
    const net=strength(enemy,'regen')-enemy.poison;
    if (net>0) recover(enemy,net);
    else if (net<0) loseEnemyHp(outcome,i,protectPips(enemy,-net),{ctx,events});
    if (!living(enemy)) return;
    const gong=strength(enemy,'gong');
    if (gong) {
      livingIndices(outcome.team).forEach(target=>hitHero(outcome,ctx,target,gong,events));
      hitEnemy(outcome,i,5,false,false,{ctx,events});
    }
    const plague=strength(enemy,'plague');
    if (plague) for (const hero of outcome.team) {
      hero.max=Math.max(1,hero.max-plague);
      hero.hp=Math.min(hero.hp,hero.max);
    }
    if (!anyAbility(outcome,'fleeGuard') && (strength(enemy,'loot') && draft.turn>=strength(enemy,'loot')
        || ability(enemy,'truce') && !monsterWasHit)) flee(enemy);
  });
  settleFlee(outcome);
  fillEnemySlots(outcome);
  if (battleEnded(outcome)) return {outcome,intents,incomingDamage};
  outcome.team.forEach((hero,index)=>{
    if (hero.poison && living(hero)) hitHero(outcome,ctx,index,hero.poison,events,true);
    if (events && !battleEnded(outcome)) trigger(outcome,ctx,index,'end');
  });
  return {outcome,intents,incomingDamage};
}

export function canEndTurn(draft: Fight, ctx: Context): boolean {
  return !draft.team.some((_,source) => {
    const face = availableFace(draft,ctx,source);
    return face && has(face,'mandatory') && legalTargets(draft,face,source).length > 0;
  });
}

export function enemyPhase(fight: Fight, ctx: Context): Fight {
  return forecastEnemyTurn(planned(fight,ctx),ctx).outcome;
}

export function nextTurn(fight: Fight,ctx: Context): void { beginTurn(fight,ctx); }
