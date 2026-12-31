import assert from 'node:assert/strict';
import test from 'node:test';
import { aNumber, list, many, word } from '../web/words.ts';

test('one or many, with the number and without', () => {
  assert.deepEqual([0, 1, 2].map((n) => many(n, 'puzzle')), ['0 puzzles', '1 puzzle', '2 puzzles']);
  assert.deepEqual([1, 2].map((n) => many(n, 'entry is', 'entries are')), ['1 entry is', '2 entries are']);
  assert.deepEqual([0, 1, 2].map((n) => word(n, 'hint')), ['hints', 'hint', 'hints']);
  assert.deepEqual([1, 2].map((n) => word(n, 'it', 'them')), ['it', 'them']);
});

test('lists, and a number with its article', () => {
  assert.deepEqual([[], ['R1C4'], [1, 4], [1, 4, 7]].map((parts) => list(parts)), ['', 'R1C4', '1 and 4', '1, 4 and 7']);
  assert.equal(list([4, 8], 'or'), '4 or 8');
  assert.deepEqual([1, 8, 11, 17, 18, 45, 81].map(aNumber), ['a 1', 'an 8', 'an 11', 'a 17', 'an 18', 'a 45', 'an 81']);
});
