import type { EnemyIntent } from './types.ts';

const colors = ['#ff957d','#ffca7d','#e9a1ef','#b9b5fc'];

export function mountIntentArrows(board: HTMLElement, intents: EnemyIntent[], selected: number) {
  const edges = intents.flatMap((intent,enemy) => intent.targets.flatMap(hero => {
    const from = board.querySelector<HTMLElement>('[data-focus="enemy-die-'+enemy+'"]');
    const die = board.querySelector<HTMLElement>('[data-focus="die-'+hero+'"]');
    if (!from || !die) return [];
    return [{enemy,hero,from,to:die.querySelector<HTMLElement>('.face-face') ?? die,redirected:intent.redirected}];
  }));
  if (!edges.length) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'intent-arrows';
  canvas.setAttribute('aria-hidden','true');
  canvas.dataset.links = edges.map(edge=>edge.enemy+':'+edge.hero).join(' ');
  const pen = canvas.getContext('2d');
  if (!pen) return;
  board.append(canvas);

  function paint() {
    if (!pen || !canvas.isConnected) return;
    const bounds = canvas.getBoundingClientRect();
    const scale = Math.min(devicePixelRatio,2);
    canvas.width = Math.round(bounds.width*scale);
    canvas.height = Math.round(bounds.height*scale);
    pen.scale(scale,scale);
    pen.lineCap = 'round';
    pen.lineJoin = 'round';
    for (const [index,edge] of edges.entries()) {
      const source = edge.from.getBoundingClientRect();
      const row = edge.from.closest('.enemy-row')!.getBoundingClientRect();
      const target = edge.to.getBoundingClientRect();
      const startX = row.left - bounds.left - 3;
      const startY = source.top + source.height/2 - bounds.top;
      const endX = target.right - bounds.left + 3;
      const endY = target.top + target.height/2 - bounds.top;
      const bend = Math.max(5,(startX-endX)*.32);
      const offset = (index%3-1)*Math.min(bend,8);
      const highlighted = selected===edge.enemy;
      const dimmed = selected>=0 && !highlighted;
      pen.globalAlpha = highlighted ? 1 : dimmed ? .20 : .78;
      pen.beginPath();
      pen.moveTo(startX,startY);
      pen.bezierCurveTo(startX-bend,startY+offset,endX+bend,endY,endX,endY);
      pen.strokeStyle = '#110d18';
      pen.lineWidth = highlighted ? 6 : 4;
      pen.stroke();
      const color = edge.redirected ? '#9ce6d4' : colors[edge.enemy % colors.length];
      pen.strokeStyle = color;
      pen.lineWidth = highlighted ? 3 : 2;
      pen.stroke();
      pen.beginPath();
      pen.moveTo(endX,endY);
      pen.lineTo(endX+9,endY-4.5);
      pen.lineTo(endX+9,endY+4.5);
      pen.closePath();
      pen.fillStyle = color;
      pen.fill();
    }
  }
  const layout = new ResizeObserver(paint);
  layout.observe(board);
  edges.forEach(({from,to}) => {layout.observe(from);layout.observe(to);});
  paint();
  return () => layout.disconnect();
}
