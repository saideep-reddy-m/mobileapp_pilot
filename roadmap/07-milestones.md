# 07 — Milestones

> **Build status (2026-07-16):** The table below is the milestone-level truth;
> every chapter now carries its own detailed "Build status" block (built / not
> built / works-as-expected / known defects + why) — consult the chapter before
> picking up work in its area. Current build queue: finish ch. 14 §14.7 step 2
> by human-reviewing run `bestbuy-home-20260717003950207` and committing its
> replay baseline, then continue uncertainty → runtime trio → PLP. The capture
> and replay harness is built; candidate pipeline counts are not golden truth.

Status legend: ⬜ not started · 🔶 in progress · ✅ done. Closing a milestone requires
folding what was *learned* back into the affected chapters (see [README](README.md)).

| # | Milestone | Depends on | Effort | Status |
|---|---|---|---|---|
| 0 | **Spike:** mobilecli + real iPhone + Best Buy — confirm `getViewHierarchy()` sees the app; check for webview-opaque regions | — | ½ day | 🔶 (Android leg ✅ done — emulator + `com.bestbuy.android` v26.6.11 confirmed working via CLI, see [08 risk 1a](08-risks.md); iOS real-device leg still open) |
| 1 | **First useful version** (hand-written, no skills): search "laptop" → PLP sponsored detection → PDP detection → artifacts. Port of the Maps test. | 0 | 1 day | 🔶 (native Android home test shipped and passing on emulator — `e2e/src/android/bestbuy-home.test.ts`: nav stability + home placement capture, hero-webview opacity documented; search→PLP→PDP legs still open) |
| 2 | **Skill schema + runtime** (`@mywright/skills`: schema, SkillPage, chain resolution) | — | 3–4 days | ✅ |
| 3 | **Recorder** (inspector record mode: tap-through capture → recording.jsonl) | 2 | 4–5 days | ✅ |
| 4 | **Learner + generator** (segmentation, mining, merge, page-object emission, naming UI) | 3 | 5–7 days | ✅ (merge-into-existing-skills, navigation graph, and naming review shipped in `2e8f95f`/`2e92bef`/`cb85f02`; note: review/naming landed as a CLI flow in `mywright skills`, not the inspector UI originally planned — acceptable variation, revisit UI polish later) |
| 5 | **Best Buy skills recorded**; rewrite milestone-1 test on skills; add home/cart/store | 4 | 2 days | ⬜ |
| 6 | **Analytics fixture** (mitmproxy; pivot to debug console if cert-pinned) | 1 | 2–4 days | ⬜ |
| 7 | **Self-healing loop** (`skills doctor`, drift reports, re-record prompts) | 5 | 3 days | ⬜ |
| 8 | **Breadth expansion**: multiple search terms (`laptop`, `tv`, `headphones`, …) as a parameterized matrix over the same PLP skill; category browse; per-term placement baselines | 5 | 2 days | ⬜ |
| 9 | **Automation flywheel** (scheduled canary, drift-triggered re-record queue, corpus auto-growth — see [11](11-self-improvement-loop.md)) | 7 | 3–4 days | ⬜ |

Milestone 1 delivers value in ~1.5 days; everything after compounds it. Milestone 8 is
where skills pay off: adding a search term is one line in a data table, not a new test.
Milestone 9 is where maintenance stops being manual.

2026-07-12 note: Milestone 1 has started with a simulator-safe Safari fallback:
`e2e/src/ios/bestbuy-web-plp-ads.test.ts` opens BestBuy.com laptop search results,
captures `Sponsored` PLP placements, and attaches screenshot/tree/placement records.
This does not close Milestone 1 for the native Best Buy app; that still depends on
Milestone 0 real-device mobilecli enumeration.

2026-07-12 PDP note: PDP capture is specified in
`e2e/src/ios/bestbuy-web-pdp-ads.test.ts`, but it is gated behind
`BESTBUY_WEB_PDP_CAPTURE=1` because simulator Safari currently fails BestBuy.com PDP
loads with `network connection was lost`. Evidence checked: direct `.p?skuId=` URLs
and PLP product-title taps both route to the Safari error page, while the PLP itself
continues to load and expose sponsored placements.

2026-07-12 Milestone 2 note: `@mywright/skills` has started with the schema/runtime
slice: typed skill JSON validation, `SkillPage`, locator-chain fallback resolution,
drift callbacks when a fallback selector is used, and page signature assertion.
The generator, CLI command, and fixture integration were tracked as the final slice below.

2026-07-12 Milestone 2 completion note: generated typed page objects, `mywright skills
build`, and the `skillPage` test fixture integration are now implemented and verified.

2026-07-12 Milestone 3 note: recorder work has started in the inspector API. The first
slice adds serialized input forwarding (`/api/input/tap|type|swipe`) and recording
session endpoints (`/api/record/start|event|stop`) that capture before/after screenshots,
view trees, hit-tested target locators, and JSONL-ready recorded steps. The next slice
was browser UI controls for record mode, mirrored tap/type/swipe UX, and review/export
workflow.

2026-07-12 Milestone 3 completion note: the inspector UI now has record start/stop
controls, mirrored screenshot tap-through, type and swipe controls, and a JSONL review
plus download workflow. A browser-level inspector UI test covers the record flow against
mocked device APIs.

2026-07-12 Milestone 4 note: learner work has started with an offline recording-to-skill
slice. `@mywright/skills` can parse recorder JSONL, compute page structure hashes, mine
tap targets and transition actions into valid skill JSON, and `mywright skills learn`
writes those `.skill.json` files from a recording plus a hash-to-page-name map. Remaining
Milestone 4 work: richer segmentation/action merging, review UI naming/renaming, skill
merge into existing files, and navigation graph helpers.

Next: [08 — Risks](08-risks.md)
