import { test, expect } from '@mywright/test';
import type { ViewNode } from '@mywright/protocol';
import { captureAdPlacementsFromTree, flattenTree } from '../lib/ad-placement.js';

const BESTBUY_BUNDLE_ID = 'com.bestbuy.android';

// Identifiers verified live on a real Pixel 8a (2026-07-17 recon walk of
// search → PLP → PDP, recorded in roadmap/05). Milestone-1 scope: DETECTION
// and evidence only — slot counting stays blocked on the 13.9 identity fix.
const SEARCH_FIELD = 'UnifiedHeader-SearchField-TestID';
const PLP_READY_TEXT = 'Filter & Sort';
const PDP_TITLE = 'Product-Details-Title-TestID';
const PROMOTED_ITEM_BUTTON = 'PromoPLPProductListItemButton-TestID';
const PROMOTED_ITEM_0 = 'PromoPLPProductListItem-TestID-0';

// Sponsored surfaces per page. One match is enough to prove detection —
// individual surfaces rotate between visits.
const PLP_SPONSORED_IDS = [
  'rn-sponsored',
  'PromoPLPProductListSection-TestID',
  'Generic-Custom-AdBanner-Component-TestID',
  'sponsored-label-TestID',
];
const PDP_SPONSORED_IDS = [
  'Sponsored-PDP-Trench-TestID',
  'Sponsored-Layout-Container-TestID',
  'Sponsored-Carousel-Item-TestID-0',
  'Sponsored-Wrapper-TestID',
  'Generic-Custom-AdBanner-Component-TestID',
];

const COLD_START_TIMEOUT_MS = 60_000;
const PDP_MAX_SWIPES = 10;
const SCROLL_SETTLE_MS = 1_200;

test.use({ platform: 'android' });

test.describe('Best Buy Android search → PLP → PDP ad detection', () => {
  test.describe.configure({ timeout: 600_000 });

  test.beforeEach(async ({ device, screen }) => {
    await device.terminateApp(BESTBUY_BUNDLE_ID).catch(() => {});
    await device.launchApp(BESTBUY_BUNDLE_ID);
    await expect(screen.getByTestId(SEARCH_FIELD)).toBeVisible({
      timeout: COLD_START_TIMEOUT_MS,
    });
  });

  test('detects sponsored placements on PLP and PDP', async ({ device, screen }, testInfo) => {
    // ── Search → PLP ──────────────────────────────────────────────
    await screen.getByTestId(SEARCH_FIELD).fill('laptop');
    await screen.pressButton('ENTER');
    // PLP hydrates through PlpSkeleton-* nodes first; Filter & Sort only
    // renders with real results.
    await expect(screen.getByText(PLP_READY_TEXT)).toBeVisible({
      timeout: COLD_START_TIMEOUT_MS,
    });

    const plpTree = await screen.viewTree();
    await testInfo.attach('plp-view-tree.json', {
      body: JSON.stringify(plpTree, null, 2),
      contentType: 'application/json',
    });
    await testInfo.attach('plp-screenshot', {
      body: await screen.screenshot(),
      contentType: 'image/png',
    });

    const plpPlacements = captureAdPlacementsFromTree(plpTree, {
      screen: 'PLP',
      query: 'laptop',
      placementName: 'plp_viewport_0',
    });
    const plpIdsFound = presentIds(plpTree, PLP_SPONSORED_IDS);
    await testInfo.attach('plp-placements.json', {
      body: JSON.stringify({ named_ids_found: plpIdsFound, placements: plpPlacements }, null, 2),
      contentType: 'application/json',
    });

    // Evidence gates: a green run must mean sponsored content was actually
    // detected on the results page.
    expect(plpIdsFound.length).toBeGreaterThan(0);
    expect(plpPlacements.length).toBeGreaterThan(0);

    // ── Open a product → PDP ──────────────────────────────────────
    const promotedButton = screen.getByTestId(PROMOTED_ITEM_BUTTON);
    if (await promotedButton.exists()) {
      await promotedButton.tap();
    } else {
      await screen.getByTestId(PROMOTED_ITEM_0).tap();
    }
    await expect(screen.getByTestId(PDP_TITLE)).toBeVisible({
      timeout: COLD_START_TIMEOUT_MS,
    });

    // ── Hunt sponsored modules below the fold ─────────────────────
    const size = await device.screenSize();
    let pdpIdsFound: string[] = [];
    let pdpTree: ViewNode[] = [];
    for (let swipe = 0; swipe <= PDP_MAX_SWIPES; swipe++) {
      pdpTree = await screen.viewTree();
      pdpIdsFound = presentIds(pdpTree, PDP_SPONSORED_IDS);
      if (pdpIdsFound.length > 0) break;
      await screen.swipe('up', {
        distance: Math.round(size.height * 0.8),
        startX: Math.round(size.width / 2),
        startY: Math.round(size.height * 0.85),
      });
      await sleep(SCROLL_SETTLE_MS);
    }

    await testInfo.attach('pdp-view-tree.json', {
      body: JSON.stringify(pdpTree, null, 2),
      contentType: 'application/json',
    });
    await testInfo.attach('pdp-screenshot', {
      body: await screen.screenshot(),
      contentType: 'image/png',
    });

    const pdpPlacements = captureAdPlacementsFromTree(pdpTree, {
      screen: 'PDP',
      query: 'laptop',
      placementName: 'pdp_sponsored_viewport',
    });
    await testInfo.attach('pdp-placements.json', {
      body: JSON.stringify({ named_ids_found: pdpIdsFound, placements: pdpPlacements }, null, 2),
      contentType: 'application/json',
    });

    // Crop the first named sponsored surface for human review while it is
    // still in the viewport.
    const cropTarget = pdpIdsFound[0];
    if (cropTarget) {
      try {
        await testInfo.attach(`pdp-sponsored-crop-${cropTarget}`, {
          body: await screen.getByTestId(cropTarget).screenshot(),
          contentType: 'image/png',
        });
      } catch {
        // Crop is best-effort evidence; the tree + full screenshot above are
        // the gating artifacts.
      }
    }

    expect(pdpIdsFound.length).toBeGreaterThan(0);
    expect(pdpPlacements.length).toBeGreaterThan(0);
  });
});

function presentIds(tree: ViewNode[], wanted: string[]): string[] {
  const ids = new Set(
    flattenTree(tree)
      .map((node) => node.identifier)
      .filter((identifier): identifier is string => Boolean(identifier)),
  );
  return wanted.filter((id) => ids.has(id));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
