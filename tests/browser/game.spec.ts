import { expect, test } from '@playwright/test';
import { IMPRINTS, ITEMS } from '../../src/content.ts';
import { newRun, saveKey } from '../../src/run.ts';
import type { Run } from '../../src/types.ts';

const path = process.env.CINDERBOUND_URL ? './' : '/';

async function saved(page: import('@playwright/test').Page, run: Run) {
  await page.addInitScript(({key,value})=>{
    if (!localStorage.getItem(key)) localStorage.setItem(key,value);
  },{key:saveKey,value:JSON.stringify(run)});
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
  if (await page.locator('.die:enabled').count()) {
    await page.locator('.die:enabled').first().click();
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

test('preview and confirm a multi-face imprint, then transfer gear',async({page,isMobile})=>{
  const fixture=newRun('imprint-ui');
  fixture.phase='reward';
  fixture.heroes[0].upgrades.fill(1);
  fixture.inventory=[ITEMS[0].id];
  fixture.reward={imprints:[IMPRINTS.find(entry=>entry.edits.length===3)!.id,...IMPRINTS.slice(8,10).map(entry=>entry.id)],item:ITEMS[0].id};
  await saved(page,fixture);
  await page.goto(path);
  await page.getByRole('button',{name:'Continue'}).click();
  await expect(page.getByRole('heading',{name:'Elite spoils'})).toBeVisible();
  if(isMobile){
    await page.locator('.offer').first().tap();
    await page.locator('.target-card').first().tap();
  } else {
    await page.locator('.offer').first().dragTo(page.locator('.target-card').first());
  }
  await expect(page.locator('.change-row')).toHaveCount(3);
  await expect(page.locator('.before').first()).toContainText('+1');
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

test('shop treatment and equipment can be purchased',async({page})=>{
  const fixture=newRun('shop-ui');
  fixture.phase='shop';
  fixture.gold=100;
  fixture.heroes[0].wounds=6;
  fixture.shop={items:[ITEMS[0].id],imprints:IMPRINTS.slice(0,3).map(entry=>entry.id),treated:false};
  await saved(page,fixture);
  await page.goto(path);
  await page.getByRole('button',{name:'Continue'}).click();
  await page.getByRole('button',{name:'Treat · 20'}).click();
  await page.getByRole('button',{name:'Iona · +4 HP'}).click();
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
