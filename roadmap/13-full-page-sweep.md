# 13 — Full-Page Sweep (scroll-to-end placement capture on every page)

> **Build status (2026-07-17):** ✅ Built and live-verified for Home — `sweepPage`,
> slot pipeline, evidence-gated canary (54 viewports, stable-tree end), and paired
> calibration evidence. The helper now sizes swipes from the scrollable content
> band, supports offline full-capture replay, and excludes fixed tabs from scroll
> progress. Final step-1 runs observed 8 modules / 14 creatives / 7 slots on
> the emulator and 10 modules / 14 creatives / 8 slots on Pixel.
> ✅ §13.9's identity/geometry redesign is implemented, unit-green, and verified
> on emulator + Pixel: indexed testIDs are Tier 1 identities, named singleton IDs
> are Tier 2, and only generic structural IDs use Tier 3 geometry. Density-normalized
> classification, fragment handling, gap matching, and shared geometry remain in
> place. ⚠️ Counts are not decision-grade until ch. 14 step 2 commits separate
> human-counted emulator and Pixel replay baselines; those corpora do not exist yet.

**Status: HOME PIPELINE VERIFIED AND SKILL PROMOTED — PLP next.** Everything
here derives from live runs against `com.bestbuy.android` v26.6.11 on the
`Small_Phone` emulator (2026-07-14). The original home test swept a fixed 8
viewports; real pages need more coverage and ads exist below the fold, so "sweep
until the page actually ends" is now a first-class, reusable primitive — not
per-test loop code.

## 13.1 What exists (start here, don't rebuild)

- `e2e/src/android/bestbuy-home.test.ts` — working sweep loop (fingerprint-stall
  detection, dedupe, per-sweep screenshots). This logic MOVES into the shared helper
  below; the test becomes a consumer.
- `e2e/src/lib/ad-placement.ts` — `isAdNode` (identifier + label detection),
  `captureAdPlacementsFromTree`, `flattenTree`, `accessibleText`.
- Verified facts to honor:
  - Home body hydrates AFTER the header (Lottie splash covers it) — callers must gate
    readiness before sweeping (home: `story-boundary` visible).
  - Banner creatives are WebView-opaque — crops are the evidence for WHAT an ad is.
  - Ad containers rotate between runs (`HeroV2-Banner-Container-TestID` vs
    `Generic-Custom-AdBanner-Component-TestID`).
  - Anything visibly disclosed as `Sponsored` is an ad unit, including product
    recommendation grids, carousels, and modules that visually look like normal
    recommendations.
  - Capture raw sponsored nodes broadly, then classify/report them with format
    metadata (`marquee_320x50`, `leaderboard_320x100`, `panel_300x250`,
    `sponsored_product_module`) so nested children can be audited without confusing
    raw node count with unique placement count.
  - `dump ui` can return an empty tree mid-transition — treat as retryable.
  - Home has a fixed bottom-nav node named `Unified-Footer-Activity-Border-TestID`;
    do not use broad `Unified-Footer` matching as a page-footer sentinel.
  - 2026-07-14 live retest with `settleMs: 800`: the first `maxSweeps: 12` canary
    only covered about half of Home. Raise Home's explicit canary cap to
    `maxSweeps: 24` and require at least 20 sweeps before calling the run useful.
    Treat `max-sweeps` as a bounded dynamic-feed outcome, not as a helper failure.
  - 2026-07-17 calibration showed the full-screen swipe calculation could skip
    complete ad views because fixed header/tab chrome leaves only about 800 px of
    scrollable content. Home now declares a `0.26..0.885` content viewport, giving
    a 640 px swipe at 20% overlap; its safety cap is 65 and the live run ended at
    viewport 54 via `stable-tree`.
  - `mobilecli` reports scale `1` on the 320-dpi `Small_Phone` emulator while
    Android reports density scale `2`. Home supplies an explicit, overridable
    measurement scale until the driver exposes correct density.
  - Direct `dump ui` latency ranges from roughly 2s to 22s in this environment;
    keep this visible as a mobilecli-server investigation instead of burying it in
    larger caps and timeouts forever.
  - **Stale `.js` siblings in `e2e/src` shadow `.ts` changes** — delete any before
    trusting a run (cleanup task pending).

## 13.2 The primitive: `sweepPage()`

New file `e2e/src/lib/page-sweep.ts`:

```ts
export interface SweepOptions {
  screen: Screen;                    // the mywright screen fixture
  pageName: string;                  // 'Home' | 'PLP' | 'PDP' | 'Store' | ...
  query?: string;                    // search query context for records
  maxSweeps?: number;                // SAFETY CAP ONLY, default 30 — hitting it is logged loudly, never silent
  settleMs?: number;                 // default 800
  overlapFraction?: number;          // default 0.2 — see 13.3 scroll mechanics
  contentViewport?: {                // fixed app chrome excluded from swipe/progress
    topFraction: number;
    bottomFraction: number;
  };
  slotMeasurementScale?: number;     // override incorrect driver density metadata
  replayMode?: boolean;              // consume every recorded frame; ignore live stops
  footerSentinels?: string[];        // identifiers/text that mean "true page end"
  attachEvery?: boolean;             // default false — see 13.5 report budget
}

export interface SweepResult {
  placements: AdPlacementRecord[];   // deduped, each with sweepIndex
  sweepsPerformed: number;
  endReason: 'stable-tree' | 'footer-sentinel' | 'no-scroll-progress' |
    'max-sweeps' | 'loading-timeout' | 'tree-unavailable';
  viewportsWithAds: number[];        // sweep indices that contained placements
  firstTree: ViewNode[];             // identity + golden-corpus evidence
  finalTree: ViewNode[];             // terminal viewport tree evidence
}

export async function sweepPage(opts: SweepOptions, testInfo: TestInfo): Promise<SweepResult>
```

Loop per sweep: `viewTree()` → fingerprint → end-check → detect placements → dedupe →
capture evidence → `swipe('up')` → settle. Details below.

## 13.3 Scroll mechanics

- Swipe distance = `scrollableContentHeight * (1 - overlapFraction)` — 20% overlap
  so content straddling a boundary is never missed. The default content viewport
  is the full screen; pages with fixed chrome declare fractional top/bottom bounds.
  Home's live-verified `0.26..0.885` band produces a 640 px swipe on 720x1280.
- Swipe start point: horizontal center, 85% viewport height — below the content
  center so RN list swipes are reliable, but still above the fixed bottom tab bar.
- Before the sweep starts: the CALLER gates page readiness (each page object knows its
  own hydration signal). `sweepPage` itself only asserts the tree is non-empty.

## 13.4 End-of-page detection (the part the 8-cap got wrong)

Three signals, in priority order:

1. **Footer sentinel** (strongest): if any node matches `footerSentinels`, finish
   this viewport's capture, then stop with `endReason: 'footer-sentinel'`. Do not
   use `Unified-Footer-Activity-Border-TestID` or broad `Unified-Footer` matching
   for Home; live tree evidence showed that node is nested inside the fixed bottom
   tab bar and is always on screen.
2. **Stable tree ×2**: fingerprint unchanged for TWO consecutive sweeps (one is not
   enough — lazy-loading feeds pause while fetching, then grow). Fingerprint MUST
   exclude volatile nodes or it never stabilizes:
   - drop every node whose `resourceId`/`identifier` starts with `com.android.systemui`
     (status bar clock changes every minute — observed `7:42` in captured trees)
   - drop nodes with no identifier AND no text
   - fingerprint = `identifier|text@y` joined, same as the current test.
3. **maxSweeps cap** (default 30): a runaway guard for infinite feeds. On hitting it,
   `endReason: 'max-sweeps'` and the record notes truncation — a sweep that silently
   stops early reads as "no ads below", which is exactly the blindness this exists to
   prevent.

Next PLP hardening task: add a scroll-progress end signal. Auto-rotating carousels
can mutate text/children while scroll position is already stuck, so tree equality can
confuse "no more scroll" with "content is still changing." Track the bottom-most
identifiable node before/after the swipe and stop with `endReason: 'no-scroll-progress'`
when it does not move.

## 13.5 Evidence & report budget

30 sweeps × ~120KB PNG × N pages explodes the HTML report. Rules:

- Always attach: `"<page>-placements.json"` (all deduped records, each with
  `sweepIndex`), `"<page>-first-tree.json"`, `"<page>-final-tree.json"`,
  first-viewport screenshot, and the final viewport screenshot.
- Attach full-viewport screenshots ONLY for sweeps where a NEW placement was found
  (`viewportsWithAds`), unless `attachEvery: true` (debug mode).
- Per-placement crop: when the node has an `identifier`, crop via
  `screen.getByTestId(id).screenshot()` — but ONLY while the node is in the current
  viewport (crop before swiping past it). Nodes identified by label/text only: skip
  the crop in v1, record bounds (cropping by raw bounds needs an image library — defer).

## 13.6 Dedupe across overlapping viewports

Key = `label | creative_text | width x height` (bounds y shifts every sweep — never
key on y). Two REAL identical banners in one viewport: disambiguate with an occurrence
index within the same sweep. Carousel items that rotate creatives under one container id
produce distinct `creative_text` → correctly counted as separate placements.

## 13.7 Rollout order (each step runnable + verifiable live)

1. Extract `sweepPage()` from the home test; home test consumes it with a bounded
   cap (`maxSweeps: 24` in the current emulator canary) and no broad
   `Unified-Footer` sentinel. Verify live: expect ≥1 placement and >9 sweeps
   performed (the old cap was cutting off real page). `endReason: 'max-sweeps'`
   is acceptable for Home because the feed is dynamic in observed runs. DONE on
   2026-07-14 with `settleMs: 800`: 24-sweep capture passed in 1.3m after a red
   guard confirmed the old 12-sweep cap failed the new 20-sweep floor.
2. Unit tests (`page-sweep.test.ts`, no device — synthetic `ViewNode[]` sequences,
   fake screen object): fingerprint excludes systemui/clock; stable×2 stop; footer
   sentinel stop; cap stop with truncation flag; overlap dedupe; same-viewport
   duplicate handling.
3. Wire into upcoming search→PLP test (PLP is an infinite feed — expect
   `max-sweeps` there; sponsored PLP items ARE tree-labeled per the original plan, so
   placement counts jump).
4. Later (skills milestone 5+): `sweepPage` moves into the page-skill runtime as the
   standard `capturePlacements()` action so every recorded page gets sweeping for free
   (ties into ch. 06 helper and ch. 12 placement dashboard).

Home promotion completed on 2026-07-15. Run
`bestbuy-home-20260716000647578` captured 34 viewports and ended with
`stable-tree`, `completion.complete: true`, no loading node, and no infrastructure
errors. It retained 30 raw placement records, 9 grouped runtime modules, and 13
creatives. Nine loading retries were required, so Home now uses a page-specific
30-second loading budget while shared sweep defaults remain unchanged. The sanitized
live corpus is stored under
`e2e/fixtures/bestbuy/live/bestbuy-home-20260716000647578/`, and the structural
selectors were promoted to `skills/bestbuy/pages/home.skill.json`. Analytics
validation remains pending; PLP is still the next page-sweep consumer.

## 13.8 Acceptance criteria

- Home run: sweeps ≥ 20, ≥1 placement (Klarna-class banner or equivalent sponsored
  home surface), first/final tree attachments, first/final/ad viewport screenshots
  present in report, `npm run lint` clean. `max-sweeps` is acceptable when the
  configured cap is explicit and captured in the summary JSON.
- Unit suite green without a device.
- Report for a 20+ sweep run stays under ~5MB (spot-check `mywright-report/` size).
- No stale `.js` siblings under `e2e/src` after the build (`find e2e/src -name '*.js'`
  → empty).

## 13.9 Slot-identity redesign (IMPLEMENTED — cross-device verified)

A 24-commit review (13 confirmed findings) showed the slot pipeline's remaining
defects share one root cause: **slot identity is derived from per-sweep geometry,
which is unstable by nature** (device-pixel bounds vs design-point sizes, viewport
clipping, one-sweep observation gaps, rotating duplicate nodes). Fix the identity
model once instead of patching each symptom:

1. **Normalize geometry before classification.** Convert runtime bounds to
   density-independent points using the measured density scale before comparing to
   design sizes. Verified: the 320x50 marquee renders responsively at 560x88 raw;
   `mobilecli` currently reports scale 1 on the 2x emulator, so Home supplies an
   overridable scale 2 until the driver metadata is fixed.
2. **Never size-classify clipped display fragments.** Android reports bounds pre-clipped to the
   viewport (corpus-verified: all records inside 720x1280, so `visibleFraction` is
   always ~1 and the `clipped` health status is dead code). An observation whose
   bounds touch the viewport top/bottom edge is a *fragment*: match it to an
   existing slot by structural identifier + horizontal band, never by measured
   or structural template, and drop the `clipped` health branch in favor of
   edge-touch detection. An unmatched fragment is evidence only and cannot mint a
   runtime slot.
3. **Use the strongest available identity.** Tier 1 is the full explicit indexed
   testID (`PromoPLPProductListItem-TestID-0`); Tier 2 is an explicitly configured
   named singleton. The original `Sponsored-PDP-Trench-TestID` was a design-time
   placeholder; 2026-07-18 live Android evidence exposes the PDP recommendation as
   `SponsoredSpotlight-Container-TestID` with child
   `SponsoredSpotlight-Product-Container-TestID`. Tier 3 is structural identifier
   + horizontal band + encounter ordinal for generic Home AdBanner nodes. Tiers 1
   and 2 never consult geometry or sweep gaps. Template remains a property chosen
   from the best unclipped observation, never part of identity.
4. **Tolerate observation gaps.** Continuity currently requires strictly
   consecutive sweeps; allow a configurable gap (≥2 sweeps) so a one-dump dropout
   doesn't mint a new `encounterOrdinal` and misbind catalog `referenceInstance`.
5. **Dedupe same-sweep observations** (identical/nested bounds, same identifier —
   rotating creatives expose outgoing+incoming nodes) before tracking, so phantom
   'overlapped' health verdicts disappear.
6. **Placement dedupe must survive gaps too**: `mergeSweptPlacements`'s
   adjacent-sweep-only rule re-mints modules after a flicker; restore run-global
   matching (identifier + banded position), and give text-less webview banners an
   identity that doesn't depend on `creativeTextNear` output (which shifts with
   the viewport).
7. **One geometry/util module.** `horizontalOverlap` x3, `area` x3, `unique` x3,
   `slug` x3, best-observation x4 (tie-breaks already differ), loading regex x2
   (now shared) — consolidate in one `e2e/src/lib/sweep-geometry.ts` before PLP
   multiplies consumers.

Also from the review, smaller items: `adFormat`'s design sizes duplicate the slot
catalog's `expectedSize` (single owner: the catalog); the slot catalog duplicates
testIDs owned by `home.skill.json` (derive templates from skill metadata);
`validateSkill` skips the `actions` block; e2e imports `@mywright/core` without
declaring it; `attachEvery`/`overlapFraction` options are dead; generated page
objects lack a do-not-edit header. Interim fixes landed 2026-07-16: evidence-gating
assertions (observed slots > 0, no silent screenshot failures), transient
tree-outage tolerance (one skipped, two consecutive abort), shared loading
heuristic between sweep and reports.

Implementation completed 2026-07-17 on `fix/slot-identity-geometry`. The focused
ad-pipeline suite has 92 passing tests, including all three identity tiers and the
synthetic Home corpus; the full repository suite has 559 passing tests and one
hardware integration skip. Live emulator run `bestbuy-home-20260717210050872`
completed 54 viewports with seven complete-observation-backed slots; Pixel run
`bestbuy-home-20260717210341213` completed 33 with eight. Both ended via
`stable-tree`; neither minted fragment-only ordinals. Screenshot review
confirmed that repeated rewards creative can appear in separate page slots, so a
hard-coded five-slot live assertion would undercount. This closes the code redesign,
not measurement acceptance: ch. 14 §14.2 must commit per-run human inventories and
replayable emulator/Pixel corpora.
