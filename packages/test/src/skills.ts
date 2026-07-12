import { SkillPage, type DriftEvent, type ScreenLike, type Skill, type SkillPageOptions } from '@mywright/skills';

export type SkillPageFactory = (skill: Skill, options?: SkillPageOptions) => SkillPage;

export function createSkillPageFactory(
  screen: ScreenLike,
  annotations: Array<{ type: string; description?: string }> = [],
): SkillPageFactory {
  return (skill, options = {}) => new SkillPage(screen, skill, {
    ...options,
    onDrift: (event) => {
      annotations.push({
        type: 'skill.drift',
        description: driftDescription(event),
      });
      options.onDrift?.(event);
    },
  });
}

function driftDescription(event: DriftEvent): string {
  return `${event.app}/${event.page}/${event.element} used selector #${event.chainIndex}`;
}
