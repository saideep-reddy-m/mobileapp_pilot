import type { Bounds } from '@mywright/protocol';
import type {
  AdEvidenceReason,
  AdFormat,
  AdPlacementRecord,
  AdPlacementType,
} from './ad-placement.js';

export type PlacementConfidence = 'confirmed' | 'probable' | 'unknown-sponsored';

export interface AdCreative {
  key: string;
  text: string;
  bounds: Bounds;
  sourceIdentifiers: string[];
}

export interface AdPlacementModule {
  moduleId: string;
  screen: string;
  query: string;
  placementType: AdPlacementType;
  format: AdFormat;
  confidence: PlacementConfidence;
  disclosurePresent: boolean;
  bounds: Bounds;
  creatives: AdCreative[];
  sourceRecordCount: number;
  evidence: AdEvidenceReason[];
  structuralIdentifiers: string[];
}

export function groupViewportPlacements(records: AdPlacementRecord[]): AdPlacementModule[] {
  const parents = records.map((_, index) => index);

  for (let left = 0; left < records.length; left++) {
    for (let right = left + 1; right < records.length; right++) {
      if (shouldGroup(records[left]!, records[right]!)) union(parents, left, right);
    }
  }

  const groups = new Map<number, AdPlacementRecord[]>();
  records.forEach((record, index) => {
    const root = find(parents, index);
    const group = groups.get(root) ?? [];
    group.push(record);
    groups.set(root, group);
  });

  return [...groups.values()]
    .map(toPlacementModule)
    .sort((left, right) => left.bounds.y - right.bounds.y || left.bounds.x - right.bounds.x);
}

function shouldGroup(left: AdPlacementRecord, right: AdPlacementRecord): boolean {
  if (contains(left.bounds, right.bounds) || contains(right.bounds, left.bounds)) return true;

  const leftRoot = structuralGroupRoot(left);
  const rightRoot = structuralGroupRoot(right);
  if (leftRoot && leftRoot === rightRoot && intersects(left.bounds, right.bounds)) return true;

  if (isDisclosure(left) || isDisclosure(right)) {
    const disclosure = isDisclosure(left) ? left : right;
    const candidate = disclosure === left ? right : left;
    return horizontalOverlap(disclosure.bounds, candidate.bounds) >= 0.5 &&
      disclosureGapAbove(disclosure.bounds, candidate.bounds) <= 80;
  }

  return false;
}

function structuralGroupRoot(record: AdPlacementRecord): string | undefined {
  const ancestor = record.source.ancestry.find(isStructuralAdIdentifier);
  if (ancestor) return ancestor;

  const ownIdentifier = record.source.identifier ?? record.source.resourceId ?? undefined;
  if (ownIdentifier && /(?:container|layout)/i.test(ownIdentifier) && isStructuralAdIdentifier(ownIdentifier)) {
    return ownIdentifier;
  }
  return undefined;
}

function isStructuralAdIdentifier(value: string): boolean {
  return /(ad[-_]?banner|ad[-_]?placement|ad[-_]?slot|sponsor|advert|promot)/i.test(value);
}

function isDisclosure(record: AdPlacementRecord): boolean {
  return /^(ad|advert|advertisement|sponsored|promoted)$/i.test(record.label.trim());
}

function toPlacementModule(records: AdPlacementRecord[]): AdPlacementModule {
  const bounds = unionBounds(records.map((record) => record.bounds));
  const format = preferredFormat(records);
  const placementType = preferredPlacementType(records);
  const evidence = unique(records.flatMap((record) => record.evidence));
  const structuralRoot = records.map(structuralGroupRoot).find(Boolean);
  const screen = records[0]?.screen ?? '';
  const query = records[0]?.query ?? '';

  return {
    moduleId: slug(`${screen}-${query}-${structuralRoot ?? format}-${bounds.x}-${bounds.y}`),
    screen,
    query,
    placementType,
    format,
    confidence: placementConfidence(format, evidence),
    disclosurePresent: records.some((record) => record.sponsored_disclosure_present),
    bounds,
    creatives: extractCreatives(records),
    sourceRecordCount: records.length,
    evidence,
    structuralIdentifiers: unique(records.flatMap((record) => [
      ...record.source.ancestry,
      record.source.identifier,
      record.source.resourceId,
    ].filter(isString))),
  };
}

function extractCreatives(records: AdPlacementRecord[]): AdCreative[] {
  const candidates = records
    .map((record) => ({ record, text: record.label.trim() }))
    .filter(({ text }) => text.length > 0 && !isIdentifierText(text) && !isDisclosureText(text));
  const fallback = candidates.length > 0
    ? candidates
    : records
      .map((record) => ({ record, text: record.creative_text.trim() }))
      .filter(({ text }) => text.length > 0 && !isIdentifierText(text) && !isDisclosureText(text));
  const creatives = new Map<string, AdCreative>();

  for (const { record, text } of fallback) {
    const sourceIdentifiers = unique([record.source.identifier, record.source.resourceId].filter(isString));
    const key = slug(`${text}-${sourceIdentifiers.join('-')}`);
    if (!creatives.has(key)) {
      creatives.set(key, { key, text, bounds: record.bounds, sourceIdentifiers });
    }
  }
  return [...creatives.values()];
}

function preferredFormat(records: AdPlacementRecord[]): AdFormat {
  const measuredDisplayFormat = records.find((record) =>
    record.evidence.includes('ad-identifier') && (
      record.ad_format === 'marquee_320x50' ||
      record.ad_format === 'leaderboard_320x100' ||
      record.ad_format === 'panel_300x250'
    ));
  if (measuredDisplayFormat) return measuredDisplayFormat.ad_format;

  if (records.some((record) => record.ad_format === 'sponsored_product_module')) {
    return 'sponsored_product_module';
  }
  return records.find((record) => record.ad_format !== 'unknown')?.ad_format ?? 'unknown';
}

function preferredPlacementType(records: AdPlacementRecord[]): AdPlacementType {
  if (records.some((record) => record.placement_type === 'sponsored_recommendation')) {
    return 'sponsored_recommendation';
  }
  if (records.some((record) => record.placement_type === 'display_ad')) return 'display_ad';
  return 'promoted_content';
}

function placementConfidence(format: AdFormat, evidence: AdEvidenceReason[]): PlacementConfidence {
  if (evidence.some((reason) => reason === 'ad-identifier' || reason === 'sponsored-identifier')) {
    return 'confirmed';
  }
  const sponsored = evidence.some((reason) => reason === 'sponsored-label' || reason === 'promoted-label');
  if (sponsored && format !== 'unknown') return 'confirmed';
  if (sponsored) return 'unknown-sponsored';
  return format === 'unknown' ? 'unknown-sponsored' : 'probable';
}

function unionBounds(bounds: Bounds[]): Bounds {
  const minX = Math.min(...bounds.map((item) => item.x));
  const minY = Math.min(...bounds.map((item) => item.y));
  const maxX = Math.max(...bounds.map((item) => item.x + item.width));
  const maxY = Math.max(...bounds.map((item) => item.y + item.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function contains(outer: Bounds, inner: Bounds): boolean {
  return outer.x <= inner.x && outer.y <= inner.y &&
    outer.x + outer.width >= inner.x + inner.width &&
    outer.y + outer.height >= inner.y + inner.height;
}

function intersects(left: Bounds, right: Bounds): boolean {
  return left.x < right.x + right.width && left.x + left.width > right.x &&
    left.y < right.y + right.height && left.y + left.height > right.y;
}

function horizontalOverlap(left: Bounds, right: Bounds): number {
  const overlap = Math.max(0, Math.min(left.x + left.width, right.x + right.width) - Math.max(left.x, right.x));
  return overlap / Math.max(1, Math.min(left.width, right.width));
}

function disclosureGapAbove(disclosure: Bounds, candidate: Bounds): number {
  const disclosureBottom = disclosure.y + disclosure.height;
  if (disclosureBottom > candidate.y) return Number.POSITIVE_INFINITY;
  return candidate.y - disclosureBottom;
}

function find(parents: number[], index: number): number {
  if (parents[index] !== index) parents[index] = find(parents, parents[index]!);
  return parents[index]!;
}

function union(parents: number[], left: number, right: number): void {
  parents[find(parents, right)] = find(parents, left);
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

function isIdentifierText(value: string): boolean {
  return /(?:testid|resource-id)$/i.test(value) || /-TestID(?:-|$)/i.test(value);
}

function isDisclosureText(value: string): boolean {
  return /^(ad|advert|advertisement|sponsored|promoted)$/i.test(value);
}

function isString(value: string | null): value is string {
  return value !== null;
}

function slug(input: string): string {
  return input.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
