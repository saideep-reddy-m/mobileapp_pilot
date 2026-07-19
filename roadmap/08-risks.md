# 08 — Risks

> **Build status (2026-07-16):** Living document — rows below carry their own
> state. Two risks added since the table was written: (a) **dump-ui latency
> (2–22s per call)** is the binding performance constraint — a full home sweep
> costs ~2.6 minutes; scale plans (PLP/PDP/matrix/nightly) hit a wall without a
> mobilecli-server investigation or parallel devices (see ch. 13 §13.1); (b)
> **measurement trust** — the slot pipeline's numbers are not decision-grade
> until ch. 14's acceptance passes (confirmed double-counting + phantom slots,
> fix spec'd in 13 §13.9).

A risk is closed only by linking evidence (spike result, shipped mitigation) — never
silently deleted.

| # | Risk | Impact | Mitigation | Status |
|---|---|---|---|---|
| 1 | **Real-device support in mobilecli** — the whole plan gates on milestone 0. Simulator is not an option for iOS (App Store apps don't install on simulators). Audit evidence raises this risk on iOS: the driver is simulator-first (`resolveDevice` prefers simulators; agent auto-install is simulator-only — real iPhone needs manual `mywright install`; all real-device plumbing is inside the opaque pinned `mobilecli` binary). | Blocks iOS half of the plan | ½-day spike before any other work: manual agent install on a real iPhone, then `getViewHierarchy` against Best Buy | 🟠 root-caused 2026-07-18 — see 1c |
| 1c | **iOS real device — root cause isolated (2026-07-18, iPhone 16 Plus, iOS 26, devicekit 0.0.20, mobilecli 0.3.85 & 0.3.87).** Three verified findings: (a) **one-shot CLI calls are unusable on real iOS** — each call rebuilds the lockdown tunnel and times out ~20s, 3/3; the framework's server mode is unaffected (dumps 0.6–0.8s, faster than the Android emulator). (b) **Dumping the Best Buy app specifically fails 4/4** at a hard internal 10s agent deadline — its iOS accessibility snapshot (likely the webview-heavy home, see risk 3) exceeds it, and `dump ui` exposes no depth/timeout knobs. (c) **A failed Best Buy snapshot wedges the agent for ALL apps** until ~20s after Best Buy is terminated (verified recovery). Screenshots and app lifecycle work throughout. **2026-07-18 follow-up (blind-navigation probe):** the threshold is content-rich pages, not the app — search-suggestions screen dumps fine (57 nodes, 3.2s) while home AND the laptop PLP both blow the 10s limit. Full blind navigation (screenshot-guided taps in points, `device.io.text`, keyboard submit) works end-to-end, and screenshots capture the iOS ad placements perfectly: PayPal banner on home, a 'Sponsored' Lenovo as the FIRST laptop result plus a display banner on the PLP. So iOS ads exist and are visually verifiable today; only tree-based capture is blocked. | iOS tree-based ad capture blocked for Best Buy content pages; screenshot-based capture verified viable | File upstream (configurable snapshot timeout/depth) with this evidence; interim options: screenshot+OCR capture on iOS (screenshot path verified working), or evaluate a WDA-based driver exposing `customSnapshotTimeout`/`snapshotMaxDepth` | 🔴 blocked upstream, evidence attached |
| 1a | **Android leg — verified working.** 2026-07-12: `com.bestbuy.android` (v26.6.11) installed on an Android emulator (`Small_Phone`, API 17, `sdk_gphone16k_arm64`), reachable via `mobilecli devices`. `mobilecli dump ui` returns a full, deeply nested tree (67+ elements) immediately after `apps launch` — no simulator-vs-emulator caveat applies here (Android emulators run store-installed APKs natively, unlike iOS simulators). `io tap`/`io text`/`io keys` drive it. One real finding: `dump ui` can return an empty tree (`"data": {}`) for a beat during a screen transition — retry-with-backoff (as `inspect.ts`'s `attemptWithRetry` already does) is necessary, not optional. | — | Spike substantively de-risked for Android; carry the empty-tree-during-transition finding into milestone 0's retry logic | ✅ closed for Android, evidence in this row |
| 1b | **Real Android hardware — verified working.** 2026-07-16: full home suite passed on a physical Pixel 8a (Android 15, `52211JEKB04003`): 24 sweeps, `stable-tree` end, 5/5 expected slots rendered, zero errors, 1.9m total (27% faster than the emulator). `dump ui` and the devicekit agent worked with no manual setup. Two operational facts: (a) **the device pool prefers emulators** — with both online, an unpinned run silently used `Small_Phone`; real-device runs MUST pin `MOBILEWRIGHT_DEVICE_ID`; (b) the Pixel's 1080px density yields different raw bounds (870-wide banners vs 560 on the emulator) — empirical proof that ch. 14 §14.1's density normalization is mandatory for any cross-device slot classification. | — | Milestone 0's Android real-device leg closed; iOS remains the only open leg | ✅ closed for Android hardware |
| 2 | **Certificate pinning** blocks mitmproxy → analytics validation degrades to UI-only. | Loses §analytics | Fallback: debug event console or backend export; called out in the original test plan | 🔴 open |
| 3 | **Webview-rendered promos** — `webViewBridge` is real but mobilecli-only, works via JS-evaluate (no CDP input), and iOS flattens webview content so only a single unambiguous webview can attach per screen; real-device attach unverified. | Blind spots in placement detection | Detect at milestone 0; webview locators are In Progress on the main ROADMAP | 🔴 open |
| 4 | **Third-party app churn** — Best Buy ships weekly. | Constant selector breakage | This is exactly what locator chains + drift reports + cheap re-recording are designed to absorb. It's the justification for building skills at all, not a reason to avoid them. | 🟡 designed-for |
| 5 | **No stable IDs** (no app source): chains bottom out at label/text strategies more often. | Fragile pages | Stability scores identify fragile pages; OCR fallback as last resort (post-v1) | 🟡 partially refuted for Android — see below |
| 5a | **Android Best Buy app ships real semantic test IDs.** 2026-07-12: `mobilecli dump ui` against the live app shows identifiers like `UnifiedHeader-Search-Icon-TestID`, `HeroV2-Banner-Container-TestID`, `Home-Header-Search-Container-TestID`, `CreateAccountButtonTestID-sv` — the `-TestID` suffix convention strongly suggests a React Native `testID` prop surfaced to accessibility. This is a materially better starting point than assumed: chain resolution should hit `testId` (chain[0]) far more often on Android than the "label/text fallback" risk implied. Unverified: whether this holds on PLP/PDP/cart (only home + a permission/camera screen observed so far), and whether iOS ships the same testIDs (React Native apps usually do, via `accessibilityIdentifier`). | Reduces risk 5's severity for Android | 2026-07-17 real-device recon CONFIRMED coverage on PLP (`rn-sponsored`, `PromoPLPProductListItem-*`) and PDP (`Sponsored-PDP-Trench`, `Sponsored-Carousel-Item-*`) — see ch. 05 recon notes. **2026-07-19 iOS CONFIRMED IDENTICAL**: the real iPhone's Shop tab dumped (68 nodes, 3.3s — non-webview iOS screens dump fine) with the exact same identifiers as Android (`UnifiedHeader-SearchField-TestID`, `cartButton-UnifiedHeader-TestID`, `bottomTabItem-*`, plus per-category `Shoptab-Products-Button-TestID-<name>`). Cross-platform selector portability is real: Android selectors work unchanged on iOS wherever iOS trees are dumpable. Operational notes: taps at y≥~900pt land in the iPhone home-indicator gesture zone and are silently swallowed (tab icons are at y≈872pt); the agent only launches with the phone UNLOCKED. | 🟢 confirmed for BOTH platforms |
| 6 | **Learner produces noisy skills** (over-segmented pages, junk elements) early on. | Skill review burden | Human naming/approval gate in the review UI; provenance kept so bad merges are revertible | 🟡 designed-for |
| 7 | **Simulator Safari cannot load BestBuy.com PDPs** — PLP pages load and expose sponsored placements, but PDP URLs and PLP product taps hit Safari's `network connection was lost` page. | Blocks simulator fallback PDP ad capture | Keep the PDP spec gated by `BESTBUY_WEB_PDP_CAPTURE=1`; repair by validating PDP load on real device/native app first, then re-enable the spec once Safari or app navigation reaches PDP content. | 🔴 open |

## Current spike evidence

- 2026-07-12: `xcrun devicectl list devices` sees a paired real device:
  `A`, `iPhone 16 Plus`, identifier `3E41DD4F-C808-5D06-9727-D626EB7806B0`,
  state `available (paired)`.
- 2026-07-12: `mobilecli devices --include-offline` returns only simulators
  (`iPhone 17`, `iPhone 17 Pro`) and does not list the paired real device.
- 2026-07-12: `mobilecli agent status --device 3E41DD4F-C808-5D06-9727-D626EB7806B0`
  returns `device not found`.
- 2026-07-12: simulator Safari can open the BestBuy.com laptop PLP and expose
  `Sponsored` nodes, but direct BestBuy.com PDP URLs and product-title taps from the PLP
  both land on Safari's `network connection was lost` page. The disabled
  `e2e/src/ios/bestbuy-web-pdp-ads.test.ts` spec captures the intended repair target.

Milestone 0 remains open until mobilecli can enumerate and install/verify the agent on
the paired iPhone, then `e2e/src/ios/bestbuy-real-device-spike.test.ts` can confirm the
Best Buy app tree and any opaque WebView regions.

Next: [09 — Future architecture](09-future-architecture.md)
