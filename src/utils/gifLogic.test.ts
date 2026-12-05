import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_GIFS } from '../data/seedGifs';
import {
  distributeIntoColumns,
  filterGifs,
  formatCompactCount,
  getColumnCountForWidth,
  toggleIdInSet,
  validateNewGifInput,
} from './gifLogic';

test('default Trend filter returns trending items sorted by likes descending', () => {
  const result = filterGifs({
    gifs: SEED_GIFS,
    viewMode: 'explore',
    category: 'Trend',
    searchQuery: '',
    likedIds: new Set(),
    favoriteIds: new Set(),
  });

  assert.ok(result.length > 0);
  assert.ok(result.every((g) => g.isTrending));
  for (let i = 1; i < result.length; i++) {
    assert.ok(result[i - 1].likes >= result[i].likes);
  }
});

test('search query matches Turkish title, creator handle, and tags case-insensitively', () => {
  const byTitle = filterGifs({
    gifs: SEED_GIFS,
    viewMode: 'explore',
    category: 'Tümü',
    searchQuery: 'Cıva',
    likedIds: new Set(),
    favoriteIds: new Set(),
  });
  assert.equal(byTitle.length, 1);
  assert.equal(byTitle[0].id, 'gif-liquid-mercury');

  const byTag = filterGifs({
    gifs: SEED_GIFS,
    viewMode: 'explore',
    category: 'Tümü',
    searchQuery: 'SİYAH BEYAZ',
    likedIds: new Set(),
    favoriteIds: new Set(),
  });
  assert.ok(byTag.length >= 3);

  const byCreator = filterGifs({
    gifs: SEED_GIFS,
    viewMode: 'explore',
    category: 'Tümü',
    searchQuery: '@selinkaya',
    likedIds: new Set(),
    favoriteIds: new Set(),
  });
  assert.equal(byCreator.length, 2);
});

test('favorites and liked viewModes isolate only saved or liked GIFs', () => {
  const favs = filterGifs({
    gifs: SEED_GIFS,
    viewMode: 'favorites',
    category: 'Trend',
    searchQuery: '',
    likedIds: new Set(),
    favoriteIds: new Set(['gif-bauhaus-kinetic']),
  });
  assert.equal(favs.length, 1);
  assert.equal(favs[0].id, 'gif-bauhaus-kinetic');

  const liked = filterGifs({
    gifs: SEED_GIFS,
    viewMode: 'liked',
    category: 'Trend',
    searchQuery: '',
    likedIds: new Set(['gif-solar-eclipse', 'gif-pixel-campfire']),
    favoriteIds: new Set(),
  });
  assert.equal(liked.length, 2);
});

test('distributeIntoColumns balances items across columns without dropping items', () => {
  const cols = distributeIntoColumns(SEED_GIFS, 5);
  assert.equal(cols.length, 5);
  const totalCount = cols.reduce((sum, col) => sum + col.length, 0);
  assert.equal(totalCount, SEED_GIFS.length);
  assert.ok(cols.every((col) => col.length >= 4));
});

test('getColumnCountForWidth maps viewport breakpoints cleanly', () => {
  assert.equal(getColumnCountForWidth(390), 2);
  assert.equal(getColumnCountForWidth(768), 3);
  assert.equal(getColumnCountForWidth(1024), 4);
  assert.equal(getColumnCountForWidth(1440), 5);
  assert.equal(getColumnCountForWidth(1600), 6);
});

test('toggleIdInSet adds and removes IDs immutably', () => {
  const initial = new Set(['a']);
  const added = toggleIdInSet(initial, 'b');
  assert.equal(initial.has('b'), false);
  assert.equal(added.has('b'), true);

  const removed = toggleIdInSet(added, 'a');
  assert.equal(removed.has('a'), false);
  assert.equal(removed.has('b'), true);
});

test('formatCompactCount formats thousands cleanly', () => {
  assert.equal(formatCompactCount(420), '420');
  assert.equal(formatCompactCount(1000), '1B');
  assert.equal(formatCompactCount(2840), '2.8B');
});

test('validateNewGifInput rejects empty fields and invalid URLs', () => {
  const invalid = validateNewGifInput({
    title: '',
    url: 'ftp://bad.example/file.gif',
    category: 'Soyut',
    creatorName: '',
    creatorHandle: '',
    tagsRaw: '',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.title);
  assert.ok(invalid.errors.url);
  assert.ok(invalid.errors.creatorName);
  assert.ok(invalid.errors.creatorHandle);

  const valid = validateNewGifInput({
    title: 'Yeni Döngü',
    url: 'https://example.com/loop.gif',
    category: 'Soyut',
    creatorName: 'Deniz Ak',
    creatorHandle: '@denizak',
    tagsRaw: 'döngü, soyut',
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, {});
});
