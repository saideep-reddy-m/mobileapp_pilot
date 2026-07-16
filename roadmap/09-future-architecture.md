# 09 — Future Architecture (what gets built on top)

> **Build status (2026-07-16):** ❌ Not started — by design; everything here
> consumes skills + telemetry. Prerequisite reality check: skill files exist
> (ch. 02, with caveats) but the telemetry these features feed on is not usable
> yet — drift events are undeduped and polluted by timing flakes until the
> ch. 02 runtime fixes land.


The skills layer is deliberately a platform, not a feature. Everything below consumes the
same three artifacts: **skill files**, the **navigation graph**, and **run telemetry**
(drift events, stability scores, placement captures).

## 9.1 Near-term (consumes skills directly)

- **Ad-monitoring as a product.** The Best Buy suite stops being "tests" and becomes a
  scheduled monitor: nightly runs per search-term matrix → placement captures appended to a
  time-series store → dashboard of placement presence, position, size, and label compliance
  over app versions. Diffs ("sponsored carousel disappeared from PDP in v25.3") become
  alerts, not test failures.
- **Visual regression on placements.** `locator.screenshot()` crops per placement + the
  ROADMAP's screenshot-diffing item = pixel-level creative change detection, scoped to ad
  regions so app-wide UI churn doesn't flake it.
- **Codegen, completed.** The ROADMAP codegen item falls out of the recorder for free:
  a recording that isn't merged into skills can instead be emitted as a linear test script.
  Same pipeline, two back-ends (skill merge vs. script emission).
- **Route planner.** The navigation graph (`transitionsTo`) enables
  `await app.goto('product-detail', { via: 'search', query: 'laptop' })` — shortest-path
  navigation to any recorded page, with automatic recovery (relaunch → re-route) when a test
  lands somewhere unexpected.

## 9.2 Mid-term (consumes skills + an agent)

- **Mobilewright MCP (already on ROADMAP) with skills as tools.** Each skill action becomes
  an MCP tool (`bestbuy.search(query)`, `bestbuy.openProduct(i)`). An AI agent then operates
  the app at *intent* level with deterministic, recorded primitives underneath — far more
  reliable than an agent tapping coordinates from screenshots.
- **Autonomous exploration.** Invert the recorder: an agent (or a BFS crawler) drives the
  app itself, using page signatures to detect novel screens, proposing new skills for human
  review. The human's role shrinks from *demonstrating* to *approving*.
- **LLM-assisted self-healing.** Today's drift handling is chain fallback + doctor reports.
  Next step: on full locator miss, feed (old node, new tree, screenshot crop) to a model to
  propose the repaired chain as a PR against the skill file — human merges, provenance kept.
- **Cross-app skill library.** Signatures and chains are app-agnostic; system pages (iOS
  permission dialogs, sign-in-with-Apple sheets, cookie banners) become shared skills every
  suite imports. Retail-app archetypes (search → PLP → PDP → cart) become templates that
  bootstrap new-app onboarding.

## 9.3 Long-term

- **Fleet + sharding for monitors.** ROADMAP's fleet CLI + skills = the same monitor across
  N real devices / OS versions / app versions in parallel, with per-device drift telemetry.
- **Skill registry.** Versioned, published skill packages (`@skills/bestbuy-ios`), consumed
  across repos; CI gates on skill-version bumps the way lockfiles gate dependency bumps.
- **Analytics contract testing.** Once network capture ships in-framework, the assertion
  list in [04 §4.6](04-framework-changes.md) becomes a declarative contract file per
  placement (`expects: ad_impression{sku, position, …}`) validated automatically for every
  capture record.

Next: [10 — Reliability & maintenance](10-reliability-maintenance.md)
