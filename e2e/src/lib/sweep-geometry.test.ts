import { test, expect } from '@playwright/test';
import {
  area,
  bestObservation,
  contains,
  horizontalOverlap,
  intersects,
  isDensityKnown,
  overlapFraction,
  slug,
  toPoints,
  touchesViewportEdge,
  unionBounds,
  unique,
  visibleFraction,
} from './sweep-geometry.js';

const bounds = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

test('area clamps negative dimensions to zero', () => {
  expect(area(bounds(0, 0, 10, 5))).toBe(50);
  expect(area(bounds(0, 0, -10, 5))).toBe(0);
});

test('contains and intersects distinguish nesting from partial overlap', () => {
  const outer = bounds(0, 0, 100, 100);
  expect(contains(outer, bounds(10, 10, 20, 20))).toBe(true);
  expect(contains(outer, bounds(90, 90, 20, 20))).toBe(false);
  expect(intersects(outer, bounds(90, 90, 20, 20))).toBe(true);
  expect(intersects(outer, bounds(200, 200, 10, 10))).toBe(false);
});

test('horizontalOverlap is measured against the narrower box', () => {
  expect(horizontalOverlap(bounds(0, 0, 100, 10), bounds(0, 50, 100, 10))).toBe(1);
  expect(horizontalOverlap(bounds(0, 0, 100, 10), bounds(50, 50, 100, 10))).toBe(0.5);
  expect(horizontalOverlap(bounds(0, 0, 100, 10), bounds(300, 50, 100, 10))).toBe(0);
});

test('overlapFraction reports intersection over the smaller area', () => {
  expect(overlapFraction(bounds(0, 0, 100, 100), bounds(0, 0, 50, 50))).toBe(1);
  expect(overlapFraction(bounds(0, 0, 100, 100), bounds(400, 400, 50, 50))).toBe(0);
});

test('unionBounds spans every input box', () => {
  expect(unionBounds([bounds(10, 10, 10, 10), bounds(50, 30, 10, 10)])).toEqual(bounds(10, 10, 50, 30));
  expect(unionBounds([])).toEqual(bounds(0, 0, 0, 0));
});

test('visibleFraction measures the element, not the viewport', () => {
  const viewport = { width: 100, height: 100 };
  expect(visibleFraction(bounds(0, 0, 50, 50), viewport)).toBe(1);
  expect(visibleFraction(bounds(0, 50, 50, 100), viewport)).toBeCloseTo(0.5, 5);
});

test('touchesViewportEdge flags scroll fragments that report in-viewport bounds', () => {
  const viewport = { width: 720, height: 1280 };
  // The Android driver clips bounds to the scroll container, so a banner cut by
  // the viewport top reports y=0 with a short height — visibleFraction stays 1.
  const topFragment = bounds(80, 0, 560, 52);
  expect(visibleFraction(topFragment, viewport)).toBe(1);
  expect(touchesViewportEdge(topFragment, viewport)).toBe(true);

  const bottomFragment = bounds(80, 1240, 560, 40);
  expect(touchesViewportEdge(bottomFragment, viewport)).toBe(true);

  const wholeElement = bounds(80, 336, 560, 88);
  expect(touchesViewportEdge(wholeElement, viewport)).toBe(false);
});

test('toPoints maps measured device pixels onto design sizes', () => {
  // Both numbers are real: the same home marquee measured 560x88 on the 1.75x
  // emulator and 870x136 on the 2.625x Pixel 8a. Its design size is 320x50.
  const emulator = toPoints(bounds(80, 336, 560, 88), { scale: 1.75 });
  expect(Math.round(emulator.width)).toBe(320);
  expect(Math.round(emulator.height)).toBe(50);

  const pixel = toPoints(bounds(105, 499, 870, 136), { scale: 2.625 });
  expect(Math.round(pixel.width)).toBe(331);
  expect(Math.round(pixel.height)).toBe(52);
});

test('unknown density is reported rather than silently assumed', () => {
  expect(isDensityKnown({ scale: 2.625 })).toBe(true);
  expect(isDensityKnown({ scale: 0 })).toBe(false);
  expect(isDensityKnown({ scale: Number.NaN })).toBe(false);
  // Falls back to identity so callers still get finite numbers, but they are
  // expected to check isDensityKnown and decline to classify.
  expect(toPoints(bounds(0, 0, 560, 88), { scale: 0 })).toEqual(bounds(0, 0, 560, 88));
});

test('bestObservation prefers visibility then area, breaking ties the same way everywhere', () => {
  const partial = { bounds: bounds(0, 0, 100, 100), visibleFraction: 0.4 };
  const fullSmall = { bounds: bounds(0, 0, 10, 10), visibleFraction: 1 };
  const fullLarge = { bounds: bounds(0, 0, 80, 80), visibleFraction: 1 };

  expect(bestObservation([partial, fullSmall])).toBe(fullSmall);
  // The tie-break is the part that had drifted: one consumer used to keep the
  // first max and describe a different rectangle than the others.
  expect(bestObservation([fullSmall, fullLarge])).toBe(fullLarge);
  expect(bestObservation([])).toBeUndefined();
});

test('unique and slug are stable across the pipeline', () => {
  expect(unique(['a', 'b', 'a'])).toEqual(['a', 'b']);
  expect(slug('  Generic-Custom AdBanner  ')).toBe('generic-custom-adbanner');
});
