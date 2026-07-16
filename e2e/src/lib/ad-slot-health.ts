import type { Bounds } from '@mywright/protocol';
import type { ImageHealth } from '@mywright/core';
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
  const bestObservation = [...slot.observations].sort((left, right) =>
    right.visibleFraction - left.visibleFraction ||
    area(right.bounds) - area(left.bounds))[0];
  const bestBounds = bestObservation?.bounds ?? { x: 0, y: 0, width: 0, height: 0 };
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

  const overlappingPeer = findOverlappingPeer(slot, bestObservation?.sweepIndex, bestBounds, options.peerSlots ?? []);
  if (overlappingPeer) {
    statuses.push('overlapped');
    reasons.push(`slot materially overlaps ${overlappingPeer}`);
  }

  if (isClipped(bestBounds, bestObservation?.visibleFraction ?? 0, options.viewport)) {
    statuses.push('clipped');
    reasons.push('slot bounds extend outside the viewport');
  }

  if (hasIncorrectAspectRatio(bestBounds, template.expectedSize)) {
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

function isClipped(
  bounds: Bounds,
  visibleFraction: number,
  viewport: { width: number; height: number },
): boolean {
  return visibleFraction < SLOT_HEALTH_THRESHOLDS.minFullyVisibleFraction ||
    bounds.x < 0 ||
    bounds.y < 0 ||
    bounds.x + bounds.width > viewport.width ||
    bounds.y + bounds.height > viewport.height;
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

function overlapFraction(left: Bounds, right: Bounds): number {
  const width = Math.max(0, Math.min(left.x + left.width, right.x + right.width) - Math.max(left.x, right.x));
  const height = Math.max(0, Math.min(left.y + left.height, right.y + right.height) - Math.max(left.y, right.y));
  return width * height / Math.max(1, Math.min(area(left), area(right)));
}

function area(bounds: Bounds): number {
  return Math.max(0, bounds.width) * Math.max(0, bounds.height);
}
