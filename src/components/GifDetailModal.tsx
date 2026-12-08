import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Heart,
  Link2,
  X,
} from 'lucide-react';
import type { GifItem } from '../types/gif';
import { distributeIntoColumns, formatCompactCount } from '../utils/gifLogic';

interface GifDetailModalProps {
  gif: GifItem | null;
  isLiked: boolean;
  isFavorite: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  canGoBackInTrail: boolean;
  similarGifs: GifItem[];
  isLoadingSimilar: boolean;
  isLoadingMoreSimilar: boolean;
  hasMoreSimilar: boolean;
  likedIds: Set<string>;
  favoriteIds: Set<string>;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onBackInTrail: () => void;
  onToggleLike: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onSelectTag: (tag: string) => void;
  onSelectSimilarGif: (gif: GifItem) => void;
  onLoadMoreSimilar: () => void;
  onShareGif: (gif: GifItem) => void;
}

function SimilarTile({
  gif,
  isLiked,
  isFavorite,
  onSelect,
  onToggleLike,
  onToggleFavorite,
}: {
  gif: GifItem;
  isLiked: boolean;
  isFavorite: boolean;
  onSelect: (gif: GifItem) => void;
  onToggleLike: (id: string) => void;
  onToggleFavorite: (id: string) => void;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <article
      data-testid="similar-gif-tile"
      className="animate-tile-in group relative w-full overflow-hidden bg-[#0c0c10] m-0 p-0 border-0 rounded-none"
    >
      <button
        type="button"
        onClick={() => onSelect(gif)}
        aria-label={`${gif.title} benzer GIFini aç`}
        className="block w-full p-0 m-0 border-0 bg-transparent cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
      >
        {failed ? (
          <div
            style={{ aspectRatio: `${gif.width} / ${gif.height}` }}
            className="flex w-full flex-col items-center justify-center bg-zinc-900 px-3 text-center"
          >
            <span className="text-[11px] font-medium text-zinc-300">{gif.title}</span>
          </div>
        ) : (
          <img
            src={gif.previewUrl || gif.url}
            alt={gif.title}
            width={gif.width}
            height={gif.height}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="block w-full h-auto object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
        )}
      </button>

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100 flex flex-col justify-end p-2.5">
        <div className="pointer-events-auto flex items-end justify-between gap-2">
          <div className="min-w-0 text-left">
            <p className="truncate text-[11px] font-medium text-white">{gif.title}</p>
            <p className="truncate text-[10px] text-zinc-300">
              {gif.creatorHandle}
              <span className="mx-1 text-zinc-500" aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {formatCompactCount(gif.likes + (isLiked ? 1 : 0))}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onToggleLike(gif.id)}
              aria-label={isLiked ? `${gif.title} beğenisini kaldır` : `${gif.title} beğen`}
              aria-pressed={isLiked}
              className={`flex h-7 w-7 items-center justify-center rounded-full cursor-pointer ${
                isLiked
                  ? 'liquid-glass-active'
                  : 'liquid-glass liquid-glass-interactive text-white'
              }`}
            >
              <Heart
                className={`h-3 w-3 ${isLiked ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={() => onToggleFavorite(gif.id)}
              aria-label={
                isFavorite
                  ? `${gif.title} favorilerden çıkar`
                  : `${gif.title} favorilere ekle`
              }
              aria-pressed={isFavorite}
              className={`flex h-7 w-7 items-center justify-center rounded-full cursor-pointer ${
                isFavorite
                  ? 'liquid-glass-active'
                  : 'liquid-glass liquid-glass-interactive text-white'
              }`}
            >
              <Bookmark
                className={`h-3 w-3 ${isFavorite ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

export function GifDetailModal({
  gif,
  isLiked,
  isFavorite,
  hasPrev,
  hasNext,
  canGoBackInTrail,
  similarGifs,
  isLoadingSimilar,
  isLoadingMoreSimilar,
  hasMoreSimilar,
  likedIds,
  favoriteIds,
  onClose,
  onPrev,
  onNext,
  onBackInTrail,
  onToggleLike,
  onToggleFavorite,
  onSelectTag,
  onSelectSimilarGif,
  onLoadMoreSimilar,
  onShareGif,
}: GifDetailModalProps) {
  const [copied, setCopied] = useState(false);
  const [fullLoaded, setFullLoaded] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [avatarLoaded, setAvatarLoaded] = useState(false);
  const [likePopping, setLikePopping] = useState(false);
  const [favPopping, setFavPopping] = useState(false);
  const [modalCols, setModalCols] = useState<number>(() =>
    typeof window !== 'undefined'
      ? window.innerWidth >= 900
        ? 4
        : window.innerWidth >= 600
          ? 3
          : 2
      : 4
  );

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const similarSentinelRef = useRef<HTMLDivElement | null>(null);
  const prevGifIdRef = useRef<string | undefined>(gif?.id);
  const prevLikedRef = useRef<boolean>(isLiked);
  const prevFavRef = useRef<boolean>(isFavorite);

  useEffect(() => {
    const onResize = () => {
      setModalCols(window.innerWidth >= 900 ? 4 : window.innerWidth >= 600 ? 3 : 2);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    setCopied(false);
    setFullLoaded(false);
    setAvatarFailed(false);
    setAvatarLoaded(false);
    setLikePopping(false);
    setFavPopping(false);
    prevGifIdRef.current = gif?.id;
    prevLikedRef.current = isLiked;
    prevFavRef.current = isFavorite;

    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [gif?.id]);

  useEffect(() => {
    if (prevGifIdRef.current !== gif?.id) return;
    if (isLiked && !prevLikedRef.current) {
      setLikePopping(true);
      const timer = window.setTimeout(() => setLikePopping(false), 360);
      prevLikedRef.current = isLiked;
      return () => window.clearTimeout(timer);
    }
    prevLikedRef.current = isLiked;
  }, [isLiked, gif?.id]);

  useEffect(() => {
    if (prevGifIdRef.current !== gif?.id) return;
    if (isFavorite && !prevFavRef.current) {
      setFavPopping(true);
      const timer = window.setTimeout(() => setFavPopping(false), 360);
      prevFavRef.current = isFavorite;
      return () => window.clearTimeout(timer);
    }
    prevFavRef.current = isFavorite;
  }, [isFavorite, gif?.id]);

  useEffect(() => {
    if (!gif) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Backspace' && canGoBackInTrail) {
        e.preventDefault();
        onBackInTrail();
        return;
      }
      if (e.key === 'ArrowLeft' && hasPrev) onPrev();
      if (e.key === 'ArrowRight' && hasNext) onNext();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [gif, hasPrev, hasNext, canGoBackInTrail, onClose, onPrev, onNext, onBackInTrail]);

  useEffect(() => {
    if (!gif || !hasMoreSimilar || isLoadingSimilar || isLoadingMoreSimilar) return;
    const rootNode = scrollContainerRef.current;
    const sentinel = similarSentinelRef.current;
    if (!rootNode || !sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onLoadMoreSimilar();
        }
      },
      { root: rootNode, rootMargin: '260px 0px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    gif?.id,
    hasMoreSimilar,
    isLoadingSimilar,
    isLoadingMoreSimilar,
    onLoadMoreSimilar,
  ]);

  const similarColumns = useMemo(
    () => distributeIntoColumns(similarGifs, modalCols),
    [similarGifs, modalCols]
  );

  const handleCopyLink = async () => {
    if (!gif) return;
    onShareGif(gif);
    const shareUrl = gif.url.startsWith('http')
      ? gif.url
      : `${window.location.origin}${gif.url}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  if (!gif) return null;

  const hasDistinctPreview = Boolean(gif.previewUrl && gif.previewUrl !== gif.url);

  return (
    <div
      onClick={onClose}
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/82 backdrop-blur-xl p-3 sm:p-6"
    >
      <div
        ref={scrollContainerRef}
        role="dialog"
        aria-modal="true"
        aria-label={gif.title}
        onClick={(e) => e.stopPropagation()}
        className="animate-gif-expand liquid-glass-panel relative w-full max-w-5xl max-h-[92vh] overflow-y-auto overscroll-contain rounded-3xl"
      >
        {/* Top Hero Showcase + Details */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.35fr)_360px]">
          {/* Left Media Viewport */}
          <div className="relative flex min-h-[320px] sm:min-h-[420px] lg:min-h-[540px] items-center justify-center bg-black/70 p-4 sm:p-8">
            {canGoBackInTrail && (
              <button
                type="button"
                onClick={onBackInTrail}
                aria-label="Önceki GIFe dön"
                className="liquid-glass liquid-glass-interactive absolute left-4 top-4 z-10 flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-white cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Geri</span>
              </button>
            )}

            {hasDistinctPreview && !fullLoaded && (
              <img
                src={gif.previewUrl}
                alt={gif.title}
                referrerPolicy="no-referrer"
                className="h-full max-h-[54vh] lg:max-h-[68vh] w-full object-contain"
              />
            )}
            <img
              key={gif.id}
              src={gif.url}
              alt={gif.title}
              referrerPolicy="no-referrer"
              onLoad={() => setFullLoaded(true)}
              className={`h-full max-h-[54vh] lg:max-h-[68vh] w-full object-contain ${
                hasDistinctPreview && !fullLoaded
                  ? 'absolute inset-0 m-auto p-4 sm:p-8 opacity-0'
                  : 'opacity-100 transition-opacity duration-200'
              }`}
            />

            {hasPrev && (
              <button
                type="button"
                onClick={onPrev}
                aria-label="Önceki GIF"
                className="liquid-glass liquid-glass-interactive absolute left-3 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full text-white cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
            )}

            {hasNext && (
              <button
                type="button"
                onClick={onNext}
                aria-label="Sonraki GIF"
                className="liquid-glass liquid-glass-interactive absolute right-3 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full text-white cursor-pointer"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Right Liquid-Glass Detail Sidebar */}
          <div className="flex flex-col justify-between gap-6 border-t border-white/10 lg:border-t-0 lg:border-l p-6">
            <div className="flex flex-col gap-5">
              {/* Header & Close */}
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold tracking-tight text-white text-balance">
                    {gif.title}
                  </h2>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                    <span>{gif.source || 'GIFWORLD'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{gif.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      {gif.width}×{gif.height}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Detayı kapat"
                  className="liquid-glass liquid-glass-interactive flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Creator Info */}
              <div className="flex items-center gap-3.5 border-y border-white/10 py-4">
                <div className="relative h-10 w-10 shrink-0">
                  <div
                    aria-hidden="true"
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-sm font-semibold text-[#070709]"
                  >
                    {gif.creatorName.charAt(0).toUpperCase()}
                  </div>
                  {gif.creatorAvatar && !avatarFailed && (
                    <img
                      src={gif.creatorAvatar}
                      alt={gif.creatorName}
                      referrerPolicy="no-referrer"
                      onLoad={() => setAvatarLoaded(true)}
                      onError={() => setAvatarFailed(true)}
                      className={`absolute inset-0 h-10 w-10 rounded-full object-cover transition-opacity duration-150 ${
                        avatarLoaded ? 'opacity-100' : 'opacity-0'
                      }`}
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white">
                    {gif.creatorName}
                  </p>
                  <p className="truncate text-xs text-zinc-400">
                    {gif.creatorHandle}
                    <span className="mx-1.5 text-zinc-600" aria-hidden="true">·</span>
                    <span>{gif.creatorTitle}</span>
                  </p>
                </div>
              </div>

              {/* Primary Interactions: Like & Favorite */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => onToggleLike(gif.id)}
                  aria-pressed={isLiked}
                  className={`flex items-center justify-center gap-2 rounded-full px-4 py-3 text-xs font-medium cursor-pointer ${
                    isLiked
                      ? 'liquid-glass-active'
                      : 'liquid-glass liquid-glass-interactive text-white'
                  }`}
                >
                  <Heart
                    className={`h-4 w-4 transition-transform duration-150 ${
                      isLiked ? 'fill-current' : ''
                    } ${likePopping ? 'animate-heart-pop' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{isLiked ? 'Beğenildi' : 'Beğen'}</span>
                  <span className="font-mono-tabular opacity-80">
                    {gif.likes + (isLiked ? 1 : 0)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleFavorite(gif.id)}
                  aria-pressed={isFavorite}
                  className={`flex items-center justify-center gap-2 rounded-full px-4 py-3 text-xs font-medium cursor-pointer ${
                    isFavorite
                      ? 'liquid-glass-active'
                      : 'liquid-glass liquid-glass-interactive text-white'
                  }`}
                >
                  <Bookmark
                    className={`h-4 w-4 transition-transform duration-150 ${
                      isFavorite ? 'fill-current' : ''
                    } ${favPopping ? 'animate-bookmark-pop' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{isFavorite ? 'Favorilerde' : 'Favorile'}</span>
                </button>
              </div>

              {/* Unboxed Tag Links */}
              {gif.tags.length > 0 && (
                <div className="pt-1">
                  <p className="text-xs text-zinc-500 mb-2">Etiketler</p>
                  <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-zinc-300">
                    {gif.tags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => onSelectTag(tag)}
                        className="hover:text-white hover:underline underline-offset-4 cursor-pointer transition-colors"
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Utility Actions */}
            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleCopyLink}
                className="liquid-glass liquid-glass-interactive flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-medium text-white cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 animate-check-pop" aria-hidden="true" />
                    <span>Kopyalandı</span>
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Bağlantı Kopyala</span>
                  </>
                )}
              </button>

              <a
                href={gif.url}
                download={`${gif.id}.gif`}
                onClick={() => onShareGif(gif)}
                className="liquid-glass liquid-glass-interactive flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-medium text-white"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>İndir</span>
              </a>
            </div>
          </div>
        </div>

        {/* Benzer GIFler Discovery Rabbit Hole */}
        <section
          aria-label="Benzer GIFler"
          data-testid="similar-gifs-section"
          className="border-t border-white/10 bg-[#070709]/65"
        >
          <div className="flex items-center justify-between px-5 py-3.5">
            <h3 className="font-display text-sm font-semibold tracking-tight text-white">
              Benzer GIFler
            </h3>
          </div>

          {isLoadingSimilar && similarGifs.length === 0 ? (
            <div className="flex w-full items-start gap-0">
              {Array.from({ length: modalCols }).map((_, colIdx) => (
                <div key={colIdx} className="flex flex-1 min-w-0 flex-col gap-0">
                  {[0, 1].map((rowIdx) => (
                    <div
                      key={rowIdx}
                      style={{ aspectRatio: (colIdx + rowIdx) % 2 === 0 ? '4 / 5' : '4 / 3' }}
                      className="w-full animate-pulse bg-zinc-900/70 border border-white/[0.03]"
                    />
                  ))}
                </div>
              ))}
            </div>
          ) : similarGifs.length > 0 ? (
            <div
              data-testid="similar-masonry-grid"
              className="flex w-full items-start gap-0 p-0 m-0"
            >
              {similarColumns.map((columnItems, colIndex) => (
                <div
                  key={colIndex}
                  className="flex flex-1 min-w-0 flex-col gap-0 p-0 m-0"
                >
                  {columnItems.map((item) => (
                    <SimilarTile
                      key={item.id}
                      gif={item}
                      isLiked={likedIds.has(item.id)}
                      isFavorite={favoriteIds.has(item.id)}
                      onSelect={onSelectSimilarGif}
                      onToggleLike={onToggleLike}
                      onToggleFavorite={onToggleFavorite}
                    />
                  ))}
                </div>
              ))}
            </div>
          ) : null}

          <div
            ref={similarSentinelRef}
            className="flex w-full items-center justify-center py-5"
          >
            {isLoadingMoreSimilar && (
              <span className="liquid-glass rounded-full px-3.5 py-1.5 text-[11px] text-zinc-300">
                Benzer GIFler yükleniyor...
              </span>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
