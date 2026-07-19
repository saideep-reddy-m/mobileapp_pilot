# 16 — Insider Build Plan (what to build once internal access lands)

> **Build status (2026-07-19):** Conditional plan — nothing here starts until the
> matching internal resource arrives (see [docs/requests](../docs/requests/README.md)).
> The user is an automation engineer AT Best Buy; the whole earlier roadmap
> assumed black-box/no-source access and solved several problems with heuristics.
> Each track below FIRES when its request is granted and DELETES the heuristic it
> replaces. Read [ch. 15 operating instructions](15-operating-instructions.md)
> first; this chapter is executable wherever the internal resource and this repo
> coexist (likely the work laptop with a clone of this branch).

## How to use this chapter

Three independent tracks, keyed to the three requests. They don't depend on each
other — build whichever lands first. Each track states: **trigger** (what you
received), **build**, **acceptance** (evidence the build is real), and **what it
retires** (heuristic code that can now be deleted).

Environment note: internal resources (debug build, real analytics, staging)
live on the work laptop. Clone this branch there, or carry the specific files.
The repo itself has no secrets; keep credentials/schemas out of git — pass them
via env vars, exactly as the existing config already reads
`MOBILEWRIGHT_DEVICE_ID`.

---

## Track A — slot-specific testIDs (from request 01)

**Trigger:** the app team ships unique per-slot IDs (e.g. `AdSlot-home-marquee-1`).

**Build:**
1. Rewrite the slot catalogs (`e2e/src/lib/bestbuy-home-slot-catalog.ts`, and new
   PLP/PDP catalogs) to key each slot on its exact testID. One identifier → one
   logical slot, no size disambiguation.
2. In `ad-slot-tracker.ts`, make slot identity the testID string. Position/gap
   logic stays only as a sanity check, not as the identity source.
3. Delete the aspect-ratio `matchingTemplate` fallback in `page-sweep.ts` — it
   only exists to guess which logical slot a shared container is. Template
   becomes pure reporting metadata.
4. Update the synthetic corpus fixture to the new IDs, and re-derive the
   `expected` counts (they should now be exact and stable).

**Acceptance:** live home sweep reports `observedSlots === expectedSlots` (today
it's 7 vs 5 — the phantoms are exactly what per-slot IDs eliminate); a second
run agrees exactly; no `unclassified`/ratio path is hit for identity.

**Retires:** the entire §13.9/§14.1 identity heuristic complexity — density
normalization, fragment-vs-classification rules, ratio matching, position-band
matching. Keep the *geometry module* (still used for health/visibility); delete
the identity-from-geometry logic. This is a large net deletion.

---

## Track B — analytics access (from request 02) — HIGHEST JOB VALUE

**Trigger:** a debug build where analytics are observable, plus the event schema.
Two capture paths; build for whichever you got.

### B1 — proxy capture (pinning relaxed / QA proxy)
1. New worker fixture in `packages/test` (or `e2e`) that spawns `mitmdump`
   before the run and points the device's proxy at it. Model it on the existing
   device-pool fixture wiring; parse the flow dump after each test.
2. Filter flows to the analytics host; parse impression/click events.

### B2 — on-device event console / log
1. Add a driver call or log-tail that reads the debug event stream over the
   automation bridge (ask the ads team the exact mechanism).
2. Buffer events per test, correlated to the sweep timeline.

### Both paths then build the same assertions (per the original test plan §6):
3. `AnalyticsCheck` in `ad-slot.ts` already exists as a placeholder
   (`status: 'not-observable'`). Wire it to real data: for each slot observed on
   screen, assert its impression event appears, **exactly once**, with a payload
   containing placement/slot ID, creative ID, SKU, screen, query, position,
   timestamp (presence + shape).
4. No-dupes check: scroll ±50pt around a settled slot, assert impression count
   unchanged.
5. Click check: tap a slot, assert `ad_click` fires before the destination
   commits; correlate its placement/creative IDs to a prior impression.
6. Session isolation: fresh capture per test so counts are attributable.

**Acceptance:** a home run emits an "actual vs. expected analytics" report where
every rendered slot has a verified impression; a deliberately-suppressed event
(e.g. scroll a slot off before it's viewable) shows as a missing impression, not
a false pass. This is the evidence-gate principle applied to analytics.

**Retires:** the honest-but-empty `not-observable` placeholders become real
verdicts. Removes the biggest gap in the whole project — UI-only validation.

---

## Track C — official slot spec + test infra (from request 03)

**Trigger:** the ads team's placement spec; and/or a test account + staging.

**Build:**
1. Encode the official spec as the catalog source of truth (per page: expected
   slots, sizes, disclosure requirements, conditional visibility). Reports become
   "actual vs. spec."
2. With a test account (no real payment): add cart + checkout-upsell coverage —
   the pages we deliberately skipped on a personal account. Keep the structural
   guard: `checkoutButton` is inspected, never tapped.
3. With staging + fixed ZIP: make location-dependent placements deterministic;
   record the ZIP/store in run metadata.
4. Device lab: point `MOBILEWRIGHT_DEVICE_ID` / the device pool at the team pool;
   real-device-first (it ran ~27% faster than the emulator).

**Acceptance:** catalog diff against the spec is empty; cart/checkout slots
captured with evidence; a location-dependent slot is stable across two runs.

**Retires:** hand-counted calibration baselines (§14.2) — the spec is the ground
truth. Personal-account/personal-device constraints throughout.

---

## Convergence — the deliverable for the team

Once any two of A/B/C land, assemble the team-facing output:

- **The report** ([ch. 12 phase 3](12-run-reports.md)): per-run, per-page slot
  table — expected vs observed, size/disclosure pass/fail, and (with Track B)
  impression/click verdicts, with screenshot crops. This is what goes to ads
  engineering / leadership.
- **CI** ([ch. 10](10-reliability-maintenance.md)): the device-free corpus replay
  + invariants run on every commit; the live sweep runs nightly on the device
  lab; the report publishes as a build artifact.
- **iOS** (see [risk 1c](08-risks.md)): still needs the upstream snapshot-timeout
  fix for content pages, OR the screenshot+OCR fallback. Non-webview iOS screens
  already work; testIDs are identical to Android (verified). If you can also file
  the internal ask for the iOS agent's snapshot limit, that closes the last gap.

## Sequencing once resources are in hand

1. **Track B first if analytics access lands** — it's the job's core deliverable
   and independent of the others.
2. **Track A** whenever the testIDs land — it's a large simplification and makes
   every report trustworthy; do it before scaling to more pages.
3. **Track C** to productionize (spec-based reports, CI, device lab).
4. Then breadth: PLP/PDP/cart/store catalogs, multi-search-term matrix
   ([ch. 5](05-bestbuy-skill-catalog.md), milestone 8).

Everything already built — sweep engine, detection, evidence reports, real-device
coverage on both platforms, the trust program — stays. These tracks remove the
scaffolding we needed only because we were outside; the core is done.
