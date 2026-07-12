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
  elementNameByLocatorKey?: Record<string, string>
  actionNameByElementName?: Record<string, string>
}

export interface LearnSkillsResult {
  skills: Skill[]
  unmappedStructureHashes: string[]
}

export interface LearningReviewPage {
  structureHash: string
  suggestedName: string
  visits: number
  firstSeenSequence: number
  textAnchors: string[]
}

export interface LearningReview {
  pages: LearningReviewPage[]
  elements: LearningReviewElement[]
  actions: LearningReviewAction[]
  pageNameByStructureHash: Record<string, string>
  elementNameByLocatorKey: Record<string, string>
  actionNameByElementName: Record<string, string>
}

export interface LearningReviewElement {
  locatorKey: string
  locator: ElementSelector
  suggestedName: string
  firstSeenSequence: number
}

export interface LearningReviewAction {
  elementName: string
  suggestedName: string
  fromStructureHash: string
  toStructureHash?: string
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
    mineTapTarget(accumulator, step, options);
  }

  return {
    skills: [...pages.values()].map((page) => toSkill(options, page)),
    unmappedStructureHashes: [...unmappedStructureHashes].sort(),
  };
}

export function createLearningReview(steps: RecordedStepInput[]): LearningReview {
  const pages = new Map<string, LearningReviewPage>();
  const elements = new Map<string, LearningReviewElement>();
  const actions = new Map<string, LearningReviewAction>();

  for (const step of steps) {
    addReviewSnapshot(pages, step.before.tree, step.sequence);
    addReviewSnapshot(pages, step.after.tree, step.sequence);
    addReviewInteraction(elements, actions, step);
  }

  const orderedPages = [...pages.values()].sort((a, b) => a.firstSeenSequence - b.firstSeenSequence);
  const orderedElements = [...elements.values()].sort((a, b) => a.firstSeenSequence - b.firstSeenSequence);
  const orderedActions = [...actions.values()].sort((a, b) => a.elementName.localeCompare(b.elementName));
  return {
    pages: orderedPages,
    elements: orderedElements,
    actions: orderedActions,
    pageNameByStructureHash: Object.fromEntries(
      orderedPages.map((page) => [page.structureHash, page.suggestedName]),
    ),
    elementNameByLocatorKey: Object.fromEntries(
      orderedElements.map((element) => [element.locatorKey, element.suggestedName]),
    ),
    actionNameByElementName: Object.fromEntries(
      orderedActions.map((action) => [action.elementName, action.suggestedName]),
    ),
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

export function locatorReviewKey(selector: ElementSelector): string {
  switch (selector.kind) {
    case 'role':
      return `role:${selector.value}:${selector.name ?? ''}`;
    case 'label':
      return `label:${selector.value}`;
    case 'text':
      return `text:${selector.value}`;
    case 'placeholder':
      return `placeholder:${selector.value}`;
    case 'testId':
      return `testId:${selector.value}`;
    case 'type':
      return `type:${selector.value}`;
  }
}

function addReviewSnapshot(pages: Map<string, LearningReviewPage>, tree: ViewNode[], sequence: number): void {
  const structureHash = computeStructureHash(tree);
  const existing = pages.get(structureHash);
  if (existing) {
    existing.visits += 1;
    return;
  }

  const textAnchors = extractTextAnchors(tree);
  pages.set(structureHash, {
    structureHash,
    suggestedName: slugify(textAnchors[0] ?? `page ${pages.size + 1}`),
    visits: 1,
    firstSeenSequence: sequence,
    textAnchors,
  });
}

function addReviewInteraction(
  elements: Map<string, LearningReviewElement>,
  actions: Map<string, LearningReviewAction>,
  step: RecordedStepInput,
): void {
  if (step.action.type !== 'tap' || !step.target?.locator) return;

  const locatorKey = locatorReviewKey(step.target.locator);
  const elementName = elementNameFromSelector(step.target.locator);
  if (!elements.has(locatorKey)) {
    elements.set(locatorKey, {
      locatorKey,
      locator: step.target.locator,
      suggestedName: elementName,
      firstSeenSequence: step.sequence,
    });
  }

  if (!actions.has(elementName)) {
    actions.set(elementName, {
      elementName,
      suggestedName: `tap${toPascalCase(elementName)}`,
      fromStructureHash: computeStructureHash(step.before.tree),
      toStructureHash: computeStructureHash(step.after.tree),
    });
  }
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
  options: LearnSkillsOptions,
): void {
  if (step.action.type !== 'tap' || !step.target?.locator) {
    return;
  }

  const locatorKey = locatorReviewKey(step.target.locator);
  const elementName = options.elementNameByLocatorKey?.[locatorKey] ?? elementNameFromSelector(step.target.locator);
  page.elements[elementName] = {
    chain: [step.target.locator],
    stability: 1,
    lastSeen: step.timestamp.slice(0, 10),
  };

  const afterHash = computeStructureHash(step.after.tree);
  const transitionsTo = options.pageNameByStructureHash[afterHash];
  const actionName = options.actionNameByElementName?.[elementName] ?? `tap${toPascalCase(elementName)}`;
  page.actions[actionName] = {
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

function extractTextAnchors(tree: ViewNode[]): string[] {
  const anchors: string[] = [];
  function walk(nodes: ViewNode[], depth: number): void {
    for (const node of nodes) {
      const text = node.label ?? node.text ?? (node.value != null ? String(node.value) : undefined);
      if (text && isAnchorNode(node, depth) && !anchors.includes(text)) {
        anchors.push(text);
      }
      if (depth < 2) walk(node.children, depth + 1);
    }
  }
  walk(tree, 0);
  return anchors.slice(0, 5);
}

function isAnchorNode(node: ViewNode, depth: number): boolean {
  const type = node.type.toLowerCase();
  if (type.includes('navigation') || type.includes('toolbar') || type.includes('header')) return true;
  if (type.includes('button')) return true;
  return depth <= 1 && (type.includes('title') || type.includes('statictext') || type.includes('textview'));
}

function slugify(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'page';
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
