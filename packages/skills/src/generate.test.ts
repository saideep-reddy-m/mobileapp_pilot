import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test, expect } from '@playwright/test';
import { buildSkillPages, generatePageObject, type Skill } from './index.js';

const searchResultsSkill: Skill = {
  app: 'com.bestbuy.buyphone',
  page: 'search-results',
  version: 1,
  signature: {
    textAnchors: ['results for', 'Sort', 'Filter'],
  },
  elements: {
    productCard: {
      chain: [{ kind: 'role', value: 'listitem' }],
      collection: true,
    },
    sponsoredBadge: {
      chain: [{ kind: 'text', value: '\\bsponsored\\b', regex: true }],
      collection: true,
    },
    sortButton: {
      chain: [{ kind: 'text', value: 'Sort' }],
    },
  },
};

test('generatePageObject creates a typed SkillPage facade', () => {
  const code = generatePageObject(searchResultsSkill);

  expect(code).toContain('export class SearchResultsPage extends SkillPage');
  expect(code).toContain('static readonly skill');
  expect(code).toContain('get productCards()');
  expect(code).toContain('return this.collection(\'productCard\');');
  expect(code).toContain('get sortButton()');
  expect(code).toContain('return this.element(\'sortButton\');');
  expect(code).toContain('async assertOnPage(): Promise<void>');
});

test('buildSkillPages writes generated page objects for skill json files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mywright-skills-'));
  try {
    const inDir = join(dir, 'skills');
    const outDir = join(dir, 'generated');
    await mkdir(inDir, { recursive: true });
    await writeFile(join(inDir, 'search-results.skill.json'), JSON.stringify(searchResultsSkill, null, 2), 'utf8');

    const result = await buildSkillPages({ inDir, outDir });
    const generated = await readFile(join(outDir, 'search-results.ts'), 'utf8');

    expect(result.files).toEqual([join(outDir, 'search-results.ts')]);
    expect(generated).toContain('export class SearchResultsPage extends SkillPage');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
