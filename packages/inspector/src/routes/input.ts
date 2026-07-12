import { Router } from 'express';
import type { Device } from '@mywright/core';
import type { SwipeDirection, SwipeOptions } from '@mywright/protocol';
import { DeviceManager } from '../lib/device-manager.js';

export function createInputRouter(deviceManager: DeviceManager) {
  const router = Router();

  router.post('/tap', async (req, res) => {
    const device = requireActiveDevice(deviceManager, res);
    if (!device) return;

    const { x, y } = req.body as { x?: unknown; y?: unknown };
    if (!isNumber(x) || !isNumber(y)) {
      res.status(400).json({ error: 'tap requires numeric x and y' });
      return;
    }

    await runDeviceOperation(deviceManager, res, async () => {
      await device.screen.tap(x, y);
      res.json({ ok: true });
    });
  });

  router.post('/type', async (req, res) => {
    const device = requireActiveDevice(deviceManager, res);
    if (!device) return;

    const { text } = req.body as { text?: unknown };
    if (typeof text !== 'string') {
      res.status(400).json({ error: 'type requires string text' });
      return;
    }

    await runDeviceOperation(deviceManager, res, async () => {
      await device.driver.typeText(text);
      res.json({ ok: true });
    });
  });

  router.post('/swipe', async (req, res) => {
    const device = requireActiveDevice(deviceManager, res);
    if (!device) return;

    const body = req.body as Partial<SwipeOptions> & { direction?: SwipeDirection };
    if (!isSwipeDirection(body.direction)) {
      res.status(400).json({ error: 'swipe requires direction: up, down, left, or right' });
      return;
    }

    await runDeviceOperation(deviceManager, res, async () => {
      await device.screen.swipe(body.direction!, {
        distance: body.distance,
        duration: body.duration,
        startX: body.startX,
        startY: body.startY,
      });
      res.json({ ok: true });
    });
  });

  return router;
}

export async function runDeviceOperation(
  deviceManager: DeviceManager,
  res: { status(code: number): { json(body: unknown): void } },
  action: () => Promise<void>,
): Promise<void> {
  if (!deviceManager.beginDeviceOperation()) {
    res.status(503).json({ error: 'Device operation already in progress' });
    return;
  }
  try {
    await action();
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  } finally {
    deviceManager.endDeviceOperation();
  }
}

function requireActiveDevice(
  deviceManager: DeviceManager,
  res: { status(code: number): { json(body: unknown): void } },
): Device | null {
  const device = deviceManager.device;
  if (!device) {
    res.status(409).json({ error: 'No device selected' });
    return null;
  }
  return device;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isSwipeDirection(value: unknown): value is SwipeDirection {
  return value === 'up' || value === 'down' || value === 'left' || value === 'right';
}
