import type { Bounds } from '@mywright/protocol';
import { bestObservation, horizontalOverlap } from './sweep-geometry.js';
import type { AdFormat } from './ad-placement.js';
import type { AdSlotObservation, TrackedAdSlot } from './ad-slot.js';

const MIN_HORIZONTAL_OVERLAP = 0.75;
const MAX_VERTICAL_DISPLACEMENT_PX = 1_280;
const DOWNWARD_TOLERANCE_PX = 32;

/**
 * How many sweeps a slot may go unobserved and still be recognised as the same
 * physical slot. Requiring strictly consecutive sweeps meant one dropped dump
 * (hydration flicker, list recycling, a rotating creative swapping out) minted
 * a second slot with the next ordinal — which then bound to the wrong catalog
 * reference instance and reported the re-encounter as a different ad.
 */
const MAX_SWEEP_GAP = 2;

export function trackAdSlots(input: AdSlotObservation[]): TrackedAdSlot[] {
  const observations = dedupeWithinSweep([...input].sort(compareObservations));
  const slots: TrackedAdSlot[] = [];
  const ordinals = new Map<string, number>();
  let currentSweep = -1;
  let usedSlotIds = new Set<string>();

  for (const observation of observations) {
    if (observation.sweepIndex !== currentSweep) {
      currentSweep = observation.sweepIndex;
      usedSlotIds = new Set<string>();
    }

    const slot = matchingSlot(slots, observation, usedSlotIds);
    if (slot) {
      slot.observations.push(observation);
      slot.lastSweepIndex = observation.sweepIndex;
      slot.template = representativeTemplate(slot.observations);
      usedSlotIds.add(slot.slotId);
      continue;
    }

    const ordinalKey = `${observation.page}:${observation.logicalName}`;
    const encounterOrdinal = (ordinals.get(ordinalKey) ?? 0) + 1;
    ordinals.set(ordinalKey, encounterOrdinal);
    const slotId = `${ordinalKey}:${encounterOrdinal}`;
    slots.push({
      slotId,
      page: observation.page,
      logicalName: observation.logicalName,
      template: observation.template,
      structuralIdentifier: observation.structuralIdentifier,
      encounterOrdinal,
      firstSweepIndex: observation.sweepIndex,
      lastSweepIndex: observation.sweepIndex,
      observations: [observation],
      health: 'unknown',
      healthReasons: [],
      analytics: {
        impression: { event: 'ad_impression', status: 'not-observable' },
        click: { event: 'ad_click', status: 'not-observable' },
      },
    });
    usedSlotIds.add(slotId);
  }

  return slots;
}

/**
 * Collapse duplicate sightings of one element inside a single sweep.
 *
 * A rotating carousel can expose the outgoing and incoming creative under the
 * same identifier at the same coordinates, and nested ad nodes report both the
 * container and its child. Left alone each becomes its own slot — and because
 * they sit on top of each other, the health check then flags both as
 * `overlapped` even though rendering is fine.
 */
function dedupeWithinSweep(observations: AdSlotObservation[]): AdSlotObservation[] {
  const kept: AdSlotObservation[] = [];

  for (const observation of observations) {
    const duplicate = kept.find((other) =>
      other.sweepIndex === observation.sweepIndex &&
      other.structuralIdentifier === observation.structuralIdentifier &&
      other.logicalName === observation.logicalName &&
      horizontalOverlap(other.bounds, observation.bounds) >= MIN_HORIZONTAL_OVERLAP &&
      verticallyCoincident(other.bounds, observation.bounds));
    if (!duplicate) {
      kept.push(observation);
      continue;
    }
    // Keep whichever sighting shows more of the element.
    if (observation.visibleFraction > duplicate.visibleFraction) {
      kept[kept.indexOf(duplicate)] = observation;
    }
  }

  return kept;
}

function verticallyCoincident(left: Bounds, right: Bounds): boolean {
  const overlap = Math.max(0, Math.min(left.y + left.height, right.y + right.height) - Math.max(left.y, right.y));
  return overlap / Math.max(1, Math.min(left.height, right.height)) >= 0.75;
}

/**
 * Slot identity is the structural identifier plus where the element sits
 * horizontally — deliberately NOT the template.
 *
 * Template used to be part of the match key, but template is derived from
 * measured size, and a scroll-clipped sighting measures differently every
 * sweep. The corpus shows one AdBanner classified panel → marquee → leaderboard
 * across sweeps 6-8, which split one physical banner into three phantom slots.
 * Identity has to come from what the app says the element IS, not from how big
 * it looked in one viewport; the template is recomputed as a property below.
 */
function matchingSlot(
  slots: TrackedAdSlot[],
  observation: AdSlotObservation,
  usedSlotIds: Set<string>,
): TrackedAdSlot | undefined {
  return slots
    .filter((slot) =>
      !usedSlotIds.has(slot.slotId) &&
      observation.sweepIndex - slot.lastSweepIndex >= 1 &&
      observation.sweepIndex - slot.lastSweepIndex <= MAX_SWEEP_GAP &&
      slot.page === observation.page &&
      slot.logicalName === observation.logicalName &&
      slot.structuralIdentifier === observation.structuralIdentifier)
    .map((slot) => ({
      slot,
      displacement: displacementFromLast(slot, observation),
    }))
    .filter(({ slot, displacement }) =>
      displacement >= -DOWNWARD_TOLERANCE_PX &&
      displacement <= MAX_VERTICAL_DISPLACEMENT_PX * MAX_SWEEP_GAP &&
      horizontalOverlap(lastBounds(slot), observation.bounds) >= MIN_HORIZONTAL_OVERLAP)
    .sort((left, right) =>
      continuityRank(left.displacement) - continuityRank(right.displacement) ||
      Math.abs(left.displacement) - Math.abs(right.displacement))[0]?.slot;
}

/**
 * The slot's template is a property of the best sighting we have, not of
 * whichever sighting happened to arrive first. Fragments and unknown-density
 * runs report `unclassified`, so prefer any sighting that actually measured a
 * format before falling back.
 */
function representativeTemplate(observations: readonly AdSlotObservation[]): AdFormat {
  const measured = observations.filter((observation) =>
    observation.template !== 'unclassified' && observation.template !== 'unknown');
  const best = bestObservation(measured.length > 0 ? measured : observations);
  return best?.template ?? 'unclassified';
}

function continuityRank(displacement: number): number {
  return displacement > DOWNWARD_TOLERANCE_PX ? 0 : 1;
}

function displacementFromLast(slot: TrackedAdSlot, observation: AdSlotObservation): number {
  return lastBounds(slot).y - observation.bounds.y;
}

function lastBounds(slot: TrackedAdSlot): Bounds {
  return slot.observations[slot.observations.length - 1]!.bounds;
}

function compareObservations(left: AdSlotObservation, right: AdSlotObservation): number {
  return left.sweepIndex - right.sweepIndex ||
    left.bounds.y - right.bounds.y ||
    left.bounds.x - right.bounds.x ||
    left.logicalName.localeCompare(right.logicalName) ||
    left.structuralIdentifier.localeCompare(right.structuralIdentifier);
}
