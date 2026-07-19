import type { Bounds } from '@mywright/protocol';
import type { ImageHealth } from '@mywright/core';
import { area, bestObservation, overlapFraction, touchesViewportEdge } from './sweep-geometry.js';
import type { AdSlotTemplate, SlotHealthStatus, TrackedAdSlot } from './ad-slot.js';

export const SLOT_HEALTH_THRESHOLDS = {
  maxAspectRatioError: 0.15,
  minMaterialOverlap: 0.2,
  minFullyVisibleFraction: 0.99,
} as const;

export interface SlotHealthOptions {
  viewport: { width: number; height: number }
  pixelHealth?: ImageHealth
  peerSlots?: TrackedAdSlot[]
  loadingDetected?: boolean
}

export interface SlotHealthEvaluation {
  status: SlotHealthStatus
  reasons: string[]
  bestBounds: Bounds
}

export function evaluateAdSlotHealth(
  slot: TrackedAdSlot,
  template: AdSlotTemplate,
  options: SlotHealthOptions,
): SlotHealthEvaluation {
  const best = bestObservation(slot.observations);
  const bestBounds = best?.bounds ?? { x: 0, y: 0, width: 0, height: 0 };
  const reasons: string[] = [];
  const statuses: SlotHealthStatus[] = [];

  if (options.loadingDetected) {
    statuses.push('loading');
    reasons.push('loading UI was present when the slot was observed');
  }

  if (bestBounds.width <= 0 || bestBounds.height <= 0) {
    statuses.push('blank');
    reasons.push('slot bounds have zero renderable area');
  } else if (options.pixelHealth?.blank) {
    statuses.push('blank');
    reasons.push('slot crop has insufficient pixel variation');
  }

  const overlappingPeer = findOverlappingPeer(slot, best?.sweepIndex, bestBounds, options.peerSlots ?? []);
  if (overlappingPeer) {
    statuses.push('overlapped');
    reasons.push(`slot materially overlaps ${overlappingPeer}`);
  }

  // A fragment's dimensions describe the viewport cut, not the creative, so it
  // must be reported as partially visible and never size-checked — measuring it
  // is what produced false `incorrect-size` verdicts on healthy ads.
  const fragment = isFragment(bestBounds, best?.visibleFraction ?? 0, options.viewport);
  if (fragment) {
    statuses.push('partially-visible');
    reasons.push('best sighting was cut by a viewport edge, so its size is not measurable');
  } else if (hasIncorrectAspectRatio(bestBounds, template.expectedSize)) {
    statuses.push('incorrect-size');
    reasons.push('slot aspect ratio differs materially from the design template');
  }

  if (statuses.length > 0) return { status: statuses[0]!, reasons, bestBounds };
  if (!options.pixelHealth) {
    return {
      status: 'unknown',
      reasons: ['no slot crop was available for pixel analysis'],
      bestBounds,
    };
  }

  return { status: 'rendered', reasons, bestBounds };
}

function findOverlappingPeer(
  slot: TrackedAdSlot,
  sweepIndex: number | undefined,
  bounds: Bounds,
  peers: TrackedAdSlot[],
): string | undefined {
  if (sweepIndex === undefined || area(bounds) <= 0) return undefined;

  for (const peer of peers) {
    if (peer.slotId === slot.slotId) continue;
    for (const observation of peer.observations) {
      if (observation.sweepIndex !== sweepIndex) continue;
      if (overlapFraction(bounds, observation.bounds) >= SLOT_HEALTH_THRESHOLDS.minMaterialOverlap) {
        return peer.slotId;
      }
    }
  }
  return undefined;
}

/**
 * Detect a sighting that the viewport cut off.
 *
 * The obvious test — bounds sticking out of the viewport, or visibleFraction
 * below 1 — is dead code on Android: the driver reports bounds ALREADY clipped
 * to the scroll container, so every record in the committed corpus sits inside
 * the viewport and scores visibleFraction 1, including obvious remnants. What
 * actually identifies a fragment is the element being flush against a viewport
 * edge. Both tests are kept: the geometric one still matters on platforms that
 * report unclipped layout bounds.
 */
function isFragment(
  bounds: Bounds,
  visibleFraction: number,
  viewport: { width: number; height: number },
): boolean {
  if (area(bounds) <= 0) return false;
  return visibleFraction < SLOT_HEALTH_THRESHOLDS.minFullyVisibleFraction ||
    bounds.x < 0 ||
    bounds.y < 0 ||
    bounds.x + bounds.width > viewport.width ||
    bounds.y + bounds.height > viewport.height ||
    touchesViewportEdge(bounds, viewport);
}

function hasIncorrectAspectRatio(
  bounds: Bounds,
  expectedSize: { width: number; height: number } | null,
): boolean {
  if (!expectedSize || bounds.width <= 0 || bounds.height <= 0) return false;
  const expectedRatio = expectedSize.width / expectedSize.height;
  const actualRatio = bounds.width / bounds.height;
  return Math.abs(actualRatio - expectedRatio) / expectedRatio > SLOT_HEALTH_THRESHOLDS.maxAspectRatioError;
}


