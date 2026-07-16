import { test, expect } from '@playwright/test';
import sharp from 'sharp';
import { analyzeImageHealth, IMAGE_HEALTH_THRESHOLDS } from './image-health.js';

async function solidPng(red: number, green: number, blue: number, alpha = 1): Promise<Buffer> {
  return sharp({
    create: {
      width: 20,
      height: 20,
      channels: 4,
      background: { r: red, g: green, b: blue, alpha },
    },
  }).png().toBuffer();
}

test('classifies solid and near-solid crops as blank', async () => {
  const solid = await analyzeImageHealth(await solidPng(245, 245, 245));
  const pixels = Buffer.alloc(20 * 20 * 3, 245);
  pixels[0] = 247;
  const nearSolidImage = await sharp(pixels, { raw: { width: 20, height: 20, channels: 3 } }).png().toBuffer();
  const nearSolid = await analyzeImageHealth(nearSolidImage);

  expect(solid.blank).toBe(true);
  expect(nearSolid.blank).toBe(true);
  expect(nearSolid.maxChannelStdDev).toBeLessThanOrEqual(IMAGE_HEALTH_THRESHOLDS.maxBlankChannelStdDev);
});

test('classifies a visually varied crop as rendered', async () => {
  const pixels = Buffer.alloc(20 * 20 * 3);
  for (let index = 0; index < pixels.length; index += 3) {
    const value = index % 6 === 0 ? 0 : 255;
    pixels[index] = value;
    pixels[index + 1] = 255 - value;
    pixels[index + 2] = value;
  }

  const image = await sharp(pixels, { raw: { width: 20, height: 20, channels: 3 } }).png().toBuffer();
  const result = await analyzeImageHealth(image);

  expect(result.blank).toBe(false);
  expect(result.maxChannelStdDev).toBeGreaterThan(IMAGE_HEALTH_THRESHOLDS.maxBlankChannelStdDev);
  expect(result.alphaCoverage).toBe(1);
});

test('classifies a transparent crop as blank regardless of RGB variation', async () => {
  const pixels = Buffer.alloc(20 * 20 * 4);
  for (let index = 0; index < pixels.length; index += 4) {
    pixels[index] = index % 8 === 0 ? 0 : 255;
    pixels[index + 1] = 255 - pixels[index]!;
    pixels[index + 2] = pixels[index]!;
    pixels[index + 3] = 0;
  }

  const image = await sharp(pixels, { raw: { width: 20, height: 20, channels: 4 } }).png().toBuffer();
  const result = await analyzeImageHealth(image);

  expect(result.blank).toBe(true);
  expect(result.alphaCoverage).toBeLessThan(IMAGE_HEALTH_THRESHOLDS.minAlphaCoverage);
});
