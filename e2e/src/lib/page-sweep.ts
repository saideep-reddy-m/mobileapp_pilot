import type { TestInfo } from '@playwright/test';
import type { Bounds, ScreenSize, SwipeOptions, ViewNode } from '@mywright/protocol';
import { analyzeImageHealth, cropImageRegion, type ImageHealth } from '@mywright/core';
import {
  accessibleText,
  captureAdPlacementsFromTree,
  flattenTree,
  type AdPlacementRecord,
} from './ad-placement.js';
import {
  groupViewportPlacements,
  type AdCreative,
  type AdPlacementModule,
} from './ad-placement-group.js';
import {
  matchesSlotSelector,
  matchesTrackedSlotTemplate,
  resolveSlotIdentity,
  type AdSlotObservation,
  type AdSlotTemplate,
  type TrackedAdSlot,
} from './ad-slot.js';
import { evaluateAdSlotHealth } from './ad-slot-health.js';
import { trackAdSlots } from './ad-slot-tracker.js';
import {
  area,
  bestObservation,
  horizontalBand,
  horizontalOverlap,
  normalizeBounds,
  slug,
  touchesVerticalEdge,
  unique,
} from './sweep-geometry.js';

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
  attachEveryTree?: boolean
  treeReadRetries?: number
  treeRetryDelayMs?: number
  loadingRetries?: number
  slotCatalog?: readonly AdSlotTemplate[]
  slotMeasurementScale?: number
  replayMode?: boolean
  contentViewport?: {
    topFraction: number
    bottomFraction: number
    topBoundaryIdentifiers?: readonly string[]
    bottomBoundaryIdentifiers?: readonly string[]
  }
}

interface VerticalViewport {
  top: number
  bottom: number
}

export type SweepEndReason =
  | 'stable-tree'
  | 'footer-sentinel'
  | 'no-scroll-progress'
  | 'max-sweeps'
  | 'loading-timeout'
  | 'tree-unavailable';

export interface SweptPlacementObservation {
  sweepIndex: number
  bounds: Bounds
  visibleFraction: number
}

export type SweptPlacementModule = AdPlacementModule & {
  firstSweepIndex: number
  lastSweepIndex: number
  observations: SweptPlacementObservation[]
};

export type SweptRawPlacementRecord = AdPlacementRecord & {
  sweepIndex: number
};

export interface SweepResult {
  placements: SweptPlacementModule[]
  slotObservations: AdSlotObservation[]
  slots: TrackedAdSlot[]
  rawPlacementRecords: SweptRawPlacementRecord[]
  rawPlacementRecordCount: number
  creativeCount: number
  sweepsPerformed: number
  endReason: SweepEndReason
  viewportsWithAds: number[]
  firstTree: ViewNode[]
  finalTree: ViewNode[]
  errors: string[]
  retryCounts: {
    treeRead: number
    loading: number
  }
  lastSuccessfulSweep: number
  acceptedSweepIndexes: number[]
}

const DEFAULT_MAX_SWEEPS = 30;
const DEFAULT_SETTLE_MS = 800;
const DEFAULT_OVERLAP_FRACTION = 0.2;
const DEFAULT_TREE_READ_ATTEMPTS = 3;
const DEFAULT_LOADING_ATTEMPTS = 3;
const MAX_PLACEMENT_SWEEP_DISTANCE = 2;
const MAX_PLACEMENT_DISPLACEMENT_PX = 1_280;
const PLACEMENT_DOWNWARD_TOLERANCE_PX = 32;
const DEFAULT_TREE_RETRY_DELAY_MS = 250;
const NO_SCROLL_PROGRESS_LIMIT = 2;
const SCROLL_PROGRESS_TOLERANCE_PX = 2;
const CONTENT_EDGE_TOLERANCE_PX = 8;
const DISPLAY_SLOT_HEIGHT_TOLERANCE = 12;
const DISPLAY_SLOT_HEIGHT_TOLERANCE_FRACTION = 0.2;
const DISPLAY_SLOT_WIDTH_TOLERANCE_FRACTION = 0.2;

export async function sweepPage(options: SweepOptions, testInfo: Pick<TestInfo, 'attach'>): Promise<SweepResult> {
  const maxSweeps = options.maxSweeps ?? DEFAULT_MAX_SWEEPS;
  const settleMs = options.settleMs ?? DEFAULT_SETTLE_MS;
  const overlapFraction = options.overlapFraction ?? DEFAULT_OVERLAP_FRACTION;
  const treeReadAttempts = Math.max(1, options.treeReadRetries ?? DEFAULT_TREE_READ_ATTEMPTS);
  const loadingAttempts = Math.max(1, options.loadingRetries ?? DEFAULT_LOADING_ATTEMPTS);
  const treeRetryDelayMs = options.treeRetryDelayMs ?? DEFAULT_TREE_RETRY_DELAY_MS;
  const size = await options.screenSize();
  let contentViewport = resolveContentViewport(size, options.contentViewport);
  const swipeOptions: SwipeOptions = {
    distance: Math.round((contentViewport.bottom - contentViewport.top) * (1 - overlapFraction)),
    startX: Math.round(size.width / 2),
    startY: Math.round(size.height * 0.85),
  };

  const placements: SweptPlacementModule[] = [];
  const slotObservations: AdSlotObservation[] = [];
  const rawPlacementRecords: SweptRawPlacementRecord[] = [];
  const viewportsWithAds: number[] = [];
  const slotSweepScreenshots = new Map<number, Buffer>();
  let rawPlacementRecordCount = 0;
  let previousFingerprint = '';
  let stableFingerprintCount = 0;
  let consecutiveUnavailableSweeps = 0;
  let previousAnchorPositions = new Map<string, number[]>();
  let noScrollProgressCount = 0;
  let sweepsPerformed = 0;
  let endReason: SweepEndReason = 'max-sweeps';
  let lastAttachedSweep = -1;
  let firstTree: ViewNode[] = [];
  let finalTree: ViewNode[] = [];
  const errors: string[] = [];
  const retryCounts = { treeRead: 0, loading: 0 };
  let lastSuccessfulSweep = -1;
  const acceptedSweepIndexes: number[] = [];

  for (let sweepIndex = 0; sweepIndex < maxSweeps; sweepIndex++) {
    if (sweepIndex > 0) {
      await options.screen.swipe('up', swipeOptions);
      await sleep(settleMs);
    }

    const readResult = await readUsableTree(options.screen, {
      treeReadAttempts,
      loadingAttempts,
      retryDelayMs: treeRetryDelayMs,
    });
    errors.push(...readResult.errors);
    retryCounts.treeRead += readResult.retryCounts.treeRead;
    retryCounts.loading += readResult.retryCounts.loading;
    if (readResult.status === 'tree-unavailable' && consecutiveUnavailableSweeps === 0 && sweepIndex < maxSweeps - 1) {
      // One transient accessibility outage should not abandon the rest of
      // the page: skip this viewport and keep scrolling. A second
      // consecutive outage means the device is genuinely wedged.
      consecutiveUnavailableSweeps += 1;
      continue;
    }
    if (readResult.status !== 'ok') {
      endReason = readResult.status;
      if (readResult.status === 'loading-timeout') finalTree = readResult.tree;
      await attachCheckpoint(testInfo, options.pageName, sweepIndex, endReason, {
        placements,
        rawPlacementRecordCount,
        retryCounts,
        errors,
      });
      break;
    }

    const tree = readResult.tree;
    contentViewport = resolveContentViewport(size, options.contentViewport, tree);
    swipeOptions.distance = Math.round(
      (contentViewport.bottom - contentViewport.top) * (1 - overlapFraction),
    );
    consecutiveUnavailableSweeps = 0;
    if (sweepsPerformed === 0) {
      firstTree = tree;
      await attachTree(testInfo, options.pageName, 'first', firstTree);
    }
    finalTree = tree;
    sweepsPerformed += 1;
    lastSuccessfulSweep = sweepIndex;
    acceptedSweepIndexes.push(sweepIndex);
    if (options.attachEveryTree === true) {
      await attachTree(testInfo, options.pageName, `sweep${sweepIndex}`, tree);
    }

    // readUsableTree only returns trees with no loading nodes, so the
    // fingerprint can be compared directly.
    const fingerprint = treeFingerprint(tree);
    if (fingerprint === previousFingerprint) {
      stableFingerprintCount += 1;
    } else {
      stableFingerprintCount = 0;
    }
    previousFingerprint = fingerprint;

    const anchorPositions = contentAnchorPositions(tree, contentViewport);
    if (hasNoScrollProgress(previousAnchorPositions, anchorPositions)) {
      noScrollProgressCount += 1;
    } else {
      noScrollProgressCount = 0;
    }
    previousAnchorPositions = anchorPositions;

    const rawRecords = captureAdPlacementsFromTree(tree, {
      screen: options.pageName,
      query: options.query ?? '',
      placementName: `${slug(options.pageName)}_sweep_${sweepIndex}`,
    });
    rawPlacementRecordCount += rawRecords.length;
    rawPlacementRecords.push(...rawRecords.map((record) => ({ ...record, sweepIndex })));
    const currentSlotObservations = toSlotObservations(
      rawRecords,
      options.slotCatalog ?? [],
      sweepIndex,
      size,
      options.slotMeasurementScale ?? size.scale,
      contentViewport,
    );
    slotObservations.push(...currentSlotObservations);
    const found = groupViewportPlacements(rawRecords);
    const changedPlacements = mergeSweptPlacements(
      placements,
      found,
      sweepIndex,
      size,
      contentViewport,
    );
    if (found.length > 0) {
      viewportsWithAds.push(sweepIndex);
    }

    const hasFooter = containsFooterSentinel(tree, options.footerSentinels ?? []);
    const shouldAttachScreenshot =
      options.attachEvery === true ||
      sweepIndex === 0 ||
      changedPlacements.length > 0 ||
      hasFooter ||
      stableFingerprintCount >= 2 ||
      noScrollProgressCount >= NO_SCROLL_PROGRESS_LIMIT ||
      sweepIndex === maxSweeps - 1;

    const needsSlotScreenshot = currentSlotObservations.length > 0;
    if ((shouldAttachScreenshot || needsSlotScreenshot) && lastAttachedSweep !== sweepIndex) {
      try {
        const screenshot = await options.screen.screenshot();
        if (needsSlotScreenshot) slotSweepScreenshots.set(sweepIndex, screenshot);
        if (shouldAttachScreenshot) {
          await attachScreenshot(testInfo, options.pageName, sweepIndex, screenshot);
          lastAttachedSweep = sweepIndex;
        }
      } catch (error) {
        errors.push(`Screenshot capture failed at sweep ${sweepIndex}: ${errorMessage(error)}`);
      }
    }

    const terminalReason: SweepEndReason | undefined = options.replayMode === true
      ? sweepIndex === maxSweeps - 1 ? 'max-sweeps' : undefined
      : hasFooter
        ? 'footer-sentinel'
        : stableFingerprintCount >= 2
          ? 'stable-tree'
          : noScrollProgressCount >= NO_SCROLL_PROGRESS_LIMIT
            ? 'no-scroll-progress'
            : sweepIndex === maxSweeps - 1
              ? 'max-sweeps'
              : undefined;
    if (changedPlacements.length > 0 || terminalReason) {
      await attachCheckpoint(testInfo, options.pageName, sweepIndex, terminalReason, {
        placements,
        rawPlacementRecordCount,
        retryCounts,
        errors,
      });
    }
    if (terminalReason) {
      endReason = terminalReason;
      break;
    }
  }

  await attachTree(testInfo, options.pageName, 'final', finalTree);
  await testInfo.attach(`${slug(options.pageName)}-raw-placement-records.json`, {
    body: JSON.stringify(rawPlacementRecords, null, 2),
    contentType: 'application/json',
  });
  await testInfo.attach(`${slug(options.pageName)}-placements.json`, {
    body: JSON.stringify(placements, null, 2),
    contentType: 'application/json',
  });
  const slots = trackAdSlots(slotObservations, swipeOptions.distance);
  if (options.slotCatalog) {
    await evaluateTrackedSlots(
      slots,
      options.slotCatalog,
      slotSweepScreenshots,
      size,
      options.pageName,
      testInfo,
      errors,
    );
    await testInfo.attach(`${slug(options.pageName)}-slot-observations.json`, {
      body: JSON.stringify(slotObservations, null, 2),
      contentType: 'application/json',
    });
    await testInfo.attach(`${slug(options.pageName)}-slots.json`, {
      body: JSON.stringify(slots, null, 2),
      contentType: 'application/json',
    });
  }

  return {
    placements,
    slotObservations,
    slots,
    rawPlacementRecords,
    rawPlacementRecordCount,
    creativeCount: placements.reduce((count, placement) => count + placement.creatives.length, 0),
    sweepsPerformed,
    endReason,
    viewportsWithAds,
    firstTree,
    finalTree,
    errors,
    retryCounts,
    lastSuccessfulSweep,
    acceptedSweepIndexes,
  };
}

async function evaluateTrackedSlots(
  slots: TrackedAdSlot[],
  catalog: readonly AdSlotTemplate[],
  screenshots: ReadonlyMap<number, Buffer>,
  size: ScreenSize,
  pageName: string,
  testInfo: Pick<TestInfo, 'attach'>,
  errors: string[],
): Promise<void> {
  for (const slot of slots) {
    const template = catalog.find((candidate) => matchesTrackedSlotTemplate(slot, candidate));
    if (!template) continue;

    const best = bestObservation(slot.observations);
    let pixelHealth: ImageHealth | undefined;

    if (best) {
      const screenshot = screenshots.get(best.sweepIndex);
      if (screenshot) {
        try {
          const crop = await cropImageRegion(screenshot, best.bounds, size);
          if (crop) {
            pixelHealth = await analyzeImageHealth(crop);
            const evidenceName = `${slug(pageName)}-slot-${slug(slot.slotId)}-sweep${best.sweepIndex}-crop.png`;
            await testInfo.attach(evidenceName, { body: crop, contentType: 'image/png' });
            best.evidence = unique([...best.evidence, evidenceName]);
          }
        } catch (error) {
          errors.push(`Slot crop analysis failed for ${slot.slotId}: ${errorMessage(error)}`);
        }
      }
    }

    const evaluation = evaluateAdSlotHealth(slot, template, {
      viewport: size,
      pixelHealth,
      peerSlots: slots,
    });
    slot.health = evaluation.status;
    slot.healthReasons = evaluation.reasons;
  }
}

function toSlotObservations(
  records: AdPlacementRecord[],
  catalog: readonly AdSlotTemplate[],
  sweepIndex: number,
  size: ScreenSize,
  measurementScale: number,
  contentViewport: VerticalViewport,
): AdSlotObservation[] {
  const observations: AdSlotObservation[] = [];

  for (const record of records) {
    const structuralIdentifier = record.source.identifier ?? record.source.resourceId ?? record.label;
    const candidates = catalog.filter((slot) => slot.structuralSelectors.some((selector) =>
      matchesSlotSelector(structuralIdentifier, selector)));
    if (candidates.length === 0) continue;

    const fragment = isClippedSlotObservation(record.bounds, size, sweepIndex, contentViewport);
    const selection = classifyTemplate(record, candidates, measurementScale, fragment);
    const catalogPage = candidates[0]!.page;
    const identity = resolveSlotIdentity(candidates, structuralIdentifier);
    observations.push({
      page: selection.template?.page ?? catalogPage,
      logicalName: selection.template?.logicalName ?? 'unclassified',
      template: selection.template?.template ?? 'unknown',
      classification: selection.classification,
      structuralIdentifier,
      identityTier: identity.tier,
      identityKey: identity.key,
      horizontalBand: horizontalBand(record.bounds, size.width),
      fragment,
      sweepIndex,
      bounds: record.bounds,
      visibleFraction: visibleFraction(record.bounds, size),
      disclosurePresent: record.sponsored_disclosure_present,
      evidence: record.evidence,
    });
  }

  return observations;
}

function isClippedSlotObservation(
  bounds: Bounds,
  size: ScreenSize,
  sweepIndex: number,
  contentViewport: VerticalViewport,
): boolean {
  if (touchesVerticalEdge(bounds, size.height)) return true;

  // A banner can legitimately begin immediately below fixed header chrome.
  // Only a top edge that enters the covered region is a clipped continuation.
  const touchesContentTop = bounds.y < contentViewport.top;
  const touchesContentBottom = bounds.y + bounds.height >=
    contentViewport.bottom - CONTENT_EDGE_TOLERANCE_PX;

  return touchesContentBottom || (sweepIndex > 0 && touchesContentTop);
}

function classifyTemplate(
  record: AdPlacementRecord,
  candidates: readonly AdSlotTemplate[],
  scale: number,
  fragment: boolean,
): { template?: AdSlotTemplate; classification: AdSlotObservation['classification'] } {
  const uniqueCandidates = candidates.filter((candidate, index) =>
    candidates.findIndex((other) =>
      other.logicalName === candidate.logicalName && other.template === candidate.template) === index);
  const structural = uniqueCandidates.length === 1 && uniqueCandidates[0]?.expectedSize === null
    ? uniqueCandidates[0]
    : undefined;
  if (fragment) return { classification: 'unclassified' };
  if (structural) return { template: structural, classification: 'structural' };

  const normalized = normalizeBounds(record.bounds, scale);
  const measured = uniqueCandidates
    .filter((candidate) => candidate.expectedSize !== null)
    .map((candidate) => ({
      candidate,
      distance:
        Math.abs(normalized.width - candidate.expectedSize!.width) +
        Math.abs(normalized.height - candidate.expectedSize!.height),
    }))
    .filter(({ candidate }) =>
      Math.abs(normalized.width - candidate.expectedSize!.width) <=
        candidate.expectedSize!.width * DISPLAY_SLOT_WIDTH_TOLERANCE_FRACTION &&
      Math.abs(normalized.height - candidate.expectedSize!.height) <= Math.max(
        DISPLAY_SLOT_HEIGHT_TOLERANCE,
        candidate.expectedSize!.height * DISPLAY_SLOT_HEIGHT_TOLERANCE_FRACTION,
      ))
    .sort((left, right) => left.distance - right.distance)[0]?.candidate;
  if (measured) return { template: measured, classification: 'measured' };

  return { classification: 'unclassified' };
}

function visibleFraction(bounds: Bounds, size: ScreenSize): number {
  const visibleLeft = Math.max(bounds.x, 0);
  const visibleRight = Math.min(bounds.x + bounds.width, size.width);
  const visibleTop = Math.max(bounds.y, 0);
  const visibleBottom = Math.min(bounds.y + bounds.height, size.height);
  const visibleArea = Math.max(0, visibleRight - visibleLeft) * Math.max(0, visibleBottom - visibleTop);
  return Math.min(1, visibleArea / Math.max(1, bounds.width * bounds.height));
}

interface TreeReadOptions {
  treeReadAttempts: number
  loadingAttempts: number
  retryDelayMs: number
}

type TreeReadResult = {
  status: 'ok'
  tree: ViewNode[]
  errors: string[]
  retryCounts: { treeRead: number; loading: number }
} | {
  status: 'tree-unavailable' | 'loading-timeout'
  tree: ViewNode[]
  errors: string[]
  retryCounts: { treeRead: number; loading: number }
};

async function readUsableTree(screen: SweepScreen, options: TreeReadOptions): Promise<TreeReadResult> {
  const errors: string[] = [];
  const retryCounts = { treeRead: 0, loading: 0 };
  let unavailableAttempts = 0;
  let loadingAttempts = 0;
  let lastLoadingTree: ViewNode[] = [];

  while (true) {
    let tree: ViewNode[];
    try {
      tree = await screen.viewTree();
    } catch (error) {
      unavailableAttempts += 1;
      errors.push(errorMessage(error));
      if (unavailableAttempts >= options.treeReadAttempts) {
        return { status: 'tree-unavailable', tree: [], errors, retryCounts };
      }
      retryCounts.treeRead += 1;
      await sleep(options.retryDelayMs);
      continue;
    }

    if (flattenTree(tree).length === 0) {
      unavailableAttempts += 1;
      if (unavailableAttempts >= options.treeReadAttempts) {
        errors.push(`UI tree remained empty after ${unavailableAttempts} attempts`);
        return { status: 'tree-unavailable', tree: [], errors, retryCounts };
      }
      retryCounts.treeRead += 1;
      await sleep(options.retryDelayMs);
      continue;
    }

    if (flattenTree(tree).some(isLoadingNode)) {
      lastLoadingTree = tree;
      loadingAttempts += 1;
      if (loadingAttempts >= options.loadingAttempts) {
        errors.push(`Loading UI did not resolve after ${loadingAttempts} attempts`);
        return { status: 'loading-timeout', tree: lastLoadingTree, errors, retryCounts };
      }
      retryCounts.loading += 1;
      await sleep(options.retryDelayMs);
      continue;
    }

    return { status: 'ok', tree, errors, retryCounts };
  }
}

async function attachCheckpoint(
  testInfo: Pick<TestInfo, 'attach'>,
  pageName: string,
  sweepIndex: number,
  terminalReason: SweepEndReason | undefined,
  evidence: {
    placements: SweptPlacementModule[];
    rawPlacementRecordCount: number;
    retryCounts: { treeRead: number; loading: number };
    errors: string[];
  },
): Promise<void> {
  await testInfo.attach(`${slug(pageName)}-checkpoint-sweep${sweepIndex}.json`, {
    body: JSON.stringify({
      schemaVersion: 1,
      page: pageName,
      sweepIndex,
      terminalReason: terminalReason ?? null,
      rawRecordCount: evidence.rawPlacementRecordCount,
      placementCount: evidence.placements.length,
      creativeCount: evidence.placements.reduce((count, placement) => count + placement.creatives.length, 0),
      retryCounts: evidence.retryCounts,
      errors: evidence.errors,
      placements: evidence.placements,
    }, null, 2),
    contentType: 'application/json',
  });
}

function mergeSweptPlacements(
  placements: SweptPlacementModule[],
  candidates: AdPlacementModule[],
  sweepIndex: number,
  size: ScreenSize,
  contentViewport: VerticalViewport,
): SweptPlacementModule[] {
  const changed: SweptPlacementModule[] = [];
  const matchedPlacementIndexes = new Set<number>();

  for (const candidate of candidates) {
    const observation = placementObservation(candidate, sweepIndex, size, contentViewport);
    const matchIndex = matchingPlacementIndex(
      placements,
      candidate,
      sweepIndex,
      size,
      matchedPlacementIndexes,
    );

    if (matchIndex === -1) {
      const created: SweptPlacementModule = {
        ...candidate,
        firstSweepIndex: sweepIndex,
        lastSweepIndex: sweepIndex,
        observations: [observation],
      };
      placements.push(created);
      matchedPlacementIndexes.add(placements.length - 1);
      changed.push(created);
      continue;
    }

    const existing = placements[matchIndex]!;
    matchedPlacementIndexes.add(matchIndex);
    const previousBestVisibility = Math.max(...existing.observations.map((item) => item.visibleFraction));
    existing.lastSweepIndex = sweepIndex;
    existing.observations.push(observation);
    existing.sourceRecordCount += candidate.sourceRecordCount;
    existing.evidence = unique([...existing.evidence, ...candidate.evidence]);
    existing.structuralIdentifiers = unique([
      ...existing.structuralIdentifiers,
      ...candidate.structuralIdentifiers,
    ]);
    const previousCreativeCount = existing.creatives.length;
    existing.creatives = mergeCreatives(existing.creatives, candidate.creatives);
    const improvedVisibility = observation.visibleFraction > previousBestVisibility;
    if (improvedVisibility) {
      existing.bounds = candidate.bounds;
    }
    if (improvedVisibility || existing.creatives.length > previousCreativeCount) changed.push(existing);
  }

  return changed;
}

function matchingPlacementIndex(
  placements: SweptPlacementModule[],
  candidate: AdPlacementModule,
  sweepIndex: number,
  size: ScreenSize,
  usedIndexes: Set<number>,
): number {
  return placements
    .map((placement, index) => ({
      placement,
      index,
      sweepDistance: sweepIndex - placement.lastSweepIndex,
      displacement: lastPlacementBounds(placement).y - candidate.bounds.y,
    }))
    .filter(({ placement, index, sweepDistance }) =>
      !usedIndexes.has(index) &&
      sweepDistance > 0 &&
      sweepDistance <= MAX_PLACEMENT_SWEEP_DISTANCE &&
      isSamePlacement(placement, candidate, sweepIndex, size))
    .sort((left, right) =>
      placementContinuityRank(left.displacement) - placementContinuityRank(right.displacement) ||
      left.sweepDistance - right.sweepDistance ||
      Math.abs(left.displacement) - Math.abs(right.displacement))[0]?.index ?? -1;
}

function isSamePlacement(
  existing: SweptPlacementModule,
  candidate: AdPlacementModule,
  sweepIndex: number,
  size: ScreenSize,
): boolean {
  if (existing.screen !== candidate.screen || existing.query !== candidate.query) return false;
  if (existing.placementType !== candidate.placementType) return false;
  if (!formatsCompatible(existing.format, candidate.format)) return false;

  const previousBounds = lastPlacementBounds(existing);
  if (horizontalBand(previousBounds, size.width) !== horizontalBand(candidate.bounds, size.width)) return false;
  if (horizontalOverlap(previousBounds, candidate.bounds) < 0.5) return false;

  const sweepDistance = sweepIndex - existing.lastSweepIndex;
  const displacement = previousBounds.y - candidate.bounds.y;
  if (displacement < -PLACEMENT_DOWNWARD_TOLERANCE_PX ||
    displacement > MAX_PLACEMENT_DISPLACEMENT_PX * sweepDistance) {
    return false;
  }
  if (Math.abs(displacement) <= PLACEMENT_DOWNWARD_TOLERANCE_PX &&
    hasMaterialShapeChange(previousBounds, candidate.bounds)) {
    return false;
  }

  const existingAnchors = nonAdAnchors(existing.structuralIdentifiers);
  const candidateAnchors = nonAdAnchors(candidate.structuralIdentifiers);
  if (existingAnchors.length > 0 && candidateAnchors.length > 0 &&
    !existingAnchors.some((identifier) => candidateAnchors.includes(identifier))) {
    return false;
  }

  return existing.structuralIdentifiers.some((identifier) =>
    isAdStructuralIdentifier(identifier) && candidate.structuralIdentifiers.includes(identifier));
}

function placementObservation(
  placement: AdPlacementModule,
  sweepIndex: number,
  size: ScreenSize,
  contentViewport: VerticalViewport,
): SweptPlacementObservation {
  const visibleLeft = Math.max(placement.bounds.x, 0);
  const visibleRight = Math.min(placement.bounds.x + placement.bounds.width, size.width);
  const visibleTop = Math.max(placement.bounds.y, contentViewport.top);
  const visibleBottom = Math.min(placement.bounds.y + placement.bounds.height, contentViewport.bottom);
  const visibleWidth = Math.max(0, visibleRight - visibleLeft);
  const visibleHeight = Math.max(0, visibleBottom - visibleTop);
  const placementArea = Math.max(1, area(placement.bounds));
  return {
    sweepIndex,
    bounds: placement.bounds,
    visibleFraction: Math.min(1, (visibleWidth * visibleHeight) / placementArea),
  };
}

function mergeCreatives(existing: AdCreative[], candidates: AdCreative[]): AdCreative[] {
  const merged = [...existing];
  const seenText = new Set(existing.map((creative) => normalize(creative.text)));
  for (const creative of candidates) {
    const text = normalize(creative.text);
    const sameSource = merged.some((current) =>
      current.sourceIdentifiers.some((identifier) => creative.sourceIdentifiers.includes(identifier)));
    if (seenText.has(text) || sameSource) continue;
    seenText.add(text);
    merged.push(creative);
  }
  return merged;
}

function formatsCompatible(left: AdPlacementModule['format'], right: AdPlacementModule['format']): boolean {
  return left === right || left === 'unknown' || right === 'unknown';
}

function nonAdAnchors(identifiers: string[]): string[] {
  return identifiers.filter((identifier) =>
    !/(ad[-_]?banner|ad[-_]?placement|ad[-_]?slot|sponsor|advert|promot)/i.test(identifier));
}

function isAdStructuralIdentifier(identifier: string): boolean {
  return /(ad[-_]?banner|ad[-_]?placement|ad[-_]?slot|sponsor|advert|promot)/i.test(identifier);
}

function lastPlacementBounds(placement: SweptPlacementModule): Bounds {
  return placement.observations[placement.observations.length - 1]!.bounds;
}

function placementContinuityRank(displacement: number): number {
  return displacement > PLACEMENT_DOWNWARD_TOLERANCE_PX ? 0 : 1;
}

function hasMaterialShapeChange(left: Bounds, right: Bounds): boolean {
  if (left.width <= 0 || left.height <= 0 || right.width <= 0 || right.height <= 0) return false;
  const leftRatio = left.width / left.height;
  const rightRatio = right.width / right.height;
  return Math.abs(leftRatio - rightRatio) / Math.max(leftRatio, rightRatio) > 0.15;
}

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function treeFingerprint(tree: ViewNode[]): string {
  return flattenTree(tree)
    .filter((node) => !isSystemUiNode(node))
    .filter((node) => Boolean(node.identifier ?? node.resourceId ?? node.text))
    .map((node) => `${node.identifier ?? node.resourceId ?? ''}|${node.text ?? ''}@${node.bounds.y}`)
    .join('|');
}

function contentAnchorPositions(tree: ViewNode[], viewport: VerticalViewport): Map<string, number[]> {
  const positions = new Map<string, number[]>();

  for (const node of flattenTree(tree)) {
    if (isSystemUiNode(node) || !node.isVisible || node.bounds.width <= 0 || node.bounds.height <= 0) continue;
    if (node.bounds.y < viewport.top || node.bounds.y >= viewport.bottom) continue;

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

function resolveContentViewport(
  size: ScreenSize,
  configured: SweepOptions['contentViewport'],
  tree: ViewNode[] = [],
): VerticalViewport {
  const topFraction = Math.max(0, Math.min(1, configured?.topFraction ?? 0));
  const bottomFraction = Math.max(topFraction, Math.min(1, configured?.bottomFraction ?? 1));
  const fallback = {
    top: size.height * topFraction,
    bottom: size.height * bottomFraction,
  };
  const nodes = flattenTree(tree).filter((node) => node.isVisible);
  const topBoundaries = nodes.filter((node) =>
    matchesIdentifier(node, configured?.topBoundaryIdentifiers ?? []));
  const bottomBoundaries = nodes.filter((node) =>
    matchesIdentifier(node, configured?.bottomBoundaryIdentifiers ?? []));
  const top = topBoundaries.length > 0
    ? Math.max(...topBoundaries.map((node) => node.bounds.y + node.bounds.height))
    : fallback.top;
  const bottom = bottomBoundaries.length > 0
    ? Math.min(...bottomBoundaries.map((node) => node.bounds.y))
    : fallback.bottom;

  return top < bottom ? { top, bottom } : fallback;
}

function matchesIdentifier(node: ViewNode, identifiers: readonly string[]): boolean {
  const identifier = node.identifier ?? node.resourceId;
  return typeof identifier === 'string' && identifiers.includes(identifier);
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

// Exported so report builders share this exact heuristic instead of
// drifting on a private copy (completion claims must match sweep behavior).
export function isLoadingNode(node: ViewNode): boolean {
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

async function attachTree(
  testInfo: Pick<TestInfo, 'attach'>,
  pageName: string,
  name: string,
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


function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
