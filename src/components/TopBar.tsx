import { useEffect, useState } from 'react';
import { Bookmark, Heart, Plus } from 'lucide-react';
import type { AppViewMode } from '../types/gif';
import type { DropTargetKind } from '../utils/dragFavoriteLogic';

interface TopBarProps {
  viewMode: AppViewMode;
  activeCategory: string;
  favoritesCount: number;
  likedCount: number;
  isDraggingGif?: boolean;
  hoveredTarget?: DropTargetKind | null;
  proximities?: Record<DropTargetKind, number>;
  justFavoritedNonce?: number;
  justLikedNonce?: number;
  registerDropTarget?: (
    key: string,
    kind: DropTargetKind,
    el: HTMLElement | null
  ) => void;
  onSelectHome: () => void;
  onSelectExploreAll: () => void;
  onSelectViewMode: (mode: AppViewMode) => void;
  onOpenAddModal: () => void;
}

export function TopBar({
  viewMode,
  activeCategory,
  favoritesCount,
  likedCount,
  isDraggingGif = false,
  hoveredTarget = null,
  proximities = { favorites: 0, liked: 0 },
  justFavoritedNonce = 0,
  justLikedNonce = 0,
  registerDropTarget,
  onSelectHome,
  onSelectExploreAll,
  onSelectViewMode,
  onOpenAddModal,
}: TopBarProps) {
  const [justFavDropped, setJustFavDropped] = useState(false);
  const [justLikedDropped, setJustLikedDropped] = useState(false);

  useEffect(() => {
    if (justFavoritedNonce <= 0) return;
    setJustFavDropped(true);
    const timer = window.setTimeout(() => setJustFavDropped(false), 650);
    return () => window.clearTimeout(timer);
  }, [justFavoritedNonce]);

  useEffect(() => {
    if (justLikedNonce <= 0) return;
    setJustLikedDropped(true);
    const timer = window.setTimeout(() => setJustLikedDropped(false), 650);
    return () => window.clearTimeout(timer);
  }, [justLikedNonce]);

  const isTrendActive = viewMode === 'explore' && activeCategory === 'Trend';
  const isAllActive = viewMode === 'explore' && activeCategory !== 'Trend';

  const isFavHovered = hoveredTarget === 'favorites';
  const isLikedHovered = hoveredTarget === 'liked';
  const favDropState = isFavHovered
    ? 'hovered'
    : isDraggingGif
      ? 'ready'
      : 'idle';
  const likedDropState = isLikedHovered
    ? 'hovered'
    : isDraggingGif
      ? 'ready'
      : 'idle';

  const favMagneticScale = isDraggingGif ? 1 + proximities.favorites * 0.08 : 1;
  const likedMagneticScale = isDraggingGif ? 1 + proximities.liked * 0.08 : 1;

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#070709]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-3 sm:gap-8 px-4 sm:px-8 py-3.5">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={onSelectHome}
          className="font-display text-xl font-bold tracking-[-0.03em] text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 rounded-sm"
        >
          GIFWORLD
        </button>

        {/* Mobile Sticky Dual Drop Targets (only visible during active GIF drag on < md) */}
        {isDraggingGif && (
          <div className="md:hidden flex items-center gap-2 shrink-0">
            <div
              ref={(el) =>
                registerDropTarget?.('topbar-mobile-fav', 'favorites', el)
              }
              data-testid="mobile-favorites-drop-target"
              data-drop-state={favDropState}
              style={{ transform: `scale(${favMagneticScale.toFixed(3)})` }}
              className={`relative flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-all duration-150 ${
                isFavHovered
                  ? 'liquid-glass-active'
                  : 'liquid-glass text-white border-white/35'
              }`}
            >
              <Bookmark
                className={`h-3.5 w-3.5 ${isFavHovered ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
              <span>Favoriler</span>
              {favoritesCount > 0 && (
                <span className="font-mono-tabular text-[11px] opacity-80">
                  {favoritesCount}
                </span>
              )}
            </div>

            <div
              ref={(el) =>
                registerDropTarget?.('topbar-mobile-liked', 'liked', el)
              }
              data-testid="mobile-liked-drop-target"
              data-drop-state={likedDropState}
              style={{ transform: `scale(${likedMagneticScale.toFixed(3)})` }}
              className={`relative flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-all duration-150 ${
                isLikedHovered
                  ? 'liquid-glass-active'
                  : 'liquid-glass text-white border-white/35'
              }`}
            >
              <Heart
                className={`h-3.5 w-3.5 ${isLikedHovered ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
              <span>Beğenilenler</span>
              {likedCount > 0 && (
                <span className="font-mono-tabular text-[11px] opacity-80">
                  {likedCount}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Zone 2: Clean Single-Line Navigation Links */}
        <nav
          aria-label="Ana gezinme"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          <button
            type="button"
            onClick={onSelectHome}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors pb-0.5 border-b ${
              isTrendActive
                ? 'text-white border-white'
                : 'text-zinc-400 border-transparent hover:text-white'
            }`}
          >
            Trend
          </button>
          <button
            type="button"
            onClick={onSelectExploreAll}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors pb-0.5 border-b ${
              isAllActive
                ? 'text-white border-white'
                : 'text-zinc-400 border-transparent hover:text-white'
            }`}
          >
            Keşfet
          </button>

          {/* Favoriler Drop Target */}
          <button
            ref={(el) =>
              registerDropTarget?.('topbar-desktop-fav', 'favorites', el)
            }
            type="button"
            data-testid="favorites-drop-target"
            data-drop-state={favDropState}
            onClick={() => onSelectViewMode('favorites')}
            style={{
              transform: `scale(${
                justFavDropped ? 1.09 : favMagneticScale.toFixed(3)
              })`,
            }}
            className={`relative whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 pb-0.5 border-b flex items-center gap-1.5 ${
              isFavHovered
                ? 'text-white border-transparent'
                : viewMode === 'favorites'
                  ? 'text-white border-white'
                  : isDraggingGif
                    ? 'text-white border-transparent'
                    : 'text-zinc-400 border-transparent hover:text-white'
            }`}
          >
            {(isDraggingGif || justFavDropped) && (
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute -inset-x-3 -inset-y-1.5 rounded-full transition-all duration-150 ${
                  isFavHovered
                    ? 'liquid-glass-active'
                    : justFavDropped
                      ? 'border border-white/80 bg-white/15 animate-drop-ring'
                      : 'liquid-glass border-white/35'
                }`}
              />
            )}
            <Bookmark
              className={`relative z-10 h-3.5 w-3.5 transition-transform duration-150 ${
                isFavHovered
                  ? 'text-[#070709] fill-current scale-110'
                  : justFavDropped
                    ? 'text-white fill-current animate-bookmark-pop'
                    : isDraggingGif
                      ? 'text-white'
                      : 'hidden'
              }`}
              aria-hidden="true"
            />
            <span
              className={`relative z-10 ${
                isFavHovered ? 'text-[#070709] font-semibold' : ''
              }`}
            >
              Favoriler
            </span>
            {favoritesCount > 0 && (
              <span
                className={`relative z-10 font-mono-tabular text-xs ${
                  isFavHovered
                    ? 'text-[#070709]/80 font-semibold'
                    : justFavDropped
                      ? 'text-white'
                      : 'text-zinc-400'
                }`}
              >
                {favoritesCount}
              </span>
            )}
          </button>

          {/* Beğenilenler Drop Target */}
          <button
            ref={(el) =>
              registerDropTarget?.('topbar-desktop-liked', 'liked', el)
            }
            type="button"
            data-testid="liked-drop-target"
            data-drop-state={likedDropState}
            onClick={() => onSelectViewMode('liked')}
            style={{
              transform: `scale(${
                justLikedDropped ? 1.09 : likedMagneticScale.toFixed(3)
              })`,
            }}
            className={`relative whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 pb-0.5 border-b flex items-center gap-1.5 ${
              isLikedHovered
                ? 'text-white border-transparent'
                : viewMode === 'liked'
                  ? 'text-white border-white'
                  : isDraggingGif
                    ? 'text-white border-transparent'
                    : 'text-zinc-400 border-transparent hover:text-white'
            }`}
          >
            {(isDraggingGif || justLikedDropped) && (
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute -inset-x-3 -inset-y-1.5 rounded-full transition-all duration-150 ${
                  isLikedHovered
                    ? 'liquid-glass-active'
                    : justLikedDropped
                      ? 'border border-white/80 bg-white/15 animate-drop-ring'
                      : 'liquid-glass border-white/35'
                }`}
              />
            )}
            <Heart
              className={`relative z-10 h-3.5 w-3.5 transition-transform duration-150 ${
                isLikedHovered
                  ? 'text-[#070709] fill-current scale-110'
                  : justLikedDropped
                    ? 'text-white fill-current animate-heart-pop'
                    : isDraggingGif
                      ? 'text-white'
                      : 'hidden'
              }`}
              aria-hidden="true"
            />
            <span
              className={`relative z-10 ${
                isLikedHovered ? 'text-[#070709] font-semibold' : ''
              }`}
            >
              Beğenilenler
            </span>
            {likedCount > 0 && (
              <span
                className={`relative z-10 font-mono-tabular text-xs ${
                  isLikedHovered
                    ? 'text-[#070709]/80 font-semibold'
                    : justLikedDropped
                      ? 'text-white'
                      : 'text-zinc-400'
                }`}
              >
                {likedCount}
              </span>
            )}
          </button>
        </nav>

        {/* Zone 3: Single Primary Action (hidden only on <md while dragging so mobile dual targets have breathing room) */}
        <div className={`shrink-0 ${isDraggingGif ? 'hidden md:block' : ''}`}>
          <button
            type="button"
            onClick={onOpenAddModal}
            className="liquid-glass liquid-glass-interactive inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>GIF Ekle</span>
          </button>
        </div>
      </div>
    </header>
  );
}
