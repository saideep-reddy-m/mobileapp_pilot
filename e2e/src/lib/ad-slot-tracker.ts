import type { Bounds } from '@mywright/protocol';
import type { AdSlotObservation, TrackedAdSlot } from './ad-slot.js';

const MIN_HORIZONTAL_OVERLAP = 0.75;
const MAX_VERTICAL_DISPLACEMENT_PX = 1_280;
const DOWNWARD_TOLERANCE_PX = 32;

export function trackAdSlots(input: AdSlotObservation[]): TrackedAdSlot[] {
  const observations = [...input].sort(compareObservations);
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

function matchingSlot(
  slots: TrackedAdSlot[],
  observation: AdSlotObservation,
  usedSlotIds: Set<string>,
): TrackedAdSlot | undefined {
  return slots
    .filter((slot) =>
      !usedSlotIds.has(slot.slotId) &&
      slot.lastSweepIndex === observation.sweepIndex - 1 &&
      slot.page === observation.page &&
      slot.logicalName === observation.logicalName &&
      slot.template === observation.template &&
      slot.structuralIdentifier === observation.structuralIdentifier)
    .map((slot) => ({
      slot,
      displacement: displacementFromLast(slot, observation),
    }))
    .filter(({ slot, displacement }) =>
      displacement >= -DOWNWARD_TOLERANCE_PX &&
      displacement <= MAX_VERTICAL_DISPLACEMENT_PX &&
      horizontalOverlap(lastBounds(slot), observation.bounds) >= MIN_HORIZONTAL_OVERLAP)
    .sort((left, right) =>
      continuityRank(left.displacement) - continuityRank(right.displacement) ||
      Math.abs(left.displacement) - Math.abs(right.displacement))[0]?.slot;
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

function horizontalOverlap(left: Bounds, right: Bounds): number {
  const overlap = Math.max(0, Math.min(left.x + left.width, right.x + right.width) - Math.max(left.x, right.x));
  return overlap / Math.max(1, Math.min(left.width, right.width));
}

function compareObservations(left: AdSlotObservation, right: AdSlotObservation): number {
  return left.sweepIndex - right.sweepIndex ||
    left.bounds.y - right.bounds.y ||
    left.bounds.x - right.bounds.x ||
    left.logicalName.localeCompare(right.logicalName) ||
    left.structuralIdentifier.localeCompare(right.structuralIdentifier);
}
