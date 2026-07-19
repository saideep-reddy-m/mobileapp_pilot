# mywright Roadmap — Skill Learning & Ads Validation

A living, chaptered plan for evolving mywright from a test framework into a
**self-improving mobile automation platform**: page skills learned from user
demonstration, self-healing locators, ad-placement validation for the Best Buy iOS app,
and an autonomous loop that strengthens skills with every run.

## Chapters

| # | Chapter | Theme |
|---|---|---|
| 01 | [Current state](01-current-state.md) | What exists today and is reused |
| 02 | [Skill model](02-skill-model.md) | Skill files, locator chains, page signatures |
| 03 | [Learning by demonstration](03-learning-by-demonstration.md) | Recorder + learner pipeline |
| 04 | [Framework changes](04-framework-changes.md) | Per-package changes + test environment discipline |
| 05 | [Best Buy skill catalog](05-bestbuy-skill-catalog.md) | The six page skills to record |
| 06 | [Ad-placement layer](06-ad-placement-layer.md) | Capture records + size/label checks |
| 07 | [Milestones](07-milestones.md) | Build order and effort |
| 08 | [Risks](08-risks.md) | What can sink this, and mitigations |
| 09 | [Future architecture](09-future-architecture.md) | What gets built on top of skills |
| 10 | [Reliability & maintenance](10-reliability-maintenance.md) | Keeping framework and skills from rotting |
| 11 | [Self-improvement loop](11-self-improvement-loop.md) | How the system learns and upgrades itself automatically |
| 12 | [Run reports with evidence](12-run-reports.md) | Playwright-style HTML report + placement dashboard after every run |
| 13 | [Full-page sweep](13-full-page-sweep.md) | **Build spec:** scroll every page to its true end (footer ads included) and capture placements per viewport |
| 14 | [Trustworthy measurement](14-trustworthy-measurement.md) | **Build spec:** calibration against human-counted truth, honest uncertainty, self-checking invariants — what makes the ad reports defensible |
| 15 | [Operating instructions](15-operating-instructions.md) | Standing orders for any model/session working on this project — intent, verification, self-attack, the final gate. Read on your first task. |
| 16 | [Insider build plan](16-insider-build-plan.md) | **Conditional:** what to build once internal Best Buy access (slot testIDs, analytics, spec) lands — each track deletes a heuristic |

## Build status blocks

Every chapter opens with a `> **Build status (date)**` blockquote stating what is
built, what isn't, whether the built parts work as designed, and — when they
don't — *why* and where the fix is scheduled. **Any session picking up work must
read the target chapter's block first, and must update it in the same PR when
its facts change.** A chapter whose block contradicts the code is a bug; fix the
block or the code, never leave them disagreeing.

## How this roadmap stays alive

This folder is governed like the skills it describes — it must improve with experience,
not decay:

1. **Milestone close-out updates chapters.** Finishing a milestone in ch. 07 requires a PR
   that flips its status and folds what was *learned* (not just what was done) back into
   the affected chapters.
2. **Telemetry feeds the plan.** `skills doctor` output, drift trends, and canary results
   are reviewed on a fixed cadence (ch. 11); recurring findings become new roadmap items
   here rather than tribal knowledge.
3. **Risks are retired explicitly.** A risk in ch. 08 is closed only by linking the
   evidence (spike result, shipped mitigation) — never silently deleted.
4. **Docs follow code.** A PR that changes the skill schema, protocol, or recorder updates
   the matching chapter in the same PR — enforced by review convention, same rule as the
   conformance suite.

Related: the top-level [ROADMAP.md](../ROADMAP.md) tracks general framework features
(WebView, Flutter, network capture…). This folder is the deep plan for the skill-learning
and ads-validation track; items graduating from here land there when shipped.
