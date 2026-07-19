# Best Buy Android Home Ads Run - 2026-07-12

## Goal

Verify whether the Best Buy Android app home page exposes at least five ad or sponsored placements that Mywright can detect from the emulator.

## Environment

- Repo: `/Users/adhiivarma/git_repos/AI Projects/mywright`
- Device: Android emulator `Small_Phone`
- App package: `com.bestbuy.android`
- Driver: `mobilecli`
- Android SDK tools were available at:
  - `$HOME/Library/Android/sdk/platform-tools`
  - `$HOME/Library/Android/sdk/emulator`
- Repo-local CLI was used from:
  - `node_modules/.bin/mobilecli`

## Commands Run

Checked emulator/device visibility:

```bash
PATH="$PWD/node_modules/.bin:$PATH:$HOME/Library/Android/sdk/platform-tools:$HOME/Library/Android/sdk/emulator" mobilecli devices
```

Ran the existing Best Buy Android home test suite:

```bash
PATH="$PWD/node_modules/.bin:$PATH:$HOME/Library/Android/sdk/platform-tools:$HOME/Library/Android/sdk/emulator" \
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/android/bestbuy-home.test.ts
```

Captured additional home-feed evidence by launching the app, scrolling valid screen coordinates, dumping UI trees, and taking screenshots with `mobilecli`.

## Test Result

The existing suite passed:

```text
2 passed (28.9s)
```

Covered tests:

- `home navigation is stable on launch`
- `captures home page ad/promo placements`

## Five-Ad Finding

The current formal test captures artifacts but does not yet assert that five ads must be present. After the test run, a separate extraction over captured UI trees found five sponsored/ad placements:

1. `home_custom_sponsored_banner_1`
2. `home_custom_sponsored_banner_2`
3. `home_featured_products_sponsored_carousel`
4. `home_featured_products_sponsored_product_1`
5. `home_featured_products_sponsored_product_2`

Generated evidence:

- `/tmp/mywright-bestbuy-home-ads/five-ad-findings.json`
- `/tmp/mywright-bestbuy-home-ads/scrolls-valid/screen-8.png`
- `/tmp/mywright-bestbuy-home-ads/scrolls-valid/screen-12.png`
- `/tmp/mywright-bestbuy-home-ads/scrolls-valid/screen-13.png`
- `/tmp/mywright-bestbuy-home-ads/scrolls-valid/ui-*.json`

## Issues Found

1. The existing Best Buy Android home test does not enforce the requirement "home page must have five ads". It only verifies home state and captures ad/promo artifacts.
2. Passing Playwright tests do not keep attached artifacts in an easy per-suite report folder by default with the current run mode.
3. `adb` and `mobilecli` were not on the shell `PATH`; the run required adding Android SDK paths and `node_modules/.bin`.
4. Initial swipe coordinates were invalid for the 720x1280 emulator screen, so the app did not scroll. Valid coordinates like `520,1120,520,380` were required.
5. Some Best Buy creative modules are opaque or partially opaque in the native tree, especially banner/webview-style modules. Screenshots remain necessary evidence alongside accessibility-tree extraction.

## Next Repair

Move the five-placement extraction into `e2e/src/android/bestbuy-home.test.ts` so the suite fails when fewer than five sponsored/ad placements are found. The suite should also attach a single structured report JSON containing:

- suite name
- status
- ads found count
- placement names
- bounds
- source screen index
- screenshot paths
- expected analytics events

