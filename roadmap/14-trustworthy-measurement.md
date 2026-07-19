# 14 — Trustworthy Measurement

> **Build status (2026-07-17):** 🔶 In progress. ✅ §14.7 step 1 is complete and
> cross-device verified. Identity now prefers indexed testID, then named singleton,
> then structural ID + horizontal band; only the structural fallback uses geometry.
> Emulator run `bestbuy-home-20260717210050872` completed 54 viewports with seven
> complete-observation-backed slots; Pixel run `bestbuy-home-20260717210341213`
> completed 33 with eight. Both ended via `stable-tree`, and fragment-only ordinals
> no longer contribute to either count. ⚠️ A fixed
> five-slot assertion is invalid for the dynamic live feed: screenshots show the
> same rewards creative in two separate locations. Step 2 still needs human-counted,
> committed emulator and Pixel replay corpora before counts are decision-grade.
> Edge fragments are now unclassified evidence and can only attach to a slot that
> has at least one complete observation; they cannot increase the slot count.
> ✅ §14.3 report v2 is unit-green as of 2026-07-18. Every slot now reports
> `measured`, `inferred`, or `unknown`; only a complete sweep plus an unclipped
> measured observation, crop evidence, and evaluated health can certify an observed
> conclusion. Android live validation is scheduled for 2026-07-19; do not call the
> migration live-green until that result is recorded.


**Status: BUILD SPEC — sequenced and ready.** The 2026-07-16 review of the slot
pipeline (24 commits, 13 confirmed findings — see [13 §13.9](13-full-page-sweep.md))
showed the instrument *works* but its numbers are not yet *trustworthy*: phantom
slots, three double-counting mechanisms, and wrong conclusions marked
`conclusionCertified: true`. This chapter is the program that makes the reports
defensible.

The reframe that drives everything here: **this pipeline is a measurement
instrument.** Instruments become trustworthy through three properties, and every
workstream below serves one of them:

1. **Calibration** against known truth,
2. **Honest uncertainty** — fail toward "unknown," never toward false precision,
3. **Self-checking invariants** — refuse to emit internally inconsistent output.

## 14.1 Identity model fix (prerequisite — resolves 7 of 10 findings)

The full spec is [13 §13.9](13-full-page-sweep.md). Summary of the design change:

- **Slot identity = structural identifier + horizontal position band.** Template is
  a *property* chosen from the best unclipped observation, never the identity.
- **Density-normalize before classifying**: convert bounds to device-independent
  points via `screenSize.scale` (the 560×88 marquee is a 320×50 design; today it
  classifies as `unknown` and falls to the ratio guess).
- **Fragments never classify**: observations touching the viewport's top/bottom edge
  match to existing slots only and report `partially-visible` (replaces the dead
  `clipped` status and the false `incorrect-size` misdiagnosis).
- **Gap tolerance ≥2 sweeps** in slot continuity AND placement merging; same-sweep
  dedupe of nested/duplicate nodes (rotating creatives expose outgoing+incoming).
- **One `sweep-geometry.ts`**: single `horizontalOverlap`, `bestObservation`,
  `area`, `unique`, `slug`; loading heuristic already shared. Four tie-break
  variants of "best observation" is how the report and the health check end up
  describing different rectangles.

Effort ~2 days. Nothing else in this chapter starts before this lands — PLP built
on the current model inherits miscounting at 10× volume.

## 14.2 Ground-truth calibration (highest trust-per-hour)

Convert "the code looks right" into "the instrument is calibrated":

- We already commit sanitized corpus runs with per-sweep screenshots
  (`e2e/fixtures/bestbuy/live/...`). **A human counts the ads in one run's
  screenshots — once — and that count is committed as the golden expectation**
  (`expected-counts.json`: modules, creatives, approximate positions, per slot).
- A **corpus replay test** feeds the recorded trees through the full pipeline
  (capture → group → track → report) and asserts it reproduces the human count.
  No device needed → **runs in CI on every commit**, closing the "CI covers none of
  the measurement logic" gap from [10 §10.1](10-reliability-maintenance.md).
- Every new page type (PLP, PDP, cart, store) gets one human-counted run as its
  permanent calibration baseline before its live test is trusted.
- Re-calibrate when the app version changes the page materially — the baseline is
  per corpus run, so old baselines never silently rot; they pin the exact trees
  they were counted against.

Effort ~½ day + one human counting session per page type.

## 14.3 Honest uncertainty semantics

The worst review finding was not a wrong number — it was a wrong number marked
certified. Rules:

- Anything derived from a fallback path reports reduced confidence: ratio-guessed
  template → `unclassified` (never a concrete template name), missing crop →
  health `unknown` (already the case) **and the run fails** (landed 2026-07-16),
  incomplete sweep → `conclusionCertified: false` for every unobserved slot.
- `certified` requires the complete evidence chain: unclipped observation +
  crop captured and analyzed + sweep completed via a trusted end reason.
- Report schema bump (v2) adds `confidence: 'measured' | 'inferred' | 'unknown'`
  per slot conclusion; consumers must be able to filter to measured-only.
- Analytics fields stay `not-observable` until milestone 6 actually observes them
  (already honest today — keep it that way).

Effort ~1 day, mostly report schema + the certification gate conditions.

### Why v1 was replaced (2026-07-18)

Report v1 certified every observed slot whose health was not `unknown`. That was
too weak: an incomplete sweep, a structurally inferred template, or a result with
no crop artifact could still be marked `conclusionCertified: true`. The number
could be plausible while its evidence chain was incomplete, and consumers had no
field that distinguished direct measurement from fallback inference.

The report is therefore a strict v2 rather than an additive v1 change. Silently
adding confidence to v1 would allow stale consumers to continue applying the old
certification meaning. In v2:

- `measured` is the only confidence that may be certified;
- `inferred` means the slot was observed but the complete measurement chain is
  missing;
- `unknown` means health or absence cannot be established;
- incomplete sweeps never certify observed or absent conclusions;
- analytics remains `not-observable` and does not borrow confidence from visual
  evidence.

Unit acceptance is green (10 focused report tests). Live acceptance remains open
until the 2026-07-19 Android Home run produces `bestbuy-home-slot-health-v2.json`
and confirms that no `inferred` or `unknown` slot is certified.

## 14.4 Self-checking invariants

The pipeline validates its own output before emitting; violation → the report is
marked `internally-inconsistent` and the run fails:

- unique placements ≤ raw records
- one structural identifier yields ≤ N slots per page (N from the catalog)
- observation sweep indices are strictly increasing per slot
- certified slots ≤ expected catalog slots; observed ≥ certified
- every `rendered` verdict has a crop artifact backing it

These catch whole classes of future regressions, not just today's bugs. Effort ~½
day; implement as a `validateSlotReport()` the report builders call last.

## 14.5 Reproducibility gate

Trustworthy numbers are stable numbers:

- **Double-run gate**: sweep the same page twice back-to-back in the nightly
  canary; placement/slot counts must agree within a tolerance (start: exact match
  on slots, ±1 on creatives — rotating content varies legitimately).
- Variance is recorded per run into the placements JSONL ([12 §12.3](12-run-reports.md));
  a widening variance trend means the instrument is degrading — chapter 11's drift
  telemetry applied to the measurement layer itself.

Effort ~½ day; can trail the others.

## 14.6 Process guards (keep it trustworthy)

- **Per-slice review before merge.** The 7,000-line post-hoc review found 13
  confirmed bugs; per-slice review would have caught most at authoring time. Slices
  of ≤ ~1,500 lines, reviewed then merged.
- **Corpus replay + invariants in CI** (from 14.2/14.4) — measurement logic gets CI
  coverage without a device.
- **Evidence-gated assertions are mandatory for every new page test** — the
  pattern that caught the splash race and the skeleton false-stable: a green run
  must be impossible without captured evidence.
- Skills-runtime trio fix (vacuous `assertOnPage`, depth-1 hash, `count()` throws)
  rides this program so recorded skills stop being blocked (milestone 5).

## 14.7 Sequencing

| Step | Status | Work | Effort | Unblocks |
|---|---|---|---|---|
| 1 | ✅ Complete | Identity model + geometry consolidation (13.9) | ~2 days | everything below |
| 2 | 🔶 In progress | Harness + paired Home capture built; human count and committed replay baseline pending | ~½ day | CI coverage of measurement logic |
| 3 | ✅ Unit complete; live pending | Uncertainty semantics (report v2) | ~½ day | honest slot conclusions |
| 3a | ⬜ Not started | Self-checking invariants (14.4) | ~½ day | internally consistent reports |
| 4 | ⬜ Not started | Skills runtime trio | ~1 day | milestone 5 recording |
| 5 | ⬜ Not started | Reproducibility gate | ~½ day | degradation detection |
| 6 | ⬜ Not started | PLP — on a calibrated foundation | per ch. 13 | milestone 1 completion |

Acceptance for the chapter as a whole: the home corpus replay reproduces the
human-counted baseline in CI; a deliberately-injected double-count fails CI; every
`certified` conclusion in a live report can be traced to a crop + unclipped
observation + complete sweep; and a second consecutive live run agrees with the
first within tolerance.
