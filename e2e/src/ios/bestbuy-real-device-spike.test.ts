import type { ViewNode } from '@mywright/protocol';
import { test, expect } from '@mywright/test';

const BESTBUY_BUNDLE_ID = process.env['BESTBUY_BUNDLE_ID'] ?? 'com.bestbuy.buyphone';
const RUN_REAL_DEVICE_SPIKE = process.env['BESTBUY_REAL_DEVICE_SPIKE'] === '1';

test.use({ platform: 'ios' });

test.skip(!RUN_REAL_DEVICE_SPIKE, 'Set BESTBUY_REAL_DEVICE_SPIKE=1 to run the real-device Best Buy spike');
test.skip(
  RUN_REAL_DEVICE_SPIKE && !process.env['MOBILEWRIGHT_DEVICE_ID'],
  'Set MOBILEWRIGHT_DEVICE_ID to the real iPhone id so the spike does not allocate a simulator',
);

test('verifies mobilecli can inspect the real Best Buy app', async ({ device, screen }, testInfo) => {
  const apps = await device.listApps();
  const bestBuyApp = apps.find((app) => app.bundleId === BESTBUY_BUNDLE_ID);

  await testInfo.attach('installed-bestbuy-app.json', {
    body: JSON.stringify(bestBuyApp ?? null, null, 2),
    contentType: 'application/json',
  });

  expect(bestBuyApp?.bundleId).toBe(BESTBUY_BUNDLE_ID);

  await device.terminateApp(BESTBUY_BUNDLE_ID).catch(() => {});
  await device.launchApp(BESTBUY_BUNDLE_ID, { noWaitAfter: true });
  await sleep(8_000);

  const screenshot = await screen.screenshot();
  await testInfo.attach('bestbuy-real-device-screenshot', {
    body: screenshot,
    contentType: 'image/png',
  });

  const tree = await waitForVisibleTree(async () => screen.viewTree(), 20_000);
  const nodes = flattenTree(tree);
  const webViews = nodes.filter((node) => /webview/i.test(node.type));
  const labels = nodes
    .map(accessibleText)
    .filter(Boolean)
    .slice(0, 80);

  await testInfo.attach('bestbuy-real-device-view-tree.json', {
    body: JSON.stringify(tree, null, 2),
    contentType: 'application/json',
  });
  await testInfo.attach('bestbuy-real-device-summary.json', {
    body: JSON.stringify({
      bundleId: BESTBUY_BUNDLE_ID,
      nodeCount: nodes.length,
      webViewCount: webViews.length,
      labels,
    }, null, 2),
    contentType: 'application/json',
  });
  expect(nodes.length).toBeGreaterThan(5);
});

async function waitForVisibleTree(readTree: () => Promise<ViewNode[]>, timeoutMs: number): Promise<ViewNode[]> {
  const deadline = Date.now() + timeoutMs;
  let lastTree: ViewNode[] = [];

  while (Date.now() < deadline) {
    lastTree = await readTree();
    if (flattenTree(lastTree).length > 5) {
      return lastTree;
    }

    await sleep(250);
  }

  throw new Error(`Timed out after ${timeoutMs}ms waiting for Best Buy view tree; last node count was ${flattenTree(lastTree).length}`);
}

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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
