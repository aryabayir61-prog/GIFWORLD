import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Bookmark, Heart } from 'lucide-react';
import type { AppViewMode, GifItem } from '../types/gif';
import {
  distributeIntoColumns,
  formatCompactCount,
  getColumnCountForWidth,
} from '../utils/gifLogic';

interface MasonryGridProps {
  gifs: GifItem[];
  isLoading: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  loadError: boolean;
  viewMode: AppViewMode;
  searchQuery: string;
  likedIds: Set<string>;
  favoriteIds: Set<string>;
  holdingGifId?: string | null;
  holdProgress?: number;
  activeDragGifId?: string | null;
  shouldSuppressTileClick?: () => boolean;
  onTilePointerDown?: (
    gif: GifItem,
    event: ReactPointerEvent<HTMLElement>
  ) => void;
  onSelectGif: (gif: GifItem) => void;
  onToggleLike: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onResetFilters: () => void;
  onLoadMore: () => void;
  onRetry: () => void;
}

interface GifTileProps {
  gif: GifItem;
  isLiked: boolean;
  isFavorite: boolean;
  eager: boolean;
  isHolding: boolean;
  holdProgress: number;
  isDragged: boolean;
  shouldSuppressTileClick?: () => boolean;
  onTilePointerDown?: (
    gif: GifItem,
    event: ReactPointerEvent<HTMLElement>
  ) => void;
  onSelect: (gif: GifItem) => void;
  onToggleLike: (id: string) => void;
  onToggleFavorite: (id: string) => void;
}

function useReactionPop(active: boolean): boolean {
  const [popping, setPopping] = useState(false);
  const prevActiveRef = useRef(active);

  useEffect(() => {
    if (active && !prevActiveRef.current) {
      setPopping(true);
      const timer = window.setTimeout(() => setPopping(false), 360);
      prevActiveRef.current = active;
      return () => window.clearTimeout(timer);
    }
    prevActiveRef.current = active;
  }, [active]);

  return popping;
}

function GifTile({
  gif,
  isLiked,
  isFavorite,
  eager,
  isHolding,
  holdProgress,
  isDragged,
  shouldSuppressTileClick,
  onTilePointerDown,
  onSelect,
  onToggleLike,
  onToggleFavorite,
}: GifTileProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const likePopping = useReactionPop(isLiked);
  const favPopping = useReactionPop(isFavorite);
  const displayLikes = gif.likes + (isLiked ? 1 : 0);
  const showHoldRing = isHolding && holdProgress > 0;
  const ringCircumference = 2 * Math.PI * 16;

  return (
    <article
      data-testid="gif-tile"
      data-holding={showHoldRing ? 'true' : 'false'}
      data-dragged={isDragged ? 'true' : 'false'}
      onPointerDown={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest('[data-action-btn="true"]')) return;
        onTilePointerDown?.(gif, e);
      }}
      onContextMenu={(e) => {
        if (isHolding || isDragged) {
          e.preventDefault();
        }
      }}
      className={`animate-tile-in group relative w-full overflow-hidden bg-[#0c0c10] m-0 p-0 border-0 rounded-none select-none transition-all duration-150 ${
        isDragged
          ? 'opacity-35 scale-[0.97]'
          : showHoldRing
            ? 'scale-[0.975]'
            : ''
      }`}
    >
      <button
        type="button"
        draggable={false}
        onClick={(e) => {
          if (shouldSuppressTileClick?.()) {
            e.preventDefault();
            return;
          }
          onSelect(gif);
        }}
        aria-label={`${gif.title} — ${gif.creatorHandle} detayını aç`}
        className="block w-full p-0 m-0 border-0 bg-transparent cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
      >
        {imgFailed ? (
          <div
            style={{ aspectRatio: `${gif.width} / ${gif.height}` }}
            className="flex w-full flex-col items-center justify-center bg-zinc-900 px-4 text-center"
          >
            <span className="text-xs font-medium text-zinc-300">{gif.title}</span>
            <span className="mt-1 text-[11px] text-zinc-500">{gif.creatorHandle}</span>
          </div>
        ) : (
          <img
            src={gif.previewUrl || gif.url}
            alt={gif.title}
            width={gif.width}
            height={gif.height}
            draggable={false}
            loading={eager ? 'eager' : 'lazy'}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="block w-full h-auto object-cover pointer-events-none transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
        )}
      </button>

      {/* Hold-to-pick-up tactile progress indicator (only visible after 85ms hold) */}
      {showHoldRing && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/35 backdrop-blur-[1px]"
        >
          <div className="relative flex h-12 w-12 items-center justify-center rounded-full bg-[#070709]/80 border border-white/15 shadow-lg">
            <svg className="h-10 w-10 -rotate-90" viewBox="0 0 40 40">
              <circle
                cx="20"
                cy="20"
                r="16"
                fill="none"
                stroke="rgba(255,255,255,0.18)"
                strokeWidth="2.5"
              />
              <circle
                cx="20"
                cy="20"
                r="16"
                fill="none"
                stroke="#ffffff"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringCircumference * (1 - holdProgress)}
              />
            </svg>
            <Bookmark className="absolute h-3.5 w-3.5 text-white" />
          </div>
        </div>
      )}

      {/* Frameless hover scrim: invisible at rest so GIFs remain pure edge-to-edge */}
      <div
        className={`pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent transition-opacity duration-200 flex flex-col justify-end p-3 ${
          isHolding || isDragged
            ? 'opacity-0'
            : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
        }`}
      >
        <div className="pointer-events-auto flex items-end justify-between gap-2">
          <div className="min-w-0 text-left">
            <p className="truncate text-xs font-medium text-white">
              {gif.title}
            </p>
            <p className="truncate text-[11px] text-zinc-300">
              {gif.creatorHandle}
              <span className="mx-1.5 text-zinc-500" aria-hidden="true">·</span>
              <span className="font-mono-tabular">{formatCompactCount(displayLikes)}</span>
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-action-btn="true"
              onClick={() => onToggleLike(gif.id)}
              aria-label={isLiked ? `${gif.title} beğenisini kaldır` : `${gif.title} beğen`}
              aria-pressed={isLiked}
              className={`flex h-8 w-8 items-center justify-center rounded-full cursor-pointer ${
                isLiked
                  ? 'liquid-glass-active'
                  : 'liquid-glass liquid-glass-interactive text-white'
              }`}
            >
              <Heart
                className={`h-3.5 w-3.5 transition-transform duration-150 ${
                  isLiked ? 'fill-current' : ''
                } ${likePopping ? 'animate-heart-pop' : ''}`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              data-action-btn="true"
              onClick={() => onToggleFavorite(gif.id)}
              aria-label={
                isFavorite
                  ? `${gif.title} favorilerden çıkar`
                  : `${gif.title} favorilere ekle`
              }
              aria-pressed={isFavorite}
              className={`flex h-8 w-8 items-center justify-center rounded-full cursor-pointer ${
                isFavorite
                  ? 'liquid-glass-active'
                  : 'liquid-glass liquid-glass-interactive text-white'
              }`}
            >
              <Bookmark
                className={`h-3.5 w-3.5 transition-transform duration-150 ${
                  isFavorite ? 'fill-current' : ''
                } ${favPopping ? 'animate-bookmark-pop' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

const SKELETON_RATIOS = [
  '3 / 4',
  '1 / 1',
  '4 / 3',
  '9 / 14',
  '4 / 5',
  '16 / 11',
  '3 / 4',
  '1 / 1',
  '5 / 4',
  '3 / 5',
];

export function MasonryGrid({
  gifs,
  isLoading,
  isLoadingMore,
  hasMore,
  loadError,
  viewMode,
  searchQuery,
  likedIds,
  favoriteIds,
  holdingGifId = null,
  holdProgress = 0,
  activeDragGifId = null,
  shouldSuppressTileClick,
  onTilePointerDown,
  onSelectGif,
  onToggleLike,
  onToggleFavorite,
  onResetFilters,
  onLoadMore,
  onRetry,
}: MasonryGridProps) {
  const [columnCount, setColumnCount] = useState<number>(() =>
    typeof window !== 'undefined' ? getColumnCountForWidth(window.innerWidth) : 5
  );
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleResize = () => {
      setColumnCount(getColumnCountForWidth(window.innerWidth));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (viewMode !== 'explore' || !hasMore || isLoading || isLoadingMore) return;
    const node = sentinelRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onLoadMore();
        }
      },
      { rootMargin: '600px 0px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [viewMode, hasMore, isLoading, isLoadingMore, onLoadMore]);

  const columns = useMemo(
    () => distributeIntoColumns(gifs, columnCount),
    [gifs, columnCount]
  );

  if (isLoading && gifs.length === 0) {
    return (
      <div
        aria-label="GIFler yükleniyor"
        className="flex w-full items-start gap-0 p-0 m-0"
      >
        {Array.from({ length: columnCount }).map((_, colIdx) => (
          <div key={colIdx} className="flex flex-1 min-w-0 flex-col gap-0">
            {[0, 1, 2].map((rowIdx) => (
              <div
                key={rowIdx}
                style={{
                  aspectRatio:
                    SKELETON_RATIOS[(colIdx * 3 + rowIdx) % SKELETON_RATIOS.length],
                }}
                className="w-full animate-pulse bg-zinc-900/80 border border-white/[0.03]"
              />
            ))}
          </div>
        ))}
      </div>
    );
  }

  if (gifs.length === 0) {
    if (viewMode === 'explore' && loadError) {
      return (
        <div className="mx-auto flex max-w-md flex-col items-center justify-center px-6 py-24 text-center">
          <p className="font-display text-lg font-medium text-white">
            GIF akışına bağlanılamadı
          </p>
          <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
            Sunucudan yanıt alınamadı. Birkaç saniye sonra yeniden deneyebilirsin.
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="liquid-glass liquid-glass-interactive mt-6 rounded-full px-5 py-2.5 text-xs font-medium text-white cursor-pointer"
          >
            Yeniden Yükle
          </button>
        </div>
      );
    }

    const emptyTitle =
      viewMode === 'favorites'
        ? 'Henüz favori GIF eklemedin'
        : viewMode === 'liked'
          ? 'Henüz beğendiğin bir GIF yok'
          : searchQuery
            ? `"${searchQuery}" için sonuç bulunamadı`
            : 'Bu kategoride henüz GIF yok';

    const emptyBody =
      viewMode === 'favorites'
        ? 'Beğendiğin GIFlerin üzerine gelip kaydet simgesine bas ya da bir GIFe basılı tutup Favoriler sekmesine sürükle.'
        : viewMode === 'liked'
          ? 'Akıştaki herhangi bir GIFi beğendiğinde burada listelenecek.'
          : 'Farklı bir kelime deneyebilir veya Trend akışına dönebilirsin.';

    return (
      <div className="mx-auto flex max-w-md flex-col items-center justify-center px-6 py-24 text-center">
        <p className="font-display text-lg font-medium text-white">{emptyTitle}</p>
        <p className="mt-2 text-sm text-zinc-400 leading-relaxed">{emptyBody}</p>
        <button
          type="button"
          onClick={onResetFilters}
          className="liquid-glass liquid-glass-interactive mt-6 rounded-full px-5 py-2.5 text-xs font-medium text-white cursor-pointer"
        >
          Trendlere Dön
        </button>
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col">
      <div
        data-testid="masonry-grid"
        className="flex w-full items-start gap-0 p-0 m-0"
      >
        {columns.map((columnItems, colIndex) => (
          <div
            key={colIndex}
            className="flex flex-1 min-w-0 flex-col gap-0 p-0 m-0"
          >
            {columnItems.map((gif, idx) => (
              <GifTile
                key={gif.id}
                gif={gif}
                isLiked={likedIds.has(gif.id)}
                isFavorite={favoriteIds.has(gif.id)}
                eager={idx < 3}
                isHolding={holdingGifId === gif.id}
                holdProgress={holdingGifId === gif.id ? holdProgress : 0}
                isDragged={activeDragGifId === gif.id}
                shouldSuppressTileClick={shouldSuppressTileClick}
                onTilePointerDown={onTilePointerDown}
                onSelect={onSelectGif}
                onToggleLike={onToggleLike}
                onToggleFavorite={onToggleFavorite}
              />
            ))}
          </div>
        ))}
      </div>

      {/* Infinite Scroll Sentinel */}
      {viewMode === 'explore' && (
        <div
          ref={sentinelRef}
          data-testid="infinite-scroll-sentinel"
          className="flex w-full items-center justify-center py-8"
        >
          {isLoadingMore ? (
            <span className="liquid-glass rounded-full px-4 py-2 text-xs text-zinc-300">
              Daha fazla GIF yükleniyor...
            </span>
          ) : !hasMore ? (
            <span className="text-xs text-zinc-500">
              Tüm sonuçlar yüklendi
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}
