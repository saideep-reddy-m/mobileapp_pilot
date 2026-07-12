import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test, expect } from '@playwright/test';
import type { ViewNode } from '@mywright/protocol';
import { computeStructureHash, locatorReviewKey, type RecordedStepInput } from '@mywright/skills';
import { runSkillsBuild, runSkillsLearn, runSkillsReview } from './skills.js';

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

test('runSkillsReview writes editable page-name suggestions for a recorder jsonl', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mywright-cli-review-'));
  try {
    const recordingPath = join(dir, 'recording.jsonl');
    const reviewPath = join(dir, 'pages.review.json');
    const searchResultsTree = [node('Window', {
      children: [
        node('NavigationBar', { label: 'laptop results' }),
        node('Table', { children: [node('Cell', { label: 'MacBook Pro' })] }),
      ],
    })];
    const productDetailTree = [node('Window', {
      children: [node('NavigationBar', { label: 'MacBook Pro' })],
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

    const messages = await runSkillsReview({ recordingPath, outPath: reviewPath });
    const review = JSON.parse(await readFile(reviewPath, 'utf8')) as {
      pageNameByStructureHash: Record<string, string>
      elementNameByLocatorKey: Record<string, string>
      actionNameByElementName: Record<string, string>
      pages: Array<{ suggestedName: string }>
    };

    const productLocatorKey = locatorReviewKey({ kind: 'role', value: 'listitem', name: 'MacBook Pro' });
    expect(messages).toEqual([`review ${reviewPath}`]);
    expect(review.pageNameByStructureHash).toEqual({
      [computeStructureHash(searchResultsTree)]: 'laptop-results',
      [computeStructureHash(productDetailTree)]: 'macbook-pro',
    });
    expect(review.elementNameByLocatorKey).toEqual({
      [productLocatorKey]: 'macBookProListitem',
    });
    expect(review.actionNameByElementName).toEqual({
      macBookProListitem: 'tapMacBookProListitem',
    });
    expect(review.pages.map((page) => page.suggestedName)).toEqual(['laptop-results', 'macbook-pro']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('runSkillsLearn accepts the review json emitted by runSkillsReview', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mywright-cli-review-learn-'));
  try {
    const outDir = join(dir, 'skills');
    const recordingPath = join(dir, 'recording.jsonl');
    const reviewPath = join(dir, 'pages.review.json');
    const searchResultsTree = [node('Window', {
      children: [node('NavigationBar', { label: 'laptop results' })],
    })];
    const productDetailTree = [node('Window', {
      children: [node('NavigationBar', { label: 'MacBook Pro' })],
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
    await runSkillsReview({ recordingPath, outPath: reviewPath });
    const review = JSON.parse(await readFile(reviewPath, 'utf8')) as {
      pageNameByStructureHash: Record<string, string>
      elementNameByLocatorKey: Record<string, string>
      actionNameByElementName: Record<string, string>
    };
    const locatorKey = locatorReviewKey({ kind: 'role', value: 'listitem', name: 'MacBook Pro' });
    review.elementNameByLocatorKey[locatorKey] = 'firstProductCard';
    review.actionNameByElementName.firstProductCard = 'openFirstProduct';
    delete review.actionNameByElementName.macBookProListitem;
    await writeFile(reviewPath, JSON.stringify(review, null, 2), 'utf8');

    await runSkillsLearn({
      app: 'com.bestbuy.buyphone',
      recordingId: 'rec-1',
      recordingPath,
      pageNamesPath: reviewPath,
      outDir,
    });

    const skill = JSON.parse(await readFile(join(outDir, 'laptop-results.skill.json'), 'utf8')) as {
      page: string
      elements: Record<string, unknown>
      actions: Record<string, { steps: Array<{ tap: string }> }>
    };
    expect(skill.page).toBe('laptop-results');
    expect(skill.elements.firstProductCard).toBeTruthy();
    expect(skill.elements.macBookProListitem).toBeUndefined();
    expect(skill.actions.openFirstProduct.steps).toEqual([{ tap: 'firstProductCard' }]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('runSkillsLearn merges into existing skill json files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mywright-cli-learn-merge-'));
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
      children: [node('NavigationBar', { label: 'MacBook Pro' })],
    })];
    const step: RecordedStepInput = {
      sequence: 0,
      timestamp: '2026-07-12T00:00:00.000Z',
      action: { type: 'tap', x: 10, y: 20 },
      target: {
        node: { type: 'Cell', label: 'MacBook Pro', bounds: { x: 0, y: 0, width: 390, height: 120 } },
        locator: { kind: 'testId', value: 'product-card-123' },
      },
      before: { screenshot: '', screen: { width: 390, height: 844, scale: 3 }, tree: searchResultsTree },
      after: { screenshot: '', screen: { width: 390, height: 844, scale: 3 }, tree: productDetailTree },
    };

    await mkdir(outDir, { recursive: true });
    await writeFile(join(outDir, 'search-results.skill.json'), JSON.stringify({
      app: 'com.bestbuy.buyphone',
      page: 'search-results',
      version: 2,
      signature: { textAnchors: ['results'], structureHash: 'old-hash' },
      elements: {
        productCard123TestId: {
          chain: [{ kind: 'role', value: 'listitem', name: 'MacBook Pro' }],
        },
        sortButton: {
          chain: [{ kind: 'text', value: 'Sort' }],
        },
      },
      provenance: { recordings: ['rec-old'], visits: 3 },
    }, null, 2), 'utf8');
    await writeFile(recordingPath, `${JSON.stringify(step)}\n`, 'utf8');
    await writeFile(pagesPath, JSON.stringify({
      [computeStructureHash(searchResultsTree)]: 'search-results',
      [computeStructureHash(productDetailTree)]: 'product-detail',
    }), 'utf8');

    await runSkillsLearn({
      app: 'com.bestbuy.buyphone',
      recordingId: 'rec-new',
      recordingPath,
      pageNamesPath: pagesPath,
      outDir,
    });

    const skill = JSON.parse(await readFile(join(outDir, 'search-results.skill.json'), 'utf8')) as {
      version: number
      elements: Record<string, { chain: unknown[] }>
      provenance: { recordings: string[]; visits: number }
    };

    expect(skill.version).toBe(3);
    expect(skill.elements.productCard123TestId.chain).toEqual([
      { kind: 'testId', value: 'product-card-123' },
      { kind: 'role', value: 'listitem', name: 'MacBook Pro' },
    ]);
    expect(skill.elements.sortButton.chain).toEqual([{ kind: 'text', value: 'Sort' }]);
    expect(skill.provenance).toEqual({ recordings: ['rec-old', 'rec-new'], visits: 4 });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
