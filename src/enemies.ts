import type { EnemyDie, EnemyFace, Rank } from './types.ts';

type Source = EnemyFace['source'];
type FaceTag = NonNullable<EnemyFace['tags']>[number];

function damage(monster: Source['monster'], template: Source['template'], pips: number, value: number, ...tags: FaceTag[]): EnemyFace {
  return { kind:'hit', pips:value, ...(tags.length ? {tags} : {}), source:{monster,template,pips} };
}
const blank: EnemyFace = { kind:'blank', pips:0, source:{monster:'Slimelet',template:'blank',pips:0} };
const twice = (face: EnemyFace): [EnemyFace,EnemyFace] => [face,face];

type EnemyDef = { name: string; icon: string; hp: number; dice: EnemyDie; backRow?: boolean };
const enemy = (name: string, icon: string, hp: number, ...dice: EnemyDie): EnemyDef => ({name,icon,hp,dice});

const rat = (pips:number,value:number) => damage('Rat','nip',pips,value);
const slime = damage('Slimelet','slime',3,2);
const rock = (value:number) => damage('Slate','rockFist',7,value);
const armor = (value:number) => damage('Golem','dmgSelfShield',2,value,'selfBlock');
const goblin = (value:number) => damage('Goblin','dmg',4,value);
const ambush = (value:number) => damage('Goblin','dmgEliminate',3,value,'light');
const wolf = (pips:number,value:number) => damage('Wolf','bite',pips,value);
const needle = (value:number) => damage('Spider','nipPoison',1,value,'poison');
const spike = (value:number) => damage('Spiker','spikeSpray',2,value,'group');
const punch = (value:number) => damage('Spiker','punch',7,value);
const snipe = (value:number) => damage('Sniper','arrowEliminate',4,value,'light');
const arrow = (value:number) => damage('Sniper','arrow',5,value);
const stomp = (value:number) => damage('Ogre','stomp',1,value,'group');
const sword = (value:number) => damage('Ogre','swordCleave',2,value,'cleave');
const heavy = (value:number) => damage('Dragon','chomp',15,value,'heavy');
const flame = (value:number) => damage('Dragon','flame',5,value,'group');
const breath = (value:number) => damage('Dragon','poisonBreath',3,value,'poison','cleave');
const chill = (value:number) => damage('Lich','chill',1,value,'group','weak');
const crack = (value:number) => damage('Quartz','dmgWeaken',2,value,'weak');

const skulker = enemy('Coal Jackal','◭',7,...twice(rat(3,3)),...twice(rat(2,2)),...twice(rat(2,2)));
const ember = enemy('Lantern Moth','❖',5,...twice(slime),...twice(slime),blank,blank);
const pike = enemy('Clinker Guard','▣',11,...twice(rock(3)),...twice(damage('Golem','dmg',5,4)),...twice(armor(2)));
const hound = enemy('Glass Hound','◭',10,...twice(wolf(4,4)),...twice(wolf(3,3)),...twice(damage('Wolf','slash',1,1,'cleave')));
const glass = enemy('Prism Drone','❖',8,...twice(damage('Spider','nip',3,2)),...twice(damage('Spider','nip',3,2)),...twice(needle(1)));
const husk = enemy('Mirror Husk','▣',15,...twice(punch(5)),...twice(punch(5)),...twice(spike(1)));
const stalker = enemy('Crown Stalker','◭',14,...twice(arrow(5)),...twice(arrow(5)),...twice(snipe(4)));
const choir = enemy('Dusk Cantor','❖',11,...twice(damage('Blind','dmgAll',2,2,'group')),...twice(damage('Blind','dmgAll',1,1,'group')),...twice(damage('Blind','dmgAll',1,1,'group')));
const blade = enemy('Cinder Blade','▣',17,...twice(stomp(1)),...twice(sword(3)),...twice(stomp(1)));

export const bones = enemy('Bones','☠',4,
  ...twice(damage('Bones','bone',4,4)),...twice(damage('Bones','bone',4,4)),
  ...twice(damage('Bones','bone',3,3)));

const normal: EnemyDef[][][] = [
  [[skulker],[ember,skulker],[pike,ember],[skulker,skulker,{...ember,backRow:true}]],
  [[hound,glass],[husk],[husk,{...glass,backRow:true}],[hound,hound,glass]],
  [[stalker,choir],[blade,choir],[stalker,stalker,{...choir,backRow:true}],[blade,blade]],
];
const elite: EnemyDef[][][] = [
  [[enemy('Scrap Jury','♜',19,...twice(punch(5)),...twice(punch(5)),...twice(spike(2))),ember],
   [enemy('Iron Manticore','♜',19,...twice(goblin(5)),...twice(ambush(4)),...twice(damage('Goblin','dmgCleave',1,2,'cleave'))),skulker]],
  [[enemy('Shard Regent','♜',26,...twice(rock(6)),...twice(rock(6)),...twice(damage('Slate','rockSpray',2,2,'group'))),glass],
   [enemy('Splinter Crown','♜',24,...twice(punch(6)),...twice(crack(2)),...twice(armor(3))),hound]],
  [[enemy('Moon Eater','♜',34,...twice(heavy(7)),...twice(flame(2)),...twice(breath(1))),choir],
   [enemy('Night Tribunal','♜',31,...twice(arrow(7)),...twice(snipe(5)),...twice(chill(1))),stalker]],
];

const bossDefs = [
  { act:'The Soot March', name:'Furnace Keeper', signature:snipe(8), target:'Weakest hero' },
  { act:'The Glass Vault', name:'Mirror Choir', signature:flame(4), target:'Party' },
  { act:'The Last Ember', name:'Crown of Ash', signature:heavy(11), target:'Strongest hero' },
];
const bosses = [
  [enemy(bossDefs[0].name,'♛',32,bossDefs[0].signature,punch(5),punch(4),armor(3),armor(3),spike(2)),ember],
  [enemy(bossDefs[1].name,'♛',39,bossDefs[1].signature,rock(6),armor(4),armor(4),sword(3),chill(1)),glass],
  [enemy(bossDefs[2].name,'♛',48,bossDefs[2].signature,heavy(7),punch(6),flame(2),breath(1),armor(4)),choir],
];
export const bossInfo = bossDefs.map(({act,name,signature,target}, index) => ({
  act,name,threat:target+' · Damage '+signature.pips+' · '+bosses[index][0].dice.filter(face=>face===signature).length+'/6',
}));

export function encounter(act: number, rank: Rank, index: number, floor: number): EnemyDef[] {
  if (rank === 'boss') return bosses[act];
  const pool = rank === 'elite' ? elite[act] : normal[act];
  if (act === 0 && rank === 'normal' && floor <= 2) return pool[floor - 1];
  return pool[index % pool.length];
}
