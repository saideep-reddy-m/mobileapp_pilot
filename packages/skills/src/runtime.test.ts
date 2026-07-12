import { test, expect } from '@playwright/test';
import type { ViewNode } from '@mywright/protocol';
import { SkillPage, SkillPageError, type DriftEvent, type Skill } from './index.js';

function node(overrides: Partial<ViewNode> & { type: string }): ViewNode {
  return {
    isVisible: true,
    isEnabled: true,
    bounds: { x: 0, y: 0, width: 100, height: 44 },
    children: [],
    ...overrides,
  };
}

interface FakeLocator {
  count(): Promise<number>;
  getText(): Promise<string>;
}

function createFakeScreen(hierarchy: ViewNode[]): {
  viewTree(): Promise<ViewNode[]>;
  getByLabel(value: string, opts?: { exact?: boolean }): FakeLocator;
  getByTestId(value: string): FakeLocator;
  getByText(value: string | RegExp, opts?: { exact?: boolean }): FakeLocator;
  getByType(value: string): FakeLocator;
  getByRole(value: string, opts?: { name?: string | RegExp }): FakeLocator;
  getByPlaceholder(value: string, opts?: { exact?: boolean }): FakeLocator;
} {
  const flatten = (nodes: ViewNode[]): ViewNode[] => nodes.flatMap((item) => [item, ...flatten(item.children)]);
  const locator = (predicate: (item: ViewNode) => boolean): FakeLocator => ({
    count: async () => flatten(hierarchy).filter(predicate).length,
    getText: async () => {
      const match = flatten(hierarchy).find(predicate);
      return match?.text ?? match?.label ?? match?.value ?? '';
    },
  });

  return {
    viewTree: async () => hierarchy,
    getByLabel: (value, opts) => locator((item) => matches(item.label, value, opts?.exact)),
    getByTestId: (value) => locator((item) => item.identifier === value || item.resourceId === value),
    getByText: (value, opts) => locator((item) => matches(item.text ?? item.label ?? item.value, value, opts?.exact)),
    getByType: (value) => locator((item) => item.type.toLowerCase() === value.toLowerCase()),
    getByRole: (value, opts) => locator((item) => matchesRole(item, value) && (opts?.name === undefined || matches(item.label ?? item.text, opts.name, true))),
    getByPlaceholder: (value, opts) => locator((item) => matches(item.placeholder, value, opts?.exact)),
  };
}

function matches(candidate: string | undefined, expected: string | RegExp, exact = true): boolean {
  if (!candidate) {
    return false;
  }
  if (expected instanceof RegExp) {
    return expected.test(candidate);
  }
  return exact ? candidate === expected : candidate.toLowerCase().includes(expected.toLowerCase());
}

function matchesRole(item: ViewNode, role: string): boolean {
  if (role === 'list') {
    return ['ScrollView', 'CollectionView', 'Table'].includes(item.type);
  }
  return item.type.toLowerCase() === role.toLowerCase();
}

const searchResultsSkill: Skill = {
  app: 'com.bestbuy.buyphone',
  page: 'search-results',
  version: 3,
  signature: {
    anyOf: [{ kind: 'role', value: 'list', nameHint: 'results' }],
    textAnchors: ['results for', 'Sort', 'Filter'],
  },
  elements: {
    searchInput: {
      chain: [
        { kind: 'testId', value: 'missing-search-id' },
        { kind: 'placeholder', value: 'Search Best Buy' },
      ],
      stability: 0.97,
    },
    sponsoredBadge: {
      chain: [{ kind: 'text', value: '\\bsponsored\\b', regex: true }],
      collection: true,
    },
  },
};

test('SkillPage resolves the first matching selector in a locator chain and reports drift', async () => {
  const hierarchy = [
    node({
      type: 'ScrollView',
      label: 'results',
      children: [
        node({ type: 'StaticText', label: 'results for laptop' }),
        node({ type: 'Button', label: 'Sort' }),
        node({ type: 'Button', label: 'Filter' }),
        node({
          type: 'TextField',
          label: 'Search',
          placeholder: 'Search Best Buy',
          bounds: { x: 10, y: 40, width: 320, height: 44 },
        }),
      ],
    }),
  ];
  const driftEvents: DriftEvent[] = [];
  const page = new SkillPage(createFakeScreen(hierarchy), searchResultsSkill, {
    onDrift: (event) => driftEvents.push(event),
  });

  const resolved = await page.element('searchInput').resolve();

  expect(await resolved.locator.getText()).toBe('Search');
  expect(resolved.chainIndex).toBe(1);
  expect(driftEvents).toEqual([{
    app: 'com.bestbuy.buyphone',
    page: 'search-results',
    element: 'searchInput',
    chainIndex: 1,
    selector: { kind: 'placeholder', value: 'Search Best Buy' },
  }]);
});

test('SkillPage assertOnPage passes when signature selectors and anchors match', async () => {
  const hierarchy = [
    node({
      type: 'ScrollView',
      label: 'results',
      children: [
        node({ type: 'StaticText', label: 'results for laptop' }),
        node({ type: 'Button', label: 'Sort' }),
        node({ type: 'Button', label: 'Filter' }),
      ],
    }),
  ];
  const page = new SkillPage(createFakeScreen(hierarchy), searchResultsSkill);

  await page.assertOnPage();
});

test('SkillPage assertOnPage explains missing page anchors', async () => {
  const page = new SkillPage(createFakeScreen([
    node({ type: 'StaticText', label: 'home' }),
  ]), searchResultsSkill);

  await expect(page.assertOnPage()).rejects.toThrow(SkillPageError);
  await expect(page.assertOnPage()).rejects.toThrow('search-results signature did not match');
});
