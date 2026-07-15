import type { Device } from '@mywright/core';
import type { ScreenSize, SwipeDirection, SwipeOptions, ViewNode } from '@mywright/protocol';
import { deriveLocator, type Locator } from './locator-derivation.js';
import { logger } from './logger.js';

const SNAPSHOT_MAX_RETRIES = 3;
const SNAPSHOT_RETRY_DELAY_MS = 1500;

export type RecordedAction =
  | { type: 'tap'; x: number; y: number }
  | { type: 'type'; text: string }
  | ({ type: 'swipe'; direction: SwipeDirection } & SwipeOptions);

export interface RecorderSnapshot {
  screenshot: string;
  screen: ScreenSize;
  tree: ViewNode[];
}

export interface RecordedTarget {
  node: Pick<ViewNode, 'type' | 'label' | 'text' | 'value' | 'identifier' | 'resourceId' | 'bounds'>;
  locator: Locator | null;
}

export interface RecordedStep {
  sequence: number;
  timestamp: string;
  action: RecordedAction;
  target: RecordedTarget | null;
  before: RecorderSnapshot;
  /** Null when the after-snapshot could not be captured (see afterCaptureFailed). */
  after: RecorderSnapshot | null;
  /** Set when the action executed but the after-snapshot failed all retry attempts. */
  afterCaptureFailed?: boolean;
}

export interface RecorderSession {
  id: string;
  startedAt: string;
  steps: RecordedStep[];
}

export interface RecorderOptions {
  settleMs?: number;
  snapshotRetryDelayMs?: number;
}

export class RecorderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecorderError';
  }
}

export class Recorder {
  #session: RecorderSession | null = null;
  readonly #settleMs: number;
  readonly #snapshotRetryDelayMs: number;

  constructor(options: RecorderOptions = {}) {
    this.#settleMs = options.settleMs ?? 800;
    this.#snapshotRetryDelayMs = options.snapshotRetryDelayMs ?? SNAPSHOT_RETRY_DELAY_MS;
  }

  get activeSession(): RecorderSession | null {
    return this.#session;
  }

  start(): RecorderSession {
    if (this.#session) {
      throw new RecorderError('Recording already in progress');
    }
    this.#session = {
      id: `rec-${Date.now().toString(36)}`,
      startedAt: new Date().toISOString(),
      steps: [],
    };
    return this.#session;
  }

  async recordEvent(device: Device, action: RecordedAction): Promise<RecordedStep> {
    if (!this.#session) {
      throw new RecorderError('No recording in progress');
    }

    // The action hasn't executed yet, so a before-snapshot failure may still throw.
    const before = await captureSnapshot(device, this.#snapshotRetryDelayMs);
    const target = action.type === 'tap' ? hitTest(before.tree, action.x, action.y) : null;
    await performAction(device, action);
    if (this.#settleMs > 0) {
      await new Promise(resolve => setTimeout(resolve, this.#settleMs));
    }

    // The action has executed on the device, so never drop the step: a failed
    // after-snapshot is recorded as a degraded step rather than lost entirely.
    let after: RecorderSnapshot | null = null;
    let afterCaptureFailed = false;
    try {
      after = await captureSnapshot(device, this.#snapshotRetryDelayMs);
    } catch (err) {
      logger.warn(`After-snapshot failed, recording degraded step: ${(err as Error).message}`);
      afterCaptureFailed = true;
    }

    const step: RecordedStep = {
      sequence: this.#session.steps.length,
      timestamp: new Date().toISOString(),
      action,
      target,
      before,
      after,
      ...(afterCaptureFailed ? { afterCaptureFailed: true } : {}),
    };
    this.#session.steps.push(step);
    return step;
  }

  stop(): RecorderSession {
    if (!this.#session) {
      throw new RecorderError('No recording in progress');
    }
    const session = this.#session;
    this.#session = null;
    return session;
  }
}

export function sessionToJsonl(session: RecorderSession): string {
  return session.steps.map((step) => JSON.stringify(step)).join('\n');
}

/**
 * Capture screenshot + view tree + screen size, retrying up to SNAPSHOT_MAX_RETRIES times.
 * An empty view tree (drivers can return one mid-transition) is treated as retryable;
 * on the final attempt whatever came back is accepted rather than dropping the snapshot.
 */
async function captureSnapshot(device: Device, retryDelayMs: number): Promise<RecorderSnapshot> {
  let lastErr: unknown;
  for (let i = 0; i < SNAPSHOT_MAX_RETRIES; i++) {
    const isLastAttempt = i === SNAPSHOT_MAX_RETRIES - 1;
    try {
      const snapshot = await captureSnapshotOnce(device);
      if (snapshot.tree.length > 0 || isLastAttempt) {
        return snapshot;
      }
      lastErr = new Error('View tree is empty');
    } catch (err) {
      lastErr = err;
      if (isLastAttempt) {
        throw err;
      }
    }
    logger.warn(`Snapshot attempt ${i + 1}/${SNAPSHOT_MAX_RETRIES} failed: ${(lastErr as Error).message}`);
    await new Promise(resolve => setTimeout(resolve, retryDelayMs));
  }
  throw lastErr;
}

async function captureSnapshotOnce(device: Device): Promise<RecorderSnapshot> {
  const [screenshotBuffer, tree, screen] = await Promise.all([
    device.screen.screenshot(),
    device.screen.viewTree(),
    device.screenSize(),
  ]);
  return {
    screenshot: screenshotBuffer.toString('base64'),
    screen,
    tree: tree ?? [],
  };
}

async function performAction(device: Device, action: RecordedAction): Promise<void> {
  switch (action.type) {
    case 'tap':
      await device.screen.tap(action.x, action.y);
      return;
    case 'type':
      await device.driver.typeText(action.text);
      return;
    case 'swipe': {
      await device.screen.swipe(action.direction, {
        distance: action.distance,
        duration: action.duration,
        startX: action.startX,
        startY: action.startY,
      });
      return;
    }
  }
}

function hitTest(tree: ViewNode[], x: number, y: number): RecordedTarget | null {
  const node = deepestNodeAt(tree, x, y);
  if (!node) {
    return null;
  }
  return {
    node: {
      type: node.type,
      label: node.label,
      text: node.text,
      value: node.value,
      identifier: node.identifier,
      resourceId: node.resourceId,
      bounds: node.bounds,
    },
    locator: deriveLocator(node),
  };
}

function deepestNodeAt(nodes: ViewNode[], x: number, y: number): ViewNode | null {
  for (const node of nodes) {
    if (!containsPoint(node, x, y)) {
      continue;
    }
    return deepestNodeAt(node.children, x, y) ?? node;
  }
  return null;
}

function containsPoint(node: ViewNode, x: number, y: number): boolean {
  const { bounds } = node;
  return x >= bounds.x &&
    y >= bounds.y &&
    x <= bounds.x + bounds.width &&
    y <= bounds.y + bounds.height;
}
