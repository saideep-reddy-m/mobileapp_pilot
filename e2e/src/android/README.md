# Android Best Buy validation instructions

## Chapter 14.3 report v2 validation

Report v2 replaces v1 because v1 could certify observed slots from incomplete,
inferred, or crop-less evidence. The unit contract is implemented; the live result
must still be validated on Android before chapter 14.3 is called live-green.

### Prepare the emulator

```bash
$HOME/Library/Android/sdk/emulator/emulator -avd Small_Phone
PATH="$HOME/Library/Android/sdk/platform-tools:$PATH" \
  mobilecli devices --platform android --verbose
mobilecli server start --listen 127.0.0.1:12000
```

MobileCLI must report the emulator ID as `Small_Phone`. Confirm Best Buy is
installed as `com.bestbuy.android`.

### Run the live Home validation

Run from the repository root:

```bash
PATH="$HOME/Library/Android/sdk/platform-tools:$PATH" \
BESTBUY_CALIBRATION_CAPTURE=1 \
MOBILEWRIGHT_DEVICE_ID=Small_Phone \
MOBILEWRIGHT_DRIVER=mobilecli \
npx playwright test \
  --config=e2e/mobilewright.config.ts \
  --project=android \
  e2e/src/android/bestbuy-home.test.ts \
  -g "captures home page ad/promo placements"
```

### Required result checks

Open the test's `bestbuy-home-slot-health-v2.json` attachment and verify:

1. `schemaVersion` is `2`.
2. `completion.complete` is `true` with a trusted end reason.
3. Every slot has `confidence` equal to `measured`, `inferred`, or `unknown`.
4. Every slot with `health.conclusionCertified: true` is `measured`.
5. Every observed `measured` slot has a complete observation and `-crop.png`
   evidence.
6. Every `inferred` or `unknown` slot has
   `health.conclusionCertified: false` and an explicit reason.
7. Analytics stays `not-observable` unless separate analytics instrumentation
   supplies evidence.

Record the run ID, app version, completion reason, confidence counts, certified
count, and any failing slot reasons in the chapter 14 build-status block. A green
test without these checks is not sufficient validation.

## PLP, PDP, and Top Deals emulator recon

The 2026-07-18 `Small_Phone` run established selectors and page structure for
future native Android tests. The complete evidence and proposed assertions are in
`memory/bestbuy-android-commerce-recon-2026-07-18.md`.

Key constraints:

- Search opens an overlay before accepting text. Wait for the overlay and keyboard,
  then type; input sent immediately after tapping the Home search field can be lost.
- The laptop PLP displayed native chrome within about 15 seconds, but product data
  took about 80 seconds to hydrate in this run. Page-ready must require an indexed
  product card, not only `PromoPLPRootSection-TestID`.
- Top Deals is a campaign page, not a PLP. It combines a native category rail with
  large `OpenWebView-Container-TestID` campaign surfaces. Embedded content can
  consume taps and back navigation.
- PDP lower-page tests must exclude the sticky product-detail tab row, floating
  Add to cart button, native header, and bottom navigation from placement counting.
- The live PDP sponsored placement uses `SponsoredSpotlight-Container-TestID` and
  `SponsoredSpotlight-Product-Container-TestID`; do not use the roadmap's former
  `Sponsored-PDP-Trench-TestID` placeholder as a selector.

### Run the guarded commerce smoke on a real Android device

Authorize USB debugging and confirm both ADB and MobileCLI report the device
online. Then run:

```bash
PATH="/tmp/mobilecli-bin:$HOME/Library/Android/sdk/platform-tools:$PATH" \
BESTBUY_COMMERCE_SMOKE=1 \
MOBILEWRIGHT_DEVICE_ID=52211JEKB04003 \
MOBILEWRIGHT_DRIVER=mobilecli \
npx playwright test \
  --config=e2e/mobilewright.config.ts \
  --project=android \
  e2e/src/android/bestbuy-commerce-smoke.test.ts
```

The report should contain paired Home, PLP, initial PDP and sponsored-Spotlight
screenshots/trees plus `bestbuy-commerce-smoke-report.json`. The test is skipped
without `BESTBUY_COMMERCE_SMOKE=1` so default suites do not reserve hardware or
wait through live PLP hydration.

2026-07-18 Pixel 8a result: passed in 76.4 seconds on Best Buy `26.7.10`.
Home was ready at 5.8s, the sponsored PLP card at 41.0s, PDP SKU `12505465` at
56.5s, and the sponsored Spotlight at 75.2s. The Search overlay uses
`rn-searchBar`, not the Home header's `UnifiedHeader-SearchField-TestID`.
The marketplace seller name was visible in the screenshot, but the PDP tree
exposed an empty `MPX-Seller-Detail-PDP-Header-TestID`; the report therefore
leaves `seller` null instead of inferring it from pixels.
