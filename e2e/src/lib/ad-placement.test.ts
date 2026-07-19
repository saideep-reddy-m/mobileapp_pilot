import { test, expect } from '@playwright/test';
import type { ViewNode } from '@mywright/protocol';
import { captureAdPlacementsFromTree } from './ad-placement.js';

function node(overrides: Partial<ViewNode> & { type: string }): ViewNode {
  return {
    isVisible: true,
    isEnabled: true,
    bounds: { x: 0, y: 0, width: 100, height: 44 },
    children: [],
    ...overrides,
  };
}

test('captures sponsored placements with bounds and analytics expectations', () => {
  const tree: ViewNode[] = [
    node({
      type: 'WebView',
      children: [
        node({ type: 'StaticText', label: 'laptop search results' }),
        node({
          type: 'StaticText',
          label: 'Featured products',
          bounds: { x: 16, y: 622, width: 124, height: 18 },
        }),
        node({
          type: 'StaticText',
          label: 'Sponsored',
          bounds: { x: 335, y: 624, width: 51, height: 13 },
        }),
        node({
          type: 'StaticText',
          label: 'Lenovo - Yoga Slim 7x 14" 2K OLED Touchscreen Laptop',
          bounds: { x: 164, y: 796, width: 124, height: 153 },
        }),
      ],
    }),
  ];

  const placements = captureAdPlacementsFromTree(tree, {
    screen: 'PLP',
    query: 'laptop',
    placementName: 'featured_products',
  });

  expect(placements).toEqual([
    {
      screen: 'PLP',
      query: 'laptop',
      placement_name: 'featured_products',
      label: 'Sponsored',
      bounds: { x: 335, y: 624, width: 51, height: 13 },
      creative_text: 'Featured products Sponsored Lenovo - Yoga Slim 7x 14" 2K OLED Touchscreen Laptop',
      placement_type: 'sponsored_recommendation',
      ad_format: 'sponsored_product_module',
      sponsored_disclosure_present: true,
      placement_group_id: 'plp:featured_products:featured-products-sponsored-lenovo-yoga-slim-7x-14-2k-oled-touchscreen-laptop',
      clickable: true,
      analytics_expected: ['ad_impression', 'ad_click'],
      source: {
        identifier: null,
        resourceId: null,
        ancestry: [],
      },
      evidence: ['sponsored-label'],
    },
  ]);
});

test('classifies sponsored recommendation modules and child products as ads', () => {
  const tree: ViewNode[] = [
    node({
      type: 'android.view.View',
      identifier: 'Sponsored-Layout-Container-TestID',
      bounds: { x: 0, y: 336, width: 720, height: 488 },
      children: [
        node({
          type: 'android.view.View',
          identifier: 'Sponsored-Carousel-Item-TestID-0',
          label: 'Microsoft - Surface Laptop',
          bounds: { x: 320, y: 336, width: 308, height: 424 },
        }),
        node({
          type: 'android.view.View',
          identifier: 'Sponsored-Carousel-Item-TestID-1',
          label: 'Lenovo - Yoga 7i 2-in-1',
          bounds: { x: 644, y: 336, width: 76, height: 424 },
        }),
      ],
    }),
  ];

  const placements = captureAdPlacementsFromTree(tree, {
    screen: 'Home',
    query: '',
    placementName: 'home_sweep_10',
  });

  expect(placements).toHaveLength(3);
  expect(placements.every((placement) => placement.placement_type === 'sponsored_recommendation')).toBe(true);
  expect(placements.every((placement) => placement.ad_format === 'sponsored_product_module')).toBe(true);
  expect(placements.every((placement) => placement.sponsored_disclosure_present)).toBe(true);
  expect(placements.map((placement) => placement.label)).toEqual([
    'Sponsored-Layout-Container-TestID',
    'Microsoft - Surface Laptop',
    'Lenovo - Yoga 7i 2-in-1',
  ]);
});

test('classifies IAB-style mobile display formats from ad dimensions', () => {
  const tree: ViewNode[] = [
    node({
      type: 'android.view.View',
      identifier: 'Generic-Custom-AdBanner-Component-TestID',
      text: 'Save $80 on JBL Tour Pro 3',
      bounds: { x: 0, y: 100, width: 320, height: 50 },
    }),
    node({
      type: 'android.view.View',
      identifier: 'Generic-Custom-AdBanner-Component-TestID',
      text: 'All-in-one machine. Dyson V15 Detect Submarine',
      bounds: { x: 0, y: 200, width: 320, height: 100 },
    }),
    node({
      type: 'android.view.View',
      identifier: 'Generic-Custom-AdBanner-Component-TestID',
      text: 'Save up to $400 on select Copilot+ PCs',
      bounds: { x: 0, y: 400, width: 300, height: 250 },
    }),
  ];

  // scale 1 means these bounds are already in design points.
  const placements = captureAdPlacementsFromTree(tree, {
    screen: 'Home',
    query: '',
    placementName: 'home_sweep_formats',
    viewport: { width: 400, height: 1000, scale: 1 },
  });

  expect(placements.map((placement) => placement.ad_format)).toEqual([
    'marquee_320x50',
    'leaderboard_320x100',
    'panel_300x250',
  ]);
});

test('classifies the same creatives from raw device pixels at any density', () => {
  // The 1.75x emulator reports the 320x50 marquee as 560x88. Before density
  // normalisation this classified as `unknown` and fell through to an
  // aspect-ratio guess, which is what minted phantom slots.
  const tree: ViewNode[] = [
    node({
      type: 'android.view.View',
      identifier: 'Generic-Custom-AdBanner-Component-TestID',
      text: 'Klarna on Apple Pay',
      bounds: { x: 80, y: 336, width: 560, height: 88 },
    }),
  ];

  const placements = captureAdPlacementsFromTree(tree, {
    screen: 'Home',
    query: '',
    placementName: 'home_sweep_density',
    viewport: { width: 720, height: 1280, scale: 1.75 },
  });

  expect(placements[0]?.ad_format).toBe('marquee_320x50');
});

test('refuses to size-classify viewport fragments and unknown density', () => {
  const fragment = node({
    type: 'android.view.View',
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    text: 'Klarna on Apple Pay',
    // Flush against the viewport top: a scroll remnant of the banner above.
    bounds: { x: 80, y: 0, width: 560, height: 52 },
  });

  const cut = captureAdPlacementsFromTree([fragment], {
    screen: 'Home',
    query: '',
    placementName: 'home_sweep_fragment',
    viewport: { width: 720, height: 1280, scale: 1.75 },
  });
  expect(cut[0]?.ad_format).toBe('unclassified');

  // No viewport at all: pixels cannot be compared to design points, so the
  // honest answer is that the format was not measured.
  const noDensity = captureAdPlacementsFromTree([fragment], {
    screen: 'Home',
    query: '',
    placementName: 'home_sweep_no_density',
  });
  expect(noDensity[0]?.ad_format).toBe('unclassified');
});

test('preserves source identifiers, ancestry, and detection evidence', () => {
  const tree: ViewNode[] = [
    node({
      type: 'android.view.View',
      identifier: 'HomeRoot-TestID',
      children: [
        node({
          type: 'android.view.View',
          identifier: 'Generic-Custom-AdBanner-Component-TestID',
          resourceId: 'com.bestbuy.android:id/home_ad',
          text: 'Save $80 on JBL Tour Pro 3',
          bounds: { x: 0, y: 100, width: 320, height: 50 },
        }),
      ],
    }),
  ];

  const placements = captureAdPlacementsFromTree(tree, {
    screen: 'Home',
    query: '',
    placementName: 'home_sweep_0',
  });

  expect(placements).toHaveLength(1);
  expect(placements[0]).toMatchObject({
    source: {
      identifier: 'Generic-Custom-AdBanner-Component-TestID',
      resourceId: 'com.bestbuy.android:id/home_ad',
      ancestry: ['HomeRoot-TestID'],
    },
    evidence: ['ad-identifier'],
  });
});

test('preserves a shared sponsored ancestor for carousel child records', () => {
  const tree: ViewNode[] = [
    node({
      type: 'android.view.View',
      identifier: 'Sponsored-Layout-Container-TestID',
      children: [
        node({
          type: 'android.view.View',
          identifier: 'Sponsored-Carousel-Item-TestID-0',
          label: 'Microsoft - Surface Laptop',
        }),
        node({
          type: 'android.view.View',
          identifier: 'Sponsored-Carousel-Item-TestID-1',
          label: 'Lenovo - Yoga 7i 2-in-1',
        }),
      ],
    }),
  ];

  const placements = captureAdPlacementsFromTree(tree, {
    screen: 'Home',
    query: '',
    placementName: 'home_sweep_10',
  });

  const childRecords = placements.filter((placement) =>
    placement.label.includes('Microsoft') || placement.label.includes('Lenovo'));
  expect(childRecords).toHaveLength(2);
  expect(childRecords.every((placement) =>
    placement.source.ancestry.includes('Sponsored-Layout-Container-TestID'))).toBe(true);
  expect(childRecords.every((placement) =>
    placement.evidence.includes('sponsored-identifier'))).toBe(true);
});

test('ignores non-ad text that merely contains best buy marketing copy', () => {
  const tree: ViewNode[] = [
    node({
      type: 'WebView',
      children: [
        node({ type: 'StaticText', label: 'Best Buy App' }),
        node({ type: 'StaticText', label: "Don't miss out on the latest deals" }),
      ],
    }),
  ];

  const placements = captureAdPlacementsFromTree(tree, {
    screen: 'PLP',
    query: 'laptop',
    placementName: 'featured_products',
  });

  expect(placements).toEqual([]);
});
