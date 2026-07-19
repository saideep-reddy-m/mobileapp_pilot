import type { Bounds } from '@mywright/protocol';
import type { AdFormat } from './ad-placement.js';
import {
  buildSlotIdentity,
  matchesTrackedSlotTemplate,
  type AdSlotTemplate,
  type AnalyticsCheck,
  type SlotHealthStatus,
  type TrackedAdSlot,
} from './ad-slot.js';
import {
  buildAdSweepReport,
  type AdSweepReportMetadata,
  type AdSweepReportV1,
} from './ad-sweep-report.js';
import type { SweepResult } from './page-sweep.js';
import { bestObservation, unique } from './sweep-geometry.js';

export type SlotConclusionConfidence = 'measured' | 'inferred' | 'unknown';

export interface AdSlotReportSlotV2 {
  slotId: string
  runtimeSlotId: string | null
  expected: boolean
  observed: boolean
  referenceInstance: number | null
  logicalName: string
  template: AdFormat
  design: {
    expectedSize: { width: number; height: number } | null
    provenance: string | null
  }
  runtime: {
    bestBounds: Bounds | null
    maximumVisibleFraction: number
    firstSweepIndex: number | null
    lastSweepIndex: number | null
    observationCount: number
  }
  health: {
    status: SlotHealthStatus
    reasons: string[]
    conclusionCertified: boolean
  }
  confidence: SlotConclusionConfidence
  disclosure: {
    required: boolean
    present: boolean | null
    passed: boolean | null
  }
  analytics: {
    impression: AnalyticsCheck
    click: AnalyticsCheck
  }
  evidence: string[]
}

export interface AdSlotReportV2 {
  schemaVersion: 2
  runId: string
  timestamp: string
  app?: {
    bundleId?: string
    version?: string
  }
  page: string
  query: string
  configuredMaxSweeps: number
  counts: {
    expectedSlots: number
    observedSlots: number
    rawRecords: number
    creatives: number
    observations: number
  }
  completion: AdSweepReportV1['completion'] & {
    missingConclusionsCertified: boolean
  }
  retryCounts: AdSweepReportV1['retryCounts']
  errors: string[]
  slots: AdSlotReportSlotV2[]
}

export function buildAdSlotReport(
  result: SweepResult,
  catalog: readonly AdSlotTemplate[],
  metadata: AdSweepReportMetadata,
): AdSlotReportV2 {
  const sweepReport = buildAdSweepReport(result, metadata);
  const matchedSlotIds = new Set<string>();
  const expectedSlots = catalog.map((template) => {
    const slotId = buildSlotIdentity(template, template.referenceInstance);
    const observed = result.slots.find((slot) =>
      !matchedSlotIds.has(slot.slotId) &&
      matchesTrackedSlotTemplate(slot, template));
    if (observed) matchedSlotIds.add(observed.slotId);
    return reportExpectedSlot(template, slotId, observed, sweepReport.completion.complete);
  });
  const unexpectedSlots = result.slots
    .filter((slot) => !matchedSlotIds.has(slot.slotId))
    .map((slot) => reportUnexpectedSlot(slot, sweepReport.completion.complete));
  const app = metadata.appBundleId || metadata.appVersion
    ? { bundleId: metadata.appBundleId, version: metadata.appVersion }
    : undefined;

  return {
    schemaVersion: 2,
    runId: metadata.runId,
    timestamp: metadata.timestamp,
    ...(app ? { app } : {}),
    page: metadata.page,
    query: metadata.query,
    configuredMaxSweeps: metadata.configuredMaxSweeps,
    counts: {
      expectedSlots: catalog.length,
      observedSlots: result.slots.length,
      rawRecords: result.rawPlacementRecordCount,
      creatives: result.creativeCount,
      observations: result.slotObservations.length,
    },
    completion: {
      ...sweepReport.completion,
      missingConclusionsCertified: sweepReport.completion.complete,
    },
    retryCounts: sweepReport.retryCounts,
    errors: sweepReport.errors,
    slots: [...expectedSlots, ...unexpectedSlots],
  };
}

function reportExpectedSlot(
  template: AdSlotTemplate,
  expectedSlotId: string,
  slot: TrackedAdSlot | undefined,
  sweepComplete: boolean,
): AdSlotReportSlotV2 {
  if (!slot) return reportAbsentSlot(template, sweepComplete);
  return reportObservedSlot(slot, {
    slotId: expectedSlotId,
    expected: true,
    referenceInstance: template.referenceInstance,
    expectedSize: template.expectedSize,
    provenance: template.provenance,
    disclosureRequired: template.disclosureRequired,
  }, sweepComplete);
}

function reportAbsentSlot(template: AdSlotTemplate, sweepComplete: boolean): AdSlotReportSlotV2 {
  const missingReason = sweepComplete
    ? 'expected slot was not observed during a complete page sweep'
    : 'page sweep was incomplete; slot absence is not certified';
  const disclosurePresent = sweepComplete ? false : null;

  return {
    slotId: buildSlotIdentity(template, template.referenceInstance),
    runtimeSlotId: null,
    expected: true,
    observed: false,
    referenceInstance: template.referenceInstance,
    logicalName: template.logicalName,
    template: template.template,
    design: { expectedSize: template.expectedSize, provenance: template.provenance },
    runtime: {
      bestBounds: null,
      maximumVisibleFraction: 0,
      firstSweepIndex: null,
      lastSweepIndex: null,
      observationCount: 0,
    },
    health: {
      status: sweepComplete ? 'missing' : 'unknown',
      reasons: [missingReason],
      conclusionCertified: sweepComplete,
    },
    confidence: sweepComplete ? 'measured' : 'unknown',
    disclosure: {
      required: template.disclosureRequired,
      present: disclosurePresent,
      passed: disclosurePresent === null ? null : !template.disclosureRequired || disclosurePresent,
    },
    analytics: unavailableAnalytics(template),
    evidence: [],
  };
}

function reportUnexpectedSlot(slot: TrackedAdSlot, sweepComplete: boolean): AdSlotReportSlotV2 {
  return reportObservedSlot(slot, {
    slotId: slot.slotId,
    expected: false,
    referenceInstance: null,
    expectedSize: null,
    provenance: null,
    disclosureRequired: false,
  }, sweepComplete);
}

function reportObservedSlot(
  slot: TrackedAdSlot,
  design: {
    slotId: string
    expected: boolean
    referenceInstance: number | null
    expectedSize: { width: number; height: number } | null
    provenance: string | null
    disclosureRequired: boolean
  },
  sweepComplete: boolean,
): AdSlotReportSlotV2 {
  const best = bestObservation(slot.observations);
  const disclosurePresent = slot.observations.some((observation) => observation.disclosurePresent);
  const conclusion = observedConclusion(slot, sweepComplete);

  return {
    slotId: design.slotId,
    runtimeSlotId: slot.slotId,
    expected: design.expected,
    observed: true,
    referenceInstance: design.referenceInstance,
    logicalName: slot.logicalName,
    template: slot.template,
    design: { expectedSize: design.expectedSize, provenance: design.provenance },
    runtime: {
      bestBounds: best?.bounds ?? null,
      maximumVisibleFraction: best?.visibleFraction ?? 0,
      firstSweepIndex: slot.firstSweepIndex,
      lastSweepIndex: slot.lastSweepIndex,
      observationCount: slot.observations.length,
    },
    health: {
      status: slot.health,
      reasons: conclusion.reasons,
      conclusionCertified: conclusion.certified,
    },
    confidence: conclusion.confidence,
    disclosure: {
      required: design.disclosureRequired,
      present: disclosurePresent,
      passed: !design.disclosureRequired || disclosurePresent,
    },
    analytics: slot.analytics,
    evidence: unique(slot.observations.flatMap((observation) => observation.evidence)),
  };
}

function observedConclusion(
  slot: TrackedAdSlot,
  sweepComplete: boolean,
): { confidence: SlotConclusionConfidence; certified: boolean; reasons: string[] } {
  if (slot.health === 'unknown') {
    return {
      confidence: 'unknown',
      certified: false,
      reasons: slot.healthReasons.length > 0
        ? slot.healthReasons
        : ['slot was observed but rendering health was not evaluated'],
    };
  }

  const evidence = unique(slot.observations.flatMap((observation) => observation.evidence));
  const completeObservations = slot.observations.filter((observation) => !observation.fragment);
  const measurementReasons: string[] = [];
  if (!sweepComplete) {
    measurementReasons.push('page sweep was incomplete; observed slot conclusion is not certified');
  }
  if (completeObservations.length === 0) {
    measurementReasons.push('slot has no complete non-fragment observation');
  }
  if (!completeObservations.some((observation) => observation.classification === 'measured')) {
    measurementReasons.push('slot template was inferred from structural evidence');
  }
  if (!evidence.some((item) => item.endsWith('-crop.png'))) {
    measurementReasons.push('slot crop evidence was not captured');
  }

  const certified = measurementReasons.length === 0;
  return {
    confidence: certified ? 'measured' : 'inferred',
    certified,
    reasons: [...slot.healthReasons, ...measurementReasons],
  };
}

function unavailableAnalytics(template: AdSlotTemplate): AdSlotReportSlotV2['analytics'] {
  return {
    impression: { event: template.expectedAnalytics.impression, status: 'not-observable' },
    click: { event: template.expectedAnalytics.click, status: 'not-observable' },
  };
}
