import { f } from './content.ts';
import { encounter } from './enemies.ts';
import { diceFaces, equipmentAt, health, maximum, spellsFor } from './equipment.ts';
import { rng } from './random.ts';
import type { Enemy, EnemyFace, EnemyIntent, Face, Fight, Hero, Moment, Move, Rank, Unit } from './types.ts';

const hostile = new Set<Face['kind']>(['hit', 'mark', 'poison', 'weak']);
const self = new Set<Face['kind']>(['charge', 'dodge', 'reroll']);
export const isHostile = (face: Face) => hostile.has(face.kind);
export const isSelf = (face: Face) => self.has(face.kind);
const has = (face: Face, tag: NonNullable<Face['tags']>[number]) => face.tags?.includes(tag) ?? false;
const living = (unit: Unit) => unit.hp > 0;
export const battleEnded = (fight: Fight) => !fight.team.some(living) || !fight.foes.some(living);

const exhaustKey = (source: number, slot: number) => 'once/' + source + '/' + slot;
function combatFace(fight: Fight, ctx: Context, source: number, slot: number): Face | undefined {
  const face=ctx.dice[source]?.[slot];
  return face && fight.spent.includes(exhaustKey(source,slot)) ? f('blank') : face;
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

type Context = {
  heroes: Hero[]; dice: Face[][]; seed: string; act: number; room: string;
  equipment: ReturnType<typeof equipmentAt>[]; spells: ReturnType<typeof spellsFor>;
};
export const context = (heroes: Hero[], seed: string, act: number, room: string): Context =>
  ({ heroes, dice: diceFaces(heroes), seed, act, room, equipment: heroes.map((_, index) => equipmentAt(heroes,index)), spells: spellsFor(heroes) });

export function startFight(ctx: Context, rank: Rank, content: number, floor: number): Fight {
  const entry = ctx.heroes.map((_, hero) => health(ctx.heroes, hero));
  const team = entry.map((hp, i) => unit(hp, maximum(ctx.heroes, i)));
  const foes: Enemy[] = encounter(ctx.act, rank, content, floor).map(({ name, icon, hp, dice }, i) => ({
    ...unit(hp, hp), key: 'enemy-' + i, name, icon, dice,
    rolled:-1, targets:[],
  }));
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
  if (face.kind==='blank') return [];
  const alive=team.flatMap((hero,index)=>living(hero)?[index]:[]);
  if (!alive.length || has(face,'group')) return alive;
  const strongest=has(face,'heavy');
  const weakest=has(face,'light');
  const hp=alive.map(index=>team[index].hp);
  const wanted=strongest?Math.max(...hp):Math.min(...hp);
  const eligible=strongest||weakest?alive.filter(index=>team[index].hp===wanted):alive;
  const primary=eligible[draw(eligible.length)];
  return has(face,'cleave')?[primary,...[primary-1,primary+1].filter(index=>alive.includes(index))]:[primary];
}

function rollEnemy(fight: Fight, ctx: Context, enemy: Enemy, index:number) {
  if (!living(enemy)) {
    enemy.rolled=-1;
    enemy.targets=[];
    return;
  }
  const key=ctx.seed+'/'+ctx.act+'/'+ctx.room+'/'+fight.turn+'/'+index;
  enemy.rolled=rng(key+'/enemy-die')(6);
  enemy.targets=enemyTargets(enemy.dice[enemy.rolled],fight.team,rng(key+'/enemy-target'));
}

function beginTurn(fight: Fight, ctx: Context): void {
  fight.turn++;
  fight.rerolls = 2 + (fight.spent.includes('next-roll') ? 1 : 0);
  fight.spent = fight.spent.filter(key => key !== 'next-roll');
  fight.charge = Math.min(3, fight.charge + fight.reserved);
  fight.reserved = 0;
  fight.stage = 'roll';
  fight.last = null;
  fight.rolled = ctx.heroes.map(() => -1);
  fight.locked = ctx.heroes.map(() => false);
  fight.used = ctx.heroes.map(() => 0);
  fight.spells = [];
  fight.queue = [];
  fight.triggers = fight.triggers.filter(id => id.startsWith('fight/'));
  fight.team.forEach((hero, i) => {
    hero.guard = (combatDie(fight,ctx,i).some(face => has(face, 'guardHigh')) ? Math.min(2, hero.guard) : 0);
    hero.dodge = false;
    hero.redirect = false;
    hero.skipped = fight.exert[i];
    fight.exert[i] = false;
  });
  fight.foes.forEach((enemy, i) => {
    rollEnemy(fight, ctx, enemy, i);
    enemy.boost = 0;
  });
  ctx.heroes.forEach((_, i) => { if (!battleEnded(fight)) trigger(fight, ctx, i, 'turn'); });
}

export function roll(fight: Fight, ctx: Context): boolean {
  if (fight.stage !== 'roll') return false;
  const initial = !fight.rolled.some(slot => slot >= 0);
  if (!initial && (!fight.rerolls || !fight.team.some((hero, i) => living(hero) && !hero.skipped && !fight.locked[i]))) return false;
  if (!initial) fight.rerolls--;
  const count = initial ? 'first' : String(fight.rerolls);
  for (const [index,hero] of fight.team.entries()) {
    if (battleEnded(fight)) break;
    if (!living(hero) || hero.skipped || fight.locked[index]) continue;
    const draw = rng(ctx.seed + '/roll/' + ctx.act + '/' + ctx.room + '/' + fight.turn + '/' + count + '/' + index);
    const slot = draw(6);
    fight.rolled[index] = slot;
    const face = combatFace(fight,ctx,index,slot)!;
    if (has(face, 'lock')) fight.locked[index] = true;
    trigger(fight, ctx, index, 'roll');
    if (battleEnded(fight)) break;
    if (face.kind === 'blank') trigger(fight, ctx, index, 'blank');
    if (battleEnded(fight)) break;
    const cantripKey = 'cantrip/' + fight.turn + '/' + index;
    if (has(face, 'cantrip') && !fight.spent.includes(cantripKey) && living(fight.team[index])) {
      const target = legalTargets(fight, face, index)[0];
      if (target !== undefined) {
        fight.spent.push(cantripKey);
        if (has(face,'once')) fight.spent.push(exhaustKey(index,slot));
        playFace(fight, ctx, face, index, target);
      }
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

export function legalTargets(fight: Fight, face: Face, source: number): number[] {
  if (face.kind === 'blank') return [];
  if (isSelf(face)) return [source];
  const pool = isHostile(face) ? fight.foes : fight.team;
  let targets = pool.flatMap((entry, i) => {
    const valid = living(entry);
    return valid && (face.kind !== 'refresh' || i !== source) ? [i] : [];
  });
  if (targets.length && (has(face, 'heavy') || has(face, 'light'))) {
    const ordered = [...targets].sort((a,b) => pool[b].hp - pool[a].hp);
    const hp = pool[has(face,'heavy') ? ordered[0] : ordered[ordered.length - 1]].hp;
    targets = targets.filter(index => pool[index].hp === hp);
  }
  return targets;
}

function valueFor(face: Face, fight: Fight, source: number, target: Unit): number {
  const caster = fight.team[source];
  let pips = face.pips + caster.boost;
  if (has(face,'growth')) pips += Math.min(2, fight.turn - 1);
  if (has(face,'decay')) pips -= Math.min(2, fight.turn - 1);
  if (has(face,'opening') && target.hp === target.max) pips += 2;
  if (has(face,'finish') && target.hp * 2 <= target.max) pips += 2;
  if (has(face,'full') && caster.hp === caster.max) pips += 1;
  if (has(face,'wounded') && caster.hp * 2 <= caster.max) pips += 2;
  if (has(face,'follow') && fight.last?.kind === face.kind) pips += 2;
  if (has(face,'pair') && fight.last?.pips === face.pips) pips += 2;
  if (has(face,'charged')) pips += fight.charge;
  if (has(face,'armored')) pips += Math.min(2, caster.guard);
  if (has(face,'spite')) pips += Math.min(2, fight.team.filter(hero => hero.hp < hero.max).length);
  if (has(face,'fresh') && !fight.last) pips += 1;
  if (face.kind === 'hit') pips -= caster.weak;
  return Math.max(0, Math.min(13, pips));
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
  target.hp = Math.max(0, target.hp - (amount - block));
  if (events) {
    if (block > 0) trigger(fight, ctx, index, 'block');
    if (amount > block) trigger(fight, ctx, index, living(target) ? 'damage' : 'down');
  }
}

function playFace(fight: Fight, ctx: Context, face: Face, source: number, index: number, events = true): void {
  const pool = isHostile(face) ? fight.foes : fight.team;
  const legal = legalTargets(fight,face,source);
  const indices = has(face,'group') && !isSelf(face) ? legal
    : has(face,'cleave') ? [index, ...[index-1,index+1].filter(i => legal.includes(i))] : [index];
  for (const target of indices) {
    const entry = pool[target];
    if (!entry) continue;
    const pips = valueFor(face, fight, source, entry);
    switch (face.kind) {
      case 'hit': {
        const hit = has(face,'execute') && entry.hp <= pips + 1 ? entry.hp : pips;
        const damage = hit > 0 ? hit + entry.mark : 0;
        if (hit > 0) entry.mark = 0;
        const block = has(face,'pierce') ? 0 : Math.min(entry.guard, damage);
        entry.guard -= block;
        entry.hp = Math.max(0, entry.hp - damage + block);
        if (events && !living(entry)) trigger(fight,ctx,source,'kill');
        break;
      }
      case 'block':
        entry.guard += pips;
        if (has(face,'retaliate')) for (const enemy of fight.foes.filter(foe => living(foe) && foe.targets.includes(target))) {
          enemy.hp = Math.max(0,enemy.hp - Math.min(2,pips));
        }
        break;
      case 'charge':
        if (has(face,'channel')) fight.reserved = Math.min(3, fight.reserved + pips);
        else fight.charge = Math.min(3, fight.charge + pips);
        break;
      case 'mark': entry.mark = Math.max(entry.mark, pips); break;
      case 'poison': entry.poison += pips; break;
      case 'weak': entry.weak = Math.max(entry.weak, pips); break;
      case 'boost': entry.boost = Math.min(3, entry.boost + pips); break;
      case 'refresh': fight.used[target] = Math.max(0, fight.used[target] - 1); break;
      case 'cleanse': entry.poison = Math.max(0, entry.poison - pips); entry.weak = 0; break;
      case 'redirect': fight.team[source].redirect = true; break;
      case 'dodge': entry.dodge = true; break;
      case 'reroll': if (!fight.spent.includes('next-roll')) fight.spent.push('next-roll'); break;
      case 'blank': break;
    }
    if (has(face,'poison') && isHostile(face)) entry.poison += Math.min(2,pips);
    if (has(face,'weak') && isHostile(face)) entry.weak = Math.max(entry.weak, Math.min(2,pips));
    if (has(face,'mark') && isHostile(face)) entry.mark = Math.max(entry.mark, Math.min(2,pips));
    if (has(face,'cleanse') && !isHostile(face)) { entry.poison = 0; entry.weak = 0; }
    if (has(face,'stagger') && isHostile(face) && entry.hp <= pips * 2) entry.skipped = true;
    if (has(face,'onRescue') && !isHostile(face) && entry.hp <= 2) entry.guard += 2;
  }
  const actor = fight.team[source];
  if (has(face,'selfBlock') || has(face,'dual')) actor.guard += Math.min(face.pips,2);
  if (has(face,'charge') && face.kind !== 'charge') fight.charge = Math.min(3, fight.charge + 1);
  if (has(face,'reckless')) hitHero(fight,ctx,source,1,events,true);
  if (has(face,'exert')) fight.exert[source] = true;
  if (events && (has(face,'echo') || has(face,'execute')) &&
      (has(face,'echo') || (pool[index] && !living(pool[index]))) && face.kind !== 'refresh') {
    const limit = 'extra/' + fight.turn + '/' + source;
    if (!fight.spent.includes(limit)) {
      fight.spent.push(limit);
      if (has(face,'echo') && pool[index] && living(pool[index])) {
        playFace(fight,ctx,f(face.kind,Math.max(1,Math.floor(face.pips/2))),source,index,false);
      } else if (face.kind === 'hit' && !living(pool[index])) {
        const next = fight.foes.findIndex(living);
        if (next >= 0) playFace(fight,ctx,f('hit',1),source,next,false);
      }
    }
  }
}

export function availableFace(fight: Fight, ctx: Context, source: number): Face | undefined {
  const slot = fight.rolled[source];
  if (slot < 0 || !fight.team[source] || fight.team[source].skipped || !living(fight.team[source]) || fight.used[source] > 0) return;
  const face = combatFace(fight,ctx,source,slot);
  if (!face || face.kind === 'blank' || has(face,'cantrip')) return;
  return face;
}

function applyMove(fight: Fight, ctx: Context, move: Move): boolean {
  const { source, target } = move;
  if (!fight.team[source] || !living(fight.team[source])) return false;
  const spell = move.spell ? ctx.spells.find(item => item.id === move.spell && item.hero === source) : undefined;
  if (move.spell && !spell) return false;
  if (spell && (spell.cost > fight.charge || fight.spells.includes(spell.id) || fight.spent.includes('spell/' + spell.id))) return false;
  const face = spell ? (move.alt ? spell.alt : spell.face) : availableFace(fight,ctx,source);
  if (!face || !legalTargets(fight,face,source).includes(target)) return false;
  if (spell) {
    fight.charge -= spell.cost;
    fight.spells.push(spell.id);
    if (spell.once) fight.spent.push('spell/' + spell.id);
  } else {
    fight.used[source]++;
    if (has(face,'once')) fight.spent.push(exhaustKey(source,fight.rolled[source]));
  }
  playFace(fight,ctx,face,source,target);
  if (spell) trigger(fight,ctx,source,'cast');
  fight.team[source].boost = 0;
  fight.last = face;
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

export function forecastEnemyTurn(draft: Fight, ctx: Context): { outcome:Fight; intents:EnemyIntent[] } {
  const outcome = structuredClone(draft);
  const intents:EnemyIntent[] = outcome.foes.map(() => ({
    targets:[],value:0,redirected:false,state:'down',
  }));
  if (!outcome.team.some(living) || !outcome.foes.some(living)) return {outcome,intents};
  outcome.foes.forEach(enemy => {
    if (!living(enemy) || !enemy.poison) return;
    enemy.hp = Math.max(0, enemy.hp - enemy.poison);
    enemy.poison--;
  });
  if (!outcome.foes.some(living)) return {outcome,intents};
  outcome.foes.forEach((enemy,index) => {
    if (!living(enemy)) return;
    const intent=intents[index];
    const face=enemy.dice[enemy.rolled];
    enemy.guard=0;
    if (enemy.skipped) intent.state='staggered';
    else if (!face || face.kind==='blank') intent.state='blank';
    else {
      intent.value=Math.max(0,face.pips-enemy.weak);
      intent.state='no-target';
      const single=!has(face,'group')&&!has(face,'cleave');
      for (const aimed of enemy.targets) {
        if (!living(outcome.team[aimed])) continue;
        const interceptor=single?outcome.team.findIndex(hero=>hero.redirect&&living(hero)):-1;
        const target=interceptor<0?aimed:interceptor;
        if (interceptor>=0) {
          outcome.team[interceptor].redirect=false;
          intent.redirected=target!==aimed;
        }
        intent.targets.push(target);
        intent.state='attack';
        const hero=outcome.team[target];
        hitHero(outcome,ctx,target,intent.value,true);
        if (!living(hero)) continue;
        if (has(face,'poison')) hero.poison+=intent.value;
        if (intent.value && has(face,'weak')) hero.weak=Math.max(hero.weak,intent.value+1);
      }
      if (has(face,'selfBlock') && intent.state==='attack') enemy.guard+=intent.value;
    }
    enemy.skipped=false;
    enemy.weak=Math.max(0,enemy.weak-1);
  });
  if (battleEnded(outcome)) return {outcome,intents};
  outcome.team.forEach((hero, index) => {
    if (battleEnded(outcome)) return;
    if (hero.poison && living(hero)) {
      hitHero(outcome,ctx,index,hero.poison,true,true);
      hero.poison--;
    }
    hero.weak = Math.max(0, hero.weak - 1);
    trigger(outcome,ctx,index,'end');
  });
  return {outcome,intents};
}

export function enemyPhase(fight: Fight, ctx: Context): Fight {
  return forecastEnemyTurn(planned(fight,ctx),ctx).outcome;
}

export function nextTurn(fight: Fight,ctx: Context): void { beginTurn(fight,ctx); }
