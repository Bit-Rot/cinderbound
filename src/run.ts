import { IMPRINTS, ITEMS, events, imprintAliases, imprintById, itemById, startingParty } from './content.ts';
import { assignEncounters, enemyById } from './enemies.ts';
import { health, maximum } from './equipment.ts';
import { battleEnded, canEndTurn, combatDie, context, enemyPhase, hasEnemies, nextTurn, planned, prepare, queueMove, roll, startFight } from './fight.ts';
import { generateMap } from './map.ts';
import { rng, sample } from './random.ts';
import { starterNameById } from './starting-party.ts';
import { imprintId, imprintLevels, type Hero, type ImprintLevel, type Move, type Rank, type Rarity, type Room, type Run } from './types.ts';

export const saveKey = 'cinderbound/v2';
export const prices = { imprint: 30, item: 55, treatment: 20 };
const rarityBands = ['common', 'uncommon', 'rare'] as const;
const actLevels = [2, 3, 4] as const;
const imprintPools = Object.fromEntries(imprintLevels.map(level => {
  const atLevel = IMPRINTS.filter(imprint => imprint.level === level);
  const byRarity = Object.fromEntries(rarityBands.map(rarity => [
    rarity, atLevel.filter(imprint => imprint.rarity === rarity).map(imprint => imprint.id),
  ])) as Record<Rarity, string[]>;
  return [level, { all: atLevel.map(imprint => imprint.id), byRarity }];
})) as Record<ImprintLevel, { all: string[]; byRarity: Record<Rarity, string[]> }>;

export function newRun(seed: string): Run {
  return {
    version: 2, seed, rng: 0, act: 0, room: null, map: generateMap(seed,0), visited: [],
    phase: 'map', heroes: startingParty(), gold: 0, inventory: [], fight: null, reward: null, shop: null, journal: [],
  };
}
function refreshDraft(run: Run): void {
  function refresh(prior: string[], pool: 'reward' | 'shop') {
    const level = actLevels[run.act];
    const { all, byRarity } = imprintPools[level];
    const used = new Set<string>();
    // Reserve surviving offers before drawing replacements for retired or merged IDs.
    const offers = prior.map(id => {
      const templateId = imprintById[id]?.templateId ?? imprintAliases[id];
      const match = templateId ? imprintById[imprintId(templateId, level)] : undefined;
      if (!match || used.has(match.id)) return { id: undefined, rarity: match?.rarity };
      used.add(match.id);
      return { id: match.id, rarity: match.rarity };
    });
    const draw = rng(run.seed+'/levelled-draft/'+pool+'/'+run.act+'/'+run.room+'/'+run.rng);
    return offers.flatMap(offer => {
      if (offer.id) return [offer.id];
      const sameRarity = offer.rarity ? byRarity[offer.rarity].filter(id => !used.has(id)) : [];
      const available = sameRarity.length ? sameRarity : all.filter(id => !used.has(id));
      if (!available.length) return [];
      const id = available[draw(available.length)];
      used.add(id);
      return [id];
    });
  }
  if (run.reward) run.reward.imprints = refresh(run.reward.imprints,'reward');
  if (run.shop) run.shop.imprints = refresh(run.shop.imprints,'shop');
}

export function loadRun(raw: string | null): Run | null {
  try {
    const value = raw && JSON.parse(raw) as Run;
    if (!value || value.version !== 2 || !value.heroes || !value.map || typeof value.seed !== 'string') return null;
    for (const hero of value.heroes) hero.name = starterNameById.get(hero.id) ?? hero.name;
    assignEncounters(value.map.rooms,value.seed,value.act);
    const fight=value.phase==='fight' ? value.fight : null;
    if (fight) {
      for (const foe of fight.foes) {
        const definition = foe.id && enemyById[foe.id];
        if (definition) foe.name = definition.name;
      }
      const draft=planned(fight,fightContext(value));
      if (battleEnded(draft)) {
        value.fight=draft;
        assess(value,draft);
      } else if (fight.rerolls===0) prepare(fight);
    }
    refreshDraft(value);
    return value;
  } catch { return null; }
}

export const currentRoom = (run: Run) => run.map.rooms.find(room => room.id === run.room);
export const choices = (run: Run): string[] => run.room ? currentRoom(run)?.next ?? [] : run.map.starts;
export const fightContext = (run: Run) => context(run.heroes,run.seed,run.act,run.room ?? '');
export const currentEvent = (run: Run) => events[(currentRoom(run)?.content ?? 0) % events.length];

export function imprintDraft(draw: (n: number) => number, elite: boolean, act: number): string[] {
  const poolByRarity = imprintPools[actLevels[act]].byRarity;
  const picks: string[] = [];
  for (let i = 0; i < 3; i++) {
    const chance = draw(100);
    const rarity = chance < (elite ? 60 : 65) ? 'common' : chance < (elite ? 90 : 92) ? 'uncommon' : 'rare';
    const candidates = poolByRarity[rarity].filter(id => !picks.includes(id));
    picks.push(candidates[draw(candidates.length)]);
  }
  return picks;
}

function rewardDraw(run: Run) {
  return rng(run.seed + '/reward/' + run.act + '/' + run.room + '/' + run.rng++);
}
function addNote(run: Run, note: string) {
  run.journal.push(note);
  if (run.journal.length > 48) run.journal.shift();
}

export function travel(run: Run, id: string): boolean {
  if (run.phase !== 'map' || !choices(run).includes(id)) return false;
  const room = run.map.rooms.find(entry => entry.id === id);
  if (!room) return false;
  run.room = id;
  run.visited.push(id);
  if (room.type === 'camp' || room.type === 'event') run.phase = room.type;
  else if (room.type === 'shop') {
    run.phase = 'shop';
    const draw = rewardDraw(run);
    run.shop = { imprints: imprintDraft(draw,false,run.act), items: sample(ITEMS,2,draw).map(item => item.id), treated: false };
  } else {
    run.phase = 'fight';
    run.fight = startFight(fightContext(run), room.type, room.content, room.floor, room.encounterId);
    assess(run,run.fight);
  }
  return true;
}

function leave(run: Run): void {
  run.phase = 'map';
  run.reward = null;
  run.shop = null;
}

function winFight(run: Run, rank: Rank): void {
  const fight = run.fight!;
  run.heroes.forEach((hero, index) => {
    // Equipment increases capacity. Taking it off or moving it never removes stored wounds.
    const end = fight.team[index].hp;
    if (end > 0) hero.wounds += Math.max(0, fight.entry[index] - end);
    else hero.wounds = Math.max(hero.wounds, maximum(run.heroes,index) - 1);
  });
  const treasures = fight.treasure ?? 0;
  if (treasures) {
    const draw = rewardDraw(run);
    for (let i=0;i<treasures;i++) run.inventory.push(ITEMS[draw(ITEMS.length)].id);
  }
  run.fight = null;
  if (rank === 'boss') {
    addNote(run, 'Act ' + (run.act+1) + ' · Boss defeated');
    if (run.act === 2) {
      run.phase = 'victory';
      return;
    }
    run.gold += 35;
    run.heroes.forEach(hero => hero.wounds = 0);
    run.act++;
    run.map = generateMap(run.seed,run.act);
    run.room = null;
    run.visited = [];
    leave(run);
    return;
  }
  const draw = rewardDraw(run);
  run.gold += rank === 'elite' ? 30 : 15;
  const item = rank === 'elite' ? ITEMS[draw(ITEMS.length)].id : null;
  if (item) run.inventory.push(item);
  run.reward = { imprints: imprintDraft(draw, rank === 'elite', run.act), item };
  run.phase = 'reward';
  addNote(run, rank === 'elite' ? 'Elite defeated' : 'Battle won');
}

function assess(run: Run, battle: NonNullable<Run['fight']>): boolean {
  if (!battle.team.some(hero => hero.hp > 0)) {
    run.phase = 'defeat';
    return true;
  }
  if (!hasEnemies(battle)) {
    winFight(run,battle.rank);
    return true;
  }
  return false;
}

export function rollDice(run: Run): boolean {
  if (run.phase !== 'fight' || !run.fight || !roll(run.fight,fightContext(run))) return false;
  if (!assess(run,run.fight) && run.fight.rerolls===0) prepare(run.fight);
  return true;
}
export function holdDie(run: Run, index: number): boolean {
  const fight = run.fight;
  if (run.phase !== 'fight' || !fight || fight.stage !== 'roll' || (fight.rolled[index] ?? -1) < 0 || fight.team[index].hp <= 0) return false;
  const face = combatDie(fight,fightContext(run),index)[fight.rolled[index]];
  if (face.tags?.includes('lock')) return false;
  fight.locked[index] = !fight.locked[index];
  return true;
}
export function setActions(run: Run): boolean {
  return run.phase === 'fight' && !!run.fight && prepare(run.fight);
}
export function act(run: Run, move: Move): boolean {
  if (run.phase !== 'fight' || !run.fight) return false;
  const draft=queueMove(run.fight,fightContext(run),move);
  if (!draft) return false;
  if (battleEnded(draft)) {
    run.fight=draft;
    assess(run,draft);
  }
  return true;
}
export function canUndo(fight: NonNullable<Run['fight']>): boolean {
  return fight.stage === 'act' && (fight.queue.length > 0 || (fight.rerolls > 0 && fight.rolled.some(slot => slot >= 0)));
}
export function undo(run: Run): boolean {
  const fight = run.fight;
  if (run.phase !== 'fight' || !fight || !canUndo(fight)) return false;
  if (fight.queue.length) fight.queue.pop();
  else fight.stage = 'roll';
  return true;
}
export function commit(run: Run): boolean {
  if (run.phase !== 'fight' || !run.fight || run.fight.stage !== 'act') return false;
  const ctx = fightContext(run);
  if (!canEndTurn(planned(run.fight,ctx),ctx)) return false;
  run.fight = enemyPhase(run.fight, ctx);
  if (!assess(run,run.fight)) {
    nextTurn(run.fight,ctx);
    assess(run,run.fight);
  }
  return true;
}

export function imprintPreview(hero: Hero, id: string): Hero | null {
  const imprint = imprintById[id];
  if (!imprint) return null;
  const faces = [...hero.faces];
  const upgrades = [...hero.upgrades];
  for (const { slot, face } of imprint.edits) {
    faces[slot] = face;
    upgrades[slot] = 0;
  }
  return { ...hero, faces, upgrades };
}

export function applyImprint(run: Run, id: string, hero: number): boolean {
  if (imprintById[id]?.level !== actLevels[run.act]) return false;
  const reward = run.phase === 'reward' && run.reward?.imprints.includes(id);
  const shop = run.phase === 'shop' && run.shop?.imprints.includes(id) && run.gold >= prices.imprint;
  const target = (reward || shop) && run.heroes[hero] && imprintPreview(run.heroes[hero],id);
  if (!target) return false;
  run.heroes[hero] = target;
  if (shop && run.shop) {
    run.gold -= prices.imprint;
    run.shop.imprints = run.shop.imprints.filter(entry => entry !== id);
  } else leave(run);
  addNote(run, target.name + ' · ' + imprintById[id].name);
  return true;
}
export function skip(run: Run): boolean {
  if (run.phase === 'reward' || run.phase === 'shop') {
    leave(run);
    return true;
  }
  return false;
}

export function camp(run: Run, hero?: number, slot?: number): boolean {
  if (run.phase !== 'camp') return false;
  if (hero === undefined) run.heroes.forEach(entry => entry.wounds = Math.max(0, entry.wounds - 3));
  else {
    const face = slot === undefined ? null : run.heroes[hero]?.faces[slot];
    if (slot === undefined || !face || face.kind === 'blank' || face.pips + run.heroes[hero].upgrades[slot] >= 9) return false;
    run.heroes[hero].upgrades[slot]++;
  }
  leave(run);
  return true;
}
export function treat(run: Run, hero: number): boolean {
  if (run.phase !== 'shop' || !run.shop || run.shop.treated || run.gold < prices.treatment || !run.heroes[hero]?.wounds) return false;
  run.heroes[hero].wounds = Math.max(0, run.heroes[hero].wounds - 4);
  run.shop.treated = true;
  run.gold -= prices.treatment;
  return true;
}
export function buy(run: Run, id: string): boolean {
  if (run.phase !== 'shop' || !run.shop?.items.includes(id) || run.gold < prices.item) return false;
  run.shop.items = run.shop.items.filter(entry => entry !== id);
  run.inventory.push(id);
  run.gold -= prices.item;
  return true;
}
export function chooseEvent(run: Run, first: boolean): boolean {
  if (run.phase !== 'event') return false;
  const event = currentEvent(run);
  if (event === events[0]) {
    if (first) run.gold += 20;
    else run.heroes.forEach(hero => hero.wounds = Math.max(0,hero.wounds-2));
  } else if (event === events[1] && first) {
    if (run.gold < 10) return false;
    run.gold -= 10;
    run.reward = { imprints: imprintDraft(rewardDraw(run), false, run.act), item: null };
    run.phase = 'reward';
    return true;
  } else if (event === events[2] && first) {
    run.gold += 35;
    run.heroes[0].wounds += Math.min(3,health(run.heroes,0) - 1);
  }
  leave(run);
  return true;
}

export type GearSlot = { hero: number; slot: number };
export type GearSource = { bag: number } | GearSlot;
const validSlot = (run: Run, slot: GearSlot) => !!run.heroes[slot.hero] && Number.isInteger(slot.slot) && slot.slot >= 0 && slot.slot < 3;
export const canEquip = (run: Run) => ['map','reward','shop','camp','event'].includes(run.phase);

export function moveGear(run: Run, source: GearSource, dest: GearSlot | null): boolean {
  if (!canEquip(run) || (dest && !validSlot(run,dest))) return false;
  if ('bag' in source) {
    const selection = run.inventory[source.bag];
    if (!dest || !selection || !itemById[selection]) return false;
    const prior = run.heroes[dest.hero].equipment[dest.slot];
    run.heroes[dest.hero].equipment[dest.slot] = selection;
    run.inventory.splice(source.bag,1);
    if (prior) run.inventory.push(prior);
  } else {
    if (!validSlot(run,source)) return false;
    const selection = run.heroes[source.hero].equipment[source.slot];
    if (!selection) return false;
    if (!dest) {
      run.heroes[source.hero].equipment[source.slot] = null;
      run.inventory.push(selection);
    } else {
      const prior = run.heroes[dest.hero].equipment[dest.slot];
      run.heroes[dest.hero].equipment[dest.slot] = selection;
      run.heroes[source.hero].equipment[source.slot] = prior;
    }
  }
  return true;
}
