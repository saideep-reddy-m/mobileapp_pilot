import { test, expect } from '@mywright/test';
import type { ViewNode } from '@mywright/protocol';
import type { TestInfo } from '@playwright/test';
import {
  extractBestBuyPdpIdentity,
  findSponsoredPlpCards,
} from '../lib/bestbuy-commerce.js';

const BESTBUY_BUNDLE_ID = 'com.bestbuy.android';
const RUN_COMMERCE_SMOKE = process.env['BESTBUY_COMMERCE_SMOKE'] === '1';
const HOME_SEARCH_FIELD = 'UnifiedHeader-SearchField-TestID';
const SEARCH_OVERLAY_FIELD = 'rn-searchBar';
const SEARCH_OVERLAY_CLOSE = 'Cancel-TestID';
const PLP_ROOT = 'PromoPLPRootSection-TestID';
const PLP_FIRST_PRODUCT = 'PromoPLPProductListItem-TestID-0';
const PLP_PRODUCT_TITLE = 'PlpTitleSectionView-TestID';
const PDP_ROOT = 'Unified-PDP-List-TestID';
const PDP_SPONSORED_SPOTLIGHT = 'SponsoredSpotlight-Container-TestID';
const COLD_START_TIMEOUT_MS = 60_000;
const ROUTE_STAGE_TIMEOUT_MS = 120_000;
const TEST_TIMEOUT_MS = 600_000;

test.use({ platform: 'android' });
test.skip(
  !RUN_COMMERCE_SMOKE,
  'Set BESTBUY_COMMERCE_SMOKE=1 to run the real-device Best Buy commerce smoke',
);

test.describe('Best Buy Android commerce smoke', () => {
  test.describe.configure({ timeout: TEST_TIMEOUT_MS });

  test('navigates Home to sponsored PLP product to PDP Spotlight', async ({ device, screen }, testInfo) => {
    const startedAt = Date.now();
    const timings: Record<string, number> = {};

    await device.terminateApp(BESTBUY_BUNDLE_ID).catch(() => {});
    await device.launchApp(BESTBUY_BUNDLE_ID);
    await expect(screen.getByTestId(HOME_SEARCH_FIELD)).toBeVisible({
      timeout: COLD_START_TIMEOUT_MS,
    });
    const homeTree = await screen.viewTree();
    await attachStage('home', homeTree, await screen.screenshot(), testInfo);
    timings.homeReadyMs = Date.now() - startedAt;

    await screen.getByTestId(HOME_SEARCH_FIELD).tap({ timeout: 10_000 });
    await expect(screen.getByTestId(SEARCH_OVERLAY_CLOSE)).toBeVisible({
      timeout: 20_000,
    });
    await screen.getByTestId(SEARCH_OVERLAY_FIELD).fill('laptop', { timeout: 10_000 });
    await device.driver.pressKeys(['enter']);

    const plpTree = await waitForTree(
      () => screen.viewTree(),
      (tree) => hasIdentifier(tree, PLP_ROOT) && hasIdentifier(tree, PLP_FIRST_PRODUCT),
      ROUTE_STAGE_TIMEOUT_MS,
      'hydrated laptop PLP',
    );
    timings.plpReadyMs = Date.now() - startedAt;
    const sponsoredCards = findSponsoredPlpCards(plpTree);
    await attachStage('plp', plpTree, await screen.screenshot(), testInfo);

    expect(sponsoredCards.length).toBeGreaterThan(0);
    expect(sponsoredCards.every((card) => card.disclosureText === 'Sponsored')).toBe(true);

    const firstProduct = screen.getByTestId(PLP_FIRST_PRODUCT);
    const firstProductTitle = firstProduct.getByTestId(PLP_PRODUCT_TITLE);
    await firstProductTitle.scrollIntoViewIfNeeded({ maxSwipes: 4 });
    await firstProductTitle.tap({ timeout: 20_000 });

    const pdpTree = await waitForTree(
      () => screen.viewTree(),
      (tree) => hasIdentifier(tree, PDP_ROOT) && extractBestBuyPdpIdentity(tree) !== null,
      ROUTE_STAGE_TIMEOUT_MS,
      'PDP title and SKU',
    );
    timings.pdpReadyMs = Date.now() - startedAt;
    const pdpIdentity = extractBestBuyPdpIdentity(pdpTree);
    expect(pdpIdentity).not.toBeNull();
    await attachStage('pdp-initial', pdpTree, await screen.screenshot(), testInfo);

    const spotlight = screen.getByTestId(PDP_SPONSORED_SPOTLIGHT);
    await spotlight.scrollIntoViewIfNeeded({ maxSwipes: 24 });
    await expect(spotlight).toBeVisible({ timeout: 20_000 });
    const spotlightTree = await screen.viewTree();
    timings.spotlightReadyMs = Date.now() - startedAt;
    await attachStage('pdp-sponsored-spotlight', spotlightTree, await screen.screenshot(), testInfo);

    const deviceAnnotation = testInfo.annotations.find((annotation) => annotation.type === 'device.id');
    await testInfo.attach('bestbuy-commerce-smoke-report.json', {
      body: JSON.stringify({
        deviceId: deviceAnnotation?.description ?? null,
        query: 'laptop',
        timings,
        sponsoredPlpCards: sponsoredCards,
        pdp: pdpIdentity,
        pdpSponsoredSpotlightObserved: hasIdentifier(
          spotlightTree,
          PDP_SPONSORED_SPOTLIGHT,
        ),
      }, null, 2),
      contentType: 'application/json',
    });
  });
});

async function attachStage(
  name: string,
  tree: ViewNode[],
  screenshot: Buffer,
  testInfo: TestInfo,
): Promise<void> {
  await testInfo.attach(`bestbuy-commerce-${name}-tree.json`, {
    body: JSON.stringify(tree, null, 2),
    contentType: 'application/json',
  });
  await testInfo.attach(`bestbuy-commerce-${name}-screenshot`, {
    body: screenshot,
    contentType: 'image/png',
  });
}

async function waitForTree(
  readTree: () => Promise<ViewNode[]>,
  predicate: (tree: ViewNode[]) => boolean,
  timeoutMs: number,
  stage: string,
): Promise<ViewNode[]> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;

  while (Date.now() < deadline) {
    try {
      const tree = await readTree();
      if (tree.length > 0 && predicate(tree)) {
        return tree;
      }
    } catch (error) {
      lastError = error;
    }
    await sleep(1_000);
  }

  const detail = lastError ? ` Last tree error: ${String(lastError)}` : '';
  throw new Error(`Timed out after ${timeoutMs}ms waiting for ${stage}.${detail}`);
}

function hasIdentifier(tree: ViewNode[], identifier: string): boolean {
  return tree.some((node) =>
    node.identifier === identifier || hasIdentifier(node.children, identifier));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
