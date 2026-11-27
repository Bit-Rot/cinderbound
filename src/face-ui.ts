import { el } from './dom.ts';
import { artworkUrl, effects, faceArtwork, keywords } from './face-art.ts';
import { facePips, faceText, kindName, slotNames, tagName } from './labels.ts';
import type { Face } from './types.ts';

export const netOrder = [2, 0, 1, 4, 5, 3];
const dice = new WeakMap<HTMLElement, { name: string; faces: Face[]; rolled: number }>();
const faces = new WeakMap<HTMLElement, Face>();

function image(id: string, className: string) {
  const node = el('img',className);
  node.src = artworkUrl(id);
  node.alt = '';
  node.draggable = false;
  return node;
}

export function faceBadge(face: Face, compact = false) {
  const art = faceArtwork(face);
  const value = facePips(face);
  const tile = el('span','face-tile',image(art.image,'face-image'));
  tile.setAttribute('aria-hidden','true');
  if (value) tile.append(el('b','face-pips',value));
  if (art.badges.length) {
    const badges = el('span','face-keywords',...art.badges.map(id => image(id,'keyword-image')));
    badges.style.setProperty('--badge-rows',String(Math.min(3,art.badges.length)));
    tile.append(badges);
  }
  const node = el('span','face-face' + (compact ? ' compact' : ''),tile);
  node.setAttribute('role','img');
  node.setAttribute('aria-label',faceText(face));
  return node;
}

export function inspectDie(node: HTMLElement, name: string, faces: Face[], rolled: number) {
  node.dataset.inspectDie = '';
  node.setAttribute('aria-haspopup','dialog');
  node.setAttribute('aria-expanded','false');
  node.setAttribute('aria-keyshortcuts','I');
  dice.set(node,{name,faces,rolled});
}

export function describeFace(node: HTMLElement, face: Face) {
  node.dataset.faceHelp = '';
  faces.set(node,face);
}

function description(face: Face) {
  const value = facePips(face);
  return [
    el('strong','face-description-title',kindName[face.kind] + (value ? ' ' + value : '')),
    el('p','face-description-base',effects[face.kind].text),
    ...[...new Set(face.tags)].map(tag => el('div','face-keyword-description',
      image(keywords[tag].image,'keyword-image'),
      el('div','',el('strong','',tagName[tag]),el('p','',keywords[tag].text)))),
  ];
}

const closest = (target: EventTarget | null, selector: string) =>
  target instanceof Element ? target.closest<HTMLElement>(selector) : null;
const findDie = (target: EventTarget | null) => closest(target,'[data-inspect-die]');
const findFace = (target: EventTarget | null) => closest(target,'[data-face-help]');

function position(panel: HTMLElement, anchor: HTMLElement, beside: boolean) {
  const rect = anchor.getBoundingClientRect();
  const width = document.documentElement.clientWidth;
  const height = window.innerHeight;
  const gap = 9;
  const w = panel.offsetWidth;
  const h = panel.offsetHeight;
  const left = rect.left - w - gap;
  const right = rect.right + gap;
  const side = beside && (right + w <= width - gap ? right : left >= gap ? left : false);
  const x = side === false ? rect.left + (rect.width - w) / 2 : side;
  const y = side !== false ? rect.top - gap : rect.top >= h + 2 * gap ? rect.top - h - gap : rect.bottom + gap;
  panel.style.left = Math.max(gap,Math.min(width - w - gap,x)) + 'px';
  panel.style.top = Math.max(gap,Math.min(height - h - gap,y)) + 'px';
}

type Press = { pointer: number; x: number; y: number; timer: number };

export class FaceInspector {
  private panel = el('section');
  private anchor: HTMLElement | null = null;
  private pinned = false;
  private hoverTimer = 0;
  private press: Press | null = null;
  private suppressClick: HTMLElement | null = null;

  constructor(private root: HTMLElement) {
    this.panel.id = 'face-inspector';
    root.addEventListener('pointerover',event => this.pointerOver(event));
    root.addEventListener('pointerout',event => this.pointerOut(event));
    root.addEventListener('focusin',event => {
      if (this.panel.contains(event.target as Node)) return;
      const node = findFace(event.target);
      if (node && !this.pinned && node.matches(':focus-visible')) this.showFace(node);
      else if (this.panel.getAttribute('role')==='tooltip') this.close();
    });
    root.addEventListener('contextmenu',event => {
      const node = findDie(event.target);
      if (!node) return;
      event.preventDefault();
      if (this.press) this.suppressClick = node;
      this.cancelPress();
      this.showDie(node,true);
    });
    document.addEventListener('pointerdown',event => this.pointerDown(event),true);
    document.addEventListener('pointermove',event => {
      if (this.press && event.pointerId===this.press.pointer && Math.hypot(event.clientX-this.press.x,event.clientY-this.press.y)>10) this.cancelPress();
    },{passive:true});
    document.addEventListener('pointerup',event => { if (this.press?.pointer===event.pointerId) this.cancelPress(); });
    document.addEventListener('pointercancel',event => { if (this.press?.pointer===event.pointerId) this.cancelPress(); });
    root.addEventListener('click',event => {
      if (this.suppressClick && findDie(event.target)===this.suppressClick) {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.suppressClick = null;
      }
    },true);
    document.addEventListener('keydown',event => {
      const die = findDie(event.target);
      if (event.key==='Escape' && this.anchor) {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.close(this.pinned);
      } else if (die && event.key.toLowerCase()==='i' && !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        this.showDie(die,true,true);
      }
    },true);
    document.addEventListener('scroll',event => {
      if (!this.panel.contains(event.target as Node)) this.close();
    },{capture:true,passive:true});
    window.addEventListener('resize',() => this.close());
    window.addEventListener('blur',() => this.close());
  }

  close(returnFocus = false) {
    clearTimeout(this.hoverTimer);
    this.cancelPress();
    const anchor = this.anchor;
    this.anchor = null;
    this.pinned = false;
    if (anchor) {
      if (dice.has(anchor)) anchor.setAttribute('aria-expanded','false');
      anchor.removeAttribute('aria-describedby');
      anchor.removeAttribute('aria-controls');
    }
    this.panel.remove();
    if (returnFocus) anchor?.focus({preventScroll:true});
  }

  private cancelPress() {
    if (this.press) clearTimeout(this.press.timer);
    this.press = null;
  }

  private pointerDown(event: PointerEvent) {
    this.suppressClick = null;
    if (this.panel.contains(event.target as Node)) return;
    this.close();
    const node = findDie(event.target);
    if (!node || event.pointerType!=='touch' || !event.isPrimary || event.button!==0) return;
    const {pointerId,clientX,clientY} = event;
    this.press = {pointer:pointerId,x:clientX,y:clientY,timer:window.setTimeout(() => {
      this.press = null;
      this.suppressClick = node;
      this.showDie(node,true);
    },450)};
  }

  private pointerOver(event: PointerEvent) {
    if (event.pointerType==='touch') return;
    if (this.panel.contains(event.target as Node)) {
      clearTimeout(this.hoverTimer);
      return;
    }
    const die = findDie(event.target);
    if (die) {
      if (this.pinned && this.anchor!==die) return;
      clearTimeout(this.hoverTimer);
      if (this.anchor!==die) this.hoverTimer = window.setTimeout(() => this.showDie(die),200);
      return;
    }
    const face = findFace(event.target);
    if (face && !this.pinned) this.showFace(face);
  }

  private pointerOut(event: PointerEvent) {
    if (event.pointerType==='touch' || this.pinned) return;
    const leavingPanel = this.panel.contains(event.target as Node);
    const source = findDie(event.target) ?? findFace(event.target);
    const next = event.relatedTarget;
    if (next instanceof Node && (this.panel.contains(next) || source?.contains(next) || this.anchor?.contains(next))) return;
    if (!source && !leavingPanel) return;
    clearTimeout(this.hoverTimer);
    if (this.anchor) this.hoverTimer = window.setTimeout(() => this.close(),240);
  }

  private showFace(anchor: HTMLElement) {
    const face = faces.get(anchor);
    if (!face || this.anchor===anchor) return;
    this.close();
    this.panel.className = 'face-popover face-tooltip';
    this.panel.setAttribute('role','tooltip');
    this.panel.removeAttribute('aria-label');
    this.panel.replaceChildren(...description(face));
    anchor.setAttribute('aria-describedby',this.panel.id);
    this.present(anchor,false);
  }

  private showDie(anchor: HTMLElement, pinned = false, keyboard = false) {
    const die = dice.get(anchor);
    if (!die || !anchor.isConnected) return;
    this.close();
    this.pinned = pinned;
    this.panel.className = 'face-popover die-inspection';
    this.panel.setAttribute('role','dialog');
    this.panel.setAttribute('aria-label',die.name + ' die faces');
    const close = el('button','inspect-close','×');
    close.type = 'button';
    close.setAttribute('aria-label','Close die faces');
    close.onclick = () => this.close(true);
    const chart = el('div','face-net inspect-chart');
    const detail = el('div','inspect-detail');
    detail.setAttribute('aria-live','polite');
    let active = die.rolled >= 0 ? die.rolled : 0;
    const select = (slot: number) => {
      active = slot;
      for (const entry of chart.querySelectorAll('button')) entry.setAttribute('aria-pressed',String(Number(entry.dataset.slot)===slot));
      detail.replaceChildren(...description(die.faces[slot]));
    };
    for (const slot of netOrder) {
      const face = die.faces[slot];
      const tile = el('button','net-slot inspect-face slot-'+slot+(slot===die.rolled?' rolled-face':''),faceBadge(face));
      tile.type = 'button';
      tile.dataset.slot = String(slot);
      tile.setAttribute('aria-label',slotNames[slot]+' · '+faceText(face)+(slot===die.rolled?' · Rolled face':''));
      tile.onpointerover = event => { if (event.pointerType!=='touch' && slot!==active) select(slot); };
      tile.onfocus = () => { if (slot!==active) select(slot); };
      tile.onclick = () => select(slot);
      chart.append(tile);
    }
    select(active);
    this.panel.replaceChildren(el('div','inspect-header',el('h2','',die.name+'’s die'),close),chart,detail);
    anchor.setAttribute('aria-expanded','true');
    anchor.setAttribute('aria-controls',this.panel.id);
    this.present(anchor,true);
    if (keyboard) chart.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({preventScroll:true});
  }

  private present(anchor: HTMLElement, beside: boolean) {
    this.anchor = anchor;
    this.root.append(this.panel);
    position(this.panel,anchor,beside);
  }
}
