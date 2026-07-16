# Slot Identity And Geometry Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make Best Buy ad slot and placement counts stable across device density, viewport fragments, transient observation gaps, and rotating duplicate accessibility nodes.

**Architecture:** Introduce one geometry module for normalization, visibility, overlap, banding, and best-observation selection. Slot observations retain structural identity independently from template classification; the tracker associates by structural identifier and horizontal band, tolerates bounded gaps, deduplicates same-sweep nodes, and chooses template properties from the best non-fragment observation. Placement continuity adopts the same geometry and gap rules, after which reports consume the shared best-observation result.

**Tech Stack:** TypeScript, Playwright Test, Mobilewright/mobilecli, sanitized Best Buy Home corpus.

---

### Task 1: Create The Shared Sweep Geometry Contract

**Files:**
- Create: `e2e/src/lib/sweep-geometry.ts`
- Create: `e2e/src/lib/sweep-geometry.test.ts`

**Step 1: Write failing tests**

Cover these independent behaviors:

- `normalizeBounds({ width: 560, height: 88 }, 1.75)` returns `320x50.285...` logical points.
- `touchesVerticalEdge()` detects top and bottom fragments with a small tolerance.
- `horizontalBand()` is stable when x/width shift by a few pixels but differs for left and right columns.
- `bestObservation()` rejects fragments when a non-fragment exists, then chooses highest visible fraction and largest area.
- `horizontalOverlap()`, `overlapFraction()`, `area()`, `unique()`, and `slug()` preserve current behavior.

**Step 2: Verify red**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/sweep-geometry.test.ts
```

Expected: FAIL because `sweep-geometry.ts` does not exist.

**Step 3: Implement the minimal shared helpers**

Use independent x/y density normalization only for logical-size classification. Keep raw runtime bounds for screenshot cropping and scroll displacement. Define a small `GeometryObservation` interface so slot, placement, health, and report code can share `bestObservation()`.

**Step 4: Verify and commit**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/sweep-geometry.test.ts
npm run lint
git add e2e/src/lib/sweep-geometry.ts e2e/src/lib/sweep-geometry.test.ts
git commit -m "refactor: centralize sweep geometry"
```

### Task 2: Normalize Slot Classification And Mark Fragments

**Files:**
- Modify: `e2e/src/lib/ad-slot.ts`
- Modify: `e2e/src/lib/page-sweep.ts`
- Modify: `e2e/src/lib/page-sweep.test.ts`
- Modify: `e2e/src/lib/bestbuy-home-corpus.test.ts`

**Step 1: Write failing tests**

Require a raw `560x88` display node at `scale: 1.75` to classify as `marquee_320x50` by measured logical dimensions. Require an edge-touching observation to carry `fragment: true`, and require ratio-only fallback to remain `unknown` instead of forcing a concrete template.

**Step 2: Verify red**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/page-sweep.test.ts e2e/src/lib/bestbuy-home-corpus.test.ts
```

**Step 3: Implement minimal observation metadata**

Add `fragment` and `horizontalBand` to `AdSlotObservation`. Classify candidates by normalized width/height against catalog-owned `expectedSize` with explicit tolerance. A fragment may carry a structural candidate but cannot choose a display template; it must wait for tracking to supply the property from a full observation.

**Step 4: Verify and commit**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/page-sweep.test.ts e2e/src/lib/bestbuy-home-corpus.test.ts
npm run lint
git add e2e/src/lib/ad-slot.ts e2e/src/lib/page-sweep.ts e2e/src/lib/page-sweep.test.ts e2e/src/lib/bestbuy-home-corpus.test.ts
git commit -m "fix: normalize slot classification geometry"
```

### Task 3: Track Structural Slots Independent Of Template

**Files:**
- Modify: `e2e/src/lib/ad-slot.ts`
- Modify: `e2e/src/lib/ad-slot-tracker.ts`
- Modify: `e2e/src/lib/ad-slot-tracker.test.ts`
- Modify: `e2e/src/lib/ad-slot-report.ts`
- Modify: `e2e/src/lib/ad-slot-report.test.ts`

**Step 1: Write failing tracker tests**

Cover:

- the same selector/band with panel, unknown, and marquee observations remains one slot;
- one missing sweep still associates when the later displacement is plausible;
- a gap beyond the configured tolerance starts a new slot;
- duplicate/nested same-sweep observations collapse before association;
- two real same-sweep slots with the same selector and band remain separate;
- the final slot template/logical name comes from the best non-fragment observation.

**Step 2: Verify red**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/ad-slot-tracker.test.ts e2e/src/lib/ad-slot-report.test.ts
```

**Step 3: Implement structural identity**

Remove template and logical name from continuity matching. Match page + structural identifier + horizontal band, bounded sweep gap, horizontal overlap, and plausible vertical displacement. Build runtime IDs from a slugged structural identifier, band, and encounter ordinal. Preserve catalog/report binding as separate expected-slot matching rather than using runtime slot IDs as catalog keys.

**Step 4: Verify corpus invariants and commit**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/ad-slot-tracker.test.ts e2e/src/lib/ad-slot-report.test.ts e2e/src/lib/bestbuy-home-corpus.test.ts
npm run lint
git add e2e/src/lib/ad-slot.ts e2e/src/lib/ad-slot-tracker.ts e2e/src/lib/ad-slot-tracker.test.ts e2e/src/lib/ad-slot-report.ts e2e/src/lib/ad-slot-report.test.ts
git commit -m "fix: track slots by structural identity"
```

### Task 4: Make Placement Continuity Survive Gaps

**Files:**
- Modify: `e2e/src/lib/page-sweep.ts`
- Modify: `e2e/src/lib/page-sweep.test.ts`
- Modify: `e2e/src/lib/ad-placement-group.ts`
- Modify: `e2e/src/lib/ad-placement-group.test.ts`

**Step 1: Write failing tests**

Require a placement that disappears for one sweep and returns with the same structural identifier/band to remain one module. Require text-less display banners to merge without creative text, while two genuinely separate same-sweep modules remain separate.

**Step 2: Verify red**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/page-sweep.test.ts e2e/src/lib/ad-placement-group.test.ts
```

**Step 3: Implement bounded run-global matching**

Use structural identifier + horizontal band as the primary continuity key, allow a two-sweep gap, and keep one-to-one matching within each sweep. Creative text remains evidence only.

**Step 4: Verify and commit**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/page-sweep.test.ts e2e/src/lib/ad-placement-group.test.ts
npm run lint
git add e2e/src/lib/page-sweep.ts e2e/src/lib/page-sweep.test.ts e2e/src/lib/ad-placement-group.ts e2e/src/lib/ad-placement-group.test.ts
git commit -m "fix: preserve placement identity across gaps"
```

### Task 5: Replace Geometry Duplicates In Consumers

**Files:**
- Modify: `e2e/src/lib/ad-slot-health.ts`
- Modify: `e2e/src/lib/ad-slot-report.ts`
- Modify: `e2e/src/lib/ad-placement-group.ts`
- Modify: `e2e/src/lib/page-sweep.ts`
- Modify tests beside each consumer

**Step 1: Add regression assertions**

Assert health and report select the same best non-fragment bounds and no longer emit `clipped` solely from viewport-edge fragments.

**Step 2: Replace private helpers**

Import the shared `area`, `bestObservation`, `horizontalOverlap`, `overlapFraction`, `unique`, and `slug`. Delete private variants only after behavior tests are green.

**Step 3: Verify and commit**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib
npm run lint
git add e2e/src/lib
git commit -m "refactor: share slot and placement geometry"
```

### Task 6: Remove Duplicate Display-Size Ownership

**Files:**
- Modify: `e2e/src/lib/ad-placement.ts`
- Modify: `e2e/src/lib/ad-placement.test.ts`
- Modify: `e2e/src/lib/bestbuy-home-slot-catalog.ts`
- Modify dependent tests

**Step 1: Write failing ownership tests**

Require raw capture to identify display-ad evidence without assigning a design template from hard-coded dimensions. Require catalog classification to remain the only source of concrete display format names.

**Step 2: Remove `isApproxSize()` display classification**

Raw records use `unknown` for generic display nodes and retain sponsored-module structural classification. Concrete display templates are assigned only by catalog-aware observation classification.

**Step 3: Verify and commit**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib
npm run lint
git add e2e/src/lib/ad-placement.ts e2e/src/lib/ad-placement.test.ts e2e/src/lib/bestbuy-home-slot-catalog.ts
git commit -m "refactor: make slot catalog own display sizes"
```

### Task 7: Verify Corpus, Update Build Status, And Close Step 14.7.1

**Files:**
- Modify: `roadmap/13-full-page-sweep.md`
- Modify: `roadmap/14-trustworthy-measurement.md`
- Modify: `roadmap/07-milestones.md`
- Modify if findings change: `roadmap/08-risks.md`

**Step 1: Run all gates**

```bash
npm run lint
npm test
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib
find e2e/src -name '*.js'
```

Expected: lint and tests pass; `find` prints nothing.

**Step 2: Compare the sanitized Home corpus**

Record before/after raw, placement, slot, and creative counts. Do not call the new count correct until Task 14.7.2 adds the human-counted baseline; describe it as structurally deduplicated but not yet calibrated.

**Step 3: Update roadmap status blocks in the same change**

Mark identity/geometry implementation built and unit/corpus covered. Keep chapter 14 overall in progress and set §14.7 step 2 as next. Preserve any unresolved uncertainty explicitly.

**Step 4: Commit**

```bash
git add roadmap/07-milestones.md roadmap/08-risks.md roadmap/13-full-page-sweep.md roadmap/14-trustworthy-measurement.md
git commit -m "docs: advance trustworthy measurement to calibration"
```
