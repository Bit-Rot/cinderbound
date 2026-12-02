export const kinds = ['hit', 'block', 'charge', 'mark', 'poison', 'weak', 'boost', 'refresh', 'cleanse', 'redirect', 'dodge', 'reroll', 'kill', 'stun', 'undying', 'taunt', 'grant', 'keyword', 'blank'] as const;
export type Kind = typeof kinds[number];

export const tags = ['cantrip', 'selfBlock', 'cleave', 'group', 'growth', 'decay', 'opening', 'finish', 'full', 'wounded', 'follow', 'pair', 'charged', 'armored', 'reckless', 'exert', 'once', 'echo', 'execute', 'poison', 'weak', 'mark', 'charge', 'cleanse', 'pierce', 'retaliate', 'channel', 'heavy', 'light', 'stagger', 'fresh', 'lock', 'guardHigh', 'spite', 'onRescue', 'dual',
  'ranged', 'chain', 'inspired', 'focus', 'trio', 'copycat', 'copyPips', 'duplicate',
  'doubleUse', 'quadUse', 'hyperUse', 'rampage', 'era', 'defy', 'plague', 'smith',
  'permaBoost', 'fierce', 'selfCleanse', 'stasis', 'descend', 'first', 'shifter',
  'inflictPain', 'inflictExert', 'inflictSingleUse', 'armoured', 'terminal', 'everyone', 'enduring', 'mandatory', 'boned', 'damageEffect', 'shieldEffect',
  'death', 'inflictDeath', 'petrify', 'selfHeal', 'vitality', 'possessed',
] as const;
export type Tag = typeof tags[number];
export type Face = {
  kind: Kind; pips: number; tags?: Tag[];
  grants?: Tag[]; effects?: Tag[]; target?: 'ally' | 'enemy';
};
export type Rarity = 'common' | 'uncommon' | 'rare';
export type Rank = 'normal' | 'elite' | 'boss';

export const imprintLevels = [1, 2, 3, 4] as const;
export type ImprintLevel = typeof imprintLevels[number];
export const imprintId = (templateId: string, level: ImprintLevel) => templateId + '-l' + level;
export const imprintName = (sourceKit: string, level: ImprintLevel) => sourceKit + ' · Lv. ' + level;
export type SourceImprint = { id: string; name: string; rarity: Rarity; edits: { slot: number; face: Face }[] };
export type Imprint = SourceImprint & { sourceKit: string; templateId: string; level: ImprintLevel };
export type ImprintTemplate = {
  id: string; sourceKit: string; rarity: Rarity; edits: { slot: number; face: Omit<Face, 'pips'> }[];
  pips: [number[], number[], number[], number[]];
};
export type ImprintCatalogue = { templates: ImprintTemplate[]; aliases: Record<string, string> };
export type Spell = { face: Face; cost: number; once?: boolean; alt?: Face };
export type Moment = 'start' | 'turn' | 'roll' | 'damage' | 'block' | 'kill' | 'down' | 'cast' | 'blank' | 'end';
export type GearEffect =
  | { op: 'face'; slots?: number[]; kind?: Kind; pip?: number; tag?: Tag; remove?: Tag | 'all'; filled?: boolean; minPips?: number }
  | { op: 'copy'; from: number; to: number; neighbor?: -1 | 1; typesOnly?: boolean }
  | { op: 'swap'; slots: number[] }
  | { op: 'pipShift'; from: number; to: number }
  | { op: 'hp'; value: number }
  | { op: 'trigger'; when: Moment; face: Face; limit: 'turn' | 'fight' }
  | { op: 'borrow'; neighbor?: -1 | 1 }
  | { op: 'spell'; spell: Spell };
export type Item = { id: string; name: string; effects: GearEffect[] };
export type Hero = { id: string; name: string; role: string; icon: string; color: string; max: number; wounds: number; faces: Face[]; equipment: (string | null)[]; upgrades: number[] };
export type Unit = { hp: number; max: number; guard: number; mark: number; poison: number; weak: number; boost: number; smith?: number; permanentBoost?: number; inflicted?: Tag[]; granted?: Tag[]; cleansed?: number; undying?: boolean; interceptedBy?: number; petrified?: (number | null)[]; dodge: boolean; redirect: boolean; skipped: boolean };
export type EnemyTargeting = 'party' | 'foes' | 'self' | 'everyone' | 'outer' | 'top' | 'middle' | 'bottom' | 'none';
export type EnemyFace = {
  kind: 'hit' | 'heal' | 'kill' | 'summon' | 'blank'; pips: number; tags?: Tag[];
  targeting?: EnemyTargeting; summon?: string;
  source: { monster: string; template: string; pips: number; file?: string; line?: number; keywords?: string[] };
};
export type DisplayFace = Face | EnemyFace;
export type EnemyDie = [EnemyFace,EnemyFace,EnemyFace,EnemyFace,EnemyFace,EnemyFace];
export const enemyTraits = [
  'burst','fleeKind','back','ghost','hpMana','spikes','stone','loot','spellImmune','fleeAlone','armour',
  'brittleHit','counterKill','deathPip','shieldFlee','startPoison','overkillFlee','startGuard','enemyPips',
  'truce','hpStun','hpSummon','hpPips','dicePip','hpAttack','regen','retreat','petrifyAttacker','deathHits',
  'heroKeyword','afterSpell','chip','hpKill','plague','mirror','spellCost','fleeGuard','gong','possess','era','heroPips',
] as const;
export type EnemyTraitKind = typeof enemyTraits[number];
export type EnemyTrait = { kind:EnemyTraitKind; value:number|string|(number|string)[] };
export type Enemy = Unit & {
  key: string; name: string; icon: string; dice: EnemyDie; rolled: number; targets: number[];
  id?: string; traits?: EnemyTrait[]; backRow?: boolean; exerted?: boolean; summoned?: boolean;
  position?: number; nextHpThreshold?: number; hits?: number; chipUsed?: boolean;
  immuneThrough?: number; stunThrough?: number; wasHit?: boolean; positivePips?: number; fled?: boolean;
};
export type EnemyIntent = {
  targets: number[]; allies?: number[]; value: number; redirected: boolean;
  state: 'attack' | 'heal' | 'summon' | 'kill' | 'blank' | 'down' | 'staggered' | 'no-target' | 'pending';
};
export type RoomType = Rank | 'camp' | 'event' | 'shop';
export type Room = { id: string; floor: number; lane: number; type: RoomType; next: string[]; content: number; encounterId?: string };
export type Map = { rooms: Room[]; starts: string[] };
export type Fight = {
  turn: number; rank: Rank; team: Unit[]; entry: number[]; foes: Enemy[];
  rolled: number[]; locked: boolean[]; rerolls: number; stage: 'roll' | 'act';
  charge: number; reserved: number; used: number[]; exert: boolean[]; spells: string[];
  spent: string[]; triggers: string[]; queue: Move[]; last: Face | null; log: string[];
  previous?: { pips: number; tags: Tag[]; target: number; hostile: boolean }[];
  faceDelta?: Record<string, number>;
  duplicated?: Face;
  extraRerolls?: number;
  rollAttempts?: number;
  pendingBones?: number;
  reinforcements?: { id:string; position?:number }[];
  treasure?: number;
};
export type Move = { source: number; target: number; spell?: string; alt?: boolean };
export type Reward = { imprints: string[]; item: string | null };
export type Shop = { imprints: string[]; items: string[]; treated: boolean };
export type Run = {
  version: 2; seed: string; rng: number; act: number; room: string | null; map: Map; visited: string[];
  phase: 'map' | 'fight' | 'reward' | 'camp' | 'shop' | 'event' | 'victory' | 'defeat';
  heroes: Hero[]; gold: number; inventory: string[]; fight: Fight | null; reward: Reward | null; shop: Shop | null; journal: string[];
};
