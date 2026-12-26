import test from 'node:test';
import assert from 'node:assert/strict';
import { recall } from './damage.js';

test('exact names always come first', () => {
  assert.equal(recall('exact', (c) => c.name), 1);
});
