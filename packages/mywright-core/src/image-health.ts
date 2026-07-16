import sharp from 'sharp';

export const IMAGE_HEALTH_THRESHOLDS = {
  maxBlankChannelStdDev: 3,
  minAlphaCoverage: 0.05,
  visibleAlpha: 13,
} as const;

export interface ImageHealth {
  blank: boolean
  maxChannelStdDev: number
  alphaCoverage: number
}

export async function analyzeImageHealth(image: Buffer): Promise<ImageHealth> {
  const { data, info } = await sharp(image)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const channelSums = [0, 0, 0];
  const channelSquareSums = [0, 0, 0];
  let visiblePixels = 0;
  const pixelCount = info.width * info.height;

  for (let offset = 0; offset < data.length; offset += info.channels) {
    const alpha = data[offset + 3] ?? 255;
    if (alpha >= IMAGE_HEALTH_THRESHOLDS.visibleAlpha) visiblePixels += 1;
    for (let channel = 0; channel < 3; channel += 1) {
      const value = data[offset + channel] ?? 0;
      channelSums[channel]! += value;
      channelSquareSums[channel]! += value ** 2;
    }
  }

  const maxChannelStdDev = Math.max(...channelSums.map((sum, channel) =>
    standardDeviation(sum, channelSquareSums[channel]!, pixelCount)));
  const alphaCoverage = pixelCount === 0 ? 0 : visiblePixels / pixelCount;

  return {
    blank:
      alphaCoverage < IMAGE_HEALTH_THRESHOLDS.minAlphaCoverage ||
      maxChannelStdDev <= IMAGE_HEALTH_THRESHOLDS.maxBlankChannelStdDev,
    maxChannelStdDev,
    alphaCoverage,
  };
}

function standardDeviation(sum: number, squareSum: number, count: number): number {
  if (count === 0) return 0;
  const mean = sum / count;
  return Math.sqrt(Math.max(0, squareSum / count - mean ** 2));
}
