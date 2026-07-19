import type { Bounds, ScreenSize } from '@mywright/protocol';

/**
 * Shared geometry for the sweep/slot pipeline.
 *
 * Before this module the same maths lived in three-to-four copies across
 * page-sweep, ad-placement-group, ad-slot-tracker, ad-slot-health and the two
 * report builders — and they had already drifted (the sweep report picked the
 * "best" observation by visibleFraction alone while everything else tie-broke
 * on area, so a report could describe a different rectangle than the health
 * check that justified it). One definition each, imported everywhere.
 */

/** An observation-like record: anything with bounds and a visibility ratio. */
export interface Observed {
  bounds: Bounds
  visibleFraction: number
}

export const EMPTY_BOUNDS: Bounds = { x: 0, y: 0, width: 0, height: 0 };

export function area(bounds: Bounds): number {
  return Math.max(0, bounds.width) * Math.max(0, bounds.height);
}

export function contains(outer: Bounds, inner: Bounds): boolean {
  return outer.x <= inner.x && outer.y <= inner.y &&
    outer.x + outer.width >= inner.x + inner.width &&
    outer.y + outer.height >= inner.y + inner.height;
}

export function intersects(left: Bounds, right: Bounds): boolean {
  return left.x < right.x + right.width && left.x + left.width > right.x &&
    left.y < right.y + right.height && left.y + left.height > right.y;
}

/** Overlap of the horizontal spans, as a fraction of the narrower box. */
export function horizontalOverlap(left: Bounds, right: Bounds): number {
  const overlap = Math.max(0, Math.min(left.x + left.width, right.x + right.width) - Math.max(left.x, right.x));
  return overlap / Math.max(1, Math.min(left.width, right.width));
}

/** Intersection area as a fraction of the smaller box. */
export function overlapFraction(left: Bounds, right: Bounds): number {
  const width = Math.max(0, Math.min(left.x + left.width, right.x + right.width) - Math.max(left.x, right.x));
  const height = Math.max(0, Math.min(left.y + left.height, right.y + right.height) - Math.max(left.y, right.y));
  return width * height / Math.max(1, Math.min(area(left), area(right)));
}

export function unionBounds(all: readonly Bounds[]): Bounds {
  if (all.length === 0) return EMPTY_BOUNDS;
  const minX = Math.min(...all.map((item) => item.x));
  const minY = Math.min(...all.map((item) => item.y));
  const maxX = Math.max(...all.map((item) => item.x + item.width));
  const maxY = Math.max(...all.map((item) => item.y + item.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Fraction of the element's own area that falls inside the viewport. */
export function visibleFraction(bounds: Bounds, size: { width: number; height: number }): number {
  const left = Math.max(bounds.x, 0);
  const right = Math.min(bounds.x + bounds.width, size.width);
  const top = Math.max(bounds.y, 0);
  const bottom = Math.min(bounds.y + bounds.height, size.height);
  const visible = Math.max(0, right - left) * Math.max(0, bottom - top);
  return Math.min(1, visible / Math.max(1, area(bounds)));
}

/**
 * Whether an element is flush against the top or bottom edge of the viewport.
 *
 * This is how we detect scroll fragments on Android, where the driver reports
 * bounds ALREADY clipped to the scroll container: a half-scrolled banner does
 * not report negative y or an oversized height, it reports a short box sitting
 * exactly on the viewport edge. visibleFraction is therefore ~1 for fragments
 * and cannot distinguish them (verified against the committed home corpus:
 * every record lies inside 720x1280, including obvious remnants). A fragment
 * must never be size-classified — its dimensions describe the cut, not the ad.
 */
export function touchesViewportEdge(
  bounds: Bounds,
  size: { width: number; height: number },
  tolerancePx = 2,
): boolean {
  return bounds.y <= tolerancePx ||
    bounds.y + bounds.height >= size.height - tolerancePx;
}

/**
 * Whether we have a usable scale for converting bounds to design points.
 *
 * Verified 2026-07-18 against both platforms: iOS reports points plus a true
 * scale (430x932 @3x on an iPhone 16 Plus), while Android reports raw device
 * pixels with `scale: 1`. A scale of 1 is therefore treated as "bounds are
 * already in the units we compare against" — which is correct for iOS points
 * and for synthetic fixtures, but on Android it means size classification is
 * comparing device pixels against a points-based template and will simply not
 * match (reporting `unknown`, never a guess).
 *
 * KNOWN LIMITATION: absolute size classification is unavailable on Android
 * until the driver exposes real display density. This is why the slot pipeline
 * must not derive slot IDENTITY from size — identity comes from the structural
 * identifier and position (see ad-slot-tracker), and template is a property.
 */
export function isDensityKnown(size: Pick<ScreenSize, 'scale'>): boolean {
  return Number.isFinite(size.scale) && size.scale > 0;
}

/**
 * Convert device-pixel bounds to density-independent points.
 *
 * Ad design sizes (320x50 marquee, 300x250 panel) are specified in points, but
 * the accessibility tree reports pixels, so the same creative measures
 * differently per device: the home marquee is 560x88 on the 1.75x emulator and
 * 870x136 on the 2.625x Pixel 8a. Normalised, both land on ~320x50 — the design
 * size. Comparing raw pixels to design points is why every display ad
 * classified as `unknown` and fell through to the aspect-ratio guess.
 */
export function toPoints(bounds: Bounds, size: Pick<ScreenSize, 'scale'>): Bounds {
  const scale = isDensityKnown(size) ? size.scale : 1;
  return {
    x: bounds.x / scale,
    y: bounds.y / scale,
    width: bounds.width / scale,
    height: bounds.height / scale,
  };
}

/**
 * The observation that best represents a slot: most visible first, largest as
 * the tie-break. Ties on visibleFraction are common (adjacent sweeps both show
 * the element fully), so the area tie-break is what keeps every consumer
 * pointing at the same rectangle.
 */
export function bestObservation<T extends Observed>(observations: readonly T[]): T | undefined {
  return [...observations].sort((left, right) =>
    right.visibleFraction - left.visibleFraction ||
    area(right.bounds) - area(left.bounds))[0];
}

export function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}

export function slug(input: string): string {
  return input.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
