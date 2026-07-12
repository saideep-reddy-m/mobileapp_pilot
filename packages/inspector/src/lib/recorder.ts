import type { Device } from '@mywright/core';
import type { ScreenSize, SwipeDirection, SwipeOptions, ViewNode } from '@mywright/protocol';
import { deriveLocator, type Locator } from './locator-derivation.js';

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
  after: RecorderSnapshot;
}

export interface RecorderSession {
  id: string;
  startedAt: string;
  steps: RecordedStep[];
}

export interface RecorderOptions {
  settleMs?: number;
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

  constructor(options: RecorderOptions = {}) {
    this.#settleMs = options.settleMs ?? 800;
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

    const before = await captureSnapshot(device);
    const target = action.type === 'tap' ? hitTest(before.tree, action.x, action.y) : null;
    await performAction(device, action);
    if (this.#settleMs > 0) {
      await new Promise(resolve => setTimeout(resolve, this.#settleMs));
    }
    const after = await captureSnapshot(device);

    const step: RecordedStep = {
      sequence: this.#session.steps.length,
      timestamp: new Date().toISOString(),
      action,
      target,
      before,
      after,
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

async function captureSnapshot(device: Device): Promise<RecorderSnapshot> {
  const [screenshotBuffer, tree, screen] = await Promise.all([
    device.screen.screenshot(),
    device.screen.viewTree(),
    device.screenSize(),
  ]);
  return {
    screenshot: screenshotBuffer.toString('base64'),
    screen,
    tree,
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
