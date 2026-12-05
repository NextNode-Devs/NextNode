export {
  getDocumentLink,
  getMyProjects,
  getProject,
  listDocuments,
  searchProjects,
  setProjectStar,
  type ApiGetter,
} from "./api/project-api";
export {
  hasProjectFilters,
  NO_PROJECT_FILTERS,
  normalizeTech,
  parseProjectParams,
  projectQuery,
  type ProjectFilters,
} from "./lib/project-params";
export {
  draftFrom,
  EMPTY_DRAFT,
  fieldErrorsFromApi,
  parseBudget,
  saveFailureFrom,
  toRequestBody,
  validateDraft,
  type FieldErrors,
  type ProjectDraft,
} from "./model/draft";
export {
  KIND_LABEL,
  PROJECT_LIMITS,
  projectHref,
  STATUS_LABEL,
  techStackLabel,
  type MyProject,
  type Person,
  type Project,
  type ProjectCard as ProjectCardData,
  type ProjectKind,
  type ProjectPage,
  type ProjectStatus,
  type RequirementDocument,
  type ViewerAction,
} from "./model/project";
// NN-32 (#88, A5 #179): dashboard roles and needs attention.
export {
  PROJECT_ROLE_LABEL,
  PROJECT_ROLES,
  type AttentionItem,
  type AttentionKind,
  type DashboardProject,
  type ProjectRole,
} from "./model/dashboard";
// Prototype sample data: import only from Phase 2 prototype screens.
export {
  CLOSING_SAMPLE_SITUATIONS,
  SAMPLE_ARCHIVED_CONVERSATIONS,
  sampleClosing,
  type ArchivedConversation,
  type ArchivedMessage,
  type ClosingSampleSituation,
} from "./model/sample";
// Phase 2 prototype (NN-17 #97): final approval and archiving.
export {
  approvedMilestones,
  closingStage,
  finalApprovalSteps,
  type ClosingMilestone,
  type ClosingStage,
  type ProjectClosing,
} from "./model/closing";
export { ProjectRoleBadge } from "./ui/project-role-badge";
// Phase 2 prototype (#93): the "To be defined" legal terms.
export { LegalTerms, LegalTermsCard } from "./ui/legal-terms";
export { KindBadge, ProposedBudget, StatusBadge, TechStack } from "./ui/project-bits";
export { ProjectCard } from "./ui/project-card";
// NN-44 (#187): client stars on developer projects.
export { cardStarText, starCountText, type StarResult, type StarState } from "./model/stars";
export { StarCount } from "./ui/star-count";
export { ProjectForm, type SaveFailure, type TechStackInputProps } from "./ui/project-form";
