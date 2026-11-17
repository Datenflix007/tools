import test from 'node:test';
import assert from 'node:assert/strict';
import {isSupportedImage, normaliseCrop} from './image-import.js';

test('Bildimport akzeptiert nur die dokumentierten Formate', () => {
  assert.equal(isSupportedImage({type: 'image/png', name: 'a.png'}), true);
  assert.equal(isSupportedImage({type: 'image/jpeg', name: 'a.jpg'}), true);
  assert.equal(isSupportedImage({type: 'image/webp', name: 'a.webp'}), true);
  assert.equal(isSupportedImage({type: 'image/gif', name: 'a.gif'}), false);
});

test('Zuschnitt bleibt immer innerhalb der lokalen Bildgrenzen', () => {
  assert.deepEqual(normaliseCrop({x: -5, y: 40, width: 500, height: 0}, 100, 80), {x: 0, y: 40, width: 100, height: 1});
  assert.deepEqual(normaliseCrop({x: 99, y: 79, width: 2, height: 2}, 100, 80), {x: 99, y: 79, width: 1, height: 1});
});
