import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { SkillValidationError, validateSkill, type Skill } from './index.js';

const validSkill: Skill = {
  app: 'com.bestbuy.buyphone',
  page: 'search-results',
  version: 1,
  signature: {
    anyOf: [{ kind: 'role', value: 'list', nameHint: 'results' }],
    textAnchors: ['results for', 'Sort', 'Filter'],
  },
  elements: {
    searchInput: {
      chain: [
        { kind: 'testId', value: 'search.input' },
        { kind: 'placeholder', value: 'Search Best Buy' },
      ],
      stability: 0.97,
      lastSeen: '2026-07-12',
    },
    sponsoredBadge: {
      chain: [{ kind: 'text', value: '\\bsponsored\\b', regex: true }],
      collection: true,
    },
  },
};

test('validateSkill accepts a usable skill file', () => {
  expect(validateSkill(validSkill)).toEqual(validSkill);
});

test('validateSkill rejects elements without locator chains', () => {
  const invalid = {
    ...validSkill,
    elements: {
      searchInput: { chain: [] },
    },
  };

  expect(() => validateSkill(invalid)).toThrow(SkillValidationError);
  expect(() => validateSkill(invalid)).toThrow('elements.searchInput.chain must contain at least one selector');
});

test('validateSkill rejects unknown selector kinds', () => {
  const invalid = {
    ...validSkill,
    signature: {
      anyOf: [{ kind: 'accessibilityId', value: 'results' }],
    },
  };

  expect(() => validateSkill(invalid)).toThrow(SkillValidationError);
  expect(() => validateSkill(invalid)).toThrow('signature.anyOf[0].kind must be one of');
});

test('Best Buy Home skill contains only verified structural selectors', async () => {
  const skillUrl = new URL('../../../skills/bestbuy/pages/home.skill.json', import.meta.url);
  const skill = validateSkill(JSON.parse(await readFile(skillUrl, 'utf8')) as unknown);

  expect(skill.signature.anyOf).toContainEqual({
    kind: 'testId',
    value: 'UnifiedHeader-SearchField-TestID',
  });
  expect(skill.signature.anyOf).toContainEqual({
    kind: 'testId',
    value: 'story-boundary',
  });
  expect(skill.elements.heroBanner.chain).toContainEqual({
    kind: 'testId',
    value: 'Generic-Custom-AdBanner-Component-TestID',
  });
  expect(skill.elements.sponsoredCarousel.chain).toContainEqual({
    kind: 'testId',
    value: 'Sponsored-Layout-Container-TestID',
  });
  expect(JSON.stringify(skill)).not.toMatch(/Klarna|Instacart|Meta Glasses|Appreciation Event/);
});
