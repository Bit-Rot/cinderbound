import { expect, test, type Locator, type Page } from '@playwright/test';
import { f, imprintAliases, imprintById, IMPRINTS, ITEMS } from '../../src/content.ts';
import starterDice from '../../src/starter-dice.json' with { type: 'json' };
import { enemyRoster } from '../../src/enemies.ts';
import { startFight } from '../../src/fight.ts';
import { choices, fightContext, newRun, prices, rollDice, saveKey, setActions, travel } from '../../src/run.ts';
import { imprintId, type Run } from '../../src/types.ts';

const path = process.env.CINDERBOUND_URL ? './' : '/';
const actOneOffers = IMPRINTS.filter(imprint=>imprint.level===2);
const actOneImprint = (legacyId: string) => imprintById[imprintId(imprintAliases[legacyId], 2)];

const enemyId=(source:string)=>enemyRoster.find(enemy=>enemy.source.monster===source)!.id;
const startingLine=(run:Run,...sources:string[])=> {
  const first=run.map.rooms.find(room=>room.id===choices(run)[0])!;
  first.encounterId=sources.map(enemyId).join('/');
};
async function saved(page: Page, run: Run) {
  await page.addInitScript(({key,value})=>{
    if (!localStorage.getItem(key)) localStorage.setItem(key,value);
  },{key:saveKey,value:JSON.stringify(run)});
}

async function longPress(page: Page, browserName: string, control: Locator, chart: Locator) {
  await control.scrollIntoViewIfNeeded();
  if (browserName==='chromium') {
    const session=await page.context().newCDPSession(page);
    const bounds=(await control.boundingBox())!;
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2}]});
    await expect(chart).toBeVisible();
    await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await session.detach();
  } else {
    const pointer={pointerId:1,pointerType:'touch',isPrimary:true,button:0,bubbles:true};
    await control.dispatchEvent('pointerdown',pointer);
    await expect(chart).toBeVisible();
    await control.dispatchEvent('pointerup',pointer);
    await control.dispatchEvent('click',{bubbles:true});
  }
  await expect(chart).toBeVisible();
}

test('enter combat, inspect intent, roll, assign and reload', async ({page,isMobile}, info) => {
  const failures: string[]=[];
  page.on('pageerror',error=>failures.push(error.message));
  await page.goto(path);
  await expect(page.getByRole('heading',{name:'Cinderbound'})).toBeVisible();
  await page.getByLabel('Run seed').fill('mobile-fixture');
  await page.getByRole('button',{name:'New run'}).click();
  await page.getByRole('button',{name:'Room 1 · Battle'}).first().click();
  await expect(page.getByText('Turn 1',{exact:true})).toBeVisible();
  const party=await page.evaluate(key=>(JSON.parse(localStorage.getItem(key)!) as Run).heroes,saveKey);
  expect(party.map(hero=>hero.name)).toEqual(starterDice.map(starter=>starter.sourceKit));
  expect(party.map(hero=>hero.faces)).toEqual(starterDice.map(starter=>starter.faces));
  const enemy=page.locator('.enemy').first();
  await enemy.click();
  await expect(enemy).toHaveClass(/selected/);
  const die=page.locator('[data-focus="die-0"]');
  await expect(die).toHaveClass(/tray-die/);
  if(isMobile)await die.tap();else await die.click();
  await expect(die).toHaveClass(/dock-die/);
  await expect(die).toHaveAttribute('aria-pressed','true');
  const kept=await die.getAttribute('aria-label');
  await page.getByRole('button',{name:'Reroll · 2'}).click();
  await expect(die).toHaveAttribute('aria-pressed','true');
  await expect(die).toHaveAttribute('aria-label',kept!);
  await die.click();
  await expect(die).toHaveClass(/tray-die/);
  await expect(die).toHaveAttribute('aria-pressed','false');
  await page.getByRole('button',{name:'Done rolling'}).click();
  await expect(page.locator('.dock-die')).toHaveCount(5);
  const available=page.locator('.die:not([aria-disabled="true"])[aria-label*="Block"]');
  if (await available.count()) {
    await available.first().click();
    if (await page.locator('.unit.legal').count()) await page.locator('.unit.legal').first().click();
    await expect(page.getByRole('button',{name:'Undo'})).toBeEnabled();
    await page.getByRole('button',{name:'Undo'}).click();
  }
  await page.getByRole('button',{name:'Back to rolling'}).click();
  await expect(die).toHaveClass(/tray-die/);
  await expect(page.getByRole('button',{name:'Reroll · 1'})).toBeEnabled();
  await page.getByRole('button',{name:'Done rolling'}).click();
  await page.reload();
  await page.getByRole('button',{name:'Continue'}).click();
  await expect(page.getByRole('button',{name:'End turn'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  if (info.project.name==='desktop') await page.screenshot({path:'out/desktop-combat.png',fullPage:true});
  if (info.project.name==='mobile-chromium') await page.screenshot({path:'out/mobile-combat.png',fullPage:true});
  expect(failures).toEqual([]);
});

test('die inspection shows upgraded faces and explains each keyword without keeping the die',async({page,isMobile,browserName},info)=>{
  const fixture=newRun('inspect-fixture');
  fixture.heroes[0].faces[0]=f('hit',3,'selfBlock');
  fixture.heroes[0].faces[1]=f('hit',4,'charge');
  fixture.heroes[0].faces[2]=f('hit',2,'cantrip');
  fixture.heroes[0].faces[3]=f('charge',2);
  fixture.heroes[0].upgrades[0]=1;
  travel(fixture,choices(fixture)[0]);
  rollDice(fixture);
  fixture.fight!.rolled[0]=0;
  fixture.fight!.locked[0]=false;
  await saved(page,fixture);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto(path);
  await page.getByRole('button',{name:'Continue'}).click();
  const die=page.locator('[data-focus="die-0"]');
  const chart=page.getByRole('dialog',{name:'Fighter die faces'});
  await expect(page.getByLabel('Spells and mana').getByText('Mana 0')).toBeVisible();
  await expect(page.getByRole('button',{name:'Kindle · Damage 2 · 2 Mana'})).toBeVisible();
  if (isMobile) await longPress(page,browserName,die,chart);
  else await die.hover();
  await expect(chart).toBeVisible();
  await expect(chart.locator('.inspect-face')).toHaveCount(6);
  await expect(die).toHaveClass(/tray-die/);
  const rolled=chart.getByRole('button',{name:'Left · Damage 4 · Self Shield · Rolled face'});
  const alternate=chart.getByRole('button',{name:'Middle · Damage 4 · Mana Gain'});
  await expect(rolled).toHaveAttribute('aria-pressed','true');
  await expect(rolled.locator('.face-image')).toHaveAttribute('src',/sword_shield\.webp$/);
  await expect(alternate.locator('.face-image')).toHaveAttribute('src',/sword_flame\.webp$/);
  await expect(chart.getByText('The user gains Block equal to the resolved pips', {exact:false})).toBeVisible();
  if (isMobile) await alternate.tap(); else await alternate.hover();
  await expect(chart.getByText('Gain mana equal to the resolved pips.', {exact:true})).toBeVisible();
  await chart.getByRole('button',{name:'Bottom · Mana 2'}).click();
  await expect(chart.getByText('Mana 2',{exact:true})).toBeVisible();
  await chart.getByRole('button',{name:'Top · Damage 2 · Cantrip'}).click();
  await expect(chart.getByText('Cantrip',{exact:true})).toBeVisible();
  await expect(chart.getByText('Auto',{exact:true})).toHaveCount(0);
  await expect.poll(()=>alternate.locator('.face-image').evaluate((node: HTMLImageElement)=>node.complete&&node.naturalWidth>0)).toBeTruthy();
  if (browserName==='chromium') await page.screenshot({path:'out/'+info.project.name+'-die-inspection.png'});
  await chart.getByRole('button',{name:'Close die faces'}).click();
  await expect(chart).toBeHidden();
  await die.click();
  await expect(die).toHaveClass(/dock-die/);
  if (!isMobile) {
    await die.focus();
    await die.press('i');
    await expect(chart).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(die).toBeFocused();
  }
});

test('landscape combat keeps both sides and the turn controls in view', async ({page},info)=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  const {width,height}=page.viewportSize()!;
  await page.setViewportSize({width:Math.max(width,height),height:Math.min(width,height)});
  await page.goto(path);
  await page.getByLabel('Run seed').fill('landscape-fixture');
  await page.getByRole('button',{name:'New run'}).click();
  await page.getByRole('button',{name:'Room 1 · Battle'}).first().click();
  const frame=(await page.locator('.battle-frame').boundingBox())!;
  const party=(await page.locator('.hero-list').boundingBox())!;
  const enemies=(await page.locator('.enemy-list').boundingBox())!;
  const dice=(await page.locator('.rack').boundingBox())!;
  const actions=(await page.locator('.turnbar').boundingBox())!;
  expect(frame.width/frame.height).toBeCloseTo(16/9,2);
  expect(party.x+party.width).toBeLessThan(dice.x);
  expect(dice.x+dice.width).toBeLessThan(enemies.x);
  expect(Math.max(party.y+party.height,enemies.y+enemies.height,dice.y+dice.height)).toBeLessThan(actions.y);
  expect(actions.y+actions.height).toBeLessThanOrEqual(Math.min(width,height)+1);
  await expect(page.locator('.tray-die')).toHaveCount(5);
  await page.screenshot({path:'out/'+info.project.name+'-landscape.png',animations:'disabled'});
  await page.getByRole('button',{name:'Done rolling'}).click();
  await page.getByRole('button',{name:'End turn'}).click();
  await expect(page.getByText('Turn 2',{exact:true})).toBeVisible();
  await expect(page.locator('.tray-die')).toHaveCount(5);
});

test('portrait combat shows the party, dice and all enemies together',async({page},info)=>{
  await page.setViewportSize({width:320,height:568});
  await page.emulateMedia({reducedMotion:'reduce'});
  const fixture=newRun('portrait-fixture');
  travel(fixture,choices(fixture)[0]);
  fixture.fight=startFight(fightContext(fixture),'normal',3,3,['Rat','Rat','Archer'].map(enemyId).join('/'));
  rollDice(fixture);
  fixture.fight.rolled[0]=0;
  await saved(page,fixture);
  await page.goto(path);
  await page.getByRole('button',{name:'Continue'}).click();
  const party=(await page.locator('.hero-list').boundingBox())!;
  const enemies=(await page.locator('.enemy-list').boundingBox())!;
  const rack=(await page.locator('.rack').boundingBox())!;
  const actions=(await page.locator('.turnbar').boundingBox())!;
  expect(party.x+party.width).toBeLessThan(rack.x);
  expect(rack.x+rack.width).toBeLessThan(enemies.x);
  expect(Math.max(party.y+party.height,enemies.y+enemies.height,rack.y+rack.height)).toBeLessThan(actions.y);
  expect(actions.y+actions.height).toBeLessThanOrEqual(569);
  await expect(page.locator('.enemy')).toHaveCount(3);
  await expect(page.locator('.hero-row .empty-dock')).toHaveCount(5);
  await page.screenshot({path:'out/'+info.project.name+'-portrait-battle.png'});
  await page.getByRole('button',{name:'Done rolling'}).click();
  await expect(page.locator('.hero-row .dock-die')).toHaveCount(5);
  await page.locator('[data-focus="die-0"]').click();
  await expect(page.getByRole('button',{name:/Back row/})).toBeVisible();
  await expect(page.locator('.enemy.legal')).toHaveCount(2);
  await page.locator('.enemy.legal').last().click();
  await expect(page.getByRole('button',{name:'Undo'})).toBeEnabled();
});

test('enemy dice show the rolled slot and open without consuming the selected action',async({page,isMobile})=>{
  await page.setViewportSize({width:320,height:568});
  const fixture=newRun('enemy-inspection');
  startingLine(fixture,'Rat');
  fixture.heroes[0].faces[0]=f('hit',1);
  travel(fixture,choices(fixture)[0]);
  rollDice(fixture);
  fixture.fight!.rolled[0]=0;
  setActions(fixture);
  await saved(page,fixture);
  await page.addInitScript(()=>localStorage.setItem('cinderbound/v1','archived'));
  await page.goto(path);
  await page.getByRole('button',{name:'Continue'}).click();
  await page.locator('[data-focus="die-0"]').click();
  const target=page.locator('.enemy.legal').first();
  await expect(target).toBeVisible();
  const enemyDie=page.getByRole('button',{name:/Inspect Rat die/});
  const rolled=String(fixture.fight!.foes[0].rolled);
  await expect(enemyDie).toHaveAttribute('data-rolled-slot',rolled);
  if(isMobile) await enemyDie.tap(); else await enemyDie.press('Enter');
  const inspector=page.getByRole('dialog',{name:'Rat die faces'});
  await expect(inspector).toBeVisible();
  await expect(inspector.locator('.inspect-face')).toHaveCount(6);
  await expect(inspector.locator('.rolled-face')).toHaveAttribute('data-slot',rolled);
  await expect(inspector.getByText(/Damage the targeted heroes/)).toBeVisible();
  await inspector.getByRole('button',{name:'Close die faces'}).click();
  await expect(inspector).toHaveCount(0);
  await expect(target).toBeVisible();
  await target.click();
  await expect(page.getByRole('button',{name:'Undo',exact:true})).toBeEnabled();
  expect(await page.evaluate(()=>localStorage.getItem('cinderbound/v1'))).toBe('archived');
  await page.reload();
  await page.getByRole('button',{name:'Continue'}).click();
  await expect(enemyDie).toHaveAttribute('data-rolled-slot',rolled);
  expect(await page.evaluate(()=>localStorage.getItem('cinderbound/v1'))).toBe('archived');
});

test('inspect and confirm a multi-face imprint, then transfer gear',async({page,isMobile,browserName})=>{
  const fixture=newRun('imprint-ui');
  fixture.phase='reward';
  fixture.heroes[0].upgrades.fill(1);
  fixture.inventory=[ITEMS[0].id];
  const imprint=actOneImprint('imprint-tainted-rare');
  fixture.reward={imprints:[imprint.id,...actOneOffers.filter(entry=>entry.id!==imprint.id).slice(8,10).map(entry=>entry.id)],item:ITEMS[0].id};
  await saved(page,fixture);
  await page.goto(path);
  await page.getByRole('button',{name:'Continue'}).click();
  await expect(page.getByRole('heading',{name:'Elite spoils'})).toBeVisible();
  const offer=page.locator('.offer').first();
  const target=page.locator('.target-card').first();
  await expect(offer.locator('strong')).toHaveText('Tainted · Lv. 2');
  const offerChart=page.getByRole('dialog',{name:imprint.name+' imprint faces'});
  if (isMobile) await longPress(page,browserName,offer.locator('.face-net'),offerChart);
  else {
    await page.locator('.offer [data-face-help]').first().hover();
    await expect(page.getByRole('tooltip')).toBeVisible();
    await offer.press('i');
  }
  await expect(offerChart.locator('.inspect-face')).toHaveCount(6);
  await expect(offerChart.getByRole('button',{name:/Unchanged face/})).toHaveCount(4);
  await expect(offerChart.getByRole('button',{name:'Left · Blank · Stasis'})).toBeVisible();
  await expect(offer).toHaveAttribute('aria-pressed','false');
  await offerChart.getByRole('button',{name:'Close die faces'}).click();
  await offer.click();
  const dieChart=page.getByRole('dialog',{name:'Fighter die faces'});
  if (isMobile) await longPress(page,browserName,target.locator('.face-net'),dieChart);
  else await target.press('i');
  await expect(dieChart.getByRole('button',{name:'Left · Damage 3'})).toBeVisible();
  await expect(page.locator('.change-row')).toHaveCount(0);
  await dieChart.getByRole('button',{name:'Close die faces'}).click();
  await target.click();
  await expect(page.locator('.change-row')).toHaveCount(2);
  await expect(page.locator('.before').first()).toContainText('+1');
  const resultingChart=page.getByRole('dialog',{name:'Fighter after imprint faces'});
  const result=page.locator('.review-net');
  if (isMobile) await longPress(page,browserName,result,resultingChart);
  else await result.press('i');
  await expect(resultingChart.locator('.etched')).toHaveCount(2);
  await expect(resultingChart.getByRole('button',{name:'Left · Blank · Stasis'})).toBeVisible();
  await resultingChart.getByRole('button',{name:'Close die faces'}).click();
  await page.getByRole('button',{name:'Imprint',exact:true}).click();
  await expect(page.locator('.map-graph')).toBeVisible();
  await page.getByRole('button',{name:'Equipment',exact:true}).click();
  await page.locator('.bag button').first().click();
  await page.locator('[data-focus="gear-slot-0-0"]').click();
  await page.getByRole('button',{name:'Confirm gear'}).click();
  await expect(page.locator('[data-focus="gear-slot-0-0"]')).toContainText(ITEMS[0].name);
  await page.locator('[data-focus="gear-slot-0-0"]').click();
  await page.locator('[data-focus="gear-slot-1-1"]').click();
  await page.getByRole('button',{name:'Confirm gear'}).click();
  await expect(page.locator('[data-focus="gear-slot-1-1"]')).toContainText(ITEMS[0].name);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('dragging a shop imprint previews the changes and applies it on drop',async({page,isMobile,browserName})=>{
  const fixture=newRun('imprint-drag');
  const imprint=actOneOffers.find(entry=>entry.edits.length===2)!;
  fixture.phase='shop';
  fixture.gold=prices.imprint+10;
  fixture.shop={items:[],imprints:[imprint.id],treated:false};
  fixture.heroes[0].upgrades.fill(1);
  await saved(page,fixture);
  await page.goto(path);
  await page.getByRole('button',{name:'Continue'}).click();
  const source=page.locator('.offer');
  const target=page.locator('.target-card').first();
  const start=(await source.boundingBox())!;
  const end=(await target.boundingBox())!;
  const x=start.x+start.width/2;
  const y=start.y+start.height/2;
  const dx=end.x+end.width/2;
  const dy=end.y+end.height/2;
  if (!isMobile) {
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(dx,dy,{steps:5});
    await expect(target.locator('.etched')).toHaveCount(2);
    await page.mouse.up();
  } else if (browserName==='chromium') {
    const session=await page.context().newCDPSession(page);
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:dx,y:dy}]});
    await expect(target.locator('.etched')).toHaveCount(2);
    await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await session.detach();
  } else {
    const pointer={pointerId:1,pointerType:'touch',isPrimary:true,button:0,bubbles:true};
    await source.dispatchEvent('pointerdown',{...pointer,clientX:x,clientY:y});
    await source.dispatchEvent('pointermove',{...pointer,clientX:dx,clientY:dy});
    await expect(target.locator('.etched')).toHaveCount(2);
    await source.dispatchEvent('pointerup',{...pointer,clientX:dx,clientY:dy});
  }
  await expect(page.locator('.offer')).toHaveCount(0);
  await expect(page.locator('.topbar .coin')).toHaveText('◈10');
  await expect(page.locator('.imprint-ghost')).toHaveCount(0);
  const state=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!) as Run,saveKey);
  for (const {slot,face} of imprint.edits) {
    expect(state.heroes[0].faces[slot]).toEqual(face);
    expect(state.heroes[0].upgrades[slot]).toBe(0);
  }
});

test('Boned summons an inspectable enemy on a roll and previews a manual summon',async({page})=>{
  const fixture=newRun('boned-ui');
  fixture.heroes[0].faces.fill(actOneImprint('imprint-meddler-common').edits[0].face);
  travel(fixture,choices(fixture)[0]);
  await saved(page,fixture);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto(path);
  await page.getByRole('button',{name:'Continue'}).click();
  await page.getByRole('button',{name:'Roll dice'}).click();
  await expect(page.getByRole('button',{name:'Bones · Summoned',exact:true})).toBeVisible();
  const inspect=page.getByRole('button',{name:'Inspect Bones die',exact:true});
  await inspect.click();
  const chart=page.getByRole('dialog',{name:'Bones die faces'});
  await expect(chart.locator('.inspect-face')).toHaveCount(6);
  await expect(chart.getByRole('button',{name:'Left · Damage 4'})).toBeVisible();
  await expect(chart.getByRole('button',{name:'Rightmost · Damage 3'})).toBeVisible();
  await chart.getByRole('button',{name:'Close die faces'}).click();
  await page.getByRole('button',{name:'Done rolling'}).click();
  await page.locator('[data-focus="die-0"]').click();
  await expect(page.getByRole('button',{name:'Bones · Summoned',exact:true})).toHaveCount(2);
  await page.reload();
  await page.getByRole('button',{name:'Continue'}).click();
  await expect(page.getByRole('button',{name:'Bones · Summoned',exact:true})).toHaveCount(2);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(page.getByRole('button',{name:'Bones · Summoned',exact:true})).toHaveCount(1);
  await page.getByRole('button',{name:'End turn',exact:true}).click();
  await expect(page.getByRole('button',{name:/^Bones · Attack [34]/})).toBeVisible();
});

test('four enemy rows fit mobile and healing arrows point to the enemy side',async({page})=>{
  await page.setViewportSize({width:320,height:568});
  await page.emulateMedia({reducedMotion:'reduce'});
  const fixture=newRun('healing-intent');
  startingLine(fixture,'Wizz','Rat','Wolf','Archer');
  travel(fixture,choices(fixture)[0]);
  const fight=fixture.fight!;
  fight.foes[0].rolled=fight.foes[0].dice.findIndex(face=>face.kind==='heal');
  fight.foes[0].targets=[0,1,2,3];
  fight.foes[1].hp=1;
  for (const foe of fight.foes.slice(1)) foe.targets=[0];
  rollDice(fixture);
  await saved(page,fixture);
  await page.goto(path);
  await page.getByRole('button',{name:'Continue'}).click();
  await expect(page.locator('.enemy-row')).toHaveCount(4);
  const healer=page.getByRole('button',{name:/^Inspect Ember Chirurgeon.*Heal 3/});
  await expect(healer).toBeVisible();
  await healer.click();
  const inspection=page.getByRole('dialog',{name:'Ember Chirurgeon die faces'});
  await expect(inspection.getByText('Slice & Dice · Wizz',{exact:true})).toBeVisible();
  await inspection.getByRole('button',{name:'Close die faces'}).click();
  await expect(page.locator('.intent-arrows')).toHaveAttribute('data-links',/0:foe-1/);
  const enemies=(await page.locator('.enemy-list').boundingBox())!;
  const controls=(await page.locator('.turnbar').boundingBox())!;
  expect(enemies.y+enemies.height).toBeLessThan(controls.y);
  expect(controls.y+controls.height).toBeLessThanOrEqual(569);
});

test('an attack on everyone previews allies spawned earlier in the enemy turn',async({page})=>{
  const fixture=newRun('summon-and-attack');
  startingLine(fixture,'Grave','Carrier');
  travel(fixture,choices(fixture)[0]);
  const [summoner,attacker]=fixture.fight!.foes;
  summoner.rolled=0;
  attacker.rolled=attacker.dice.findIndex(face=>face.targeting==='everyone');
  attacker.targets=[0,1,2,3,4];
  rollDice(fixture);
  await saved(page,fixture);
  await page.goto(path);
  await page.getByRole('button',{name:'Continue'}).click();
  await expect(page.locator('.enemy-row')).toHaveCount(2);
  await expect(page.getByRole('button',{name:/^Carrier.*Bones/})).toBeVisible();
  await expect(page.locator('.intent-arrows')).toHaveAttribute('data-links',/1:foe-0/);
});

test('shop treatment and equipment can be purchased',async({page})=>{
  const fixture=newRun('shop-ui');
  fixture.phase='shop';
  fixture.gold=100;
  fixture.heroes[0].wounds=6;
  fixture.shop={items:[ITEMS[0].id],imprints:actOneOffers.slice(0,3).map(entry=>entry.id),treated:false};
  await saved(page,fixture);
  await page.goto(path);
  await page.getByRole('button',{name:'Continue'}).click();
  await page.getByRole('button',{name:'Treat · 20'}).click();
  await page.getByRole('button',{name:'Fighter · +4 HP'}).click();
  await page.getByRole('button',{name:'Buy · 55'}).click();
  await expect(page.locator('.topbar .coin')).toHaveText('◈25');
  await page.getByRole('button',{name:'Leave'}).click();
  await expect(page.locator('.map-graph')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('reduced-motion fallback keeps the dice and turn controls playable',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.addInitScript(()=>{
    const getContext=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(kind:string,...args:unknown[]) {
      if(kind.startsWith('webgl'))return null;
      return Reflect.apply(getContext,this,[kind,...args]);
    } as typeof getContext;
  });
  await page.goto(path);
  await expect(page.locator('.stage.fallback')).toHaveCount(1);
  await page.getByRole('button',{name:'New run'}).click();
  await page.getByRole('button',{name:'Room 1 · Battle'}).first().click();
  await expect(page.locator('.die .face-face')).toHaveCount(5);
  await expect(page.getByRole('button',{name:'Done rolling'})).toBeEnabled();
});

test('camp upgrades remain usable at the narrow phone width',async({page,isMobile})=>{
  if(isMobile)await page.setViewportSize({width:320,height:568});
  const fixture=newRun('camp-ui');
  fixture.phase='camp';
  await saved(page,fixture);
  await page.goto(path);
  await page.getByRole('button',{name:'Continue'}).click();
  await page.getByRole('button',{name:'Upgrade · +1 pip'}).click();
  const face=page.locator('[data-focus="upgrade-0-0"]');
  expect((await face.boundingBox())?.width).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await face.click();
  await expect(page.locator('.map-graph')).toBeVisible();
});

test('UI arrows follow the threatened die through redirection, undo and victory',async({page},info)=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  const fixture=newRun('arrows');
  startingLine(fixture,'Rat');
  fixture.heroes[2].faces[0]=f('redirect',1);
  travel(fixture,choices(fixture)[0]);
  rollDice(fixture);
  fixture.fight!.rolled[0]=0;
  fixture.fight!.rolled[2]=0;
  fixture.fight!.foes[0].targets=[0];
  fixture.fight!.foes[0].hp=2;
  setActions(fixture);
  await saved(page,fixture);
  await page.goto(path);
  await page.getByRole('button',{name:'Continue'}).click();
  const arrow=page.locator('.intent-arrows');
  await expect(arrow).toHaveAttribute('data-links','0:0');
  expect(await arrow.evaluate(canvas=>{
    const layer=canvas as HTMLCanvasElement;
    return layer.getContext('2d')!.getImageData(0,0,layer.width,layer.height).data.some((value,i)=>i%4===3 && value>0);
  })).toBeTruthy();
  await page.locator('[data-focus="die-2"]').click();
  await page.locator('[data-focus="hero-2"]').click();
  await expect(arrow).toHaveAttribute('data-links','0:2');
  await expect(page.locator('.enemy .target-name')).toHaveText('Defender');
  await page.screenshot({path:'out/'+info.project.name+'-intent-arrow.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(arrow).toHaveAttribute('data-links','0:0');
  await page.locator('[data-focus="die-0"]').click();
  await page.locator('[data-focus="enemy-0"]').click();
  await expect(page.getByRole('heading',{name:'Spoils'})).toBeVisible();
  await expect(arrow).toHaveCount(0);
});

test('the last reroll switches to assigning and an exhausted face becomes blank',async({page})=>{
  const fixture=newRun('exhaust-ui');
  fixture.heroes[0].faces.fill(f('hit',1,'once'));
  travel(fixture,choices(fixture)[0]);
  rollDice(fixture);
  fixture.fight!.rerolls=1;
  await saved(page,fixture);
  await page.goto(path);
  await page.getByRole('button',{name:'Continue'}).click();
  await page.getByRole('button',{name:'Reroll · 1'}).click();
  await expect(page.getByRole('button',{name:'End turn'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Done rolling'})).toHaveCount(0);
  const die=page.locator('[data-focus="die-0"]');
  await expect(die).toHaveAccessibleName(/Damage 1 · Single Use/);
  await die.click();
  await page.locator('.enemy.legal').first().click();
  await expect(die).toHaveAccessibleName(/Blank/);
  await die.press('i');
  const inspector=page.getByRole('dialog',{name:'Fighter die faces'});
  await expect(inspector.locator('.rolled-face')).toHaveAccessibleName(/Blank/);
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(die).toHaveAccessibleName(/Damage 1 · Single Use/);
});
