import assert from 'node:assert/strict';
import test from 'node:test';
import { digitKey } from '../web/keys.ts';

const press = (key: string, code: string, { shift = false, numLock = false } = {}) =>
  digitKey({ key, code, shiftKey: shift, getModifierState: (name: string) => name === 'NumLock' && numLock } as KeyboardEvent);

test('a digit above the letters, whatever Shift makes of it', () => {
  assert.deepEqual(press('4', 'Digit4'), { digit: 4, shift: false });
  for (const sign of ['$', 'ç', '¤']) assert.deepEqual(press(sign, 'Digit4', { shift: true }), { digit: 4, shift: true }, sign);
  assert.deepEqual(press("'", 'Digit4'), { digit: 4, shift: false }, 'on a French keyboard the digits need Shift');
});

test('a digit on the number pad', () => {
  assert.deepEqual(press('4', 'Numpad4', { numLock: true }), { digit: 4, shift: false });
  assert.deepEqual(press('4', 'Numpad4', { shift: true }), { digit: 4, shift: true }, 'a Mac has no Num Lock and changes nothing');
});

test('Shift on the number pad, which Windows hides and Linux does not', () => {
  const names = ['End', 'ArrowDown', 'PageDown', 'ArrowLeft', 'Clear', 'ArrowRight', 'Home', 'ArrowUp', 'PageUp'];
  names.forEach((name, i) => {
    assert.deepEqual(press(name, `Numpad${i + 1}`, { numLock: true }), { digit: i + 1, shift: true }, name);
    assert.deepEqual(press(name, `Numpad${i + 1}`, { numLock: true, shift: true }), { digit: i + 1, shift: true }, name);
    assert.equal(press(name, `Numpad${i + 1}`), null, `${name} with Num Lock off`);
  });
});

test('any other key is none', () => {
  for (const [key, code] of [['ArrowLeft', 'ArrowLeft'], ['0', 'Digit0'], ['0', 'Numpad0'], ['Insert', 'Numpad0'], ['a', 'KeyA'], ['Enter', 'NumpadEnter'], ['F4', 'F4']]) {
    assert.equal(press(key, code, { numLock: true }), null, code);
  }
});

test('where the browser does not say which key it was, the digit itself counts', () => {
  assert.deepEqual(press('4', ''), { digit: 4, shift: false });
  assert.equal(press('$', '', { shift: true }), null);
});
