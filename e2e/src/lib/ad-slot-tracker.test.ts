import { test, expect } from '@playwright/test';
import type { AdSlotObservation } from './ad-slot.js';
import { trackAdSlots } from './ad-slot-tracker.js';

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
    slotId: 'home:panel:1',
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

  expect(trackAdSlots([first, second]).map((slot) => slot.slotId)).toEqual(['home:panel:1']);
  delete first.creativeText;
  delete second.creativeText;
  expect(trackAdSlots([first, second]).map((slot) => slot.slotId)).toEqual(['home:panel:1']);
});

test('keeps two same-template slots in one viewport separate', () => {
  const slots = trackAdSlots([
    observation({ bounds: { x: 80, y: 300, width: 560, height: 300 } }),
    observation({ bounds: { x: 80, y: 760, width: 560, height: 300 } }),
  ]);

  expect(slots.map((slot) => slot.slotId)).toEqual(['home:panel:1', 'home:panel:2']);
});

test('starts a new slot when a selector returns after a feed gap', () => {
  const slots = trackAdSlots([
    observation(),
    observation({ sweepIndex: 3, bounds: { x: 80, y: 500, width: 560, height: 300 } }),
  ]);

  expect(slots.map((slot) => slot.slotId)).toEqual(['home:panel:1', 'home:panel:2']);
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
