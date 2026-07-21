import type { Locator, Page } from "playwright";
import type { WorkflowLocator, WorkflowStep } from "../schema/workflow";
import {
  locatorToString,
  resolveLocator as resolveWorkflowLocator
} from "../executor/locator";

export type LocatorResolutionSource = "workflow" | "fallback";

export interface LocatorResolution {
  locator: Locator;
  locatorSpec: WorkflowLocator;
  source: LocatorResolutionSource;
  stepId: string;
  description: string;
}

export interface LocatorRecoveryContext {
  page: Page;
  step: WorkflowStep;
  previousResolution: LocatorResolution;
  error: unknown;
}

export interface LocatorResolver {
  resolve(page: Page, step: WorkflowStep): Promise<LocatorResolution>;
  resolveAfterFailure?(
    context: LocatorRecoveryContext
  ): Promise<LocatorResolution | null>;
}

export class StaticWorkflowLocatorResolver implements LocatorResolver {
  async resolve(page: Page, step: WorkflowStep): Promise<LocatorResolution> {
    const locatorSpec = getRequiredLocatorSpec(step);

    return {
      locator: resolveWorkflowLocator(page, locatorSpec),
      locatorSpec,
      source: "workflow",
      stepId: step.id,
      description: locatorToString(locatorSpec)
    };
  }
}

export const defaultLocatorResolver = new StaticWorkflowLocatorResolver();

export async function resolveLocator(
  page: Page,
  step: WorkflowStep,
  resolver: LocatorResolver = defaultLocatorResolver
): Promise<LocatorResolution> {
  return resolver.resolve(page, step);
}

export function stepUsesLocator(step: WorkflowStep): boolean {
  return getStepLocatorSpec(step) !== null;
}

export function getStepLocatorSpec(step: WorkflowStep): WorkflowLocator | null {
  switch (step.action.type) {
    case "click":
    case "fill":
    case "assertVisible":
      return step.action.locator;

    case "goto":
    case "wait":
      return null;

    default:
      return assertNever(step.action);
  }
}

export function getRequiredLocatorSpec(step: WorkflowStep): WorkflowLocator {
  const locator = getStepLocatorSpec(step);

  if (!locator) {
    throw new Error(
      `Step ${step.id} with action ${step.action.type} does not use a locator.`
    );
  }

  return locator;
}

function assertNever(value: never): never {
  throw new Error(`Unsupported workflow action: ${JSON.stringify(value)}`);
}
