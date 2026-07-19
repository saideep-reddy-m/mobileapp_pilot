import type { Bounds } from '@mywright/protocol';
import type { AdSlotObservation, SlotIdentityTier, TrackedAdSlot } from './ad-slot.js';
import { bestObservation, horizontalOverlap, overlapFraction, slug } from './sweep-geometry.js';

const MIN_HORIZONTAL_OVERLAP = 0.75;
const MAX_VERTICAL_DISPLACEMENT_PX = 1_280;
const EXPECTED_SWIPE_DISPLACEMENT_TOLERANCE = 1.25;
const DOWNWARD_TOLERANCE_PX = 32;
const MAX_SWEEP_DISTANCE = 2;
const DUPLICATE_OVERLAP = 0.9;

export function trackAdSlots(
  input: AdSlotObservation[],
  expectedSweepDisplacement?: number,
): TrackedAdSlot[] {
  const observations = deduplicateObservations(input);
  const completeObservations = observations.filter((observation) => !observation.fragment);
  const fragments = observations.filter((observation) => observation.fragment);
  const slots: TrackedAdSlot[] = [];
  const ordinals = new Map<string, number>();
  let currentSweep = -1;
  let usedSlotIds = new Set<string>();

  for (const observation of completeObservations) {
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

    const identity = observationIdentity(observation);
    const ordinalKey = structuralKey(observation);
    const encounterOrdinal = identity.tier === 'structural'
      ? (ordinals.get(ordinalKey) ?? 0) + 1
      : 1;
    if (identity.tier === 'structural') ordinals.set(ordinalKey, encounterOrdinal);
    const slotId = identity.tier === 'structural'
      ? `${ordinalKey}:${encounterOrdinal}`
      : `${observation.page}:${identity.tier}:${encodeURIComponent(identity.key)}`;
    slots.push({
      slotId,
      page: observation.page,
      logicalName: observation.logicalName,
      template: observation.template,
      structuralIdentifier: observation.structuralIdentifier,
      identityTier: identity.tier,
      identityKey: identity.key,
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

  attachFragments(slots, fragments, expectedSweepDisplacement);
  return slots;
}

function attachFragments(
  slots: TrackedAdSlot[],
  fragments: AdSlotObservation[],
  expectedSweepDisplacement?: number,
): void {
  for (const fragment of fragments) {
    const identity = observationIdentity(fragment);
    const candidates = slots
      .filter((slot) => slot.page === fragment.page)
      .filter((slot) => identity.tier === 'structural'
        ? slot.identityTier === 'structural' &&
          slot.structuralIdentifier === fragment.structuralIdentifier &&
          slot.horizontalBand === fragment.horizontalBand &&
          fragmentMatchesStructuralSlot(slot, fragment, expectedSweepDisplacement)
        : slot.identityTier === identity.tier && slot.identityKey === identity.key)
      .filter((slot) => {
        const sameSweepComplete = slot.observations.filter((observation) =>
          !observation.fragment && observation.sweepIndex === fragment.sweepIndex);
        return sameSweepComplete.length === 0 || sameSweepComplete.some((observation) =>
          overlapFraction(observation.bounds, fragment.bounds) >= DUPLICATE_OVERLAP);
      })
      .map((slot) => ({
        slot,
        sweepDistance: nearestSweepDistance(slot, fragment),
        displacementDelta: fragmentDisplacementDelta(slot, fragment, expectedSweepDisplacement),
      }))
      .sort((left, right) =>
        left.displacementDelta - right.displacementDelta ||
        left.sweepDistance - right.sweepDistance);
    const match = candidates[0]?.slot;
    if (!match) continue;
    match.observations.push(fragment);
    match.observations.sort(compareObservations);
    match.firstSweepIndex = Math.min(match.firstSweepIndex, fragment.sweepIndex);
    match.lastSweepIndex = Math.max(match.lastSweepIndex, fragment.sweepIndex);
    applyBestProperties(match);
  }
}

function nearestSweepDistance(slot: TrackedAdSlot, observation: AdSlotObservation): number {
  return Math.min(...slot.observations.filter((candidate) => !candidate.fragment).map((candidate) =>
    Math.abs(candidate.sweepIndex - observation.sweepIndex)));
}

function fragmentMatchesStructuralSlot(
  slot: TrackedAdSlot,
  fragment: AdSlotObservation,
  expectedSweepDisplacement?: number,
): boolean {
  return slot.observations.filter((candidate) => !candidate.fragment).some((candidate) => {
    const sweepDistance = Math.abs(candidate.sweepIndex - fragment.sweepIndex);
    if (sweepDistance > MAX_SWEEP_DISTANCE) return false;
    if (sweepDistance === 0) {
      return overlapFraction(candidate.bounds, fragment.bounds) >= DUPLICATE_OVERLAP;
    }
    const displacement = fragment.sweepIndex < candidate.sweepIndex
      ? fragment.bounds.y - candidate.bounds.y
      : candidate.bounds.y - fragment.bounds.y;
    return displacement >= -DOWNWARD_TOLERANCE_PX &&
      displacement <= maxVerticalDisplacement(sweepDistance, expectedSweepDisplacement) &&
      horizontalOverlap(candidate.bounds, fragment.bounds) >= MIN_HORIZONTAL_OVERLAP;
  });
}

function fragmentDisplacementDelta(
  slot: TrackedAdSlot,
  fragment: AdSlotObservation,
  expectedSweepDisplacement?: number,
): number {
  const nearest = slot.observations.filter((candidate) => !candidate.fragment).sort((left, right) =>
    Math.abs(left.sweepIndex - fragment.sweepIndex) -
    Math.abs(right.sweepIndex - fragment.sweepIndex))[0]!;
  if (expectedSweepDisplacement === undefined) {
    return Math.abs(nearest.bounds.y - fragment.bounds.y);
  }
  const sweepDistance = Math.abs(nearest.sweepIndex - fragment.sweepIndex);
  return Math.abs(
    Math.abs(nearest.bounds.y - fragment.bounds.y) - expectedSweepDisplacement * sweepDistance,
  );
}

function matchingSlot(
  slots: TrackedAdSlot[],
  observation: AdSlotObservation,
  usedSlotIds: Set<string>,
  expectedSweepDisplacement?: number,
): TrackedAdSlot | undefined {
  const identity = observationIdentity(observation);
  if (identity.tier !== 'structural') {
    return slots.find((slot) =>
      !usedSlotIds.has(slot.slotId) &&
      observation.sweepIndex > slot.lastSweepIndex &&
      slot.page === observation.page &&
      slot.identityTier === identity.tier &&
      slot.identityKey === identity.key);
  }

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
      displacement <= maxVerticalDisplacement(sweepDistance, expectedSweepDisplacement) &&
      !hasMeasuredTemplateConflict(slot, observation) &&
      horizontalOverlap(lastBounds(slot), observation.bounds) >= MIN_HORIZONTAL_OVERLAP)
    .sort((left, right) =>
      continuityRank(left.displacement) - continuityRank(right.displacement) ||
      left.sweepDistance - right.sweepDistance ||
      expectedDisplacementDelta(left, expectedSweepDisplacement) -
        expectedDisplacementDelta(right, expectedSweepDisplacement) ||
      Math.abs(left.displacement) - Math.abs(right.displacement))[0]?.slot;
}

function maxVerticalDisplacement(
  sweepDistance: number,
  expectedSweepDisplacement?: number,
): number {
  const fixedCeiling = MAX_VERTICAL_DISPLACEMENT_PX * sweepDistance;
  if (expectedSweepDisplacement === undefined) return fixedCeiling;
  return Math.max(
    fixedCeiling,
    expectedSweepDisplacement * sweepDistance * EXPECTED_SWIPE_DISPLACEMENT_TOLERANCE,
  );
}

function expectedDisplacementDelta(
  candidate: { displacement: number; sweepDistance: number },
  expectedSweepDisplacement?: number,
): number {
  if (expectedSweepDisplacement === undefined) return 0;
  return Math.abs(candidate.displacement - expectedSweepDisplacement * candidate.sweepDistance);
}

function hasMeasuredTemplateConflict(
  slot: TrackedAdSlot,
  observation: AdSlotObservation,
): boolean {
  const previous = slot.observations[slot.observations.length - 1];
  return previous?.classification === 'measured' &&
    observation.classification === 'measured' &&
    previous.template !== observation.template;
}

function deduplicateObservations(input: AdSlotObservation[]): AdSlotObservation[] {
  const deduplicated: AdSlotObservation[] = [];
  for (const observation of [...input].sort(compareObservations)) {
    const duplicateIndex = deduplicated.findIndex((existing) =>
      existing.sweepIndex === observation.sweepIndex &&
      sameObservationIdentity(existing, observation) &&
      (observationIdentity(observation).tier !== 'structural' ||
        overlapFraction(existing.bounds, observation.bounds) >= DUPLICATE_OVERLAP));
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

function observationIdentity(
  observation: AdSlotObservation,
): { tier: SlotIdentityTier; key: string } {
  return {
    tier: observation.identityTier ?? 'structural',
    key: observation.identityKey ?? observation.structuralIdentifier,
  };
}

function sameObservationIdentity(
  left: AdSlotObservation,
  right: AdSlotObservation,
): boolean {
  const leftIdentity = observationIdentity(left);
  const rightIdentity = observationIdentity(right);
  if (left.page !== right.page || leftIdentity.tier !== rightIdentity.tier) return false;
  if (leftIdentity.tier === 'structural') return structuralKey(left) === structuralKey(right);
  return leftIdentity.key === rightIdentity.key;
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
