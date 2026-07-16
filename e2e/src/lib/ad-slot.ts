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
  structuralSelectors: string[]
  disclosureSelectors: string[]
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
