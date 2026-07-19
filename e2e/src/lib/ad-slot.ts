import type { Bounds } from '@mywright/protocol';
import type { AdFormat } from './ad-placement.js';

export type SlotHealthStatus =
  | 'rendered'
  | 'missing'
  | 'blank'
  | 'partially-visible'
  | 'overlapped'
  | 'loading'
  | 'incorrect-size'
  | 'unknown';

export type AnalyticsStatus = 'passed' | 'failed' | 'not-observable';
export type SlotIdentityTier = 'indexed' | 'named' | 'structural';

export interface AnalyticsCheck {
  event: string
  status: AnalyticsStatus
  evidence?: string
}

export interface AdSlotTemplate {
  page: string
  logicalName: string
  referenceInstance: number
  template: AdFormat
  expectedSize: { width: number; height: number } | null
  structuralSelectors: readonly string[]
  identityStrategy?: SlotIdentityTier
  identityKey?: string
  disclosureSelectors: readonly string[]
  disclosureRequired: boolean
  expectedAnalytics: {
    impression: string
    click: string
  }
  provenance: string
}

export interface AdSlotObservation {
  page: string
  logicalName: string
  template: AdFormat
  classification: 'measured' | 'structural' | 'unclassified'
  structuralIdentifier: string
  identityTier?: SlotIdentityTier
  identityKey?: string
  horizontalBand: number
  fragment: boolean
  sweepIndex: number
  bounds: Bounds
  visibleFraction: number
  disclosurePresent: boolean
  evidence: string[]
}

export interface TrackedAdSlot {
  slotId: string
  page: string
  logicalName: string
  template: AdFormat
  structuralIdentifier: string
  identityTier?: SlotIdentityTier
  identityKey?: string
  horizontalBand: number
  encounterOrdinal: number
  firstSweepIndex: number
  lastSweepIndex: number
  observations: AdSlotObservation[]
  health: SlotHealthStatus
  healthReasons: string[]
  analytics: {
    impression: AnalyticsCheck
    click: AnalyticsCheck
  }
}

export function buildSlotIdentity(template: AdSlotTemplate, encounterOrdinal: number): string {
  return `${template.page}:${template.logicalName}:${encounterOrdinal}`;
}

export function resolveSlotIdentity(
  templates: readonly AdSlotTemplate[],
  structuralIdentifier: string,
): { tier: SlotIdentityTier; key: string } {
  const configured = new Set(templates.flatMap((template) =>
    template.identityStrategy ? [template.identityStrategy] : []));
  if (configured.size > 1) {
    throw new Error(`Conflicting slot identity strategies: ${[...configured].join(', ')}`);
  }
  const configuredTier = [...configured][0];
  if (configuredTier) {
    const configuredKeys = new Set(templates.flatMap((template) =>
      template.identityKey ? [template.identityKey] : []));
    if (configuredKeys.size > 1) {
      throw new Error(`Conflicting slot identity keys: ${[...configuredKeys].join(', ')}`);
    }
    return { tier: configuredTier, key: [...configuredKeys][0] ?? structuralIdentifier };
  }
  if (/testid[-_]\d+$/i.test(structuralIdentifier)) {
    return { tier: 'indexed', key: structuralIdentifier };
  }
  return { tier: 'structural', key: structuralIdentifier };
}

export function matchesSlotSelector(identifier: string, selector: string): boolean {
  if (!selector.endsWith('*')) return identifier === selector;
  return identifier.startsWith(selector.slice(0, -1));
}

export function matchesTrackedSlotTemplate(
  slot: Pick<TrackedAdSlot, 'page' | 'logicalName' | 'template' | 'identityTier' | 'identityKey'>,
  template: AdSlotTemplate,
): boolean {
  if (slot.page !== template.page) return false;
  const identity = expectedTemplateIdentity(template);
  if (identity) {
    return slot.identityTier === identity.tier && slot.identityKey === identity.key;
  }
  return slot.logicalName === template.logicalName && slot.template === template.template;
}

function expectedTemplateIdentity(
  template: AdSlotTemplate,
): { tier: 'indexed' | 'named'; key: string } | undefined {
  const exactSelector = template.structuralSelectors.length === 1 &&
    !template.structuralSelectors[0]!.endsWith('*')
    ? template.structuralSelectors[0]
    : undefined;
  if (template.identityStrategy === 'indexed' || template.identityStrategy === 'named') {
    const key = template.identityKey ?? exactSelector;
    return key ? { tier: template.identityStrategy, key } : undefined;
  }
  if (!template.identityStrategy && exactSelector && /testid[-_]\d+$/i.test(exactSelector)) {
    return { tier: 'indexed', key: exactSelector };
  }
  return undefined;
}
