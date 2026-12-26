import test from 'node:test';
import assert from 'node:assert/strict';
import { breakWord, recall, words } from './damage.js';

test('one slip in each of the first two words', () => {
  assert.ok(recall('two slips', (c) => words(c).map((w, i) => (i < 2 ? breakWord(w) : w)).join(' ')) >= 0.97);
});
