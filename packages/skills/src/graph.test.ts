import { test, expect } from '@playwright/test';
import { buildNavigationGraph, findNavigationRoute, type Skill } from './index.js';

const homeSkill: Skill = {
  app: 'com.bestbuy.buyphone',
  page: 'home',
  version: 1,
  signature: { structureHash: 'home-hash' },
  elements: {
    searchInput: { chain: [{ kind: 'testId', value: 'search' }] },
  },
  actions: {
    search: {
      steps: [{ tap: 'searchInput' }],
      transitionsTo: 'search-results',
    },
  },
};

const searchResultsSkill: Skill = {
  app: 'com.bestbuy.buyphone',
  page: 'search-results',
  version: 1,
  signature: { structureHash: 'plp-hash' },
  elements: {
    productCard: { chain: [{ kind: 'role', value: 'listitem' }], collection: true },
  },
  actions: {
    openProduct: {
      steps: [{ tap: 'productCard', nth: '$index' }],
      transitionsTo: 'product-detail',
    },
  },
};

test('buildNavigationGraph indexes action transitions between skill pages', () => {
  const graph = buildNavigationGraph([homeSkill, searchResultsSkill]);

  expect(graph.pages).toEqual(['home', 'search-results']);
  expect(graph.edges).toEqual([
    { from: 'home', action: 'search', to: 'search-results' },
    { from: 'search-results', action: 'openProduct', to: 'product-detail' },
  ]);
});

test('findNavigationRoute returns the shortest action path to a destination page', () => {
  const graph = buildNavigationGraph([homeSkill, searchResultsSkill]);

  expect(findNavigationRoute(graph, 'home', 'product-detail')).toEqual([
    { from: 'home', action: 'search', to: 'search-results' },
    { from: 'search-results', action: 'openProduct', to: 'product-detail' },
  ]);
  expect(findNavigationRoute(graph, 'product-detail', 'home')).toBeNull();
});
