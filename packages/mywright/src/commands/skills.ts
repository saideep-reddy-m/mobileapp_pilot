import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildSkillPages, learnSkillsFromRecording, mergeLearnedSkill, parseRecordingJsonl, validateSkill, type Skill } from '@mywright/skills';

export interface SkillsBuildOptions {
  inDir: string;
  outDir: string;
}

export interface SkillsLearnOptions {
  app: string;
  recordingId: string;
  recordingPath: string;
  pageNamesPath: string;
  outDir: string;
}

export async function runSkillsBuild(options: SkillsBuildOptions): Promise<string[]> {
  const result = await buildSkillPages(options);
  return result.files.map((file) => `generated ${file}`);
}

export async function runSkillsLearn(options: SkillsLearnOptions): Promise<string[]> {
  const [recordingJsonl, pageNamesJson] = await Promise.all([
    readFile(options.recordingPath, 'utf8'),
    readFile(options.pageNamesPath, 'utf8'),
  ]);
  const pageNameByStructureHash = parsePageNameMap(pageNamesJson);
  const result = learnSkillsFromRecording({
    app: options.app,
    recordingId: options.recordingId,
    steps: parseRecordingJsonl(recordingJsonl),
    pageNameByStructureHash,
  });

  if (result.unmappedStructureHashes.length > 0) {
    throw new Error(`Missing page names for structure hashes: ${result.unmappedStructureHashes.join(', ')}`);
  }

  await mkdir(options.outDir, { recursive: true });
  const messages: string[] = [];
  for (const skill of result.skills) {
    const path = join(options.outDir, `${skill.page}.skill.json`);
    const existing = await readSkillIfExists(path);
    const output = existing ? mergeLearnedSkill(existing, skill) : skill;
    await writeFile(path, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
    messages.push(`learned ${path}`);
  }
  return messages;
}

async function readSkillIfExists(path: string): Promise<Skill | null> {
  try {
    return validateSkill(JSON.parse(await readFile(path, 'utf8')) as unknown);
  } catch (err) {
    if (isNotFoundError(err)) return null;
    throw err;
  }
}

function parsePageNameMap(json: string): Record<string, string> {
  const input = JSON.parse(json) as unknown;
  if (input == null || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('page names file must be a JSON object of structureHash -> pageName');
  }
  for (const [hash, pageName] of Object.entries(input)) {
    if (typeof pageName !== 'string' || pageName.length === 0) {
      throw new Error(`page name for ${hash} must be a non-empty string`);
    }
  }
  return input as Record<string, string>;
}

function isNotFoundError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === 'ENOENT';
}
