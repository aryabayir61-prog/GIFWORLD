import { Bookmark, Check, Heart } from 'lucide-react';
import type { GifItem } from '../types/gif';
import type { DropTargetKind } from '../utils/dragFavoriteLogic';

export interface ActiveDragState {
  gif: GifItem;
  x: number;
  y: number;
  tiltDeg: number;
  hoveredTarget: DropTargetKind | null;
  alreadyFavorite: boolean;
  alreadyLiked: boolean;
  isSettling: boolean;
  settleX: number;
  settleY: number;
}

interface DragFavoriteOverlayProps {
  dragState: ActiveDragState | null;
  reducedMotion: boolean;
}

export function DragFavoriteOverlay({
  dragState,
  reducedMotion,
}: DragFavoriteOverlayProps) {
  if (!dragState) return null;

  const {
    gif,
    x,
    y,
    tiltDeg,
    hoveredTarget,
    alreadyFavorite,
    alreadyLiked,
    isSettling,
    settleX,
    settleY,
  } = dragState;

  const isOverTarget = hoveredTarget !== null;
  const isAlreadyInHovered =
    hoveredTarget === 'liked' ? alreadyLiked : alreadyFavorite;

  const aspect = gif.width > 0 && gif.height > 0 ? gif.width / gif.height : 1;
  const baseWidth = 148;
  const clampedAspect = Math.max(0.65, Math.min(1.6, aspect));
  const previewHeight = Math.round(baseWidth / clampedAspect);

  const posX = isSettling ? settleX : x;
  const posY = isSettling ? settleY : y;
  const scale = isSettling ? 0.32 : isOverTarget ? 0.82 : 1;
  const rotate =
    reducedMotion || isSettling ? 0 : isOverTarget ? tiltDeg * 0.25 : tiltDeg;

  // Keep card above thumb in lower viewport, smoothly shift below cursor near top bar
  // so Favoriler & Beğenilenler drop targets remain visible and never clip off-screen.
  const topZoneT = isSettling ? 0 : Math.max(0, Math.min(1, (220 - posY) / 130));
  const offsetYPercent = isSettling ? -50 : -58 + topZoneT * 76;

  const pillLabel =
    hoveredTarget === 'liked'
      ? alreadyLiked
        ? 'Zaten beğenilerde'
        : 'Beğenilenlere bırak'
      : hoveredTarget === 'favorites'
        ? alreadyFavorite
          ? 'Zaten favorilerde'
          : 'Favorilere bırak'
        : 'Favoriler veya Beğenilenler’e sürükle';

  return (
    <div
      data-testid="drag-favorite-overlay"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      <div
        style={{
          transform: `translate3d(${posX}px, ${posY}px, 0) translate(-50%, ${offsetYPercent.toFixed(
            1
          )}%) rotate(${rotate.toFixed(2)}deg) scale(${scale})`,
          opacity: isSettling ? 0 : 1,
          transition: isSettling
            ? 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), opacity 200ms ease-out'
            : 'scale 140ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className="will-change-transform flex flex-col items-center"
      >
        <div
          style={{ width: `${baseWidth}px`, height: `${previewHeight}px` }}
          className={`animate-drag-lift relative overflow-hidden rounded-xl bg-[#0c0c10] shadow-[0_24px_60px_rgba(0,0,0,0.85)] transition-colors duration-150 ${
            isOverTarget
              ? 'ring-2 ring-white border border-white/80'
              : 'border border-white/25'
          }`}
        >
          <img
            src={gif.previewUrl || gif.url}
            alt=""
            draggable={false}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />

          {isOverTarget && (
            <div className="absolute inset-0 bg-white/12 flex items-center justify-center">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#070709] shadow-lg">
                {isAlreadyInHovered ? (
                  <Check className="h-4 w-4 stroke-[2.5]" />
                ) : hoveredTarget === 'liked' ? (
                  <Heart className="h-4 w-4 fill-current" />
                ) : (
                  <Bookmark className="h-4 w-4 fill-current" />
                )}
              </div>
            </div>
          )}
        </div>

        <div
          className={`mt-2 px-3 py-1 rounded-full text-[11px] font-medium tracking-tight whitespace-nowrap transition-all duration-150 ${
            isOverTarget
              ? 'liquid-glass-active shadow-lg'
              : 'bg-[#0b0b0f]/90 text-white/90 border border-white/15 backdrop-blur-md'
          }`}
        >
          {pillLabel}
        </div>
      </div>
    </div>
  );
}
