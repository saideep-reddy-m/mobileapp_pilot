import type { ViewNode } from '@mywright/protocol';
import { test, expect } from '@mywright/test';
import { captureAdPlacementsFromTree, flattenTree, accessibleText } from '../lib/ad-placement.js';

const BESTBUY_BUNDLE_ID = 'com.bestbuy.android';

// Identifiers below were read directly off a running com.bestbuy.android
// (v26.6.11) home screen via `mobilecli dump ui` -- the app ships React
// Native testID props as accessibility identifiers, so getByTestId matches
// them exactly (query-engine.ts: testId matches node.identifier).
const HOME_SEARCH_FIELD = 'UnifiedHeader-SearchField-TestID';
const HOME_CART_BUTTON = 'cartButton-UnifiedHeader-TestID';
// First hydrated body block — the signal that home content (not just the
// header chrome) has finished loading past the splash animation.
const HOME_STORY_BLOCK = 'story-boundary';
const MAX_SCROLL_SWEEPS = 8;
const SCROLL_SETTLE_MS = 800;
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
const COLD_START_TIMEOUT_MS = 30_000;

test.describe('Best Buy Android home', () => {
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

  test('captures home page ad/promo placements', async ({ screen }, testInfo) => {
    // The header (and its search field) renders BEFORE the home body: observed
    // live, a Lottie "Membership app splash" (splashAnimLottie) still covers
    // the body while the beforeEach search-field gate already passes. Banners
    // and story blocks only exist once the body hydrates, so gate placement
    // capture on the first story block, not the header.
    await expect(screen.getByTestId(HOME_STORY_BLOCK)).toBeVisible({
      timeout: COLD_START_TIMEOUT_MS,
    });

    // Sweep the whole page: capture the current viewport, swipe up, repeat.
    // Ads exist below the fold too, so a single-viewport capture undercounts.
    // Stop when the tree stops changing (reached the bottom) or after
    // MAX_SCROLL_SWEEPS as a runaway guard.
    const allPlacements = [];
    const seenPlacements = new Set<string>();
    let firstTree: ViewNode[] | null = null;
    let previousFingerprint = '';

    for (let sweep = 0; sweep <= MAX_SCROLL_SWEEPS; sweep++) {
      if (sweep > 0) {
        await screen.swipe('up', { distance: 600 });
        await sleep(SCROLL_SETTLE_MS);
      }

      const tree = await screen.viewTree();
      firstTree ??= tree;

      const fingerprint = flattenTree(tree)
        .map((node) => `${node.identifier ?? node.text ?? ''}@${node.bounds.y}`)
        .join('|');
      if (fingerprint === previousFingerprint) break; // bottom reached
      previousFingerprint = fingerprint;

      await testInfo.attach(`bestbuy-home-sweep${sweep}-screenshot`, {
        body: await screen.screenshot(),
        contentType: 'image/png',
      });

      // isAdNode matches both human-readable "Sponsored"/"Ad" labels and
      // ad-ish identifiers ("...AdBanner...", "...sponsored..."). Banner
      // creatives render inside a WebView that is opaque to the native tree,
      // so the cropped screenshot is the reviewable evidence for WHAT the ad
      // is; the tree only proves one is there.
      const placements = captureAdPlacementsFromTree(tree, {
        screen: 'Home',
        query: '',
        placementName: `home_sweep_${sweep}`,
      });

      for (const placement of placements) {
        // Dedupe across sweeps: the same banner is visible in overlapping
        // viewports. Identity = what it is + its size (y shifts as we scroll).
        const key = `${placement.label}|${placement.creative_text}|${placement.bounds.width}x${placement.bounds.height}`;
        if (seenPlacements.has(key)) continue;
        seenPlacements.add(key);
        allPlacements.push({ ...placement, sweep });
      }
    }

    await testInfo.attach('bestbuy-home-view-tree.json', {
      body: JSON.stringify(firstTree, null, 2),
      contentType: 'application/json',
    });
    await testInfo.attach('bestbuy-home-placements.json', {
      body: JSON.stringify(allPlacements, null, 2),
      contentType: 'application/json',
    });

    expect(isBestBuyHome(firstTree!)).toBe(true);
    // A green run must mean evidence was captured: the Best Buy home always
    // carries at least one ad surface. Zero captures across a full-page sweep
    // means our detection went blind (regex/id drift), which is exactly what
    // this test exists to catch.
    expect(allPlacements.length).toBeGreaterThan(0);
  });
});

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isBestBuyHome(tree: ViewNode[]): boolean {
  return flattenTree(tree).some((node) => accessibleText(node).includes('Search Best Buy'));
}
