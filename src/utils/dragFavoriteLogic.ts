export interface ViewportRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface SpatialCoords {
  pan: number;
  x: number;
  y: number;
  z: number;
}

export const HOLD_TO_DRAG_MS = 270;
export const HOLD_VISUAL_DELAY_MS = 85;
export const HOLD_CANCEL_MOVE_PX = 12;
export const DROP_ZONE_PADDING_PX = 24;
export const MAGNETIC_RADIUS_PX = 220;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Maps viewport coordinates to Web Audio Stereo pan [-0.92..0.92]
 * and 3D HRTF PannerNode listener-relative coordinates.
 */
export function computeSpatialCoords(
  clientX: number,
  clientY: number,
  viewportWidth: number,
  viewportHeight: number
): SpatialCoords {
  const safeW = Math.max(1, viewportWidth);
  const safeH = Math.max(1, viewportHeight);

  const nx = clamp((clientX / safeW) * 2 - 1, -1, 1);
  const ny = clamp(1 - (clientY / safeH) * 2, -1, 1);

  return {
    pan: clamp(nx * 0.92, -0.92, 0.92),
    x: nx * 2.5,
    y: ny * 1.35,
    z: -1.85 + ny * 0.35,
  };
}

export function shouldCancelHoldOnMove(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) > HOLD_CANCEL_MOVE_PX;
}

export function computeHoldProgress(elapsedMs: number): number {
  if (elapsedMs <= HOLD_VISUAL_DELAY_MS) return 0;
  const span = Math.max(1, HOLD_TO_DRAG_MS - HOLD_VISUAL_DELAY_MS);
  return clamp((elapsedMs - HOLD_VISUAL_DELAY_MS) / span, 0, 1);
}

export function isPointInDropZone(
  clientX: number,
  clientY: number,
  rect: ViewportRect | null,
  paddingPx: number = DROP_ZONE_PADDING_PX
): boolean {
  if (!rect || rect.width <= 0 || rect.height <= 0) return false;
  return (
    clientX >= rect.left - paddingPx &&
    clientX <= rect.right + paddingPx &&
    clientY >= rect.top - paddingPx &&
    clientY <= rect.bottom + paddingPx
  );
}

/**
 * Returns 1 when pointer is inside the drop zone, decaying smoothly to 0
 * at MAGNETIC_RADIUS_PX away.
 */
export function computeDropProximity(
  clientX: number,
  clientY: number,
  rect: ViewportRect | null,
  maxRadiusPx: number = MAGNETIC_RADIUS_PX
): number {
  if (!rect || rect.width <= 0 || rect.height <= 0) return 0;

  const nearestX = clamp(clientX, rect.left, rect.right);
  const nearestY = clamp(clientY, rect.top, rect.bottom);
  const dist = Math.hypot(clientX - nearestX, clientY - nearestY);

  if (dist <= DROP_ZONE_PADDING_PX) return 1;
  const effectiveDist = dist - DROP_ZONE_PADDING_PX;
  const span = Math.max(1, maxRadiusPx - DROP_ZONE_PADDING_PX);
  return clamp(1 - effectiveDist / span, 0, 1);
}

export function computeDragTiltDeg(velocityX: number): number {
  return clamp(velocityX * 0.28, -9, 9);
}

export type DropTargetKind = 'favorites' | 'liked';

export interface DropTargetCandidate {
  kind: DropTargetKind;
  rect: ViewportRect;
}

export interface MultiDropEvaluation {
  hoveredKind: DropTargetKind | null;
  hoveredRect: ViewportRect | null;
  proximities: Record<DropTargetKind, number>;
  maxProximity: number;
}

export function evaluateMultiDropTargets(
  clientX: number,
  clientY: number,
  candidates: DropTargetCandidate[]
): MultiDropEvaluation {
  const proximities: Record<DropTargetKind, number> = {
    favorites: 0,
    liked: 0,
  };

  let hoveredKind: DropTargetKind | null = null;
  let hoveredRect: ViewportRect | null = null;
  let bestHoveredCenterDist = Infinity;

  for (const candidate of candidates) {
    const { kind, rect } = candidate;
    if (rect.width <= 0 || rect.height <= 0) continue;

    const prox = computeDropProximity(clientX, clientY, rect);
    if (prox > proximities[kind]) {
      proximities[kind] = prox;
    }

    if (isPointInDropZone(clientX, clientY, rect)) {
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const centerDist = Math.hypot(clientX - cx, clientY - cy);
      if (centerDist < bestHoveredCenterDist) {
        bestHoveredCenterDist = centerDist;
        hoveredKind = kind;
        hoveredRect = rect;
      }
      proximities[kind] = 1;
    }
  }

  return {
    hoveredKind,
    hoveredRect,
    proximities,
    maxProximity: Math.max(proximities.favorites, proximities.liked),
  };
}
