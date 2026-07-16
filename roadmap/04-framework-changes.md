# 04 — Framework Changes, by Package

> **Build status (2026-07-16):** Built: `@mywright/skills` ✅, inspector
> input/record routes ✅, CLI `skills build/learn/review` ✅ (record mode lives
> in the inspector UI; there is no standalone `mywright record` command),
> reporter defaulting ✅ (ch. 12). NOT built: §4.6 analytics fixture — zero
> analytics code exists, every report honestly says `not-observable`; §4.7
> sign-in / reset-state / set-zip setup skills; `screen.matches(signature)`;
> drift-on-step-seam (a bespoke `onDrift` callback is used instead, undeduped —
> one drifted element emits one annotation per interaction).


## 4.1 `@mywright/protocol` — none required for v1

Recording rides on existing `getViewHierarchy`/`tap`/`typeText`. (Later: `har` capture and
device-log streaming per ROADMAP.)

## 4.2 New package `@mywright/skills`

- `schema.ts` — Skill/Signature/ElementChain/Action types + JSON-schema validation
- `runtime.ts` — `SkillPage` base class: chain resolution over the existing `Locator`
  (`or()` composition), signature assertion, drift logging
- `learner.ts` — segmentation, element/action mining, merge
- `generate.ts` — skill.json → typed page-object `.ts` emission
- `graph.ts` — navigation graph from `transitionsTo` (enables "route to page X" helpers)

## 4.3 `packages/inspector`

Today the inspector is a read-only UI (screenshot pane + element list, poll-based refresh,
single active device, no input routes). Additions:

- **Input forwarding** (net-new): `POST /api/input/tap|type|swipe` proxying to the driver —
  the existing `beginInspect` flag-locking must extend to serialize input vs. inspect
- `POST /record/start|stop`, `POST /record/event` (tap-through + capture), session storage
- Mirror = screenshot polling for v1 (tighten the existing auto-refresh loop during
  recording); live screencast is a future driver capability, not assumed
- Review UI: page naming, action naming, element rename, "export skills"

## 4.4 `packages/mywright` (CLI)

- `mywright record --app com.bestbuy.buyphone --out skills/bestbuy` — extends the existing
  `mywright inspect` command (cli.ts:307) with record mode
- `mywright skills build` — regenerate page objects from skill files
- `mywright skills doctor` — report drift/stability from recent runs

## 4.5 `mywright-core` + `packages/test`

- Core: expose `queryAll` chain-with-fallback resolution (today `or()` covers most of it),
  and a `screen.matches(signature)` helper.
- **Drift events ride the existing step seam**: every locator action already flows through
  `setStepFn` → Playwright steps (`packages/test/src/fixtures.ts:193`). Emit chain-depth >0
  as a step attachment/annotation there — no new telemetry pipeline needed for v1. (The
  PostHog telemetry is coarse event pings; not the carrier for per-locator data.)
- Skill-page and network-capture fixtures plug into `base.extend` in
  `packages/test/src/fixtures.ts`, same pattern as the existing `device`/`screen` fixtures.

## 4.6 Out-of-framework (for the ads plan)

- **Analytics:** mitmproxy fixture (spawn `mitmdump` from a worker fixture, parse flows) —
  until the ROADMAP "Network Capture" ships. Certificate pinning in the Best Buy app is the
  known risk; fallback is a debug analytics console or backend export.

  Assertions the fixture must support, regardless of capture mechanism:
  - `ad_impression` fires when the placement becomes visible (scroll it into view, then
    read flows) — and **exactly once per visible placement**
  - **No duplicate impressions on small scrolls**: scroll ±50pt around the placement and
    assert the impression count is unchanged
  - `ad_click` fires on tap, before the PDP transition completes
  - Payload contains: placement ID, creative ID, product SKU, screen name, search query,
    position, timestamp — assert presence and shape, not exact values
  - Impression/click correlation: the click's placement+creative IDs match a prior impression
- **OCR fallback selectors:** post-v1; `locator.screenshot()` crops already exist, wire to a
  vision API only if native labels prove insufficient.
- **Fixed location/ZIP:** set in-app (Best Buy store/ZIP picker) during a recorded setup
  skill; no driver change needed.

## 4.7 Test environment discipline (per-run preconditions)

- **Test account, no real payment.** A dedicated Best Buy account with no saved cards or
  addresses. Sign-in is a recorded `sign-in` setup skill; credentials come from env vars,
  never from the repo. Structural guard in the cart skill: `checkoutButton` exists as an
  element (for placement checks) but no action ever taps it.
- **Clean app state before each run.** For a store-installed app, full data reset via
  uninstall/reinstall is not possible (no .ipa). The pragmatic ladder, applied in
  `test.beforeEach`:
  1. `terminateApp` → `launchApp` (kills in-memory state, always available)
  2. Recorded `reset-state` skill: clear cart, clear recent searches, re-pin ZIP in-app
  3. If Best Buy honors it, a `bestbuy://` deep link via `openUrl` to jump to a known screen
- **Session isolation for analytics:** restart the mitm flow file per test so impression
  counts are attributable to a single test.

Next: [05 — Best Buy skill catalog](05-bestbuy-skill-catalog.md)
