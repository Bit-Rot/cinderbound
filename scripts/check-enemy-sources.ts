import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bones, encounter } from '../src/enemies.ts';
import type { EnemyFace } from '../src/types.ts';

const analysis = process.argv[2];
const sideFolder = process.argv[3];
if (!analysis || !sideFolder) throw new Error('Pass the SnD Analysis.md and the SnD side template directory.');

const document = readFileSync(analysis,'utf8');
const monsters = document.slice(document.indexOf('### A.2 Monsters'),document.indexOf('### A.3 Side'))
  .split(/\r?\n/).filter(line=>line.startsWith('| ')).map(line=>line.slice(1,-1).split('|').map(cell=>cell.trim()));
const templates = ['ESB.java','EntSidesBlobSmall.java','EntSidesBlobBig.java','EntSidesBlobHuge.java']
  .map(file=>readFileSync(join(sideFolder,file),'utf8')).join('\n');

const sourceTags = {
  eliminate:'light',heavy:'heavy',cleave:'cleave',poison:'poison',weaken:'weak',selfShield:'selfBlock',
} as const;
const checked = new Set<string>();
function check(face: EnemyFace) {
  const key = JSON.stringify(face.source)+JSON.stringify(face.tags??[]);
  if (checked.has(key)) return;
  const {monster,template,pips}=face.source;
  const row=monsters.find(columns=>columns[0]===monster);
  assert.ok(row,monster);
  assert.ok(row[5].split(', ').includes(template==='blank'?template:template+':'+pips),key);
  if (template!=='blank') {
    const definitions=Array.from(templates.matchAll(new RegExp('EnSiBi\\s+'+template+'\\s*=([^;]+);','g')),match=>match[1]);
    const actual=[...(face.tags??[])].sort().join('/');
    assert.ok(definitions.some(definition=>{
      const keywords=Array.from(definition.matchAll(/Keyword\.(\w+)/g),match=>match[1]);
      const retained=keywords.map(keyword=>sourceTags[keyword as keyof typeof sourceTags]);
      if (!definition.includes('.damage(') || definition.includes('.heal(') || retained.some(tag=>!tag)) return false;
      return [...retained,...(definition.includes('.group()')?['group']:[])].sort().join('/')===actual;
    }),key+' has an unverified effect');
  }
  checked.add(key);
}
for(let i=0;i<60;i++)for(let act=0;act<3;act++)for(const rank of ['normal','elite','boss'] as const){
  encounter(act,rank,i,9).forEach(enemy=>enemy.dice.forEach(check));
}
bones.dice.forEach(check);
console.log('Verified '+checked.size+' source face references against both the monster catalogue and face definitions.');
