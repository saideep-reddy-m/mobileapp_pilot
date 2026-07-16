# 01 — Current State

> **Build status (2026-07-16):** Reference chapter — no build items. Facts were
> verified by the 2026-07-12 full-framework audit and remain accurate, except:
> the inspector has since gained input/record routes (ch. 03), and the reporter
> now defaults on (ch. 12). Trust the table's file pointers; for anything
> pipeline-related, ch. 13/14 status blocks are newer.


What already exists and is reused by this plan.

| Capability | Where | Status |
|---|---|---|
| View hierarchy with bounds, labels, identifiers | `@mywright/protocol` `ViewNode`, `screen.viewTree()` | ✅ shipped |
| Locator engine: testId / role / label / text / type, `filter`, `and`/`or`, `nth`, chaining | `mywright-core/src/query-engine.ts` | ✅ shipped |
| Best-locator derivation from a tapped node (testId > role > label > text) | `inspector/src/lib/locator-derivation.ts` | ✅ shipped |
| Inspector server that owns a device session (device-manager, routes) | `packages/inspector` | ✅ shipped |
| Ad-label detection pattern (flatten tree → regex → attach artifacts) | `e2e/src/ios/maps-bestbuy-ads.test.ts` | ✅ proven |
| Video recording, per-element cropped screenshots, `testInfo.attach` | core + test runner | ✅ shipped |
| Conformance suite — webview specs run on-device **and** against desktop Chromium as a parity oracle | `e2e/src/conformance` | ✅ shipped (webview-focused; native driver methods largely uncovered) |
| Inspector **web UI**: device picker, screenshot pane, element list with derived locators (`GET /api/inspect` returns screenshot + tree + locators in one snapshot) | `packages/inspector/public`, `routes/inspect.ts` | ✅ shipped — read-only, poll-based, no input forwarding |
| `mywright inspect` CLI command (opens the inspector in a browser) | `packages/mywright/src/cli.ts:307` | ✅ shipped |
| Device pool: per-worker allocation coordinator over HTTP, release-on-disconnect, install dedup | `packages/mywright/src/device-pool` | ✅ shipped |
| Step seam: every locator action already flows through one injectable `setStepFn` hook into Playwright steps (title + source location + timing) | `packages/test/src/fixtures.ts:193`, `mywright-core/src/screen.ts:30` | ✅ shipped — natural carrier for drift events |
| mobilecli binary pinned by exact version (`0.3.85`) | `driver-mobilecli/package.json` | ✅ shipped |
| Codegen (record → generate test code) | ROADMAP | 📋 planned — this plan implements it, generalized to skills |
| Network capture (.har) | ROADMAP | 📋 planned — needed for analytics validation |
| Device logs (os_log / logcat) | ROADMAP | 📋 planned — alternate analytics signal |

Gaps this plan must fill: recording user interactions (inspector is read-only today —
no tap forwarding, no screencast in either driver; "live" view is screenshot polling),
page identification, skill storage/runtime, self-healing locator chains, network capture
for analytics, native-method conformance coverage, and device tests in CI (CI currently
runs only mocked unit tests; all device/e2e suites are manual).

Verified constraints from the full-framework audit (2026-07-11):

- **Real-device support is simulator-first.** `resolveDevice` prefers simulators/emulators;
  the automation agent auto-installs only on simulators — a real iPhone requires manual
  `mywright install`; all real-device plumbing is delegated to the pinned `mobilecli`
  binary. Milestone 0 must validate this path end-to-end.
- **WebView bridge is mobilecli-only** (mobilenext implements neither `webViewBridge` nor
  `applyDeviceSettings`), and iOS flattens webview content — only a single unambiguous
  webview can be attached per screen.
- **Runner is Playwright underneath**: fixtures extend `@playwright/test`
  (`packages/test/src/fixtures.ts`) — new fixtures (network capture, skill pages) plug in
  there; `defineConfig` auto-injects device-pool global setup/teardown.

Next: [02 — Skill model](02-skill-model.md)
