import type { GifItem } from '../types/gif.ts';
import { buildProviderSearchSlug, interleaveGifsEvenly } from '../utils/gifProviders.ts';
import { fetchGiphySsrPool, fetchTenorPool } from './gifApi.ts';

export const RECAP_THEME_CHUNKS: readonly (readonly string[])[] = [
  // Part 0: 2026 Viral Memes, Kış, Yılbaşı & Hayvanlar
  [
    'trending',
    'viral 2026',
    'punch monkey plushie',
    'six seven meme',
    '2016 nostalgia',
    'kinda chic',
    'italian brainrot',
    'jensen huang ai',
    'happy new year 2026 fireworks',
    'christmas funny',
    'winter snow cozy',
    'cat fisheye meme',
    'capybara chill',
    'confused hamster',
    'shocked reaction meme',
    'laughing crying lol',
    'mind blown explosion',
    'patrick bateman nod',
    'blinking white guy',
    'confetti celebration party',
    'winner champion trophy',
    'panda tumbling cute',
    'penguin sliding snow',
    'duck dancing meme',
  ],
  // Part 1: 2026 Pop Müzik, Dans, Okul & Kültür
  [
    'bad bunny dance',
    'sabrina carpenter',
    'chappell roan',
    'charli xcx',
    'the weeknd blinding lights',
    'dua lipa dance',
    'billie eilish',
    'kendrick lamar',
    'wired headphones aesthetic',
    'school tired student',
    'studying exam panic',
    'coffee morning sleepy',
    'college campus vibe',
    'viral dance party',
    'music festival crowd',
    'concert stage lights',
    'disco glitter ball',
    'dj turntable neon',
    'friends laughing squad',
    'weekend party mood',
    'friday mood celebrate',
    'graduation cap toss',
    'pizza party night',
    'birthday cake candles',
  ],
  // Part 2: 2026 Oyun, Anime, Neon & Retro
  [
    'gta 6 vice city',
    'nintendo switch 2',
    'zelda link sword',
    'super mario nintendo',
    'minecraft movie',
    'demon slayer infinity castle',
    'tanjiro anime fight',
    'chiikawa cute',
    'solo leveling anime',
    'jujutsu kaisen',
    'one piece gear 5',
    'gaming victory clutch',
    'esports crowd cheer',
    'retro arcade pixel',
    'cyberpunk neon city',
    'synthwave sunset grid',
    'glitch neon art',
    'laser light rave',
    'coding computer hacker',
    'robot sci fi',
    'vr headset future',
    'speedrun fast',
    'arcade cabinet glowing',
    'samurai sword neon',
  ],
  // Part 3: FIFA World Cup 2026, F1, Gece, Uzay & Sinema
  [
    'world cup 2026',
    'fifa world cup goal',
    'messi argentina celebration',
    'turkish football goal',
    'formula 1 racing 2026',
    'max verstappen f1',
    'lewis hamilton ferrari',
    'nba basketball dunk',
    'knicks celebration',
    'olympics 2026 winter',
    'car drift racing',
    'midnight city lights',
    'late night aesthetic',
    'space galaxy nebula',
    'astronaut floating stars',
    'black hole cosmos',
    'earth planet globe',
    'abstract 3d loop',
    'kaleidoscope trippy loop',
    'ocean sunset waves',
    'northern lights aurora',
    'istanbul city night',
    'tokyo street rain',
    'new york times square',
  ],
];

const CACHE_TTL_MS = 15 * 60 * 1000;

interface ChunkCacheEntry {
  items: GifItem[];
  expiresAt: number;
}

const chunkCache = new Map<number, ChunkCacheEntry>();

export function normalizeRecapPoolPart(raw: unknown): number {
  const n = typeof raw === 'string' ? Number.parseInt(raw, 10) : 0;
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, RECAP_THEME_CHUNKS.length - 1);
}

export async function getRecapThemeChunkPayload(rawPart: unknown): Promise<{
  part: number;
  totalParts: number;
  items: GifItem[];
  cached: boolean;
}> {
  const part = normalizeRecapPoolPart(rawPart);
  const cached = chunkCache.get(part);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      part,
      totalParts: RECAP_THEME_CHUNKS.length,
      items: cached.items,
      cached: true,
    };
  }

  const queries = RECAP_THEME_CHUNKS[part];
  const giphyBucket: GifItem[] = [];
  const tenorBucket: GifItem[] = [];

  // Process queries in controlled parallel waves so both upstream sites stay fast and healthy
  const concurrency = 8;
  for (let i = 0; i < queries.length; i += concurrency) {
    const slice = queries.slice(i, i + concurrency);
    await Promise.allSettled(
      slice.map(async (q) => {
        const slug = buildProviderSearchSlug(q);
        const isPrimaryTrending = q === 'trending';
        const [gRes, tRes] = await Promise.allSettled([
          fetchGiphySsrPool(slug, 'Trend', isPrimaryTrending),
          fetchTenorPool(slug, 'Trend'),
        ]);
        if (gRes.status === 'fulfilled') giphyBucket.push(...gRes.value);
        if (tRes.status === 'fulfilled') tenorBucket.push(...tRes.value);
      })
    );
  }

  const interleaved = interleaveGifsEvenly(giphyBucket, tenorBucket);

  if (interleaved.length > 0) {
    chunkCache.set(part, {
      items: interleaved,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }

  return {
    part,
    totalParts: RECAP_THEME_CHUNKS.length,
    items: interleaved,
    cached: false,
  };
}
