import type { Bounds, ViewNode } from '@mywright/protocol';
import {
  isLoadingNode,
  type SweepEndReason,
  type SweepResult,
  type SweptPlacementModule,
} from './page-sweep.js';
import { flattenTree } from './ad-placement.js';
import { bestObservation } from './sweep-geometry.js';

export interface AdSweepReportMetadata {
  runId: string;
  timestamp: string;
  page: string;
  query: string;
  configuredMaxSweeps: number;
  appBundleId?: string;
  appVersion?: string;
  errors?: string[];
  retryCounts?: {
    treeRead: number;
    loading: number;
  };
  lastSuccessfulSweep?: number;
}

export interface AdSweepReportPlacementV1 {
  moduleId: string;
  placementType: SweptPlacementModule['placementType'];
  designFormat: SweptPlacementModule['format'];
  confidence: SweptPlacementModule['confidence'];
  disclosurePresent: boolean;
  runtime: {
    bestBounds: Bounds;
    maximumVisibleFraction: number;
  };
  firstSweepIndex: number;
  lastSweepIndex: number;
  sourceRecordCount: number;
  creativeCount: number;
  creatives: Array<{
    key: string;
    text: string;
    sourceIdentifiers: string[];
  }>;
}

export interface AdSweepReportV1 {
  schemaVersion: 1;
  runId: string;
  timestamp: string;
  app?: {
    bundleId?: string;
    version?: string;
  };
  page: string;
  query: string;
  configuredMaxSweeps: number;
  capturedViewports: number;
  rawRecordCount: number;
  placementCount: number;
  creativeCount: number;
  adBearingViewportCount: number;
  completion: {
    complete: boolean;
    reason: SweepEndReason;
    lastSuccessfulSweep: number;
    loadingDetected: boolean;
  };
  retryCounts: {
    treeRead: number;
    loading: number;
  };
  errors: string[];
  placements: AdSweepReportPlacementV1[];
}

export function buildAdSweepReport(
  result: SweepResult,
  metadata: AdSweepReportMetadata,
): AdSweepReportV1 {
  const loadingDetected = containsLoadingNode(result.finalTree);
  const app = metadata.appBundleId || metadata.appVersion
    ? { bundleId: metadata.appBundleId, version: metadata.appVersion }
    : undefined;

  return {
    schemaVersion: 1,
    runId: metadata.runId,
    timestamp: metadata.timestamp,
    ...(app ? { app } : {}),
    page: metadata.page,
    query: metadata.query,
    configuredMaxSweeps: metadata.configuredMaxSweeps,
    capturedViewports: result.sweepsPerformed,
    rawRecordCount: result.rawPlacementRecordCount,
    placementCount: result.placements.length,
    creativeCount: result.creativeCount,
    adBearingViewportCount: result.viewportsWithAds.length,
    completion: {
      complete: isComplete(result.endReason, loadingDetected),
      reason: result.endReason,
      lastSuccessfulSweep: metadata.lastSuccessfulSweep ?? result.lastSuccessfulSweep,
      loadingDetected,
    },
    retryCounts: metadata.retryCounts ?? result.retryCounts,
    errors: metadata.errors ?? result.errors,
    placements: result.placements.map(reportPlacement),
  };
}

function reportPlacement(placement: SweptPlacementModule): AdSweepReportPlacementV1 {
  // Shared selection: most visible, largest as tie-break. The old local reduce
  // kept the first max and could name a different rectangle than the slot
  // report and health check described for the same placement.
  const best = bestObservation(placement.observations) ?? {
    sweepIndex: placement.firstSweepIndex,
    bounds: placement.bounds,
    visibleFraction: 0,
  };

  return {
    moduleId: placement.moduleId,
    placementType: placement.placementType,
    designFormat: placement.format,
    confidence: placement.confidence,
    disclosurePresent: placement.disclosurePresent,
    runtime: {
      bestBounds: best.bounds,
      maximumVisibleFraction: best.visibleFraction,
    },
    firstSweepIndex: placement.firstSweepIndex,
    lastSweepIndex: placement.lastSweepIndex,
    sourceRecordCount: placement.sourceRecordCount,
    creativeCount: placement.creatives.length,
    creatives: placement.creatives.map((creative) => ({
      key: creative.key,
      text: creative.text,
      sourceIdentifiers: creative.sourceIdentifiers,
    })),
  };
}

function isComplete(reason: SweepEndReason, loadingDetected: boolean): boolean {
  if (reason === 'stable-tree') return !loadingDetected;
  return reason === 'footer-sentinel' || reason === 'no-scroll-progress';
}

function containsLoadingNode(tree: ViewNode[]): boolean {
  return flattenTree(tree).some(isLoadingNode);
}
