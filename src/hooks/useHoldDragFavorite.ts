import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { ActiveDragState } from '../components/DragFavoriteOverlay';
import type { GifItem } from '../types/gif';
import {
  computeDragTiltDeg,
  computeHoldProgress,
  evaluateMultiDropTargets,
  HOLD_TO_DRAG_MS,
  HOLD_VISUAL_DELAY_MS,
  shouldCancelHoldOnMove,
  type DropTargetCandidate,
  type DropTargetKind,
  type ViewportRect,
} from '../utils/dragFavoriteLogic';
import { tactileAudio } from '../utils/tactileAudio';

interface UseHoldDragFavoriteOptions {
  favoriteIds: Set<string>;
  likedIds: Set<string>;
  disabled?: boolean;
  onEnsureFavorite: (gif: GifItem) => void;
  onEnsureLiked: (gif: GifItem) => void;
}

interface HoldSession {
  gif: GifItem;
  pointerId: number;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  startedAt: number;
  chargeSoundStarted: boolean;
  timerId: number;
  rafId: number;
}

interface DragSession {
  gif: GifItem;
  pointerId: number;
  x: number;
  y: number;
  lastX: number;
  lastY: number;
  hoveredTarget: DropTargetKind | null;
  alreadyFavorite: boolean;
  alreadyLiked: boolean;
  isSettling: boolean;
}

function toViewportRect(el: HTMLElement): ViewportRect | null {
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  return {
    left: r.left,
    top: r.top,
    right: r.right,
    bottom: r.bottom,
    width: r.width,
    height: r.height,
  };
}

export function useHoldDragFavorite({
  favoriteIds,
  likedIds,
  disabled = false,
  onEnsureFavorite,
  onEnsureLiked,
}: UseHoldDragFavoriteOptions) {
  const [holdingGifId, setHoldingGifId] = useState<string | null>(null);
  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [dragState, setDragState] = useState<ActiveDragState | null>(null);
  const [proximities, setProximities] = useState<Record<DropTargetKind, number>>({
    favorites: 0,
    liked: 0,
  });
  const [justFavoritedNonce, setJustFavoritedNonce] = useState<number>(0);
  const [justLikedNonce, setJustLikedNonce] = useState<number>(0);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);

  const dropTargetsRef = useRef<
    Map<string, { kind: DropTargetKind; el: HTMLElement }>
  >(new Map());
  const holdRef = useRef<HoldSession | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const suppressClickUntilRef = useRef<number>(0);

  const favoriteIdsRef = useRef(favoriteIds);
  favoriteIdsRef.current = favoriteIds;
  const likedIdsRef = useRef(likedIds);
  likedIdsRef.current = likedIds;
  const onEnsureFavoriteRef = useRef(onEnsureFavorite);
  onEnsureFavoriteRef.current = onEnsureFavorite;
  const onEnsureLikedRef = useRef(onEnsureLiked);
  onEnsureLikedRef.current = onEnsureLiked;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const registerDropTarget = useCallback(
    (key: string, kind: DropTargetKind, el: HTMLElement | null) => {
      if (el) {
        dropTargetsRef.current.set(key, { kind, el });
      } else {
        dropTargetsRef.current.delete(key);
      }
    },
    []
  );

  const evaluateDropTargets = useCallback((clientX: number, clientY: number) => {
    const candidates: DropTargetCandidate[] = [];
    for (const entry of dropTargetsRef.current.values()) {
      const rect = toViewportRect(entry.el);
      if (rect) {
        candidates.push({ kind: entry.kind, rect });
      }
    }
    return evaluateMultiDropTargets(clientX, clientY, candidates);
  }, []);

  const clearHoldSession = useCallback((stopSound = true) => {
    const h = holdRef.current;
    if (!h) return;
    window.clearTimeout(h.timerId);
    window.cancelAnimationFrame(h.rafId);
    holdRef.current = null;
    if (stopSound) {
      tactileAudio.stopHoldCharge();
    }
    setHoldingGifId(null);
    setHoldProgress(0);
  }, []);

  const cancelDragSession = useCallback(
    (playDropSound: boolean, clientX?: number, clientY?: number) => {
      const d = dragRef.current;
      if (!d) return;
      dragRef.current = null;
      if (playDropSound) {
        tactileAudio.playCancelDrop(clientX ?? d.x, clientY ?? d.y);
      } else {
        tactileAudio.stopDragFriction();
      }
      setDragState(null);
      setProximities({ favorites: 0, liked: 0 });
    },
    []
  );

  const activateDragFromHold = useCallback(
    (hold: HoldSession) => {
      holdRef.current = null;
      window.cancelAnimationFrame(hold.rafId);
      setHoldingGifId(null);
      setHoldProgress(0);

      suppressClickUntilRef.current = performance.now() + 800;

      const x = hold.currentX;
      const y = hold.currentY;
      const alreadyFavorite = favoriteIdsRef.current.has(hold.gif.id);
      const alreadyLiked = likedIdsRef.current.has(hold.gif.id);
      const evalResult = evaluateDropTargets(x, y);

      tactileAudio.playLift(x, y);

      const nextDrag: DragSession = {
        gif: hold.gif,
        pointerId: hold.pointerId,
        x,
        y,
        lastX: x,
        lastY: y,
        hoveredTarget: evalResult.hoveredKind,
        alreadyFavorite,
        alreadyLiked,
        isSettling: false,
      };
      dragRef.current = nextDrag;
      setProximities(evalResult.proximities);
      setDragState({
        gif: hold.gif,
        x,
        y,
        tiltDeg: 0,
        hoveredTarget: evalResult.hoveredKind,
        alreadyFavorite,
        alreadyLiked,
        isSettling: false,
        settleX: x,
        settleY: y,
      });
    },
    [evaluateDropTargets]
  );

  const onTilePointerDown = useCallback(
    (gif: GifItem, event: ReactPointerEvent<HTMLElement>) => {
      if (disabled) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (dragRef.current) return;

      clearHoldSession();
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }

      tactileAudio.unlock();

      const startX = event.clientX;
      const startY = event.clientY;
      const startedAt = performance.now();

      const session: HoldSession = {
        gif,
        pointerId: event.pointerId,
        startX,
        startY,
        currentX: startX,
        currentY: startY,
        startedAt,
        chargeSoundStarted: false,
        timerId: 0,
        rafId: 0,
      };

      const tickHold = () => {
        const current = holdRef.current;
        if (!current || current !== session) return;
        const elapsed = performance.now() - current.startedAt;
        if (elapsed >= HOLD_VISUAL_DELAY_MS && !current.chargeSoundStarted) {
          current.chargeSoundStarted = true;
          tactileAudio.startHoldCharge(current.currentX, current.currentY);
        }
        const progress = computeHoldProgress(elapsed);
        setHoldProgress(progress);
        if (elapsed < HOLD_TO_DRAG_MS) {
          current.rafId = window.requestAnimationFrame(tickHold);
        }
      };

      session.timerId = window.setTimeout(() => {
        if (holdRef.current === session) {
          activateDragFromHold(session);
        }
      }, HOLD_TO_DRAG_MS);

      session.rafId = window.requestAnimationFrame(tickHold);
      holdRef.current = session;
      setHoldingGifId(gif.id);
      setHoldProgress(0);
    },
    [disabled, clearHoldSession, activateDragFromHold]
  );

  const shouldSuppressTileClick = useCallback(() => {
    return performance.now() < suppressClickUntilRef.current;
  }, []);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const hold = holdRef.current;
      if (hold && e.pointerId === hold.pointerId) {
        hold.currentX = e.clientX;
        hold.currentY = e.clientY;
        const dx = e.clientX - hold.startX;
        const dy = e.clientY - hold.startY;
        if (shouldCancelHoldOnMove(dx, dy)) {
          clearHoldSession(true);
        }
        return;
      }

      const drag = dragRef.current;
      if (!drag || drag.isSettling || e.pointerId !== drag.pointerId) return;

      const dx = e.clientX - drag.lastX;
      const dy = e.clientY - drag.lastY;
      const speed = Math.hypot(dx, dy);

      drag.lastX = drag.x;
      drag.lastY = drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;

      const evalResult = evaluateDropTargets(e.clientX, e.clientY);
      if (evalResult.hoveredKind !== drag.hoveredTarget) {
        if (evalResult.hoveredKind !== null) {
          tactileAudio.playMagneticSnap(e.clientX, e.clientY, true);
        } else {
          tactileAudio.playMagneticSnap(e.clientX, e.clientY, false);
        }
      }
      drag.hoveredTarget = evalResult.hoveredKind;

      tactileAudio.updateDragSpatial(
        e.clientX,
        e.clientY,
        speed,
        evalResult.maxProximity
      );

      setProximities(evalResult.proximities);
      setDragState({
        gif: drag.gif,
        x: e.clientX,
        y: e.clientY,
        tiltDeg: computeDragTiltDeg(dx),
        hoveredTarget: evalResult.hoveredKind,
        alreadyFavorite: drag.alreadyFavorite,
        alreadyLiked: drag.alreadyLiked,
        isSettling: false,
        settleX: e.clientX,
        settleY: e.clientY,
      });
    };

    const onPointerUpOrCancel = (e: PointerEvent) => {
      const hold = holdRef.current;
      if (hold && e.pointerId === hold.pointerId) {
        clearHoldSession(true);
        return;
      }

      const drag = dragRef.current;
      if (!drag || drag.isSettling || e.pointerId !== drag.pointerId) return;

      suppressClickUntilRef.current = performance.now() + 260;

      if (e.type === 'pointerup') {
        const evalResult = evaluateDropTargets(e.clientX, e.clientY);
        if (evalResult.hoveredKind && evalResult.hoveredRect) {
          const settleX =
            evalResult.hoveredRect.left + evalResult.hoveredRect.width / 2;
          const settleY =
            evalResult.hoveredRect.top + evalResult.hoveredRect.height / 2;

          drag.isSettling = true;

          if (evalResult.hoveredKind === 'liked') {
            onEnsureLikedRef.current(drag.gif);
            tactileAudio.playLikedDropSuccess(
              settleX,
              settleY,
              drag.alreadyLiked
            );
            setJustLikedNonce((n) => n + 1);
          } else {
            onEnsureFavoriteRef.current(drag.gif);
            tactileAudio.playDropSuccess(
              settleX,
              settleY,
              drag.alreadyFavorite
            );
            setJustFavoritedNonce((n) => n + 1);
          }

          setProximities({ favorites: 0, liked: 0 });

          setDragState({
            gif: drag.gif,
            x: e.clientX,
            y: e.clientY,
            tiltDeg: 0,
            hoveredTarget: evalResult.hoveredKind,
            alreadyFavorite: drag.alreadyFavorite,
            alreadyLiked: drag.alreadyLiked,
            isSettling: true,
            settleX,
            settleY,
          });

          settleTimerRef.current = window.setTimeout(() => {
            dragRef.current = null;
            setDragState(null);
            settleTimerRef.current = null;
          }, 230);
          return;
        }
      }

      cancelDragSession(true, e.clientX, e.clientY);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (dragRef.current && !dragRef.current.isSettling) {
        e.preventDefault();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearHoldSession(true);
        cancelDragSession(true);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUpOrCancel);
    window.addEventListener('pointercancel', onPointerUpOrCancel);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUpOrCancel);
      window.removeEventListener('pointercancel', onPointerUpOrCancel);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [clearHoldSession, cancelDragSession, evaluateDropTargets]);

  useEffect(() => {
    return () => {
      clearHoldSession(true);
      cancelDragSession(false);
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
    };
  }, [clearHoldSession, cancelDragSession]);

  return {
    holdingGifId,
    holdProgress,
    dragState,
    isDraggingGif: Boolean(dragState && !dragState.isSettling),
    activeDragGifId: dragState && !dragState.isSettling ? dragState.gif.id : null,
    hoveredTarget: dragState?.hoveredTarget ?? null,
    proximities,
    justFavoritedNonce,
    justLikedNonce,
    reducedMotion,
    registerDropTarget,
    onTilePointerDown,
    shouldSuppressTileClick,
  };
}
