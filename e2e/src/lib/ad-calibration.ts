import type { AdFormat } from './ad-placement.js';
import { slug } from './sweep-geometry.js';

export interface CalibrationCaptureManifestV1 {
  schemaVersion: 1
  runId: string
  page: string
  appVersion: string
  reviewStatus: 'pending-human-review'
  pipelineObserved: {
    moduleCount: number
    creativeCount: number
    slotCount: number
  }
  evidence: {
    viewportCount: number
    screenshotAttachments: string[]
    treeAttachments: string[]
  }
}

export function buildCalibrationCaptureManifest(input: {
  runId: string
  page: string
  appVersion: string
  acceptedSweepIndexes: number[]
  moduleCount: number
  creativeCount: number
  slotCount: number
}): CalibrationCaptureManifestV1 {
  const pageSlug = slug(input.page);
  return {
    schemaVersion: 1,
    runId: input.runId,
    page: input.page,
    appVersion: input.appVersion,
    reviewStatus: 'pending-human-review',
    pipelineObserved: {
      moduleCount: input.moduleCount,
      creativeCount: input.creativeCount,
      slotCount: input.slotCount,
    },
    evidence: {
      viewportCount: input.acceptedSweepIndexes.length,
      screenshotAttachments: input.acceptedSweepIndexes.map(
        (index) => `${pageSlug}-sweep${index}-screenshot`,
      ),
      treeAttachments: input.acceptedSweepIndexes.map(
        (index) => `${pageSlug}-sweep${index}-tree.json`,
      ),
    },
  };
}

export interface CalibrationExpectedSlotV1 {
  slotId: string
  template: AdFormat
  approximateSweepIndexes: number[]
}

export interface CalibrationExpectedCountsV1 {
  schemaVersion: 1
  runId: string
  page: string
  appVersion: string
  review: {
    status: 'approved' | 'pipeline-generated' | 'pending'
    method: 'manual-screenshot-review' | 'pipeline-output'
    reviewer: string
    reviewedAt: string
  }
  evidence: {
    viewportCount: number
    screenshotFiles: string[]
    treeFiles: string[]
  }
  expected: {
    moduleCount: number
    creativeCount: number
    slots: CalibrationExpectedSlotV1[]
  }
}

export function validateCalibrationExpectedCounts(
  calibration: CalibrationExpectedCountsV1,
): string[] {
  const errors: string[] = [];
  const { evidence, expected, review } = calibration;

  if (review.status !== 'approved' || review.method !== 'manual-screenshot-review') {
    errors.push('calibration counts require an approved manual screenshot review');
  }
  if (review.reviewer.trim().length === 0) {
    errors.push('calibration review requires a reviewer');
  }
  if (!isValidTimestamp(review.reviewedAt)) {
    errors.push('calibration review requires a valid reviewedAt timestamp');
  }

  if (!Number.isInteger(evidence.viewportCount) || evidence.viewportCount <= 0) {
    errors.push('calibration evidence requires a positive viewportCount');
  }
  if (evidence.screenshotFiles.length !== evidence.viewportCount) {
    errors.push(
      `expected ${evidence.viewportCount} screenshot files, received ${evidence.screenshotFiles.length}`,
    );
  }
  if (evidence.treeFiles.length !== evidence.viewportCount) {
    errors.push(`expected ${evidence.viewportCount} tree files, received ${evidence.treeFiles.length}`);
  }
  if (!hasPairedEvidence(evidence.screenshotFiles, evidence.treeFiles)) {
    errors.push('calibration screenshot and tree files must be paired by sweep index');
  }

  if (!Number.isInteger(expected.moduleCount) || expected.moduleCount < 0) {
    errors.push('expected moduleCount must be a non-negative integer');
  }
  if (!Number.isInteger(expected.creativeCount) || expected.creativeCount < 0) {
    errors.push('expected creativeCount must be a non-negative integer');
  }

  const slotIds = expected.slots.map((slot) => slot.slotId);
  if (new Set(slotIds).size !== slotIds.length) {
    errors.push('expected slot identities must be unique');
  }
  if (expected.slots.some((slot) =>
    slot.slotId.trim().length === 0 ||
    slot.approximateSweepIndexes.length === 0 ||
    slot.approximateSweepIndexes.some((index) => !Number.isInteger(index) || index < 0))) {
    errors.push('every expected slot requires an identity and approximate sweep index');
  }

  return errors;
}

function hasPairedEvidence(screenshots: string[], trees: string[]): boolean {
  const screenshotSweeps = screenshots.map(sweepIndexFromFile).filter(isNumber);
  const treeSweeps = trees.map(sweepIndexFromFile).filter(isNumber);
  if (screenshotSweeps.length !== screenshots.length || treeSweeps.length !== trees.length) return false;
  return [...screenshotSweeps].sort(compareNumbers).join(',') ===
    [...treeSweeps].sort(compareNumbers).join(',');
}

function sweepIndexFromFile(file: string): number | undefined {
  const match = /(?:^|[-_])sweep[-_]?(\d+)/i.exec(file);
  return match ? Number(match[1]) : undefined;
}

function isValidTimestamp(value: string): boolean {
  return value.trim().length > 0 && Number.isFinite(Date.parse(value));
}

function isNumber(value: number | undefined): value is number {
  return value !== undefined;
}

function compareNumbers(left: number, right: number): number {
  return left - right;
}
