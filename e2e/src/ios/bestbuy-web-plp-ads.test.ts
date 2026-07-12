import type { ViewNode } from '@mywright/protocol';
import { test, expect } from '@mywright/test';
import { captureAdPlacementsFromTree } from '../lib/ad-placement.js';

const SAFARI_BUNDLE_ID = 'com.apple.mobilesafari';
const BESTBUY_LAPTOP_SEARCH_URL = 'https://www.bestbuy.com/site/searchpage.jsp?st=laptop';

test.use({ platform: 'ios' });

test('captures sponsored placements on the BestBuy.com laptop PLP in Safari', async ({ device, screen }, testInfo) => {
  await device.terminateApp(SAFARI_BUNDLE_ID).catch(() => {});
  await device.openUrl(BESTBUY_LAPTOP_SEARCH_URL);

  const tree = await waitForSponsoredPlacements(async () => {
    await dismissOptionalPermissionPrompt(screen);
    return screen.viewTree();
  }, 30_000);
  const placements = captureAdPlacementsFromTree(tree, {
    screen: 'PLP',
    query: 'laptop',
    placementName: 'bestbuy_web_laptop_search',
  });
  const screenshot = await screen.screenshot();

  await testInfo.attach('bestbuy-web-plp-placement-records.json', {
    body: JSON.stringify(placements, null, 2),
    contentType: 'application/json',
  });
  await testInfo.attach('bestbuy-web-plp-view-tree.json', {
    body: JSON.stringify(tree, null, 2),
    contentType: 'application/json',
  });
  await testInfo.attach('bestbuy-web-plp-screenshot', {
    body: screenshot,
    contentType: 'image/png',
  });

  expect(placements.length).toBeGreaterThan(0);
  expect(placements.some((placement) => placement.label === 'Sponsored')).toBe(true);
  expect(placements.every((placement) => placement.analytics_expected.includes('ad_impression'))).toBe(true);
  expect(placements.every((placement) => placement.analytics_expected.includes('ad_click'))).toBe(true);
});

async function waitForSponsoredPlacements(readTree: () => Promise<ViewNode[]>, timeoutMs: number): Promise<ViewNode[]> {
  const deadline = Date.now() + timeoutMs;
  let lastTree: ViewNode[] = [];

  while (Date.now() < deadline) {
    lastTree = await readTree();
    const placements = captureAdPlacementsFromTree(lastTree, {
      screen: 'PLP',
      query: 'laptop',
      placementName: 'bestbuy_web_laptop_search',
    });
    if (placements.length > 0) {
      return lastTree;
    }

    await sleep(500);
  }

  throw new Error(`Timed out after ${timeoutMs}ms waiting for BestBuy.com sponsored PLP placements`);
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
