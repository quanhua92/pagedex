import test from 'node:test';
import assert from 'node:assert/strict';
import { getImageSiblings } from '../src/client/lib/paths.js';

const files = [
  'README.md',
  'top1.png',
  'top2.JPG',
  'a/img10.png',
  'a/img2.png',
  'a/img1.png',
  'a/notes.md',
  'a/logo.svg',
  'a/b/deep.png',
  'a/b/deep2.png',
  'solo/only.png'
];

test('top-level images are siblings of each other, nested ones are not', () => {
  const r = getImageSiblings(files, 'top1.png');
  assert.deepEqual(r.items, ['top1.png', 'top2.JPG']);
  assert.equal(r.index, 0);
});

test('nested folder uses natural order and excludes non-images and subfolders', () => {
  const r = getImageSiblings(files, 'a/img2.png');
  assert.deepEqual(r.items, ['a/img1.png', 'a/img2.png', 'a/img10.png', 'a/logo.svg']);
  assert.equal(r.index, 1);
});

test('svg is included, deep folder is separate', () => {
  assert.equal(getImageSiblings(files, 'a/logo.svg').index, 3);
  assert.deepEqual(getImageSiblings(files, 'a/b/deep.png').items, ['a/b/deep.png', 'a/b/deep2.png']);
});

test('returns null for a lone image, non-image, unknown path, or bad input', () => {
  assert.equal(getImageSiblings(files, 'solo/only.png'), null);
  assert.equal(getImageSiblings(files, 'README.md'), null);
  assert.equal(getImageSiblings(files, 'a/missing.png'), null);
  assert.equal(getImageSiblings(null, 'a/img1.png'), null);
  assert.equal(getImageSiblings(files, ''), null);
});
