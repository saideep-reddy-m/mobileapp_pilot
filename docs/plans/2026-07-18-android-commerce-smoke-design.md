# Android Commerce Smoke Design

## Goal

Add one opt-in Playwright test that proves a real Android device can navigate the
Best Buy app from Home through a hydrated laptop PLP to a PDP and retain useful
evidence for failures and future ad testing.

## Scope

The test runs only when `BESTBUY_COMMERCE_SMOKE=1`. It launches
`com.bestbuy.android`, opens the native search overlay, submits `laptop`, waits
for indexed PLP results, validates the sponsored-product relationship, opens a
fully visible product, and validates the PDP identity and sponsored Spotlight.

Top Deals is intentionally excluded. Recon showed it is a separate campaign and
web-view surface, so it needs its own smoke test rather than PLP assertions.

## Runtime design

- Select the physical device through `MOBILEWRIGHT_DEVICE_ID`.
- Gate Home on `UnifiedHeader-SearchField-TestID`.
- Tap once to open the search overlay, then fill the overlay field and submit
  with `device.driver.pressKeys(['enter'])`.
- Allow up to 120 seconds for `PromoPLPProductListItem-TestID-0`; native PLP
  chrome alone is not readiness.
- Read the hydrated tree and verify that `rn-sponsored` belongs to an indexed
  product-card subtree.
- Tap a fully visible product title and wait for `Unified-PDP-List-TestID` plus
  a non-empty SKU.
- Scroll only as far as needed to find `SponsoredSpotlight-Container-TestID`.

## Evidence and failure behavior

Attach Home, PLP and PDP screenshots and trees plus a compact JSON report with
query, elapsed navigation times, observed selectors, SKU, seller and sponsored
placement state. A timeout should identify the failed stage and retain the latest
available screenshot/tree through normal Playwright failure artifacts.

This is route and selector validation, not a complete placement inventory. Full
PLP/PDP sweeps remain gated on additional PDP template reconnaissance.
