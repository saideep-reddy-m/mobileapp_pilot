import type { Bounds } from '@mywright/protocol';
import type { AdSlotObservation, TrackedAdSlot } from './ad-slot.js';
import { bestObservation, horizontalOverlap, overlapFraction, slug } from './sweep-geometry.js';

const MIN_HORIZONTAL_OVERLAP = 0.75;
const MAX_VERTICAL_DISPLACEMENT_PX = 1_280;
const DOWNWARD_TOLERANCE_PX = 32;
const MAX_SWEEP_DISTANCE = 2;
const DUPLICATE_OVERLAP = 0.9;

export function trackAdSlots(
  input: AdSlotObservation[],
  expectedSweepDisplacement?: number,
): TrackedAdSlot[] {
  const observations = deduplicateObservations(input);
  const slots: TrackedAdSlot[] = [];
  const ordinals = new Map<string, number>();
  let currentSweep = -1;
  let usedSlotIds = new Set<string>();

  for (const observation of observations) {
    if (observation.sweepIndex !== currentSweep) {
      currentSweep = observation.sweepIndex;
      usedSlotIds = new Set<string>();
    }

    const slot = matchingSlot(slots, observation, usedSlotIds, expectedSweepDisplacement);
    if (slot) {
      slot.observations.push(observation);
      slot.lastSweepIndex = observation.sweepIndex;
      applyBestProperties(slot);
      usedSlotIds.add(slot.slotId);
      continue;
    }

    const ordinalKey = structuralKey(observation);
    const encounterOrdinal = (ordinals.get(ordinalKey) ?? 0) + 1;
    ordinals.set(ordinalKey, encounterOrdinal);
    const slotId = `${ordinalKey}:${encounterOrdinal}`;
    slots.push({
      slotId,
      page: observation.page,
      logicalName: observation.logicalName,
      template: observation.template,
      structuralIdentifier: observation.structuralIdentifier,
      horizontalBand: observation.horizontalBand,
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

function matchingSlot(
  slots: TrackedAdSlot[],
  observation: AdSlotObservation,
  usedSlotIds: Set<string>,
  expectedSweepDisplacement?: number,
): TrackedAdSlot | undefined {
  return slots
    .filter((slot) =>
      !usedSlotIds.has(slot.slotId) &&
      observation.sweepIndex > slot.lastSweepIndex &&
      observation.sweepIndex - slot.lastSweepIndex <= MAX_SWEEP_DISTANCE &&
      slot.page === observation.page &&
      slot.structuralIdentifier === observation.structuralIdentifier &&
      slot.horizontalBand === observation.horizontalBand)
    .map((slot) => ({
      slot,
      displacement: displacementFromLast(slot, observation),
      sweepDistance: observation.sweepIndex - slot.lastSweepIndex,
    }))
    .filter(({ slot, displacement, sweepDistance }) =>
      displacement >= -DOWNWARD_TOLERANCE_PX &&
      displacement <= MAX_VERTICAL_DISPLACEMENT_PX * sweepDistance &&
      !hasStationaryTemplateConflict(slot, observation, displacement) &&
      horizontalOverlap(lastBounds(slot), observation.bounds) >= MIN_HORIZONTAL_OVERLAP)
    .sort((left, right) =>
      continuityRank(left.displacement) - continuityRank(right.displacement) ||
      left.sweepDistance - right.sweepDistance ||
      expectedDisplacementDelta(left, expectedSweepDisplacement) -
        expectedDisplacementDelta(right, expectedSweepDisplacement) ||
      Math.abs(left.displacement) - Math.abs(right.displacement))[0]?.slot;
}

function expectedDisplacementDelta(
  candidate: { displacement: number; sweepDistance: number },
  expectedSweepDisplacement?: number,
): number {
  if (expectedSweepDisplacement === undefined) return 0;
  return Math.abs(candidate.displacement - expectedSweepDisplacement * candidate.sweepDistance);
}

function hasStationaryTemplateConflict(
  slot: TrackedAdSlot,
  observation: AdSlotObservation,
  displacement: number,
): boolean {
  const previous = slot.observations[slot.observations.length - 1];
  return Math.abs(displacement) <= DOWNWARD_TOLERANCE_PX &&
    previous?.classification === 'measured' &&
    observation.classification === 'measured' &&
    previous.template !== observation.template;
}

function deduplicateObservations(input: AdSlotObservation[]): AdSlotObservation[] {
  const deduplicated: AdSlotObservation[] = [];
  for (const observation of [...input].sort(compareObservations)) {
    const duplicateIndex = deduplicated.findIndex((existing) =>
      existing.sweepIndex === observation.sweepIndex &&
      structuralKey(existing) === structuralKey(observation) &&
      overlapFraction(existing.bounds, observation.bounds) >= DUPLICATE_OVERLAP);
    if (duplicateIndex === -1) {
      deduplicated.push(observation);
      continue;
    }

    deduplicated[duplicateIndex] = bestObservation([
      deduplicated[duplicateIndex]!,
      observation,
    ])!;
  }
  return deduplicated.sort(compareObservations);
}

function applyBestProperties(slot: TrackedAdSlot): void {
  const best = bestObservation(slot.observations);
  if (!best) return;
  slot.logicalName = best.logicalName;
  slot.template = best.template;
}

function structuralKey(observation: AdSlotObservation): string {
  return `${observation.page}:${slug(observation.structuralIdentifier)}:band-${observation.horizontalBand}`;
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
