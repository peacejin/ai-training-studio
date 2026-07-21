export {
  StaticWorkflowLocatorResolver,
  defaultLocatorResolver,
  getRequiredLocatorSpec,
  getStepLocatorSpec,
  resolveLocator,
  stepUsesLocator
} from "./locator-resolver";

export type {
  LocatorRecoveryContext,
  LocatorResolution,
  LocatorResolutionSource,
  LocatorResolver
} from "./locator-resolver";
