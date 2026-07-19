// This is a skeleton test for Mywright.
// for documentation see: https://mywright.dev/docs/
// Repository: https://github.com/AADHIIII/mobileapp_pilot
import { test, expect } from '@mywright/test';

test('app launches and shows home screen', async ({ screen, device }) => {
  await expect(screen.getByText('Welcome')).toBeVisible();
});
