import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@mywright/test';
import {
  analyzeIosHomeFrame,
  buildIosHomeVerdict,
  type IosHomeEndReason,
  type IosHomeFrameHealth,
} from '../lib/ios-home-evidence.js';
import {
  classifySponsoredPlacement,
  compileVisionOcr,
  cropSponsoredEvidence,
  findSponsoredDisclosures,
  runVisionOcr,
  type VisionTextObservation,
} from '../lib/vision-ocr.js';

const BESTBUY_BUNDLE_ID = process.env['BESTBUY_BUNDLE_ID'] ?? 'com.bestbuy.buyphone';
const RUN_REAL_DEVICE_HOME_SWEEP = process.env['BESTBUY_REAL_DEVICE_HOME_SWEEP'] === '1';
const MAX_SWIPES = 35;
const CONTENT_WAIT_MS = 20_000;
const CONTENT_RETRY_MS = 2_000;
const RECOVERY_TRIGGER_DISTANCE = 350;
const RECOVERY_RETURN_DISTANCE = 230;
const RECOVERY_SETTLE_MS = 5_000;
const STABLE_SCREENSHOTS_TO_STOP = 3;
const VISION_OCR_SOURCE = fileURLToPath(
  new URL('../../scripts/vision-ocr.swift', import.meta.url),
);

interface SponsoredEvidence {
  text: string;
  confidence: number;
  bounds: VisionTextObservation['bounds'];
  attachment: string;
  cropSha256: string;
  placementLabel: string;
  nearbyVisibleText: string[];
}

interface ViewportEvidence {
  index: number;
  screenshotAttachment: string;
  bytes: number;
  sha256: string;
  changedFromPrevious: boolean | null;
  loadingWaitMs: number;
  rejectedLoadingAttempts: number;
  health: IosHomeFrameHealth;
  ocrObservationCount: number;
  sponsoredEvidence: SponsoredEvidence[];
}

interface RejectedFrame {
  viewportIndex: number;
  attempt: number;
  attachment: string;
  health: IosHomeFrameHealth;
}

interface RecoveryAction {
  viewportIndex: number;
  action: string;
  outcome: 'loaded-content-restored' | 'content-still-loading';
}

test.use({ platform: 'ios' });

test.skip(
  !RUN_REAL_DEVICE_HOME_SWEEP,
  'Set BESTBUY_REAL_DEVICE_HOME_SWEEP=1 to run the real-device Best Buy Home sweep',
);
test.skip(
  RUN_REAL_DEVICE_HOME_SWEEP && !process.env['MOBILEWRIGHT_DEVICE_ID'],
  'Set MOBILEWRIGHT_DEVICE_ID to the real iPhone id so the sweep does not allocate a simulator',
);

test(
  'Customer can scroll the full Best Buy Home page and review every visibly sponsored ad',
  async ({ device, screen }, testInfo) => {
    test.setTimeout(360_000);

    const viewports: ViewportEvidence[] = [];
    const rejectedFrames: RejectedFrame[] = [];
    const recoveryActions: RecoveryAction[] = [];
    const ocrExecutable = testInfo.outputPath('vision-ocr');
    let endReason: IosHomeEndReason = 'not-run';
    let runError: unknown;

    try {
      await test.step('Open Best Buy Home on the connected iPhone', async () => {
        await compileVisionOcr(VISION_OCR_SOURCE, ocrExecutable);
        await device.terminateApp(BESTBUY_BUNDLE_ID).catch(() => {});
        await device.launchApp(BESTBUY_BUNDLE_ID, { noWaitAfter: true });
        await sleep(8_000);
      });

      await test.step('Review each loaded Home section and save visual evidence', async () => {
        let previousHash: string | undefined;
        let stableScreenshots = 0;

        for (let index = 0; index <= MAX_SWIPES; index += 1) {
          let capture = await captureLoadedScreenshot(screen, index, testInfo, rejectedFrames);
          if (!capture) {
            await screen.swipe('up', {
              distance: RECOVERY_TRIGGER_DISTANCE,
              startX: 215,
              startY: 780,
            });
            await sleep(RECOVERY_SETTLE_MS);
            await screen.swipe('down', {
              distance: RECOVERY_RETURN_DISTANCE,
              startX: 215,
              startY: 420,
            });
            await sleep(RECOVERY_SETTLE_MS);
            capture = await captureLoadedScreenshot(screen, index, testInfo, rejectedFrames);
            recoveryActions.push({
              viewportIndex: index,
              action: `One recovery bounce: ${RECOVERY_TRIGGER_DISTANCE} points up, then ${RECOVERY_RETURN_DISTANCE} points back down, for ${RECOVERY_TRIGGER_DISTANCE - RECOVERY_RETURN_DISTANCE} points of net progress.`,
              outcome: capture ? 'loaded-content-restored' : 'content-still-loading',
            });
            if (!capture) {
              endReason = 'incomplete-loading';
              throw new Error(
                `Home viewport ${index} remained in a loading or low-information state after the wait and one bounded recovery nudge.`,
              );
            }
          }

          const screenshotAttachment = `Evidence - Home viewport ${pad(index)} - full screen`;
          await testInfo.attach(screenshotAttachment, {
            body: capture.screenshot,
            contentType: 'image/png',
          });

          const imagePath = testInfo.outputPath(`home-viewport-${pad(index)}.png`);
          await writeFile(imagePath, capture.screenshot);
          const observations = await runVisionOcr(ocrExecutable, imagePath);
          const disclosures = findSponsoredDisclosures(observations);
          const sponsoredEvidence: SponsoredEvidence[] = [];

          for (const [occurrence, disclosure] of disclosures.entries()) {
            const attachment = `Evidence - sponsored ad - viewport ${pad(index)} - occurrence ${occurrence + 1}`;
            const crop = await cropSponsoredEvidence(capture.screenshot, disclosure);
            await testInfo.attach(attachment, { body: crop, contentType: 'image/png' });
            sponsoredEvidence.push({
              text: disclosure.text,
              confidence: disclosure.confidence,
              bounds: disclosure.bounds,
              attachment,
              cropSha256: sha256(crop),
              placementLabel: classifySponsoredPlacement(observations, disclosure),
              nearbyVisibleText: observations
                .filter((observation) => isNearDisclosure(observation, disclosure))
                .map((observation) => observation.text),
            });
          }

          const hash = sha256(capture.screenshot);
          const changedFromPrevious = previousHash === undefined ? null : hash !== previousHash;
          viewports.push({
            index,
            screenshotAttachment,
            bytes: capture.screenshot.length,
            sha256: hash,
            changedFromPrevious,
            loadingWaitMs: capture.waitMs,
            rejectedLoadingAttempts: capture.rejectedAttempts,
            health: capture.health,
            ocrObservationCount: observations.length,
            sponsoredEvidence,
          });

          previousHash = hash;
          stableScreenshots = changedFromPrevious === false ? stableScreenshots + 1 : 0;
          if (stableScreenshots >= STABLE_SCREENSHOTS_TO_STOP) {
            endReason = 'no-scroll-progress';
            break;
          }

          if (index === MAX_SWIPES) {
            endReason = 'incomplete-max-cap';
            break;
          }

          await screen.swipe('up', { distance: 350, startX: 215, startY: 780 });
          await sleep(1_500);
        }
      });

      await test.step('Confirm that the real end of Home was reached', async () => {
        expect(endReason).toBe('no-scroll-progress');
      });
    } catch (error) {
      runError = error;
    } finally {
      await test.step('Prepare a plain-language result with pass or failure evidence', async () => {
        const sponsoredEvidenceCount = viewports.reduce(
          (count, viewport) => count + viewport.sponsoredEvidence.length,
          0,
        );
        const allSponsoredEvidence = viewports.flatMap(
          (viewport) => viewport.sponsoredEvidence.map((evidence) => ({
            viewportIndex: viewport.index,
            ...evidence,
          })),
        );
        const distinctSponsoredPlacements = [...new Map(
          allSponsoredEvidence.map((evidence) => [evidence.placementLabel, evidence]),
        ).values()];
        const evidenceCropVariantCount = new Set(
          allSponsoredEvidence.map((evidence) => evidence.cropSha256),
        ).size;
        const verdict = buildIosHomeVerdict({
          endReason,
          acceptedViewportCount: viewports.length,
          ocrCompletedViewportCount: viewports.filter(
            (viewport) => viewport.ocrObservationCount >= 0,
          ).length,
          sponsoredEvidenceCount,
          analyticsObserved: false,
        });
        const report = {
          testPurpose: 'Scroll the full Best Buy iOS Home page and preserve evidence for every visible Sponsored disclosure.',
          whatCountsAsAnAd: 'Only content with a visible Sponsored disclosure is counted as a sponsored ad. First-party Best Buy promotions are not counted here.',
          bundleId: BESTBUY_BUNDLE_ID,
          deviceId: process.env['MOBILEWRIGHT_DEVICE_ID'],
          overallResult: verdict.overall,
          coverageCertified: verdict.coverageCertified,
          conclusion: verdict.plainLanguageConclusion,
          analytics: verdict.analytics,
          analyticsExplanation: 'This screenshot sweep does not inspect network analytics events.',
          endReason,
          acceptedViewportCount: viewports.length,
          rejectedLoadingFrameCount: rejectedFrames.length,
          recoveryActions,
          sponsoredDisclosureOccurrenceCount: sponsoredEvidenceCount,
          distinctSponsoredPlacementCount: distinctSponsoredPlacements.length,
          distinctSponsoredPlacements,
          evidenceCropVariantCount,
          countExplanation: 'Occurrences are reported by viewport. Placements are grouped by the nearest visible OCR label; crop hashes identify evidence variants only.',
          failure: runError instanceof Error ? runError.message : runError ? String(runError) : null,
          viewports,
          rejectedFrames,
        };

        await testInfo.attach('RESULT - Best Buy iOS Home ad evidence.json', {
          body: JSON.stringify(report, null, 2),
          contentType: 'application/json',
        });
        await testInfo.attach('RESULT - Read this first.md', {
          body: plainLanguageReport(report),
          contentType: 'text/markdown',
        });

        if (verdict.overall !== 'PASS' && !runError) {
          runError = new Error(verdict.plainLanguageConclusion);
        }
      });
    }

    if (runError) throw runError;
  },
);

async function captureLoadedScreenshot(
  screen: { screenshot(): Promise<Buffer> },
  viewportIndex: number,
  testInfo: { attach(name: string, options: { body: Buffer; contentType: string }): Promise<void> },
  rejectedFrames: RejectedFrame[],
): Promise<{
  screenshot: Buffer;
  health: IosHomeFrameHealth;
  waitMs: number;
  rejectedAttempts: number;
} | undefined> {
  const startedAt = Date.now();
  let attempt = rejectedFrames.filter(
    (frame) => frame.viewportIndex === viewportIndex,
  ).length;

  while (Date.now() - startedAt <= CONTENT_WAIT_MS) {
    const screenshot = await screen.screenshot();
    const health = await analyzeIosHomeFrame(screenshot);
    if (health.loaded) {
      return {
        screenshot,
        health,
        waitMs: Date.now() - startedAt,
        rejectedAttempts: attempt,
      };
    }

    attempt += 1;
    const attachment = `Rejected loading frame - viewport ${pad(viewportIndex)} - attempt ${attempt}`;
    await testInfo.attach(attachment, { body: screenshot, contentType: 'image/png' });
    rejectedFrames.push({ viewportIndex, attempt, attachment, health });
    await sleep(CONTENT_RETRY_MS);
  }

  return undefined;
}

function plainLanguageReport(report: {
  overallResult: string;
  coverageCertified: boolean;
  conclusion: string;
  analytics: string;
  endReason: string;
  acceptedViewportCount: number;
  rejectedLoadingFrameCount: number;
  recoveryActions: RecoveryAction[];
  sponsoredDisclosureOccurrenceCount: number;
  distinctSponsoredPlacementCount: number;
  evidenceCropVariantCount: number;
  failure: string | null;
}): string {
  return `# Best Buy iOS Home ad evidence result

## Overall result: ${report.overallResult}

${report.conclusion}

## What was proven

- Full-page coverage certified: **${report.coverageCertified ? 'YES' : 'NO'}**
- Accepted loaded Home screenshots: **${report.acceptedViewportCount}**
- Rejected loading screenshots: **${report.rejectedLoadingFrameCount}**
- Bounded loading recoveries attempted: **${report.recoveryActions.length}**
- Visible Sponsored disclosure occurrences with crop evidence: **${report.sponsoredDisclosureOccurrenceCount}**
- Distinct sponsored placements after nearest-label grouping: **${report.distinctSponsoredPlacementCount}**
- Visual crop variants retained as evidence: **${report.evidenceCropVariantCount}**
- Stop reason: **${report.endReason}**
- Analytics events: **${report.analytics}**

## How to verify this result

Open the attachments named \`Evidence - Home viewport ...\` for full screenshots and \`Evidence - sponsored ad ...\` for focused ad crops. A passing result requires the real page end, OCR on every accepted screenshot, and at least one visible Sponsored crop.

${report.failure ? `## Why the run did not pass\n\n${report.failure}\n` : ''}
## Important counting rule

This report counts visible Sponsored disclosure occurrences by viewport and groups placements using nearby OCR text. Crop hashes are evidence IDs, not placement IDs. First-party Best Buy promotions without a Sponsored disclosure are not counted as sponsored ads.
`;
}

function sha256(value: Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

function isNearDisclosure(
  observation: VisionTextObservation,
  disclosure: VisionTextObservation,
): boolean {
  const observationCenter = observation.bounds.y + observation.bounds.height / 2;
  const disclosureCenter = disclosure.bounds.y + disclosure.bounds.height / 2;
  return Math.abs(observationCenter - disclosureCenter) <= 0.2;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
