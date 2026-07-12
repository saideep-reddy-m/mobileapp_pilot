import { createHash } from 'node:crypto';
import type { ScreenSize, ViewNode } from '@mywright/protocol';
import type { ElementSelector, Skill } from './schema.js';

export type RecordedActionInput =
  | { type: 'tap'; x: number; y: number }
  | { type: 'type'; text: string }
  | { type: 'swipe'; direction: 'up' | 'down' | 'left' | 'right'; distance?: number; duration?: number; startX?: number; startY?: number };

export interface RecordedSnapshotInput {
  screenshot: string
  screen: ScreenSize
  tree: ViewNode[]
}

export interface RecordedTargetInput {
  node: Pick<ViewNode, 'type' | 'label' | 'text' | 'value' | 'identifier' | 'resourceId' | 'bounds'>
  locator: ElementSelector | null
}

export interface RecordedStepInput {
  sequence: number
  timestamp: string
  action: RecordedActionInput
  target: RecordedTargetInput | null
  before: RecordedSnapshotInput
  after: RecordedSnapshotInput
}

export interface LearnSkillsOptions {
  app: string
  recordingId: string
  steps: RecordedStepInput[]
  pageNameByStructureHash: Record<string, string>
}

export interface LearnSkillsResult {
  skills: Skill[]
  unmappedStructureHashes: string[]
}

interface PageAccumulator {
  hash: string
  page: string
  steps: RecordedStepInput[]
  elements: Skill['elements']
  actions: NonNullable<Skill['actions']>
}

export function parseRecordingJsonl(jsonl: string): RecordedStepInput[] {
  return jsonl
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as RecordedStepInput);
}

export function computeStructureHash(tree: ViewNode[]): string {
  const canonical = JSON.stringify(tree.map((node) => structureNode(node, 0)));
  return createHash('sha1').update(canonical).digest('hex').slice(0, 12);
}

export function learnSkillsFromRecording(options: LearnSkillsOptions): LearnSkillsResult {
  const pages = new Map<string, PageAccumulator>();
  const unmappedStructureHashes = new Set<string>();

  for (const step of options.steps) {
    const beforeHash = computeStructureHash(step.before.tree);
    const page = options.pageNameByStructureHash[beforeHash];
    if (!page) {
      unmappedStructureHashes.add(beforeHash);
      continue;
    }

    const accumulator = getPageAccumulator(pages, beforeHash, page);
    accumulator.steps.push(step);
    mineTapTarget(accumulator, step, options.pageNameByStructureHash);
  }

  return {
    skills: [...pages.values()].map((page) => toSkill(options, page)),
    unmappedStructureHashes: [...unmappedStructureHashes].sort(),
  };
}

export function mergeLearnedSkill(existing: Skill, learned: Skill): Skill {
  if (existing.app !== learned.app || existing.page !== learned.page) {
    throw new Error(`Cannot merge skill ${learned.app}/${learned.page} into ${existing.app}/${existing.page}`);
  }

  const elements: Skill['elements'] = { ...existing.elements };
  for (const [name, learnedElement] of Object.entries(learned.elements)) {
    const existingElement = elements[name];
    if (!existingElement) {
      elements[name] = learnedElement;
      continue;
    }
    elements[name] = {
      ...existingElement,
      ...learnedElement,
      chain: mergeSelectorChains(learnedElement.chain, existingElement.chain),
    };
  }

  return {
    ...existing,
    version: existing.version + 1,
    signature: {
      ...existing.signature,
      ...learned.signature,
    },
    elements,
    actions: mergeActions(existing.actions, learned.actions),
    provenance: {
      recordings: mergeStrings(existing.provenance?.recordings ?? [], learned.provenance?.recordings ?? []),
      visits: (existing.provenance?.visits ?? 0) + (learned.provenance?.visits ?? 0),
    },
  };
}

function getPageAccumulator(pages: Map<string, PageAccumulator>, hash: string, page: string): PageAccumulator {
  let accumulator = pages.get(hash);
  if (!accumulator) {
    accumulator = { hash, page, steps: [], elements: {}, actions: {} };
    pages.set(hash, accumulator);
  }
  return accumulator;
}

function mineTapTarget(
  page: PageAccumulator,
  step: RecordedStepInput,
  pageNameByStructureHash: Record<string, string>,
): void {
  if (step.action.type !== 'tap' || !step.target?.locator) {
    return;
  }

  const elementName = elementNameFromSelector(step.target.locator);
  page.elements[elementName] = {
    chain: [step.target.locator],
    stability: 1,
    lastSeen: step.timestamp.slice(0, 10),
  };

  const afterHash = computeStructureHash(step.after.tree);
  const transitionsTo = pageNameByStructureHash[afterHash];
  page.actions[`tap${toPascalCase(elementName)}`] = {
    steps: [{ tap: elementName }],
    ...(transitionsTo && transitionsTo !== page.page ? { transitionsTo } : {}),
  };
}

function toSkill(options: LearnSkillsOptions, page: PageAccumulator): Skill {
  return {
    app: options.app,
    page: page.page,
    version: 1,
    signature: { structureHash: page.hash },
    elements: page.elements,
    actions: Object.keys(page.actions).length > 0 ? page.actions : undefined,
    provenance: {
      recordings: [options.recordingId],
      visits: page.steps.length,
    },
  };
}

function structureNode(node: ViewNode, depth: number): unknown {
  return {
    type: node.type,
    identifier: node.identifier,
    resourceId: node.resourceId,
    label: node.label,
    text: node.text,
    value: node.value,
    children: depth >= 1 ? [] : node.children.map((child) => structureNode(child, depth + 1)),
  };
}

function mergeActions(existing: Skill['actions'], learned: Skill['actions']): Skill['actions'] {
  const merged = { ...(existing ?? {}), ...(learned ?? {}) };
  return Object.keys(merged).length > 0 ? merged : undefined;
}

function mergeSelectorChains(learned: ElementSelector[], existing: ElementSelector[]): ElementSelector[] {
  const merged: ElementSelector[] = [];
  for (const selector of [...learned, ...existing]) {
    if (!merged.some((candidate) => sameSelector(candidate, selector))) {
      merged.push(selector);
    }
  }
  return merged;
}

function sameSelector(a: ElementSelector, b: ElementSelector): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function mergeStrings(existing: string[], learned: string[]): string[] {
  return [...new Set([...existing, ...learned])];
}

function elementNameFromSelector(selector: ElementSelector): string {
  const source = selector.kind === 'role' && selector.name
    ? `${selector.name} ${selector.value}`
    : `${selector.value} ${selector.kind}`;
  return toCamelCase(source);
}

function toCamelCase(value: string): string {
  const pascal = toPascalCase(value);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

function toPascalCase(value: string): string {
  return value
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}
