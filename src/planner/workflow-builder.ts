import {
  parseWorkflowJson,
  type Workflow,
  type WorkflowLocator
} from "../schema/workflow";
import type {
  PlannerLocator,
  PlannerOutput,
  PlannerStep
} from "./planner-schema";

export interface PlannerReviewReport {
  sourcePath: string;
  generatedPath: string;
  overall_needs_review: boolean;
  steps: PlannerReviewStep[];
}

export interface PlannerReviewStep {
  id: string;
  title: string;
  voice: string;
  needs_review: boolean;
  review_reason: string;
  risk: "safe" | "review" | "high";
  action_type: string;
}

export function plannerOutputToWorkflow(plan: PlannerOutput): Workflow {
  return parseWorkflowJson({
    id: plan.id,
    title: plan.title,
    application: plan.application,
    environment: plan.environment,
    dataPolicy: plan.dataPolicy,
    version: plan.version,
    steps: plan.steps.map(plannerStepToWorkflowStep)
  });
}

export function buildPlannerReviewReport(
  plan: PlannerOutput,
  sourcePath: string,
  generatedPath: string
): PlannerReviewReport {
  const steps = plan.steps.map((step) => ({
    id: step.id,
    title: step.title,
    voice: step.voice,
    needs_review: step.needs_review,
    review_reason: step.review_reason,
    risk: step.risk,
    action_type: step.action.type
  }));

  return {
    sourcePath,
    generatedPath,
    overall_needs_review: steps.some((step) => step.needs_review),
    steps
  };
}

function plannerStepToWorkflowStep(step: PlannerStep) {
  return {
    id: step.id,
    title: step.title,
    narration: step.voice,
    risk: step.risk,
    pauseAfterMs: step.pauseAfterMs,
    action: normalizeAction(step.action)
  };
}

function normalizeAction(action: PlannerStep["action"]) {
  switch (action.type) {
    case "goto":
    case "wait":
      return action;

    case "click":
    case "assertVisible":
      return {
        ...action,
        locator: normalizeLocator(action.locator)
      };

    case "fill":
      return {
        ...action,
        locator: normalizeLocator(action.locator)
      };

    default:
      return assertNever(action);
  }
}

function normalizeLocator(locator: PlannerLocator): WorkflowLocator {
  if (locator.type === "placeholder") {
    return {
      type: "text",
      text: `TODO: ${locator.text}`,
      exact: false
    };
  }

  return locator;
}

function assertNever(value: never): never {
  throw new Error(`Unsupported planner value: ${JSON.stringify(value)}`);
}
