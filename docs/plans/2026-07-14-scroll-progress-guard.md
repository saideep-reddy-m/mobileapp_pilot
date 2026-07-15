# Scroll Progress Guard Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Stop full-page sweeps when two consecutive swipes cannot move stable page content, then run the Best Buy Home canary with a 45-viewport cap.

**Architecture:** `sweepPage()` will derive position maps for stable, non-system nodes from consecutive accessibility trees. A swipe counts as no progress only when at least one stable content node appears in both trees and none of those shared nodes changes vertical position; two consecutive no-progress observations end the sweep with `no-scroll-progress`. The existing footer, stable-tree, and explicit-cap exits remain available.

**Tech Stack:** TypeScript, Playwright Test, Mywright Android driver, synthetic `ViewNode` unit fixtures.

---

### Task 1: Specify the no-scroll behavior

**Files:**
- Modify: `e2e/src/lib/page-sweep.test.ts`

**Step 1: Write the failing test**

Add a synthetic sequence where a stable content anchor stays at the same `y` position while unrelated carousel text changes. Assert that the sweep stops after two consecutive non-moving swipes with `endReason: 'no-scroll-progress'` and three captured viewports.

**Step 2: Run test to verify it fails**

Run: `npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/page-sweep.test.ts -g "no scroll progress"`

Expected: FAIL because `no-scroll-progress` is not a valid or produced end reason.

### Task 2: Implement the scroll-progress guard

**Files:**
- Modify: `e2e/src/lib/page-sweep.ts`
- Test: `e2e/src/lib/page-sweep.test.ts`

**Step 1: Add the new end reason**

Extend `SweepEndReason` with `no-scroll-progress`.

**Step 2: Compare stable node positions**

Build a map keyed by stable node identity and occurrence. Ignore system UI, fixed app chrome, nodes without identifiers, invisible/zero-sized nodes, and loading skeleton identifiers. Count no progress only when shared content anchors exist and every shared anchor keeps the same `y` position.

**Step 3: Require two consecutive no-progress observations**

Reset the counter whenever shared content moves or no comparable anchor exists. Stop and attach final evidence when the counter reaches two.

**Step 4: Run focused unit tests**

Run: `npx playwright test --config=e2e/mobilewright.config.ts --project=android e2e/src/lib/page-sweep.test.ts`

Expected: all page-sweep unit tests pass.

### Task 3: Run the 45-viewport Home canary

**Files:**
- Modify: `e2e/src/android/bestbuy-home.test.ts`

**Step 1: Raise the explicit Home cap**

Change `HOME_SWEEP_CAP` from `35` to `45`.

**Step 2: Run static verification**

Run: `npm run lint`

Expected: TypeScript and ESLint pass.

**Step 3: Run the Android Home placement test**

Run the focused `captures home page ad/promo placements` test with the Android project and JSON reporter.

Expected: the test captures placement/tree evidence and reports one of `no-scroll-progress`, `stable-tree`, or `max-sweeps` honestly.

### Task 4: Produce the useful placement report

**Files:**
- Read: generated `home-placements.json`, summary, trees, and screenshots

**Step 1: Group raw accessibility records**

Collapse labels, containers, overlays, and product children into distinct ad modules. Preserve the number of creatives within sponsored recommendation modules.

**Step 2: Classify each placement**

Report sweep location, creative, Sponsored disclosure, design-document template and size when supported, actual runtime bounds, and confidence where clipping prevents exact size confirmation.

**Step 3: State coverage limits**

Treat `no-scroll-progress` as reached bottom, `max-sweeps` as truncated, and loading skeleton evidence as incomplete loading rather than page completion.
