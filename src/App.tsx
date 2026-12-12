/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AddGifModal } from './components/AddGifModal';
import { DragFavoriteOverlay } from './components/DragFavoriteOverlay';
import { GifDetailModal } from './components/GifDetailModal';
import { MasonryGrid } from './components/MasonryGrid';
import { SearchStrip } from './components/SearchStrip';
import { TopBar } from './components/TopBar';
import { SEED_GIFS } from './data/seedGifs';
import { useHoldDragFavorite } from './hooks/useHoldDragFavorite';
import type { AppViewMode, GifCategory, GifItem } from './types/gif';
import { filterGifs, toggleIdInSet } from './utils/gifLogic';
import { mergePaginatedGifs } from './utils/gifProviders';
import { isRecapPath } from './utils/recapEngine';
import {
  buildPersonalizedFeedQueries,
  buildRelatedSearchQueries,
  createEmptyTasteProfile,
  rankPersonalizedFeed,
  rankSimilarGifs,
  recordImpressions,
  recordSearchSignal,
  recordTasteSignal,
  TASTE_STORAGE_KEY,
  type UserTasteProfile,
} from './utils/recommendationEngine';

const RecapPage = lazy(() => import('./components/RecapPage'));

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

function readStoredTasteProfile(): UserTasteProfile {
  try {
    const raw = localStorage.getItem(TASTE_STORAGE_KEY);
    if (!raw) return createEmptyTasteProfile();
    const parsed = JSON.parse(raw) as Partial<UserTasteProfile>;
    if (!parsed || typeof parsed !== 'object') return createEmptyTasteProfile();
    return {
      version: 1,
      tagWeights: parsed.tagWeights ?? {},
      categoryWeights: parsed.categoryWeights ?? {},
      creatorWeights: parsed.creatorWeights ?? {},
      transitionMatrix: parsed.transitionMatrix ?? {},
      impressions: parsed.impressions ?? {},
      aspectRatioSum: typeof parsed.aspectRatioSum === 'number' ? parsed.aspectRatioSum : 0,
      aspectRatioCount: typeof parsed.aspectRatioCount === 'number' ? parsed.aspectRatioCount : 0,
      totalInteractions: typeof parsed.totalInteractions === 'number' ? parsed.totalInteractions : 0,
      lastUpdatedAt: typeof parsed.lastUpdatedAt === 'number' ? parsed.lastUpdatedAt : Date.now(),
    };
  } catch {
    return createEmptyTasteProfile();
  }
}

interface ApiGifsResponse {
  items?: GifItem[];
  hasMore?: boolean;
  nextOffset?: number;
  missingKey?: boolean;
  error?: boolean;
}

function MainGifWorldApp() {
  const [customGifs, setCustomGifs] = useState<GifItem[]>(() =>
    readStoredGifs(STORAGE_CUSTOM_KEY)
  );
  const [savedItemsMap, setSavedItemsMap] = useState<Record<string, GifItem>>(() =>
    readStoredItemMap()
  );
  const [tasteProfile, setTasteProfile] = useState<UserTasteProfile>(() =>
    readStoredTasteProfile()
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
  const [rabbitHoleTrail, setRabbitHoleTrail] = useState<string[]>([]);
  const [relatedPool, setRelatedPool] = useState<GifItem[]>([]);
  const [similarPage, setSimilarPage] = useState<number>(0);
  const [isLoadingSimilar, setIsLoadingSimilar] = useState<boolean>(false);
  const [isLoadingMoreSimilar, setIsLoadingMoreSimilar] = useState<boolean>(false);
  const [hasMoreSimilar, setHasMoreSimilar] = useState<boolean>(true);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const loadMoreControllerRef = useRef<AbortController | null>(null);
  const activeDwellRef = useRef<{ gif: GifItem; openedAt: number } | null>(null);
  const tasteProfileRef = useRef<UserTasteProfile>(tasteProfile);
  tasteProfileRef.current = tasteProfile;
  const personalizedPageRef = useRef<number>(0);
  const lastLearnedQueryRef = useRef<string>('');
  const liveGifsRef = useRef<GifItem[]>(liveGifs);
  liveGifsRef.current = liveGifs;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Train on-device taste engine from search queries
  useEffect(() => {
    if (!debouncedQuery || debouncedQuery === lastLearnedQueryRef.current) return;
    lastLearnedQueryRef.current = debouncedQuery;
    setTasteProfile((prev) => recordSearchSignal(prev, debouncedQuery));
  }, [debouncedQuery]);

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
    personalizedPageRef.current = 0;

    if (activeCategory === 'Sana Özel' && !debouncedQuery) {
      const queries = buildPersonalizedFeedQueries(tasteProfileRef.current, 0);
      Promise.allSettled(
        queries.map((spec) => {
          const p = new URLSearchParams({
            category: spec.category,
            offset: String(spec.offset),
          });
          if (spec.q) p.set('q', spec.q);
          return fetch(`/api/gifs?${p.toString()}`, { signal: controller.signal }).then((res) =>
            res.ok ? (res.json() as Promise<ApiGifsResponse>) : null
          );
        })
      )
        .then((results) => {
          if (!active) return;
          const pool: GifItem[] = [];
          for (const r of results) {
            if (r.status === 'fulfilled' && r.value?.items) {
              pool.push(...r.value.items);
            }
          }
          const ranked = rankPersonalizedFeed({
            candidates: pool,
            profile: tasteProfileRef.current,
            likedIds,
            favoriteIds,
            limit: 24,
          });
          setLiveGifs(ranked);
          setHasMore(ranked.length > 0);
          personalizedPageRef.current = 1;
          setLoadError(pool.length === 0);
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
    }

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
    if (viewMode !== 'explore' || isLoadingLive || isLoadingMore || !hasMore) {
      return;
    }

    loadMoreControllerRef.current?.abort();
    const controller = new AbortController();
    loadMoreControllerRef.current = controller;
    setIsLoadingMore(true);

    if (activeCategory === 'Sana Özel' && !debouncedQuery) {
      const pageIdx = personalizedPageRef.current;
      const queries = buildPersonalizedFeedQueries(tasteProfileRef.current, pageIdx);
      Promise.allSettled(
        queries.map((spec) => {
          const p = new URLSearchParams({
            category: spec.category,
            offset: String(spec.offset),
          });
          if (spec.q) p.set('q', spec.q);
          return fetch(`/api/gifs?${p.toString()}`, { signal: controller.signal }).then((res) =>
            res.ok ? (res.json() as Promise<ApiGifsResponse>) : null
          );
        })
      )
        .then((results) => {
          if (controller.signal.aborted) return;
          const pool: GifItem[] = [];
          for (const r of results) {
            if (r.status === 'fulfilled' && r.value?.items) {
              pool.push(...r.value.items);
            }
          }
          const existingIds = new Set(liveGifsRef.current.map((g) => g.id));
          const ranked = rankPersonalizedFeed({
            candidates: pool,
            profile: tasteProfileRef.current,
            likedIds,
            favoriteIds,
            excludeIds: existingIds,
            limit: 24,
          });
          setLiveGifs((prev) => mergePaginatedGifs(prev, ranked));
          personalizedPageRef.current = pageIdx + 1;
          setHasMore(ranked.length > 0 && pageIdx < 16);
        })
        .catch(() => {
          // Keep currently loaded GIFs on transient scroll fetch error
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsLoadingMore(false);
          }
        });
      return;
    }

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
    likedIds,
    favoriteIds,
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

  useEffect(() => {
    try {
      localStorage.setItem(TASTE_STORAGE_KEY, JSON.stringify(tasteProfile));
    } catch {
      // Ignore storage quota issues
    }
  }, [tasteProfile]);

  // Preserve all saved/liked/custom/related items cleanly
  const allKnownGifs = useMemo(() => {
    const map = new Map<string, GifItem>();
    for (const g of customGifs) map.set(g.id, g);
    for (const g of liveGifs) map.set(g.id, g);
    for (const g of relatedPool) {
      if (!map.has(g.id)) map.set(g.id, g);
    }
    for (const g of Object.values(savedItemsMap)) {
      if (!map.has(g.id)) map.set(g.id, g);
    }
    for (const g of SEED_GIFS) {
      if (!map.has(g.id)) map.set(g.id, g);
    }
    return Array.from(map.values());
  }, [customGifs, liveGifs, relatedPool, savedItemsMap]);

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

  // Flush dwell-time feedback when switching away from or closing a GIF
  const flushDwellSignal = useCallback(() => {
    const active = activeDwellRef.current;
    if (!active) return;
    const dwellMs = Date.now() - active.openedAt;
    activeDwellRef.current = null;
    setTasteProfile((prev) =>
      recordTasteSignal(prev, {
        gif: active.gif,
        signal: 'dwell',
        dwellMs,
      })
    );
  }, []);

  // Track dwell start whenever selectedGif changes
  useEffect(() => {
    if (!selectedGif) {
      flushDwellSignal();
      return;
    }
    if (activeDwellRef.current && activeDwellRef.current.gif.id !== selectedGif.id) {
      flushDwellSignal();
    }
    if (!activeDwellRef.current) {
      activeDwellRef.current = { gif: selectedGif, openedAt: Date.now() };
    }
  }, [selectedGif, flushDwellSignal]);

  // Reset pagination when switching seed GIF inside modal
  useEffect(() => {
    setSimilarPage(0);
    setHasMoreSimilar(true);
  }, [selectedGif?.id]);

  // Fetch live multi-query GIPHY + Tenor pool tailored to selectedGif & learned profile
  useEffect(() => {
    if (!selectedGif) return;
    const controller = new AbortController();
    let active = true;
    const isInitialPage = similarPage === 0;

    if (isInitialPage) {
      setIsLoadingSimilar(true);
    } else {
      setIsLoadingMoreSimilar(true);
    }

    const queries = buildRelatedSearchQueries(selectedGif, tasteProfileRef.current);
    const offset = similarPage * 24;

    Promise.allSettled(
      queries.map((q) => {
        const params = new URLSearchParams({
          category: 'Tümü',
          q,
          offset: String(offset),
        });
        return fetch(`/api/gifs?${params.toString()}`, {
          signal: controller.signal,
        }).then((r) => (r.ok ? (r.json() as Promise<ApiGifsResponse>) : null));
      })
    )
      .then((results) => {
        if (!active) return;
        const freshItems: GifItem[] = [];
        let anyHasMore = false;

        for (const r of results) {
          if (r.status === 'fulfilled' && r.value) {
            if (Array.isArray(r.value.items)) {
              freshItems.push(...r.value.items);
            }
            if (r.value.hasMore) anyHasMore = true;
          }
        }

        if (freshItems.length > 0) {
          setRelatedPool((prev) => mergePaginatedGifs(prev, freshItems).slice(-320));
        }
        setHasMoreSimilar(anyHasMore && similarPage < 5);
      })
      .catch(() => {
        // Keep in-memory ranked items on network error
      })
      .finally(() => {
        if (!active) return;
        setIsLoadingSimilar(false);
        setIsLoadingMoreSimilar(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedGif?.id, similarPage]);

  // Rank Benzer GIFler using on-device taste engine + MMR + serendipity bridge
  const similarGifs = useMemo(() => {
    if (!selectedGif) return [];
    return rankSimilarGifs({
      seedGif: selectedGif,
      candidates: allKnownGifs,
      profile: tasteProfile,
      recentTrailIds: [...rabbitHoleTrail, selectedGif.id],
      likedIds,
      favoriteIds,
      limit: 24 + similarPage * 20,
    });
  }, [
    selectedGif,
    allKnownGifs,
    tasteProfile,
    rabbitHoleTrail,
    likedIds,
    favoriteIds,
    similarPage,
  ]);

  // Gently record exposure impressions for top surfaced similar items
  const lastRecordedSeedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedGif || similarGifs.length === 0) return;
    const key = `${selectedGif.id}::${similarPage}`;
    if (lastRecordedSeedRef.current === key) return;
    lastRecordedSeedRef.current = key;
    const topIds = similarGifs.slice(0, 12).map((g) => g.id);
    setTasteProfile((prev) => recordImpressions(prev, topIds));
  }, [selectedGif, similarGifs, similarPage]);

  const cacheGifMetadata = (id: string) => {
    const item = allKnownGifs.find((g) => g.id === id);
    if (!item) return;
    setSavedItemsMap((prev) => ({ ...prev, [id]: item }));
  };

  const handleToggleLike = (id: string) => {
    cacheGifMetadata(id);
    const wasLiked = likedIds.has(id);
    setLikedIds((prev) => toggleIdInSet(prev, id));
    const item = allKnownGifs.find((g) => g.id === id);
    if (item) {
      setTasteProfile((prev) =>
        recordTasteSignal(prev, {
          gif: item,
          signal: wasLiked ? 'unlike' : 'like',
        })
      );
    }
  };

  const handleToggleFavorite = (id: string) => {
    cacheGifMetadata(id);
    const wasFav = favoriteIds.has(id);
    setFavoriteIds((prev) => toggleIdInSet(prev, id));
    const item = allKnownGifs.find((g) => g.id === id);
    if (item) {
      setTasteProfile((prev) =>
        recordTasteSignal(prev, {
          gif: item,
          signal: wasFav ? 'unfavorite' : 'favorite',
        })
      );
    }
  };

  const handleEnsureFavorite = useCallback((gif: GifItem) => {
    setSavedItemsMap((prev) => ({ ...prev, [gif.id]: gif }));
    setFavoriteIds((prev) => {
      if (prev.has(gif.id)) return prev;
      const next = new Set(prev);
      next.add(gif.id);
      return next;
    });
    setTasteProfile((prev) =>
      recordTasteSignal(prev, {
        gif,
        signal: 'favorite',
      })
    );
  }, []);

  const handleEnsureLiked = useCallback((gif: GifItem) => {
    setSavedItemsMap((prev) => ({ ...prev, [gif.id]: gif }));
    setLikedIds((prev) => {
      if (prev.has(gif.id)) return prev;
      const next = new Set(prev);
      next.add(gif.id);
      return next;
    });
    setTasteProfile((prev) =>
      recordTasteSignal(prev, {
        gif,
        signal: 'like',
      })
    );
  }, []);

  const holdDrag = useHoldDragFavorite({
    favoriteIds,
    likedIds,
    disabled: Boolean(selectedGifId) || isAddModalOpen,
    onEnsureFavorite: handleEnsureFavorite,
    onEnsureLiked: handleEnsureLiked,
  });

  const handleShareGif = useCallback((gif: GifItem) => {
    setTasteProfile((prev) =>
      recordTasteSignal(prev, {
        gif,
        signal: 'share',
      })
    );
  }, []);

  const handleOpenGifFromGrid = (gif: GifItem) => {
    setRabbitHoleTrail([]);
    setSelectedGifId(gif.id);
    setTasteProfile((prev) =>
      recordTasteSignal(prev, {
        gif,
        signal: 'open',
      })
    );
  };

  const handleSelectSimilarGif = (nextGif: GifItem) => {
    const previousGif = selectedGif;
    flushDwellSignal();

    setRelatedPool((prev) => mergePaginatedGifs(prev, [nextGif]));
    if (previousGif) {
      setRabbitHoleTrail((prev) => [...prev.slice(-24), previousGif.id]);
    }
    setSelectedGifId(nextGif.id);
    setTasteProfile((prev) =>
      recordTasteSignal(prev, {
        gif: nextGif,
        signal: 'related_click',
        fromGif: previousGif,
      })
    );
  };

  const handleBackInTrail = () => {
    if (rabbitHoleTrail.length === 0) return;
    flushDwellSignal();
    const prevId = rabbitHoleTrail[rabbitHoleTrail.length - 1];
    setRabbitHoleTrail((prev) => prev.slice(0, -1));
    setSelectedGifId(prevId);
  };

  const handleCloseModal = () => {
    flushDwellSignal();
    setRabbitHoleTrail([]);
    setSelectedGifId(null);
  };

  const handleLoadMoreSimilar = useCallback(() => {
    if (!hasMoreSimilar || isLoadingSimilar || isLoadingMoreSimilar) return;
    setSimilarPage((p) => p + 1);
  }, [hasMoreSimilar, isLoadingSimilar, isLoadingMoreSimilar]);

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
    flushDwellSignal();
    setRabbitHoleTrail([]);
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
    <div
      data-dragging={holdDrag.isDraggingGif ? 'true' : 'false'}
      className="min-h-screen bg-[#070709] text-[#F5F5F7] flex flex-col"
    >
      <TopBar
        viewMode={viewMode}
        activeCategory={activeCategory}
        favoritesCount={favoriteIds.size}
        likedCount={likedIds.size}
        isDraggingGif={holdDrag.isDraggingGif}
        hoveredTarget={holdDrag.hoveredTarget}
        proximities={holdDrag.proximities}
        justFavoritedNonce={holdDrag.justFavoritedNonce}
        justLikedNonce={holdDrag.justLikedNonce}
        registerDropTarget={holdDrag.registerDropTarget}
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
          isDraggingGif={holdDrag.isDraggingGif}
          hoveredTarget={holdDrag.hoveredTarget}
          registerDropTarget={holdDrag.registerDropTarget}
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
          holdingGifId={holdDrag.holdingGifId}
          holdProgress={holdDrag.holdProgress}
          activeDragGifId={holdDrag.activeDragGifId}
          shouldSuppressTileClick={holdDrag.shouldSuppressTileClick}
          onTilePointerDown={holdDrag.onTilePointerDown}
          onSelectGif={handleOpenGifFromGrid}
          onToggleLike={handleToggleLike}
          onToggleFavorite={handleToggleFavorite}
          onResetFilters={handleSelectHome}
          onLoadMore={handleLoadMore}
          onRetry={() => setReloadNonce((n) => n + 1)}
        />
      </main>

      <DragFavoriteOverlay
        dragState={holdDrag.dragState}
        reducedMotion={holdDrag.reducedMotion}
      />

      <GifDetailModal
        gif={selectedGif}
        isLiked={selectedGif ? likedIds.has(selectedGif.id) : false}
        isFavorite={selectedGif ? favoriteIds.has(selectedGif.id) : false}
        hasPrev={selectedIndex > 0 && rabbitHoleTrail.length === 0}
        hasNext={
          selectedIndex >= 0 &&
          selectedIndex < visibleGifs.length - 1 &&
          rabbitHoleTrail.length === 0
        }
        canGoBackInTrail={rabbitHoleTrail.length > 0}
        similarGifs={similarGifs}
        isLoadingSimilar={isLoadingSimilar}
        isLoadingMoreSimilar={isLoadingMoreSimilar}
        hasMoreSimilar={hasMoreSimilar}
        likedIds={likedIds}
        favoriteIds={favoriteIds}
        onClose={handleCloseModal}
        onPrev={() => {
          if (selectedIndex > 0) setSelectedGifId(visibleGifs[selectedIndex - 1].id);
        }}
        onNext={() => {
          if (selectedIndex >= 0 && selectedIndex < visibleGifs.length - 1) {
            setSelectedGifId(visibleGifs[selectedIndex + 1].id);
          }
        }}
        onBackInTrail={handleBackInTrail}
        onToggleLike={handleToggleLike}
        onToggleFavorite={handleToggleFavorite}
        onSelectTag={handleSelectTag}
        onSelectSimilarGif={handleSelectSimilarGif}
        onLoadMoreSimilar={handleLoadMoreSimilar}
        onShareGif={handleShareGif}
      />

      <AddGifModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddGif={handleAddGif}
      />
    </div>
  );
}

export default function App() {
  const isRecap =
    typeof window !== 'undefined' && isRecapPath(window.location.pathname);

  if (isRecap) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#070709] text-[#F5F5F7] flex items-center justify-center text-sm text-white/60">
            2026 Recap yükleniyor...
          </div>
        }
      >
        <RecapPage />
      </Suspense>
    );
  }

  return <MainGifWorldApp />;
}
