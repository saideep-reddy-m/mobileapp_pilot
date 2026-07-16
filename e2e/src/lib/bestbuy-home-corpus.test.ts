import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import type { ScreenSize, ViewNode } from '@mywright/protocol';
import { HOME_SLOT_CATALOG } from './bestbuy-home-slot-catalog.js';
import { sweepPage, type SweepScreen } from './page-sweep.js';

interface FixtureNode {
  identifier?: string;
  label?: string;
  bounds: { x: number; y: number; width: number; height: number };
  children?: FixtureNode[];
}

interface TopologyFixture {
  source: string;
  expected: {
    rawRecordCount: number;
    placementCount: number;
    creativeCount: number;
    formats: string[];
    slotFormats: string[];
  };
  viewports: Array<{
    sweepIndex: number;
    nodes: FixtureNode[];
  }>;
}

class FixtureScreen implements SweepScreen {
  #index = 0;

  constructor(private readonly trees: ViewNode[][]) {}

  async viewTree(): Promise<ViewNode[]> {
    const tree = this.trees[Math.min(this.#index, this.trees.length - 1)]!;
    this.#index += 1;
    return tree;
  }

  async screenshot(): Promise<Buffer> {
    return Buffer.from('synthetic-png');
  }

  async swipe(): Promise<void> {}
}

class FixtureTestInfo {
  async attach(): Promise<void> {}
}

const screenSize: ScreenSize = { width: 720, height: 1280, scale: 1 };

test('groups the labeled Best Buy Home synthetic topology into expected modules', async () => {
  const fixturePath = new URL('../../fixtures/bestbuy/home-placement-topology-v1.synthetic.json', import.meta.url);
  const fixture = JSON.parse(await readFile(fixturePath, 'utf8')) as TopologyFixture;
  const specifiedViewports = new Map(fixture.viewports.map((viewport) => [viewport.sweepIndex, viewport.nodes]));
  const trees = Array.from({ length: 13 }, (_, sweepIndex) => {
    const nodes = specifiedViewports.get(sweepIndex);
    if (nodes) return nodes.map(hydrateNode);
    if (sweepIndex === 12) return [hydrateNode({
      identifier: 'BestBuy-Page-Footer-TestID',
      label: 'Best Buy footer',
      bounds: { x: 0, y: 900, width: 720, height: 80 },
    })];
    return [hydrateNode({
      identifier: `organic-row-${sweepIndex}`,
      label: `Organic row ${sweepIndex}`,
      bounds: { x: 20, y: 400, width: 680, height: 80 },
    })];
  });

  const result = await sweepPage({
    screen: new FixtureScreen(trees),
    screenSize: async () => screenSize,
    pageName: 'Home',
    slotCatalog: HOME_SLOT_CATALOG,
    footerSentinels: ['BestBuy-Page-Footer-TestID'],
    maxSweeps: 13,
    settleMs: 0,
    treeRetryDelayMs: 0,
  }, new FixtureTestInfo());

  expect(fixture.source).toBe('synthetic-from-2026-07-14-observation');
  expect(result.rawPlacementRecordCount).toBe(fixture.expected.rawRecordCount);
  expect(result.placements).toHaveLength(fixture.expected.placementCount);
  expect(result.creativeCount).toBe(fixture.expected.creativeCount);
  expect(result.placements.map((placement) => placement.format)).toEqual(fixture.expected.formats);
  expect(result.slots).toHaveLength(5);
  expect(result.slots.map((slot) => slot.template)).toEqual(fixture.expected.slotFormats);
});

function hydrateNode(input: FixtureNode): ViewNode {
  return {
    type: 'android.view.View',
    identifier: input.identifier,
    label: input.label,
    isVisible: true,
    isEnabled: true,
    bounds: input.bounds,
    children: (input.children ?? []).map(hydrateNode),
  };
}
