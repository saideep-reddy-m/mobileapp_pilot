import { test, expect } from '@playwright/test';
import type { SweepEndReason, SweepResult, SweptPlacementModule } from './page-sweep.js';
import { buildAdSweepReport } from './ad-sweep-report.js';

function placement(index: number, creativeCount = 1): SweptPlacementModule {
  return {
    moduleId: `home-module-${index}`,
    screen: 'Home',
    query: '',
    placementType: index === 4 ? 'sponsored_recommendation' : 'display_ad',
    format: index === 0 ? 'marquee_320x50' : index === 4 ? 'sponsored_product_module' : 'panel_300x250',
    confidence: index === 3 ? 'probable' : 'confirmed',
    disclosurePresent: index !== 0,
    bounds: { x: 10, y: 400, width: 300, height: 250 },
    creatives: Array.from({ length: creativeCount }, (_, creativeIndex) => ({
      key: `creative-${index}-${creativeIndex}`,
      text: `Creative ${index}-${creativeIndex}`,
      bounds: { x: 10, y: 400, width: 300, height: 250 },
      sourceIdentifiers: ['Generic-Custom-AdBanner-Component-TestID'],
    })),
    sourceRecordCount: 4,
    evidence: ['ad-identifier'],
    structuralIdentifiers: ['Generic-Custom-AdBanner-Component-TestID'],
    firstSweepIndex: index,
    lastSweepIndex: index + 1,
    observations: [
      {
        sweepIndex: index,
        bounds: { x: 10, y: 1100, width: 300, height: 250 },
        visibleFraction: 0.1,
      },
      {
        sweepIndex: index + 1,
        bounds: { x: 10, y: 400, width: 300, height: 250 },
        visibleFraction: 1,
      },
    ],
  };
}

function sweepResult(endReason: SweepEndReason, finalTree: SweepResult['finalTree'] = []): SweepResult {
  return {
    placements: [placement(0), placement(1), placement(2), placement(3), placement(4, 2)],
    slotObservations: [],
    slots: [],
    rawPlacementRecords: [],
    rawPlacementRecordCount: 24,
    creativeCount: 6,
    sweepsPerformed: 41,
    endReason,
    viewportsWithAds: [0, 7, 8, 9, 10, 11],
    firstTree: [],
    finalTree,
    errors: [],
    retryCounts: { treeRead: 0, loading: 0 },
    lastSuccessfulSweep: 40,
    acceptedSweepIndexes: Array.from({ length: 41 }, (_, index) => index),
  };
}

const metadata = {
  runId: 'bestbuy-home-run-1',
  timestamp: '2026-07-15T10:00:00.000Z',
  page: 'Home',
  query: '',
  configuredMaxSweeps: 45,
  appBundleId: 'com.bestbuy.android',
  appVersion: '26.6.11',
  errors: [] as string[],
  retryCounts: { treeRead: 0, loading: 0 },
  lastSuccessfulSweep: 40,
};

test('buildAdSweepReport separates counts and reports a completed sweep', () => {
  const report = buildAdSweepReport(sweepResult('no-scroll-progress'), metadata);

  expect(report).toMatchObject({
    schemaVersion: 1,
    runId: 'bestbuy-home-run-1',
    timestamp: '2026-07-15T10:00:00.000Z',
    app: { bundleId: 'com.bestbuy.android', version: '26.6.11' },
    page: 'Home',
    query: '',
    configuredMaxSweeps: 45,
    capturedViewports: 41,
    rawRecordCount: 24,
    placementCount: 5,
    creativeCount: 6,
    adBearingViewportCount: 6,
    completion: {
      complete: true,
      reason: 'no-scroll-progress',
      lastSuccessfulSweep: 40,
      loadingDetected: false,
    },
    retryCounts: { treeRead: 0, loading: 0 },
    errors: [],
  });
});

test('buildAdSweepReport separates design format from runtime observations', () => {
  const report = buildAdSweepReport(sweepResult('footer-sentinel'), metadata);

  expect(report.placements[0]).toMatchObject({
    moduleId: 'home-module-0',
    placementType: 'display_ad',
    designFormat: 'marquee_320x50',
    confidence: 'confirmed',
    disclosurePresent: false,
    runtime: {
      bestBounds: { x: 10, y: 400, width: 300, height: 250 },
      maximumVisibleFraction: 1,
    },
    firstSweepIndex: 0,
    lastSweepIndex: 1,
    creativeCount: 1,
  });
});

for (const reason of ['max-sweeps', 'loading-timeout', 'tree-unavailable'] as const) {
  test(`buildAdSweepReport marks ${reason} as incomplete`, () => {
    const report = buildAdSweepReport(sweepResult(reason as SweepEndReason), {
      ...metadata,
      errors: reason === 'tree-unavailable' ? ['mobilecli dump failed'] : [],
      retryCounts: { treeRead: reason === 'tree-unavailable' ? 3 : 0, loading: reason === 'loading-timeout' ? 3 : 0 },
    });

    expect(report.completion).toMatchObject({ complete: false, reason });
  });
}

test('buildAdSweepReport does not call a stable loading skeleton complete', () => {
  const report = buildAdSweepReport(sweepResult('stable-tree', [{
    type: 'android.view.View',
    identifier: 'single-action-full-width-skeleton',
    isVisible: true,
    isEnabled: true,
    bounds: { x: 0, y: 300, width: 720, height: 500 },
    children: [],
  }]), metadata);

  expect(report.completion).toMatchObject({
    complete: false,
    reason: 'stable-tree',
    loadingDetected: true,
  });
});

test('buildAdSweepReport carries recovery evidence from the sweep result', () => {
  const result = {
    ...sweepResult('tree-unavailable'),
    errors: ['mobilecli dump failed'],
    retryCounts: { treeRead: 2, loading: 1 },
    lastSuccessfulSweep: 12,
  };
  const report = buildAdSweepReport(result, {
    runId: metadata.runId,
    timestamp: metadata.timestamp,
    page: metadata.page,
    query: metadata.query,
    configuredMaxSweeps: metadata.configuredMaxSweeps,
  });

  expect(report).toMatchObject({
    completion: { complete: false, lastSuccessfulSweep: 12 },
    retryCounts: { treeRead: 2, loading: 1 },
    errors: ['mobilecli dump failed'],
  });
});
