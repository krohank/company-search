import test from 'node:test';
import assert from 'node:assert/strict';
import { breakWord, recall, words } from './damage.js';

test('one slip in the first word', () => {
  assert.ok(recall('one slip', (c) => words(c).map((w, i) => (i === 0 ? breakWord(w) : w)).join(' ')) >= 0.99);
});
