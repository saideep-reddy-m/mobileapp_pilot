import { test, expect } from '@playwright/test';
import sharp from 'sharp';
import {
  classifySponsoredPlacement,
  cropSponsoredEvidence,
  findSponsoredDisclosures,
  parseVisionOcrOutput,
} from './vision-ocr.js';

test('parses Vision observations and keeps normalized geometry', () => {
  const observations = parseVisionOcrOutput(JSON.stringify([
    {
      text: 'Sponsored',
      confidence: 0.97,
      bounds: { x: 0.72, y: 0.18, width: 0.18, height: 0.03 },
    },
  ]));

  expect(observations).toEqual([
    {
      text: 'Sponsored',
      confidence: 0.97,
      bounds: { x: 0.72, y: 0.18, width: 0.18, height: 0.03 },
    },
  ]);
});

test('finds sponsored disclosures without matching unrelated promotion text', () => {
  const observations = parseVisionOcrOutput(JSON.stringify([
    { text: 'Sponsored', confidence: 0.94, bounds: box(0.1) },
    { text: 'Sponsored products', confidence: 0.91, bounds: box(0.2) },
    { text: 'Appreciation Event', confidence: 0.99, bounds: box(0.3) },
  ]));

  expect(findSponsoredDisclosures(observations).map((item) => item.text)).toEqual([
    'Sponsored',
    'Sponsored products',
  ]);
});

test('classifies nearby sponsored placement text without merging adjacent slots', () => {
  const observations = parseVisionOcrOutput(JSON.stringify([
    observation('Subject to approval paypal.com/payin4', 0.735),
    observation('Sponsored', 0.718),
    observation('Sponsored', 0.647),
    observation('Featured products', 0.641),
  ]));
  const disclosures = findSponsoredDisclosures(observations);

  expect(classifySponsoredPlacement(observations, disclosures[0]!)).toBe(
    'PayPal sponsored banner',
  );
  expect(classifySponsoredPlacement(observations, disclosures[1]!)).toBe(
    'Featured products sponsored recommendation carousel',
  );
});

test('groups changing promotional creatives into one rotating sponsored slot', () => {
  const disclosure = observation('Sponsored', 0.22);

  expect(classifySponsoredPlacement([
    observation('SPORT YOUR STYLE', 0.25),
    disclosure,
  ], disclosure)).toBe('Rotating sponsored promotional panel');
  expect(classifySponsoredPlacement([
    observation('Meet your match', 0.26),
    observation('AI glasses for every style', 0.24),
    disclosure,
  ], disclosure)).toBe('Rotating sponsored promotional panel');
});

test('rejects malformed Vision output', () => {
  expect(() => parseVisionOcrOutput('{"not":"an array"}')).toThrow(
    'Vision OCR output must be an array',
  );
});

test('crops surrounding creative evidence around a sponsored disclosure', async () => {
  const image = await sharp({
    create: { width: 300, height: 600, channels: 3, background: '#ffffff' },
  }).png().toBuffer();

  const crop = await cropSponsoredEvidence(image, {
    text: 'Sponsored',
    confidence: 0.98,
    bounds: { x: 0.7, y: 0.45, width: 0.2, height: 0.03 },
  });
  const metadata = await sharp(crop).metadata();

  expect(metadata.width).toBe(300);
  expect(metadata.height).toBeGreaterThan(100);
  expect(metadata.height).toBeLessThan(600);
});

function box(y: number): { x: number; y: number; width: number; height: number } {
  return { x: 0.7, y, width: 0.2, height: 0.03 };
}

function observation(text: string, y: number): {
  text: string;
  confidence: number;
  bounds: ReturnType<typeof box>;
} {
  return { text, confidence: 0.99, bounds: box(y) };
}
