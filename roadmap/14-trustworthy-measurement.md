# 14 — Trustworthy Measurement

> **Build status (2026-07-18):** §14.1 PARTIALLY LANDED. Verified wins committed:
> one shared `sweep-geometry.ts` (killed 4 divergent `bestObservation` copies +
> the geometry duplication that made identity untestable); slot identity keyed on
> structural identifier + position instead of template; ≥2-sweep gap tolerance in
> tracker AND placement merge; same-sweep nested/duplicate dedup; density-aware,
> fragment-aware classification with the honest `unclassified` format; dead
> `clipped` health status replaced by real edge-touch `partially-visible`
> detection. All 69 lib tests + 559 unit tests green, live emulator run green.
> A real regression I introduced (a too-loose banner-identity fallback that
> MERGED two different creatives) was caught by the synthetic corpus fixture and
> reverted — the fixture earning its keep exactly as ch. 14.2 intends.
>
> NOT fully solved: live home slot count went 8→7 observed (target 5), and all
> five expected slots now render cleanly (panels no longer mis-flagged
> `incorrect-size`), but 2-3 phantom slots remain. TWO verified root causes block
> full elimination: (a) **Android reports no real display density** (`scale: 1`
> placeholder — verified against the driver; iOS reports true 3x), so absolute
> size classification is unavailable and the pipeline leans on density-invariant
> aspect ratio; (b) **Best Buy reuses ONE generic `AdBanner` container for
> marquee/panel/leaderboard**, distinguishable only by shape, so a fragment that
> slips past edge-detection with a distorted ratio still mints a phantom.
> Finishing this needs §14.2 calibration FIRST — the human-counted target is what
> lets phantom-elimination tuning (edge tolerance, position-band logical naming)
> be verified instead of eyeballed against one run. Next: §14.7 step 2.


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

| Step | Work | Effort | Unblocks |
|---|---|---|---|
| 1 | Identity model + geometry consolidation (13.9) | ~2 days | everything below |
| 2 | Calibration harness + first human count (home corpus) | ~½ day | CI coverage of measurement logic |
| 3 | Uncertainty semantics + invariants (report v2) | ~1 day | defensible reports |
| 4 | Skills runtime trio | ~1 day | milestone 5 recording |
| 5 | Reproducibility gate | ~½ day | degradation detection |
| 6 | PLP — on a calibrated foundation | per ch. 13 | milestone 1 completion |

Acceptance for the chapter as a whole: the home corpus replay reproduces the
human-counted baseline in CI; a deliberately-injected double-count fails CI; every
`certified` conclusion in a live report can be traced to a crop + unclipped
observation + complete sweep; and a second consecutive live run agrees with the
first within tolerance.
