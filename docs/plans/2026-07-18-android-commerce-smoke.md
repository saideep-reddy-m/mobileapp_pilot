# Android Commerce Smoke Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build and run an opt-in Best Buy Home-to-PLP-to-PDP smoke test on the connected Pixel 8a.

**Architecture:** Keep the route in one Android Playwright spec and put pure tree predicates in a small tested helper module. The test uses stable production test IDs, stage-specific waits, and Playwright attachments; it does not run in the default suite.

**Tech Stack:** TypeScript, Mywright Playwright fixtures, MobileCLI, Android real device.

---

### Task 1: Tree predicates

**Files:**
- Create: `e2e/src/lib/bestbuy-commerce.ts`
- Create: `e2e/src/lib/bestbuy-commerce.test.ts`

1. Write failing unit tests for finding a sponsored PLP product ancestor and
   extracting non-empty PDP identity fields.
2. Run the focused test and confirm the helper imports fail.
3. Implement the minimal recursive tree predicates.
4. Run the focused test and confirm it passes.

### Task 2: Guarded real-device route

**Files:**
- Create: `e2e/src/android/bestbuy-commerce-smoke.test.ts`
- Modify: `e2e/src/android/README.md`

1. Add the opt-in test with `BESTBUY_COMMERCE_SMOKE=1` gating.
2. Add Home, search-overlay, hydrated-PLP and PDP stage waits.
3. Attach screenshots, trees and a compact JSON route report.
4. Document the exact Pixel command and expected report attachments.

### Task 3: Real-device verification

1. Run the focused helper tests and lint.
2. Run the smoke on device `52211JEKB04003` with the patched MobileCLI binary.
3. Inspect the Playwright result and attachments.
4. Record any selector or timing correction in the Android README and recon note.
