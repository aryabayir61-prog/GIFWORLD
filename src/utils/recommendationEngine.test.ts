import test from 'node:test';
import assert from 'node:assert/strict';
import type { GifItem } from '../types/gif.ts';
import {
  buildRelatedSearchQueries,
  createEmptyTasteProfile,
  extractGifFeatures,
  rankSimilarGifs,
  recordImpressions,
  recordTasteSignal,
} from './recommendationEngine.ts';

function makeGif(overrides: Partial<GifItem> & { id: string; title: string }): GifItem {
  return {
    id: overrides.id,
    title: overrides.title,
    url: `https://media.giphy.com/media/${overrides.id}/giphy.gif`,
    previewUrl: `https://media.giphy.com/media/${overrides.id}/200w.gif`,
    width: overrides.width ?? 320,
    height: overrides.height ?? 240,
    category: overrides.category ?? 'Sanat',
    tags: overrides.tags ?? [],
    creatorName: overrides.creatorName ?? 'Creator',
    creatorHandle: overrides.creatorHandle ?? '@creator',
    creatorTitle: 'Artist',
    source: overrides.source ?? 'GIPHY',
    likes: overrides.likes ?? 400,
    isTrending: false,
    createdAt: 'GIPHY',
  };
}

test('bilingual concept clustering connects Turkish and English GIF themes', () => {
  const trCat = makeGif({
    id: 'tr-cat',
    title: 'Komik Dans Eden Kedi',
    category: 'Komedi',
    tags: ['kedi', 'dans'],
  });
  const enCat = makeGif({
    id: 'en-cat',
    title: 'Funny Dancing Kitty',
    category: 'Komedi',
    tags: ['cat', 'dance'],
  });

  const f1 = extractGifFeatures(trCat);
  const f2 = extractGifFeatures(enCat);
  assert.ok(f1.concepts.includes('concept:feline'));
  assert.ok(f2.concepts.includes('concept:feline'));
  assert.ok(f1.concepts.includes('concept:dance'));
  assert.ok(f2.concepts.includes('concept:dance'));
});

test('rankSimilarGifs prioritizes semantically similar items and suppresses recent trail loops', () => {
  const seed = makeGif({
    id: 'seed-cyber',
    title: 'Cyberpunk Neon Rain Loop',
    category: 'Retro',
    tags: ['cyberpunk', 'neon', 'rain'],
  });
  const closeMatch = makeGif({
    id: 'close-cyber',
    title: 'Neon Cyberpunk City Night',
    category: 'Retro',
    tags: ['cyberpunk', 'neon', 'night'],
    source: 'Tenor',
  });
  const trailVisited = makeGif({
    id: 'visited-cyber',
    title: 'Cyberpunk Neon Rain Loop 2',
    category: 'Retro',
    tags: ['cyberpunk', 'neon', 'rain'],
  });
  const unrelated = makeGif({
    id: 'unrelated-pizza',
    title: 'Pepperoni Pizza Slice',
    category: 'Komedi',
    tags: ['pizza', 'food'],
  });

  const ranked = rankSimilarGifs({
    seedGif: seed,
    candidates: [seed, unrelated, trailVisited, closeMatch],
    profile: createEmptyTasteProfile(),
    recentTrailIds: ['visited-cyber'],
    limit: 10,
  });

  assert.equal(ranked.some((g) => g.id === seed.id), false);
  assert.equal(ranked[0].id, 'close-cyber');
  assert.ok(
    ranked.findIndex((g) => g.id === 'close-cyber') <
      ranked.findIndex((g) => g.id === 'visited-cyber')
  );
});

test('recordTasteSignal trains personal tag weights, Markov transitions, and dwell/bounce rewards', () => {
  const catSeed = makeGif({
    id: 's1',
    title: 'Cute Cat Vibing',
    category: 'Komedi',
    tags: ['cat', 'cute'],
  });
  const synthDance = makeGif({
    id: 's2',
    title: 'Synthwave Neon Dance',
    category: 'Retro',
    tags: ['synthwave', 'neon', 'dance'],
  });
  const boringOffice = makeGif({
    id: 's3',
    title: 'Boring Spreadsheet Meeting',
    category: 'Sinema',
    tags: ['office', 'spreadsheet'],
  });

  let profile = createEmptyTasteProfile(1000);
  profile = recordTasteSignal(profile, {
    gif: catSeed,
    signal: 'open',
    now: 2000,
  });
  // Jump from cat -> synthwave neon dance (Markov transition!) + long dwell + favorite
  profile = recordTasteSignal(profile, {
    gif: synthDance,
    signal: 'related_click',
    fromGif: catSeed,
    now: 5000,
  });
  profile = recordTasteSignal(profile, {
    gif: synthDance,
    signal: 'dwell',
    dwellMs: 12000,
    now: 17000,
  });
  profile = recordTasteSignal(profile, {
    gif: synthDance,
    signal: 'favorite',
    now: 18000,
  });
  // Quick bounce on boring office GIF (<700ms) -> negative signal
  profile = recordTasteSignal(profile, {
    gif: boringOffice,
    signal: 'dwell',
    dwellMs: 400,
    now: 19000,
  });

  assert.ok((profile.tagWeights['tok:neon'] ?? 0) > 0);
  assert.ok((profile.tagWeights['tok:spreadsheet'] ?? 0) < 0);
  assert.ok((profile.transitionMatrix['concept:feline']?.['concept:retro'] ?? 0) > 0);

  // Now opening another cat GIF should boost a cat+neon or neon-dance candidate over generic cat
  const anotherCat = makeGif({
    id: 'cat-2',
    title: 'Cat Staring',
    category: 'Komedi',
    tags: ['cat'],
  });
  const neonDanceCat = makeGif({
    id: 'cat-neon-dance',
    title: 'Neon Dance Cat Party',
    category: 'Retro',
    tags: ['cat', 'neon', 'dance'],
  });
  const plainCat = makeGif({
    id: 'cat-plain',
    title: 'Plain Office Cat',
    category: 'Sinema',
    tags: ['cat', 'office', 'spreadsheet'],
  });

  const ranked = rankSimilarGifs({
    seedGif: anotherCat,
    candidates: [plainCat, neonDanceCat],
    profile,
    limit: 5,
  });
  assert.equal(ranked[0].id, 'cat-neon-dance');
});

test('recordImpressions suppresses over-exposed unclicked GIFs and buildRelatedSearchQueries produces 2 distinct queries', () => {
  const seed = makeGif({
    id: 'space-seed',
    title: 'Astronaut Floating Galaxy Loop',
    category: 'Uzay',
    tags: ['astronaut', 'galaxy', 'space'],
  });
  const stale = makeGif({
    id: 'stale-space',
    title: 'Astronaut Floating Galaxy One',
    category: 'Uzay',
    tags: ['astronaut', 'galaxy', 'space'],
  });
  const fresh = makeGif({
    id: 'fresh-space',
    title: 'Astronaut Floating Galaxy Two',
    category: 'Uzay',
    tags: ['astronaut', 'galaxy', 'space'],
  });

  let profile = createEmptyTasteProfile();
  for (let i = 0; i < 8; i++) {
    profile = recordImpressions(profile, ['stale-space']);
  }

  const ranked = rankSimilarGifs({
    seedGif: seed,
    candidates: [stale, fresh],
    profile,
    limit: 5,
  });
  assert.equal(ranked[0].id, 'fresh-space');

  const queries = buildRelatedSearchQueries(seed, profile);
  assert.equal(queries.length, 2);
  assert.notEqual(queries[0], queries[1]);

  const sailorTrending = makeGif({
    id: 'sm-1',
    title: 'Miss U Sailor Moon',
    category: 'Sanat',
    tags: ['giphy', 'sanat'],
    isTrending: true,
  });
  const smQueries = buildRelatedSearchQueries(sailorTrending, createEmptyTasteProfile());
  assert.equal(smQueries[0], 'sailor moon');
  assert.equal(smQueries.some((q) => q.includes('digital art')), false);
});

test('recordSearchSignal, buildPersonalizedFeedQueries, and rankPersonalizedFeed drive YouTube-style discovery', async () => {
  const {
    recordSearchSignal,
    buildPersonalizedFeedQueries,
    rankPersonalizedFeed,
  } = await import('./recommendationEngine.ts');

  let profile = createEmptyTasteProfile(1000);
  const coldQueries = buildPersonalizedFeedQueries(profile, 0);
  assert.equal(coldQueries.length, 2);

  profile = recordSearchSignal(profile, 'cyberpunk', 2000);
  assert.ok((profile.tagWeights['tok:cyberpunk'] ?? 0) > 0);
  assert.ok((profile.tagWeights['concept:neon'] ?? 0) > 0);

  const warmQueriesP0 = buildPersonalizedFeedQueries(profile, 0);
  const warmQueriesP1 = buildPersonalizedFeedQueries(profile, 1);
  assert.equal(warmQueriesP0.length, 2);
  assert.equal(warmQueriesP0.some((x) => x.q?.includes('cyberpunk')), true);
  assert.equal(warmQueriesP1.some((x) => x.category === 'Trend'), true);

  const cyberGif = makeGif({
    id: 'p-cyber',
    title: 'Cyberpunk Neon City',
    category: 'Retro',
    tags: ['cyberpunk', 'neon'],
  });
  const plainGif = makeGif({
    id: 'p-plain',
    title: 'Plain Office Desk',
    category: 'Sinema',
    tags: ['office'],
  });

  const ranked = rankPersonalizedFeed({
    candidates: [plainGif, cyberGif],
    profile,
    limit: 5,
  });
  assert.equal(ranked[0].id, 'p-cyber');
});
