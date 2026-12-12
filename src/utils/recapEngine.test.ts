import test from 'node:test';
import assert from 'node:assert/strict';
import { RECAP_PRESET_GIFS } from '../data/recapPresetGifs.ts';
import {
  CURATED_RECAP_TRACKS,
  isAllowedAudioPreviewUrl,
  normalizeTrackId,
  pickBestItunesTrack,
} from '../server/musicApi.ts';
import {
  computeGifStepIntervalMs,
  computeSpatialRegionMix,
  getCountdownState,
  getGlobeCellGifIndex,
  GLOBAL_TREND_STREAM_QUERIES,
  GLOBE_MOSAIC_COLS,
  GLOBE_MOSAIC_ROWS,
  isRecapPath,
  latLonToVector3,
  RECAP_CHAPTERS,
  RECAP_RELEASE_MS,
} from './recapEngine.ts';
import {
  ATLAS_GIFS_PER_ROW,
  ATLAS_MAX_GIFS,
  ATLAS_ROWS_TOTAL,
  SPRITE_ATLAS_HEIGHT,
  SPRITE_ATLAS_WIDTH,
} from './gifAtlasDecoder.ts';
import {
  GLOBAL_TREND_HUBS,
  isPointInWorldLand,
  projectLonLatToCanvas,
} from './worldGeography.ts';

test('isRecapPath matches dedicated recap routes only and rejects homepage/other paths', () => {
  assert.equal(isRecapPath('/recap'), true);
  assert.equal(isRecapPath('/recap/'), true);
  assert.equal(isRecapPath('/2026-recap'), true);
  assert.equal(isRecapPath('/2026-recap/'), true);
  assert.equal(isRecapPath('/'), false);
  assert.equal(isRecapPath('/explore'), false);
});

test('getCountdownState locks strictly before 14:10 Europe/Istanbul and unlocks at exact release time', () => {
  const oneHourBefore = RECAP_RELEASE_MS - 3600 * 1000;
  const locked = getCountdownState(oneHourBefore, RECAP_RELEASE_MS);
  assert.equal(locked.isUnlocked, false);
  assert.equal(locked.formattedClock, '01:00:00');

  const atRelease = getCountdownState(RECAP_RELEASE_MS, RECAP_RELEASE_MS);
  assert.equal(atRelease.isUnlocked, true);
  assert.equal(atRelease.remainingMs, 0);
  assert.equal(atRelease.formattedClock, '00:00:00');

  const afterRelease = getCountdownState(RECAP_RELEASE_MS + 15000, RECAP_RELEASE_MS);
  assert.equal(afterRelease.isUnlocked, true);
});

test('computeGifStepIntervalMs accelerates over chapter progress and stays above safe floor', () => {
  const start = computeGifStepIntervalMs(
    { baseIntervalMs: 2500, minIntervalMs: 1200 },
    0,
    0
  );
  const mid = computeGifStepIntervalMs(
    { baseIntervalMs: 2500, minIntervalMs: 1200 },
    0.5,
    0
  );
  const endWithBeat = computeGifStepIntervalMs(
    { baseIntervalMs: 2500, minIntervalMs: 1200 },
    1,
    1
  );

  assert.equal(start, 2500);
  assert.ok(mid < start && mid > 1200);
  assert.ok(endWithBeat < mid);
  assert.ok(endWithBeat >= 380);
});

test('RECAP_CHAPTERS spans 7 geographic themes with re-curated music and massive trend query pool', () => {
  const ids = RECAP_CHAPTERS.map((c) => c.id);
  assert.deepEqual(ids, [
    'christmas',
    'school',
    'memes',
    'gaming',
    'viral',
    'night',
    'finale',
  ]);

  assert.equal(RECAP_CHAPTERS[0].defaultTrackArtist, 'Wham!');
  assert.equal(RECAP_CHAPTERS[2].defaultTrackArtist, 'Gorillaz');
  assert.equal(RECAP_CHAPTERS[6].defaultTrackArtist, 'Coldplay');
  assert.ok(GLOBAL_TREND_STREAM_QUERIES.length >= 40);
});

test('computeSpatialRegionMix pans right-side globe sounds right, left-side left, and occludes back hemisphere', () => {
  const { mixes, frontRegionId } = computeSpatialRegionMix([
    { id: 'school', viewX: 0.05, viewY: 0, facingDot: 0.96 },
    { id: 'memes', viewX: 1.25, viewY: 0.1, facingDot: 0.42 },
    { id: 'gaming', viewX: -1.25, viewY: 0.1, facingDot: 0.42 },
    { id: 'finale', viewX: 0, viewY: 0, facingDot: -0.92 },
  ]);

  assert.equal(frontRegionId, 'school');

  const school = mixes.find((m) => m.id === 'school')!;
  const rightSide = mixes.find((m) => m.id === 'memes')!;
  const leftSide = mixes.find((m) => m.id === 'gaming')!;
  const backSide = mixes.find((m) => m.id === 'finale')!;

  assert.ok(rightSide.pan > 0.6 && rightSide.pannerX > 0);
  assert.ok(leftSide.pan < -0.6 && leftSide.pannerX < 0);
  assert.ok(school.gain > rightSide.gain);
  assert.equal(backSide.gain, 0);
  assert.ok(backSide.lowpassHz < school.lowpassHz);
});

test('worldGeography places continents accurately and excludes mid-Pacific ocean', () => {
  assert.equal(isPointInWorldLand(29, 41), true);
  assert.equal(isPointInWorldLand(-98, 40), true);
  assert.equal(isPointInWorldLand(-50, -15), true);
  assert.equal(isPointInWorldLand(134, -25), true);
  assert.equal(isPointInWorldLand(-150, 0), false);

  const [cx, cy] = projectLonLatToCanvas(0, 0, 2048, 1024);
  assert.equal(cx, 1024);
  assert.equal(cy, 512);
  assert.ok(GLOBAL_TREND_HUBS.length >= 20);
});

test('latLonToVector3 places North Pole at +Y and preserves radius', () => {
  const [nx, ny, nz] = latLonToVector3(90, 0, 2);
  assert.ok(Math.abs(nx) < 1e-6);
  assert.ok(Math.abs(ny - 2) < 1e-6);
  assert.ok(Math.abs(nz) < 1e-6);

  const [ex, ey, ez] = latLonToVector3(15, -45, 3);
  const mag = Math.hypot(ex, ey, ez);
  assert.ok(Math.abs(mag - 3) < 1e-6);
});

test('musicApi allowlist permits official Apple preview hosts and rejects untrusted URLs', () => {
  assert.equal(
    isAllowedAudioPreviewUrl(
      'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/sample.m4a'
    ),
    true
  );
  assert.equal(isAllowedAudioPreviewUrl('http://audio-ssl.itunes.apple.com/x.m4a'), false);
  assert.equal(isAllowedAudioPreviewUrl('https://127.0.0.1/internal'), false);
  assert.equal(isAllowedAudioPreviewUrl('https://evil.example.com/x.m4a'), false);
  assert.equal(normalizeTrackId('gaming'), 'gaming');
  assert.equal(normalizeTrackId('../../etc/passwd'), 'christmas');
});

test('pickBestItunesTrack prefers original Wham Last Christmas preview over remixes', () => {
  const picked = pickBestItunesTrack(
    [
      {
        trackName: 'Last Christmas (Club Remix)',
        artistName: 'Wham!',
        previewUrl: 'https://audio-ssl.itunes.apple.com/remix.m4a',
      },
      {
        trackName: 'Last Christmas',
        artistName: 'Wham!',
        previewUrl: 'https://audio-ssl.itunes.apple.com/original.m4a',
      },
    ],
    CURATED_RECAP_TRACKS.christmas
  );
  assert.equal(picked?.previewUrl, 'https://audio-ssl.itunes.apple.com/original.m4a');
});

test('RECAP_PRESET_GIFS provides 384 pre-selected HTTPS animated GIFs covering 2026 trends', () => {
  assert.equal(RECAP_PRESET_GIFS.length, ATLAS_MAX_GIFS);
  assert.equal(ATLAS_MAX_GIFS % ATLAS_GIFS_PER_ROW, 0);
  assert.ok(SPRITE_ATLAS_WIDTH <= 4096 && SPRITE_ATLAS_HEIGHT <= 4096);
  assert.equal(ATLAS_ROWS_TOTAL * ATLAS_GIFS_PER_ROW, ATLAS_MAX_GIFS);

  const seen = new Set<string>();
  const seenPreviewUrls = new Set<string>();
  for (const item of RECAP_PRESET_GIFS) {
    assert.ok(!seen.has(item.id));
    seen.add(item.id);
    assert.ok(item.url.startsWith('https://'));
    assert.ok((item.previewUrl || '').startsWith('https://'));
    assert.ok(!seenPreviewUrls.has(item.previewUrl!));
    seenPreviewUrls.add(item.previewUrl!);
    assert.ok(item.title.length > 0);
  }
});

test('getGlobeCellGifIndex maps all 72x36 globe cells across all 384 GIFs without skipping any slot', () => {
  const seenIndices = new Set<number>();
  for (let r = 0; r < GLOBE_MOSAIC_ROWS; r++) {
    for (let c = 0; c < GLOBE_MOSAIC_COLS; c++) {
      const idx = getGlobeCellGifIndex(c, r, ATLAS_MAX_GIFS);
      assert.ok(idx >= 0 && idx < ATLAS_MAX_GIFS);
      seenIndices.add(idx);
    }
  }
  assert.equal(seenIndices.size, ATLAS_MAX_GIFS);
});

