import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test, expect } from '@playwright/test';
import type { ViewNode } from '@mywright/protocol';
import { computeStructureHash, type RecordedStepInput } from '@mywright/skills';
import { runSkillsBuild, runSkillsLearn } from './skills.js';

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

test('runSkillsBuild generates page objects from skill files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mywright-cli-skills-'));
  try {
    const inDir = join(dir, 'skills');
    const outDir = join(dir, 'pages');
    await mkdir(inDir, { recursive: true });
    await writeFile(join(inDir, 'product-detail.skill.json'), JSON.stringify({
      app: 'com.bestbuy.buyphone',
      page: 'product-detail',
      version: 1,
      signature: { textAnchors: ['Add to cart', 'SKU'] },
      elements: {
        addToCart: { chain: [{ kind: 'text', value: 'Add to cart' }] },
      },
    }, null, 2), 'utf8');

    const messages = await runSkillsBuild({ inDir, outDir });
    const generated = await readFile(join(outDir, 'product-detail.ts'), 'utf8');

    expect(messages).toEqual([`generated ${join(outDir, 'product-detail.ts')}`]);
    expect(generated).toContain('export class ProductDetailPage extends SkillPage');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('runSkillsLearn writes skill json files from a recorder jsonl', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mywright-cli-learn-'));
  try {
    const outDir = join(dir, 'skills');
    const recordingPath = join(dir, 'recording.jsonl');
    const pagesPath = join(dir, 'pages.json');
    const searchResultsTree = [node('Window', {
      children: [
        node('NavigationBar', { label: 'laptop results' }),
        node('Table', { children: [node('Cell', { label: 'MacBook Pro' })] }),
      ],
    })];
    const productDetailTree = [node('Window', {
      children: [
        node('NavigationBar', { label: 'MacBook Pro' }),
        node('Button', { label: 'Add to Cart' }),
      ],
    })];
    const step: RecordedStepInput = {
      sequence: 0,
      timestamp: '2026-07-12T00:00:00.000Z',
      action: { type: 'tap', x: 10, y: 20 },
      target: {
        node: { type: 'Cell', label: 'MacBook Pro', bounds: { x: 0, y: 0, width: 390, height: 120 } },
        locator: { kind: 'role', value: 'listitem', name: 'MacBook Pro' },
      },
      before: { screenshot: '', screen: { width: 390, height: 844, scale: 3 }, tree: searchResultsTree },
      after: { screenshot: '', screen: { width: 390, height: 844, scale: 3 }, tree: productDetailTree },
    };

    await writeFile(recordingPath, `${JSON.stringify(step)}\n`, 'utf8');
    await writeFile(pagesPath, JSON.stringify({
      [computeStructureHash(searchResultsTree)]: 'search-results',
      [computeStructureHash(productDetailTree)]: 'product-detail',
    }), 'utf8');

    const messages = await runSkillsLearn({
      app: 'com.bestbuy.buyphone',
      recordingId: 'rec-1',
      recordingPath,
      pageNamesPath: pagesPath,
      outDir,
    });
    const skill = JSON.parse(await readFile(join(outDir, 'search-results.skill.json'), 'utf8')) as { page: string };

    expect(messages).toEqual([`learned ${join(outDir, 'search-results.skill.json')}`]);
    expect(skill.page).toBe('search-results');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
