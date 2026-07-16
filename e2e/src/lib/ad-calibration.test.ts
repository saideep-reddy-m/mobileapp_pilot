import { test, expect } from '@playwright/test';
import {
  validateCalibrationExpectedCounts,
  type CalibrationExpectedCountsV1,
} from './ad-calibration.js';

function expectedCounts(
  overrides: Partial<CalibrationExpectedCountsV1> = {},
): CalibrationExpectedCountsV1 {
  return {
    schemaVersion: 1,
    runId: 'bestbuy-home-calibration-1',
    page: 'Home',
    appVersion: '26.6.11',
    review: {
      status: 'approved',
      method: 'manual-screenshot-review',
      reviewer: 'reviewer@example.com',
      reviewedAt: '2026-07-16T12:00:00.000Z',
    },
    evidence: {
      viewportCount: 2,
      screenshotFiles: ['sweep-0.png', 'sweep-1.png'],
      treeFiles: ['sweep-0.tree.json', 'sweep-1.tree.json'],
    },
    expected: {
      moduleCount: 2,
      creativeCount: 3,
      slots: [
        {
          slotId: 'home:marquee:1',
          template: 'marquee_320x50',
          approximateSweepIndexes: [0],
        },
        {
          slotId: 'home:sponsored-products:1',
          template: 'sponsored_product_module',
          approximateSweepIndexes: [1],
        },
      ],
    },
    ...overrides,
  };
}

test('accepts a human-approved calibration inventory with paired evidence', () => {
  expect(validateCalibrationExpectedCounts(expectedCounts())).toEqual([]);
});

test('rejects pipeline-generated counts as calibration truth', () => {
  const calibration = expectedCounts({
    review: {
      status: 'pipeline-generated',
      method: 'pipeline-output',
      reviewer: '',
      reviewedAt: '',
    },
  });

  expect(validateCalibrationExpectedCounts(calibration)).toContain(
    'calibration counts require an approved manual screenshot review',
  );
});

test('rejects missing or unpaired viewport evidence', () => {
  const calibration = expectedCounts({
    evidence: {
      viewportCount: 2,
      screenshotFiles: ['sweep-0.png'],
      treeFiles: ['sweep-0.tree.json', 'sweep-1.tree.json'],
    },
  });

  expect(validateCalibrationExpectedCounts(calibration)).toContain(
    'expected 2 screenshot files, received 1',
  );
});

test('rejects duplicate expected slot identities', () => {
  const calibration = expectedCounts();
  calibration.expected.slots.push({ ...calibration.expected.slots[0]! });

  expect(validateCalibrationExpectedCounts(calibration)).toContain(
    'expected slot identities must be unique',
  );
});
