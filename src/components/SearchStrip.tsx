import { Search, X } from 'lucide-react';
import { GIF_CATEGORIES } from '../data/seedGifs';
import type { AppViewMode, GifCategory } from '../types/gif';
import type { DropTargetKind } from '../utils/dragFavoriteLogic';

interface SearchStripProps {
  searchQuery: string;
  activeCategory: GifCategory;
  viewMode: AppViewMode;
  favoritesCount: number;
  likedCount: number;
  isDraggingGif?: boolean;
  hoveredTarget?: DropTargetKind | null;
  registerDropTarget?: (
    key: string,
    kind: DropTargetKind,
    el: HTMLElement | null
  ) => void;
  onSearchChange: (value: string) => void;
  onSelectCategory: (category: GifCategory) => void;
  onSelectViewMode: (mode: AppViewMode) => void;
}

export function SearchStrip({
  searchQuery,
  activeCategory,
  viewMode,
  favoritesCount,
  likedCount,
  isDraggingGif = false,
  hoveredTarget = null,
  registerDropTarget,
  onSearchChange,
  onSelectCategory,
  onSelectViewMode,
}: SearchStripProps) {
  const isFavHovered = hoveredTarget === 'favorites';
  const isLikedHovered = hoveredTarget === 'liked';

  return (
    <section
      aria-label="Arama ve kategoriler"
      className="mx-auto flex w-full max-w-[1680px] flex-col gap-4 px-5 py-5 sm:px-8"
    >
      {/* Minimalist Liquid Glass Search Bar */}
      <div className="mx-auto w-full max-w-2xl">
        <div className="liquid-glass relative flex items-center rounded-full px-4 py-2.5 focus-within:border-white/40">
          <Search
            className="h-4 w-4 shrink-0 text-zinc-400"
            aria-hidden="true"
          />
          <label htmlFor="gif-search-input" className="sr-only">
            GIF ara
          </label>
          <input
            id="gif-search-input"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="GIF, tema veya @oluşturan ara..."
            className="w-full bg-transparent px-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {searchQuery.length > 0 && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Aramayı temizle"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Mobile-only clean text view switcher */}
      <div className="flex md:hidden items-center justify-center gap-6 text-xs font-medium">
        <button
          type="button"
          onClick={() => onSelectViewMode('explore')}
          className={`pb-1 border-b whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            viewMode === 'explore'
              ? 'text-white border-white'
              : 'text-zinc-400 border-transparent hover:text-white'
          }`}
        >
          Akış
        </button>
        <button
          ref={(el) =>
            registerDropTarget?.('searchstrip-mobile-fav', 'favorites', el)
          }
          type="button"
          onClick={() => onSelectViewMode('favorites')}
          className={`relative pb-1 border-b whitespace-nowrap shrink-0 cursor-pointer transition-all ${
            isFavHovered
              ? 'text-white border-white scale-110'
              : viewMode === 'favorites'
                ? 'text-white border-white'
                : isDraggingGif
                  ? 'text-white border-white/60'
                  : 'text-zinc-400 border-transparent hover:text-white'
          }`}
        >
          Favoriler {favoritesCount > 0 ? `(${favoritesCount})` : ''}
        </button>
        <button
          ref={(el) =>
            registerDropTarget?.('searchstrip-mobile-liked', 'liked', el)
          }
          type="button"
          onClick={() => onSelectViewMode('liked')}
          className={`relative pb-1 border-b whitespace-nowrap shrink-0 cursor-pointer transition-all ${
            isLikedHovered
              ? 'text-white border-white scale-110'
              : viewMode === 'liked'
                ? 'text-white border-white'
                : isDraggingGif
                  ? 'text-white border-white/60'
                  : 'text-zinc-400 border-transparent hover:text-white'
          }`}
        >
          Beğenilenler {likedCount > 0 ? `(${likedCount})` : ''}
        </button>
      </div>

      {/* Liquid Glass Category Bar */}
      {viewMode === 'explore' ? (
        <div
          role="tablist"
          aria-label="GIF kategorileri"
          className="flex items-center justify-start sm:justify-center gap-2 overflow-x-auto no-scrollbar py-1 -mx-5 px-5 sm:mx-0 sm:px-0"
        >
          {GIF_CATEGORIES.map((category) => {
            const isActive = activeCategory === category;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectCategory(category)}
                className={`rounded-full px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  isActive
                    ? 'liquid-glass-active'
                    : 'liquid-glass liquid-glass-interactive text-zinc-200'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="flex items-center justify-center py-1 text-xs text-zinc-400">
          <span>
            {viewMode === 'favorites'
              ? 'Kaydettiğin favori GIF koleksiyonun'
              : 'Beğendiğin GIF arşivin'}
          </span>
        </div>
      )}
    </section>
  );
}
