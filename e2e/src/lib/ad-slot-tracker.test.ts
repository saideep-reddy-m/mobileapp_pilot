import { test, expect } from '@playwright/test';
import type { AdSlotObservation } from './ad-slot.js';
import { trackAdSlots } from './ad-slot-tracker.js';

type IdentityObservation = AdSlotObservation & {
  identityTier?: 'indexed' | 'named' | 'structural'
  identityKey?: string
};

const runtimeSlotId = (ordinal: number) =>
  `home:generic-custom-adbanner-component-testid:band-5:${ordinal}`;

function observation(overrides: Partial<IdentityObservation> = {}): AdSlotObservation {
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

test('tracks explicit indexed IDs without geometry or sweep-gap matching', () => {
  const slots = trackAdSlots([
    observation({
      page: 'plp',
      structuralIdentifier: 'PromoPLPProductListItem-TestID-0',
      identityTier: 'indexed',
      identityKey: 'PromoPLPProductListItem-TestID-0',
      horizontalBand: 2,
      bounds: { x: 20, y: 1_900, width: 500, height: 300 },
    }),
    observation({
      page: 'plp',
      structuralIdentifier: 'PromoPLPProductListItem-TestID-1',
      identityTier: 'indexed',
      identityKey: 'PromoPLPProductListItem-TestID-1',
      horizontalBand: 7,
      bounds: { x: 560, y: 1_900, width: 500, height: 300 },
    }),
    observation({
      page: 'plp',
      structuralIdentifier: 'PromoPLPProductListItem-TestID-0',
      identityTier: 'indexed',
      identityKey: 'PromoPLPProductListItem-TestID-0',
      horizontalBand: 8,
      sweepIndex: 4,
      bounds: { x: 580, y: 200, width: 500, height: 300 },
    }),
  ]);

  expect(slots.map((slot) => ({ slotId: slot.slotId, sweeps: slot.observations.map((item) => item.sweepIndex) })))
    .toEqual([
      { slotId: 'plp:indexed:PromoPLPProductListItem-TestID-0', sweeps: [0, 4] },
      { slotId: 'plp:indexed:PromoPLPProductListItem-TestID-1', sweeps: [0] },
    ]);
});

test('tracks a named singleton slot without geometry or sweep-gap matching', () => {
  const slots = trackAdSlots([
    observation({
      page: 'pdp',
      structuralIdentifier: 'Sponsored-PDP-Trench-TestID',
      identityTier: 'named',
      identityKey: 'Sponsored-PDP-Trench-TestID',
      horizontalBand: 1,
      bounds: { x: 0, y: 2_000, width: 1_080, height: 300 },
    }),
    observation({
      page: 'pdp',
      structuralIdentifier: 'Sponsored-PDP-Trench-TestID',
      identityTier: 'named',
      identityKey: 'Sponsored-PDP-Trench-TestID',
      horizontalBand: 5,
      sweepIndex: 5,
      bounds: { x: 105, y: 500, width: 870, height: 300 },
    }),
  ]);

  expect(slots).toHaveLength(1);
  expect(slots[0]).toMatchObject({
    slotId: 'pdp:named:Sponsored-PDP-Trench-TestID',
    firstSweepIndex: 0,
    lastSweepIndex: 5,
  });
});

test('does not mint a slot from an unmatched edge fragment', () => {
  const slots = trackAdSlots([
    observation({
      logicalName: 'unclassified',
      template: 'unknown',
      classification: 'unclassified',
      fragment: true,
    }),
  ]);

  expect(slots).toEqual([]);
});

test('attaches an earlier edge fragment after a complete observation establishes the slot', () => {
  const slots = trackAdSlots([
    observation({
      logicalName: 'unclassified',
      template: 'unknown',
      classification: 'unclassified',
      fragment: true,
      bounds: { x: 80, y: 900, width: 560, height: 120 },
    }),
    observation({
      sweepIndex: 1,
      bounds: { x: 80, y: 340, width: 560, height: 300 },
    }),
  ], 640);

  expect(slots).toHaveLength(1);
  expect(slots[0]?.observations.map((item) => item.sweepIndex)).toEqual([0, 1]);
});

test('keeps collision-prone explicit identity keys as different runtime slot IDs', () => {
  const slots = trackAdSlots([
    observation({
      page: 'plp',
      structuralIdentifier: 'Promo_Item-1',
      identityTier: 'indexed',
      identityKey: 'Promo_Item-1',
    }),
    observation({
      page: 'plp',
      structuralIdentifier: 'promo-item-1',
      identityTier: 'indexed',
      identityKey: 'promo-item-1',
      bounds: { x: 80, y: 400, width: 560, height: 300 },
    }),
  ]);

  expect(slots).toHaveLength(2);
  expect(new Set(slots.map((slot) => slot.slotId)).size).toBe(2);
});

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

test('does not let edge fragments mint an ambiguous repeated slot', () => {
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

  expect(slots).toHaveLength(1);
  expect(slots[0]?.observations.map((item) => item.sweepIndex)).toEqual([0, 1]);
});

test('matches a Pixel continuation beyond the emulator displacement ceiling', () => {
  const slots = trackAdSlots([
    observation({
      logicalName: 'unclassified',
      template: 'unknown',
      classification: 'unclassified',
      fragment: true,
      sweepIndex: 5,
      bounds: { x: 105, y: 1834, width: 870, height: 374 },
    }),
    observation({
      logicalName: 'unclassified',
      template: 'unknown',
      classification: 'unclassified',
      fragment: true,
      sweepIndex: 6,
      bounds: { x: 105, y: 499, width: 870, height: 577 },
    }),
    observation({
      sweepIndex: 6,
      bounds: { x: 105, y: 1223, width: 870, height: 757 },
    }),
    observation({
      logicalName: 'unclassified',
      template: 'unknown',
      classification: 'unclassified',
      fragment: true,
      sweepIndex: 7,
      bounds: { x: 105, y: 2028, width: 870, height: 180 },
    }),
    observation({
      logicalName: 'leaderboard',
      template: 'leaderboard_320x100',
      sweepIndex: 8,
      bounds: { x: 105, y: 545, width: 870, height: 304 },
    }),
  ], 1370);

  expect(slots).toHaveLength(2);
  expect(slots.map((slot) => ({
    logicalName: slot.logicalName,
    template: slot.template,
    sweeps: slot.observations.map((observation) => observation.sweepIndex),
  }))).toEqual([
    { logicalName: 'panel', template: 'panel_300x250', sweeps: [5, 6] },
    { logicalName: 'leaderboard', template: 'leaderboard_320x100', sweeps: [7, 8] },
  ]);
});

test('matches a structural fragment by displacement before sweep proximity', () => {
  const slots = trackAdSlots([
    observation({
      logicalName: 'leaderboard',
      template: 'leaderboard_320x100',
      bounds: { x: 80, y: 900, width: 560, height: 175 },
    }),
    observation({
      sweepIndex: 1,
      logicalName: 'panel',
      template: 'panel_300x250',
      bounds: { x: 80, y: 100, width: 560, height: 467 },
    }),
    observation({
      sweepIndex: 2,
      logicalName: 'unclassified',
      template: 'unknown',
      classification: 'unclassified',
      fragment: true,
      bounds: { x: 80, y: 100, width: 560, height: 120 },
    }),
  ], 400);

  expect(slots.map((slot) => ({
    template: slot.template,
    sweeps: slot.observations.map((item) => item.sweepIndex),
  }))).toEqual([
    { template: 'leaderboard_320x100', sweeps: [0, 2] },
    { template: 'panel_300x250', sweeps: [1] },
  ]);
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
