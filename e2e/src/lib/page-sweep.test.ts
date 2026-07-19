import { test, expect } from '@playwright/test';
import type { ScreenSize, ViewNode } from '@mywright/protocol';
import sharp from 'sharp';
import { HOME_SLOT_CATALOG } from './bestbuy-home-slot-catalog.js';
import { sweepPage, type SweepScreen } from './page-sweep.js';

function node(overrides: Partial<ViewNode> & { type?: string } = {}): ViewNode {
  return {
    type: 'android.view.View',
    isVisible: true,
    isEnabled: true,
    bounds: { x: 0, y: 0, width: 100, height: 44 },
    children: [],
    ...overrides,
  };
}

function adNode(label: string, y: number, overrides: Partial<ViewNode> = {}): ViewNode {
  return node({
    type: 'android.widget.Button',
    label,
    identifier: `Generic-Custom-AdBanner-${label.replace(/\s+/g, '-')}`,
    bounds: { x: 20, y, width: 300, height: 120 },
    ...overrides,
  });
}

function footerNode(): ViewNode {
  return node({
    identifier: 'Unified-Footer-Link-TestID',
    text: 'Best Buy footer',
    bounds: { x: 0, y: 900, width: 720, height: 80 },
  });
}

class FakeScreen implements SweepScreen {
  readonly swipes: Array<{ direction: 'up'; distance?: number; startX?: number; startY?: number }> = [];
  readonly screenshotCalls: string[] = [];
  viewTreeCalls = 0;
  #readIndex = 0;

  constructor(
    private readonly trees: Array<ViewNode[] | Error>,
    private readonly screenshotBuffer: Buffer = Buffer.from('png'),
  ) {}

  async viewTree(): Promise<ViewNode[]> {
    this.viewTreeCalls += 1;
    const tree = this.trees[Math.min(this.#readIndex, this.trees.length - 1)]!;
    this.#readIndex += 1;
    if (tree instanceof Error) throw tree;
    return tree;
  }

  async screenshot(): Promise<Buffer> {
    this.screenshotCalls.push('screen');
    return this.screenshotBuffer;
  }

  async swipe(direction: 'up', opts?: { distance?: number; startX?: number; startY?: number }): Promise<void> {
    this.swipes.push({ direction, ...opts });
  }
}

class FakeTestInfo {
  readonly attachments: Array<{ name: string; body?: Buffer | string; contentType?: string }> = [];

  async attach(name: string, attachment: { body?: Buffer | string; contentType?: string }): Promise<void> {
    this.attachments.push({ name, body: attachment.body, contentType: attachment.contentType });
  }
}

const screenSize: ScreenSize = { width: 720, height: 1280, scale: 1 };

test('sweepPage captures through a footer sentinel and uses viewport-sized overlap swipes', async () => {
  const screen = new FakeScreen([
    [node({ identifier: 'hero', text: 'hero', bounds: { x: 0, y: 100, width: 720, height: 300 } })],
    [adNode('Sponsored', 420)],
    [footerNode()],
  ]);
  const testInfo = new FakeTestInfo();

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, testInfo);

  expect(result.endReason).toBe('footer-sentinel');
  expect(result.sweepsPerformed).toBe(3);
  expect(result.placements).toHaveLength(1);
  expect(result.firstTree).toEqual([
    node({ identifier: 'hero', text: 'hero', bounds: { x: 0, y: 100, width: 720, height: 300 } }),
  ]);
  expect(result.finalTree).toEqual([footerNode()]);
  expect(result.viewportsWithAds).toEqual([1]);
  expect(screen.swipes).toEqual([
    { direction: 'up', distance: 1024, startX: 360, startY: 1088 },
    { direction: 'up', distance: 1024, startX: 360, startY: 1088 },
  ]);
  expect(testInfo.attachments.map((attachment) => attachment.name)).toEqual([
    'home-first-tree.json',
    'home-sweep0-screenshot',
    'home-sweep1-screenshot',
    'home-checkpoint-sweep1.json',
    'home-sweep2-screenshot',
    'home-checkpoint-sweep2.json',
    'home-final-tree.json',
    'home-raw-placement-records.json',
    'home-placements.json',
  ]);
  expect(JSON.parse(String(testInfo.attachments[0]?.body))).toEqual(result.firstTree);
  expect(JSON.parse(String(testInfo.attachments[6]?.body))).toEqual(result.finalTree);
  expect(result.rawPlacementRecords).toHaveLength(1);
  expect(result.rawPlacementRecords[0]?.sweepIndex).toBe(1);
});

test('sweepPage sizes swipes from the scrollable content viewport', async () => {
  const screen = new FakeScreen([
    [node({ identifier: 'content', bounds: { x: 0, y: 500, width: 720, height: 100 } })],
    [footerNode()],
  ]);

  await sweepPage({
    screen,
    screenSize: async () => screenSize,
    contentViewport: { topFraction: 0.26, bottomFraction: 0.885 },
    pageName: 'Home',
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(screen.swipes[0]?.distance).toBe(640);
});

test('sweepPage attaches paired evidence for every accepted calibration viewport', async () => {
  const testInfo = new FakeTestInfo();
  const result = await sweepPage({
    screen: new FakeScreen([
      [node({ identifier: 'content-0', text: 'First viewport' })],
      [node({ identifier: 'content-1', text: 'Second viewport' })],
      [footerNode()],
    ]),
    screenSize: async () => screenSize,
    pageName: 'Home',
    footerSentinels: ['Unified-Footer'],
    attachEvery: true,
    attachEveryTree: true,
    settleMs: 0,
  }, testInfo);

  expect(result.sweepsPerformed).toBe(3);
  expect(result.acceptedSweepIndexes).toEqual([0, 1, 2]);
  expect(testInfo.attachments.map((attachment) => attachment.name)).toEqual(
    expect.arrayContaining([
      'home-sweep0-tree.json',
      'home-sweep0-screenshot',
      'home-sweep1-tree.json',
      'home-sweep1-screenshot',
      'home-sweep2-tree.json',
      'home-sweep2-screenshot',
    ]),
  );
});

test('sweepPage waits for two stable fingerprints and ignores system UI clock churn', async () => {
  const content = node({ identifier: 'content-card', text: 'Same content', bounds: { x: 0, y: 200, width: 300, height: 80 } });
  const withClock = (clock: string) => [
    node({ identifier: 'com.android.systemui:id/clock', text: clock, bounds: { x: 10, y: 10, width: 60, height: 20 } }),
    content,
  ];
  const screen = new FakeScreen([
    withClock('7:40'),
    withClock('7:41'),
    withClock('7:42'),
  ]);

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.endReason).toBe('stable-tree');
  expect(result.sweepsPerformed).toBe(3);
  expect(screen.swipes).toHaveLength(2);
});

test('sweepPage stops after two swipes make no scroll progress despite carousel churn', async () => {
  const stuckViewport = (carouselText: string) => [
    node({
      identifier: 'content-anchor',
      text: 'Page content',
      bounds: { x: 20, y: 700, width: 680, height: 100 },
    }),
    node({
      identifier: 'rotating-carousel',
      text: carouselText,
      bounds: { x: 20, y: 400, width: 680, height: 200 },
    }),
  ];
  const screen = new FakeScreen([
    stuckViewport('Creative A'),
    stuckViewport('Creative B'),
    stuckViewport('Creative C'),
  ]);

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.endReason).toBe('no-scroll-progress');
  expect(result.sweepsPerformed).toBe(3);
  expect(screen.swipes).toHaveLength(2);
});

test('sweepPage replay mode consumes every recorded viewport despite live stop signals', async () => {
  const recorded = () => [
    node({
      identifier: 'stationary-anchor',
      text: 'Recorded frame',
      bounds: { x: 20, y: 700, width: 680, height: 100 },
    }),
  ];
  const screen = new FakeScreen([recorded(), recorded(), recorded(), recorded()]);

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    maxSweeps: 4,
    replayMode: true,
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.sweepsPerformed).toBe(4);
  expect(result.endReason).toBe('max-sweeps');
  expect(screen.swipes).toHaveLength(3);
});

test('sweepPage does not treat a repeated loading skeleton as a stable page end', async () => {
  const loadingTree = [node({
    identifier: 'single-action-full-width-skeleton',
    bounds: { x: 0, y: 336, width: 720, height: 500 },
  })];
  const screen = new FakeScreen([
    loadingTree,
    loadingTree,
    loadingTree,
    [footerNode()],
  ]);

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    footerSentinels: ['Unified-Footer'],
    loadingRetries: 5,
    settleMs: 0,
    treeRetryDelayMs: 0,
  }, new FakeTestInfo());

  expect(result.endReason).toBe('footer-sentinel');
  expect(result.sweepsPerformed).toBe(1);
  expect(result.retryCounts.loading).toBe(3);
});

test('sweepPage reports max-sweeps when no footer or stable tree appears', async () => {
  const screen = new FakeScreen([
    [node({ identifier: 'row-0', text: 'row 0', bounds: { x: 0, y: 100, width: 100, height: 50 } })],
    [node({ identifier: 'row-1', text: 'row 1', bounds: { x: 0, y: 100, width: 100, height: 50 } })],
    [node({ identifier: 'row-2', text: 'row 2', bounds: { x: 0, y: 100, width: 100, height: 50 } })],
  ]);

  const testInfo = new FakeTestInfo();
  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'PLP',
    maxSweeps: 3,
    settleMs: 0,
  }, testInfo);

  expect(result.endReason).toBe('max-sweeps');
  expect(result.sweepsPerformed).toBe(3);
  expect(testInfo.attachments.map((attachment) => attachment.name)).toContain('plp-checkpoint-sweep2.json');
});

test('sweepPage dedupes overlapping placements but preserves duplicate ads in the same viewport', async () => {
  const firstAd = adNode('Sponsored', 300, { text: 'Klarna creative' });
  const sameAdLower = adNode('Sponsored', 120, { text: 'Klarna creative' });
  const duplicateSameViewport = adNode('Sponsored', 520, { text: 'Klarna creative' });
  const screen = new FakeScreen([
    [firstAd],
    [sameAdLower, duplicateSameViewport],
    [footerNode()],
  ]);

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.placements).toHaveLength(2);
  expect(result.placements.map((placement) => placement.firstSweepIndex)).toEqual([0, 1]);
  expect(result.placements.map((placement) => placement.lastSweepIndex)).toEqual([1, 1]);
  expect(result.rawPlacementRecordCount).toBe(3);
  expect(result.creativeCount).toBe(2);
});

test('sweepPage merges a text-less display placement across adjacent sweeps', async () => {
  const banner = (y: number) => node({
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    bounds: { x: 20, y, width: 680, height: 120 },
  });
  const screen = new FakeScreen([
    [banner(900)],
    [banner(300)],
    [footerNode()],
  ]);

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.placements).toHaveLength(1);
  expect(result.placements[0]).toMatchObject({
    firstSweepIndex: 0,
    lastSweepIndex: 1,
    creatives: [],
  });
  expect(result.placements[0]?.observations).toHaveLength(2);
});

test('sweepPage preserves placement continuity across one missing sweep', async () => {
  const banner = (y: number) => node({
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    bounds: { x: 20, y, width: 680, height: 120 },
  });
  const screen = new FakeScreen([
    [banner(900)],
    [node({ identifier: 'organic-card', text: 'Organic content' })],
    [banner(300)],
    [footerNode()],
  ]);

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.placements).toHaveLength(1);
  expect(result.placements[0]).toMatchObject({
    firstSweepIndex: 0,
    lastSweepIndex: 2,
  });
  expect(result.placements[0]?.observations).toHaveLength(2);
});

test('sweepPage keeps text-less placements separate within one viewport', async () => {
  const banner = (y: number) => node({
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    bounds: { x: 20, y, width: 680, height: 120 },
  });
  const screen = new FakeScreen([
    [banner(300), banner(700)],
    [footerNode()],
  ]);

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.placements).toHaveLength(2);
  expect(result.placements.map((placement) => placement.firstSweepIndex)).toEqual([0, 0]);
});

test('sweepPage prefers scroll progress when matching ambiguous same-selector placements', async () => {
  const banner = (y: number) => node({
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    bounds: { x: 20, y, width: 300, height: 250 },
  });
  const screen = new FakeScreen([
    [banner(100), banner(500)],
    [banner(100)],
    [footerNode()],
  ]);

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.placements).toHaveLength(2);
  expect(result.placements.map((placement) => placement.lastSweepIndex)).toEqual([0, 1]);
});

test('sweepPage returns and attaches creative-independent slot tracks', async () => {
  const marquee = node({
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    bounds: { x: 80, y: 336, width: 560, height: 88 },
  });
  const testInfo = new FakeTestInfo();

  const result = await sweepPage({
    screen: new FakeScreen([[marquee], [footerNode()]]),
    screenSize: async () => ({ ...screenSize, scale: 1.75 }),
    pageName: 'Home',
    slotCatalog: HOME_SLOT_CATALOG,
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, testInfo);

  expect(result.slotObservations).toHaveLength(1);
  expect(result.slotObservations[0]).toMatchObject({
    logicalName: 'marquee',
    template: 'marquee_320x50',
    structuralIdentifier: 'Generic-Custom-AdBanner-Component-TestID',
    classification: 'measured',
    fragment: false,
    horizontalBand: 5,
  });
  expect(result.slots.map((slot) => slot.slotId)).toEqual([
    'home:generic-custom-adbanner-component-testid:band-5:1',
  ]);
  expect(testInfo.attachments.map((attachment) => attachment.name)).toContain(
    'home-slot-observations.json',
  );
  expect(testInfo.attachments.map((attachment) => attachment.name)).toContain('home-slots.json');
});

test('sweepPage assigns explicit indexed identity from a wildcard catalog selector', async () => {
  const indexedCatalog = [{
    ...HOME_SLOT_CATALOG[0]!,
    page: 'plp',
    logicalName: 'sponsored-product',
    referenceInstance: 1,
    structuralSelectors: ['PromoPLPProductListItem-TestID-*'],
  }] as const;
  const first = node({
    identifier: 'PromoPLPProductListItem-TestID-0',
    bounds: { x: 20, y: 700, width: 680, height: 100 },
  });
  const second = node({
    identifier: 'PromoPLPProductListItem-TestID-1',
    bounds: { x: 20, y: 900, width: 680, height: 100 },
  });

  const result = await sweepPage({
    screen: new FakeScreen([[first, second], [footerNode()]]),
    screenSize: async () => screenSize,
    pageName: 'PLP',
    slotCatalog: indexedCatalog,
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.slotObservations.map((item) => ({
    structuralIdentifier: item.structuralIdentifier,
    identityTier: (item as typeof item & { identityTier?: string }).identityTier,
    identityKey: (item as typeof item & { identityKey?: string }).identityKey,
  }))).toEqual([
    {
      structuralIdentifier: 'PromoPLPProductListItem-TestID-0',
      identityTier: 'indexed',
      identityKey: 'PromoPLPProductListItem-TestID-0',
    },
    {
      structuralIdentifier: 'PromoPLPProductListItem-TestID-1',
      identityTier: 'indexed',
      identityKey: 'PromoPLPProductListItem-TestID-1',
    },
  ]);
});

test('sweepPage assigns named identity to a singleton catalog slot', async () => {
  const namedCatalog = [{
    ...HOME_SLOT_CATALOG[4]!,
    page: 'pdp',
    logicalName: 'sponsored-trench',
    structuralSelectors: ['Sponsored-PDP-Trench-TestID'],
    identityStrategy: 'named',
  }] as const;
  const namedSlot = (y: number) => node({
    identifier: 'Sponsored-PDP-Trench-TestID',
    bounds: { x: 0, y, width: 720, height: 300 },
  });

  const result = await sweepPage({
    screen: new FakeScreen([
      [namedSlot(900)],
      [node({ identifier: 'organic-gap-1' })],
      [node({ identifier: 'organic-gap-2' })],
      [namedSlot(400)],
      [footerNode()],
    ]),
    screenSize: async () => screenSize,
    pageName: 'PDP',
    slotCatalog: namedCatalog,
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.slots).toHaveLength(1);
  expect(result.slots[0]).toMatchObject({
    slotId: 'pdp:named:Sponsored-PDP-Trench-TestID',
    identityTier: 'named',
    identityKey: 'Sponsored-PDP-Trench-TestID',
    firstSweepIndex: 0,
    lastSweepIndex: 3,
  });
});

test('sweepPage classifies display slots from density-normalized dimensions', async () => {
  const marquee = node({
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    bounds: { x: 80, y: 336, width: 560, height: 88 },
  });

  const result = await sweepPage({
    screen: new FakeScreen([[marquee], [footerNode()]]),
    screenSize: async () => ({ width: 720, height: 1280, scale: 2 }),
    pageName: 'Home',
    slotCatalog: HOME_SLOT_CATALOG,
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.slotObservations[0]).toMatchObject({
    logicalName: 'marquee',
    template: 'marquee_320x50',
    classification: 'measured',
    fragment: false,
  });
});

test('sweepPage can override an incorrect driver density for slot measurement', async () => {
  const marquee = node({
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    bounds: { x: 80, y: 336, width: 560, height: 88 },
  });

  const result = await sweepPage({
    screen: new FakeScreen([[marquee], [footerNode()]]),
    screenSize: async () => ({ width: 720, height: 1280, scale: 1 }),
    slotMeasurementScale: 2,
    contentViewport: { topFraction: 0.26, bottomFraction: 0.885 },
    pageName: 'Home',
    slotCatalog: HOME_SLOT_CATALOG,
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.slotObservations[0]).toMatchObject({
    logicalName: 'marquee',
    template: 'marquee_320x50',
    classification: 'measured',
  });
});

test('sweepPage does not force a concrete template from aspect ratio alone', async () => {
  const ratioOnlyBanner = node({
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    bounds: { x: 40, y: 336, width: 640, height: 100 },
  });

  const result = await sweepPage({
    screen: new FakeScreen([[ratioOnlyBanner], [footerNode()]]),
    screenSize: async () => screenSize,
    pageName: 'Home',
    slotCatalog: HOME_SLOT_CATALOG,
    contentViewport: { topFraction: 0.26, bottomFraction: 0.885 },
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.slotObservations[0]).toMatchObject({
    logicalName: 'unclassified',
    template: 'unknown',
    classification: 'unclassified',
    fragment: false,
  });
});

test('sweepPage marks viewport-edge observations as unclassified fragments', async () => {
  const fragment = node({
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    bounds: { x: 80, y: 0, width: 560, height: 88 },
  });

  const result = await sweepPage({
    screen: new FakeScreen([[fragment], [footerNode()]]),
    screenSize: async () => ({ width: 720, height: 1280, scale: 1.75 }),
    pageName: 'Home',
    slotCatalog: HOME_SLOT_CATALOG,
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.slotObservations[0]).toMatchObject({
    logicalName: 'unclassified',
    template: 'unknown',
    classification: 'unclassified',
    fragment: true,
    horizontalBand: 5,
  });
});

test('sweepPage marks post-scroll records clipped by the app content band as fragments', async () => {
  const topFragment = node({
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    bounds: { x: 80, y: 320, width: 560, height: 78 },
  });
  const bottomFragment = node({
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    bounds: { x: 80, y: 1034, width: 560, height: 100 },
  });

  const result = await sweepPage({
    screen: new FakeScreen([
      [node({ identifier: 'first-content', bounds: { x: 0, y: 500, width: 720, height: 100 } })],
      [topFragment, bottomFragment],
      [footerNode()],
    ]),
    screenSize: async () => ({ width: 720, height: 1280, scale: 1 }),
    slotMeasurementScale: 2,
    pageName: 'Home',
    slotCatalog: HOME_SLOT_CATALOG,
    contentViewport: { topFraction: 0.26, bottomFraction: 0.885 },
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.slotObservations).toHaveLength(2);
  expect(result.slotObservations.map((observation) => observation.fragment)).toEqual([true, true]);
  expect(result.slotObservations.map((observation) => observation.classification)).toEqual([
    'unclassified',
    'unclassified',
  ]);
});

test('sweepPage resolves the content viewport from live fixed chrome boundaries', async () => {
  const topChrome = node({
    identifier: 'Utility-Nav-Background-View-TestID',
    bounds: { x: 0, y: 385, width: 1080, height: 112 },
  });
  const bottomChrome = node({
    identifier: 'bottomTabItem-Home',
    bounds: { x: 0, y: 2209, width: 180, height: 128 },
  });
  const leaderboard = node({
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    bounds: { x: 105, y: 503, width: 870, height: 304 },
  });

  const result = await sweepPage({
    screen: new FakeScreen([
      [topChrome, bottomChrome, node({ identifier: 'first-content' })],
      [topChrome, bottomChrome, leaderboard],
      [footerNode()],
    ]),
    screenSize: async () => ({ width: 1080, height: 2400, scale: 1 }),
    slotMeasurementScale: 2.625,
    pageName: 'Home',
    slotCatalog: HOME_SLOT_CATALOG,
    contentViewport: {
      topFraction: 0.26,
      bottomFraction: 0.885,
      topBoundaryIdentifiers: ['Utility-Nav-Background-View-TestID'],
      bottomBoundaryIdentifiers: ['bottomTabItem-Home'],
    },
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.slotObservations).toEqual([
    expect.objectContaining({
      fragment: false,
      logicalName: 'leaderboard',
      template: 'leaderboard_320x100',
      classification: 'measured',
    }),
  ]);
});

test('sweepPage classifies responsive Pixel panel and leaderboard dimensions', async () => {
  const panel = node({
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    bounds: { x: 105, y: 700, width: 870, height: 757 },
  });
  const leaderboard = node({
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    bounds: { x: 105, y: 1700, width: 870, height: 304 },
  });

  const result = await sweepPage({
    screen: new FakeScreen([[panel, leaderboard], [footerNode()]]),
    screenSize: async () => ({ width: 1080, height: 2400, scale: 1 }),
    slotMeasurementScale: 2.625,
    pageName: 'Home',
    slotCatalog: HOME_SLOT_CATALOG,
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.slotObservations.map(({ logicalName, template, classification }) => ({
    logicalName,
    template,
    classification,
  }))).toEqual([
    { logicalName: 'panel', template: 'panel_300x250', classification: 'measured' },
    { logicalName: 'leaderboard', template: 'leaderboard_320x100', classification: 'measured' },
  ]);
});

test('sweepPage recognizes the live sponsored product-grid structure as a slot', async () => {
  const sponsoredGrid = node({
    identifier: 'sponsored-grid-header-container',
    bounds: { x: 0, y: 790, width: 720, height: 152 },
    children: [
      node({
        identifier: 'sponsored-grid-header',
        text: 'Featured products',
        bounds: { x: 32, y: 822, width: 353, height: 48 },
      }),
      node({
        identifier: 'sponsored-grid-sub-header',
        text: 'Sponsored',
        bounds: { x: 32, y: 874, width: 353, height: 36 },
      }),
    ],
  });

  const result = await sweepPage({
    screen: new FakeScreen([[sponsoredGrid], [footerNode()]]),
    screenSize: async () => screenSize,
    pageName: 'Home',
    slotCatalog: HOME_SLOT_CATALOG,
    contentViewport: { topFraction: 0.26, bottomFraction: 0.885 },
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.slotObservations).toEqual([
    expect.objectContaining({
      logicalName: 'sponsored-products',
      template: 'sponsored_product_module',
      structuralIdentifier: 'sponsored-grid-header-container',
      classification: 'structural',
      disclosurePresent: true,
    }),
  ]);
});

test('sweepPage never classifies a clipped sponsored module', async () => {
  const sponsoredLayout = node({
    identifier: 'Sponsored-Layout-Container-TestID',
    bounds: { x: 0, y: 762, width: 720, height: 372 },
  });

  const result = await sweepPage({
    screen: new FakeScreen([[sponsoredLayout], [footerNode()]]),
    screenSize: async () => screenSize,
    pageName: 'Home',
    slotCatalog: HOME_SLOT_CATALOG,
    contentViewport: { topFraction: 0.26, bottomFraction: 0.885 },
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.slotObservations[0]).toMatchObject({
    logicalName: 'unclassified',
    template: 'unknown',
    classification: 'unclassified',
    fragment: true,
  });
  expect(result.slots).toEqual([]);
});

test('sweepPage evaluates and attaches the best visible slot crop', async () => {
  const pixels = Buffer.alloc(screenSize.width * screenSize.height * 3);
  for (let index = 0; index < pixels.length; index += 3) {
    const value = index % 6 === 0 ? 0 : 255;
    pixels[index] = value;
    pixels[index + 1] = 255 - value;
    pixels[index + 2] = value;
  }
  const screenshot = await sharp(pixels, {
    raw: { width: screenSize.width, height: screenSize.height, channels: 3 },
  }).png().toBuffer();
  const marquee = node({
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    bounds: { x: 80, y: 336, width: 560, height: 88 },
  });
  const testInfo = new FakeTestInfo();

  const result = await sweepPage({
    screen: new FakeScreen([[marquee], [footerNode()]], screenshot),
    screenSize: async () => ({ ...screenSize, scale: 1.75 }),
    pageName: 'Home',
    slotCatalog: HOME_SLOT_CATALOG,
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, testInfo);

  expect(result.slots[0]).toMatchObject({ health: 'rendered', healthReasons: [] });
  expect(result.slots[0]?.observations[0]?.evidence).toContain(
    'home-slot-home-generic-custom-adbanner-component-testid-band-5-1-sweep0-crop.png',
  );
  expect(testInfo.attachments.map((attachment) => attachment.name)).toContain(
    'home-slot-home-generic-custom-adbanner-component-testid-band-5-1-sweep0-crop.png',
  );
});

test('sweepPage reports a solid slot crop as blank', async () => {
  const screenshot = await sharp({
    create: {
      width: screenSize.width,
      height: screenSize.height,
      channels: 3,
      background: '#ffffff',
    },
  }).png().toBuffer();
  const marquee = node({
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    bounds: { x: 80, y: 336, width: 560, height: 88 },
  });

  const result = await sweepPage({
    screen: new FakeScreen([[marquee], [footerNode()]], screenshot),
    screenSize: async () => ({ ...screenSize, scale: 1.75 }),
    pageName: 'Home',
    slotCatalog: HOME_SLOT_CATALOG,
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.slots[0]).toMatchObject({
    health: 'blank',
    healthReasons: ['slot crop has insufficient pixel variation'],
  });
});

test('sweepPage merges a partially visible panel with its full adjacent-sweep observation', async () => {
  const panel = (y: number) => adNode('Instacart groceries', y, {
    identifier: 'Generic-Custom-AdBanner-Component-TestID',
    bounds: { x: 10, y, width: 300, height: 250 },
  });
  const screen = new FakeScreen([
    [panel(1100)],
    [panel(400)],
    [footerNode()],
  ]);

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.placements).toHaveLength(1);
  expect(result.placements[0]).toMatchObject({
    firstSweepIndex: 0,
    lastSweepIndex: 1,
  });
  expect(result.placements[0]?.observations).toHaveLength(2);
  expect(result.placements[0]?.observations[0]?.visibleFraction).toBeLessThan(1);
  expect(result.placements[0]?.observations[1]?.visibleFraction).toBe(1);
});

test('sweepPage retains creatives revealed by a sponsored carousel on the next sweep', async () => {
  const sponsoredModule = (creative: string, index: number, y: number) => node({
    identifier: 'Sponsored-Layout-Container-TestID',
    bounds: { x: 0, y, width: 720, height: 400 },
    children: [node({
      identifier: `Sponsored-Carousel-Item-TestID-${index}`,
      label: creative,
      bounds: { x: 20, y: y + 50, width: 304, height: 156 },
    })],
  });
  const screen = new FakeScreen([
    [sponsoredModule('Microsoft - Surface Laptop', 0, 500)],
    [sponsoredModule('Lenovo - Yoga 7i 2-in-1', 1, 250)],
    [footerNode()],
  ]);

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.placements).toHaveLength(1);
  expect(result.placements[0]?.creatives.map((creative) => creative.text)).toEqual([
    'Microsoft - Surface Laptop',
    'Lenovo - Yoga 7i 2-in-1',
  ]);
  expect(result.creativeCount).toBe(2);
});

test('sweepPage keeps identical creatives under different structural anchors separate', async () => {
  const anchoredBanner = (anchor: string) => node({
    identifier: anchor,
    children: [adNode('Same creative', 500, {
      identifier: 'Generic-Custom-AdBanner-Component-TestID',
    })],
  });
  const screen = new FakeScreen([
    [anchoredBanner('section-a')],
    [node({ identifier: 'organic-row', text: 'Organic content' })],
    [anchoredBanner('section-b')],
    [footerNode()],
  ]);

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    footerSentinels: ['Unified-Footer'],
    settleMs: 0,
  }, new FakeTestInfo());

  expect(result.placements).toHaveLength(2);
  expect(result.placements.map((placement) => placement.firstSweepIndex)).toEqual([0, 2]);
});

test('sweepPage retries thrown tree reads and recovers on the third attempt', async () => {
  const screen = new FakeScreen([
    new Error('mobilecli attempt 1 failed'),
    new Error('mobilecli attempt 2 failed'),
    [footerNode()],
  ]);

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    footerSentinels: ['Unified-Footer'],
    treeReadRetries: 3,
    treeRetryDelayMs: 0,
  }, new FakeTestInfo());

  expect(result.endReason).toBe('footer-sentinel');
  expect(result.sweepsPerformed).toBe(1);
  expect(result.retryCounts.treeRead).toBe(2);
  expect(result.errors).toEqual(['mobilecli attempt 1 failed', 'mobilecli attempt 2 failed']);
  expect(result.lastSuccessfulSweep).toBe(0);
  expect(screen.viewTreeCalls).toBe(3);
});

test('sweepPage retries empty and loading trees until content is usable', async () => {
  const loadingTree = [node({ identifier: 'home-loading-skeleton' })];
  const screen = new FakeScreen([
    [],
    loadingTree,
    [footerNode()],
  ]);

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    footerSentinels: ['Unified-Footer'],
    treeReadRetries: 3,
    loadingRetries: 3,
    treeRetryDelayMs: 0,
  }, new FakeTestInfo());

  expect(result.endReason).toBe('footer-sentinel');
  expect(result.retryCounts).toEqual({ treeRead: 1, loading: 1 });
  expect(result.sweepsPerformed).toBe(1);
});

test('sweepPage returns tree-unavailable only after two consecutive read outages', async () => {
  // The fake repeats its last entry, so every window of reads fails: the
  // first outage is skipped (one transient a11y hiccup must not abandon the
  // rest of the page), the second consecutive one ends the sweep.
  const screen = new FakeScreen([
    new Error('dump failed 1'),
    new Error('dump failed 2'),
    new Error('dump failed 3'),
  ]);
  const testInfo = new FakeTestInfo();

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    treeReadRetries: 3,
    treeRetryDelayMs: 0,
  }, testInfo);

  expect(result.endReason).toBe('tree-unavailable');
  expect(result.sweepsPerformed).toBe(0);
  expect(result.lastSuccessfulSweep).toBe(-1);
  expect(result.retryCounts.treeRead).toBe(4);
  expect(testInfo.attachments.map((attachment) => attachment.name)).toContain('home-checkpoint-sweep1.json');
});

test('sweepPage survives one transient read outage and keeps sweeping', async () => {
  const screen = new FakeScreen([
    new Error('dump failed 1'),
    new Error('dump failed 2'),
    new Error('dump failed 3'),
    [footerNode()],
  ]);

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    footerSentinels: ['Unified-Footer'],
    treeReadRetries: 3,
    treeRetryDelayMs: 0,
  }, new FakeTestInfo());

  expect(result.endReason).toBe('footer-sentinel');
  expect(result.sweepsPerformed).toBe(1);
  expect(result.lastSuccessfulSweep).toBe(1);
});

test('sweepPage returns loading-timeout when loading never resolves', async () => {
  const loadingTree = [node({ identifier: 'single-action-full-width-skeleton' })];
  const screen = new FakeScreen([loadingTree, loadingTree, loadingTree]);

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    loadingRetries: 3,
    settleMs: 0,
    treeRetryDelayMs: 0,
  }, new FakeTestInfo());

  expect(result.endReason).toBe('loading-timeout');
  expect(result.sweepsPerformed).toBe(0);
  expect(result.lastSuccessfulSweep).toBe(-1);
  expect(result.retryCounts.loading).toBe(2);
  expect(result.finalTree).toEqual(loadingTree);
});

test('sweepPage preserves placements when tree reads fail after sweep 12', async () => {
  const successfulTrees = Array.from({ length: 13 }, (_, index) => [
    ...(index === 0 ? [adNode('Klarna', 500)] : []),
    node({
      identifier: `row-${index}`,
      text: `row ${index}`,
      bounds: { x: 20, y: 400, width: 680, height: 80 },
    }),
  ]);
  const screen = new FakeScreen([
    ...successfulTrees,
    new Error('dump failed after sweep 12'),
    new Error('dump failed after sweep 12'),
    new Error('dump failed after sweep 12'),
  ]);

  const result = await sweepPage({
    screen,
    screenSize: async () => screenSize,
    pageName: 'Home',
    maxSweeps: 20,
    settleMs: 0,
    treeReadRetries: 3,
    treeRetryDelayMs: 0,
  }, new FakeTestInfo());

  expect(result.endReason).toBe('tree-unavailable');
  expect(result.sweepsPerformed).toBe(13);
  expect(result.lastSuccessfulSweep).toBe(12);
  expect(result.placements).toHaveLength(1);
  expect(result.placements[0]?.creatives[0]?.text).toBe('Klarna');
});
