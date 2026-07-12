import { test, expect } from '@playwright/test';
import type { ViewNode } from '@mywright/protocol';
import type { Skill } from '@mywright/skills';
import { createSkillPageFactory } from './skills.js';

function node(overrides: Partial<ViewNode> & { type: string }): ViewNode {
  return {
    isVisible: true,
    isEnabled: true,
    bounds: { x: 0, y: 0, width: 100, height: 44 },
    children: [],
    ...overrides,
  };
}

const skill: Skill = {
  app: 'com.bestbuy.buyphone',
  page: 'search-results',
  version: 1,
  signature: { textAnchors: ['results for'] },
  elements: {
    searchInput: {
      chain: [
        { kind: 'testId', value: 'missing' },
        { kind: 'placeholder', value: 'Search Best Buy' },
      ],
    },
  },
};

test('createSkillPageFactory annotates drift events from fallback selectors', async () => {
  const annotations: Array<{ type: string; description?: string }> = [];
  const fakeScreen = {
    viewTree: async () => [node({ type: 'TextField', label: 'Search', placeholder: 'Search Best Buy' })],
    getByTestId: () => locator([]),
    getByPlaceholder: () => locator([node({ type: 'TextField', label: 'Search', placeholder: 'Search Best Buy' })]),
    getByLabel: () => locator([]),
    getByText: () => locator([]),
    getByType: () => locator([]),
    getByRole: () => locator([]),
  };

  const factory = createSkillPageFactory(fakeScreen, annotations);
  await factory(skill).element('searchInput').resolve();

  expect(annotations).toEqual([{
    type: 'skill.drift',
    description: 'com.bestbuy.buyphone/search-results/searchInput used selector #1',
  }]);
});

function locator(matches: ViewNode[]): {
  count(): Promise<number>;
  getText(): Promise<string>;
} {
  return {
    count: async () => matches.length,
    getText: async () => matches[0]?.label ?? '',
  };
}
