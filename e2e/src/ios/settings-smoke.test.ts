import { test, expect } from '@mywright/test';

const SETTINGS_BUNDLE_ID = 'com.apple.Preferences';

test.use({ platform: 'ios' });

test('opens Settings and exposes the main settings list', async ({ device, screen }) => {
  await device.terminateApp(SETTINGS_BUNDLE_ID).catch(() => {});
  await device.launchApp(SETTINGS_BUNDLE_ID, { noWaitAfter: true });

  await expect(screen.getByLabel('General')).toBeVisible({ timeout: 10_000 });
});

test('captures a Settings screenshot from the simulator', async ({ device, screen }) => {
  await device.terminateApp(SETTINGS_BUNDLE_ID).catch(() => {});
  await device.launchApp(SETTINGS_BUNDLE_ID, { noWaitAfter: true });

  const screenshot = await screen.screenshot();
  expect(screenshot.length).toBeGreaterThan(4096);
  expect(screenshot.slice(0, 8)).toEqual(
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
  );
});
