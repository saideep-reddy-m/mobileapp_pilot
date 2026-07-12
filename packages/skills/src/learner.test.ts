import { test, expect } from '@playwright/test';
import type { ViewNode } from '@mywright/protocol';
import {
  computeStructureHash,
  learnSkillsFromRecording,
  parseRecordingJsonl,
  validateSkill,
  type RecordedStepInput,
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
