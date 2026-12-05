/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AddGifModal } from './components/AddGifModal';
import { GifDetailModal } from './components/GifDetailModal';
import { MasonryGrid } from './components/MasonryGrid';
import { SearchStrip } from './components/SearchStrip';
import { TopBar } from './components/TopBar';
import { SEED_GIFS } from './data/seedGifs';
import type { AppViewMode, GifCategory, GifItem } from './types/gif';
import { filterGifs, toggleIdInSet } from './utils/gifLogic';
import { mergePaginatedGifs } from './utils/gifProviders';

const STORAGE_LIKES_KEY = 'gifworld:likes';
const STORAGE_FAVS_KEY = 'gifworld:favorites';
const STORAGE_CUSTOM_KEY = 'gifworld:custom';
const STORAGE_SAVED_ITEMS_KEY = 'gifworld:savedItems';

function readStoredSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((v) => typeof v === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function readStoredGifs(key: string): GifItem[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readStoredItemMap(): Record<string, GifItem> {
  try {
    const raw = localStorage.getItem(STORAGE_SAVED_ITEMS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, GifItem>) : {};
  } catch {
    return {};
  }
}

interface ApiGifsResponse {
  items?: GifItem[];
  hasMore?: boolean;
  nextOffset?: number;
  missingKey?: boolean;
  error?: boolean;
}

export default function App() {
  const [customGifs, setCustomGifs] = useState<GifItem[]>(() =>
    readStoredGifs(STORAGE_CUSTOM_KEY)
  );
  const [savedItemsMap, setSavedItemsMap] = useState<Record<string, GifItem>>(() =>
    readStoredItemMap()
  );
  const [liveGifs, setLiveGifs] = useState<GifItem[]>([]);
  const [isLoadingLive, setIsLoadingLive] = useState<boolean>(true);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [hasMore, setHasMore] = useState<boolean>(true);
  const [nextOffset, setNextOffset] = useState<number>(0);
  const [loadError, setLoadError] = useState<boolean>(false);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const [likedIds, setLikedIds] = useState<Set<string>>(() =>
    readStoredSet(STORAGE_LIKES_KEY)
  );
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() =>
    readStoredSet(STORAGE_FAVS_KEY)
  );

  const [viewMode, setViewMode] = useState<AppViewMode>('explore');
  const [activeCategory, setActiveCategory] = useState<GifCategory>('Trend');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedGifId, setSelectedGifId] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const loadMoreControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Initial page load when category or debounced query changes
  useEffect(() => {
    if (viewMode !== 'explore') return;

    loadMoreControllerRef.current?.abort();
    const controller = new AbortController();
    let active = true;

    setIsLoadingLive(true);
    setIsLoadingMore(false);
    setLoadError(false);
    setLiveGifs([]);
    setNextOffset(0);
    setHasMore(true);

    const params = new URLSearchParams();
    params.set('category', activeCategory);
    params.set('offset', '0');
    if (debouncedQuery) {
      params.set('q', debouncedQuery);
    }

    fetch(`/api/gifs?${params.toString()}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error('API error');
        return res.json() as Promise<ApiGifsResponse>;
      })
      .then((data) => {
        if (!active) return;
        const items = Array.isArray(data.items) ? data.items : [];
        setLiveGifs(items);
        setHasMore(Boolean(data.hasMore));
        setNextOffset(typeof data.nextOffset === 'number' ? data.nextOffset : items.length);
        setLoadError(Boolean(data.error));
      })
      .catch((err) => {
        if (!active || (err instanceof Error && err.name === 'AbortError')) return;
        setLiveGifs([]);
        setHasMore(false);
        setLoadError(true);
      })
      .finally(() => {
        if (active) setIsLoadingLive(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [viewMode, activeCategory, debouncedQuery, reloadNonce]);

  const handleLoadMore = useCallback(() => {
    if (
      viewMode !== 'explore' ||
      isLoadingLive ||
      isLoadingMore ||
      !hasMore
    ) {
      return;
    }

    loadMoreControllerRef.current?.abort();
    const controller = new AbortController();
    loadMoreControllerRef.current = controller;
    setIsLoadingMore(true);

    const params = new URLSearchParams();
    params.set('category', activeCategory);
    params.set('offset', String(nextOffset));
    if (debouncedQuery) {
      params.set('q', debouncedQuery);
    }

    fetch(`/api/gifs?${params.toString()}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error('API error');
        return res.json() as Promise<ApiGifsResponse>;
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        const incoming = Array.isArray(data.items) ? data.items : [];
        setLiveGifs((prev) => mergePaginatedGifs(prev, incoming));
        setHasMore(Boolean(data.hasMore) && incoming.length > 0);
        setNextOffset(
          typeof data.nextOffset === 'number'
            ? data.nextOffset
            : nextOffset + incoming.length
        );
      })
      .catch(() => {
        // Keep currently loaded GIFs on transient scroll fetch error
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingMore(false);
        }
      });
  }, [
    viewMode,
    isLoadingLive,
    isLoadingMore,
    hasMore,
    activeCategory,
    nextOffset,
    debouncedQuery,
  ]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LIKES_KEY, JSON.stringify([...likedIds]));
    } catch {
      // Ignore storage quota issues
    }
  }, [likedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_FAVS_KEY, JSON.stringify([...favoriteIds]));
    } catch {
      // Ignore storage quota issues
    }
  }, [favoriteIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CUSTOM_KEY, JSON.stringify(customGifs));
    } catch {
      // Ignore storage quota issues
    }
  }, [customGifs]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SAVED_ITEMS_KEY, JSON.stringify(savedItemsMap));
    } catch {
      // Ignore storage quota issues
    }
  }, [savedItemsMap]);

  // Preserve all saved/liked/custom items across reloads (including previously saved items)
  const allKnownGifs = useMemo(() => {
    const map = new Map<string, GifItem>();
    for (const g of customGifs) map.set(g.id, g);
    for (const g of liveGifs) map.set(g.id, g);
    for (const g of Object.values(savedItemsMap)) {
      if (!map.has(g.id)) map.set(g.id, g);
    }
    for (const g of SEED_GIFS) {
      if (!map.has(g.id)) map.set(g.id, g);
    }
    return Array.from(map.values());
  }, [customGifs, liveGifs, savedItemsMap]);

  const visibleGifs = useMemo(() => {
    if (viewMode === 'explore') {
      const matchingCustom = filterGifs({
        gifs: customGifs,
        viewMode: 'explore',
        category: activeCategory,
        searchQuery,
        likedIds,
        favoriteIds,
      });
      return mergePaginatedGifs(matchingCustom, liveGifs);
    }

    return filterGifs({
      gifs: allKnownGifs,
      viewMode,
      category: activeCategory,
      searchQuery,
      likedIds,
      favoriteIds,
    });
  }, [
    viewMode,
    customGifs,
    liveGifs,
    allKnownGifs,
    activeCategory,
    searchQuery,
    likedIds,
    favoriteIds,
  ]);

  const selectedIndex = useMemo(
    () => (selectedGifId ? visibleGifs.findIndex((g) => g.id === selectedGifId) : -1),
    [visibleGifs, selectedGifId]
  );

  const selectedGif =
    selectedIndex >= 0
      ? visibleGifs[selectedIndex]
      : selectedGifId
        ? allKnownGifs.find((g) => g.id === selectedGifId) ?? null
        : null;

  const cacheGifMetadata = (id: string) => {
    const item = allKnownGifs.find((g) => g.id === id);
    if (!item) return;
    setSavedItemsMap((prev) => ({ ...prev, [id]: item }));
  };

  const handleToggleLike = (id: string) => {
    cacheGifMetadata(id);
    setLikedIds((prev) => toggleIdInSet(prev, id));
  };

  const handleToggleFavorite = (id: string) => {
    cacheGifMetadata(id);
    setFavoriteIds((prev) => toggleIdInSet(prev, id));
  };

  const handleSelectHome = () => {
    setViewMode('explore');
    setActiveCategory('Trend');
    setSearchQuery('');
    setDebouncedQuery('');
  };

  const handleSelectExploreAll = () => {
    setViewMode('explore');
    setActiveCategory('Tümü');
  };

  const handleSelectCategory = (category: GifCategory) => {
    setViewMode('explore');
    setActiveCategory(category);
  };

  const handleSelectTag = (tag: string) => {
    setViewMode('explore');
    setActiveCategory('Tümü');
    setSearchQuery(tag);
    setDebouncedQuery(tag);
    setSelectedGifId(null);
  };

  const handleAddGif = (newGif: GifItem) => {
    setCustomGifs((prev) => [newGif, ...prev]);
    setSavedItemsMap((prev) => ({ ...prev, [newGif.id]: newGif }));
    setViewMode('explore');
    setActiveCategory('Trend');
    setSearchQuery('');
    setDebouncedQuery('');
  };

  return (
    <div className="min-h-screen bg-[#070709] text-[#F5F5F7] flex flex-col">
      <TopBar
        viewMode={viewMode}
        activeCategory={activeCategory}
        favoritesCount={favoriteIds.size}
        likedCount={likedIds.size}
        onSelectHome={handleSelectHome}
        onSelectExploreAll={handleSelectExploreAll}
        onSelectViewMode={(mode) => setViewMode(mode)}
        onOpenAddModal={() => setIsAddModalOpen(true)}
      />

      <main className="flex-1 flex flex-col">
        <SearchStrip
          searchQuery={searchQuery}
          activeCategory={activeCategory}
          viewMode={viewMode}
          favoritesCount={favoriteIds.size}
          likedCount={likedIds.size}
          onSearchChange={setSearchQuery}
          onSelectCategory={handleSelectCategory}
          onSelectViewMode={(mode) => setViewMode(mode)}
        />

        <MasonryGrid
          gifs={visibleGifs}
          isLoading={isLoadingLive && viewMode === 'explore'}
          isLoadingMore={isLoadingMore}
          hasMore={hasMore}
          loadError={loadError}
          viewMode={viewMode}
          searchQuery={searchQuery}
          likedIds={likedIds}
          favoriteIds={favoriteIds}
          onSelectGif={(gif) => setSelectedGifId(gif.id)}
          onToggleLike={handleToggleLike}
          onToggleFavorite={handleToggleFavorite}
          onResetFilters={handleSelectHome}
          onLoadMore={handleLoadMore}
          onRetry={() => setReloadNonce((n) => n + 1)}
        />
      </main>

      <GifDetailModal
        gif={selectedGif}
        isLiked={selectedGif ? likedIds.has(selectedGif.id) : false}
        isFavorite={selectedGif ? favoriteIds.has(selectedGif.id) : false}
        hasPrev={selectedIndex > 0}
        hasNext={selectedIndex >= 0 && selectedIndex < visibleGifs.length - 1}
        onClose={() => setSelectedGifId(null)}
        onPrev={() => {
          if (selectedIndex > 0) setSelectedGifId(visibleGifs[selectedIndex - 1].id);
        }}
        onNext={() => {
          if (selectedIndex >= 0 && selectedIndex < visibleGifs.length - 1) {
            setSelectedGifId(visibleGifs[selectedIndex + 1].id);
          }
        }}
        onToggleLike={handleToggleLike}
        onToggleFavorite={handleToggleFavorite}
        onSelectTag={handleSelectTag}
      />

      <AddGifModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddGif={handleAddGif}
      />
    </div>
  );
}
