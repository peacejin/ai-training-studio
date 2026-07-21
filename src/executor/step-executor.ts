import type { Page } from "playwright";
import {
  compileWorkflowStep,
  type ExecutableInstruction
} from "../compiler";
import type { WorkflowStep } from "../schema/workflow";
import {
  defaultLocatorResolver,
  type LocatorResolver
} from "../resolver/locator-resolver";

export interface ExecuteWorkflowStepOptions {
  locatorResolver?: LocatorResolver;
}

export async function executeWorkflowStep(
  page: Page,
  step: WorkflowStep,
  options: ExecuteWorkflowStepOptions = {}
): Promise<void> {
  await executeInstruction(page, compileWorkflowStep(step), options);
}

export async function executeInstruction(
  page: Page,
  instruction: ExecutableInstruction,
  options: ExecuteWorkflowStepOptions = {}
): Promise<void> {
  const locatorResolver = options.locatorResolver ?? defaultLocatorResolver;

  if (instruction.pauseBeforeMs > 0) {
    await page.waitForTimeout(instruction.pauseBeforeMs);
  }

  await instruction.execute({
    page,
    locatorResolver
  });

  if (instruction.pauseAfterMs > 0) {
    await page.waitForTimeout(instruction.pauseAfterMs);
  }
}
