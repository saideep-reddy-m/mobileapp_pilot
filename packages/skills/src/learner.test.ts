import { test, expect } from '@playwright/test';
import type { ViewNode } from '@mywright/protocol';
import {
  computeStructureHash,
  createLearningReview,
  learnSkillsFromRecording,
  locatorReviewKey,
  mergeLearnedSkill,
  parseRecordingJsonl,
  validateSkill,
  type RecordedStepInput,
  type Skill,
} from './index.js';

function node(type: string, overrides: Partial<ViewNode> = {}): ViewNode {
  return {
    type,
    isVisible: true,
    isEnabled: true,
    bounds: { x: 0, y: 0, width: 390, height: 844 },
    children: [],
    ...overrides,
  };
}

const searchResultsTree = [
  node('Window', {
    children: [
      node('NavigationBar', { label: 'laptop results' }),
      node('Table', {
        children: [
          node('Cell', {
            label: 'MacBook Pro',
            bounds: { x: 0, y: 120, width: 390, height: 120 },
          }),
        ],
      }),
    ],
  }),
];

const productDetailTree = [
  node('Window', {
    children: [
      node('NavigationBar', { label: 'MacBook Pro' }),
      node('Button', { label: 'Add to Cart', bounds: { x: 20, y: 700, width: 160, height: 50 } }),
    ],
  }),
];

const recordedStep: RecordedStepInput = {
  sequence: 0,
  timestamp: '2026-07-12T00:00:00.000Z',
  action: { type: 'tap', x: 40, y: 150 },
  target: {
    node: {
      type: 'Cell',
      label: 'MacBook Pro',
      bounds: { x: 0, y: 120, width: 390, height: 120 },
    },
    locator: { kind: 'role', value: 'listitem', name: 'MacBook Pro' },
  },
  before: {
    screenshot: '',
    screen: { width: 390, height: 844, scale: 3 },
    tree: searchResultsTree,
  },
  after: {
    screenshot: '',
    screen: { width: 390, height: 844, scale: 3 },
    tree: productDetailTree,
  },
};

test('parseRecordingJsonl reads one recorded step per line', () => {
  const jsonl = `${JSON.stringify(recordedStep)}\n\n`;

  expect(parseRecordingJsonl(jsonl)).toEqual([recordedStep]);
});

test('learnSkillsFromRecording mines page elements and tap transitions from recorded steps', () => {
  const searchResultsHash = computeStructureHash(searchResultsTree);
  const productDetailHash = computeStructureHash(productDetailTree);

  const result = learnSkillsFromRecording({
    app: 'com.bestbuy.buyphone',
    recordingId: 'rec-1',
    steps: [recordedStep],
    pageNameByStructureHash: {
      [searchResultsHash]: 'search-results',
      [productDetailHash]: 'product-detail',
    },
  });

  expect(result.unmappedStructureHashes).toEqual([]);
  expect(result.skills).toHaveLength(1);

  const skill = validateSkill(result.skills[0]);
  expect(skill.page).toBe('search-results');
  expect(skill.signature.structureHash).toBe(searchResultsHash);
  expect(skill.elements.macBookProListitem).toEqual({
    chain: [{ kind: 'role', value: 'listitem', name: 'MacBook Pro' }],
    lastSeen: '2026-07-12',
    stability: 1,
  });
  expect(skill.actions?.tapMacBookProListitem).toEqual({
    steps: [{ tap: 'macBookProListitem' }],
    transitionsTo: 'product-detail',
  });
  expect(skill.provenance).toEqual({ recordings: ['rec-1'], visits: 1 });
});

test('createLearningReview suggests editable page names from recorded trees', () => {
  const searchResultsHash = computeStructureHash(searchResultsTree);
  const productDetailHash = computeStructureHash(productDetailTree);

  const review = createLearningReview([recordedStep]);

  expect(review.pageNameByStructureHash).toEqual({
    [searchResultsHash]: 'laptop-results',
    [productDetailHash]: 'macbook-pro',
  });
  expect(review.pages).toEqual([
    {
      structureHash: searchResultsHash,
      suggestedName: 'laptop-results',
      visits: 1,
      firstSeenSequence: 0,
      textAnchors: ['laptop results'],
    },
    {
      structureHash: productDetailHash,
      suggestedName: 'macbook-pro',
      visits: 1,
      firstSeenSequence: 0,
      textAnchors: ['MacBook Pro', 'Add to Cart'],
    },
  ]);
  expect(review.elementNameByLocatorKey).toEqual({
    [locatorReviewKey({ kind: 'role', value: 'listitem', name: 'MacBook Pro' })]: 'macBookProListitem',
  });
  expect(review.actionNameByElementName).toEqual({
    macBookProListitem: 'tapMacBookProListitem',
  });
  expect(review.elements).toEqual([
    {
      locatorKey: locatorReviewKey({ kind: 'role', value: 'listitem', name: 'MacBook Pro' }),
      locator: { kind: 'role', value: 'listitem', name: 'MacBook Pro' },
      suggestedName: 'macBookProListitem',
      firstSeenSequence: 0,
    },
  ]);
  expect(review.actions).toEqual([
    {
      elementName: 'macBookProListitem',
      suggestedName: 'tapMacBookProListitem',
      fromStructureHash: searchResultsHash,
      toStructureHash: productDetailHash,
    },
  ]);
});

test('learnSkillsFromRecording honors reviewed element and action names', () => {
  const searchResultsHash = computeStructureHash(searchResultsTree);
  const productDetailHash = computeStructureHash(productDetailTree);
  const locatorKey = locatorReviewKey({ kind: 'role', value: 'listitem', name: 'MacBook Pro' });

  const result = learnSkillsFromRecording({
    app: 'com.bestbuy.buyphone',
    recordingId: 'rec-1',
    steps: [recordedStep],
    pageNameByStructureHash: {
      [searchResultsHash]: 'search-results',
      [productDetailHash]: 'product-detail',
    },
    elementNameByLocatorKey: {
      [locatorKey]: 'firstProductCard',
    },
    actionNameByElementName: {
      firstProductCard: 'openFirstProduct',
    },
  });

  const skill = validateSkill(result.skills[0]);
  expect(skill.elements.firstProductCard).toEqual({
    chain: [{ kind: 'role', value: 'listitem', name: 'MacBook Pro' }],
    lastSeen: '2026-07-12',
    stability: 1,
  });
  expect(skill.elements.macBookProListitem).toBeUndefined();
  expect(skill.actions?.openFirstProduct).toEqual({
    steps: [{ tap: 'firstProductCard' }],
    transitionsTo: 'product-detail',
  });
  expect(skill.actions?.tapMacBookProListitem).toBeUndefined();
});

test('mergeLearnedSkill keeps old locators as fallbacks and appends new learned actions', () => {
  const existing: Skill = {
    app: 'com.bestbuy.buyphone',
    page: 'search-results',
    version: 2,
    signature: {
      textAnchors: ['results', 'Sort'],
      structureHash: 'old-hash',
    },
    elements: {
      macBookProListitem: {
        chain: [{ kind: 'role', value: 'listitem', name: 'MacBook Pro' }],
        stability: 0.8,
        lastSeen: '2026-07-11',
      },
      sortButton: {
        chain: [{ kind: 'text', value: 'Sort' }],
      },
    },
    actions: {
      applySort: { steps: [{ tap: 'sortButton' }] },
    },
    provenance: {
      recordings: ['rec-old'],
      visits: 4,
    },
  };
  const learned: Skill = {
    app: 'com.bestbuy.buyphone',
    page: 'search-results',
    version: 1,
    signature: {
      structureHash: 'new-hash',
    },
    elements: {
      macBookProListitem: {
        chain: [{ kind: 'testId', value: 'product-card-123' }],
        stability: 1,
        lastSeen: '2026-07-12',
      },
    },
    actions: {
      tapMacBookProListitem: {
        steps: [{ tap: 'macBookProListitem' }],
        transitionsTo: 'product-detail',
      },
    },
    provenance: {
      recordings: ['rec-new'],
      visits: 1,
    },
  };

  const merged = validateSkill(mergeLearnedSkill(existing, learned));

  expect(merged.version).toBe(3);
  expect(merged.signature).toEqual({
    textAnchors: ['results', 'Sort'],
    structureHash: 'new-hash',
  });
  expect(merged.elements.macBookProListitem.chain).toEqual([
    { kind: 'testId', value: 'product-card-123' },
    { kind: 'role', value: 'listitem', name: 'MacBook Pro' },
  ]);
  expect(merged.elements.macBookProListitem.lastSeen).toBe('2026-07-12');
  expect(merged.elements.sortButton.chain).toEqual([{ kind: 'text', value: 'Sort' }]);
  expect(merged.actions).toEqual({
    applySort: { steps: [{ tap: 'sortButton' }] },
    tapMacBookProListitem: {
      steps: [{ tap: 'macBookProListitem' }],
      transitionsTo: 'product-detail',
    },
  });
  expect(merged.provenance).toEqual({
    recordings: ['rec-old', 'rec-new'],
    visits: 5,
  });
});
