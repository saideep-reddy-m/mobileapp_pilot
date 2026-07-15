import type { TestInfo } from '@playwright/test';
import type { ScreenSize, SwipeOptions, ViewNode } from '@mywright/protocol';
import {
  accessibleText,
  captureAdPlacementsFromTree,
  flattenTree,
  type AdPlacementRecord,
} from './ad-placement.js';

export interface SweepScreen {
  viewTree(): Promise<ViewNode[]>
  screenshot(): Promise<Buffer>
  swipe(direction: 'up', opts?: SwipeOptions): Promise<void>
}

export interface SweepOptions {
  screen: SweepScreen
  screenSize: () => Promise<ScreenSize>
  pageName: string
  query?: string
  maxSweeps?: number
  settleMs?: number
  overlapFraction?: number
  footerSentinels?: string[]
  attachEvery?: boolean
}

export type SweepEndReason = 'stable-tree' | 'footer-sentinel' | 'no-scroll-progress' | 'max-sweeps';

export type SweptAdPlacementRecord = AdPlacementRecord & {
  sweepIndex: number
};

export interface SweepResult {
  placements: SweptAdPlacementRecord[]
  sweepsPerformed: number
  endReason: SweepEndReason
  viewportsWithAds: number[]
  firstTree: ViewNode[]
  finalTree: ViewNode[]
}

const DEFAULT_MAX_SWEEPS = 30;
const DEFAULT_SETTLE_MS = 800;
const DEFAULT_OVERLAP_FRACTION = 0.2;
const EMPTY_TREE_RETRIES = 3;
const EMPTY_TREE_RETRY_DELAY_MS = 250;
const NO_SCROLL_PROGRESS_LIMIT = 2;
const SCROLL_PROGRESS_TOLERANCE_PX = 2;
const CONTENT_TOP_FRACTION = 0.25;
const CONTENT_BOTTOM_FRACTION = 0.88;

export async function sweepPage(options: SweepOptions, testInfo: Pick<TestInfo, 'attach'>): Promise<SweepResult> {
  const maxSweeps = options.maxSweeps ?? DEFAULT_MAX_SWEEPS;
  const settleMs = options.settleMs ?? DEFAULT_SETTLE_MS;
  const overlapFraction = options.overlapFraction ?? DEFAULT_OVERLAP_FRACTION;
  const size = await options.screenSize();
  const swipeOptions: SwipeOptions = {
    distance: Math.round(size.height * (1 - overlapFraction)),
    startX: Math.round(size.width / 2),
    startY: Math.round(size.height * 0.85),
  };

  const placements: SweptAdPlacementRecord[] = [];
  const viewportsWithAds: number[] = [];
  const seenPlacementKeys = new Set<string>();
  let previousFingerprint = '';
  let stableFingerprintCount = 0;
  let previousAnchorPositions = new Map<string, number[]>();
  let noScrollProgressCount = 0;
  let sweepsPerformed = 0;
  let endReason: SweepEndReason = 'max-sweeps';
  let lastAttachedSweep = -1;
  let firstTree: ViewNode[] = [];
  let finalTree: ViewNode[] = [];

  for (let sweepIndex = 0; sweepIndex < maxSweeps; sweepIndex++) {
    if (sweepIndex > 0) {
      await options.screen.swipe('up', swipeOptions);
      await sleep(settleMs);
    }

    const tree = await readNonEmptyTree(options.screen);
    if (sweepsPerformed === 0) {
      firstTree = tree;
      await attachTree(testInfo, options.pageName, 'first', firstTree);
    }
    finalTree = tree;
    sweepsPerformed += 1;

    const loading = flattenTree(tree).some(isLoadingNode);
    const fingerprint = treeFingerprint(tree);
    if (loading) {
      stableFingerprintCount = 0;
      previousFingerprint = '';
    } else if (fingerprint === previousFingerprint) {
      stableFingerprintCount += 1;
      previousFingerprint = fingerprint;
    } else {
      stableFingerprintCount = 0;
      previousFingerprint = fingerprint;
    }

    const anchorPositions = contentAnchorPositions(tree, size);
    if (hasNoScrollProgress(previousAnchorPositions, anchorPositions)) {
      noScrollProgressCount += 1;
    } else {
      noScrollProgressCount = 0;
    }
    previousAnchorPositions = anchorPositions;

    const found = captureAdPlacementsFromTree(tree, {
      screen: options.pageName,
      query: options.query ?? '',
      placementName: `${slug(options.pageName)}_sweep_${sweepIndex}`,
    });
    const newPlacements = dedupePlacements(found, sweepIndex, seenPlacementKeys);
    if (newPlacements.length > 0) {
      placements.push(...newPlacements);
      viewportsWithAds.push(sweepIndex);
    }

    const hasFooter = containsFooterSentinel(tree, options.footerSentinels ?? []);
    const shouldAttachScreenshot =
      options.attachEvery === true ||
      sweepIndex === 0 ||
      newPlacements.length > 0 ||
      hasFooter ||
      stableFingerprintCount >= 2 ||
      noScrollProgressCount >= NO_SCROLL_PROGRESS_LIMIT ||
      sweepIndex === maxSweeps - 1;

    if (shouldAttachScreenshot && lastAttachedSweep !== sweepIndex) {
      await attachScreenshot(testInfo, options.pageName, sweepIndex, await options.screen.screenshot());
      lastAttachedSweep = sweepIndex;
    }

    if (hasFooter) {
      endReason = 'footer-sentinel';
      break;
    }
    if (stableFingerprintCount >= 2) {
      endReason = 'stable-tree';
      break;
    }
    if (noScrollProgressCount >= NO_SCROLL_PROGRESS_LIMIT) {
      endReason = 'no-scroll-progress';
      break;
    }
  }

  await attachTree(testInfo, options.pageName, 'final', finalTree);
  await testInfo.attach(`${slug(options.pageName)}-placements.json`, {
    body: JSON.stringify(placements, null, 2),
    contentType: 'application/json',
  });

  return {
    placements,
    sweepsPerformed,
    endReason,
    viewportsWithAds,
    firstTree,
    finalTree,
  };
}

function dedupePlacements(
  candidates: AdPlacementRecord[],
  sweepIndex: number,
  seenPlacementKeys: Set<string>,
): SweptAdPlacementRecord[] {
  const occurrenceByBaseKey = new Map<string, number>();
  const deduped: SweptAdPlacementRecord[] = [];

  for (const placement of candidates) {
    // The same creative repeated in a later viewport is one placement record;
    // identical creatives within the same viewport get occurrence indexes below.
    const baseKey = `${placement.label}|${placement.creative_text}|${placement.bounds.width}x${placement.bounds.height}`;
    const occurrence = occurrenceByBaseKey.get(baseKey) ?? 0;
    occurrenceByBaseKey.set(baseKey, occurrence + 1);

    const key = occurrence === 0 ? baseKey : `${baseKey}|occurrence:${occurrence}`;
    if (seenPlacementKeys.has(key)) continue;
    seenPlacementKeys.add(key);
    deduped.push({ ...placement, sweepIndex });
  }

  return deduped;
}

function treeFingerprint(tree: ViewNode[]): string {
  return flattenTree(tree)
    .filter((node) => !isSystemUiNode(node))
    .filter((node) => Boolean(node.identifier ?? node.resourceId ?? node.text))
    .map((node) => `${node.identifier ?? node.resourceId ?? ''}|${node.text ?? ''}@${node.bounds.y}`)
    .join('|');
}

function contentAnchorPositions(tree: ViewNode[], size: ScreenSize): Map<string, number[]> {
  if (flattenTree(tree).some(isLoadingNode)) return new Map();

  const minY = size.height * CONTENT_TOP_FRACTION;
  const maxY = size.height * CONTENT_BOTTOM_FRACTION;
  const positions = new Map<string, number[]>();

  for (const node of flattenTree(tree)) {
    if (isSystemUiNode(node) || !node.isVisible || node.bounds.width <= 0 || node.bounds.height <= 0) continue;
    if (node.bounds.y < minY || node.bounds.y >= maxY) continue;

    const identifier = node.identifier ?? node.resourceId;
    const text = [node.label, node.text, node.value].filter(Boolean).join(' ').trim();
    if (!identifier || !text) continue;

    const key = `${identifier}|${text}`;
    const existing = positions.get(key) ?? [];
    existing.push(node.bounds.y);
    positions.set(key, existing);
  }

  for (const values of positions.values()) values.sort((a, b) => a - b);
  return positions;
}

function hasNoScrollProgress(previous: Map<string, number[]>, current: Map<string, number[]>): boolean {
  let comparableAnchors = 0;

  for (const [key, currentPositions] of current) {
    const previousPositions = previous.get(key);
    if (!previousPositions) continue;

    const comparableCount = Math.min(previousPositions.length, currentPositions.length);
    for (let index = 0; index < comparableCount; index++) {
      comparableAnchors += 1;
      if (Math.abs(currentPositions[index]! - previousPositions[index]!) > SCROLL_PROGRESS_TOLERANCE_PX) {
        return false;
      }
    }
  }

  return comparableAnchors > 0;
}

function isLoadingNode(node: ViewNode): boolean {
  return /skeleton|loading|spinner/i.test([node.identifier, node.resourceId].filter(Boolean).join(' '));
}

function isSystemUiNode(node: ViewNode): boolean {
  return [node.identifier, node.resourceId].some((value) => value?.startsWith('com.android.systemui'));
}

function containsFooterSentinel(tree: ViewNode[], footerSentinels: string[]): boolean {
  if (footerSentinels.length === 0) return false;
  return flattenTree(tree).some((node) => {
    const text = accessibleText(node);
    return footerSentinels.some((sentinel) => text.includes(sentinel));
  });
}

async function readNonEmptyTree(screen: SweepScreen): Promise<ViewNode[]> {
  let lastTree: ViewNode[] = [];
  for (let attempt = 0; attempt < EMPTY_TREE_RETRIES; attempt++) {
    if (attempt > 0) {
      await sleep(EMPTY_TREE_RETRY_DELAY_MS);
    }
    const tree = await screen.viewTree();
    lastTree = tree;
    if (flattenTree(tree).length > 0) return tree;
  }
  return lastTree;
}

async function attachTree(
  testInfo: Pick<TestInfo, 'attach'>,
  pageName: string,
  name: 'first' | 'final',
  tree: ViewNode[],
): Promise<void> {
  await testInfo.attach(`${slug(pageName)}-${name}-tree.json`, {
    body: JSON.stringify(tree, null, 2),
    contentType: 'application/json',
  });
}

async function attachScreenshot(
  testInfo: Pick<TestInfo, 'attach'>,
  pageName: string,
  sweepIndex: number,
  screenshot: Buffer,
): Promise<void> {
  await testInfo.attach(`${slug(pageName)}-sweep${sweepIndex}-screenshot`, {
    body: screenshot,
    contentType: 'image/png',
  });
}

function slug(input: string): string {
  return input.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
