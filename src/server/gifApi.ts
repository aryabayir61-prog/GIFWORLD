import type { GifCategory, GifItem } from '../types/gif.ts';
import {
  buildProviderSearchSlug,
  CATEGORY_TO_SEARCH_TERM,
  extractGiphyResultsFromHtml,
  extractTenorResultsFromHtml,
  interleaveGifsEvenly,
  normalizeGiphyResults,
  normalizeTenorResults,
  type GiphyApiItem,
} from '../utils/gifProviders.ts';

const PER_PROVIDER_PAGE = 12;
const MAX_OFFSET = 1200;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_SIZE = 1200;
const UPSTREAM_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const VALID_CATEGORIES = new Set<string>(Object.keys(CATEGORY_TO_SEARCH_TERM));

const TREND_EXPANSION_SLUGS = [
  'trending',
  'viral',
  'reaction',
  'meme',
  'aesthetic',
  'space',
  'retro',
  'gaming',
];

export interface GifApiPayload {
  items: GifItem[];
  hasMore: boolean;
  nextOffset: number;
  missingKey: false;
  provider: 'GIPHY+Tenor';
  cached: boolean;
  error?: boolean;
}

interface PoolCacheEntry {
  items: GifItem[];
  expiresAt: number;
}

interface PageCacheEntry {
  items: GifItem[];
  hasMore: boolean;
  nextOffset: number;
  expiresAt: number;
}

const providerPoolCache = new Map<string, PoolCacheEntry>();
const pageCache = new Map<string, PageCacheEntry>();

function setBoundedCache<T>(map: Map<string, T>, key: string, value: T): void {
  if (map.size >= MAX_CACHE_SIZE) {
    const firstKey = map.keys().next().value;
    if (firstKey) map.delete(firstKey);
  }
  map.set(key, value);
}

export function normalizeCategoryParam(raw: unknown): GifCategory {
  if (typeof raw === 'string' && VALID_CATEGORIES.has(raw)) {
    return raw as GifCategory;
  }
  return 'Trend';
}

export function normalizeQueryParam(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 80);
}

export function normalizeOffsetParam(raw: unknown): number {
  const num = typeof raw === 'string' ? Number.parseInt(raw, 10) : 0;
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(num, MAX_OFFSET);
}

function getExpansionSlug(
  baseTerm: string,
  category: GifCategory,
  cycle: number
): string {
  const baseSlug = buildProviderSearchSlug(baseTerm);
  if (cycle <= 0) return baseSlug;

  if (category === 'Trend' && baseTerm === 'trending') {
    return TREND_EXPANSION_SLUGS[cycle % TREND_EXPANSION_SLUGS.length];
  }

  const suffixes = ['gif', 'loop', 'meme', 'aesthetic', 'art'];
  return `${baseSlug}-${suffixes[(cycle - 1) % suffixes.length]}`;
}

async function fetchHtml(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: {
      'user-agent': UPSTREAM_USER_AGENT,
      'accept-language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
    },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) {
    throw new Error(`Upstream status ${res.status}`);
  }
  return res.text();
}

export async function fetchTenorPool(
  slug: string,
  category: GifCategory
): Promise<GifItem[]> {
  const cacheKey = `tenor::${category}::${slug}`;
  const cached = providerPoolCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }

  const html = await fetchHtml(`https://tenor.com/search/${encodeURIComponent(slug)}-gifs`);
  const raw = extractTenorResultsFromHtml(html);
  const items = normalizeTenorResults(raw, category);

  if (items.length > 0) {
    setBoundedCache(providerPoolCache, cacheKey, {
      items,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }
  return items;
}

export async function fetchGiphySsrPool(
  slug: string,
  category: GifCategory,
  isPrimaryTrending: boolean
): Promise<GifItem[]> {
  const cacheKey = `giphy-ssr::${category}::${slug}::${isPrimaryTrending ? '1' : '0'}`;
  const cached = providerPoolCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }

  const urls = isPrimaryTrending
    ? [
        'https://giphy.com/trending-gifs',
        `https://giphy.com/search/${encodeURIComponent(slug)}`,
      ]
    : [`https://giphy.com/search/${encodeURIComponent(slug)}`];

  const htmlPages = await Promise.allSettled(urls.map((u) => fetchHtml(u)));
  const seenIds = new Set<string>();
  const combined: GifItem[] = [];

  for (const res of htmlPages) {
    if (res.status !== 'fulfilled') continue;
    const rawList = extractGiphyResultsFromHtml(res.value);
    const normalized = normalizeGiphyResults(rawList, category);
    for (const item of normalized) {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        combined.push(item);
      }
    }
  }

  if (combined.length > 0) {
    setBoundedCache(providerPoolCache, cacheKey, {
      items: combined,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }
  return combined;
}

async function fetchGiphyOfficialApi(
  giphyKey: string,
  searchTerm: string,
  category: GifCategory,
  providerOffset: number
): Promise<{ items: GifItem[]; hasMore: boolean }> {
  const isTrending = category === 'Trend' && searchTerm === 'trending';
  const endpoint = isTrending
    ? `https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(giphyKey)}&limit=${PER_PROVIDER_PAGE}&offset=${providerOffset}&rating=pg-13`
    : `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(giphyKey)}&q=${encodeURIComponent(searchTerm)}&limit=${PER_PROVIDER_PAGE}&offset=${providerOffset}&rating=pg-13`;

  const res = await fetch(endpoint, { signal: AbortSignal.timeout(7000) });
  if (!res.ok) {
    throw new Error(`GIPHY API status ${res.status}`);
  }

  const json = (await res.json()) as {
    data?: GiphyApiItem[];
    pagination?: { total_count?: number; count?: number };
  };
  const rawList = Array.isArray(json.data) ? json.data : [];
  const items = normalizeGiphyResults(rawList, category);
  const totalCount = json.pagination?.total_count ?? 0;
  return {
    items,
    hasMore: items.length > 0 && providerOffset + items.length < totalCount,
  };
}

async function getGiphyBatch(
  giphyKey: string,
  searchTerm: string,
  category: GifCategory,
  providerOffset: number
): Promise<{ items: GifItem[]; hasMore: boolean }> {
  if (giphyKey && giphyKey !== 'MY_GIPHY_API_KEY') {
    try {
      const official = await fetchGiphyOfficialApi(
        giphyKey,
        searchTerm,
        category,
        providerOffset
      );
      if (official.items.length > 0) {
        return official;
      }
    } catch {
      // Fall back transparently to keyless GIPHY SSR feed
    }
  }

  const baseSlug = buildProviderSearchSlug(searchTerm);
  const isPrimaryTrending = category === 'Trend' && searchTerm === 'trending';
  const primaryPool = await fetchGiphySsrPool(baseSlug, category, isPrimaryTrending);

  if (providerOffset < primaryPool.length) {
    const slice = primaryPool.slice(providerOffset, providerOffset + PER_PROVIDER_PAGE);
    return {
      items: slice,
      hasMore: providerOffset + slice.length < MAX_OFFSET / 2,
    };
  }

  const extraIndex = providerOffset - primaryPool.length;
  const cycle = Math.floor(extraIndex / PER_PROVIDER_PAGE) + 1;
  const cycleOffset = extraIndex % PER_PROVIDER_PAGE;
  const expandedSlug = getExpansionSlug(searchTerm, category, cycle);
  const expandedPool = await fetchGiphySsrPool(expandedSlug, category, false);
  const slice = expandedPool.slice(cycleOffset, cycleOffset + PER_PROVIDER_PAGE);

  return {
    items: slice,
    hasMore: slice.length > 0 && providerOffset + slice.length < MAX_OFFSET / 2,
  };
}

async function getTenorBatch(
  searchTerm: string,
  category: GifCategory,
  providerOffset: number
): Promise<{ items: GifItem[]; hasMore: boolean }> {
  const baseSlug = buildProviderSearchSlug(searchTerm);
  const primaryPool = await fetchTenorPool(baseSlug, category);

  if (providerOffset < primaryPool.length) {
    const slice = primaryPool.slice(providerOffset, providerOffset + PER_PROVIDER_PAGE);
    return {
      items: slice,
      hasMore: providerOffset + slice.length < MAX_OFFSET / 2,
    };
  }

  const extraIndex = providerOffset - primaryPool.length;
  const cycle = Math.floor(extraIndex / PER_PROVIDER_PAGE) + 1;
  const cycleOffset = extraIndex % PER_PROVIDER_PAGE;
  const expandedSlug = getExpansionSlug(searchTerm, category, cycle);
  const expandedPool = await fetchTenorPool(expandedSlug, category);
  const slice = expandedPool.slice(cycleOffset, cycleOffset + PER_PROVIDER_PAGE);

  return {
    items: slice,
    hasMore: slice.length > 0 && providerOffset + slice.length < MAX_OFFSET / 2,
  };
}

export async function getGifApiPayload(params: {
  category?: unknown;
  q?: unknown;
  offset?: unknown;
}): Promise<GifApiPayload> {
  const category = normalizeCategoryParam(params.category);
  const q = normalizeQueryParam(params.q);
  const offset = normalizeOffsetParam(params.offset);
  const searchTerm = q || CATEGORY_TO_SEARCH_TERM[category] || 'trending';
  const cacheKey = `${category}::${searchTerm.toLocaleLowerCase('tr-TR')}::${offset}`;

  const cached = pageCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      items: cached.items,
      hasMore: cached.hasMore,
      nextOffset: cached.nextOffset,
      missingKey: false,
      provider: 'GIPHY+Tenor',
      cached: true,
    };
  }

  const giphyKey = (process.env.GIPHY_API_KEY || '').trim();
  const providerOffset = Math.floor(offset / 2);

  const [giphyOutcome, tenorOutcome] = await Promise.allSettled([
    getGiphyBatch(giphyKey, searchTerm, category, providerOffset),
    getTenorBatch(searchTerm, category, providerOffset),
  ]);

  const giphyItems =
    giphyOutcome.status === 'fulfilled' ? giphyOutcome.value.items : [];
  const tenorItems =
    tenorOutcome.status === 'fulfilled' ? tenorOutcome.value.items : [];

  const giphyMore =
    giphyOutcome.status === 'fulfilled' ? giphyOutcome.value.hasMore : false;
  const tenorMore =
    tenorOutcome.status === 'fulfilled' ? tenorOutcome.value.hasMore : false;

  const items = interleaveGifsEvenly(giphyItems, tenorItems);

  if (items.length === 0 && giphyOutcome.status === 'rejected' && tenorOutcome.status === 'rejected') {
    return {
      items: [],
      hasMore: false,
      nextOffset: offset,
      missingKey: false,
      provider: 'GIPHY+Tenor',
      cached: false,
      error: true,
    };
  }

  const nextOffset = offset + items.length;
  const hasMore =
    items.length > 0 && (giphyMore || tenorMore) && nextOffset < MAX_OFFSET;

  if (items.length > 0) {
    setBoundedCache(pageCache, cacheKey, {
      items,
      hasMore,
      nextOffset,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }

  return {
    items,
    hasMore,
    nextOffset,
    missingKey: false,
    provider: 'GIPHY+Tenor',
    cached: false,
  };
}
