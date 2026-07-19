# Best Buy Android commerce recon - 2026-07-18

## Run scope

- Device: `Small_Phone` Android emulator, 720x1280 screenshot surface
- App: `com.bestbuy.android`
- Driver: patched local `mobilecli` plus ADB input/screenshot commands
- Routes exercised: Home -> Top Deals; Home search -> `laptop` PLP -> product PDP
- Purpose: learn live layout and selectors before building durable emulator tests

This was exploratory runtime validation, not a complete ad inventory or an
acceptance run. Screenshots and UI trees were captured under `/tmp` with the
`bestbuy-recon-*` prefix and are not durable CI artifacts.

## Top Deals

Top Deals is a campaign/browse page rather than a product-list page.

- Entry selector: `Utility-Nav-Button-Top Deals-TestID`
- Page identity: `UnifiedDealsView-Container-TestID` plus visible `Top Deals`
- Initial native structure: `CategoriesComponent-TestID` containing repeated
  `SaleEventCategoryCard-Touchable-TestID` cards
- Campaign body: `HeroV2-Container-TestID` ->
  `OpenWebView-Container-TestID`
- Persistent chrome: unified header and six bottom tabs

Observed categories included Apple, Exclusive Member Deals, and Back to School
Deals. The campaign web view can intercept taps and Android Back. Tests should
assert the destination page identity after every navigation rather than assuming
Back returned Home. Do not treat the campaign hero as a PLP product grid.

## Laptop PLP

The PLP has three readiness stages:

1. Search overlay is visible and accepts input.
2. Native PLP chrome appears with availability and filters.
3. Results hydrate and indexed product cards appear.

Stage 2 arrived well before stage 3 in this run. Product cards were not usable
until roughly 80 seconds after submitting `laptop`.

Stable structure:

- Root: `PromoPLPRootSection-TestID`
- Scroll surface: `PromoPLPProductListSection-TestID`
- Header campaign slot: `UnifiedPLPHeaderAdContainer-TestID` ->
  `UnifiedPLPBannerAdContainer-TestID`
- Availability: `PromoPLPAvailabilityBannerSection-TestID`
- Filter/sort: `PromoPLPFilterSortChicletButton-TestID`
- Quick filters: repeated `PromoPLPQuickFilterTestID`
- Result count: `PlpTitleSectionView-TestID`; observed `"laptop" (6780)`
- Products: indexed `PromoPLPProductListItem-TestID-0`, `-1`, `-2`, ...
- Product title section: `PlpTitleSectionView-TestID` inside each card
- Sponsored disclosure: `rn-sponsored`, text `Sponsored`, inside product 0
- Purchase control: `Add-To-Cart-Button-TestID`

The indexed product ID is card identity, not proof that the card is sponsored.
The disclosure node must be inside that card before classifying it as a sponsored
product. Partially visible next cards appeared with very small heights at viewport
edges; they are fragments and must not create new placement observations.

Recommended first PLP test:

1. Submit `laptop` and wait for `PromoPLPProductListItem-TestID-0`.
2. Assert result count, availability, filter/sort, and at least one product card.
3. Associate every `rn-sponsored` node with its nearest indexed product ancestor.
4. Sweep with no-scroll-progress termination and capture product/ad evidence.
5. Open a fully visible product title and assert PDP identity.

## PDP

The opened product was Dell Plus 16, SKU `11956308`, sold by marketplace seller
PC Heaven.

Stable upper-page structure:

- Scroll surface: `Unified-PDP-List-TestID`
- Breadcrumb: `Unified-PDP-Bread-Crumb-Section-Container-TestID`
- Header: `Unified-PDP-Header-Section-Container-TestID`
- Title: `Product-Details-Title-TestID`
- Model and SKU: `Product-Details-Model-TestID`, `Product-Details-Sku-TestID`
- Reviews: `Unified-PDP-Review-Stat-Section-Container-TestID`
- Marketplace seller: `MPX-Seller-Detail-PDP-Header-TestID`
- Media: `Unified-PDP-Media-Gallery-Container-TestID`
- Variations: `Unified-PDP-Product-Variations-Container-TestID`
- Fulfillment: `Fulfillment-Selector-Header-View-TestID`

Observed section order was title/reviews/seller, media, price/financing, variants,
key accessories, availability/fulfillment, seller details, offers, sponsored
related item, highlights, tabs/specifications/features/Q&A/manufacturer content,
and buying-guide content.

The sponsored related-item placement is:

- Slot: `SponsoredSpotlight-Container-TestID`
- Product: `SponsoredSpotlight-Product-Container-TestID`
- Disclosure: `Sponsored` is included in the product container's accessible label

This live identity supersedes the design-time `Sponsored-PDP-Trench-TestID`
placeholder used in early unit fixtures. Before changing shared fixtures, capture
at least one more PDP to determine whether Spotlight is the only production PDP
sponsored template or one of several variants.

The header and bottom tabs remain fixed. Farther down, a sticky product-detail tab
row and floating Add to cart button appear. All four are chrome and must be excluded
from sweep fingerprints and placement geometry.

Recommended first PDP test:

1. Assert `Unified-PDP-List-TestID`, title, and non-empty SKU.
2. Capture seller type because marketplace and Best Buy-owned PDPs can differ.
3. Sweep sections while excluding fixed/sticky chrome.
4. Count `SponsoredSpotlight-Container-TestID` as a named singleton placement and
   preserve its child product/disclosure as evidence.
5. Report a partially visible Spotlight as a fragment, never as another slot.

## Follow-up order

1. Add a short guarded Android route smoke: Home search -> hydrated PLP -> PDP.
2. Add separate Top Deals structure coverage; do not reuse PLP assertions.
3. Capture a Best Buy-sold PDP and one more marketplace PDP to compare templates.
4. Only then add PLP/PDP full sweeps and inventory baselines to chapter 14.

## Real-device smoke result

The guarded route test passed on the connected Pixel 8a (`52211JEKB04003`),
Android 15, Best Buy `26.7.10`:

- Total test duration: 76.4 seconds
- Home ready: 5.8 seconds
- Hydrated sponsored laptop PLP card: 41.0 seconds
- PDP title and SKU ready: 56.5 seconds
- PDP sponsored Spotlight visible: 75.2 seconds
- Opened PDP: ASUS Vivobook 16 bundle, SKU `12505465`
- Sponsored related item: ASUS TUF Gaming A16

The first run exposed a selector error: tapping the Home search field replaces it
with an overlay field identified as `rn-searchBar`; the Home field cannot be
reused for typing. `Cancel-TestID` is the overlay readiness anchor.

The marketplace seller name PC Heaven was visible in screenshots, but the UI tree
exposed `MPX-Seller-Detail-PDP-Header-TestID` without text or children in the
captured initial tree. The smoke report keeps seller `null`; pixel-visible text is
not promoted to structured evidence without OCR or a later hydrated tree.
