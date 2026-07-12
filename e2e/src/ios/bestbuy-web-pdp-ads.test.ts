import type { ViewNode } from '@mywright/protocol';
import { test, expect } from '@mywright/test';
import { captureAdPlacementsFromTree, accessibleText, flattenTree, type AdPlacementRecord } from '../lib/ad-placement.js';

const SAFARI_BUNDLE_ID = 'com.apple.mobilesafari';
const BESTBUY_PDP_URL = 'https://www.bestbuy.com/site/hp-14-business-notebook-notebook-4-gb-memory-80-gb-hard-drive/5075268.p?skuId=5075268';
const RUN_PDP_CAPTURE = process.env['BESTBUY_WEB_PDP_CAPTURE'] === '1';
const PDP_NETWORK_LOST = /network connection was lost/i;
const PDP_READY = /\b(SKU|Model|Overview|Add to cart)\b/i;

type PdpLoadState = 'loaded' | 'network-lost' | 'timeout';

test.use({ platform: 'ios' });

test.skip(
  !RUN_PDP_CAPTURE,
  'Set BESTBUY_WEB_PDP_CAPTURE=1 after BestBuy.com PDPs load reliably in simulator Safari',
);

test('captures sponsored placements on a BestBuy.com PDP in Safari', async ({ device, screen }, testInfo) => {
  await device.terminateApp(SAFARI_BUNDLE_ID).catch(() => {});
  await device.openUrl(BESTBUY_PDP_URL);

  const initialLoad = await waitForPdpLoad(async () => {
    await dismissOptionalPermissionPrompt(screen);
    return screen.viewTree();
  }, 30_000);
  const initialScreenshot = await screen.screenshot();

  await testInfo.attach('bestbuy-web-pdp-load-state.json', {
    body: JSON.stringify({
      url: BESTBUY_PDP_URL,
      state: initialLoad.state,
      nodeCount: flattenTree(initialLoad.tree).length,
      textPreview: initialLoad.pageText.slice(0, 2_000),
    }, null, 2),
    contentType: 'application/json',
  });
  await testInfo.attach('bestbuy-web-pdp-initial-view-tree.json', {
    body: JSON.stringify(initialLoad.tree, null, 2),
    contentType: 'application/json',
  });
  await testInfo.attach('bestbuy-web-pdp-initial-screenshot', {
    body: initialScreenshot,
    contentType: 'image/png',
  });

  expect(initialLoad.state).toBe('loaded');

  const placements = await capturePdpPlacements(screen, initialLoad.tree);

  await testInfo.attach('bestbuy-web-pdp-placement-records.json', {
    body: JSON.stringify(placements, null, 2),
    contentType: 'application/json',
  });

  expect(placements.length).toBeGreaterThan(0);
  expect(placements.some((placement) => placement.label === 'Sponsored')).toBe(true);
  expect(placements.every((placement) => placement.analytics_expected.includes('ad_impression'))).toBe(true);
  expect(placements.every((placement) => placement.analytics_expected.includes('ad_click'))).toBe(true);
});

async function capturePdpPlacements(
  screen: { viewTree(): Promise<ViewNode[]>; swipe(direction: 'up'): Promise<void> },
  initialTree: ViewNode[],
): Promise<AdPlacementRecord[]> {
  const placements: AdPlacementRecord[] = [];
  let currentTree = initialTree;

  for (let scrollIndex = 0; scrollIndex < 6; scrollIndex++) {
    placements.push(...captureAdPlacementsFromTree(currentTree, {
      screen: 'PDP',
      query: 'laptop',
      placementName: `bestbuy_web_product_detail_scroll_${scrollIndex}`,
    }));

    if (placements.length > 0) {
      return placements;
    }

    await screen.swipe('up');
    await sleep(1_000);
    currentTree = await screen.viewTree();
  }

  return placements;
}

async function waitForPdpLoad(readTree: () => Promise<ViewNode[]>, timeoutMs: number): Promise<{
  state: PdpLoadState;
  tree: ViewNode[];
  pageText: string;
}> {
  const deadline = Date.now() + timeoutMs;
  let lastTree: ViewNode[] = [];
  let lastPageText = '';

  while (Date.now() < deadline) {
    lastTree = await readTree();
    lastPageText = flattenTree(lastTree).map(accessibleText).join(' ');

    if (PDP_NETWORK_LOST.test(lastPageText)) {
      return { state: 'network-lost', tree: lastTree, pageText: lastPageText };
    }

    if (PDP_READY.test(lastPageText)) {
      return { state: 'loaded', tree: lastTree, pageText: lastPageText };
    }

    await sleep(500);
  }

  return { state: 'timeout', tree: lastTree, pageText: lastPageText };
}

async function dismissOptionalPermissionPrompt(screen: { getByLabel(label: string): { count(): Promise<number>; tap(opts?: { timeout?: number }): Promise<void> } }): Promise<void> {
  for (const label of ['Don’t Allow', "Don't Allow"]) {
    const locator = screen.getByLabel(label);
    if (await locator.count() > 0) {
      await locator.tap({ timeout: 1_000 });
      return;
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
