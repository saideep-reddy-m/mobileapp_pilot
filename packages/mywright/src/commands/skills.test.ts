import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test, expect } from '@playwright/test';
import { runSkillsBuild } from './skills.js';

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
