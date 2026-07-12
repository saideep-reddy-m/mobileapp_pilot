import type { ViewNode } from '@mywright/protocol';
import { test, expect } from '@mywright/test';

const MAPS_BUNDLE_ID = 'com.apple.Maps';
const BEST_BUY_MAPS_URL = 'maps://?q=Best%20Buy';
const AD_PLACEMENT_LABEL = /\b(ad|advert|advertisement|sponsored|promoted)\b/i;

test.use({ platform: 'ios' });

test('detects visible ad placement labels in Apple Maps Best Buy results', async ({ device, screen }, testInfo) => {
  await device.terminateApp(MAPS_BUNDLE_ID).catch(() => {});
  await device.openUrl(BEST_BUY_MAPS_URL);

  await waitForBestBuyResults(async () => screen.viewTree(), 20_000);

  const tree = await screen.viewTree();
  const nodes = flattenTree(tree);
  const bestBuyResults = nodes
    .map(accessibleText)
    .filter((text) => text.includes('Best Buy'));
  const adPlacementLabels = nodes
    .map(accessibleText)
    .filter((text) => AD_PLACEMENT_LABEL.test(text));
  const screenshot = await screen.screenshot();

  await testInfo.attach('maps-bestbuy-view-tree.json', {
    body: JSON.stringify(tree, null, 2),
    contentType: 'application/json',
  });
  await testInfo.attach('maps-bestbuy-screenshot', {
    body: screenshot,
    contentType: 'image/png',
  });

  expect(bestBuyResults.length).toBeGreaterThan(0);
  expect(adPlacementLabels).toEqual([]);
});

function flattenTree(nodes: ViewNode[]): ViewNode[] {
  return nodes.flatMap((node) => [node, ...flattenTree(node.children)]);
}

function accessibleText(node: ViewNode): string {
  return [
    node.type,
    node.label,
    node.text,
    node.value,
    node.identifier,
    node.resourceId,
  ].filter(Boolean).join(' ');
}

async function waitForBestBuyResults(readTree: () => Promise<ViewNode[]>, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const nodes = flattenTree(await readTree());
    if (nodes.some((node) => accessibleText(node).includes('Best Buy'))) {
      return;
    }

    await sleep(250);
  }

  throw new Error(`Timed out after ${timeoutMs}ms waiting for Best Buy Maps results`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
