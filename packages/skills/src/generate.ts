import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { validateSkill, type Skill } from './schema.js';

export interface GeneratePageObjectOptions {
  skillsImport?: string;
}

export interface BuildSkillPagesOptions extends GeneratePageObjectOptions {
  inDir: string;
  outDir: string;
}

export interface BuildSkillPagesResult {
  files: string[];
}

export async function buildSkillPages(options: BuildSkillPagesOptions): Promise<BuildSkillPagesResult> {
  const entries = await readdir(options.inDir, { withFileTypes: true });
  const skillFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.skill.json'))
    .map((entry) => entry.name)
    .sort();

  await mkdir(options.outDir, { recursive: true });

  const files: string[] = [];
  for (const fileName of skillFiles) {
    const skillPath = join(options.inDir, fileName);
    const rawSkill = JSON.parse(await readFile(skillPath, 'utf8')) as unknown;
    const skill = validateSkill(rawSkill);
    const outputPath = join(options.outDir, `${basename(fileName, '.skill.json')}.ts`);
    await writeFile(outputPath, generatePageObject(skill, options), 'utf8');
    files.push(outputPath);
  }

  return { files };
}

export function generatePageObject(skillInput: Skill, options: GeneratePageObjectOptions = {}): string {
  const skill = validateSkill(skillInput);
  const skillsImport = options.skillsImport ?? '@mywright/skills';
  const className = `${toPascalCase(skill.page)}Page`;
  const accessors = Object.entries(skill.elements)
    .map(([name, definition]) => {
      const propertyName = definition.collection ? pluralize(name) : name;
      const method = definition.collection ? 'collection' : 'element';
      return [
        `  get ${propertyName}() {`,
        `    return this.${method}('${name}');`,
        '  }',
      ].join('\n');
    })
    .join('\n\n');

  return [
    `import { SkillPage, type ScreenLike, type Skill, type SkillPageOptions } from '${skillsImport}';`,
    '',
    `const skill = ${JSON.stringify(skill, null, 2)} satisfies Skill;`,
    '',
    `export class ${className} extends SkillPage {`,
    '  static readonly skill = skill;',
    '',
    '  constructor(screen: ScreenLike, options?: SkillPageOptions) {',
    `    super(screen, ${className}.skill, options);`,
    '  }',
    '',
    accessors,
    '',
    '  override async assertOnPage(): Promise<void> {',
    '    await super.assertOnPage();',
    '  }',
    '}',
    '',
  ].filter((line) => line !== undefined).join('\n');
}

function toPascalCase(value: string): string {
  return value
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function pluralize(value: string): string {
  if (value.endsWith('y')) {
    return `${value.slice(0, -1)}ies`;
  }
  if (value.endsWith('s')) {
    return value;
  }
  if (value.endsWith('Badge')) {
    return `${value.slice(0, -5)}Badges`;
  }
  return `${value}s`;
}
