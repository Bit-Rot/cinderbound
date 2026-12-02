import test from 'node:test';
import assert from 'node:assert/strict';
import {f} from '../src/content.ts';
import {enemyRoster} from '../src/enemies.ts';
import {combatDie,combatEnemyDie,forecastEnemyTurn,legalTargets,nextTurn,planned,startFight,canEndTurn} from '../src/fight.ts';
import {act,commit,fightContext,loadRun,newRun,rollDice,setActions,travel} from '../src/run.ts';
import type {Face} from '../src/types.ts';

const def=(source:string)=>enemyRoster.find(enemy=>enemy.source.monster===source)!;
function fixture(sources:string[],...faces:Face[]) {
  const run=newRun('full-bestiary-test');
  for (const [index,face] of faces.entries()) run.heroes[index].faces[0]=face;
  travel(run,run.map.starts[0]);
  const context=fightContext(run);
  const fight=run.fight=startFight(context,'normal',0,1,sources.map(source=>def(source).id).join('/'));
  rollDice(run);
  setActions(run);
  fight.rolled=run.heroes.map(()=>0);
  for (const enemy of fight.foes) enemy.targets=[];
  const target=(enemyIndex:number,template:string,...targets:number[])=>{
    const actor=fight.foes[enemyIndex];
    actor.rolled=actor.dice.findIndex(face=>face.source.template===template);
    assert.ok(actor.rolled>=0,template);
    actor.targets=targets;
  };
  return {run,fight,context,target};
}

test('healing, Vitality, Regeneration and starting poison use the source values',()=>{
  const {fight,context,target}=fixture(['Wisp','Wizz','Troll','Carrier']);
  fight.foes[0].hp=2;
  fight.foes[1].hp=1;
  fight.foes[2].hp=7;
  target(0,'selfHealVitality',0);
  target(1,'brew_group',0,1,2,3);
  target(2,'club');
  target(3,'dmg');
  const {outcome,intents}=forecastEnemyTurn(fight,context);
  assert.equal(intents[0].state,'heal');
  assert.deepEqual(intents[1].allies,[0,1,2,3]);
  assert.equal(outcome.foes[0].max,8);
  assert.equal(outcome.foes[0].hp,8);
  assert.equal(outcome.foes[1].hp,4);
  assert.equal(outcome.foes[2].hp,11);
  assert.equal(outcome.foes[3].poison,2);
  assert.equal(outcome.foes[3].hp,8);
});

test('summons use the printed number, hatch in place, and queue overflow',()=>{
  const {fight,context,target}=fixture(['Grave','Dragon Egg','Wisp','Rat']);
  target(0,'summonBones');
  target(1,'hatchDragon');
  target(2,'summonBones');
  target(3,'nip');
  const {outcome,intents}=forecastEnemyTurn(fight,context);
  assert.deepEqual(intents.slice(0,3).map(intent=>intent.state),['summon','summon','summon']);
  assert.equal(outcome.foes[1].hp,0);
  assert.equal(outcome.foes.filter(enemy=>enemy.hp>0).length,4);
  const summons=[...outcome.foes.filter(enemy=>enemy.summoned).map(enemy=>enemy.id),...outcome.reinforcements!.map(enemy=>enemy.id)];
  assert.deepEqual(summons,[def('Bones').id,def('Dragon').id,def('Bones').id]);
  assert.ok(outcome.foes.filter(enemy=>enemy.summoned).every(enemy=>enemy.rolled===-1));
  nextTurn(outcome,context);
  assert.ok(outcome.foes.filter(enemy=>enemy.summoned).every(enemy=>enemy.rolled>=0));
});

test('petrification sticks in the source slot order and Cleanse reverses it',()=>{
  const {fight,context,target,run}=fixture(['Illusion'],f('hit',6),f('cleanse',1));
  target(0,'petrify',0);
  const {outcome}=forecastEnemyTurn(fight,context);
  nextTurn(outcome,context);
  assert.deepEqual(outcome.team[0].petrified,[2]);
  assert.equal(combatDie(outcome,context,0)[2].kind,'blank');
  assert.equal(combatDie(outcome,context,0)[0].kind,'hit');
  run.fight=outcome;
  rollDice(run);
  setActions(run);
  outcome.rolled[1]=0;
  assert.ok(act(run,{source:1,target:0}));
  const preview=planned(outcome,context);
  assert.deepEqual(preview.team[0].petrified,[]);
  assert.equal(combatDie(preview,context,0)[2].kind,'hit');
});

test('Petrify on hit blanks the attacking slot while Ranged avoids the passive',()=>{
  for (const ranged of [false,true]) {
    const {fight,context,run}=fixture(['Basilisk'],f('hit',2,...(ranged?['ranged'] as const:[])));
    assert.ok(act(run,{source:0,target:0}));
    assert.deepEqual(planned(fight,context).team[0].petrified,ranged?undefined:[0]);
  }
});

test('the enemy-applied keywords survive the next player roll and Death triggers on use',()=>{
  const {fight,context,run,target}=fixture(['Basalt','Demon','Quartz','Baron'],f('hit',2));
  target(0,'deathBeam',0);
  target(1,'curse',1);
  target(2,'dmgInflictSingle',2);
  target(3,'inflictExert',3);
  const {outcome}=forecastEnemyTurn(fight,context);
  nextTurn(outcome,context);
  assert.deepEqual(outcome.team.map(hero=>hero.inflicted),[['death'],['reckless'],['once'],['exert'],[]]);
  run.fight=outcome;
  rollDice(run);
  setActions(run);
  outcome.rolled[0]=0;
  assert.ok(act(run,{source:0,target:0}));
  assert.equal(planned(outcome,context).team[0].hp,0);
});

test('source kill, self death, bloodlust, group targeting, flank, and descend resolve distinctly',()=>{
  const {fight,context,target}=fixture(['The Hand','Bee','Madness','Ghost']);
  target(0,'handKill',0);
  target(1,'sting',1);
  target(2,'wendigoSkull',2);
  target(3,'decay',3,4);
  fight.team[2].hp=12;
  const {outcome,intents}=forecastEnemyTurn(fight,context);
  assert.equal(intents[0].state,'kill');
  assert.equal(outcome.team[0].hp,0);
  assert.equal(outcome.foes[1].hp,0);
  assert.equal(intents[2].value,7);
  assert.deepEqual(intents[3].targets,[3,4]);
});

test('Steel, Self Shield, Era, and Exert read the enemy combat state',()=>{
  const {fight,context,target}=fixture(['Golem','Inevitable','Bell']);
  target(0,'dmgSteel',0);
  target(1,'chompSelfHeal',1);
  target(2,'deafen',0,1,2,3,4);
  fight.foes[1].hp=20;
  fight.turn=3;
  const {outcome,intents}=forecastEnemyTurn(fight,context);
  assert.equal(intents[0].value,8);
  assert.equal(intents[1].value,8);
  assert.equal(outcome.foes[1].hp,28);
  assert.equal(outcome.foes[2].exerted,true);
  assert.ok(combatEnemyDie(outcome,2).every(side=>side.kind==='blank'));
});

test('enemy and hero pip auras, lethal auras, and Possessed use living sources',()=>{
  const {fight,context,target,run}=fixture(['Warchief','The Hand','Madness','DeathSigil'],f('hit',2));
  target(0,'dmg',0);
  target(1,'club');
  target(2,'chomp');
  target(3,'wandPoison');
  assert.equal(forecastEnemyTurn(fight,context).intents[0].value,3);
  const face=combatDie(fight,context,0)[0];
  assert.ok(face.tags?.includes('death'));
  assert.ok(face.tags?.includes('possessed') && face.tags?.includes('mandatory'));
  assert.deepEqual(legalTargets(fight,face,0),[0,1,2,3,4]);
  assert.ok(!canEndTurn(fight,context));
  assert.ok(act(run,{source:0,target:1}));
  const outcome=planned(fight,context);
  assert.equal(outcome.team[1].hp,fight.team[1].hp-3);
  assert.equal(outcome.team[0].hp,0);
});

test('special HP responds to dice, thresholds, repeated hits and healing',()=>{
  for (const [source,hit,hp] of [
    ['Slate',8,4], ['Demon',8,12-8], ['Zombie',4,0], ['Z0mbie',4,6],
    ['Quartz',5,0], ['Basalt',1,33], ['Gnoll',2,2],
  ] as const) {
    const {run,fight,context}=fixture([source,'Rat'],f('hit',hit,'ranged'));
    assert.ok(act(run,{source:0,target:0}));
    const draft=planned(fight,context);
    assert.equal(draft.foes[0].hp,hp,source);
    // The trick kills the attacker through an ordinary hit, even though the foe survives.
    if (source==='Z0mbie') assert.equal(draft.team[0].hp,0);
  }
  const {run,fight,context}=fixture(['Shade','Hydra'],f('hit',1),f('hit',1),f('hit',1));
  fight.foes[1].hits=4;
  assert.ok(act(run,{source:0,target:0}));
  assert.ok(act(run,{source:1,target:0}));
  assert.ok(act(run,{source:2,target:1}));
  const preview=planned(fight,context);
  assert.equal(preview.foes[0].hp,4);
  assert.equal(preview.foes[1].hp,0);
});

test('on-hit and spell passives use the right action origin',()=>{
  const {run,fight,context}=fixture(['Hexia','Banshee','Spiker','Thorn'],f('hit',3),f('hit',2,'ranged'));
  fight.charge=2;
  assert.ok(act(run,{source:0,target:0}));
  assert.ok(act(run,{source:1,target:2}));
  assert.ok(!act(run,{source:4,target:3,spell:'starter'}));
  assert.ok(act(run,{source:4,target:0,spell:'starter'}));
  const preview=planned(fight,context);
  assert.equal(preview.team[0].hp,fight.team[0].hp-4);
  assert.equal(preview.team[1].hp,fight.team[1].hp-1);
  assert.equal(preview.team[4].hp,fight.team[4].hp-5);
});

test('HP-triggered damage, mana, stun, pips, summons, and instant kill fire once per pip',()=>{
  const {run,fight,context}=fixture(['Wisp','Ogre','Cyclops','Slimer'],
    f('hit',3),f('hit',4),f('hit',8),f('hit',3));
  for(let i=0;i<4;i++) assert.ok(act(run,{source:i,target:i}));
  const preview=planned(fight,context);
  assert.equal(preview.charge,1);
  assert.equal(preview.foes[1].positivePips,1);
  assert.equal(preview.foes[2].stunThrough,1);
  assert.equal(preview.reinforcements?.[0].id,def('Slimelet').id);
  const other=fixture(['Chomp','Tarantus'],f('hit',1),f('hit',16));
  other.fight.foes[1].hp=17;
  assert.ok(act(other.run,{source:0,target:0}));
  assert.ok(act(other.run,{source:1,target:1}));
  const next=planned(other.fight,other.context);
  assert.equal(next.team[4].hp,other.fight.team[4].hp-1);
  assert.equal(next.team[0].hp,0);
});

test('formation traits handle retreat, fleeing, and charges toward treasure',()=>{
  const {run,fight,context}=fixture(['Caw','Militia','Goblin','Chest'],f('hit',2),f('block',5),f('hit',1,'ranged'));
  fight.foes[1].targets=[1];
  assert.ok(act(run,{source:0,target:0}));
  assert.ok(act(run,{source:1,target:1}));
  assert.ok(act(run,{source:2,target:3}));
  const draft=planned(fight,context);
  assert.equal(draft.foes[0].backRow,true);
  assert.equal(draft.foes[1].fled,true);
  assert.equal(draft.foes[3].hp,4);
  const after=forecastEnemyTurn(draft,context).outcome;
  assert.equal(after.foes[3].fled,true);
  assert.equal(after.treasure,undefined);
  const treasure=fixture(['Chest','Rat'],f('hit',5,'ranged'));
  treasure.fight.foes[0].hp=1;
  assert.ok(act(treasure.run,{source:0,target:0}));
  assert.equal(planned(treasure.fight,treasure.context).treasure,1);
});

test('Truce, cowardice, overkill, and refuge affect flight without awarding loot',()=>{
  const peaceful=fixture(['Blind']);
  peaceful.target(0,'dmgAll',0,1);
  assert.ok(forecastEnemyTurn(peaceful.fight,peaceful.context).outcome.foes[0].fled);

  const coward=fixture(['Goblin','Log','Rat'],f('hit',8));
  coward.fight.foes[1].hp=0;
  assert.ok(act(coward.run,{source:0,target:2}));
  assert.equal(coward.run.phase,'reward');

  const overkill=fixture(['Rat','Bandit','Rat'],f('hit',7));
  assert.ok(act(overkill.run,{source:0,target:0}));
  assert.equal(planned(overkill.fight,overkill.context).foes[1].fled,true);

  const sheltered=fixture(['Chest','Sarcophagus','Log'],f('hit',1));
  const protectedFight=forecastEnemyTurn(sheltered.fight,sheltered.context).outcome;
  assert.ok(!protectedFight.foes[0].fled);
  assert.equal(protectedFight.treasure,undefined);
});

test('Plague reduces combat maximum HP, Pain is blockable, and sigil die slots are single use',()=>{
  const {fight,context,target}=fixture(['Rotten','PainSigil','DecaySigil'],f('hit',2));
  target(0,'chomp');
  target(1,'wandPoison',1);
  target(2,'wandPoison',2);
  const preview=forecastEnemyTurn(fight,context).outcome;
  assert.deepEqual(preview.team.map(actor=>actor.max),fight.team.map(actor=>actor.max-1));
  assert.ok(combatEnemyDie(preview,1)[fight.foes[1].rolled].kind==='blank');
  assert.ok(combatDie(fight,context,0)[0].tags?.includes('reckless'));
  assert.ok(combatDie(fight,context,0)[0].tags?.includes('decay'));
  const pain=fixture(['Fanatic']);
  pain.target(0,'dmgPain',0);
  const result=forecastEnemyTurn(pain.fight,pain.context);
  assert.equal(result.outcome.foes[0].hp,13-result.intents[0].value);
});

test('spell damage stops before dice-only HP, and Vitality adds empty HP after healing',()=>{
  const resist=fixture(['Demon']);
  resist.fight.charge=2;
  assert.ok(act(resist.run,{source:4,target:0,spell:'starter'}));
  assert.equal(planned(resist.fight,resist.context).foes[0].hp,11);
  const vitality=fixture(['Wisp']);
  vitality.target(0,'selfHealVitality',0);
  const healed=forecastEnemyTurn(vitality.fight,vitality.context).outcome.foes[0];
  assert.equal(healed.hp,5);
  assert.equal(healed.max,8);
});

test('a saved encounter uses the current name and preserves its rolled die',()=>{
  const {run,fight}=fixture(['Rat']);
  fight.foes[0].name='Coal Nibbler';
  const loaded=loadRun(JSON.stringify(run))!.fight!.foes[0];
  assert.equal(loaded.name,def('Rat').source.monster);
  assert.equal(loaded.rolled,fight.foes[0].rolled);
  assert.deepEqual(loaded.dice,fight.foes[0].dice);
});

test('legacy maps gain stable encounter assignments while an active die and queue are retained',()=>{
  const {run,fight}=fixture(['Rat']);
  delete fight.foes[0].id;
  fight.pendingBones=2;
  for(const room of run.map.rooms) delete room.encounterId;
  const raw=JSON.stringify(run);
  const stored=loadRun(raw)!;
  assert.deepEqual(stored.fight?.foes[0],fight.foes[0]);
  assert.ok(stored.map.rooms.filter(room=>room.type==='normal').every(room=>room.encounterId));
  assert.deepEqual(loadRun(raw)?.map,stored.map);
  assert.ok(commit(stored));
  assert.equal(stored.fight?.foes.filter(foe=>foe.id===def('Bones').id).length,2);
});
