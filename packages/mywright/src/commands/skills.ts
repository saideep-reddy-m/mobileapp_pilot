import { buildSkillPages } from '@mywright/skills';

export interface SkillsBuildOptions {
  inDir: string;
  outDir: string;
}

export async function runSkillsBuild(options: SkillsBuildOptions): Promise<string[]> {
  const result = await buildSkillPages(options);
  return result.files.map((file) => `generated ${file}`);
}
