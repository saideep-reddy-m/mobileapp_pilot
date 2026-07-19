import { test, expect } from '@mywright/test';
import type { ViewNode } from '@mywright/protocol';
import { accessibleText, flattenTree } from '../lib/ad-placement.js';
import { buildCalibrationCaptureManifest } from '../lib/ad-calibration.js';
import { buildAdSweepReport } from '../lib/ad-sweep-report.js';
import { buildAdSlotReport } from '../lib/ad-slot-report.js';
import { HOME_SLOT_CATALOG } from '../lib/bestbuy-home-slot-catalog.js';
import { sweepPage } from '../lib/page-sweep.js';

const BESTBUY_BUNDLE_ID = 'com.bestbuy.android';
const BESTBUY_APP_VERSION = '26.6.11';

// Identifiers below were read directly off a running com.bestbuy.android
// (v26.6.11) home screen via `mobilecli dump ui` -- the app ships React
// Native testID props as accessibility identifiers, so getByTestId matches
// them exactly (query-engine.ts: testId matches node.identifier).
const HOME_SEARCH_FIELD = 'UnifiedHeader-SearchField-TestID';
const HOME_CART_BUTTON = 'cartButton-UnifiedHeader-TestID';
// First hydrated body block — the signal that home content (not just the
// header chrome) has finished loading past the splash animation.
const HOME_STORY_BLOCK = 'story-boundary';
const HOME_SWEEP_CAP = 65;
const HOME_MIN_FULL_PAGE_SWEEPS = 20;
// Lazy Home sections have remained skeletonized for longer than four seconds
// on the Android emulator, then hydrated without intervention. Give this live
// canary a page-specific budget without weakening the shared sweep defaults.
const HOME_LOADING_ATTEMPTS = 30;
const HOME_TREE_READ_ATTEMPTS = 3;
const HOME_TREE_RETRY_DELAY_MS = 1_000;
const HOME_CONTENT_VIEWPORT = {
  topFraction: 0.26,
  bottomFraction: 0.885,
  topBoundaryIdentifiers: ['Utility-Nav-Background-View-TestID'],
  bottomBoundaryIdentifiers: ['bottomTabItem-Home'],
} as const;
const CALIBRATION_CAPTURE = process.env['BESTBUY_CALIBRATION_CAPTURE'] === '1';
// mobilecli currently reports scale=1 for the 320-dpi Small_Phone emulator.
// Keep the measured Android density explicit and overridable for other devices.
const HOME_SLOT_MEASUREMENT_SCALE = Number(
  process.env['BESTBUY_SLOT_MEASUREMENT_SCALE'] ?? '2',
);
const TAB_BAR_ITEMS = [
  'bottomTabItem-Home',
  'bottomTabItem-Products',
  'bottomTabItem-DiscoverTab',
  'bottomTabItem-Wallet',
  'bottomTabItem-Account',
];

test.use({ platform: 'android' });

// launchApp() returns at OS foreground-detection, but Best Buy is a React
// Native app whose JS bundle + first render can take well over the default
// 5s expect timeout on a COLD launch (first launch after the emulator has
// been idle). Gate readiness on the search field with a generous timeout so
// every test starts from a rendered home screen rather than racing cold start.
const COLD_START_TIMEOUT_MS = 60_000;
const FULL_PAGE_SWEEP_TIMEOUT_MS = 600_000;

test.describe('Best Buy Android home', () => {
  test.describe.configure({ timeout: FULL_PAGE_SWEEP_TIMEOUT_MS });

  test.beforeEach(async ({ device, screen }) => {
    await device.terminateApp(BESTBUY_BUNDLE_ID).catch(() => {});
    await device.launchApp(BESTBUY_BUNDLE_ID);
    await expect(screen.getByTestId(HOME_SEARCH_FIELD)).toBeVisible({
      timeout: COLD_START_TIMEOUT_MS,
    });
  });

  test('home navigation is stable on launch', async ({ screen }) => {
    await expect(screen.getByTestId(HOME_SEARCH_FIELD)).toBeVisible();
    await expect(screen.getByTestId(HOME_CART_BUTTON)).toBeVisible();

    for (const tabId of TAB_BAR_ITEMS) {
      await expect(screen.getByTestId(tabId)).toBeVisible();
    }
  });

  test('captures home page ad/promo placements', async ({ device, screen }, testInfo) => {
    // The header (and its search field) renders BEFORE the home body: observed
    // live, a Lottie "Membership app splash" (splashAnimLottie) still covers
    // the body while the beforeEach search-field gate already passes. Banners
    // and story blocks only exist once the body hydrates, so gate placement
    // capture on the first story block, not the header.
    await expect(screen.getByTestId(HOME_STORY_BLOCK)).toBeVisible({
      timeout: COLD_START_TIMEOUT_MS,
    });

    const result = await sweepPage({
      screen,
      screenSize: () => device.screenSize(),
      pageName: 'Home',
      maxSweeps: HOME_SWEEP_CAP,
      settleMs: 800,
      loadingRetries: HOME_LOADING_ATTEMPTS,
      treeReadRetries: HOME_TREE_READ_ATTEMPTS,
      treeRetryDelayMs: HOME_TREE_RETRY_DELAY_MS,
      slotCatalog: HOME_SLOT_CATALOG,
      slotMeasurementScale: HOME_SLOT_MEASUREMENT_SCALE,
      contentViewport: HOME_CONTENT_VIEWPORT,
      attachEvery: CALIBRATION_CAPTURE,
      attachEveryTree: CALIBRATION_CAPTURE,
    }, testInfo);

    const timestamp = new Date().toISOString();
    const reportMetadata = {
      runId: `bestbuy-home-${timestamp.replace(/[^0-9]/g, '')}`,
      timestamp,
      appBundleId: BESTBUY_BUNDLE_ID,
      appVersion: BESTBUY_APP_VERSION,
      page: 'Home',
      query: '',
      configuredMaxSweeps: HOME_SWEEP_CAP,
    };
    const placementReport = buildAdSweepReport(result, reportMetadata);
    const slotReport = buildAdSlotReport(result, HOME_SLOT_CATALOG, reportMetadata);
    await testInfo.attach('bestbuy-home-ad-report-v1.json', {
      body: JSON.stringify(placementReport, null, 2),
      contentType: 'application/json',
    });
    await testInfo.attach('bestbuy-home-slot-health-v2.json', {
      body: JSON.stringify(slotReport, null, 2),
      contentType: 'application/json',
    });
    if (CALIBRATION_CAPTURE) {
      const calibrationManifest = buildCalibrationCaptureManifest({
        runId: reportMetadata.runId,
        page: reportMetadata.page,
        appVersion: BESTBUY_APP_VERSION,
        acceptedSweepIndexes: result.acceptedSweepIndexes,
        moduleCount: result.placements.length,
        creativeCount: result.creativeCount,
        slotCount: result.slots.length,
      });
      await testInfo.attach('bestbuy-home-calibration-capture-manifest.json', {
        body: JSON.stringify(calibrationManifest, null, 2),
        contentType: 'application/json',
      });
    }

    expect(isBestBuyHome(result.firstTree)).toBe(true);
    expect(result.sweepsPerformed).toBeGreaterThanOrEqual(HOME_MIN_FULL_PAGE_SWEEPS);
    // A green run must mean evidence was captured: the Best Buy home always
    // carries at least one ad surface. Zero captures across a full-page sweep
    // means our detection went blind (regex/id drift), which is exactly what
    // this test exists to catch.
    expect(result.rawPlacementRecordCount).toBeGreaterThan(0);
    expect(result.placements.length).toBeGreaterThan(0);
    expect(result.creativeCount).toBeGreaterThanOrEqual(result.placements.length);
    expect(placementReport.completion.reason).toBe(result.endReason);
    expect(slotReport.completion.reason).toBe(result.endReason);
    expect(slotReport.completion.complete).toBe(true);
    expect(slotReport.schemaVersion).toBe(2);
    expect(slotReport.counts.expectedSlots).toBe(HOME_SLOT_CATALOG.length);
    expect(slotReport.slots.filter((slot) => slot.expected)).toHaveLength(HOME_SLOT_CATALOG.length);
    expect(slotReport.slots.filter((slot) =>
      slot.health.conclusionCertified && slot.confidence !== 'measured')).toEqual([]);
    // The counts above are true by construction (one entry per catalog
    // template); these two are the assertions that actually gate: at least
    // one catalog slot was OBSERVED on screen, and no screenshot capture
    // failed silently (missing crops degrade every slot to health 'unknown'
    // without failing anything — exactly the blindness this test exists to
    // catch).
    expect(slotReport.slots.filter((slot) => slot.observed).length).toBeGreaterThan(0);
    expect(result.errors.filter((message) => message.includes('Screenshot capture failed'))).toEqual([]);
  });
});

function isBestBuyHome(tree: ViewNode[]): boolean {
  return flattenTree(tree).some((node) => accessibleText(node).includes('Search Best Buy'));
}
