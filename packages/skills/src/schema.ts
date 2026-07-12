const SELECTOR_KINDS = ['testId', 'role', 'label', 'text', 'placeholder', 'type'] as const;

export type ElementSelectorKind = typeof SELECTOR_KINDS[number];

export type ElementSelector =
  | { kind: 'testId'; value: string }
  | { kind: 'role'; value: string; name?: string; nameHint?: string }
  | { kind: 'label'; value: string; exact?: boolean }
  | { kind: 'text'; value: string; regex?: boolean; exact?: boolean }
  | { kind: 'placeholder'; value: string; exact?: boolean }
  | { kind: 'type'; value: string };

export interface PageSignature {
  anyOf?: ElementSelector[];
  textAnchors?: string[];
  structureHash?: string;
}

export interface ElementDefinition {
  chain: ElementSelector[];
  collection?: boolean;
  stability?: number;
  lastSeen?: string;
}

export type ActionStep =
  | { tap: string; nth?: number | string }
  | { tap: ElementSelector; nth?: number | string };

export interface ActionDefinition {
  params?: string[];
  steps: ActionStep[];
  transitionsTo?: string;
}

export type SkillElementMap = Record<string, ElementDefinition>;
export type SkillActionMap = Record<string, ActionDefinition>;

export interface Skill {
  app: string;
  page: string;
  version: number;
  signature: PageSignature;
  elements: SkillElementMap;
  actions?: SkillActionMap;
  provenance?: {
    recordings?: string[];
    visits?: number;
  };
}

export class SkillValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SkillValidationError';
  }
}

export function validateSkill(input: unknown): Skill {
  const skill = expectRecord(input, 'skill') as Partial<Skill>;

  expectString(skill.app, 'app');
  expectString(skill.page, 'page');
  const version = skill.version;
  if (!Number.isInteger(version) || version === undefined || version < 1) {
    throw new SkillValidationError('version must be a positive integer');
  }

  validateSignature(skill.signature, 'signature');
  validateElements(skill.elements, 'elements');

  return skill as Skill;
}

function validateSignature(input: unknown, path: string): void {
  const signature = expectRecord(input, path) as PageSignature;

  if (signature.anyOf !== undefined) {
    expectArray(signature.anyOf, `${path}.anyOf`);
    signature.anyOf.forEach((selector, index) => validateSelector(selector, `${path}.anyOf[${index}]`));
  }

  if (signature.textAnchors !== undefined) {
    expectStringArray(signature.textAnchors, `${path}.textAnchors`);
  }

  if (signature.structureHash !== undefined) {
    expectString(signature.structureHash, `${path}.structureHash`);
  }
}

function validateElements(input: unknown, path: string): void {
  const elements = expectRecord(input, path) as SkillElementMap;
  for (const [name, definition] of Object.entries(elements)) {
    const elementPath = `${path}.${name}`;
    const element = expectRecord(definition, elementPath) as Partial<ElementDefinition>;
    const chain = expectArray(element.chain, `${elementPath}.chain`);
    if (chain.length === 0) {
      throw new SkillValidationError(`${elementPath}.chain must contain at least one selector`);
    }
    chain.forEach((selector, index) => validateSelector(selector, `${elementPath}.chain[${index}]`));
  }
}

function validateSelector(input: unknown, path: string): void {
  const selector = expectRecord(input, path) as Partial<ElementSelector>;
  if (!SELECTOR_KINDS.includes(selector.kind as ElementSelectorKind)) {
    throw new SkillValidationError(`${path}.kind must be one of ${SELECTOR_KINDS.join(', ')}`);
  }
  expectString(selector.value, `${path}.value`);
}

function expectRecord(input: unknown, path: string): Record<string, unknown> {
  if (input == null || typeof input !== 'object' || Array.isArray(input)) {
    throw new SkillValidationError(`${path} must be an object`);
  }
  return input as Record<string, unknown>;
}

function expectArray(input: unknown, path: string): unknown[] {
  if (!Array.isArray(input)) {
    throw new SkillValidationError(`${path} must be an array`);
  }
  return input;
}

function expectStringArray(input: unknown, path: string): void {
  expectArray(input, path).forEach((item, index) => expectString(item, `${path}[${index}]`));
}

function expectString(input: unknown, path: string): void {
  if (typeof input !== 'string' || input.length === 0) {
    throw new SkillValidationError(`${path} must be a non-empty string`);
  }
}
