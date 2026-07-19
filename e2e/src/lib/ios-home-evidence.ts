import sharp from 'sharp';

const CONTENT_TOP_FRACTION = 0.16;
const CONTENT_BOTTOM_FRACTION = 0.12;
const MIN_CONTENT_ENTROPY = 2.5;

export type IosHomeEndReason =
  | 'no-scroll-progress'
  | 'incomplete-loading'
  | 'incomplete-max-cap'
  | 'not-run';

export interface IosHomeFrameHealth {
  loaded: boolean;
  entropy: number;
  standardDeviation: number;
  reason: string;
}

export interface IosHomeVerdictInput {
  endReason: IosHomeEndReason;
  acceptedViewportCount: number;
  ocrCompletedViewportCount: number;
  sponsoredEvidenceCount: number;
  analyticsObserved: boolean;
}

export interface IosHomeVerdict {
  overall: 'PASS' | 'FAIL' | 'INCOMPLETE';
  coverageCertified: boolean;
  plainLanguageConclusion: string;
  analytics: 'VERIFIED' | 'NOT TESTED';
}

export async function analyzeIosHomeFrame(image: Buffer): Promise<IosHomeFrameHealth> {
  const metadata = await sharp(image).metadata();
  if (!metadata.width || !metadata.height) {
    return {
      loaded: false,
      entropy: 0,
      standardDeviation: 0,
      reason: 'Screenshot dimensions could not be read.',
    };
  }

  const top = Math.round(metadata.height * CONTENT_TOP_FRACTION);
  const bottom = Math.round(metadata.height * CONTENT_BOTTOM_FRACTION);
  const height = Math.max(1, metadata.height - top - bottom);
  const stats = await sharp(image)
    .extract({ left: 0, top, width: metadata.width, height })
    .greyscale()
    .stats();
  const entropy = stats.entropy;
  const standardDeviation = stats.channels[0]?.stdev ?? 0;
  const loaded = entropy >= MIN_CONTENT_ENTROPY;

  return {
    loaded,
    entropy,
    standardDeviation,
    reason: loaded
      ? 'The scrollable content region contains enough visual information to review.'
      : `The content region has low visual information (entropy ${entropy.toFixed(3)}); it may still be loading.`,
  };
}

export function buildIosHomeVerdict(input: IosHomeVerdictInput): IosHomeVerdict {
  const analytics = input.analyticsObserved ? 'VERIFIED' : 'NOT TESTED';

  if (input.endReason === 'incomplete-loading') {
    return {
      overall: 'INCOMPLETE',
      coverageCertified: false,
      plainLanguageConclusion: 'The Home page stopped on loading content, so later ads may have been missed.',
      analytics,
    };
  }

  if (input.endReason === 'incomplete-max-cap' || input.endReason === 'not-run') {
    return {
      overall: 'INCOMPLETE',
      coverageCertified: false,
      plainLanguageConclusion: input.endReason === 'incomplete-max-cap'
        ? 'The swipe limit was reached before the end of Home was proven.'
        : 'The Home-page evidence run did not start or did not reach a completion decision.',
      analytics,
    };
  }

  if (input.ocrCompletedViewportCount !== input.acceptedViewportCount) {
    return {
      overall: 'FAIL',
      coverageCertified: false,
      plainLanguageConclusion: 'Not every accepted Home viewport was checked for sponsored disclosures.',
      analytics,
    };
  }

  if (input.sponsoredEvidenceCount === 0) {
    return {
      overall: 'FAIL',
      coverageCertified: false,
      plainLanguageConclusion: 'The full Home page was reached, but no sponsored disclosure had crop evidence.',
      analytics,
    };
  }

  return {
    overall: 'PASS',
    coverageCertified: true,
    plainLanguageConclusion: 'The full Home page was reached without a loading gap, and every detected sponsored disclosure has visual evidence.',
    analytics,
  };
}
