import './style.css';
import { imprintById, itemById, startingParty } from './content.ts';
import { bossInfo, enemyById } from './enemies.ts';
import { el } from './dom.ts';
import { diceFaces, health, maximum } from './equipment.ts';
import { describeFace, faceBadge, FaceInspector, inspectDie, netOrder } from './face-ui.ts';
import { availableFace, canEndTurn, combatDie, combatEnemyDie, enemyOrder, forecastEnemyTurn, isHostile, isSelf, legalTargets, planned } from './fight.ts';
import { mountIntentArrows } from './intent-arrows.ts';
import { effectText, faceText, manaName, slotNames, tagName } from './labels.ts';
import {
  act, applyImprint, buy, camp, canEquip, canUndo, choices, chooseEvent, commit, currentEvent, currentRoom, fightContext,
  holdDie, imprintPreview, loadRun, moveGear, newRun, prices, rollDice, saveKey, setActions, skip, travel, treat, undo,
} from './run.ts';
import type { GearSlot, GearSource } from './run.ts';
import { Battlefield, titleDice } from './scene.ts';
import type { EnemyFace, EnemyIntent, EnemyTrait, EnemyTraitKind, Face, Fight, Imprint, RoomType, Run, Unit } from './types.ts';

const app = document.querySelector<HTMLElement>('#app')!;
const stage = el('div','stage');
const ui = el('div','ui');
const status = el('div','sr-only');
status.setAttribute('role','status');
status.setAttribute('aria-live','polite');
app.append(stage,ui,status);

function load(): Run | null {
  try { return loadRun(localStorage.getItem(saveKey)); }
  catch { return null; }
}
let run = load();
let menu = true;
let animated = false;
let stopIntentArrows: (()=>void) | undefined;
let selected: { source:number; spell?:string; alt?:boolean; face:Face } | null = null;
let selectedIntent = -1;
const enemyRollKey = (state:Run) => state.act+'/'+state.room+'/'+state.fight?.turn;
let shownEnemyRoll = run?.fight ? enemyRollKey(run) : '';
let imprintId: string | null = null;
let imprintHero = -1;
let campMode = false;
let treatMode = false;
let panel: 'gear' | 'menu' | null = null;
let gearFrom: GearSource | null = null;
let gearTo: GearSlot | null | undefined;

const scene = new Battlefield(stage);
const faceInspector = new FaceInspector(app);

function button(label: string, action: () => void, opts: { cls?:string; disabled?:boolean; label?:string; id?:string; pressed?:boolean } = {}) {
  const node = el('button',opts.cls ?? 'button',label);
  node.type = 'button';
  node.disabled = opts.disabled ?? false;
  node.onclick = action;
  if (opts.label) node.setAttribute('aria-label',opts.label);
  if (opts.id) node.dataset.focus = opts.id;
  if (opts.pressed !== undefined) node.setAttribute('aria-pressed',String(opts.pressed));
  return node;
}
function heading(label:string, className = 'section-title') { return el('h2',className,label); }
function symbol(value:string, cls='symbol') {
  const sign=el('span',cls,value);
  sign.setAttribute('aria-hidden','true');
  return sign;
}
function money(value:number) { return el('span','coin',symbol('◈'),String(value)); }
function skin(node: HTMLElement, color: string) { node.style.setProperty('--role',color); return node; }
function save() {
  try { if (run) localStorage.setItem(saveKey,JSON.stringify(run)); }
  catch { status.textContent = 'Save unavailable'; }
}
function change(action:() => boolean, options: { roll?:boolean; message?:string; reset?:boolean } = {}) {
  const previousTurn = run?.phase === 'fight' ? run.fight?.turn : undefined;
  if (!action()) return;
  const nextTurn = run?.phase === 'fight' ? run.fight?.turn : undefined;
  animated = !!options.roll || (nextTurn !== undefined && nextTurn !== previousTurn && rollDice(run!));
  if (options.reset !== false) {
    selected = null;
    selectedIntent = -1;
    imprintId = null;
    imprintHero = -1;
    campMode = false;
    treatMode = false;
  }
  save();
  render();
  if (options.message) status.textContent = options.message;
}

function begin(seed: string) {
  shownEnemyRoll = '';
  run = newRun(seed.trim() || Array.from(crypto.getRandomValues(new Uint8Array(4)),byte => byte.toString(16).padStart(2,'0')).join(''));
  menu = false;
  panel = null;
  save();
  render();
}

function top() {
  const state = run!;
  const room = currentRoom(state);
  const header=el('header','topbar',
    el('div','brand',symbol('✧'),el('span','','Cinderbound')),
    el('div','floor-meter', el('strong','','Act ' + (state.act+1)),el('span','','Room ' + (room?.floor ?? 0) + ' / 16')),
    el('div','top-actions',
      money(state.gold),
      button('▣',() => {panel='gear'; gearFrom=null; gearTo=undefined; render();},{cls:'icon-button',label:'Equipment',id:'gear'}),
      button('☰',() => { panel='menu'; render(); },{cls:'icon-button',label:'Run menu',id:'menu'}),
    ),
  );
  return header;
}

function home() {
  const wrapper = el('section','title-screen');
  const seed = el('input','seed');
  seed.placeholder = 'Seed';
  seed.setAttribute('aria-label','Run seed');
  seed.autocomplete = 'off';
  seed.maxLength = 60;
  seed.onkeydown = e => { if (e.key === 'Enter') begin(seed.value); };
  wrapper.append(el('div','title-stack',
    symbol('✧','crest'),el('h1','','Cinderbound'),
    el('div','title-rail',symbol('◆')),
    el('div','title-buttons',
      ...(run && run.phase !== 'victory' && run.phase !== 'defeat'
        ? [button('Continue',() => {menu=false;render();},{cls:'button primary',id:'continue'})] : []),
      button('New run',() => begin(seed.value),{cls:run ? 'button' : 'button primary',id:'new-run'}),
      seed,
    ),
  ));
  return wrapper;
}

const roomKinds: Record<RoomType,{ name:string; icon:string }> = {
  normal:{name:'Battle',icon:'⚔'},elite:{name:'Elite',icon:'♜'},boss:{name:'Boss',icon:'♛'},
  camp:{name:'Camp',icon:'♨'},shop:{name:'Shop',icon:'◈'},event:{name:'Event',icon:'?'},
};

function mapUI() {
  const state=run!;
  const info=bossInfo(state.act,state.map.rooms.find(room=>room.type==='boss')?.encounterId);
  const wrap=el('section','map-room',
    el('div','map-header',el('div','',heading(info.act),el('div','boss-line',symbol('♛'),info.name)),
    el('div','boss-intent',symbol('⚔'),info.threat)));
  const map=el('div','map-scroll');
  map.tabIndex=0;
  map.setAttribute('aria-label','Act map');
  const graph=el('div','map-graph');
  const edges=document.createElement('canvas');
  edges.className='map-edges';
  edges.setAttribute('aria-hidden','true');
  graph.append(edges);
  const available=choices(state);
  for (const room of state.map.rooms) {
    const definition=roomKinds[room.type];
    const label='Room ' + room.floor + ' · ' + definition.name;
    const node=button('',() => change(() => travel(state,room.id)),{
      cls:'map-node ' + room.type + (available.includes(room.id) ? ' available' : '') + (state.visited.includes(room.id) ? ' visited' : ''),
      label, id:'map-'+room.id, disabled:!available.includes(room.id),
    });
    node.style.gridColumn=String(room.lane+2);
    node.style.gridRow=String(room.floor);
    node.append(symbol(definition.icon),el('span','','' + room.floor),el('span','map-kind',' ' + definition.name));
    graph.append(node);
  }
  map.append(graph);
  wrap.append(map);
  requestAnimationFrame(() => {
    if (!edges.isConnected) return;
    const width=graph.clientWidth;
    const height=graph.clientHeight;
    const dpr=Math.min(devicePixelRatio,2);
    edges.width=width*dpr;
    edges.height=height*dpr;
    const pen=edges.getContext('2d')!;
    pen.scale(dpr,dpr);
    const coord=(id:string)=> {
      const node=graph.querySelector<HTMLElement>('[data-focus="map-'+id+'"]')!;
      return [node.offsetLeft+node.offsetWidth/2,node.offsetTop+node.offsetHeight/2] as const;
    };
    for (const room of state.map.rooms) for (const id of room.next) {
      const active=state.visited.includes(room.id) && (available.includes(id) || state.visited.includes(id));
      pen.strokeStyle=active ? '#e09b70' : '#6f5263';
      pen.lineWidth=active ? 2 : 1;
      pen.setLineDash(active ? [] : [3,5]);
      pen.beginPath();
      pen.moveTo(...coord(room.id));
      pen.lineTo(...coord(id));
      pen.stroke();
    }
    const next=graph.querySelector<HTMLElement>('.available');
    if (next && next.offsetTop>130) map.scrollTop=next.offsetTop-93;
  });
  return wrap;
}

function statusLine(unit: Unit) {
  const entries: [string,number,string][] = [
    ['⬟',unit.guard,'Block'],['◆',unit.poison,'Poison'],['◎',unit.mark,'Vulnerable'],['▽',unit.weak,'Weaken'],
    ['✸',unit.boost,'Boost'],['✸',unit.smith ?? 0,'Smith'],['✷',unit.permanentBoost ?? 0,'Perma Boost'],['▦',unit.petrified?.length??0,'Petrified'],
  ];
  return el('span','unit-status',...entries.filter(([,value])=>value).map(([glyph,value,label])=>{
    const badge=el('span','',symbol(glyph),String(value));
    badge.setAttribute('aria-label',label+' '+value);
    badge.title=label+' '+value;
    return badge;
  }),...([
    [unit.dodge,'◒','Dodge'],[unit.redirect,'↪','Intercept'],[unit.undying,'⬟','Undying'],
  ] as const).filter(([active])=>active).map(([,glyph,label])=>{
    const badge=el('span','',symbol(glyph));
    badge.setAttribute('aria-label',label);
    badge.title=label;
    return badge;
  }),...(unit.inflicted??[]).map(tag=>el('span','',tagName[tag])));
}

function hpBar(now:number, max:number, predicted:number) {
  const bar=el('span','hp-bar');
  const main=el('span','hp-fill');
  main.style.width=100*now/max+'%';
  bar.append(main);
  if (predicted<now) {
    const delta=el('span','hp-loss');
    delta.style.left=100*predicted/max+'%';
    delta.style.width=100*(now-predicted)/max+'%';
    bar.append(delta);
  }
  return bar;
}
function hpNumber(unit: Unit, result: Unit) {
  return el('span','hp-number',unit.hp + '/' + unit.max,
    ...(result.hp!==unit.hp ? [el('span',result.hp<unit.hp?'loss':'gain',' → '+result.hp)] : []));
}

const traitLabels: Record<EnemyTraitKind,string> = {
  burst:'Death burst',fleeKind:'Flees if only its kind remains',back:'Back row',ghost:'Ghost HP',
  hpMana:'Mana on HP loss',spikes:'Spiky',stone:'Stone HP',loot:'Treasure',spellImmune:'Spell immune',
  fleeAlone:'Flees if alone',armour:'Armour',brittleHit:'Rotten',counterKill:'Deadly counter',
  deathPip:'Death HP',shieldFlee:'Flees from shields',startPoison:'Starts poisoned',overkillFlee:'Flees on overkill',
  startGuard:'Retains Block',enemyPips:'Enemy pip aura',truce:'Truce',hpStun:'Stun on HP loss',
  hpSummon:'Summons on HP loss',hpPips:'Gains pips on HP loss',dicePip:'Dice-only HP',
  hpAttack:'Counter on HP loss',regen:'Regeneration',retreat:'Retreats when hit',
  petrifyAttacker:'Petrifies attacking side',deathHits:'Dies after repeated hits',heroKeyword:'Hero keyword aura',
  afterSpell:'Retaliates after spells',chip:'Chip',hpKill:'Kills on HP loss',plague:'Reduces hero max HP',
  mirror:'Reflects damage',spellCost:'Retaliates on Mana spent',fleeGuard:'Prevents retreat',
  gong:'End-turn damage',possess:'Possesses the top non-magic hero',era:'Era',heroPips:'Hero pip aura',
};

function traitText(trait:EnemyTrait):string {
  if (trait.kind==='heroKeyword') return 'Hero faces · '+tagName[trait.value as keyof typeof tagName];
  const value=typeof trait.value==='number' && trait.value>1 ? ' '+trait.value : '';
  return traitLabels[trait.kind]+value;
}

function intentLabel(intent: EnemyIntent, face?: EnemyFace) {
  if (intent.state==='heal') return 'Heal '+intent.value;
  if (intent.state==='summon') return 'Summon '+intent.value+(face?.summon?' '+enemyById[face.summon].name:'');
  if (intent.state==='kill') return 'Kill';
  if (intent.state==='down') return 'Defeated';
  if (intent.state==='staggered') return 'Staggered';
  if (intent.state==='pending') return 'Summoned';
  if (intent.state==='no-target') return 'No target';
  if (intent.state==='blank') return 'Blank';
  const tags=face?.tags ?? [];
  const action=tags.includes('group')?'Party attack':tags.includes('cleave')?'Cleave':'Attack';
  return action+' '+intent.value+[
    tags.includes('poison')?'Poison '+intent.value:'',
    tags.includes('weak')?'Weaken '+intent.value:'',
    tags.includes('selfBlock')?'Block '+intent.value:'',
    tags.includes('petrify')?'Petrify '+intent.value:'',
    ...tags.filter(tag=>['death','inflictDeath','inflictExert','inflictPain','inflictSingleUse','exert','selfHeal'].includes(tag)).map(tag=>tagName[tag]),
  ].filter(Boolean).map(effect=>' · '+effect).join('');
}

function combatUI(fight: Fight): {board:HTMLElement; intents:EnemyIntent[]; preview:Fight} {
  const state=run!;
  const ctx=fightContext(state);
  const plan=planned(fight,ctx);
  const {outcome,intents}=forecastEnemyTurn(plan,ctx);
  const rollKey=enemyRollKey(state);
  const showRoll=rollKey!==shownEnemyRoll;
  shownEnemyRoll=rollKey;
  const targets=selected ? legalTargets(plan,selected.face,selected.source,!!selected.spell) : [];
  const targetingFoe=selected && isHostile(selected.face);
  const rolling=fight.stage==='roll';
  const hasRoll=fight.rolled.some(slot=>slot>=0);
  const rerollable=fight.team.some((unit,i)=>unit.hp>0&&!unit.skipped&&!fight.locked[i]);

  const enemies=el('section','enemy-list');
  enemies.setAttribute('aria-label','Enemies');
  const hasSummons = plan.foes.some(foe => foe.summoned);
  for (const i of enemyOrder(plan)) {
    const foe = plan.foes[i];
    if (hasSummons && foe.hp <= 0) continue;
    const before = fight.foes[i] ?? foe;
    const traits=foe.traits?.filter(trait=>trait.kind!=='back')??[];
    const intent=intents[i];
    const faces=combatEnemyDie(plan,i);
    const face=faces[foe.rolled];
    const active=!!targetingFoe && targets.includes(i);
    const move=foe.fled ? 'Fled' : intentLabel(intent,face);
    const descriptions=traits.map(traitText);
    const names=intent.targets.map(index=>state.heroes[index].name).join(', ');
    const allyNames=intent.allies?.map(index=>index===i ? 'Self' : outcome.foes[index].name).join(', ');
    const aim=[face?.tags?.includes('group') && intent.targets.length ? 'Party' : names,allyNames].filter(Boolean).join(' · ');
    const node=button('',()=>{
      if (active && selected) perform(i);
      else {
        selectedIntent=selectedIntent===i ? -1 : i;
        render();
      }
    },{
      cls:'unit enemy '+(active?'legal ':'')+(selectedIntent===i?'selected ':'')+(foe.hp<=0?'down':''),
      id:'enemy-'+i,
      pressed:selectedIntent===i,
      label:foe.name+(foe.backRow?' · Back row':'')+' · '+move+(aim?' · '+aim:''),
    });
    const intentLine=el('span','intent'+(intent.state==='attack'?'':' inactive'),
      symbol(intent.state==='attack'?'⚔':'·'),move,
      ...(aim?[el('span','target-name',aim)]:[]),
      ...(intent.redirected?[el('span','redirected',symbol('↪'),'Intercepted')]:[]));
    node.title=descriptions.join(' · ');
    node.append(symbol(foe.icon,'enemy-glyph'),el('span','unit-body',
      el('span','unit-top',el('strong','',foe.name),...(foe.backRow?[el('span','role','Back row')]:[]),hpNumber(before,outcome.foes[i])),
      hpBar(before.hp,foe.max,outcome.foes[i].hp),
      intentLine,statusLine(foe),
      ...(foe.immuneThrough===plan.turn ? [el('span','enemy-trait','Immune')] : []),
      ...(selectedIntent===i && descriptions.length ? [el('span','enemy-trait',descriptions.join(' · '))] : []),
    ));
    const enemyDie=button('',()=>faceInspector.openDie(enemyDie),{
      cls:'enemy-die'+(showRoll&&foe.rolled>=0?' enemy-rolling':''),
      label:'Inspect '+foe.name+' die'+(face?' · '+faceText(face):''),id:'enemy-die-'+i,
    });
    enemyDie.dataset.rolledSlot=String(foe.rolled);
    enemyDie.append(faceBadge(face??{kind:'blank',pips:0},true));
    const origin = foe.id ? enemyById[foe.id]?.source.monster : undefined;
    inspectDie(enemyDie,{name:foe.name,sourceName:origin===foe.name ? undefined : origin,faces,rolled:foe.rolled,enemy:true});
    enemies.append(el('div','enemy-row',enemyDie,node));
  }

  const party=el('section','hero-list');
  party.setAttribute('aria-label','Party');
  const rack=el('div','rack');
  rack.setAttribute('aria-label','Dice tray');
  plan.team.forEach((hero,i)=>{
    const member=state.heroes[i];
    const dieFaces=combatDie(plan,ctx,i);
    const available=availableFace(plan,ctx,i);
    const face=rolling ? dieFaces[fight.rolled[i] ?? -1] : available ?? dieFaces[fight.rolled[i] ?? -1];
    const held=fight.locked[i];
    const loose=rolling && !!face && !held && hero.hp>0;
    const ready=!!available;
    const aiming=selected?.source===i && !selected.spell;
    const incoming=intents.filter(intent=>intent.targets.includes(i));
    const directed=intents[selectedIntent]?.targets.includes(i);
    const active=!!selected && !targetingFoe && targets.includes(i);
    const pickDie=()=> {
      if (rolling) change(()=>holdDie(state,i));
      else chooseFace(i,plan,ctx);
    };
    const frozen=face?.tags?.includes('lock');
    const canPick=rolling ? !!face && hero.hp>0 && !frozen : ready;
    const node=button('',()=>{
      if (active) perform(i);
      else if (canPick) pickDie();
    },{
      cls:'unit hero '+(directed?'threatened ':'')+(active?'legal ':'')+(aiming?'source ':'')+(hero.hp<=0?'down':''),
      disabled:!active&&!canPick, label:member.name + ' · ' + member.role + ' · '+hero.hp+' HP', id:'hero-'+i,
    });
    skin(node,member.color);
    const amount=incoming.reduce((total,intent)=>total+intent.value,0);
    node.append(symbol(member.icon,'hero-glyph'),el('span','unit-body',
      el('span','unit-top',el('strong','',member.name),hpNumber(fight.team[i],outcome.team[i])),
      hpBar(fight.team[i].hp,hero.max,outcome.team[i].hp),
      el('span','unit-bottom',el('span','role',member.role),
        ...(amount ? [el('span','incoming',symbol('⚔'),String(amount))] : []),statusLine(hero)),
    ));
    const die=button('',()=>{ if (canPick) pickDie(); },{
      cls:'die '+(loose?'tray-die ':'dock-die ')+(rolling&&held?'held ':'')+(aiming?'selected ':'')+(!rolling&&face&&!ready?'used':''),
      label:member.name+' · '+(face?faceText(face):'Unrolled')+(rolling&&held?' · Locked':'')+(!rolling&&!ready&&plan.used[i]?' · Spent':''),
      id:'die-'+i, pressed:rolling?held:aiming,
    });
    if (!canPick) die.setAttribute('aria-disabled','true');
    skin(die,member.color);
    inspectDie(die,{name:member.name,faces:dieFaces,rolled:fight.rolled[i]});
    if (face) die.append(faceBadge(face));
    if (loose) {
      die.style.gridArea='die-'+i;
      die.append(el('span','die-name',member.name));
      rack.append(die);
    }
    if (held&&rolling) die.append(symbol('◇','lock-mark'));
    party.append(skin(el('div','hero-row',node,loose?el('span','empty-dock'):die),member.color));
  });

  const primary=rolling
    ? button(hasRoll?'Reroll · '+fight.rerolls:'Roll dice',()=>change(()=>rollDice(state),{roll:true}),{
      cls:'button primary',disabled:!rerollable || (hasRoll && fight.rerolls===0),id:'roll',
    })
    : button(fight.queue.length?'Undo':'Back to rolling',()=>change(()=>undo(state)),{disabled:!canUndo(fight),id:'undo'});
  const advance=rolling
    ? button('Done rolling',()=>change(()=>setActions(state)),{disabled:!hasRoll&&rerollable,id:'use-dice'})
    : button('End turn',()=>change(()=>commit(state)),{cls:'button primary',id:'end-turn',disabled:!canEndTurn(plan,ctx)});
  const mana=el('strong','mana',symbol('✦'),manaName+' '+plan.charge);
  mana.title='Up to 3 unspent mana carries over between turns.';
  const spells=el('div','spells',mana);
  spells.setAttribute('aria-label','Spells and mana');
  for (const spell of ctx.spells) {
    for (const [alt,face] of [[false,spell.face],[true,spell.alt]] as const) {
      if (!face) continue;
      const chosen=selected?.spell===spell.id && !!selected.alt===alt;
      const exhausted=plan.spent.includes('spell/'+spell.id);
      const shownFace:Face=exhausted?{kind:'blank',pips:0}:face;
      const unavailable=rolling || spell.cost>plan.charge || plan.team[spell.hero].hp<=0 || plan.spells.includes(spell.id) || exhausted;
      const spellButton=button('',()=>{
        aim(chosen ? null : {source:spell.hero,face,spell:spell.id,alt},plan);
      },{
        cls:'spell',pressed:chosen,
        label:spell.name+' · '+(exhausted?'Spent':faceText(face)+' · '+spell.cost+' '+manaName),id:'spell-'+spell.id+'-'+alt,disabled:unavailable,
      });
      describeFace(spellButton,shownFace);
      spellButton.append(faceBadge(shownFace,true),el('span','spell-name',spell.name),...(!exhausted?[el('span','spell-cost',String(spell.cost))]:[]));
      spells.append(spellButton);
    }
  }
  const inspected=plan.foes[selectedIntent];
  const detail=selected
    ? faceText(selected.face)+' · '+(targets.length ? (targetingFoe?'Choose an enemy':'Choose an ally') : 'No available target')
    : inspected ? inspected.name+' · '+intentLabel(intents[selectedIntent],inspected.dice[inspected.rolled])
    : '';
  const tray=el('section','combat-center',
    el('div','round',el('span','',fight.rank==='boss'?'Boss':fight.rank==='elite'?'Elite':'Battle'),el('strong','','Turn '+fight.turn)),
    rack,el('div','detail',detail || (plan.reinforcements?.length ? 'Reinforcements · '+plan.reinforcements.length : '')));
  const board=el('section','combat-board '+(rolling?'rolling':'assigning'),party,tray,enemies,el('div','turnbar',primary,spells,advance));
  return {board,intents,preview:plan};
}

function chooseFace(source:number, plan:Fight, ctx:ReturnType<typeof fightContext>) {
  const face=availableFace(plan,ctx,source);
  if (!face) return;
  aim(selected?.source===source&&!selected.spell ? null : {source,face},plan);
}
function aim(choice:typeof selected, plan:Fight) {
  selected=choice;
  selectedIntent=-1;
  const automatic=choice && (isSelf(choice.face) || choice.face.tags?.includes('group'));
  const target=automatic ? legalTargets(plan,choice.face,choice.source)[0] : undefined;
  if (target!==undefined) perform(target);
  else render();
}
function perform(target:number) {
  if (!selected || !run) return;
  const {source,spell,alt,face}=selected;
  const count=run.fight?.queue.length;
  change(()=>act(run!,{source,target,spell,alt}),{message:faceText(face)});
  if (run?.fight?.queue.length!==count) scene.impact(isHostile(face)?'enemy':'party',target);
}

function net(faces: readonly (Face|undefined)[], edits: readonly number[] = [], upgrades: readonly number[] = []) {
  const set=el('span','face-net');
  for (const slot of netOrder) {
    const cell=el('span','net-slot slot-'+slot+(edits.includes(slot)?' etched':''));
    cell.setAttribute('aria-label',slotNames[slot]);
    const face=faces[slot];
    if (face) {
      cell.append(faceBadge(face,true));
      describeFace(cell,face);
    }
    else cell.append(symbol('·'));
    if (upgrades[slot]) cell.append(el('small','upgrade-mark','+'+upgrades[slot]));
    set.append(cell);
  }
  return set;
}

function imprintOffers(ids:string[], priced:boolean) {
  const row=el('div','offers');
  for (const id of ids) {
    const item=imprintById[id];
    const affordable=!priced||run!.gold>=prices.imprint;
    const node=button('',()=>{
      if (!affordable) return;
      imprintId=imprintId===id?null:id;
      imprintHero=-1;
      render();
    },{
      cls:'offer rarity-'+item.rarity,id:id,pressed:imprintId===id,label:item.name+' · '+item.rarity,
    });
    const faces=Array.from({length:6},(_,slot)=>item.edits.find(edit=>edit.slot===slot)?.face);
    const edits=item.edits.map(edit=>edit.slot);
    node.append(el('span','rarity',item.rarity),el('strong','',item.name),net(faces,edits),
      ...(priced?[money(prices.imprint)]:[]));
    inspectDie(node,{name:item.name,title:item.name+' imprint',faces,edits,hover:false});
    if (affordable) node.dataset.dragImprint=id;
    else node.setAttribute('aria-disabled','true');
    row.append(node);
  }
  return row;
}

function imprintResult(state:Run,offer:Imprint,index:number) {
  const hero=imprintPreview(state.heroes[index],offer.id)!;
  const heroes=state.heroes.map((member,i)=>i===index?hero:member);
  return {faces:diceFaces(heroes)[index],edits:offer.edits.map(edit=>edit.slot),upgrades:hero.upgrades};
}

function imprintOn(state:Run,id:string,index:number) {
  change(()=>applyImprint(state,id,index),{message:imprintById[id].name+' imprinted on '+state.heroes[index].name});
}

function imprintTargets() {
  const state=run!;
  const dice=diceFaces(state.heroes);
  const offer=imprintId ? imprintById[imprintId] : undefined;
  const root=el('div','imprint-targets');
  for (let i=0;i<state.heroes.length;i++) {
    const hero=state.heroes[i];
    const node=button('',()=>{
      if (!offer) return;
      imprintHero=i;
      render();
      if (matchMedia('(pointer:coarse)').matches) ui.querySelector('.review')?.scrollIntoView({block:'nearest'});
    },{
      cls:'target-card', id:'imprint-target-'+i,pressed:offer?imprintHero===i:undefined,
    });
    skin(node,hero.color);
    node.dataset.imprintTarget=String(i);
    node.append(el('strong','',symbol(hero.icon),hero.name),net(dice[i],[],hero.upgrades));
    inspectDie(node,{name:hero.name,faces:dice[i],hover:false});
    root.append(node);
  }
  if (!offer || imprintHero<0) return root;
  const hero=state.heroes[imprintHero];
  const preview=imprintResult(state,offer,imprintHero);
  const previewNet=el('div','review-net',net(preview.faces,preview.edits,preview.upgrades));
  previewNet.tabIndex=0;
  previewNet.setAttribute('role','group');
  previewNet.setAttribute('aria-label',hero.name+' after imprint');
  inspectDie(previewNet,{name:hero.name,title:hero.name+' after imprint',faces:preview.faces,edits:preview.edits,hover:false});
  const review=el('div','review',heading(hero.name+' · '+offer.name),
    el('div','changes',...offer.edits.map(({slot})=>el('div','change-row',
      el('strong','',slotNames[slot]),
      el('span','before',faceText(dice[imprintHero][slot])+(hero.upgrades[slot]?' · +'+hero.upgrades[slot]+' camp':'')),
      el('span','after',faceText(preview.faces[slot])),
    ))),
    previewNet,
    el('div','modal-actions',button('Back',()=>{imprintHero=-1;render();}),
      button('Imprint',()=>imprintOn(state,offer.id,imprintHero),{cls:'button primary',id:'apply-imprint'})));
  return el('div','targets-and-preview',root,review);
}

function imprintPicker(ids:string[],priced:boolean) {
  const touch=matchMedia('(pointer:coarse)').matches;
  return el('section','imprint-picker',imprintOffers(ids,priced),
    el('p','imprint-hint',touch?'Drag onto a die · Hold a chart to inspect':'Drag an imprint onto a die'),
    imprintTargets());
}

type ImprintDrag = {
  id: string; source: HTMLElement; pointer: number; x: number; y: number;
  ghost?: HTMLElement; preview?: { card: HTMLElement; original: HTMLElement };
};
let dragImprint: ImprintDrag | null = null;
let suppressImprintClick = false;

function imprintTargetAt(event:PointerEvent) {
  return document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLElement>('[data-imprint-target]');
}

function restoreImprintTarget(drag:ImprintDrag) {
  if (!drag.preview) return;
  const {card,original}=drag.preview;
  card.querySelector('.face-net')?.replaceWith(original);
  card.classList.remove('imprint-previewing');
  drag.preview=undefined;
}

function clearImprintDrag() {
  const drag=dragImprint;
  dragImprint=null;
  if (drag) {
    restoreImprintTarget(drag);
    drag.ghost?.remove();
    app.removeAttribute('data-imprint-dragging');
  }
  return drag;
}

app.addEventListener('pointerdown',event=>{
  suppressImprintClick=false;
  const source=event.target instanceof Element ? event.target.closest<HTMLElement>('[data-drag-imprint]') : null;
  if (!source || dragImprint || !event.isPrimary || event.button!==0) return;
  dragImprint={id:source.dataset.dragImprint!,source,pointer:event.pointerId,x:event.clientX,y:event.clientY};
});

document.addEventListener('pointermove',event=>{
  const drag=dragImprint;
  if (!drag || !run || event.pointerId!==drag.pointer) return;
  if (event.pointerType==='mouse' && !(event.buttons&1)) {
    clearImprintDrag();
    return;
  }
  if (!drag.ghost) {
    if (Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<8) return;
    if (faceInspector.isPinnedTo(drag.source)) {
      clearImprintDrag();
      return;
    }
    faceInspector.close();
    const chart=drag.source.querySelector('.face-net')!;
    drag.ghost=el('div','imprint-ghost',el('strong','',imprintById[drag.id].name),chart.cloneNode(true));
    drag.ghost.setAttribute('aria-hidden','true');
    app.setAttribute('data-imprint-dragging','');
    app.append(drag.ghost);
  }
  drag.ghost.style.transform=`translate(${event.clientX}px,${event.clientY}px) translate(-50%,-112%)`;
  const target=imprintTargetAt(event);
  if (target===drag.preview?.card) return;
  restoreImprintTarget(drag);
  const original=target?.querySelector<HTMLElement>('.face-net');
  if (target && original) {
    const preview=imprintResult(run,imprintById[drag.id],Number(target.dataset.imprintTarget));
    original.replaceWith(net(preview.faces,preview.edits,preview.upgrades));
    target.classList.add('imprint-previewing');
    drag.preview={card:target,original};
  }
});

document.addEventListener('pointerup',event=>{
  if (dragImprint?.pointer!==event.pointerId) return;
  const target=imprintTargetAt(event);
  const drag=clearImprintDrag();
  if (!drag?.ghost) return;
  suppressImprintClick=true;
  if (target && run) imprintOn(run,drag.id,Number(target.dataset.imprintTarget));
});
document.addEventListener('pointercancel',event=>{
  if (dragImprint?.pointer===event.pointerId) clearImprintDrag();
});
window.addEventListener('blur',clearImprintDrag);
app.addEventListener('click',event=>{
  if (!suppressImprintClick || event.detail===0) return;
  suppressImprintClick=false;
  event.preventDefault();
  event.stopImmediatePropagation();
},true);

function itemCard(id:string, action?:()=>void, label?:string, disabled=false) {
  const gear=itemById[id];
  const card=el('article','gear-card',el('div','gear-head',symbol('◈'),el('strong','',gear.name)),
    ...gear.effects.map(effect=>el('span','effect',effectText(effect))));
  if(action&&label)card.append(button(label,action,{disabled,id:'buy-'+id}));
  return card;
}

function rewardUI() {
  const state=run!;
  const reward=state.reward!;
  return el('section','room-panel reward',heading(reward.item?'Elite spoils':'Spoils'),
    ...(reward.item?[el('div','elite-loot',itemCard(reward.item))]:[]),
    imprintPicker(reward.imprints,false),
    el('div','modal-actions',button('Skip',()=>change(()=>skip(state)),{id:'skip-reward'})));
}

function shopUI() {
  const state=run!;
  const shop=state.shop!;
  return el('section','room-panel shop',heading('Shop'),
    ...(shop.imprints.length?[imprintPicker(shop.imprints,true)]:[]),
    el('div','shop-gear',...shop.items.map(id=>itemCard(id,()=>change(()=>buy(state,id)),'Buy · '+prices.item,state.gold<prices.item))),
    el('div','modal-actions',
      button('Treat · '+prices.treatment,()=>{treatMode=!treatMode;render();},{
        disabled:shop.treated||state.gold<prices.treatment||!state.heroes.some(hero=>hero.wounds>0),id:'treat',
      }),
      button('Leave',()=>change(()=>skip(state)),{cls:'button primary',id:'leave-shop'}),
    ),
    ...(treatMode?[el('div','modal-actions',...state.heroes.map((hero,i)=>button(hero.name+' · +4 HP',()=>change(()=>treat(state,i)),{disabled:!hero.wounds,id:'treat-'+i})))]:[]));
}

function campUI() {
  const state=run!;
  return el('section','room-panel small-room',symbol('♨','room-emblem'),heading('Camp'),
    el('div','modal-actions',
      button('Rest · +3 HP',()=>change(()=>camp(state)),{cls:'button primary',id:'rest'}),
      button(campMode?'Back':'Upgrade · +1 pip',()=>{campMode=!campMode;render();},{id:'camp-upgrade'})),
    ...(campMode?[el('div','camp-dice',...state.heroes.map((hero,i)=>skin(el('div','camp-die',el('strong','',hero.name),
      el('div','camp-faces',...hero.faces.map((face,slot)=>{
        const improved={...face,pips:face.pips+hero.upgrades[slot]};
        const node=button('',()=>change(()=>camp(state,i,slot)),{cls:'small-face',id:'upgrade-'+i+'-'+slot,
          disabled:face.kind==='blank'||face.pips+hero.upgrades[slot]>=9,
          label:hero.name+' · '+slotNames[slot]+' · '+faceText(improved)});
        node.append(faceBadge(improved,true));
        describeFace(node,improved);
        return node;
      }))),hero.color)))]:[]));
}

function eventUI() {
  const state=run!;
  const event=currentEvent(state);
  return el('section','room-panel small-room',symbol('?','room-emblem'),heading(event.name),el('div','modal-actions',
    button(event.a,()=>change(()=>chooseEvent(state,true)),{disabled:event.name==='The Etcher'&&state.gold<10,id:'event-a'}),
    button(event.b,()=>change(()=>chooseEvent(state,false)),{id:'event-b'})));
}

function outcomeUI() {
  const state=run!;
  return el('section','room-panel small-room',
    symbol(state.phase==='victory'?'♛':'✧','room-emblem'),
    heading(state.phase==='victory'?'Victory':'Defeat'),
    el('div','finish-stats',el('span','','Act '+(state.act+1)),el('span','','Room '+(currentRoom(state)?.floor??0)),money(state.gold)),
    button('Title',()=>{menu=true;render();},{cls:'button primary',id:'game-over-title'}));
}

function gearUI() {
  const state=run!;
  const enabled=canEquip(state);
  const candidate=structuredClone(state);
  const hasPreview=gearFrom!==null&&gearTo!==undefined&&moveGear(candidate,gearFrom,gearTo);
  const ctx=state.phase==='fight' && state.fight ? fightContext(state) : null;
  const draft=ctx ? planned(state.fight!,ctx) : null;
  const original=ctx && draft ? state.heroes.map((_,i)=>combatDie(draft,ctx,i)) : diceFaces(state.heroes);
  const dice=hasPreview?diceFaces(candidate.heroes):original;
  const panelBody=el('div','gear-panel');
  panelBody.append(el('div','gear-roster',...state.heroes.map((hero,idx)=>{
    const row=el('section','gear-hero',el('strong','',symbol(hero.icon),hero.name),
      el('span','hp-number',health(hasPreview?candidate.heroes:state.heroes,idx)+'/'+maximum(hasPreview?candidate.heroes:state.heroes,idx)));
    const netRow=el('div','gear-faces');
    dice[idx].forEach((face,i)=>{
      const badge=faceBadge(face,true);
      badge.tabIndex=0;
      describeFace(badge,face);
      if (faceText(face)!==faceText(original[idx][i])) badge.classList.add('selected');
      netRow.append(badge);
    });
    row.append(netRow);
    const slots=el('div','gear-slots');
    hero.equipment.forEach((id,slot)=>{
      const node=button(id ? itemById[id].name : 'Empty',()=>{
        const position={hero:idx,slot};
        if (enabled&&gearFrom) gearTo=position;
        else if (id) {
          gearFrom=position;
          gearTo=undefined;
        }
        render();
      },{cls:'button equip-slot',disabled:!id&&(!enabled||!gearFrom),id:'gear-slot-'+idx+'-'+slot,
        pressed:!!gearFrom&&'hero' in gearFrom&&gearFrom.hero===idx&&gearFrom.slot===slot});
      slots.append(node);
    });
    row.append(slots);
    return skin(row,hero.color);
  })));
  panelBody.append(heading('Bag'),el('div','bag',...state.inventory.map((id,index)=>button(itemById[id].name,()=>{
    gearFrom={bag:index};gearTo=undefined;render();
  },{id:'gear-bag-'+index,pressed:!!gearFrom&&'bag' in gearFrom&&gearFrom.bag===index}))));
  const item=gearFrom&&('bag' in gearFrom?state.inventory[gearFrom.bag]:state.heroes[gearFrom.hero].equipment[gearFrom.slot]);
  if(item)panelBody.append(itemCard(item));
  if(gearFrom&&enabled)panelBody.append(el('div','modal-actions',
    ...('hero' in gearFrom?[button('Unequip',()=>{gearTo=null;render();})]:[]),
    button('Cancel',()=>{gearFrom=null;gearTo=undefined;render();}),
    button('Confirm gear',()=>{
      if(gearFrom&&gearTo!==undefined&&moveGear(state,gearFrom,gearTo)){gearFrom=null;gearTo=undefined;save();render();}
    },{cls:'button primary',disabled:!hasPreview,id:'apply-gear'})));
  return panelBody;
}
function modal() {
  const shade=el('div','shade');
  const dialog=el('section','modal');
  dialog.setAttribute('role','dialog');
  dialog.setAttribute('aria-modal','true');
  dialog.setAttribute('aria-label',panel==='gear'?'Equipment':'Run menu');
  dialog.append(el('div','modal-head',heading(panel==='gear'?'Equipment':'Run menu'),
    button('×',()=>{panel=null;render();},{cls:'icon-button',label:'Close',id:'close-modal'})));
  if(panel==='gear')dialog.append(gearUI());
  else if(run)dialog.append(el('div','menu-body',
    el('span','','Seed · '+run.seed),
    button('Continue',()=>{panel=null;render();},{id:'close-menu'}),
    button('Title',()=>{panel=null;menu=true;render();},{id:'return-title'}),
  ));
  shade.append(dialog);
  return shade;
}
function render() {
  stopIntentArrows?.();
  stopIntentArrows=undefined;
  const focus=(document.activeElement as HTMLElement|null)?.dataset.focus;
  clearImprintDrag();
  faceInspector.close();
  document.body.dataset.act=String(run?.act??0);
  document.body.dataset.screen=menu?'title':run?.phase??'title';
  const state=run;
  if(menu||!state) {
    app.prepend(stage);
    ui.replaceChildren(home());
    const heroes=startingParty();
    scene.update({act:0,heroes,foes:[],dice:titleDice(heroes),rolled:false,selected:-1,target:-1,dead:[]});
  } else {
    const battle=state.phase==='fight'?state.fight:null;
    const combat=battle?combatUI(battle):null;
    let main:HTMLElement;
    switch(state.phase){
      case 'map':main=mapUI();break;
      case 'fight':main=combat!.board;break;
      case 'reward':main=rewardUI();break;
      case 'shop':main=shopUI();break;
      case 'camp':main=campUI();break;
      case 'event':main=eventUI();break;
      default:main=outcomeUI();break;
    }
    if (combat) {
      const frame=el('div','battle-frame',stage,top(),main);
      ui.replaceChildren(frame,...(panel?[modal()]:[]));
      stopIntentArrows=mountIntentArrows(combat.board,combat.intents,selectedIntent);
    } else {
      app.prepend(stage);
      ui.replaceChildren(top(),main,...(panel?[modal()]:[]));
    }
    const ctx=battle ? fightContext(state) : null;
    const anchors=new Map(Array.from(main.querySelectorAll<HTMLElement>('.tray-die'),node=>[
      node.dataset.focus, node.querySelector<HTMLElement>('.face-face')!,
    ]));
    scene.update({
      act:state.act,heroes:state.heroes,foes:combat?.preview.foes??[],formation:combat ? enemyOrder(combat.preview) : [],rolled:animated,selected:selected?.source??-1,
      target:selectedIntent,dead:battle?.team.map(hero=>hero.hp<=0)??[],
      dice:battle?state.heroes.flatMap((hero,i)=>{
        const anchor=anchors.get('die-'+i);
        return anchor ? [{faces:combatDie(battle,ctx!,i),color:hero.color,rolled:battle.rolled[i],anchor}] : [];
      }):[],
    });
  }
  animated=false;
  if (focus) {
    const replacement=Array.from(ui.querySelectorAll<HTMLButtonElement>('[data-focus]')).find(node=>node.dataset.focus===focus);
    const fallback=focus==='use-dice'||focus==='roll'&&run?.fight?.stage==='act' ? 'end-turn' : ['end-turn','undo'].includes(focus) ? 'roll' : 'use-dice';
    const canAdvance=focus.startsWith('die-')||['roll','use-dice','end-turn','undo'].includes(focus);
    const next=canAdvance ? ui.querySelector<HTMLButtonElement>('[data-focus="'+fallback+'"]:enabled') : null;
    (replacement && !replacement.disabled ? replacement : next)?.focus({preventScroll:true});
  }
}
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'){
    if (dragImprint) suppressImprintClick=!!clearImprintDrag()?.ghost;
    else if(panel) {panel=null;render();}
    else if(selected||selectedIntent>=0||imprintHero>=0){selected=null;selectedIntent=-1;imprintHero=-1;render();}
  }
});
render();
