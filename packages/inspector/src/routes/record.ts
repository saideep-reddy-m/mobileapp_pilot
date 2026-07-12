import { Router } from 'express';
import { DeviceManager } from '../lib/device-manager.js';
import { Recorder, RecorderError, sessionToJsonl, type RecordedAction, type RecorderOptions } from '../lib/recorder.js';
import { runDeviceOperation } from './input.js';

export function createRecordRouter(deviceManager: DeviceManager, options: RecorderOptions = {}) {
  const router = Router();
  const recorder = new Recorder(options);

  router.post('/start', (_req, res) => {
    if (!deviceManager.device) {
      res.status(409).json({ error: 'No device selected' });
      return;
    }
    try {
      const session = recorder.start();
      res.json({ ok: true, recordingId: session.id, startedAt: session.startedAt });
    } catch (err) {
      res.status(err instanceof RecorderError ? 409 : 500).json({ error: (err as Error).message });
    }
  });

  router.post('/event', async (req, res) => {
    const device = deviceManager.device;
    if (!device) {
      res.status(409).json({ error: 'No device selected' });
      return;
    }

    const action = parseAction(req.body);
    if (!action) {
      res.status(400).json({ error: 'Unsupported recording event' });
      return;
    }

    await runDeviceOperation(deviceManager, res, async () => {
      const step = await recorder.recordEvent(device, action);
      res.json({ ok: true, step });
    });
  });

  router.post('/stop', (_req, res) => {
    try {
      const session = recorder.stop();
      res.json({
        ok: true,
        recordingId: session.id,
        startedAt: session.startedAt,
        steps: session.steps,
        jsonl: sessionToJsonl(session),
      });
    } catch (err) {
      res.status(err instanceof RecorderError ? 409 : 500).json({ error: (err as Error).message });
    }
  });

  return router;
}

function parseAction(input: unknown): RecordedAction | null {
  if (input == null || typeof input !== 'object') {
    return null;
  }
  const body = input as Record<string, unknown>;
  if (body['type'] === 'tap' && isNumber(body['x']) && isNumber(body['y'])) {
    return { type: 'tap', x: body['x'], y: body['y'] };
  }
  if (body['type'] === 'type' && typeof body['text'] === 'string') {
    return { type: 'type', text: body['text'] };
  }
  if (body['type'] === 'swipe' && isSwipeDirection(body['direction'])) {
    return {
      type: 'swipe',
      direction: body['direction'],
      distance: isNumber(body['distance']) ? body['distance'] : undefined,
      duration: isNumber(body['duration']) ? body['duration'] : undefined,
      startX: isNumber(body['startX']) ? body['startX'] : undefined,
      startY: isNumber(body['startY']) ? body['startY'] : undefined,
    };
  }
  return null;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isSwipeDirection(value: unknown): value is 'up' | 'down' | 'left' | 'right' {
  return value === 'up' || value === 'down' || value === 'left' || value === 'right';
}
