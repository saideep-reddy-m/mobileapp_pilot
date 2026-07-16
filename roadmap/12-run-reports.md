# 12 — Run Reports with Evidence (Playwright-style)

> **Build status (2026-07-16):** Phase 1 ✅ built and verified — `defineConfig`
> defaults list+html into `mywright-report/`, branding fixed, evidence
> attachments confirmed in live runs. Phase 2 partially superseded: instead of
> the `attachPlacements` convention, the slot/sweep pipeline (ch. 06) attaches
> its own versioned report JSONs — richer than this spec, but see ch. 06's
> trust caveat. Phases 3–4 ❌ (placements dashboard, trend JSONL, drift panel).


Goal: after every run, a browsable report with the evidence attached — screenshots, view
trees, placement records, per-placement crops, video, drift events — like Playwright's
HTML report, because it **is** Playwright's HTML report underneath.

## 12.0 What exists already (verified 2026-07-12)

The pipeline is ~80% built and ~0% enabled:

- Every locator action already becomes a Playwright **step** (title + source location +
  timing) via the `setStepFn` seam (`packages/test/src/fixtures.ts`).
- The `screen` fixture already attaches **video**, **screenshot-on-failure**, and
  **view-tree-on-failure** automatically.
- Tests already `testInfo.attach(...)` placement JSON, tree dumps, and crops.
- The CLI already **rebrands** the Playwright HTML report post-run (`reporter.ts
  brandReport` → `mywright-report`) and ships `mywright show-report`.
- The finding that motivates this chapter: `e2e/mobilewright.config.ts` sets **no
  `reporter`**, and `defineConfig` doesn't default one — so Playwright falls back to the
  `list` reporter and **every attachment is silently dropped** (observed: empty
  `test-results/` dirs after passing runs with attach() calls). Evidence exists at capture
  time and dies at report time.

## 12.1 Phase 1 — turn it on (minutes, do first)

1. `e2e/mobilewright.config.ts`: `reporter: [['list'], ['html', { open: 'never' }]]`.
2. Better, framework-level: `defineConfig` should **default** the reporter to
   `list + html` when none is set (mirroring `workers: 1` defaulting) — every mywright
   user gets evidence retention out of the box instead of silently losing attachments.
3. Config `video: 'on-failure'` (or `'on'` for ad-evidence runs) so the existing video
   fixture path activates.
4. Acceptance: run the Best Buy home test, `mywright show-report`, see screenshot + tree
   JSON + placement JSON attachments under the test, branded UI.

## 12.2 Phase 2 — ad-evidence conventions (hours)

Make placement evidence first-class and uniform rather than ad-hoc attach calls:

- `attachPlacements(testInfo, records, { screenshotCrops })` helper in
  `e2e/src/lib/ad-placement.ts`: one attachment per placement, stable naming
  (`placement/<screen>/<name>.json` + `placement/<screen>/<name>.png` crop), so the HTML
  report groups placement evidence predictably across tests.
- Always attach the full-page screenshot + tree pair on ad-capture tests (pass or fail),
  since the artifact IS the deliverable for ads validation — unlike functional tests where
  evidence matters mainly on failure.
- Stamp run metadata as annotations: app version (from `listApps()`), device id/OS from
  the existing device annotations, search query — one place: a small fixture.

## 12.3 Phase 3 — placements dashboard (a day)

The HTML report shows per-test evidence; ads validation also needs a per-run,
cross-test **placement view**:

- Add a `json` reporter output alongside html; post-process it (same pattern as
  `brandReport`) into `mywright-report/placements.html`: table of every placement captured
  in the run — screen, name, bounds, label, crop thumbnail, pass/fail of its size/label
  checks — filterable by screen/query.
- Append one line per placement per run to `placements.jsonl` (run id, app version,
  timestamp): this is the time-series the ch. 9 monitoring product and ch. 11 flywheel
  read. The dashboard is a view; the JSONL is the durable record.

## 12.4 Phase 4 — drift & skills panel (after milestone 7)

- Surface `skill.drift` annotations (deduped — see the review finding) in the same report:
  which elements resolved via fallback, chain depth, on which page.
- `skills doctor` reads the same JSONL/report output rather than inventing its own format.

## Sequencing

Phase 1 is a config line and should happen immediately — it retroactively makes every
existing test's evidence visible. Phase 2 rides the next ads test PR. Phase 3 lands with
milestone 5 (Best Buy skills recorded) when there's enough placement volume to need the
cross-test view. Phase 4 follows milestone 7.
