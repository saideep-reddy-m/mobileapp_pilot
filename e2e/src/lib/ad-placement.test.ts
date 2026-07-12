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
      clickable: true,
      analytics_expected: ['ad_impression', 'ad_click'],
    },
  ]);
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
