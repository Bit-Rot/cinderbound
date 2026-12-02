import { assignEncounters } from './enemies.ts';
import { rng, sample } from './random.ts';
import type { Map, Room, RoomType } from './types.ts';

export function generateMap(seed: string, act: number): Map {
  const draw = rng(seed + '/map/' + act);
  const [risk, market, shelter] = sample([0, 1, 2], 3, draw);
  const forkRows = [2, 4 + draw(2), 7 + draw(2), 10 + draw(2), 13];
  const eliteRows = [5 + draw(2), 9 + draw(2), 12 + draw(2)];
  const locations = (floor: number, lane: number) => floor + '-' + lane;
  const rooms: Room[] = [];
  for (let floor = 1; floor <= 15; floor++) {
    for (let lane = 0; lane < 3; lane++) {
      let type: RoomType = 'normal';
      if (floor === 15) type = 'camp';
      else if (floor > 2) {
        if (lane === risk && eliteRows.includes(floor)) type = 'elite';
        else if (lane === market && [4, 8, 13].includes(floor)) type = 'shop';
        else if ((lane === shelter && [6, 11].includes(floor)) || (lane === risk && floor === 7)) type = 'camp';
        else if ([3, 5, 7, 10, 12, 14].includes(floor) && draw(100) < 48) type = 'event';
      }
      const next = floor === 15 ? ['boss'] : [locations(floor + 1, lane)];
      if (forkRows.includes(floor)) {
        for (const other of [lane - 1, lane + 1]) {
          if (other >= 0 && other < 3) next.push(locations(floor + 1, other));
        }
      }
      rooms.push({ id: locations(floor, lane), floor, lane, next, type, content: draw(60) });
    }
  }
  rooms.push({ id: 'boss', floor: 16, lane: 1, type: 'boss', next: [], content: 0 });
  assignEncounters(rooms,seed,act);
  return { rooms, starts: [0, 1, 2].map(lane => locations(1, lane)) };
}
