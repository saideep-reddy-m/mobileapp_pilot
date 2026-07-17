import { test, expect } from '@playwright/test';
import type { AdSlotObservation } from './ad-slot.js';
import { trackAdSlots } from './ad-slot-tracker.js';

const runtimeSlotId = (ordinal: number) =>
  `home:generic-custom-adbanner-component-testid:band-5:${ordinal}`;

function observation(overrides: Partial<AdSlotObservation> = {}): AdSlotObservation {
  return {
    page: 'home',
    logicalName: 'panel',
    template: 'panel_300x250',
    classification: 'measured',
    structuralIdentifier: 'Generic-Custom-AdBanner-Component-TestID',
    horizontalBand: 5,
    fragment: false,
    sweepIndex: 0,
    bounds: { x: 80, y: 900, width: 560, height: 300 },
    visibleFraction: 0.8,
    disclosurePresent: true,
    evidence: ['ad-identifier', 'sponsored-label'],
    ...overrides,
  };
}

test('merges clipped observations of one slot across adjacent viewports', () => {
  const slots = trackAdSlots([
    observation(),
    observation({
      sweepIndex: 1,
      bounds: { x: 80, y: 340, width: 560, height: 420 },
      visibleFraction: 1,
    }),
  ]);

  expect(slots).toHaveLength(1);
  expect(slots[0]).toMatchObject({
    slotId: runtimeSlotId(1),
    horizontalBand: 5,
    firstSweepIndex: 0,
    lastSweepIndex: 1,
  });
  expect(slots[0]?.observations).toHaveLength(2);
});

test('creative metadata cannot change tracked slot identity', () => {
  const first = observation() as AdSlotObservation & { creativeText?: string };
  const second = observation({ sweepIndex: 1, bounds: { x: 80, y: 340, width: 560, height: 300 } }) as
    AdSlotObservation & { creativeText?: string };
  first.creativeText = 'Campaign A';
  second.creativeText = 'Campaign B';

  expect(trackAdSlots([first, second]).map((slot) => slot.slotId)).toEqual([runtimeSlotId(1)]);
  delete first.creativeText;
  delete second.creativeText;
  expect(trackAdSlots([first, second]).map((slot) => slot.slotId)).toEqual([runtimeSlotId(1)]);
});

test('keeps two same-template slots in one viewport separate', () => {
  const slots = trackAdSlots([
    observation({ bounds: { x: 80, y: 300, width: 560, height: 300 } }),
    observation({ bounds: { x: 80, y: 760, width: 560, height: 300 } }),
  ]);

  expect(slots.map((slot) => slot.slotId)).toEqual([runtimeSlotId(1), runtimeSlotId(2)]);
});

test('matches an ambiguous repeated selector by expected swipe displacement', () => {
  const slots = trackAdSlots([
    observation({ bounds: { x: 80, y: 375, width: 560, height: 491 } }),
    observation({
      logicalName: 'unclassified',
      template: 'unknown',
      classification: 'unclassified',
      fragment: true,
      bounds: { x: 80, y: 978, width: 560, height: 156 },
    }),
    observation({
      logicalName: 'unclassified',
      template: 'unknown',
      classification: 'unclassified',
      fragment: true,
      sweepIndex: 1,
      bounds: { x: 80, y: 336, width: 560, height: 472 },
    }),
  ], 640);

  expect(slots).toHaveLength(2);
  expect(slots[0]?.observations).toHaveLength(1);
  expect(slots[1]?.observations).toHaveLength(2);
});

test('starts a new slot when a selector returns beyond the tolerated feed gap', () => {
  const slots = trackAdSlots([
    observation(),
    observation({ sweepIndex: 3, bounds: { x: 80, y: 500, width: 560, height: 300 } }),
  ]);

  expect(slots.map((slot) => slot.slotId)).toEqual([runtimeSlotId(1), runtimeSlotId(2)]);
});

test('keeps one slot when one intermediate sweep misses the observation', () => {
  const slots = trackAdSlots([
    observation(),
    observation({ sweepIndex: 2, bounds: { x: 80, y: 340, width: 560, height: 300 } }),
  ]);

  expect(slots).toHaveLength(1);
  expect(slots[0]).toMatchObject({
    slotId: runtimeSlotId(1),
    firstSweepIndex: 0,
    lastSweepIndex: 2,
  });
});

test('template changes and fragments cannot change structural slot identity', () => {
  const slots = trackAdSlots([
    observation({
      logicalName: 'unclassified',
      template: 'unknown',
      classification: 'unclassified',
      fragment: true,
    }),
    observation({
      sweepIndex: 1,
      logicalName: 'marquee',
      template: 'marquee_320x50',
      bounds: { x: 80, y: 340, width: 560, height: 88 },
      visibleFraction: 1,
    }),
  ]);

  expect(slots).toHaveLength(1);
  expect(slots[0]).toMatchObject({
    slotId: runtimeSlotId(1),
    logicalName: 'marquee',
    template: 'marquee_320x50',
  });
  expect(slots[0]?.observations).toHaveLength(2);
});

test('deduplicates identical and nested observations in one sweep', () => {
  const slots = trackAdSlots([
    observation({ bounds: { x: 80, y: 300, width: 560, height: 300 } }),
    observation({ bounds: { x: 80, y: 300, width: 560, height: 300 } }),
    observation({ bounds: { x: 100, y: 320, width: 520, height: 260 } }),
  ]);

  expect(slots).toHaveLength(1);
  expect(slots[0]?.observations).toHaveLength(1);
  expect(slots[0]?.observations[0]?.bounds).toEqual({ x: 80, y: 300, width: 560, height: 300 });
});

test('does not merge different measured templates with zero scroll displacement', () => {
  const slots = trackAdSlots([
    observation({ bounds: { x: 80, y: 340, width: 560, height: 300 } }),
    observation({
      sweepIndex: 1,
      logicalName: 'leaderboard',
      template: 'leaderboard_320x100',
      bounds: { x: 80, y: 340, width: 560, height: 175 },
    }),
  ]);

  expect(slots).toHaveLength(2);
});

test('merges the same measured template when a terminal swipe makes no progress', () => {
  const slots = trackAdSlots([
    observation({ bounds: { x: 80, y: 340, width: 560, height: 300 } }),
    observation({ sweepIndex: 1, bounds: { x: 80, y: 340, width: 560, height: 300 } }),
  ]);

  expect(slots).toHaveLength(1);
});

test('produces stable slot ordering when observations arrive out of order', () => {
  const observations = [
    observation({ logicalName: 'leaderboard', template: 'leaderboard_320x100', sweepIndex: 2 }),
    observation({ bounds: { x: 80, y: 300, width: 560, height: 300 } }),
    observation({ bounds: { x: 80, y: 760, width: 560, height: 300 } }),
  ];

  const forward = trackAdSlots(observations).map((slot) => slot.slotId);
  const reversed = trackAdSlots([...observations].reverse()).map((slot) => slot.slotId);

  expect(reversed).toEqual(forward);
});
