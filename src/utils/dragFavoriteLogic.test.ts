import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDragTiltDeg,
  computeDropProximity,
  computeHoldProgress,
  computeSpatialCoords,
  evaluateMultiDropTargets,
  HOLD_CANCEL_MOVE_PX,
  HOLD_TO_DRAG_MS,
  HOLD_VISUAL_DELAY_MS,
  isPointInDropZone,
  shouldCancelHoldOnMove,
  type ViewportRect,
} from './dragFavoriteLogic';

const FAV_RECT: ViewportRect = {
  left: 520,
  top: 16,
  right: 620,
  bottom: 52,
  width: 100,
  height: 36,
};

const LIKED_RECT: ViewportRect = {
  left: 640,
  top: 16,
  right: 760,
  bottom: 52,
  width: 120,
  height: 36,
};

test('computeSpatialCoords maps left, center, and right viewport positions accurately', () => {
  const left = computeSpatialCoords(0, 450, 1440, 900);
  const center = computeSpatialCoords(720, 450, 1440, 900);
  const right = computeSpatialCoords(1440, 0, 1440, 900);

  assert.ok(left.pan < -0.9);
  assert.ok(left.x < -2.4);
  assert.equal(center.pan, 0);
  assert.equal(center.x, 0);
  assert.equal(center.y, 0);
  assert.ok(right.pan > 0.9);
  assert.ok(right.x > 2.4);
  assert.ok(right.y > 1.3);
});

test('shouldCancelHoldOnMove cancels only when pointer drifts past threshold', () => {
  assert.equal(shouldCancelHoldOnMove(4, 5), false);
  assert.equal(shouldCancelHoldOnMove(HOLD_CANCEL_MOVE_PX, 0), false);
  assert.equal(shouldCancelHoldOnMove(HOLD_CANCEL_MOVE_PX + 1, 0), true);
  assert.equal(shouldCancelHoldOnMove(9, 9), true);
});

test('computeHoldProgress stays 0 during initial visual delay and reaches 1 at threshold', () => {
  assert.equal(computeHoldProgress(0), 0);
  assert.equal(computeHoldProgress(HOLD_VISUAL_DELAY_MS), 0);
  const mid = computeHoldProgress((HOLD_VISUAL_DELAY_MS + HOLD_TO_DRAG_MS) / 2);
  assert.ok(mid > 0.45 && mid < 0.55);
  assert.equal(computeHoldProgress(HOLD_TO_DRAG_MS), 1);
  assert.equal(computeHoldProgress(HOLD_TO_DRAG_MS + 100), 1);
});

test('isPointInDropZone applies generous magnetic padding around Favoriler target', () => {
  assert.equal(isPointInDropZone(570, 34, FAV_RECT), true);
  assert.equal(isPointInDropZone(505, 65, FAV_RECT), true);
  assert.equal(isPointInDropZone(450, 34, FAV_RECT), false);
  assert.equal(isPointInDropZone(570, 34, null), false);
});

test('computeDropProximity decays smoothly from 1 inside target to 0 far away', () => {
  assert.equal(computeDropProximity(570, 34, FAV_RECT), 1);
  const mid = computeDropProximity(570, 140, FAV_RECT);
  assert.ok(mid > 0.2 && mid < 0.8);
  assert.equal(computeDropProximity(570, 500, FAV_RECT), 0);
});

test('computeDragTiltDeg clamps horizontal inertia tilt cleanly', () => {
  assert.equal(computeDragTiltDeg(0), 0);
  assert.equal(computeDragTiltDeg(100), 9);
  assert.equal(computeDragTiltDeg(-100), -9);
});

test('evaluateMultiDropTargets selects closest hovered target between Favoriler and Begenilenler', () => {
  const candidates = [
    { kind: 'favorites' as const, rect: FAV_RECT },
    { kind: 'liked' as const, rect: LIKED_RECT },
  ];

  const overFav = evaluateMultiDropTargets(570, 34, candidates);
  assert.equal(overFav.hoveredKind, 'favorites');
  assert.equal(overFav.proximities.favorites, 1);

  const overLiked = evaluateMultiDropTargets(700, 34, candidates);
  assert.equal(overLiked.hoveredKind, 'liked');
  assert.equal(overLiked.proximities.liked, 1);

  const outside = evaluateMultiDropTargets(630, 180, candidates);
  assert.equal(outside.hoveredKind, null);
  assert.ok(outside.proximities.favorites > 0 && outside.proximities.liked > 0);
});
