import test from 'node:test';
import assert from 'node:assert/strict';
import { pick, recall } from './damage.js';

test('one wrong character in a company number', () => {
  assert.ok(recall('number', (c) => {
    const at = pick(21);
    const wrong = /\d/.test(c.number[at]) ? (Number(c.number[at]) + 1 + pick(8)) % 10 : 'X';
    return c.number.slice(0, at) + wrong + c.number.slice(at + 1);
  }) >= 0.99);
});
