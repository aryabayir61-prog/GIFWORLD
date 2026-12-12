import type { AppViewMode, GifCategory, GifItem, NewGifFormInput } from '../types/gif';

export interface FilterParams {
  gifs: GifItem[];
  viewMode: AppViewMode;
  category: GifCategory;
  searchQuery: string;
  likedIds: Set<string>;
  favoriteIds: Set<string>;
}

export function normalizeText(value: string): string {
  return value.toLocaleLowerCase('tr-TR').trim();
}

export function filterGifs({
  gifs,
  viewMode,
  category,
  searchQuery,
  likedIds,
  favoriteIds,
}: FilterParams): GifItem[] {
  const query = normalizeText(searchQuery);

  let result = gifs.filter((gif) => {
    if (viewMode === 'favorites' && !favoriteIds.has(gif.id)) {
      return false;
    }
    if (viewMode === 'liked' && !likedIds.has(gif.id)) {
      return false;
    }

    if (viewMode === 'explore') {
      if (category === 'Trend') {
        if (!gif.isTrending) return false;
      } else if (category !== 'Tümü' && category !== 'Sana Özel') {
        if (gif.category !== category) return false;
      }
    }

    if (query.length > 0) {
      const haystacks = [
        gif.title,
        gif.category,
        gif.creatorName,
        gif.creatorHandle,
        ...gif.tags,
      ];
      const matched = haystacks.some((item) => normalizeText(item).includes(query));
      if (!matched) return false;
    }

    return true;
  });

  if (viewMode === 'explore' && category === 'Trend') {
    result = [...result].sort((a, b) => {
      const aScore = a.likes + (likedIds.has(a.id) ? 1 : 0);
      const bScore = b.likes + (likedIds.has(b.id) ? 1 : 0);
      return bScore - aScore;
    });
  }

  return result;
}

/**
 * Distributes GIFs into N columns greedily by placing each item into
 * the currently shortest column based on normalized aspect ratio height.
 * Guarantees seamless edge-to-edge zero-gap masonry balance.
 */
export function distributeIntoColumns(items: GifItem[], columnCount: number): GifItem[][] {
  const safeCount = Math.max(1, Math.floor(columnCount));
  const columns: GifItem[][] = Array.from({ length: safeCount }, () => []);
  const heights = new Array<number>(safeCount).fill(0);

  for (const item of items) {
    let shortestIdx = 0;
    for (let i = 1; i < safeCount; i++) {
      if (heights[i] < heights[shortestIdx]) {
        shortestIdx = i;
      }
    }
    columns[shortestIdx].push(item);
    const ratioHeight = item.width > 0 ? item.height / item.width : 1;
    heights[shortestIdx] += ratioHeight;
  }

  return columns;
}

export function getColumnCountForWidth(width: number): number {
  if (width >= 1536) return 6;
  if (width >= 1200) return 5;
  if (width >= 900) return 4;
  if (width >= 600) return 3;
  return 2;
}

export function toggleIdInSet(current: Set<string>, id: string): Set<string> {
  const next = new Set(current);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  return next;
}

export function formatCompactCount(count: number): string {
  if (count >= 1000) {
    const k = (count / 1000).toFixed(1).replace(/\.0$/, '');
    return `${k}B`;
  }
  return String(count);
}

export interface ValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof NewGifFormInput, string>>;
}

export function validateNewGifInput(input: NewGifFormInput): ValidationResult {
  const errors: Partial<Record<keyof NewGifFormInput, string>> = {};

  if (!input.title.trim()) {
    errors.title = 'GIF başlığı gerekli.';
  }
  const url = input.url.trim();
  if (!url) {
    errors.url = 'GIF bağlantısı gerekli.';
  } else {
    const isRelative = url.startsWith('/gifs/');
    const isHttp = /^https?:\/\/.+/i.test(url);
    if (!isRelative && !isHttp) {
      errors.url = 'Geçerli bir https:// veya /gifs/ adresi girin.';
    }
  }
  if (!input.creatorName.trim()) {
    errors.creatorName = 'Oluşturan adı gerekli.';
  }
  const handle = input.creatorHandle.trim();
  if (!handle || handle.length < 2) {
    errors.creatorHandle = 'Kullanıcı adı gerekli.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
