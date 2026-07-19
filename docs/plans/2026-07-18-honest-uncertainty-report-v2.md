# Honest Uncertainty Report V2 Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make every ad-slot conclusion state how strongly it is supported and prevent incomplete or fallback evidence from being certified.

**Architecture:** Migrate only the decision-facing ad-slot report from schema v1 to strict schema v2. Each slot receives `confidence: measured | inferred | unknown`; certification is derived from sweep completeness, complete observations, concrete classification, crop evidence, and evaluated health. The raw sweep report remains v1 because it transports observations rather than certifying conclusions.

**Tech Stack:** TypeScript, Playwright unit tests, Mywright Android live tests, JSON report attachments.

---

## Why the schema changed

Schema v1 allowed `conclusionCertified: true` whenever observed health was not
`unknown`. That could certify a result from an inferred template, an incomplete
sweep, or evidence without an unclipped crop. Consumers could not distinguish a
measured conclusion from a fallback guess. Adding confidence without a schema bump
would let existing consumers silently interpret new semantics as the old contract,
so v2 is intentionally strict and breaking.

## Confidence contract

- `measured`: complete trusted sweep, complete non-fragment observation, concrete
  measured classification, crop evidence, and evaluated health.
- `inferred`: the slot was observed but one or more measurement requirements are
  absent; the conclusion remains uncertified.
- `unknown`: the slot was not observed during an incomplete sweep, or observed
  health cannot be evaluated.
- A missing expected slot may be certified only after a trusted complete sweep.
- Analytics remains `not-observable`; it does not affect visual confidence.

### Task 1: Lock v2 behavior with failing tests

**Files:**
- Modify: `e2e/src/lib/ad-slot-report.test.ts`

1. Change the expected schema version from 1 to 2.
2. Add tests for measured observed slots, inferred structural/fallback slots,
   observed slots in incomplete sweeps, missing slots, and missing crop evidence.
3. Run `npx playwright test --config=e2e/playwright.unit.config.ts e2e/src/lib/ad-slot-report.test.ts`.
4. Confirm failure because v2 and confidence do not exist yet.

### Task 2: Implement the strict report v2 contract

**Files:**
- Modify: `e2e/src/lib/ad-slot-report.ts`

1. Replace `AdSlotReportSlotV1`/`AdSlotReportV1` with v2 types.
2. Pass sweep completeness into observed-slot reporting.
3. Derive confidence and certification from the complete evidence chain.
4. Add explicit reasons for every uncertified observed conclusion.
5. Run the focused report test and confirm it passes.

### Task 3: Record the decision and tomorrow's live validation

**Files:**
- Modify: `roadmap/14-trustworthy-measurement.md`
- Create: `e2e/src/android/README.md`

1. Add a dated rationale explaining why v1 was replaced.
2. Record the expected live-result checks: schema v2, confidence distribution,
   zero certified inferred/unknown slots, and no certification on incomplete runs.
3. Include the exact `Small_Phone` command and required report fields.

### Task 4: Verify the migration

**Files:** none

1. Run focused ad-slot report tests.
2. Run the full unit suite.
3. Run `npm run lint`.
4. Preserve live Android validation as the next explicit step; do not claim live
   success from unit tests.
