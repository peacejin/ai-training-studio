export {
  LocatorCandidateReportSchema,
  LocatorCandidateStepResultSchema,
  CandidateLocatorSchema
} from "./types";

export type {
  CandidateLocator,
  LocatorCandidateReport,
  LocatorCandidateStepResult,
  LocatorDiscoveryProvider
} from "./types";

export {
  StagehandDiscoveryProvider,
  buildObserveInstruction
} from "./stagehand-discovery-provider";
export type {
  StagehandDiscoveryProviderOptions,
  StagehandLike
} from "./stagehand-discovery-provider";

export {
  discoverWorkflow,
  discoverWorkflowFile,
  discoverWorkflowOnPage
} from "./discovery-runner";
export type {
  DiscoverWorkflowOptions,
  DiscoverWorkflowResult
} from "./discovery-runner";
