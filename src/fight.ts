import { f } from './content.ts';
import { bones, encounter } from './enemies.ts';
import { diceFaces, equipmentAt, health, maximum, spellsFor } from './equipment.ts';
import { rng } from './random.ts';
import type { Enemy, EnemyFace, EnemyIntent, Face, Fight, Hero, Moment, Move, Rank, Tag, Unit } from './types.ts';

const hostile = new Set<Face['kind']>(['hit', 'mark', 'poison', 'weak', 'kill', 'stun', 'taunt']);
const self = new Set<Face['kind']>(['charge', 'dodge', 'reroll']);
export const isHostile = (face: Face) => face.kind === 'keyword' ? face.target === 'enemy' : hostile.has(face.kind);
export const isSelf = (face: Face) => self.has(face.kind);
const has = (face: Face, tag: NonNullable<Face['tags']>[number]) => face.tags?.includes(tag) ?? false;
const living = (unit: Unit) => unit.hp > 0;
export const hasEnemies = (fight: Fight) => (fight.pendingBones ?? 0) > 0 || fight.foes.some(living);
export const battleEnded = (fight: Fight) => !fight.team.some(living) || !hasEnemies(fight);

// Foe indices stay stable for queued actions and saves. Summons enter at the front.
export function enemyOrder(fight: Fight): number[] {
  return fight.foes.map((_,i) => i).sort((a,b) =>
    Number(!!fight.foes[b].summoned) - Number(!!fight.foes[a].summoned) ||
    (fight.foes[a].summoned ? b-a : a-b));
}

function adjacentEnemies(fight: Fight, index: number) {
  const formation = enemyOrder(fight).filter(i => i === index || living(fight.foes[i]));
  const position = formation.indexOf(index);
  return [formation[position-1],formation[position+1]];
}

const exhaustKey = (source: number, slot: number) => 'once/' + source + '/' + slot;
function combatFace(fight: Fight, ctx: Context, source: number, slot: number): Face | undefined {
  const printed = ctx.dice[source]?.[slot];
  if (!printed) return;
  const actor = fight.team[source];
  if (actor.skipped || fight.spent.includes(exhaustKey(source,slot))) return f('blank');
  const face = has(printed,'stasis') ? printed : fight.duplicated ?? printed;
  const {tags:printedTags,...base} = face;
  const legacyGrant = face.kind === 'grant' && !face.grants;
  const tags = new Set(legacyGrant ? [] : printedTags);
  if (!has(printed,'stasis')) {
    for (const tag of [...(has(printed,'enduring') ? printed.tags ?? [] : []), ...(actor.granted ?? []), ...(actor.inflicted ?? [])]) {
      tags.add(tag);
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

function fillEnemySlots(fight: Fight): void {
  let openSlots = 4 - fight.foes.filter(living).length;
  while (openSlots > 0 && (fight.pendingBones ?? 0) > 0) {
    fight.foes.push({
      ...unit(bones.hp,bones.hp), name:bones.name, icon:bones.icon, dice:bones.dice,
      key:'enemy-'+fight.foes.length, summoned:true, rolled:-1, targets:[],
    });
    fight.pendingBones = (fight.pendingBones ?? 0) - 1;
    openSlots--;
  }
}

type Context = {
  heroes: Hero[]; dice: Face[][]; seed: string; act: number; room: string;
  equipment: ReturnType<typeof equipmentAt>[]; spells: ReturnType<typeof spellsFor>;
};
export const context = (heroes: Hero[], seed: string, act: number, room: string): Context =>
  ({ heroes, dice: diceFaces(heroes), seed, act, room, equipment: heroes.map((_, index) => equipmentAt(heroes,index)), spells: spellsFor(heroes) });

export function startFight(ctx: Context, rank: Rank, content: number, floor: number): Fight {
  const entry = ctx.heroes.map((_, hero) => health(ctx.heroes, hero));
  const team = entry.map((hp, i) => unit(hp, maximum(ctx.heroes, i)));
  const foes: Enemy[] = encounter(ctx.act, rank, content, floor).map(({ name, icon, hp, dice, backRow }, i) => ({
    ...unit(hp, hp), key: 'enemy-' + i, name, icon, dice, ...(backRow ? {backRow} : {}),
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

export function combatEnemyDie(fight: Fight, index: number): EnemyFace[] {
  const enemy = fight.foes[index];
  return enemy.dice.map((face,slot) => enemy.exerted || fight.spent.includes('enemy-once/'+index+'/'+slot)
    ? {...face,kind:'blank',pips:0,tags:undefined} : face);
}

function rollEnemy(fight: Fight, ctx: Context, enemy: Enemy, index:number) {
  if (!living(enemy)) {
    enemy.rolled=-1;
    enemy.targets=[];
    return;
  }
  const key=ctx.seed+'/'+ctx.act+'/'+ctx.room+'/'+fight.turn+'/'+index;
  enemy.rolled=rng(key+'/enemy-die')(6);
  enemy.targets = enemyTargets(combatEnemyDie(fight,index)[enemy.rolled],fight.team,rng(key+'/enemy-target'));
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
    hero.inflicted = [];
    hero.cleansed = 0;
    hero.redirect = false;
    hero.skipped = fight.exert[i];
    fight.exert[i] = false;
  });
  fight.foes.forEach((enemy, i) => {
    rollEnemy(fight, ctx, enemy, i);
    enemy.boost = 0;
    enemy.inflicted = [];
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

export function legalTargets(fight: Fight, face: Face, source: number): number[] {
  if (face.kind === 'blank') return [];
  if (isSelf(face)) return [source];
  const pool = isHostile(face) ? fight.foes : fight.team;
  const front = isHostile(face) && fight.foes.some(enemy => living(enemy) && !enemy.backRow);
  let targets = pool.flatMap((entry, i) => {
    const accessible = !front || has(face,'ranged') || has(face,'group') || !fight.foes[i]?.backRow;
    const valid = living(entry) && accessible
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

function valueFor(face: Face, fight: Fight, source: number, target: Unit, ctx?: Context): number {
  const caster = fight.team[source];
  const previous = fight.previous?.at(-1);
  const targetIndex = (isHostile(face) ? fight.foes : fight.team).indexOf(target);
  let pips = face.pips + caster.boost + (caster.permanentBoost ?? 0);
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
  if (pips > 0) unit.inflicted = [];
  unit.cleansed = (unit.cleansed ?? 0) + pips;
}

const inflicted: Partial<Record<Tag,Tag>> = {inflictPain:'reckless',inflictExert:'exert',inflictSingleUse:'once'};

function loseEnemyHp(fight: Fight, index: number, amount: number): void {
  const enemy = fight.foes[index];
  if (!living(enemy)) return;
  enemy.hp = Math.max(0,enemy.hp-amount);
  if (enemy.summoned && !living(enemy)) {
    for (const i of adjacentEnemies(fight,index)) if (i !== undefined) hitEnemy(fight,i,1);
  }
}

function hitEnemy(fight: Fight, index: number, amount: number, pierce = false, vulnerable = true): void {
  const enemy = fight.foes[index];
  if (!living(enemy) || amount <= 0) return;
  const damage = amount + (vulnerable ? enemy.mark : 0);
  const block = pierce ? 0 : Math.min(enemy.guard,damage);
  enemy.guard -= block;
  loseEnemyHp(fight,index,damage-block);
}

function playFace(fight: Fight, ctx: Context, face: Face, source: number, index: number, events = true) {
  const actor = fight.team[source];
  const enemySide = isHostile(face);
  const pool = enemySide ? fight.foes : fight.team;
  const primary = pool[index];
  const pips = valueFor(face,fight,source,primary,ctx);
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
    fight.pendingBones = (fight.pendingBones ?? 0) + 1;
    fillEnemySlots(fight);
  }
  const danger = has(face,'onRescue') ? forecastEnemyTurn(fight,ctx,false).outcome.team.map(hero => !living(hero)) : undefined;
  const effects = new Set([...(face.tags ?? []),...(face.effects ?? [])]);
  for (const {entry,target,hostile} of targets) {
    if (!living(entry)) continue;
    const value = entry === primary ? pips : valueFor(face,fight,source,entry,ctx);
    switch (face.kind) {
      case 'hit':
        if (hostile) {
          const hit = has(face,'execute') && entry.hp <= value + 1 ? entry.hp : value;
          hitEnemy(fight,target,hit,has(face,'pierce'));
        } else hitHero(fight,ctx,target,value,events);
        break;
      case 'block': entry.guard += value; break;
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
      case 'kill': if (entry.hp <= value) loseEnemyHp(fight,target,entry.hp); break;
      case 'stun': entry.skipped = true; break;
      case 'grant': entry.granted = [...new Set([...(entry.granted ?? []),...(face.grants ?? [])])]; break;
      case 'keyword': case 'blank': break;
    }
    if (effects.has('damageEffect')) {
      if (hostile) hitEnemy(fight,target,value,has(face,'pierce'));
      else hitHero(fight,ctx,target,value,events);
    }
    if (effects.has('shieldEffect')) entry.guard += value;
    if (effects.has('poison') && face.kind !== 'poison') entry.poison += value;
    if (has(face,'weak') && face.kind !== 'weak') entry.weak += value;
    if (has(face,'mark') && face.kind !== 'mark') entry.mark += value;
    if (effects.has('cleanse') && face.kind !== 'cleanse') cleanse(entry,value);
    if (has(face,'smith')) entry.smith = (entry.smith ?? 0) + value;
    if (has(face,'permaBoost')) entry.permanentBoost = (entry.permanentBoost ?? 0) + value;
    if (has(face,'fierce') && hostile && entry.hp <= value) loseEnemyHp(fight,target,entry.hp);
    if (has(face,'stagger') && hostile && entry.hp <= value * 2) entry.skipped = true;
    if (has(face,'retaliate') && !hostile) fight.foes.forEach((enemy,i) => {
      if (living(enemy) && !enemy.skipped && (enemy.interceptedBy !== undefined ? enemy.interceptedBy === target : enemy.targets.includes(target))) hitEnemy(fight,i,value);
    });
    for (const tag of face.tags ?? []) {
      const effect = inflicted[tag];
      if (effect) entry.inflicted = [...new Set([...(entry.inflicted ?? []),effect])];
    }
    if (events && hostile && !living(entry)) trigger(fight,ctx,source,'kill');
  }
  if (has(face,'selfBlock') || has(face,'dual')) actor.guard += pips;
  if (has(face,'selfCleanse')) cleanse(actor,pips);
  if (has(face,'charge') && face.kind !== 'charge') fight.charge += pips;
  if (has(face,'reckless')) hitHero(fight,ctx,source,pips,events);
  if (has(face,'exert')) fight.exert[source] = true;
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
  if (!face || !legalTargets(fight,face,source).includes(target)) return false;
  if (spell) {
    fight.charge -= spell.cost;
    fight.spells.push(spell.id);
    if (spell.once) fight.spent.push('spell/' + spell.id);
    playFace(fight,ctx,face,source,target);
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

export function forecastEnemyTurn(draft: Fight, ctx: Context, events = true): { outcome:Fight; intents:EnemyIntent[]; incomingDamage:number[] } {
  const outcome = structuredClone(draft);
  fillEnemySlots(outcome);
  const incomingDamage = outcome.team.map(() => 0);
  // Player Weak expires after their actions. Enemy attacks can apply it for the next turn.
  outcome.team.forEach(hero => { hero.weak = 0; });
  const intents:EnemyIntent[] = outcome.foes.map(() => ({
    targets:[],value:0,redirected:false,state:'down',
  }));
  if (battleEnded(outcome)) return {outcome,intents,incomingDamage};
  for (const index of enemyOrder(outcome)) {
    const enemy = outcome.foes[index];
    if (!living(enemy)) continue;
    const intent=intents[index];
    const face=combatEnemyDie(outcome,index)[enemy.rolled];
    enemy.guard=0;
    if (enemy.skipped) intent.state='staggered';
    else if (enemy.summoned && enemy.rolled < 0) intent.state='pending';
    else if (!face || face.kind==='blank') intent.state='blank';
    else {
      intent.value=Math.max(0,face.pips-enemy.weak);
      intent.state='no-target';
      const single=!has(face,'group')&&!has(face,'cleave');
      const redirect = enemy.interceptedBy;
      const redirected = redirect !== undefined && living(outcome.team[redirect]);
      const aimedAt = redirected ? [redirect] : enemy.targets;
      for (const aimed of aimedAt) {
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
        if (redirected) intent.redirected = true;
        if (hero.dodge) continue;
        const hp = hero.hp;
        hitHero(outcome,ctx,target,intent.value,events);
        incomingDamage[target] += hp - hero.hp;
        if (!living(hero)) continue;
        if (has(face,'poison')) hero.poison+=Math.max(0,intent.value-(hero.cleansed ?? 0));
        if (intent.value && has(face,'weak')) hero.weak+=Math.max(0,intent.value-(hero.cleansed ?? 0));
      }
      if (has(face,'selfBlock') && intent.state==='attack') enemy.guard+=intent.value;
      if (intent.state === 'attack' && enemy.inflicted?.includes('reckless')) {
        hitEnemy(outcome,index,intent.value,false,false);
      }
      if (intent.state === 'attack' && enemy.inflicted?.includes('once')) outcome.spent.push('enemy-once/'+index+'/'+enemy.rolled);
    }
    enemy.exerted = !!enemy.inflicted?.includes('exert') && intent.state === 'attack';
    enemy.skipped = false;
    enemy.weak = 0;
    enemy.mark = 0;
  }
  outcome.foes.forEach((enemy,i) => loseEnemyHp(outcome,i,enemy.poison));
  fillEnemySlots(outcome);
  if (battleEnded(outcome)) return {outcome,intents,incomingDamage};
  outcome.team.forEach((hero, index) => {
    if (hero.poison && living(hero)) {
      hitHero(outcome,ctx,index,hero.poison,events,true);
    }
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
