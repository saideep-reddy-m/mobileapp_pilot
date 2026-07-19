import { test, expect } from '@playwright/test';
import sharp from 'sharp';
import {
  analyzeIosHomeFrame,
  buildIosHomeVerdict,
  type IosHomeVerdictInput,
} from './ios-home-evidence.js';

test('rejects a low-information loading frame', async () => {
  const image = await solidImage(240, 520, 248);

  const health = await analyzeIosHomeFrame(image);

  expect(health.loaded).toBe(false);
  expect(health.reason).toContain('low visual information');
});

test('accepts a content-rich Home frame', async () => {
  const image = await stripedImage(240, 520);

  const health = await analyzeIosHomeFrame(image);

  expect(health.loaded).toBe(true);
  expect(health.entropy).toBeGreaterThan(2.5);
});

test('certifies a complete sweep with OCR and sponsored crop evidence', () => {
  const verdict = buildIosHomeVerdict(input({
    endReason: 'no-scroll-progress',
    acceptedViewportCount: 18,
    ocrCompletedViewportCount: 18,
    sponsoredEvidenceCount: 2,
  }));

  expect(verdict).toMatchObject({
    overall: 'PASS',
    coverageCertified: true,
    plainLanguageConclusion: expect.stringContaining('full Home page'),
  });
});

test('marks loading timeout incomplete even when earlier evidence exists', () => {
  const verdict = buildIosHomeVerdict(input({
    endReason: 'incomplete-loading',
    acceptedViewportCount: 12,
    ocrCompletedViewportCount: 12,
    sponsoredEvidenceCount: 1,
  }));

  expect(verdict).toMatchObject({
    overall: 'INCOMPLETE',
    coverageCertified: false,
    plainLanguageConclusion: expect.stringContaining('loading'),
  });
});

test('fails certification when OCR found no sponsored evidence', () => {
  const verdict = buildIosHomeVerdict(input({
    endReason: 'no-scroll-progress',
    acceptedViewportCount: 18,
    ocrCompletedViewportCount: 18,
    sponsoredEvidenceCount: 0,
  }));

  expect(verdict).toMatchObject({
    overall: 'FAIL',
    coverageCertified: false,
    plainLanguageConclusion: expect.stringContaining('no sponsored disclosure'),
  });
});

test('marks a swipe-cap run incomplete rather than passed', () => {
  const verdict = buildIosHomeVerdict(input({
    endReason: 'incomplete-max-cap',
    acceptedViewportCount: 36,
    ocrCompletedViewportCount: 36,
    sponsoredEvidenceCount: 2,
  }));

  expect(verdict).toMatchObject({
    overall: 'INCOMPLETE',
    coverageCertified: false,
  });
});

function input(overrides: Partial<IosHomeVerdictInput>): IosHomeVerdictInput {
  return {
    endReason: 'not-run',
    acceptedViewportCount: 0,
    ocrCompletedViewportCount: 0,
    sponsoredEvidenceCount: 0,
    analyticsObserved: false,
    ...overrides,
  };
}

async function solidImage(width: number, height: number, value: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: value, g: value, b: value } },
  }).png().toBuffer();
}

async function stripedImage(width: number, height: number): Promise<Buffer> {
  const pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 3;
      pixels[index] = (x * 17 + y * 3) % 256;
      pixels[index + 1] = (x * 7 + y * 11) % 256;
      pixels[index + 2] = (x * 13 + y * 5) % 256;
    }
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } }).png().toBuffer();
}
