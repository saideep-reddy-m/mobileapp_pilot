import { test, expect } from '@playwright/test';
import type { Device } from '@mywright/core';
import type { ViewNode } from '@mywright/protocol';
import { Recorder, RecorderError, sessionToJsonl } from './recorder.js';

function makeNode(overrides: Partial<ViewNode> = {}): ViewNode {
  return {
    type: 'Button',
    label: 'Submit',
    isVisible: true,
    isEnabled: true,
    bounds: { x: 0, y: 0, width: 100, height: 50 },
    children: [],
    ...overrides,
  };
}

type ViewTreeResult = ViewNode[] | Error;

interface FakeDeviceState {
  device: Device
  taps: Array<{ x: number; y: number }>
  viewTreeCalls: () => number
}

/**
 * Fake device whose viewTree() consumes one scripted result per call:
 * a ViewNode[] resolves, an Error rejects. The last script entry repeats
 * once the queue is exhausted.
 */
function fakeDevice(viewTreeScript: ViewTreeResult[]): FakeDeviceState {
  const taps: Array<{ x: number; y: number }> = [];
  let calls = 0;
  const device = {
    screen: {
      screenshot: async () => Buffer.from('png'),
      viewTree: async () => {
        const result = viewTreeScript[Math.min(calls++, viewTreeScript.length - 1)];
        if (result instanceof Error) {
          throw result;
        }
        return result;
      },
      tap: async (x: number, y: number) => { taps.push({ x, y }); },
      swipe: async () => {},
    },
    driver: {
      typeText: async () => {},
    },
    screenSize: async () => ({ width: 400, height: 800 }),
  } as unknown as Device;
  return { device, taps, viewTreeCalls: () => calls };
}

function makeRecorder(): Recorder {
  return new Recorder({ settleMs: 0, snapshotRetryDelayMs: 0 });
}

const tap = { type: 'tap', x: 10, y: 10 } as const;

// ---- recordEvent snapshot retries ----

test.describe('Recorder.recordEvent snapshot retries', () => {
  test('after-snapshot fails twice then succeeds records step normally', async () => {
    const populated = [makeNode()];
    // before: 1 ok; after: 2 failures then ok.
    const { device } = fakeDevice([populated, new Error('dump failed'), new Error('dump failed'), populated]);
    const recorder = makeRecorder();
    recorder.start();

    const step = await recorder.recordEvent(device, tap);

    expect(step.after).not.toBeNull();
    expect(step.after?.tree.length).toBe(1);
    expect(step.afterCaptureFailed).toBeUndefined();
    expect(recorder.activeSession?.steps.length).toBe(1);
  });

  test('after-snapshot fails all attempts records degraded step with marker', async () => {
    const { device, taps } = fakeDevice([[makeNode()], new Error('dump failed')]);
    const recorder = makeRecorder();
    recorder.start();

    const step = await recorder.recordEvent(device, tap);

    // The action executed on the device, so the step must not be dropped.
    expect(taps.length).toBe(1);
    expect(recorder.activeSession?.steps.length).toBe(1);
    expect(step.after).toBeNull();
    expect(step.afterCaptureFailed).toBe(true);
    expect(step.before.tree.length).toBe(1);
  });

  test('empty tree on first attempt retries until populated tree', async () => {
    const populated = [makeNode()];
    // before: 1 ok; after: empty tree once, then populated.
    const { device } = fakeDevice([populated, [], populated]);
    const recorder = makeRecorder();
    recorder.start();

    const step = await recorder.recordEvent(device, tap);

    expect(step.after?.tree.length).toBe(1);
    expect(step.afterCaptureFailed).toBeUndefined();
  });

  test('empty tree on every attempt is accepted on the final attempt', async () => {
    const { device, viewTreeCalls } = fakeDevice([[makeNode()], []]);
    const recorder = makeRecorder();
    recorder.start();

    const step = await recorder.recordEvent(device, tap);

    // 1 before + 3 after attempts; an empty tree beats a dropped step.
    expect(viewTreeCalls()).toBe(4);
    expect(step.after?.tree).toEqual([]);
    expect(step.afterCaptureFailed).toBeUndefined();
  });

  test('before-snapshot failing all attempts throws and executes no action', async () => {
    const { device, taps } = fakeDevice([new Error('dump failed')]);
    const recorder = makeRecorder();
    recorder.start();

    await expect(recorder.recordEvent(device, tap)).rejects.toThrow('dump failed');
    expect(taps.length).toBe(0);
    expect(recorder.activeSession?.steps.length).toBe(0);
  });

  test('before-snapshot succeeding on a retry still records the step', async () => {
    const populated = [makeNode()];
    // before: fails once then ok; after: ok.
    const { device } = fakeDevice([new Error('dump failed'), populated, populated]);
    const recorder = makeRecorder();
    recorder.start();

    const step = await recorder.recordEvent(device, tap);
    expect(step.before.tree.length).toBe(1);
    expect(step.after?.tree.length).toBe(1);
  });

  test('throws RecorderError when no recording in progress', async () => {
    const { device } = fakeDevice([[makeNode()]]);
    const recorder = makeRecorder();
    await expect(recorder.recordEvent(device, tap)).rejects.toThrow(RecorderError);
  });
});

// ---- sessionToJsonl ----

test.describe('sessionToJsonl with degraded steps', () => {
  test('emits one valid JSON line per step including degraded steps', async () => {
    const populated = [makeNode()];
    // Step 1: fully ok (before + after). Step 2: before ok, after fails all attempts.
    const { device } = fakeDevice([populated, populated, populated, new Error('dump failed')]);
    const recorder = makeRecorder();
    recorder.start();
    await recorder.recordEvent(device, tap);
    await recorder.recordEvent(device, tap);
    const session = recorder.stop();

    const lines = sessionToJsonl(session).split('\n');
    expect(lines.length).toBe(2);
    const parsed = lines.map(line => JSON.parse(line) as Record<string, unknown>);
    expect(parsed[0].afterCaptureFailed).toBeUndefined();
    expect(parsed[1].afterCaptureFailed).toBe(true);
    expect(parsed[1].after).toBeNull();
  });
});
