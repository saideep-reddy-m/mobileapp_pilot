export {
  SkillValidationError,
  validateSkill,
  type ActionDefinition,
  type ActionStep,
  type ElementDefinition,
  type ElementSelector,
  type PageSignature,
  type Skill,
  type SkillActionMap,
  type SkillElementMap,
} from './schema.js';
export {
  buildSkillPages,
  generatePageObject,
  type BuildSkillPagesOptions,
  type BuildSkillPagesResult,
  type GeneratePageObjectOptions,
} from './generate.js';
export {
  buildNavigationGraph,
  findNavigationRoute,
  type NavigationEdge,
  type NavigationGraph,
} from './graph.js';
export {
  computeStructureHash,
  createLearningReview,
  learnSkillsFromRecording,
  locatorReviewKey,
  mergeLearnedSkill,
  parseRecordingJsonl,
  type LearningReview,
  type LearningReviewAction,
  type LearningReviewElement,
  type LearningReviewPage,
  type LearnSkillsOptions,
  type LearnSkillsResult,
  type RecordedActionInput,
  type RecordedSnapshotInput,
  type RecordedStepInput,
  type RecordedTargetInput,
} from './learner.js';
export {
  SkillLocator,
  SkillPage,
  SkillPageError,
  type DriftEvent,
  type LocatorLike,
  type ResolvedSkillLocator,
  type ScreenLike,
  type SkillPageOptions,
} from './runtime.js';
