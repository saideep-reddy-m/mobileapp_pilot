# 10 — Keeping It Reliable (maintenance architecture)

> **Build status (2026-07-16):** Mostly not yet enforced. True today: mobilecli
> binary pinned ✅; commit/branch conventions hold ✅; a golden corpus has
> started accumulating under `e2e/fixtures/bestbuy/` ✅. Gaps: the conformance
> suite still covers webview parity only (native driver methods uncovered); CI
> still runs mocked unit tests only — no device job, and the corpus is not yet
> replayed in CI (planned via ch. 14 §14.2/§14.4); the flake policy is written
> but unenforced. The 2026-07-16 review added a process rule: merge slices of
> ≤~1,500 lines, reviewed per slice — the 7,000-line post-hoc review found 13
> confirmed bugs that per-slice review would mostly have caught earlier.


Two failure surfaces, two strategies. **The framework** must not break its users; **the
skills** must not silently rot as target apps churn.

## 10.1 Framework reliability (already-seeded, must stay disciplined)

- **Test pyramid, enforced in CI.** (1) Unit tests per package — exist today (all mocked,
  no device needed), keep coverage gate via `test:coverage`; (2) the **conformance suite**
  (`e2e/src/conformance`) today covers *webview* parity (same specs on-device and against
  desktop Chromium as an oracle) — **native driver methods are largely uncovered**; extend
  it so every `MobilewrightDriver` method is exercised identically against every driver,
  with the rule *no new protocol method without a conformance test in the same PR*; (3)
  device tests in CI are a **gap, not a fact**: CI currently runs only the mocked unit
  suite, and the one real integration test is hard-skipped behind
  `MOBILEWRIGHT_INTEGRATION=1`. Add one simulator smoke job per platform (settings-smoke
  pattern) so protocol changes meet a live device before release.
- **Contract stability.** `@mywright/protocol` is the public contract: semver it
  independently, additive-only within a major, and generate a machine-readable diff of the
  driver interface per release so driver implementers see breakage before users do.
- **Pin the underlying binaries.** Already true today — `driver-mobilecli` pins
  `mobilecli@0.3.85` exactly. Keep the policy (add checksum verification): an upstream
  binary bump is a PR with a conformance run, not a silent drift vector. This matters
  double here because *all* real-device plumbing lives inside that binary.
- **Release tooling must match reality.** `utils/set-versions.js` still rewrites the old
  `mobilewright`/`@mobilewright/*` package names, so it silently skips today's
  `@mywright/*` packages — fix before the next release. Same split exists in env vars
  (`MOBILEWRIGHT_*`) vs package names; pick one naming scheme and enforce it.
- **Golden-tree fixtures.** The query engine and locator derivation are pure functions over
  `ViewNode` trees. Maintain a corpus of captured real-app trees (Best Buy PLP included) as
  fixtures; every selector-engine change replays the corpus. Cheap, fast, catches the
  subtle matching regressions device tests are too slow to catch.
- **Flake policy with teeth.** Any e2e test that fails then passes on retry gets
  auto-labeled and quarantined within a week — fixed or deleted, never ignored. Retries mask
  rot; the label is what surfaces it.
- **Release discipline.** Keep the existing changelog/release flow; add a canary: publish
  `next` tag, run the e2e suite from the *published* package (not the workspace) before
  promoting — catches packaging/dist breakage the monorepo build hides.

## 10.2 Skill reliability (the app churns weekly — plan for it)

- **Drift budget per skill.** Every run emits drift events (chain fallback depth > 0).
  `skills doctor` aggregates: a skill whose stability drops below threshold (e.g. <0.8) or
  whose fallbacks hit ≥3 consecutive runs is flagged *re-record needed* before it fails.
  Maintenance becomes scheduled 10-minute re-recordings, not 2am breakage archaeology.
- **App-version awareness.** Stamp every run with the Best Buy app version (from
  `listApps()`). Drift correlated with a version bump is expected churn; drift within a
  version is a framework bug. The telemetry must distinguish these or debugging degrades
  into guessing.
- **Skill files are code.** Reviewed in PRs, versioned, provenance kept (`recordings`,
  `visits`), regenerated page objects committed alongside. Never hand-edit generated `.ts`;
  hand-edits go in the skill JSON where the learner can merge around them.
- **Weekly canary against the live app.** One scheduled milestone-1-scope run per day on the
  real device; it exists to catch app updates early, separate from the full nightly matrix,
  so "Best Buy shipped" is a Slack ping with a diff, not a wall of red.
- **Ownership.** Each skill file has an owner in the manifest; doctor reports route to them.
  Unowned skills are deleted — an unowned learned artifact is future flake.

The one-sentence philosophy: **make drift observable and cheap to repair, rather than
trying to prevent it** — you don't control the app, so a framework that budgets for churn
beats one that pretends selectors are stable.

Next: [11 — Self-improvement loop](11-self-improvement-loop.md)
