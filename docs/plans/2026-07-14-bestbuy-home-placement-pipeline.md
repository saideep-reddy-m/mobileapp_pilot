# Best Buy Home Placement Pipeline Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Convert raw Best Buy Home accessibility matches into trustworthy ad modules, produce recoverable long-sweep reports, and promote the verified structural knowledge into a reviewed Home page skill.

**Architecture:** Preserve source-node evidence during detection, group related nodes into one module inside each viewport, then deduplicate modules across overlapping viewports while retaining every creative. `sweepPage()` will emit a versioned report that distinguishes complete, truncated, loading, and infrastructure-failed runs. A Home skill is generated only after the grouped golden fixture and a post-fix Android canary pass; rotating advertiser copy never becomes a page signature.

**Tech Stack:** TypeScript, Playwright Test, Mywright `ViewNode`/Android mobilecli driver, JSON report artifacts, `@mywright/skills` schema and generator.

---

## Scope and gates

This plan covers placement detection and reporting on the Best Buy Android Home page. It does not implement analytics proxying, impression/click assertions, PLP/PDP traversal, or visual OCR. Those depend on this placement model and remain later roadmap work.

Promotion gates:

1. A checked-in synthetic topology fixture reproduces the observed 24-record shape and deterministically groups it into 5 placement modules and 6 creatives; it is labeled synthetic because the original raw artifact was not retained.
2. Loading skeletons never produce a successful/completed sweep.
3. Infrastructure failures are reported as incomplete and never interpreted as “no more ads.”
4. The post-fix Android Home canary completes with grouped evidence before `home.skill.json` is added.
5. The skill contains structural selectors only; advertiser names, offer text, and exact runtime bounds remain run evidence.

### Task 1: Preserve source evidence in raw placement records

**Files:**
- Modify: `e2e/src/lib/ad-placement.ts`
- Modify: `e2e/src/lib/ad-placement.test.ts`

**Step 1: Write the failing source-evidence test**

Add a test asserting that a detected record retains the node identifier, resource ID, ancestry path, and evidence reasons:

```ts
expect(placements[0]).toMatchObject({
  source: {
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    resourceId: null,
    ancestry: ['HomeRoot-TestID'],
  },
  evidence: ['ad-identifier'],
});
```

Add a second fixture where `Sponsored-Layout-Container-TestID` owns two carousel children. Assert that each record has a shared sponsored ancestor in `source.ancestry`.

**Step 2: Run the focused test and confirm it fails**

Run:

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/ad-placement.test.ts
```

Expected: FAIL because `AdPlacementRecord` does not expose source or evidence fields.

**Step 3: Add explicit raw evidence types**

Add these types without changing grouping behavior yet:

```ts
export type AdEvidenceReason =
  | 'ad-identifier'
  | 'sponsored-identifier'
  | 'sponsored-label'
  | 'promoted-label';

export interface AdSourceEvidence {
  identifier: string | null;
  resourceId: string | null;
  ancestry: string[];
}

export interface AdPlacementRecord {
  // existing fields remain
  source: AdSourceEvidence;
  evidence: AdEvidenceReason[];
}
```

Replace the current flatten-only mapping with a traversal that carries identifier/resource-ID ancestry. Keep `flattenTree()` exported for existing callers.

**Step 4: Run focused tests**

Run the command from Step 2.

Expected: all ad-placement tests pass, including existing banner and sponsored-carousel coverage.

**Step 5: Commit**

```bash
git add e2e/src/lib/ad-placement.ts e2e/src/lib/ad-placement.test.ts
git commit -m "feat: preserve ad placement source evidence"
```

### Task 2: Group raw nodes into one viewport placement module

**Files:**
- Create: `e2e/src/lib/ad-placement-group.ts`
- Create: `e2e/src/lib/ad-placement-group.test.ts`
- Modify: `e2e/src/lib/ad-placement.ts`

**Step 1: Write failing grouping tests**

Cover these cases with synthetic `AdPlacementRecord` fixtures:

1. Sponsored container + Sponsored label + two product children becomes one module with two creatives.
2. A banner node without visible Sponsored text remains one display module when it has an ad identifier.
3. Nearby independent Panel modules do not merge.
4. A clipped child and its full parent become one module whose bounds are the parent bounds.

Assert the core result shape:

```ts
expect(modules).toEqual([
  expect.objectContaining({
    moduleId: expect.any(String),
    placementType: 'sponsored_recommendation',
    format: 'sponsored_product_module',
    confidence: 'confirmed',
    creatives: [
      expect.objectContaining({ text: 'Microsoft - Surface Laptop' }),
      expect.objectContaining({ text: 'Lenovo - Yoga 7i 2-in-1' }),
    ],
    sourceRecordCount: 3,
  }),
]);
```

**Step 2: Run the new test and confirm it fails**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/ad-placement-group.test.ts
```

Expected: FAIL because the grouping module does not exist.

**Step 3: Define the grouped model**

Implement:

```ts
export type PlacementConfidence = 'confirmed' | 'probable' | 'unknown-sponsored';

export interface AdCreative {
  key: string;
  text: string;
  bounds: Bounds;
  sourceIdentifiers: string[];
}

export interface AdPlacementModule {
  moduleId: string;
  screen: string;
  query: string;
  placementType: AdPlacementType;
  format: AdFormat;
  confidence: PlacementConfidence;
  disclosurePresent: boolean;
  bounds: Bounds;
  creatives: AdCreative[];
  sourceRecordCount: number;
  evidence: AdEvidenceReason[];
}

export function groupViewportPlacements(records: AdPlacementRecord[]): AdPlacementModule[];
```

Grouping precedence:

1. Shared sponsored/ad ancestor.
2. Candidate bounds containment with horizontal overlap of at least 50%.
3. Sponsored label within 80 px above a candidate module.
4. Otherwise keep independent records separate.

Do not merge solely because two records share creative words or are near each other vertically.

Confidence rules:

- `confirmed`: dedicated ad/sponsored identifier or visible Sponsored/Promoted disclosure.
- `probable`: dimensions/content match a known design format but direct ad evidence is only on an associated node.
- `unknown-sponsored`: sponsored evidence exists but no supported format can be assigned.

**Step 4: Run the grouping tests**

Run the command from Step 2.

Expected: all grouping tests pass.

**Step 5: Run both placement suites**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/ad-placement.test.ts e2e/src/lib/ad-placement-group.test.ts
```

Expected: all tests pass.

**Step 6: Commit**

```bash
git add e2e/src/lib/ad-placement.ts e2e/src/lib/ad-placement-group.ts e2e/src/lib/ad-placement-group.test.ts
git commit -m "feat: group ad nodes into placement modules"
```

### Task 3: Deduplicate modules across overlapping viewports

**Files:**
- Modify: `e2e/src/lib/page-sweep.ts`
- Modify: `e2e/src/lib/page-sweep.test.ts`
- Modify: `e2e/src/lib/ad-placement-group.ts`
- Modify: `e2e/src/lib/ad-placement-group.test.ts`

**Step 1: Write failing overlap tests**

Add a sweep sequence where the same Panel appears clipped in viewport 7 and fully in viewport 8. Assert one module with `firstSweepIndex: 7`, `lastSweepIndex: 8`, and both observations.

Add a sponsored product module whose second creative becomes visible on the next sweep. Assert one module with two creatives, not two modules.

Add two identical banners separated by unrelated content and different structural anchors. Assert they remain two modules.

**Step 2: Run tests and confirm failure**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/page-sweep.test.ts e2e/src/lib/ad-placement-group.test.ts
```

Expected: FAIL because `SweepResult.placements` still contains raw records and dedupe keys use label/text/size only.

**Step 3: Introduce swept module observations**

Use this result model:

```ts
export interface SweptPlacementModule extends AdPlacementModule {
  firstSweepIndex: number;
  lastSweepIndex: number;
  observations: Array<{
    sweepIndex: number;
    bounds: Bounds;
    visibleFraction: number;
  }>;
}

export interface SweepResult {
  placements: SweptPlacementModule[];
  rawPlacementRecordCount: number;
  creativeCount: number;
  // existing sweep/end/tree fields remain
}
```

Per viewport, call `captureAdPlacementsFromTree()`, then `groupViewportPlacements()`. Merge adjacent-sweep modules by structural evidence, compatible format/type, horizontal overlap, and creative overlap. Never use changing `y` as identity.

Calculate `visibleFraction` as the intersection of module bounds with the content viewport divided by module area, clamped to `[0, 1]`.

**Step 4: Run focused tests**

Run the command from Step 2.

Expected: all grouping and sweep tests pass.

**Step 5: Commit**

```bash
git add e2e/src/lib/page-sweep.ts e2e/src/lib/page-sweep.test.ts e2e/src/lib/ad-placement-group.ts e2e/src/lib/ad-placement-group.test.ts
git commit -m "feat: dedupe ad modules across page sweeps"
```

### Task 4: Emit a versioned, useful sweep report

**Files:**
- Create: `e2e/src/lib/ad-sweep-report.ts`
- Create: `e2e/src/lib/ad-sweep-report.test.ts`
- Modify: `e2e/src/lib/page-sweep.ts`
- Modify: `e2e/src/lib/page-sweep.test.ts`
- Modify: `e2e/src/android/bestbuy-home.test.ts`

**Step 1: Write the failing report test**

Assert that report generation separates counts and completion state:

```ts
expect(report).toMatchObject({
  schemaVersion: 1,
  page: 'Home',
  configuredMaxSweeps: 45,
  rawRecordCount: 24,
  placementCount: 5,
  creativeCount: 6,
  completion: { complete: true, reason: 'no-scroll-progress' },
});
```

Add incomplete cases for `max-sweeps`, `loading-timeout`, and `tree-unavailable`.

**Step 2: Run the report test and confirm failure**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/ad-sweep-report.test.ts
```

Expected: FAIL because no report builder exists.

**Step 3: Implement the report schema and builder**

Create `AdSweepReportV1` and `buildAdSweepReport(result, metadata)`. Include:

- run ID and timestamp
- app bundle ID/version when supplied
- page/query
- configured cap and completed captures
- end reason and explicit `complete` boolean
- raw record, placement, creative, and ad-bearing viewport counts
- module format/type/confidence/disclosure
- design format separately from runtime bounds/visible fraction
- first and last observation index
- errors and retry counts

Treat only `footer-sentinel`, `stable-tree` without a loading tree, and `no-scroll-progress` as complete. Treat `max-sweeps`, `loading-timeout`, and `tree-unavailable` as incomplete.

**Step 4: Attach one canonical report**

Replace the hand-built `bestbuy-home-sweep-summary.json` with `bestbuy-home-ad-report-v1.json`. Keep first/final trees and placement screenshots. Attach raw records only as debug evidence; the canonical report uses grouped modules.

**Step 5: Run focused tests**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/ad-sweep-report.test.ts e2e/src/lib/page-sweep.test.ts
```

Expected: all tests pass.

**Step 6: Commit**

```bash
git add e2e/src/lib/ad-sweep-report.ts e2e/src/lib/ad-sweep-report.test.ts e2e/src/lib/page-sweep.ts e2e/src/lib/page-sweep.test.ts e2e/src/android/bestbuy-home.test.ts
git commit -m "feat: add grouped ad sweep reports"
```

### Task 5: Make UI-tree acquisition fail honestly and recover locally

**Files:**
- Modify: `e2e/src/lib/page-sweep.ts`
- Modify: `e2e/src/lib/page-sweep.test.ts`
- Modify: `e2e/src/lib/ad-sweep-report.ts`
- Modify: `e2e/src/lib/ad-sweep-report.test.ts`

**Step 1: Write failing recovery tests**

Add fake-screen sequences for:

1. `viewTree()` throws twice and succeeds on the third attempt.
2. Empty/loading trees recover to content after bounded backoff.
3. All attempts fail and return `tree-unavailable` with `complete: false`.
4. Loading persists and returns `loading-timeout` with `complete: false`.
5. A failure after sweep 12 preserves all modules and reports `lastSuccessfulSweep: 12`.

**Step 2: Run the focused tests and confirm failure**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/page-sweep.test.ts e2e/src/lib/ad-sweep-report.test.ts
```

Expected: FAIL because thrown UI-tree reads abort the test and loading has no bounded terminal result.

**Step 3: Implement bounded acquisition**

Extend options and end reasons:

```ts
export interface SweepOptions {
  // existing fields
  treeReadRetries?: number;
  treeRetryDelayMs?: number;
  loadingRetries?: number;
}

export type SweepEndReason =
  | 'stable-tree'
  | 'footer-sentinel'
  | 'no-scroll-progress'
  | 'max-sweeps'
  | 'loading-timeout'
  | 'tree-unavailable';
```

`readUsableTree()` must catch driver errors, retry with bounded backoff, and return a discriminated result rather than throw after exhaustion. Do not restart the emulator or mobilecli server from this helper; process recovery belongs to the driver/runner and must be investigated separately.

Attach a checkpoint report after every newly discovered module and on every terminal condition. This is evidence preservation, not sweep resume; automated resume is deferred until the driver can restore an exact scroll position.

**Step 4: Run focused tests**

Run the command from Step 2.

Expected: all tests pass and no synthetic driver failure escapes uncategorized.

**Step 5: Commit**

```bash
git add e2e/src/lib/page-sweep.ts e2e/src/lib/page-sweep.test.ts e2e/src/lib/ad-sweep-report.ts e2e/src/lib/ad-sweep-report.test.ts
git commit -m "fix: preserve sweep evidence on UI tree failures"
```

### Task 6: Add a synthetic topology regression and capture a live corpus

**Files:**
- Create: `e2e/fixtures/bestbuy/home-placement-topology-v1.synthetic.json`
- Create: `e2e/src/lib/bestbuy-home-corpus.test.ts`
- Modify: `e2e/src/android/bestbuy-home.test.ts`
- Modify: `memory/bestbuy-home-ads-2026-07-14.md`

**Step 1: Create a labeled synthetic topology fixture**

The original 24 raw records were summarized but not retained as a standalone artifact. Do not reconstruct them and call them live evidence. Create a fixture explicitly marked `source: "synthetic-from-2026-07-14-observation"` that reproduces the known topology across sweeps 0, 7, 8, 9, 10, and 11: parent/label overlap, clipped Panels, one Leaderboard, and a sponsored carousel with two creatives.

Expected grouped truth:

- 5 modules
- 6 creatives
- formats: one Marquee, two probable Panels, one Leaderboard, one sponsored product module

**Step 2: Write the failing corpus assertion**

```ts
expect(result.rawRecordCount).toBe(24);
expect(result.placements).toHaveLength(5);
expect(result.creativeCount).toBe(6);
expect(result.placements.map((item) => item.format)).toEqual([
  'marquee_320x50',
  'panel_300x250',
  'panel_300x250',
  'leaderboard_320x100',
  'sponsored_product_module',
]);
```

**Step 3: Run the corpus test**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/bestbuy-home-corpus.test.ts
```

Expected: PASS. If it fails, fix grouping rules rather than weakening the expected counts without documented evidence.

**Step 4: Strengthen the live Home assertions**

Require:

- `rawRecordCount > 0`
- `placements.length > 0`
- `creativeCount >= placements.length`
- canonical report attached
- terminal completion state recorded

Do not require exactly 5 modules or named advertisers in the live test because inventory rotates.

**Step 5: Run static and full unit verification**

```bash
npm run lint
npm test
find e2e/src -name '*.js'
```

Expected: lint passes, the full suite passes with only documented skips, and `find` prints nothing.

**Step 6: Run the Android Home canary and retain the live corpus**

```bash
npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/android/bestbuy-home.test.ts -g "captures home page ad/promo placements"
```

Expected: a 45-cap run ends honestly. Attach raw records and grouped modules to the Playwright report. Copy the sanitized raw/grouped JSON into `e2e/fixtures/bestbuy/live/<run-id>/` only when the run completes; include a metadata file with app version, emulator profile, timestamp, and end reason. Skill promotion requires `completion.complete: true`; an incomplete report is saved but blocks Task 7.

**Step 7: Update the run report**

Append the post-fix run ID, end reason, grouped module/creative counts, formats, duration, and infrastructure errors to `memory/bestbuy-home-ads-2026-07-14.md`. Keep the previous 41-sweep result as historical evidence.

**Step 8: Commit**

```bash
git add e2e/fixtures/bestbuy/home-placement-topology-v1.synthetic.json e2e/src/lib/bestbuy-home-corpus.test.ts e2e/src/android/bestbuy-home.test.ts memory/bestbuy-home-ads-2026-07-14.md
# Add e2e/fixtures/bestbuy/live/<run-id>/ explicitly only when Step 6 produced it.
git commit -m "test: add Best Buy home placement corpus"
```

### Task 7: Promote verified Home structure into a page skill

**Files:**
- Create: `skills/bestbuy/pages/home.skill.json`
- Create: `skills/bestbuy/pages/home.ts` (generated)
- Modify: `packages/skills/src/schema.test.ts`
- Modify: `roadmap/05-bestbuy-skill-catalog.md`
- Modify: `roadmap/13-full-page-sweep.md`

**Step 1: Confirm the promotion gate**

Read the Task 6 canonical report. Stop here if `completion.complete` is false or the corpus test is not green. Record the blocker; do not create a speculative skill.

**Step 2: Write the Home skill fixture test**

Load and validate the planned skill. Assert structural selectors and reject rotating creative copy:

```ts
expect(skill.signature.anyOf).toContainEqual({
  kind: 'testId',
  value: 'UnifiedHeader-SearchField-TestID',
});
expect(JSON.stringify(skill)).not.toMatch(/Klarna|Instacart|Meta Glasses|Appreciation Event/);
```

**Step 3: Create the reviewed skill**

Use bundle ID `com.bestbuy.android`, page `home`, and version `1`. Include:

- signature anchors: Home search field and hydrated `story-boundary`
- `searchEntry`
- `heroBanner` using `Generic-Custom-AdBanner-Component-TestID`
- `sponsoredCarousel` using `Sponsored-Layout-Container-TestID`
- `sponsoredBadge` collection using a Sponsored text selector
- tab-bar elements
- `openSearch` and `openTab` actions only where stable selectors were observed
- provenance pointing to the successful run/corpus ID

Do not include exact creative text, runtime bounds, format counts, or a full-tree structure hash derived from rotating content.

**Step 4: Validate and generate the typed page**

```bash
node packages/mywright/dist/cli.js skills build --in skills/bestbuy/pages --out skills/bestbuy/pages
```

Expected: `skills/bestbuy/pages/home.ts` is generated and contains `HomePage` accessors for the reviewed elements.

If `packages/mywright/dist/cli.js` is stale or absent, run `npm run build` first, then repeat the command.

**Step 5: Run verification**

```bash
npm run lint
npm test
```

Expected: lint and the full test suite pass.

**Step 6: Update roadmap status**

Mark the Home skill as promoted with the report/corpus evidence. Keep analytics validation and the remaining page skills pending.

**Step 7: Commit**

```bash
git add skills/bestbuy/pages/home.skill.json skills/bestbuy/pages/home.ts packages/skills/src/schema.test.ts roadmap/05-bestbuy-skill-catalog.md roadmap/13-full-page-sweep.md
git commit -m "feat: add verified Best Buy home skill"
```

## Final verification

Run:

```bash
npm run lint
npm test
git status --short
```

Expected: lint and tests pass, and the worktree contains no uncommitted implementation artifacts. Report the exact test totals, Android canary end reason, placement count, creative count, and whether the Home skill promotion gate passed.
