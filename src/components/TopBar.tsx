import { Plus } from 'lucide-react';
import type { AppViewMode } from '../types/gif';

interface TopBarProps {
  viewMode: AppViewMode;
  activeCategory: string;
  favoritesCount: number;
  likedCount: number;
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
  onSelectHome,
  onSelectExploreAll,
  onSelectViewMode,
  onOpenAddModal,
}: TopBarProps) {
  const isTrendActive = viewMode === 'explore' && activeCategory === 'Trend';
  const isAllActive = viewMode === 'explore' && activeCategory !== 'Trend';

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#070709]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-8 px-5 py-3.5 sm:px-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={onSelectHome}
          className="font-display text-xl font-bold tracking-[-0.03em] text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 rounded-sm"
        >
          GIFWORLD
        </button>

        {/* Zone 2: Clean Single-Line Navigation Links */}
        <nav aria-label="Ana gezinme" className="hidden md:flex items-center gap-7 text-sm font-medium">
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
          <button
            type="button"
            onClick={() => onSelectViewMode('favorites')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors pb-0.5 border-b flex items-center gap-1.5 ${
              viewMode === 'favorites'
                ? 'text-white border-white'
                : 'text-zinc-400 border-transparent hover:text-white'
            }`}
          >
            <span>Favoriler</span>
            {favoritesCount > 0 && (
              <span className="font-mono-tabular text-xs text-zinc-400">
                {favoritesCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onSelectViewMode('liked')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors pb-0.5 border-b flex items-center gap-1.5 ${
              viewMode === 'liked'
                ? 'text-white border-white'
                : 'text-zinc-400 border-transparent hover:text-white'
            }`}
          >
            <span>Beğenilenler</span>
            {likedCount > 0 && (
              <span className="font-mono-tabular text-xs text-zinc-400">
                {likedCount}
              </span>
            )}
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="shrink-0">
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
