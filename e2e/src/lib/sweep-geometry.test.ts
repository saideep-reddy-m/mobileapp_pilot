import { test, expect } from '@playwright/test';
import {
  area,
  bestObservation,
  horizontalBand,
  horizontalOverlap,
  normalizeBounds,
  overlapFraction,
  slug,
  touchesVerticalEdge,
  unique,
} from './sweep-geometry.js';

test('normalizes raw device-pixel bounds into logical points', () => {
  expect(normalizeBounds({ x: 70, y: 175, width: 560, height: 88 }, 1.75)).toEqual({
    x: 40,
    y: 100,
    width: 320,
    height: 88 / 1.75,
  });
});

test('detects top and bottom viewport fragments with tolerance', () => {
  expect(touchesVerticalEdge({ x: 0, y: 1, width: 300, height: 100 }, 800)).toBe(true);
  expect(touchesVerticalEdge({ x: 0, y: 698, width: 300, height: 101 }, 800)).toBe(true);
  expect(touchesVerticalEdge({ x: 0, y: 100, width: 300, height: 200 }, 800)).toBe(false);
});

test('horizontal bands tolerate small geometry drift but distinguish columns', () => {
  expect(horizontalBand({ x: 40, y: 0, width: 560, height: 100 }, 720)).toBe(
    horizontalBand({ x: 44, y: 0, width: 552, height: 100 }, 720),
  );
  expect(horizontalBand({ x: 20, y: 0, width: 280, height: 100 }, 720)).not.toBe(
    horizontalBand({ x: 420, y: 0, width: 280, height: 100 }, 720),
  );
});

test('best observation prefers a full observation over a larger fragment', () => {
  const fragment = {
    sweepIndex: 0,
    bounds: { x: 20, y: 0, width: 680, height: 500 },
    visibleFraction: 1,
    fragment: true,
  };
  const full = {
    sweepIndex: 1,
    bounds: { x: 40, y: 200, width: 640, height: 100 },
    visibleFraction: 0.9,
    fragment: false,
  };

  expect(bestObservation([fragment, full])).toBe(full);
});

test('best observation breaks visibility ties by area then sweep order', () => {
  const observations = [
    { sweepIndex: 2, bounds: { x: 0, y: 0, width: 200, height: 100 }, visibleFraction: 0.8 },
    { sweepIndex: 1, bounds: { x: 0, y: 0, width: 300, height: 100 }, visibleFraction: 0.8 },
    { sweepIndex: 0, bounds: { x: 0, y: 0, width: 100, height: 100 }, visibleFraction: 0.5 },
  ];

  expect(bestObservation(observations)).toBe(observations[1]);
});

test('shared primitive helpers preserve deterministic geometry behavior', () => {
  const left = { x: 0, y: 0, width: 100, height: 100 };
  const right = { x: 50, y: 50, width: 100, height: 100 };

  expect(area(left)).toBe(10_000);
  expect(horizontalOverlap(left, right)).toBe(0.5);
  expect(overlapFraction(left, right)).toBe(0.25);
  expect(unique(['a', 'b', 'a'])).toEqual(['a', 'b']);
  expect(slug(' Home:Panel  1 ')).toBe('home-panel-1');
});
