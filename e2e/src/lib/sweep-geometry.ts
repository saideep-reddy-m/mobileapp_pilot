import type { Bounds } from '@mywright/protocol';

const HORIZONTAL_BAND_COUNT = 10;
const DEFAULT_EDGE_TOLERANCE_PX = 2;

export interface GeometryObservation {
  sweepIndex: number
  bounds: Bounds
  visibleFraction: number
  fragment?: boolean
}

export function normalizeBounds(bounds: Bounds, scale: number): Bounds {
  const divisor = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return {
    x: bounds.x / divisor,
    y: bounds.y / divisor,
    width: bounds.width / divisor,
    height: bounds.height / divisor,
  };
}

export function touchesVerticalEdge(
  bounds: Bounds,
  viewportHeight: number,
  tolerance = DEFAULT_EDGE_TOLERANCE_PX,
): boolean {
  if (bounds.width <= 0 || bounds.height <= 0 || viewportHeight <= 0) return false;
  return bounds.y <= tolerance || bounds.y + bounds.height >= viewportHeight - tolerance;
}

export function horizontalBand(bounds: Bounds, viewportWidth: number): number {
  if (viewportWidth <= 0) return 0;
  const center = bounds.x + bounds.width / 2;
  const normalizedCenter = Math.max(0, Math.min(1, center / viewportWidth));
  return Math.round(normalizedCenter * HORIZONTAL_BAND_COUNT);
}

export function bestObservation<T extends GeometryObservation>(observations: readonly T[]): T | undefined {
  const full = observations.filter((observation) => observation.fragment !== true);
  const candidates = full.length > 0 ? full : observations;
  return [...candidates].sort((left, right) =>
    right.visibleFraction - left.visibleFraction ||
    area(right.bounds) - area(left.bounds) ||
    left.sweepIndex - right.sweepIndex)[0];
}

export function area(bounds: Bounds): number {
  return Math.max(0, bounds.width) * Math.max(0, bounds.height);
}

export function horizontalOverlap(left: Bounds, right: Bounds): number {
  const overlap = Math.max(
    0,
    Math.min(left.x + left.width, right.x + right.width) - Math.max(left.x, right.x),
  );
  return overlap / Math.max(1, Math.min(left.width, right.width));
}

export function overlapFraction(left: Bounds, right: Bounds): number {
  const width = Math.max(
    0,
    Math.min(left.x + left.width, right.x + right.width) - Math.max(left.x, right.x),
  );
  const height = Math.max(
    0,
    Math.min(left.y + left.height, right.y + right.height) - Math.max(left.y, right.y),
  );
  return width * height / Math.max(1, Math.min(area(left), area(right)));
}

export function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}

export function slug(input: string): string {
  return input.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
