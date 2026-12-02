import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../scripts/simulate.ts';

test('a seeded elite-heavy route clears all 48 rooms',()=>{
  const result=simulate('dice-20','elite');
  assert.equal(result.phase,'victory');
  assert.equal(result.rooms,48);
  assert.ok(result.elites>=5);
});

test('a seeded elite bypass clears all 48 rooms',()=>{
  const result=simulate('dice-16','bypass');
  assert.equal(result.phase,'victory');
  assert.equal(result.rooms,48);
  assert.equal(result.elites,0);
});
