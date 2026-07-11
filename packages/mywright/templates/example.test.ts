// this is a skeleton test for mywright (see https://github.com/mobile-next/mywright/blob/main/README.md)
// for documentation see: https://mywright.dev/docs/
// for agent skill see: https://github.com/mobile-next/mywright-skill
import { test, expect } from '@mywright/test';

test('app launches and shows home screen', async ({ screen, device }) => {
  await expect(screen.getByText('Welcome')).toBeVisible();
});
