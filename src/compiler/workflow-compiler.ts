import type { Workflow, WorkflowStep } from "../schema/workflow";
import {
  AssertVisibleInstruction,
  ClickInstruction,
  FillInstruction,
  GotoInstruction,
  WaitInstruction,
  type ExecutableInstruction
} from "./instructions";

export interface CompiledWorkflow {
  id: string;
  title: string;
  application: string;
  version: string;
  sourceWorkflow: Workflow;
  instructions: ExecutableInstruction[];
}

export function compileWorkflow(workflow: Workflow): CompiledWorkflow {
  return {
    id: workflow.id,
    title: workflow.title,
    application: workflow.application,
    version: workflow.version,
    sourceWorkflow: workflow,
    instructions: workflow.steps.map(compileWorkflowStep)
  };
}

export function compileWorkflowStep(step: WorkflowStep): ExecutableInstruction {
  switch (step.action.type) {
    case "goto":
      return new GotoInstruction(step, step.action.url);

    case "click":
      return new ClickInstruction(step, step.action.locator);

    case "fill":
      return new FillInstruction(step, step.action.locator, step.action.value);

    case "wait":
      return new WaitInstruction(step, step.action.durationMs);

    case "assertVisible":
      return new AssertVisibleInstruction(
        step,
        step.action.locator,
        step.action.timeoutMs
      );

    default:
      return assertNever(step.action);
  }
}

function assertNever(value: never): never {
  throw new Error(`Unsupported workflow action: ${JSON.stringify(value)}`);
}
