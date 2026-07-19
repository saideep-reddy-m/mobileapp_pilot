# iOS Home Ad Evidence Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the screenshot-byte iOS Home sweep with a gap-intolerant, OCR-backed evidence report on the connected iPhone.

**Architecture:** Keep image-state and verdict logic in unit-tested TypeScript helpers. Use a small macOS Vision Swift executable for OCR, compiled once per guarded run, while the Playwright spec owns device control and attachments.

**Tech Stack:** TypeScript, Playwright/Mywright, Sharp, Swift Vision, MobileCLI, real iPhone.

---

### Task 1: Image and verdict contracts

**Files:**
- Create: `e2e/src/lib/ios-home-evidence.ts`
- Create: `e2e/src/lib/ios-home-evidence.test.ts`

1. Write failing tests for content-region health, completion certification and
   plain-language stage verdicts.
2. Run the focused tests and verify the missing module failure.
3. Implement the minimal pure helper logic.
4. Run the tests and verify they pass.

### Task 2: Vision OCR helper

**Files:**
- Create: `e2e/scripts/vision-ocr.swift`
- Create: `e2e/src/lib/vision-ocr.ts`
- Create: `e2e/src/lib/vision-ocr.test.ts`

1. Define and test parsing/filtering of Vision JSON output.
2. Implement compile-once invocation and normalized bounding-box conversion.
3. Verify OCR against a retained iPhone Home screenshot containing `Sponsored`.

### Task 3: Evidence-first real-device sweep

**Files:**
- Modify: `e2e/src/ios/bestbuy-real-device-home-sweep.test.ts`
- Modify: `e2e/src/ios/README.md`

1. Replace byte-size readiness with content-region health.
2. Add non-technical `test.step` names and stage records.
3. OCR each accepted viewport and attach sponsored evidence crops.
4. Always attach Markdown and JSON verdicts in `finally`.
5. Fail on loading gaps or max-cap completion.

### Task 4: Real-device proof

1. Run helper tests and lint.
2. Warm WebDriverAgent if needed.
3. Run the guarded sweep on `00008140-001A404E0AD1801C`.
4. Inspect every report attachment and confirm the overall verdict matches the
   completion evidence.
