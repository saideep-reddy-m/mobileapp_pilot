import { test, expect } from '@playwright/test';
import { HOME_SLOT_CATALOG } from './bestbuy-home-slot-catalog.js';
import type { AdSlotTemplate, AnalyticsStatus, TrackedAdSlot } from './ad-slot.js';
import { buildAdSlotReport } from './ad-slot-report.js';
import type { SweepEndReason, SweepResult } from './page-sweep.js';

function trackedSlot(index: number): TrackedAdSlot {
  const catalogSlot = HOME_SLOT_CATALOG[index]!;
  const ordinal = index + 1;
  return {
    slotId: `${catalogSlot.page}:${catalogSlot.structuralSelectors[0]!.toLowerCase()}:band-5:${ordinal}`,
    page: catalogSlot.page,
    logicalName: catalogSlot.logicalName,
    template: catalogSlot.template,
    structuralIdentifier: catalogSlot.structuralSelectors[0]!,
    horizontalBand: 5,
    encounterOrdinal: ordinal,
    firstSweepIndex: index + 3,
    lastSweepIndex: index + 4,
    observations: [{
      page: catalogSlot.page,
      logicalName: catalogSlot.logicalName,
      template: catalogSlot.template,
      classification: catalogSlot.expectedSize ? 'measured' : 'structural',
      structuralIdentifier: catalogSlot.structuralSelectors[0]!,
      horizontalBand: 5,
      fragment: false,
      sweepIndex: index + 3,
      bounds: catalogSlot.expectedSize
        ? { x: 20, y: 200, ...catalogSlot.expectedSize }
        : { x: 20, y: 200, width: 320, height: 420 },
      visibleFraction: 1,
      disclosurePresent: true,
      evidence: [
        `home-sweep-${index + 3}.png`,
        `home-tree-sweep-${index + 3}.json`,
        `home-slot-${index + 1}-crop.png`,
      ],
    }],
    health: 'rendered',
    healthReasons: [],
    analytics: {
      impression: { event: catalogSlot.expectedAnalytics.impression, status: 'not-observable' },
      click: { event: catalogSlot.expectedAnalytics.click, status: 'not-observable' },
    },
  };
}

function sweepResult(endReason: SweepEndReason, slots = HOME_SLOT_CATALOG.map((_, index) => trackedSlot(index))): SweepResult {
  return {
    placements: [],
    slotObservations: slots.flatMap((slot) => slot.observations),
    slots,
    rawPlacementRecords: [],
    rawPlacementRecordCount: 24,
    creativeCount: 7,
    sweepsPerformed: 41,
    endReason,
    viewportsWithAds: [3, 4, 5, 6, 7],
    firstTree: [],
    finalTree: [],
    errors: endReason === 'tree-unavailable' ? ['mobilecli dump failed'] : [],
    retryCounts: { treeRead: endReason === 'tree-unavailable' ? 3 : 0, loading: 0 },
    lastSuccessfulSweep: 40,
    acceptedSweepIndexes: Array.from({ length: 41 }, (_, index) => index),
  };
}

const metadata = {
  runId: 'bestbuy-home-slot-run-1',
  timestamp: '2026-07-15T10:00:00.000Z',
  page: 'Home',
  query: '',
  configuredMaxSweeps: 45,
  appBundleId: 'com.bestbuy.android',
  appVersion: '26.6.11',
};

test('buildAdSlotReport separates expected, observed, raw, creative, and observation counts', () => {
  const report = buildAdSlotReport(sweepResult('no-scroll-progress'), HOME_SLOT_CATALOG, metadata);

  expect(report).toMatchObject({
    schemaVersion: 2,
    runId: 'bestbuy-home-slot-run-1',
    page: 'Home',
    counts: {
      expectedSlots: 5,
      observedSlots: 5,
      rawRecords: 24,
      creatives: 7,
      observations: 5,
    },
    completion: {
      complete: true,
      reason: 'no-scroll-progress',
      missingConclusionsCertified: true,
    },
  });
  expect(report.slots).toHaveLength(5);
});

test('reports design, runtime, disclosure, analytics, and evidence for every expected slot', () => {
  const report = buildAdSlotReport(sweepResult('footer-sentinel'), HOME_SLOT_CATALOG, metadata);
  const panel = report.slots.find((slot) => slot.slotId === 'home:panel:1');

  expect(panel).toMatchObject({
    expected: true,
    observed: true,
    runtimeSlotId: 'home:generic-custom-adbanner-component-testid:band-5:2',
    referenceInstance: 1,
    logicalName: 'panel',
    template: 'panel_300x250',
    design: { expectedSize: { width: 300, height: 250 } },
    runtime: {
      bestBounds: { x: 20, y: 200, width: 300, height: 250 },
      maximumVisibleFraction: 1,
      firstSweepIndex: 4,
      lastSweepIndex: 5,
    },
    health: { status: 'rendered', reasons: [], conclusionCertified: true },
    confidence: 'measured',
    disclosure: { required: true, present: true, passed: true },
    analytics: {
      impression: { event: 'ad_impression', status: 'not-observable' },
      click: { event: 'ad_click', status: 'not-observable' },
    },
  });
  expect(panel?.evidence).toEqual([
    'home-sweep-4.png',
    'home-tree-sweep-4.json',
    'home-slot-2-crop.png',
  ]);

  const analyticsStatuses = report.slots.flatMap((slot) => [
    slot.analytics.impression.status,
    slot.analytics.click.status,
  ]);
  expect(analyticsStatuses.every((status: AnalyticsStatus) =>
    ['passed', 'failed', 'not-observable'].includes(status))).toBe(true);
});

test('reports the best full observation instead of a larger edge fragment', () => {
  const panel = trackedSlot(1);
  panel.observations = [
    {
      ...panel.observations[0]!,
      sweepIndex: 3,
      bounds: { x: 0, y: 0, width: 360, height: 300 },
      visibleFraction: 1,
      fragment: true,
      evidence: ['fragment.png'],
    },
    {
      ...panel.observations[0]!,
      sweepIndex: 4,
      bounds: { x: 20, y: 200, width: 300, height: 250 },
      visibleFraction: 0.8,
      fragment: false,
      evidence: ['full.png'],
    },
  ];

  const report = buildAdSlotReport(sweepResult('no-scroll-progress', [panel]), HOME_SLOT_CATALOG, metadata);
  const reportedPanel = report.slots.find((slot) => slot.slotId === 'home:panel:1');

  expect(reportedPanel?.runtime).toMatchObject({
    bestBounds: { x: 20, y: 200, width: 300, height: 250 },
    maximumVisibleFraction: 0.8,
  });
});

test('certifies a missing expected slot only after a complete sweep', () => {
  const result = sweepResult('no-scroll-progress', HOME_SLOT_CATALOG.slice(0, 4).map((_, index) => trackedSlot(index)));
  const report = buildAdSlotReport(result, HOME_SLOT_CATALOG, metadata);
  const missing = report.slots.find((slot) => slot.slotId === 'home:sponsored-products:1');

  expect(missing).toMatchObject({
    expected: true,
    observed: false,
    health: {
      status: 'missing',
      conclusionCertified: true,
      reasons: ['expected slot was not observed during a complete page sweep'],
    },
    confidence: 'measured',
    disclosure: { required: true, present: false, passed: false },
  });
});

test('keeps an absent slot unknown when the sweep is incomplete', () => {
  const result = sweepResult('tree-unavailable', HOME_SLOT_CATALOG.slice(0, 4).map((_, index) => trackedSlot(index)));
  const report = buildAdSlotReport(result, HOME_SLOT_CATALOG, metadata);
  const absent = report.slots.find((slot) => slot.slotId === 'home:sponsored-products:1');

  expect(report.completion).toMatchObject({
    complete: false,
    reason: 'tree-unavailable',
    missingConclusionsCertified: false,
  });
  expect(absent).toMatchObject({
    observed: false,
    health: {
      status: 'unknown',
      conclusionCertified: false,
      reasons: ['page sweep was incomplete; slot absence is not certified'],
    },
    confidence: 'unknown',
    disclosure: { required: true, present: null, passed: null },
  });
});

test('does not certify an observed slot when the page sweep is incomplete', () => {
  const report = buildAdSlotReport(sweepResult('max-sweeps', [trackedSlot(0)]), HOME_SLOT_CATALOG, metadata);
  const marquee = report.slots.find((slot) => slot.slotId === 'home:marquee:1');

  expect(marquee).toMatchObject({
    observed: true,
    confidence: 'inferred',
    health: {
      status: 'rendered',
      conclusionCertified: false,
      reasons: ['page sweep was incomplete; observed slot conclusion is not certified'],
    },
  });
});

test('reports structural classification as inferred even after a complete sweep', () => {
  const slot = trackedSlot(4);
  slot.observations = slot.observations.map((observation) => ({
    ...observation,
    classification: 'structural',
  }));

  const report = buildAdSlotReport(sweepResult('no-scroll-progress', [slot]), HOME_SLOT_CATALOG, metadata);
  const sponsoredProducts = report.slots.find((candidate) => candidate.slotId === 'home:sponsored-products:1');

  expect(sponsoredProducts).toMatchObject({
    observed: true,
    confidence: 'inferred',
    health: {
      conclusionCertified: false,
      reasons: ['slot template was inferred from structural evidence'],
    },
  });
});

test('does not certify measured geometry without crop evidence', () => {
  const slot = trackedSlot(0);
  slot.observations = slot.observations.map((observation) => ({
    ...observation,
    evidence: observation.evidence.filter((item) => !item.endsWith('-crop.png')),
  }));

  const report = buildAdSlotReport(sweepResult('no-scroll-progress', [slot]), HOME_SLOT_CATALOG, metadata);
  const marquee = report.slots.find((candidate) => candidate.slotId === 'home:marquee:1');

  expect(marquee).toMatchObject({
    confidence: 'inferred',
    health: {
      conclusionCertified: false,
      reasons: ['slot crop evidence was not captured'],
    },
  });
});

test('reports an observed slot with unevaluated health as unknown', () => {
  const slot = trackedSlot(0);
  slot.health = 'unknown';
  slot.healthReasons = ['no slot crop was available for pixel analysis'];

  const report = buildAdSlotReport(sweepResult('no-scroll-progress', [slot]), HOME_SLOT_CATALOG, metadata);
  const marquee = report.slots.find((candidate) => candidate.slotId === 'home:marquee:1');

  expect(marquee).toMatchObject({
    confidence: 'unknown',
    health: {
      conclusionCertified: false,
      reasons: ['no slot crop was available for pixel analysis'],
    },
  });
});

test('maps named and indexed runtime slots to catalog entries by identity', () => {
  const catalog = [
    {
      ...HOME_SLOT_CATALOG[1]!,
      page: 'plp',
      logicalName: 'sponsored-tile',
      structuralSelectors: ['PromoPLPProductListItem-TestID-0'],
      provenance: 'design:index-0',
    },
    {
      ...HOME_SLOT_CATALOG[1]!,
      page: 'plp',
      logicalName: 'sponsored-tile',
      structuralSelectors: ['PromoPLPProductListItem-TestID-1'],
      provenance: 'design:index-1',
    },
  ] satisfies readonly AdSlotTemplate[];
  const runtimeSlots = [1, 0].map((index): TrackedAdSlot => ({
    ...trackedSlot(1),
    page: 'plp',
    logicalName: 'sponsored-tile',
    identityTier: 'indexed',
    identityKey: `PromoPLPProductListItem-TestID-${index}`,
    structuralIdentifier: `PromoPLPProductListItem-TestID-${index}`,
    slotId: `plp:indexed:PromoPLPProductListItem-TestID-${index}`,
    observations: [{
      ...trackedSlot(1).observations[0]!,
      page: 'plp',
      logicalName: 'sponsored-tile',
      identityTier: 'indexed',
      identityKey: `PromoPLPProductListItem-TestID-${index}`,
      structuralIdentifier: `PromoPLPProductListItem-TestID-${index}`,
    }],
  }));

  const report = buildAdSlotReport(sweepResult('no-scroll-progress', runtimeSlots), catalog, {
    ...metadata,
    page: 'plp',
  });

  expect(report.slots.map((slot) => ({
    runtimeSlotId: slot.runtimeSlotId,
    provenance: slot.design.provenance,
  }))).toEqual([
    {
      runtimeSlotId: 'plp:indexed:PromoPLPProductListItem-TestID-0',
      provenance: 'design:index-0',
    },
    {
      runtimeSlotId: 'plp:indexed:PromoPLPProductListItem-TestID-1',
      provenance: 'design:index-1',
    },
  ]);
});
