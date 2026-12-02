import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {enemyRoster} from '../src/enemies.ts';
import {generateMap} from '../src/map.ts';

type Placement={seed:string;act:number;room:string;rank:string;lineup:string[]};
const placements:Record<string,Placement>={};
for(let i=0;i<120;i++) {
  const seed='coverage-'+i;
  for(let act=0;act<3;act++) {
    const map=generateMap(seed,act);
    for(const room of map.rooms) {
      if(!room.encounterId) continue;
      const lineup=room.encounterId.split('/');
      for(const id of lineup) placements[id]??={seed,act:act+1,room:room.id,rank:room.type,lineup};
    }
  }
}
const output=enemyRoster.map(enemy=>({id:enemy.id,name:enemy.name,source:enemy.source.monster,...placements[enemy.id]}));
for(const row of output) assert.ok(row.seed,row.source+' lacks a reachable campaign lineup');
const path=new URL('../catalogue/enemy-placements.json',import.meta.url);
const data=JSON.stringify(output,null,2)+'\n';
if(process.argv.includes('--write')) writeFileSync(path,data);
else assert.equal(readFileSync(path,'utf8').replaceAll('\r\n','\n'),data);
console.log('Verified reachable starting lineups for '+output.length+' enemies.');
