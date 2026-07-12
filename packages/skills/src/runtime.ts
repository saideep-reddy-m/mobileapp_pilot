import type { ViewNode } from '@mywright/protocol';
import { validateSkill, type ElementSelector, type Skill } from './schema.js';

export interface LocatorLike {
  count(): Promise<number>;
  getText(opts?: { timeout?: number }): Promise<string>;
  tap?(opts?: { timeout?: number }): Promise<void>;
  all?(): Promise<LocatorLike[]>;
}

export interface ScreenLike {
  viewTree(): Promise<ViewNode[]>;
  getByLabel(label: string, opts?: { exact?: boolean }): LocatorLike;
  getByTestId(testId: string): LocatorLike;
  getByText(text: string | RegExp, opts?: { exact?: boolean }): LocatorLike;
  getByType(type: string): LocatorLike;
  getByRole(role: string, opts?: { name?: string | RegExp }): LocatorLike;
  getByPlaceholder(placeholder: string, opts?: { exact?: boolean }): LocatorLike;
}

export interface DriftEvent {
  app: string;
  page: string;
  element: string;
  chainIndex: number;
  selector: ElementSelector;
}

export interface SkillPageOptions {
  onDrift?: (event: DriftEvent) => void;
}

export interface ResolvedSkillLocator {
  locator: LocatorLike;
  chainIndex: number;
  selector: ElementSelector;
}

export class SkillPageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SkillPageError';
  }
}

export class SkillPage {
  readonly skill: Skill;

  constructor(
    readonly screen: ScreenLike,
    skill: Skill,
    private readonly options: SkillPageOptions = {},
  ) {
    this.skill = validateSkill(skill);
  }

  element(name: string): SkillLocator {
    return new SkillLocator(this, name);
  }

  collection(name: string): SkillLocator {
    return this.element(name);
  }

  async assertOnPage(): Promise<void> {
    const failures: string[] = [];
    const { signature } = this.skill;

    if (signature.anyOf && signature.anyOf.length > 0) {
      const matched = await matchesAnySelector(this.screen, signature.anyOf);
      if (!matched) {
        failures.push('no signature selector matched');
      }
    }

    if (signature.textAnchors && signature.textAnchors.length > 0) {
      const treeText = accessibleTreeText(await this.screen.viewTree()).toLowerCase();
      const matchedAnchors = signature.textAnchors.filter((anchor) => treeText.includes(anchor.toLowerCase()));
      const requiredAnchors = Math.min(2, signature.textAnchors.length);
      if (matchedAnchors.length < requiredAnchors) {
        failures.push(`matched ${matchedAnchors.length}/${requiredAnchors} required text anchors`);
      }
    }

    if (failures.length > 0) {
      throw new SkillPageError(`${this.skill.page} signature did not match: ${failures.join('; ')}`);
    }
  }

  _locatorFor(selector: ElementSelector): LocatorLike {
    return selectorToLocator(this.screen, selector);
  }

  _emitDrift(event: DriftEvent): void {
    this.options.onDrift?.(event);
  }
}

export class SkillLocator {
  constructor(
    private readonly page: SkillPage,
    readonly name: string,
  ) {}

  async resolve(): Promise<ResolvedSkillLocator> {
    const definition = this.page.skill.elements[this.name];
    if (!definition) {
      throw new SkillPageError(`${this.page.skill.page} has no element named "${this.name}"`);
    }

    for (const [chainIndex, selector] of definition.chain.entries()) {
      const locator = this.page._locatorFor(selector);
      if (await locator.count() > 0) {
        if (chainIndex > 0) {
          this.page._emitDrift({
            app: this.page.skill.app,
            page: this.page.skill.page,
            element: this.name,
            chainIndex,
            selector,
          });
        }
        return { locator, chainIndex, selector };
      }
    }

    throw new SkillPageError(`${this.page.skill.page}.${this.name} did not match any selector in its chain`);
  }

  async count(): Promise<number> {
    return (await this.resolve()).locator.count();
  }

  async getText(opts?: { timeout?: number }): Promise<string> {
    return (await this.resolve()).locator.getText(opts);
  }

  async tap(opts?: { timeout?: number }): Promise<void> {
    const locator = (await this.resolve()).locator;
    if (!locator.tap) {
      throw new SkillPageError(`${this.page.skill.page}.${this.name} resolved locator does not support tap`);
    }
    await locator.tap(opts);
  }
}

async function matchesAnySelector(screen: ScreenLike, selectors: ElementSelector[]): Promise<boolean> {
  for (const selector of selectors) {
    if (await selectorToLocator(screen, selector).count() > 0) {
      return true;
    }
  }
  return false;
}

function selectorToLocator(screen: ScreenLike, selector: ElementSelector): LocatorLike {
  switch (selector.kind) {
    case 'testId':
      return screen.getByTestId(selector.value);
    case 'role':
      return screen.getByRole(selector.value, { name: selector.name ?? selector.nameHint });
    case 'label':
      return screen.getByLabel(selector.value, { exact: selector.exact });
    case 'text':
      return screen.getByText(selector.regex ? regexFromSkillText(selector.value) : selector.value, { exact: selector.exact });
    case 'placeholder':
      return screen.getByPlaceholder(selector.value, { exact: selector.exact });
    case 'type':
      return screen.getByType(selector.value);
  }
}

function regexFromSkillText(value: string): RegExp {
  if (value.startsWith('(?i)')) {
    return new RegExp(value.slice(4), 'i');
  }
  return new RegExp(value);
}

function accessibleTreeText(nodes: ViewNode[]): string {
  return nodes.map((node) => [
    node.type,
    node.label,
    node.text,
    node.value,
    node.placeholder,
    node.identifier,
    node.resourceId,
    accessibleTreeText(node.children),
  ].filter(Boolean).join(' ')).join(' ');
}
