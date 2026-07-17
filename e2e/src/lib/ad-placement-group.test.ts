import { test, expect } from '@playwright/test';
import type { AdPlacementRecord } from './ad-placement.js';
import { groupViewportPlacements } from './ad-placement-group.js';

function record(overrides: Partial<AdPlacementRecord> = {}): AdPlacementRecord {
  return {
    screen: 'Home',
    query: '',
    placement_name: 'home_sweep_10',
    label: 'Sponsored',
    bounds: { x: 0, y: 300, width: 720, height: 400 },
    creative_text: 'Sponsored',
    placement_type: 'sponsored_recommendation',
    ad_format: 'sponsored_product_module',
    sponsored_disclosure_present: true,
    placement_group_id: 'home:home_sweep_10:sponsored',
    clickable: true,
    analytics_expected: ['ad_impression', 'ad_click'],
    source: {
      identifier: null,
      resourceId: null,
      ancestry: [],
    },
    evidence: ['sponsored-label'],
    ...overrides,
  };
}

test('groups a sponsored container, disclosure, and product children into one module', () => {
  const containerId = 'Sponsored-Layout-Container-TestID';
  const modules = groupViewportPlacements([
    record({
      label: containerId,
      creative_text: 'Featured products Sponsored Microsoft Surface Laptop Lenovo Yoga 7i',
      source: { identifier: containerId, resourceId: null, ancestry: [] },
      evidence: ['sponsored-identifier'],
    }),
    record({
      label: 'Sponsored',
      bounds: { x: 620, y: 312, width: 80, height: 20 },
      source: { identifier: 'Sponsored-Header-TestID', resourceId: null, ancestry: [containerId] },
    }),
    record({
      label: 'Microsoft - Surface Laptop',
      creative_text: 'Microsoft - Surface Laptop',
      bounds: { x: 20, y: 350, width: 304, height: 156 },
      source: { identifier: 'Sponsored-Carousel-Item-TestID-0', resourceId: null, ancestry: [containerId] },
      evidence: ['sponsored-identifier'],
    }),
    record({
      label: 'Lenovo - Yoga 7i 2-in-1',
      creative_text: 'Lenovo - Yoga 7i 2-in-1',
      bounds: { x: 340, y: 350, width: 304, height: 156 },
      source: { identifier: 'Sponsored-Carousel-Item-TestID-1', resourceId: null, ancestry: [containerId] },
      evidence: ['sponsored-identifier'],
    }),
  ]);

  expect(modules).toEqual([
    expect.objectContaining({
      placementType: 'sponsored_recommendation',
      format: 'sponsored_product_module',
      confidence: 'confirmed',
      disclosurePresent: true,
      creatives: [
        expect.objectContaining({ text: 'Microsoft - Surface Laptop' }),
        expect.objectContaining({ text: 'Lenovo - Yoga 7i 2-in-1' }),
      ],
      sourceRecordCount: 4,
    }),
  ]);
});

test('keeps an identifier-only display banner as one confirmed module', () => {
  const modules = groupViewportPlacements([
    record({
      label: 'Save $80 on JBL Tour Pro 3',
      bounds: { x: 0, y: 100, width: 320, height: 50 },
      creative_text: 'Save $80 on JBL Tour Pro 3',
      placement_type: 'display_ad',
      ad_format: 'unknown',
      sponsored_disclosure_present: false,
      source: { identifier: 'Generic-Custom-AdBanner-Component-TestID', resourceId: null, ancestry: [] },
      evidence: ['ad-identifier'],
    }),
  ]);

  expect(modules).toHaveLength(1);
  expect(modules[0]).toMatchObject({
    placementType: 'display_ad',
    format: 'unknown',
    confidence: 'confirmed',
    disclosurePresent: false,
    sourceRecordCount: 1,
  });
});

test('does not merge nearby independent panel modules', () => {
  const panel = (label: string, y: number) => record({
    label,
    creative_text: label,
    placement_type: 'display_ad',
    ad_format: 'panel_300x250',
    sponsored_disclosure_present: true,
    bounds: { x: 10, y, width: 300, height: 250 },
    source: { identifier: 'Generic-Custom-AdBanner-Component-TestID', resourceId: null, ancestry: [] },
    evidence: ['ad-identifier', 'sponsored-label'],
  });

  const modules = groupViewportPlacements([
    panel('Save up to $400 on select Copilot+ PCs', 100),
    panel('Get the Motorola razr+ for just $699.99', 370),
  ]);

  expect(modules).toHaveLength(2);
  expect(modules.map((module) => module.creatives[0]?.text)).toEqual([
    'Save up to $400 on select Copilot+ PCs',
    'Get the Motorola razr+ for just $699.99',
  ]);
});

test('does not let disclosure proximity merge adjacent structural ad modules', () => {
  const displayBannerId = 'Generic-Custom-AdBanner-Component-TestID';
  const sponsoredLayoutId = 'Sponsored-Layout-Container-TestID';
  const modules = groupViewportPlacements([
    record({
      label: 'Sponsored',
      bounds: { x: 80, y: 531, width: 560, height: 199 },
      placement_type: 'display_ad',
      ad_format: 'unknown',
      source: { identifier: displayBannerId, resourceId: null, ancestry: [] },
      evidence: ['ad-identifier', 'sponsored-label'],
    }),
    record({
      label: 'Sponsored',
      bounds: { x: 539, y: 706, width: 101, height: 24 },
      source: {
        identifier: 'sponsored-label-TestID',
        resourceId: null,
        ancestry: [displayBannerId],
      },
      evidence: ['sponsored-identifier', 'sponsored-label'],
    }),
    record({
      label: sponsoredLayoutId,
      bounds: { x: 0, y: 762, width: 720, height: 372 },
      source: { identifier: sponsoredLayoutId, resourceId: null, ancestry: [] },
      evidence: ['sponsored-identifier'],
    }),
  ]);

  expect(modules).toHaveLength(2);
  expect(modules.map((module) => module.sourceRecordCount)).toEqual([2, 1]);
});

test('collapses a clipped child into its containing full module bounds', () => {
  const containerId = 'Sponsored-Layout-Container-TestID';
  const modules = groupViewportPlacements([
    record({
      label: containerId,
      bounds: { x: 0, y: 300, width: 720, height: 400 },
      source: { identifier: containerId, resourceId: null, ancestry: [] },
      evidence: ['sponsored-identifier'],
    }),
    record({
      label: 'Lenovo - Yoga 7i 2-in-1',
      creative_text: 'Lenovo - Yoga 7i 2-in-1',
      bounds: { x: 644, y: 350, width: 76, height: 156 },
      source: { identifier: 'Sponsored-Carousel-Item-TestID-1', resourceId: null, ancestry: [containerId] },
      evidence: ['sponsored-identifier'],
    }),
  ]);

  expect(modules).toHaveLength(1);
  expect(modules[0]?.bounds).toEqual({ x: 0, y: 300, width: 720, height: 400 });
  expect(modules[0]?.creatives).toEqual([
    expect.objectContaining({ text: 'Lenovo - Yoga 7i 2-in-1' }),
  ]);
});
