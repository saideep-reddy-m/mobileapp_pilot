# Best Buy Slot Health Pipeline Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace creative-based Best Buy ad counting with a slot-health pipeline that certifies slot presence, rendering, dimensions, disclosure, and observable analytics.

**Architecture:** Keep the existing page sweep and raw evidence capture. Add reviewed slot catalogs, convert viewport records into creative-independent slot observations, track those observations sequentially across overlapping viewports, and emit a versioned slot-health report. Pixel health lives in `@mywright/core`, where `sharp` is already an owned dependency.

**Tech Stack:** TypeScript, Playwright Test, Mobilewright/mobilecli, `sharp`, JSON fixtures.

---

### Task 1: Define the slot contract and Home catalog

**Files:**
- Create: `e2e/src/lib/ad-slot.ts`
- Create: `e2e/src/lib/bestbuy-home-slot-catalog.ts`
- Create: `e2e/src/lib/ad-slot.test.ts`

**Step 1: Write failing contract/catalog tests**

Assert that the Home catalog contains five logical reference slots: one Marquee, two Panels, one Leaderboard, and one Sponsored Product Module. Assert that creative text is not a slot identity field.

```ts
expect(HOME_SLOT_CATALOG.map((slot) => slot.template)).toEqual([
  'marquee_320x50',
  'panel_300x250',
  'panel_300x250',
  'leaderboard_320x100',
  'sponsored_product_module',
]);
expect(buildSlotIdentity(HOME_SLOT_CATALOG[0], 1)).toBe('home:marquee:1');
```

**Step 2: Verify red**

Run:

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/ad-slot.test.ts
```

Expected: FAIL because the slot modules do not exist.

**Step 3: Implement the minimal types**

Define `AdSlotTemplate`, `AdSlotObservation`, `TrackedAdSlot`, `SlotHealthStatus`, `AnalyticsCheck`, and `buildSlotIdentity()`. Catalog selectors must use structural IDs and disclosure requirements only; do not add advertiser names.

**Step 4: Verify green and commit**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/ad-slot.test.ts
npm run lint
git add e2e/src/lib/ad-slot.ts e2e/src/lib/bestbuy-home-slot-catalog.ts e2e/src/lib/ad-slot.test.ts
git commit -m "feat: define Best Buy ad slot catalog"
```

### Task 2: Track slots across overlapping viewports

**Files:**
- Create: `e2e/src/lib/ad-slot-tracker.ts`
- Create: `e2e/src/lib/ad-slot-tracker.test.ts`
- Read fixture: `e2e/fixtures/bestbuy/live/bestbuy-home-20260716000647578/raw-placement-records.sanitized.json`

**Step 1: Write failing tracker tests**

Cover these cases independently:

- adjacent clipped observations with the same structural selector/template become one slot
- changing or removing creative text cannot affect slot identity
- two same-template slots in one viewport remain separate
- the same selector returning after a feed gap becomes a new ordinal slot
- observation order does not change stable output ordering

**Step 2: Verify red**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/ad-slot-tracker.test.ts
```

**Step 3: Implement sequential association**

Associate only when selector/template match, sweeps are adjacent, horizontal overlap is sufficient, and vertical displacement is consistent with scrolling. Close a track after a gap. Generate IDs from page, logical/template key, and encounter ordinal.

**Step 4: Verify corpus invariants and commit**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/ad-slot-tracker.test.ts e2e/src/lib/bestbuy-home-corpus.test.ts
npm run lint
git add e2e/src/lib/ad-slot-tracker.ts e2e/src/lib/ad-slot-tracker.test.ts
git commit -m "feat: track ad slots across page sweeps"
```

### Task 3: Add slot observations to `sweepPage()`

**Files:**
- Modify: `e2e/src/lib/page-sweep.ts`
- Modify: `e2e/src/lib/page-sweep.test.ts`
- Modify: `e2e/src/lib/bestbuy-home-corpus.test.ts`

**Step 1: Write failing additive-result tests**

Require `SweepResult.slotObservations` and `SweepResult.slots`. Preserve `rawPlacementRecords` and current grouped placements during migration so existing evidence consumers do not break.

**Step 2: Verify red**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/page-sweep.test.ts e2e/src/lib/bestbuy-home-corpus.test.ts
```

**Step 3: Implement observation conversion and tracking**

Convert each viewport's raw records without creative identity, append sweep index and bounds, then call the tracker after capture. Attach `<page>-slot-observations.json` and `<page>-slots.json`.

**Step 4: Verify and commit**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/page-sweep.test.ts e2e/src/lib/bestbuy-home-corpus.test.ts
npm run lint
git add e2e/src/lib/page-sweep.ts e2e/src/lib/page-sweep.test.ts e2e/src/lib/bestbuy-home-corpus.test.ts
git commit -m "feat: capture slot observations during sweeps"
```

### Task 4: Detect blank, clipped, overlapping, and incorrect-size slots

**Files:**
- Create: `packages/mywright-core/src/image-health.ts`
- Create: `packages/mywright-core/src/image-health.test.ts`
- Modify: `packages/mywright-core/src/index.ts`
- Create: `e2e/src/lib/ad-slot-health.ts`
- Create: `e2e/src/lib/ad-slot-health.test.ts`

**Step 1: Write failing image/geometry tests**

Generate small solid and varied PNG buffers with `sharp`. Require solid/near-solid crops to be blank, varied crops to be rendered, off-viewport bounds to be clipped, overlapping slots to be flagged, and material aspect-ratio mismatches to be incorrect-size.

**Step 2: Verify red**

```bash
npx playwright test --config=tests/mobilewright.config.ts packages/mywright-core/src/image-health.test.ts
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/ad-slot-health.test.ts
```

**Step 3: Implement minimal health checks**

Use pixel channel standard deviation and alpha coverage for blank detection. Keep thresholds exported and tested. Compare aspect ratio with tolerance rather than comparing design pixels directly to device pixels.

**Step 4: Verify and commit**

```bash
npx playwright test --config=tests/mobilewright.config.ts packages/mywright-core/src/image-health.test.ts
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/ad-slot-health.test.ts
npm run lint
git add packages/mywright-core/src/image-health.ts packages/mywright-core/src/image-health.test.ts packages/mywright-core/src/index.ts e2e/src/lib/ad-slot-health.ts e2e/src/lib/ad-slot-health.test.ts
git commit -m "feat: evaluate ad slot rendering health"
```

### Task 5: Emit the canonical slot-health report

**Files:**
- Create: `e2e/src/lib/ad-slot-report.ts`
- Create: `e2e/src/lib/ad-slot-report.test.ts`
- Modify: `e2e/src/android/bestbuy-home.test.ts`

**Step 1: Write failing report tests**

Require separate counts for expected slots, observed slots, raw records, creatives, and observations. Require every expected slot to have a health result and analytics states of `passed`, `failed`, or `not-observable`. Incomplete sweeps must mark missing-slot conclusions as uncertified.

**Step 2: Implement schema version 1**

Attach `bestbuy-home-slot-health-v1.json`. Keep the previous placement report temporarily for comparison, but make slot health the acceptance report.

**Step 3: Verify and commit**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/ad-slot-report.test.ts e2e/src/android/bestbuy-home.test.ts --list
npm run lint
git add e2e/src/lib/ad-slot-report.ts e2e/src/lib/ad-slot-report.test.ts e2e/src/android/bestbuy-home.test.ts
git commit -m "feat: report Best Buy ad slot health"
```

### Task 6: Determine analytics observability before page rollout

**Files:**
- Create: `e2e/src/lib/ad-analytics.ts`
- Create: `e2e/src/lib/ad-analytics.test.ts`
- Create: `memory/bestbuy-ad-analytics-observability.md`

**Step 1: Define the observer boundary**

Model impression and safe-click checks without assuming a transport. Unit-test event matching by slot ID/template and explicit `not-observable` behavior.

**Step 2: Run one Android feasibility probe**

Capture bounded `adb logcat` around one slot exposure and one safe ad click. Search for usable event names/placement identifiers. Do not install a proxy certificate or bypass TLS in this slice.

**Step 3: Record the evidence**

If matching events are visible, implement the log observer. Otherwise retain `not-observable` and document the exact missing access required. Do not block rendering certification on unavailable analytics.

**Step 4: Verify and commit**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/ad-analytics.test.ts
npm run lint
git add e2e/src/lib/ad-analytics.ts e2e/src/lib/ad-analytics.test.ts memory/bestbuy-ad-analytics-observability.md
git commit -m "feat: add ad analytics observation contract"
```

### Task 7: Certify Home once, then update rollout status

**Files:**
- Create on success: `e2e/fixtures/bestbuy/live/<run-id>/slot-health.json`
- Modify: `memory/bestbuy-home-ads-2026-07-14.md`
- Modify: `roadmap/05-bestbuy-skill-catalog.md`
- Modify: `roadmap/13-full-page-sweep.md`

**Step 1: Run all offline gates**

```bash
npm run lint
npm test
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/ad-slot.test.ts e2e/src/lib/ad-slot-tracker.test.ts e2e/src/lib/ad-slot-health.test.ts e2e/src/lib/ad-slot-report.test.ts e2e/src/lib/bestbuy-home-corpus.test.ts
find e2e/src -name '*.js'
```

Expected: all tests pass and `find` prints nothing.

**Step 2: Run exactly one Home certification**

Preflight mobilecli device ID, package, foreground launch, and one UI dump. Then run the 45-cap Home canary once. Do not rerun to chase rotating creatives.

```bash
MOBILEWRIGHT_DEVICE_ID=Small_Phone npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/android/bestbuy-home.test.ts -g "captures home page ad/promo placements"
```

**Step 3: Apply the gate**

Promote the result only when page completion is certified and every expected slot has an explicit health result. A missing expected slot may be a valid failure; an incomplete sweep is infrastructure-inconclusive.

**Step 4: Store evidence and commit**

```bash
npm run lint
git add e2e/fixtures/bestbuy/live/<run-id>/slot-health.json memory/bestbuy-home-ads-2026-07-14.md roadmap/05-bestbuy-skill-catalog.md roadmap/13-full-page-sweep.md
git commit -m "test: certify Best Buy home ad slots"
```

## Final Gate

Home is complete when one certified run reports slot health without using advertiser names as identity. PLP work starts only after this gate. The same pipeline is then reused for PLP, PDP, cart, and store by adding page catalogs and navigation scenarios rather than rewriting detection.
