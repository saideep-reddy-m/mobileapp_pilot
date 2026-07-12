import { test, expect } from '@playwright/test';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

interface StartedServer {
  server: http.Server
  base: string
}

async function startUiServer(calls: unknown[]): Promise<StartedServer> {
  const app = express();
  app.use(express.json());
  app.use(express.static(path.resolve('packages/inspector/public')));

  app.get('/api/devices', (_req, res) => {
    res.json({
      activeId: 'sim-1',
      devices: [{ id: 'sim-1', name: 'iPhone 15', platform: 'ios', type: 'simulator' }],
    });
  });

  app.get('/api/inspect', (_req, res) => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="390" height="844"><rect width="390" height="844" fill="#111"/></svg>',
    ).toString('base64');
    res.json({
      screenshot: `data:image/svg+xml;base64,${svg}`,
      screen: { width: 390, height: 844 },
      elements: [],
    });
  });

  app.post('/api/record/start', (_req, res) => {
    calls.push({ endpoint: '/api/record/start' });
    res.json({ ok: true, recordingId: 'rec-1', startedAt: '2026-07-12T00:00:00.000Z' });
  });

  app.post('/api/record/event', (req, res) => {
    calls.push({ endpoint: '/api/record/event', body: req.body });
    res.json({ ok: true, step: { action: req.body } });
  });

  app.post('/api/record/stop', (_req, res) => {
    calls.push({ endpoint: '/api/record/stop' });
    res.json({
      ok: true,
      recordingId: 'rec-1',
      steps: [{ action: { type: 'tap', x: 39, y: 84 } }],
      jsonl: '{"action":{"type":"tap","x":39,"y":84}}\n',
    });
  });

  return new Promise((resolve, reject) => {
    const server = app.listen(0);
    server.once('error', reject);
    server.once('listening', () => {
      const { port } = server.address() as AddressInfo;
      resolve({ server, base: `http://localhost:${port}` });
    });
  });
}

test.describe('inspector record controls', () => {
  test('records tap-through, type, swipe, and exposes JSONL output', async ({ page }) => {
    const calls: unknown[] = [];
    const { server, base } = await startUiServer(calls);
    await page.setViewportSize({ width: 1280, height: 1024 });

    try {
      await page.goto(base);
      await expect(page.locator('#screenshot-img')).toBeVisible();

      await page.getByRole('button', { name: 'Start recording' }).click();
      await page.locator('#screenshot-img').click({ position: { x: 39, y: 84 } });
      await page.getByLabel('Text to type').fill('laptop');
      await page.getByRole('button', { name: 'Type text' }).click();
      await page.getByLabel('Swipe direction').selectOption('up');
      await page.getByRole('button', { name: 'Swipe' }).click();
      await page.getByRole('button', { name: 'Stop recording' }).click();

      expect(calls).toContainEqual({ endpoint: '/api/record/start' });
      expect(calls).toContainEqual({ endpoint: '/api/record/event', body: { type: 'tap', x: 39, y: 84 } });
      expect(calls).toContainEqual({ endpoint: '/api/record/event', body: { type: 'type', text: 'laptop' } });
      expect(calls).toContainEqual({ endpoint: '/api/record/event', body: { type: 'swipe', direction: 'up' } });
      expect(calls).toContainEqual({ endpoint: '/api/record/stop' });
      await expect(page.getByLabel('Recording JSONL')).toHaveValue('{"action":{"type":"tap","x":39,"y":84}}\n');
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});
