import type { RecapTrackId } from '../server/musicApi.ts';

export const RECAP_RELEASE_ISO = '2026-12-07T14:10:00+03:00';
export const RECAP_RELEASE_MS = Date.parse(RECAP_RELEASE_ISO);

export interface CountdownState {
  isUnlocked: boolean;
  remainingMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  formattedClock: string;
}

export interface RecapChapter {
  id: RecapTrackId;
  indexLabel: string;
  title: string;
  shortLabel: string;
  regionTag: string;
  narratorLines: string[];
  globeLatDeg: number;
  globeLonDeg: number;
  cameraDistance: number;
  gifQueries: string[];
  trackId: RecapTrackId;
  defaultTrackTitle: string;
  defaultTrackArtist: string;
  bpm: number;
  baseIntervalMs: number;
  minIntervalMs: number;
  durationMs: number;
}

export interface SpatialRegionInput {
  id: RecapTrackId;
  /** Camera-space X coordinate relative to screen center (negative = left, positive = right) */
  viewX: number;
  /** Camera-space Y coordinate relative to screen center */
  viewY: number;
  /** Surface normal dot product with vector toward camera (-1 = far side, +1 = dead center front) */
  facingDot: number;
}

export interface SpatialRegionMix {
  id: RecapTrackId;
  /** Normalized stereo pan [-1..+1] */
  pan: number;
  /** Perceptual crossfade volume [0..1] */
  gain: number;
  /** Acoustic low-pass cutoff frequency (Hz) simulating globe horizon occlusion */
  lowpassHz: number;
  /** Approximate 3D speaker position in camera coordinates for HRTF PannerNode */
  pannerX: number;
  pannerY: number;
  pannerZ: number;
}

export const GLOBAL_TREND_STREAM_QUERIES: string[] = [
  'trending viral 2026',
  'punch monkey plushie meme',
  'six seven 67 meme',
  '2016 nostalgia throwback',
  'kinda chic aesthetic',
  'italian brainrot meme',
  'world cup 2026 soccer',
  'gta 6 vice city hype',
  'demon slayer infinity castle',
  'chiikawa cute anime',
  'formula 1 max verstappen',
  'lewis hamilton ferrari f1',
  'sabrina carpenter reaction',
  'bad bunny dance',
  'chappell roan pop',
  'charli xcx party',
  'capybara chill reaction',
  'confused hamster meme',
  'cat fisheye chaos meme',
  'patrick rabbit cabbage',
  'jensen huang nvidia ai',
  'nintendo switch 2 gaming',
  'minecraft movie meme',
  'solo leveling anime hype',
  'happy new year 2026 fireworks',
  'nba basketball dunk hype',
  'neon cyberpunk aesthetic',
  'gaming victory clutch',
  'movie reaction shocked',
  'fireworks confetti celebration',
  'dog funny cute',
  'anime hype action',
  'mind blown space',
  'retro arcade 80s',
  'laughing crying lol',
  'music festival crowd',
  'car drift racing',
  'coffee morning tired',
  'coding computer hacker',
  'abstract 3d loop',
  'ocean sunset waves',
  'city night lights',
  'disco glitter party',
  'winter snow cozy',
  'clapping applause ovation',
  'victory champion trophy',
  'laser show rave',
  'pixel art retro',
  'universe galaxy stars',
  'world travel map',
];

export const RECAP_CHAPTERS: RecapChapter[] = [
  {
    id: 'christmas',
    indexLabel: '01',
    title: 'Kış & Yılbaşı Akımı',
    shortLabel: 'Kış',
    regionTag: '59°N · Kuzey Avrupa',
    narratorLines: [
      'Aralık gecelerinde kar yağarken bütün kuzey yarımküre tek bir ritme bağlandı.',
    ],
    globeLatDeg: 59.3,
    globeLonDeg: 18.1,
    cameraDistance: 3.95,
    gifQueries: ['christmas funny celebration', 'happy new year fireworks', 'winter snow party'],
    trackId: 'christmas',
    defaultTrackTitle: 'Last Christmas',
    defaultTrackArtist: 'Wham!',
    bpm: 108,
    baseIntervalMs: 2200,
    minIntervalMs: 1450,
    durationMs: 20000,
  },
  {
    id: 'school',
    indexLabel: '02',
    title: 'İstanbul & Kampüs Ruhu',
    shortLabel: 'İstanbul',
    regionTag: '41°N · İstanbul',
    narratorLines: [
      'Sabah 08:30 kahvesi, kampüs koridorları ve bitmeyen gençlik enerjisi.',
    ],
    globeLatDeg: 41.0,
    globeLonDeg: 29.0,
    cameraDistance: 3.95,
    gifQueries: ['school tired student meme', 'studying exam panic funny', 'coffee morning sleepy'],
    trackId: 'school',
    defaultTrackTitle: 'Kids',
    defaultTrackArtist: 'MGMT',
    bpm: 123,
    baseIntervalMs: 1750,
    minIntervalMs: 1150,
    durationMs: 20000,
  },
  {
    id: 'memes',
    indexLabel: '03',
    title: 'Tokyo Meme Üssü',
    shortLabel: 'Tokyo',
    regionTag: '35°N · Tokyo',
    narratorLines: [
      'İnternetin ortak dili olan kedi bakışları, anime tepkileri ve sonsuz meme döngüleri.',
    ],
    globeLatDeg: 35.7,
    globeLonDeg: 139.7,
    cameraDistance: 3.95,
    gifQueries: ['viral cat meme reaction', 'shocked funny meme', 'anime reaction hype'],
    trackId: 'memes',
    defaultTrackTitle: 'Feel Good Inc.',
    defaultTrackArtist: 'Gorillaz',
    bpm: 139,
    baseIntervalMs: 1350,
    minIntervalMs: 850,
    durationMs: 19000,
  },
  {
    id: 'gaming',
    indexLabel: '04',
    title: 'Kuzey Amerika & Neon Arcade',
    shortLabel: 'Oyun',
    regionTag: '40°N · New York',
    narratorLines: [
      'Neon ışıklar altında son saniye zaferleri ve pop kültür fırtınası.',
    ],
    globeLatDeg: 40.7,
    globeLonDeg: -74.0,
    cameraDistance: 3.95,
    gifQueries: ['gaming victory hype', 'esports reaction celebration', 'retro arcade pixel'],
    trackId: 'gaming',
    defaultTrackTitle: 'Blinding Lights',
    defaultTrackArtist: 'The Weeknd',
    bpm: 171,
    baseIntervalMs: 1050,
    minIntervalMs: 680,
    durationMs: 19000,
  },
  {
    id: 'viral',
    indexLabel: '05',
    title: 'Rio & Güney Dans Akımı',
    shortLabel: 'Rio',
    regionTag: '22°S · Rio de Janeiro',
    narratorLines: [
      'Güney yarımküreden bütün dünyaya yayılan viral dans dalgaları.',
    ],
    globeLatDeg: -22.9,
    globeLonDeg: -43.2,
    cameraDistance: 3.95,
    gifQueries: ['viral dance party', 'happy celebration groove', 'trending crowd concert'],
    trackId: 'viral',
    defaultTrackTitle: 'Levitating',
    defaultTrackArtist: 'Dua Lipa',
    bpm: 103,
    baseIntervalMs: 850,
    minIntervalMs: 540,
    durationMs: 18500,
  },
  {
    id: 'night',
    indexLabel: '06',
    title: 'Londra Gece Hattı',
    shortLabel: 'Londra',
    regionTag: '51°N · Londra',
    narratorLines: [
      'Gece üçte parlayan şehir ışıkları ve hipnotik döngüler.',
    ],
    globeLatDeg: 51.5,
    globeLonDeg: -0.1,
    cameraDistance: 3.95,
    gifQueries: ['neon night aesthetic', 'midnight city synthwave', 'late night scrolling'],
    trackId: 'night',
    defaultTrackTitle: 'Nightcall',
    defaultTrackArtist: 'Kavinsky',
    bpm: 91,
    baseIntervalMs: 700,
    minIntervalMs: 460,
    durationMs: 18500,
  },
  {
    id: 'finale',
    indexLabel: '07',
    title: 'Pasifik & Küre Finali',
    shortLabel: 'Final',
    regionTag: '18°S · Pasifik',
    narratorLines: [
      'Bütün kıtaların ışıkları aynı gökyüzünde birleşiyor.',
    ],
    globeLatDeg: -18.0,
    globeLonDeg: 162.0,
    cameraDistance: 3.95,
    gifQueries: ['confetti fireworks epic', 'party explosion trending', 'winner celebration'],
    trackId: 'finale',
    defaultTrackTitle: 'A Sky Full of Stars',
    defaultTrackArtist: 'Coldplay',
    bpm: 125,
    baseIntervalMs: 560,
    minIntervalMs: 380,
    durationMs: 18000,
  },
];

export function isRecapPath(pathname: string): boolean {
  const normalized = pathname.trim().toLowerCase().replace(/\/+$/, '') || '/';
  return normalized === '/recap' || normalized === '/2026-recap';
}

export function getCountdownState(
  nowMs: number,
  releaseMs: number = RECAP_RELEASE_MS
): CountdownState {
  const remainingMs = Math.max(0, releaseMs - nowMs);
  if (remainingMs === 0) {
    return {
      isUnlocked: true,
      remainingMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      formattedClock: '00:00:00',
    };
  }

  const totalSeconds = Math.ceil(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hoursTotal = Math.floor(totalSeconds / 3600);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  const formattedClock = `${pad(hoursTotal)}:${pad(minutes)}:${pad(seconds)}`;

  return {
    isUnlocked: false,
    remainingMs,
    days,
    hours,
    minutes,
    seconds,
    formattedClock,
  };
}

export function computeGifStepIntervalMs(
  chapter: Pick<RecapChapter, 'baseIntervalMs' | 'minIntervalMs'>,
  chapterProgress: number,
  beatEnergy = 0
): number {
  const clampedProgress = Math.max(0, Math.min(1, chapterProgress));
  const easedProgress = clampedProgress * clampedProgress * 0.45 + clampedProgress * 0.55;
  const rawInterval =
    chapter.baseIntervalMs -
    (chapter.baseIntervalMs - chapter.minIntervalMs) * easedProgress;

  const beatClamped = Math.max(0, Math.min(1, beatEnergy));
  const beatTightening = 1 - beatClamped * 0.14;
  return Math.max(380, Math.round(rawInterval * beatTightening));
}

/**
 * Maps each globe region's camera-relative vector into true 3D spatial audio parameters:
 * - Rotating the globe left shifts regions on the right side (+viewX) into the right ear (pan > 0),
 *   and shifts regions on the left side (-viewX) into the left ear (pan < 0).
 * - Front-facing regions bloom clearly (high gain + wide 18kHz spectrum); regions rotating behind
 *   the horizon gently crossfade down and mellow via acoustic low-pass occlusion.
 */
export function computeSpatialRegionMix(
  regions: SpatialRegionInput[],
  globeRadius = 1.48
): { mixes: SpatialRegionMix[]; frontRegionId: RecapTrackId } {
  if (regions.length === 0) {
    return { mixes: [], frontRegionId: 'christmas' };
  }

  let bestId = regions[0].id;
  let bestFacing = -Infinity;

  const rawWeights = regions.map((r) => {
    if (r.facingDot > bestFacing) {
      bestFacing = r.facingDot;
      bestId = r.id;
    }
    // Smooth perceptual front-hemisphere weight: peaks when facing camera (+1), fades softly past horizon
    const normalized = Math.max(0, (r.facingDot + 0.35) / 1.35);
    return Math.pow(normalized, 2.2);
  });

  const weightSum = rawWeights.reduce((acc, w) => acc + w, 0) || 1;

  const mixes: SpatialRegionMix[] = regions.map((r, idx) => {
    const pan = Math.max(-0.96, Math.min(0.96, r.viewX / Math.max(0.5, globeRadius * 0.92)));
    const frontFactor = Math.max(0, (r.facingDot + 0.25) / 1.25);
    const lowpassHz = Math.round(700 + Math.pow(frontFactor, 1.5) * 17300);

    // Keep top regions crisp while preventing sum from clipping
    const normalizedGain = Math.min(1, (rawWeights[idx] / weightSum) * 1.65);
    const gain = normalizedGain < 0.03 ? 0 : Number(normalizedGain.toFixed(4));

    return {
      id: r.id,
      pan: Number(pan.toFixed(4)),
      gain,
      lowpassHz,
      pannerX: Number((r.viewX * 2.4).toFixed(3)),
      pannerY: Number((r.viewY * 1.4).toFixed(3)),
      pannerZ: Number((-1.2 - Math.max(0, 1 - r.facingDot) * 2.2).toFixed(3)),
    };
  });

  return { mixes, frontRegionId: bestId };
}

export const GLOBE_MOSAIC_COLS = 72;
export const GLOBE_MOSAIC_ROWS = 36;

/**
 * Deterministic cell-to-GIF mapping matching the WebGL sphere shader exactly,
 * so clicking any moving tile resolves its exact animated GIF item.
 */
export function getGlobeCellGifIndex(
  col: number,
  row: number,
  gifCount: number
): number {
  const safeCount = Math.max(1, Math.floor(gifCount));
  const c = Math.max(0, Math.min(GLOBE_MOSAIC_COLS - 1, Math.floor(col)));
  const r = Math.max(0, Math.min(GLOBE_MOSAIC_ROWS - 1, Math.floor(row)));
  const cellIdx = r * GLOBE_MOSAIC_COLS + c;
  return (cellIdx * 29 + r * 17) % safeCount;
}

export function latLonToVector3(
  latDeg: number,
  lonDeg: number,
  radius: number
): [number, number, number] {
  const phi = ((90 - latDeg) * Math.PI) / 180;
  const theta = ((lonDeg + 180) * Math.PI) / 180;

  const x = -(radius * Math.sin(phi) * Math.cos(theta));
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return [x, y, z];
}

export function pickNarratorLine(chapter: RecapChapter, stepIndex: number): string {
  if (chapter.narratorLines.length === 0) return chapter.title;
  const safeIndex = Math.abs(stepIndex) % chapter.narratorLines.length;
  return chapter.narratorLines[safeIndex];
}
