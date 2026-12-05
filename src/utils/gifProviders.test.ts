import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProviderSearchSlug,
  extractGiphyResultsFromHtml,
  extractTenorResultsFromHtml,
  interleaveGifsEvenly,
  isAllowedGifMediaUrl,
  mergePaginatedGifs,
  normalizeGiphyResults,
  normalizeTenorResults,
} from './gifProviders.ts';

test('isAllowedGifMediaUrl permits trusted GIPHY & Tenor HTTPS hosts or local /gifs/', () => {
  assert.equal(isAllowedGifMediaUrl('https://media0.giphy.com/media/123/giphy.gif'), true);
  assert.equal(isAllowedGifMediaUrl('https://media4.giphy.com/media/abc/200w.gif'), true);
  assert.equal(isAllowedGifMediaUrl('https://media.tenor.com/abc123/test.gif'), true);
  assert.equal(isAllowedGifMediaUrl('https://media1.tenor.com/m/xyz/tiny.gif'), true);
  assert.equal(isAllowedGifMediaUrl('/gifs/liquid-mercury.gif'), true);
  assert.equal(isAllowedGifMediaUrl('javascript:alert(1)'), false);
  assert.equal(isAllowedGifMediaUrl('http://media.giphy.com/insecure.gif'), false);
  assert.equal(isAllowedGifMediaUrl('http://media.tenor.com/insecure.gif'), false);
  assert.equal(isAllowedGifMediaUrl('https://evil.example/payload.gif'), false);
});

test('buildProviderSearchSlug transliterates Turkish characters cleanly', () => {
  assert.equal(buildProviderSearchSlug('Doğa ve Uzay'), 'doga-ve-uzay');
  assert.equal(buildProviderSearchSlug('Şehir Işıkları 80s'), 'sehir-isiklari-80s');
  assert.equal(buildProviderSearchSlug('   '), 'trending');
});

test('normalizeGiphyResults maps attributed and anonymous GIPHY API items cleanly', () => {
  const items = normalizeGiphyResults(
    [
      {
        id: 'xyz123',
        title: 'Neon Synth Loop GIF by SynthArtist',
        url: 'https://giphy.com/gifs/xyz123',
        user: {
          username: 'synthartist',
          display_name: 'Synth Artist',
          avatar_url: 'https://media1.giphy.com/avatars/synthartist/avatar.gif',
        },
        images: {
          original: {
            url: 'https://media.giphy.com/media/xyz123/giphy.gif',
            width: '480',
            height: '270',
          },
          fixed_width: {
            url: 'https://media2.giphy.com/media/xyz123/200w.gif',
            width: '200',
            height: '112',
          },
        },
      },
      {
        id: 'anon99',
        title: 'Happy Mike Myers GIF',
        url: 'https://giphy.com/gifs/anon99',
        username: '',
        user: null,
        images: {
          original: {
            url: 'https://media0.giphy.com/media/anon99/giphy.gif',
            width: '320',
            height: '176',
          },
          fixed_width: {
            url: 'https://media0.giphy.com/media/anon99/200w.gif',
            width: '200',
            height: '110',
          },
        },
      },
    ],
    'Retro'
  );

  assert.equal(items.length, 2);
  assert.equal(items[0].source, 'GIPHY');
  assert.equal(items[0].title, 'Neon Synth Loop');
  assert.equal(items[0].creatorHandle, '@synthartist');
  assert.equal(items[0].creatorAvatar, 'https://media1.giphy.com/avatars/synthartist/avatar.gif');
  assert.equal(items[1].creatorHandle, '@giphy');
  assert.equal(items[1].creatorTitle, 'GIPHY Arşivi');
});

test('extractGiphyResultsFromHtml parses self.__next_f.push initialGifs payload', () => {
  const payload = JSON.stringify({
    initialGifs: [
      {
        id: 'gph777',
        title: 'Space Cat GIF',
        images: {
          original: { url: 'https://media3.giphy.com/media/gph777/giphy.gif', width: 400, height: 300 },
          fixed_width: { url: 'https://media3.giphy.com/media/gph777/200w.gif', width: 200, height: 150 },
        },
      },
    ],
  });
  const escaped = JSON.stringify(payload).slice(1, -1);
  const html = `<html><script>self.__next_f.push([1,"${escaped}"])</script></html>`;

  const extracted = extractGiphyResultsFromHtml(html);
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0].id, 'gph777');
});

test('extractTenorResultsFromHtml and normalizeTenorResults handle animated and static items', () => {
  const tenorData = {
    universal: {
      search: {
        'cyberpunk-low-all': {
          results: [
            {
              id: 't999',
              content_description: 'Cyberpunk Rain Loop GIF',
              itemurl: 'https://tenor.com/view/cyberpunk-999',
              shares: 842,
              tags: ['cyberpunk', 'neon'],
              flags: [],
              user: {
                username: 'neondrift',
                partnername: 'Neon Drift',
                avatars: { '48': 'https://media.tenor.com/avatars/neondrift.png' },
              },
              media_formats: {
                gif: { url: 'https://media.tenor.com/t999/full.gif', dims: [498, 280] },
                tinygif: { url: 'https://media1.tenor.com/m/t999/tiny.gif', dims: [220, 124] },
              },
            },
            {
              id: 't-static',
              content_description: 'Static Sticker',
              flags: ['static'],
              media_formats: {
                gif: { url: 'https://media.tenor.com/static/still.gif', dims: [200, 200] },
              },
            },
          ],
        },
      },
    },
  };
  const html = `<html><head><script id="data" type="text/x-cache">${JSON.stringify(tenorData)}</script></head></html>`;

  const raw = extractTenorResultsFromHtml(html);
  assert.equal(raw.length, 2);

  const normalized = normalizeTenorResults(raw, 'Retro');
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].id, 'tenor-t999');
  assert.equal(normalized[0].source, 'Tenor');
  assert.equal(normalized[0].creatorName, 'Neon Drift');
  assert.equal(normalized[0].creatorHandle, '@neondrift');
  assert.equal(normalized[0].likes, 842);
});

test('interleaveGifsEvenly alternates GIPHY and Tenor 1:1 without dropping tail items', () => {
  const giphy = normalizeGiphyResults(
    [
      { id: 'g1', title: 'G1', images: { original: { url: 'https://media0.giphy.com/media/g1/giphy.gif', width: '200', height: '200' } } },
      { id: 'g2', title: 'G2', images: { original: { url: 'https://media0.giphy.com/media/g2/giphy.gif', width: '200', height: '200' } } },
      { id: 'g3', title: 'G3', images: { original: { url: 'https://media0.giphy.com/media/g3/giphy.gif', width: '200', height: '200' } } },
    ],
    'Trend'
  );
  const tenor = normalizeTenorResults(
    [
      { id: 't1', content_description: 'T1', media_formats: { gif: { url: 'https://media.tenor.com/t1/g.gif', dims: [200, 200] } } },
      { id: 't2', content_description: 'T2', media_formats: { gif: { url: 'https://media.tenor.com/t2/g.gif', dims: [200, 200] } } },
    ],
    'Trend'
  );

  const mixed = interleaveGifsEvenly(giphy, tenor);
  assert.deepEqual(
    mixed.map((m) => m.id),
    ['giphy-g1', 'tenor-t1', 'giphy-g2', 'tenor-t2', 'giphy-g3']
  );
});

test('mergePaginatedGifs appends new pages while deduplicating by id', () => {
  const page1 = normalizeGiphyResults(
    [
      {
        id: 'a1',
        title: 'First',
        images: { original: { url: 'https://media0.giphy.com/media/a1/giphy.gif', width: '200', height: '200' } },
      },
      {
        id: 'a2',
        title: 'Second',
        images: { original: { url: 'https://media0.giphy.com/media/a2/giphy.gif', width: '200', height: '200' } },
      },
    ],
    'Trend'
  );

  const page2 = normalizeGiphyResults(
    [
      {
        id: 'a2',
        title: 'Second Duplicate',
        images: { original: { url: 'https://media0.giphy.com/media/a2/giphy.gif', width: '200', height: '200' } },
      },
      {
        id: 'a3',
        title: 'Third',
        images: { original: { url: 'https://media0.giphy.com/media/a3/giphy.gif', width: '200', height: '200' } },
      },
    ],
    'Trend'
  );

  const merged = mergePaginatedGifs(page1, page2);
  assert.equal(merged.length, 3);
  assert.deepEqual(
    merged.map((g) => g.id),
    ['giphy-a1', 'giphy-a2', 'giphy-a3']
  );
});
