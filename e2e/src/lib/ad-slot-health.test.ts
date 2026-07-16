import { test, expect } from '@playwright/test';
import type { AdSlotObservation, AdSlotTemplate, TrackedAdSlot } from './ad-slot.js';
import { evaluateAdSlotHealth } from './ad-slot-health.js';

const template: AdSlotTemplate = {
  page: 'home',
  logicalName: 'panel',
  referenceInstance: 1,
  template: 'panel_300x250',
  expectedSize: { width: 300, height: 250 },
  structuralSelectors: ['ad-panel'],
  disclosureSelectors: ['sponsored-label'],
  disclosureRequired: true,
  expectedAnalytics: { impression: 'ad_impression', click: 'ad_click' },
  provenance: 'test fixture',
};

function observation(overrides: Partial<AdSlotObservation> = {}): AdSlotObservation {
  return {
    page: 'home',
    logicalName: 'panel',
    template: 'panel_300x250',
    classification: 'measured',
    structuralIdentifier: 'ad-panel',
    horizontalBand: 5,
    fragment: false,
    sweepIndex: 1,
    bounds: { x: 20, y: 100, width: 300, height: 250 },
    visibleFraction: 1,
    disclosurePresent: true,
    evidence: ['ad-panel'],
    ...overrides,
  };
}

function slot(overrides: Partial<TrackedAdSlot> = {}): TrackedAdSlot {
  return {
    slotId: 'home:panel:1',
    page: 'home',
    logicalName: 'panel',
    template: 'panel_300x250',
    structuralIdentifier: 'ad-panel',
    horizontalBand: 5,
    encounterOrdinal: 1,
    firstSweepIndex: 1,
    lastSweepIndex: 1,
    observations: [observation()],
    health: 'unknown',
    healthReasons: [],
    analytics: {
      impression: { event: 'ad_impression', status: 'not-observable' },
      click: { event: 'ad_click', status: 'not-observable' },
    },
    ...overrides,
  };
}

const viewport = { width: 360, height: 800 };

test('marks a varied, correctly sized slot as rendered', () => {
  const result = evaluateAdSlotHealth(slot(), template, {
    viewport,
    pixelHealth: { blank: false, maxChannelStdDev: 42, alphaCoverage: 1 },
  });

  expect(result).toMatchObject({ status: 'rendered', reasons: [], bestBounds: { width: 300, height: 250 } });
});

test('marks a solid slot crop as blank', () => {
  const result = evaluateAdSlotHealth(slot(), template, {
    viewport,
    pixelHealth: { blank: true, maxChannelStdDev: 0, alphaCoverage: 1 },
  });

  expect(result.status).toBe('blank');
  expect(result.reasons).toContain('slot crop has insufficient pixel variation');
});

test('reports a slot with only edge fragments as partially visible', () => {
  const fragment = observation({
    bounds: { x: 20, y: 700, width: 300, height: 100 },
    visibleFraction: 1,
    fragment: true,
  });
  const result = evaluateAdSlotHealth(slot({ observations: [fragment] }), template, {
    viewport,
    pixelHealth: { blank: false, maxChannelStdDev: 42, alphaCoverage: 1 },
  });

  expect(result.status).toBe('partially-visible');
  expect(result.reasons).toContain('only viewport-edge fragments were observed');
});

test('prefers a full observation over a larger edge fragment', () => {
  const fragment = observation({
    sweepIndex: 1,
    bounds: { x: 0, y: 0, width: 360, height: 300 },
    visibleFraction: 1,
    fragment: true,
  });
  const full = observation({
    sweepIndex: 2,
    bounds: { x: 20, y: 100, width: 300, height: 250 },
    visibleFraction: 0.8,
  });
  const result = evaluateAdSlotHealth(slot({ observations: [fragment, full] }), template, {
    viewport,
    pixelHealth: { blank: false, maxChannelStdDev: 42, alphaCoverage: 1 },
  });

  expect(result).toMatchObject({
    status: 'rendered',
    bestBounds: full.bounds,
  });
});

test('flags material overlap with another slot in the same sweep', () => {
  const peer = slot({
    slotId: 'home:panel:2',
    encounterOrdinal: 2,
    observations: [observation({ bounds: { x: 40, y: 120, width: 300, height: 250 } })],
  });
  const result = evaluateAdSlotHealth(slot(), template, {
    viewport,
    peerSlots: [peer],
    pixelHealth: { blank: false, maxChannelStdDev: 42, alphaCoverage: 1 },
  });

  expect(result.status).toBe('overlapped');
  expect(result.reasons[0]).toContain('home:panel:2');
});

test('flags a material aspect-ratio mismatch without comparing raw design pixels', () => {
  const wrongRatio = observation({ bounds: { x: 20, y: 100, width: 300, height: 100 } });
  const result = evaluateAdSlotHealth(slot({ observations: [wrongRatio] }), template, {
    viewport,
    pixelHealth: { blank: false, maxChannelStdDev: 42, alphaCoverage: 1 },
  });

  expect(result.status).toBe('incorrect-size');
  expect(result.reasons[0]).toContain('aspect ratio');
});

test('reports loading before other health defects', () => {
  const result = evaluateAdSlotHealth(slot(), template, {
    viewport,
    loadingDetected: true,
    pixelHealth: { blank: true, maxChannelStdDev: 0, alphaCoverage: 1 },
  });

  expect(result.status).toBe('loading');
  expect(result.reasons).toContain('loading UI was present when the slot was observed');
});

test('does not claim rendered without pixel evidence', () => {
  const result = evaluateAdSlotHealth(slot(), template, { viewport });

  expect(result.status).toBe('unknown');
  expect(result.reasons).toContain('no slot crop was available for pixel analysis');
});
