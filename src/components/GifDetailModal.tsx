import { useEffect, useRef, useState } from 'react';
import {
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

interface GifDetailModalProps {
  gif: GifItem | null;
  isLiked: boolean;
  isFavorite: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleLike: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onSelectTag: (tag: string) => void;
}

export function GifDetailModal({
  gif,
  isLiked,
  isFavorite,
  hasPrev,
  hasNext,
  onClose,
  onPrev,
  onNext,
  onToggleLike,
  onToggleFavorite,
  onSelectTag,
}: GifDetailModalProps) {
  const [copied, setCopied] = useState(false);
  const [fullLoaded, setFullLoaded] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [avatarLoaded, setAvatarLoaded] = useState(false);
  const [likePopping, setLikePopping] = useState(false);
  const [favPopping, setFavPopping] = useState(false);
  const prevGifIdRef = useRef<string | undefined>(gif?.id);
  const prevLikedRef = useRef<boolean>(isLiked);
  const prevFavRef = useRef<boolean>(isFavorite);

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
      if (e.key === 'ArrowLeft' && hasPrev) onPrev();
      if (e.key === 'ArrowRight' && hasNext) onNext();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [gif, hasPrev, hasNext, onClose, onPrev, onNext]);

  const handleCopyLink = async () => {
    if (!gif) return;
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
        key={gif.id}
        role="dialog"
        aria-modal="true"
        aria-label={gif.title}
        onClick={(e) => e.stopPropagation()}
        className="animate-gif-expand liquid-glass-panel relative grid w-full max-w-5xl max-h-[92vh] overflow-hidden rounded-3xl grid-cols-1 lg:grid-cols-[minmax(0,1.35fr)_360px]"
      >
            {/* Left Media Viewport */}
            <div className="relative flex min-h-[320px] sm:min-h-[440px] lg:min-h-[580px] items-center justify-center bg-black/70 p-4 sm:p-8">
              {hasDistinctPreview && !fullLoaded && (
                <img
                  src={gif.previewUrl}
                  alt={gif.title}
                  referrerPolicy="no-referrer"
                  className="h-full max-h-[58vh] lg:max-h-[76vh] w-full object-contain"
                />
              )}
              <img
                src={gif.url}
                alt={gif.title}
                referrerPolicy="no-referrer"
                onLoad={() => setFullLoaded(true)}
                className={`h-full max-h-[58vh] lg:max-h-[76vh] w-full object-contain ${
                  hasDistinctPreview && !fullLoaded ? 'absolute inset-0 m-auto p-4 sm:p-8 opacity-0' : 'opacity-100 transition-opacity duration-200'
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
            <div className="flex flex-col justify-between gap-6 border-t border-white/10 lg:border-t-0 lg:border-l p-6 overflow-y-auto">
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
                  className="liquid-glass liquid-glass-interactive flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-medium text-white"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>İndir</span>
                </a>
              </div>
            </div>
      </div>
    </div>
  );
}
