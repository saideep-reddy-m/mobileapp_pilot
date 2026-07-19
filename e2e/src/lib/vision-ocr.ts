import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import sharp from 'sharp';

const execFileAsync = promisify(execFile);

export interface VisionTextObservation {
  text: string;
  confidence: number;
  bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export function parseVisionOcrOutput(value: string): VisionTextObservation[] {
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed)) {
    throw new Error('Vision OCR output must be an array');
  }

  return parsed.map((item, index) => {
    if (!isObservation(item)) {
      throw new Error(`Vision OCR observation ${index} is malformed`);
    }
    return item;
  });
}

export function findSponsoredDisclosures(
  observations: VisionTextObservation[],
): VisionTextObservation[] {
  return observations.filter((item) => /\bsponsored\b/i.test(item.text));
}

export function classifySponsoredPlacement(
  observations: VisionTextObservation[],
  disclosure: VisionTextObservation,
): string {
  const categories = [
    {
      label: 'PayPal sponsored banner',
      pattern: /paypal|pay in 4|no interest|nmls|payin4/i,
    },
    {
      label: 'Featured products sponsored recommendation carousel',
      pattern: /featured products/i,
    },
    {
      label: 'Rotating sponsored promotional panel',
      pattern: /meet your match|ai glasses|meta glasses|sport your style|dick.?s/i,
    },
  ];
  const disclosureCenter = verticalCenter(disclosure);
  const matches = categories.map((category) => ({
    label: category.label,
    distance: Math.min(
      ...observations
        .filter((observation) => category.pattern.test(observation.text))
        .map((observation) => Math.abs(verticalCenter(observation) - disclosureCenter)),
    ),
  })).sort((a, b) => a.distance - b.distance);

  if (matches[0] && matches[0].distance <= 0.12) {
    return matches[0].label;
  }

  return `Unclassified sponsored placement near y=${disclosureCenter.toFixed(3)}`;
}

export async function compileVisionOcr(
  sourcePath: string,
  executablePath: string,
): Promise<void> {
  await execFileAsync('xcrun', [
    'swiftc',
    sourcePath,
    '-framework',
    'Vision',
    '-framework',
    'AppKit',
    '-o',
    executablePath,
  ], { maxBuffer: 2 * 1024 * 1024 });
}

export async function runVisionOcr(
  executablePath: string,
  imagePath: string,
): Promise<VisionTextObservation[]> {
  const { stdout } = await execFileAsync(executablePath, [imagePath], {
    maxBuffer: 8 * 1024 * 1024,
  });
  return parseVisionOcrOutput(stdout);
}

export async function cropSponsoredEvidence(
  image: Buffer,
  disclosure: VisionTextObservation,
): Promise<Buffer> {
  const metadata = await sharp(image).metadata();
  if (!metadata.width || !metadata.height) {
    throw new Error('Cannot crop sponsored evidence without image dimensions');
  }

  // Vision coordinates use a bottom-left origin. Preserve the full creative
  // width and enough context above/below the disclosure for human review.
  const labelTop = (1 - disclosure.bounds.y - disclosure.bounds.height) * metadata.height;
  const labelBottom = (1 - disclosure.bounds.y) * metadata.height;
  const top = Math.max(0, Math.floor(labelTop - metadata.height * 0.12));
  const bottom = Math.min(metadata.height, Math.ceil(labelBottom + metadata.height * 0.18));

  return sharp(image)
    .extract({
      left: 0,
      top,
      width: metadata.width,
      height: Math.max(1, bottom - top),
    })
    .png()
    .toBuffer();
}

function isObservation(value: unknown): value is VisionTextObservation {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const item = value as Partial<VisionTextObservation>;
  const bounds = item.bounds;
  return typeof item.text === 'string'
    && typeof item.confidence === 'number'
    && !!bounds
    && typeof bounds.x === 'number'
    && typeof bounds.y === 'number'
    && typeof bounds.width === 'number'
    && typeof bounds.height === 'number';
}

function verticalCenter(observation: VisionTextObservation): number {
  return observation.bounds.y + observation.bounds.height / 2;
}
