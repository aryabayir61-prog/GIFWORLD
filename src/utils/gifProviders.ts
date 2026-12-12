import type { GifCategory, GifItem } from '../types/gif.ts';

const ALLOWED_MEDIA_HOSTS = new Set([
  'media.giphy.com',
  'media0.giphy.com',
  'media1.giphy.com',
  'media2.giphy.com',
  'media3.giphy.com',
  'media4.giphy.com',
  'i.giphy.com',
  'media.tenor.com',
  'media1.tenor.com',
  'media2.tenor.com',
  'c.tenor.com',
]);

export const CATEGORY_TO_SEARCH_TERM: Record<GifCategory, string> = {
  Trend: 'trending',
  'Sana Özel': 'aesthetic viral',
  Tümü: 'viral reaction',
  Komedi: 'funny',
  Sinema: 'movie cinema',
  Oyun: 'gaming',
  Soyut: 'abstract loop',
  Uzay: 'space galaxy',
  Retro: 'retro 80s',
  Doğa: 'nature aesthetic',
  Sanat: 'digital art',
};

export function isAllowedGifMediaUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  if (rawUrl.startsWith('/gifs/')) return true;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && ALLOWED_MEDIA_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function buildProviderSearchSlug(rawQuery: string): string {
  const transliterated = (rawQuery || '')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/İ/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .toLocaleLowerCase('en-US')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .replace(/\s+/g, '-');

  return transliterated || 'trending';
}

function cleanGifTitle(raw: string, category: string): string {
  const trimmed = (raw || '')
    .replace(/\s+GIF(\s+by\s+.*)?$/i, '')
    .trim();
  if (trimmed.length > 0 && trimmed.length <= 72) {
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  }
  if (trimmed.length > 72) {
    return `${trimmed.slice(0, 69).trim()}...`;
  }
  return `${category} GIF`;
}

function resolveItemCategory(
  requestedCategory: GifCategory
): Exclude<GifCategory, 'Trend' | 'Sana Özel' | 'Tümü'> {
  if (
    requestedCategory !== 'Trend' &&
    requestedCategory !== 'Sana Özel' &&
    requestedCategory !== 'Tümü'
  ) {
    return requestedCategory;
  }
  return 'Sanat';
}

export interface GiphyApiItem {
  id?: string;
  title?: string;
  url?: string;
  slug?: string;
  username?: string;
  tags?: string[];
  user?: {
    display_name?: string;
    username?: string;
    avatar_url?: string;
  } | null;
  images?: {
    original?: { url?: string; width?: string | number; height?: string | number };
    fixed_width?: { url?: string; width?: string | number; height?: string | number };
  };
}

function extractSlugTags(slugOrUrl: string | undefined, id: string): string[] {
  if (!slugOrUrl) return [];
  const lastSegment = slugOrUrl.split('/').filter(Boolean).pop() || '';
  const withoutId = lastSegment.replace(new RegExp(`-?${id}$`, 'i'), '');
  return withoutId
    .split('-')
    .map((w) => w.trim().toLowerCase())
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w))
    .slice(0, 4);
}

export function normalizeGiphyResults(
  results: GiphyApiItem[],
  requestedCategory: GifCategory
): GifItem[] {
  const category = resolveItemCategory(requestedCategory);
  const items: GifItem[] = [];

  for (const raw of results) {
    if (!raw?.id) continue;
    const orig = raw.images?.original;
    const fixed = raw.images?.fixed_width;
    const url = orig?.url || fixed?.url || '';
    const previewUrl = fixed?.url || url;

    if (!isAllowedGifMediaUrl(url) || !isAllowedGifMediaUrl(previewUrl)) continue;

    const width = Number(fixed?.width || orig?.width) || 280;
    const height = Number(fixed?.height || orig?.height) || 220;
    const handle = (raw.user?.username || raw.username || '').trim();
    const displayName = (raw.user?.display_name || handle || 'GIPHY').trim();
    const avatarRaw = raw.user?.avatar_url || '';
    const creatorAvatar = isAllowedGifMediaUrl(avatarRaw) ? avatarRaw : undefined;
    const extraTags = Array.isArray(raw.tags)
      ? raw.tags.filter((t) => typeof t === 'string' && t.trim().length > 0).slice(0, 4)
      : extractSlugTags(raw.slug || raw.url, raw.id);

    items.push({
      id: `giphy-${raw.id}`,
      title: cleanGifTitle(raw.title || '', category),
      url,
      previewUrl,
      width,
      height,
      category,
      tags: Array.from(new Set(['giphy', category.toLocaleLowerCase('tr-TR'), ...extraTags])),
      creatorName: displayName,
      creatorHandle: handle ? `@${handle}` : '@giphy',
      creatorTitle: handle ? 'GIPHY Üreticisi' : 'GIPHY Arşivi',
      creatorAvatar,
      source: 'GIPHY',
      externalUrl: raw.url?.startsWith('https://giphy.com/') ? raw.url : undefined,
      likes: 280 + ((raw.id.charCodeAt(0) * 31 + raw.id.length * 19) % 2400),
      isTrending: requestedCategory === 'Trend',
      createdAt: 'GIPHY',
    });
  }

  return items;
}

function extractBalancedArrayAfterKey(text: string, key: string): unknown[] | null {
  const marker = `"${key}":`;
  let searchFrom = 0;

  while (true) {
    const idx = text.indexOf(marker, searchFrom);
    if (idx === -1) return null;

    const arrStart = text.indexOf('[', idx + marker.length);
    if (arrStart === -1 || arrStart - idx > marker.length + 8) {
      searchFrom = idx + marker.length;
      continue;
    }

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = arrStart; i < text.length; i++) {
      const ch = text[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\' && inString) {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;

      if (ch === '[') {
        depth++;
      } else if (ch === ']') {
        depth--;
        if (depth === 0) {
          try {
            const parsed = JSON.parse(text.slice(arrStart, i + 1));
            if (Array.isArray(parsed)) return parsed;
          } catch {
            // Try next occurrence if this slice wasn't valid JSON
          }
          break;
        }
      }
    }

    searchFrom = idx + marker.length;
  }
}

export function extractGiphyResultsFromHtml(html: string): GiphyApiItem[] {
  if (!html) return [];

  const pushes = html.matchAll(/self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g);
  let unescaped = '';
  for (const match of pushes) {
    try {
      unescaped += JSON.parse(`"${match[1]}"`) as string;
    } catch {
      // Ignore malformed chunk
    }
  }

  if (!unescaped) return [];

  const list =
    extractBalancedArrayAfterKey(unescaped, 'initialGifs') ||
    extractBalancedArrayAfterKey(unescaped, 'gifs');

  return Array.isArray(list) ? (list as GiphyApiItem[]) : [];
}

export interface TenorRawMediaFormat {
  url?: string;
  dims?: [number, number];
  size?: number;
}

export interface TenorRawResult {
  id?: string;
  title?: string;
  content_description?: string;
  h1_title?: string;
  itemurl?: string;
  url?: string;
  tags?: string[];
  flags?: string[];
  shares?: number;
  user?: {
    username?: string;
    partnername?: string;
    avatars?: Record<string, string>;
  } | null;
  media_formats?: {
    gif?: TenorRawMediaFormat;
    mediumgif?: TenorRawMediaFormat;
    tinygif?: TenorRawMediaFormat;
    nanogif?: TenorRawMediaFormat;
  };
}

function findTenorResultsRecursive(node: unknown, depth = 0): TenorRawResult[] | null {
  if (!node || typeof node !== 'object' || depth > 8) return null;
  if (Array.isArray(node)) {
    if (
      node.length > 0 &&
      typeof node[0] === 'object' &&
      node[0] !== null &&
      'media_formats' in node[0]
    ) {
      return node as TenorRawResult[];
    }
    return null;
  }

  const record = node as Record<string, unknown>;
  if (Array.isArray(record.results)) {
    const found = findTenorResultsRecursive(record.results, depth + 1);
    if (found) return found;
  }

  for (const value of Object.values(record)) {
    const found = findTenorResultsRecursive(value, depth + 1);
    if (found) return found;
  }
  return null;
}

export function extractTenorResultsFromHtml(html: string): TenorRawResult[] {
  if (!html) return [];

  const scripts = html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi);
  for (const match of scripts) {
    const content = match[1];
    if (!content.includes('media_formats') || !content.includes('tinygif')) continue;
    try {
      const parsed = JSON.parse(content) as {
        universal?: { search?: Record<string, { results?: TenorRawResult[] }> };
      };
      const searchMap = parsed?.universal?.search;
      if (searchMap && typeof searchMap === 'object') {
        const firstKey = Object.keys(searchMap)[0];
        const directResults = firstKey ? searchMap[firstKey]?.results : undefined;
        if (Array.isArray(directResults) && directResults.length > 0) {
          return directResults;
        }
      }
      const fallback = findTenorResultsRecursive(parsed);
      if (fallback) return fallback;
    } catch {
      // Try next script block
    }
  }

  return [];
}

export function normalizeTenorResults(
  results: TenorRawResult[],
  requestedCategory: GifCategory
): GifItem[] {
  const category = resolveItemCategory(requestedCategory);
  const items: GifItem[] = [];

  for (const raw of results) {
    if (!raw?.id) continue;
    if (Array.isArray(raw.flags) && raw.flags.includes('static')) continue;

    const formats = raw.media_formats;
    const fullFormat = formats?.gif || formats?.mediumgif || formats?.tinygif;
    const previewFormat = formats?.tinygif || formats?.mediumgif || fullFormat;
    const url = fullFormat?.url || '';
    const previewUrl = previewFormat?.url || url;

    if (!isAllowedGifMediaUrl(url) || !isAllowedGifMediaUrl(previewUrl)) continue;

    const dims = previewFormat?.dims || fullFormat?.dims;
    const width = Number(dims?.[0]) || 280;
    const height = Number(dims?.[1]) || 220;

    const username = (raw.user?.username || '').trim();
    const displayName = (raw.user?.partnername || username || 'Tenor').trim();
    const avatarCandidates = raw.user?.avatars ? Object.values(raw.user.avatars) : [];
    const avatarRaw = avatarCandidates.find((a) => isAllowedGifMediaUrl(a));

    const rawTitle =
      raw.content_description || raw.title || raw.h1_title || '';
    const extraTags = Array.isArray(raw.tags)
      ? raw.tags.filter((t) => typeof t === 'string' && t.trim().length > 0).slice(0, 3)
      : [];

    const idSeed = raw.id.slice(-6);
    const fallbackLikes =
      310 +
      ((idSeed.charCodeAt(0) || 48) * 29 + (raw.id.length * 17)) % 2300;
    const sharesCount =
      typeof raw.shares === 'number' && raw.shares > 0
        ? Math.min(raw.shares, 99999)
        : fallbackLikes;

    items.push({
      id: `tenor-${raw.id}`,
      title: cleanGifTitle(rawTitle, category),
      url,
      previewUrl,
      width,
      height,
      category,
      tags: Array.from(new Set(['tenor', category.toLocaleLowerCase('tr-TR'), ...extraTags])),
      creatorName: displayName,
      creatorHandle: username ? `@${username}` : '@tenor',
      creatorTitle: username ? 'Tenor Üreticisi' : 'Tenor Arşivi',
      creatorAvatar: avatarRaw,
      source: 'Tenor',
      externalUrl: raw.itemurl?.startsWith('https://tenor.com/')
        ? raw.itemurl
        : raw.url?.startsWith('https://tenor.com/')
          ? raw.url
          : undefined,
      likes: sharesCount,
      isTrending: requestedCategory === 'Trend',
      createdAt: 'Tenor',
    });
  }

  return items;
}

export function interleaveGifsEvenly(
  giphyItems: GifItem[],
  tenorItems: GifItem[]
): GifItem[] {
  const result: GifItem[] = [];
  const seen = new Set<string>();
  const maxLen = Math.max(giphyItems.length, tenorItems.length);

  for (let i = 0; i < maxLen; i++) {
    const g = giphyItems[i];
    if (g && !seen.has(g.id)) {
      seen.add(g.id);
      result.push(g);
    }
    const t = tenorItems[i];
    if (t && !seen.has(t.id)) {
      seen.add(t.id);
      result.push(t);
    }
  }

  return result;
}

export function mergePaginatedGifs(existing: GifItem[], incoming: GifItem[]): GifItem[] {
  if (incoming.length === 0) return existing;
  const seen = new Set(existing.map((item) => item.id));
  const merged = [...existing];
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}
