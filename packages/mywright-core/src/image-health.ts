import sharp from 'sharp';
import type { Bounds } from '@mywright/protocol';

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

export async function cropImageRegion(
  image: Buffer,
  bounds: Bounds,
  screenSize: { width: number; height: number },
): Promise<Buffer | null> {
  const metadata = await sharp(image).metadata();
  const imageWidth = metadata.width ?? 0;
  const imageHeight = metadata.height ?? 0;
  if (imageWidth <= 0 || imageHeight <= 0 || screenSize.width <= 0 || screenSize.height <= 0) return null;

  const logicalLeft = Math.max(0, bounds.x);
  const logicalTop = Math.max(0, bounds.y);
  const logicalRight = Math.min(screenSize.width, bounds.x + bounds.width);
  const logicalBottom = Math.min(screenSize.height, bounds.y + bounds.height);
  if (logicalRight <= logicalLeft || logicalBottom <= logicalTop) return null;

  const scaleX = imageWidth / screenSize.width;
  const scaleY = imageHeight / screenSize.height;
  const left = Math.max(0, Math.floor(logicalLeft * scaleX));
  const top = Math.max(0, Math.floor(logicalTop * scaleY));
  const right = Math.min(imageWidth, Math.ceil(logicalRight * scaleX));
  const bottom = Math.min(imageHeight, Math.ceil(logicalBottom * scaleY));
  if (right <= left || bottom <= top) return null;

  return sharp(image)
    .extract({ left, top, width: right - left, height: bottom - top })
    .png()
    .toBuffer();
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
