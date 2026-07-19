import { createHash } from 'node:crypto';
import { test, expect } from '@mywright/test';

const BESTBUY_BUNDLE_ID = process.env['BESTBUY_BUNDLE_ID'] ?? 'com.bestbuy.buyphone';
const RUN_REAL_DEVICE_SWIPE_SMOKE = process.env['BESTBUY_REAL_DEVICE_SWIPE_SMOKE'] === '1';

test.use({ platform: 'ios' });

test.skip(
  !RUN_REAL_DEVICE_SWIPE_SMOKE,
  'Set BESTBUY_REAL_DEVICE_SWIPE_SMOKE=1 to run the real-device one-swipe smoke test',
);
test.skip(
  RUN_REAL_DEVICE_SWIPE_SMOKE && !process.env['MOBILEWRIGHT_DEVICE_ID'],
  'Set MOBILEWRIGHT_DEVICE_ID to the real iPhone id so the smoke test does not allocate a simulator',
);

test('moves Best Buy Home after one swipe', async ({ device, screen }, testInfo) => {
  await device.terminateApp(BESTBUY_BUNDLE_ID).catch(() => {});
  await device.launchApp(BESTBUY_BUNDLE_ID, { noWaitAfter: true });
  await sleep(8_000);

  const before = await screen.screenshot();
  await testInfo.attach('bestbuy-home-before-swipe', {
    body: before,
    contentType: 'image/png',
  });

  await screen.swipe('up', { distance: 500, startX: 215, startY: 780 });
  await sleep(1_000);

  const after = await screen.screenshot();
  await testInfo.attach('bestbuy-home-after-one-swipe', {
    body: after,
    contentType: 'image/png',
  });

  const beforeHash = sha256(before);
  const afterHash = sha256(after);
  await testInfo.attach('bestbuy-home-one-swipe-summary.json', {
    body: JSON.stringify({
      bundleId: BESTBUY_BUNDLE_ID,
      swipeCount: 1,
      beforeBytes: before.length,
      afterBytes: after.length,
      beforeHash,
      afterHash,
      changed: beforeHash !== afterHash,
    }, null, 2),
    contentType: 'application/json',
  });

  expect(before.length).toBeGreaterThan(4_096);
  expect(after.length).toBeGreaterThan(4_096);
  expect(afterHash).not.toBe(beforeHash);
});

function sha256(value: Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
