import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser } from "playwright";
import {
  compileWorkflow,
  instructionToStepSummary,
  type CompiledWorkflow
} from "../compiler";
import type { LocatorResolver } from "../resolver/locator-resolver";
import {
  assertNoHighRiskSteps,
  parseWorkflowJson,
  type Workflow,
  type WorkflowStep
} from "../schema/workflow";
import { locatorToString } from "./locator";
import {
  createExecutionReportPath,
  errorToMessage,
  ExecutionReportBuilder,
  writeExecutionReport,
  type ExecutionReport
} from "./execution-report";
import { executeInstruction } from "./step-executor";

export interface RunWorkflowOptions {
  dryRun?: boolean;
  headed?: boolean;
  outputDir?: string;
  reportDir?: string;
  reportPath?: string;
  storageStatePath?: string;
  locatorResolver?: LocatorResolver;
}

export interface RunWorkflowResult {
  workflowId: string;
  dryRun: boolean;
  steps: string[];
  videoPath?: string;
  reportPath?: string;
  report?: ExecutionReport;
}

export class WorkflowExecutionError extends Error {
  readonly reportPath?: string;
  readonly report?: ExecutionReport;

  constructor(
    message: string,
    options: {
      cause: unknown;
      reportPath?: string;
      report?: ExecutionReport;
    }
  ) {
    super(message);
    this.name = "WorkflowExecutionError";
    this.reportPath = options.reportPath;
    this.report = options.report;
    (this as { cause?: unknown }).cause = options.cause;
  }
}

const DEFAULT_VIEWPORT = {
  width: 1440,
  height: 900
};

export async function loadWorkflowFromFile(filePath: string): Promise<Workflow> {
  const raw = await readFile(filePath, "utf8");
  return parseWorkflowJson(JSON.parse(raw));
}

export async function runWorkflowFile(
  filePath: string,
  options: RunWorkflowOptions = {}
): Promise<RunWorkflowResult> {
  const workflow = await loadWorkflowFromFile(filePath);
  return runWorkflow(workflow, options);
}

export async function runWorkflow(
  workflow: Workflow,
  options: RunWorkflowOptions = {}
): Promise<RunWorkflowResult> {
  assertNoHighRiskSteps(workflow);

  const compiledWorkflow = compileWorkflow(workflow);
  const stepSummaries = compiledWorkflow.instructions.map(instructionToStepSummary);

  if (options.dryRun) {
    return {
      workflowId: workflow.id,
      dryRun: true,
      steps: stepSummaries
    };
  }

  const outputDir = options.outputDir ?? path.join("outputs", "recordings");
  await mkdir(outputDir, { recursive: true });

  const browser = await chromium.launch({
    headless: !options.headed
  });

  try {
    return await runInBrowser(
      browser,
      compiledWorkflow,
      outputDir,
      stepSummaries,
      options
    );
  } finally {
    await browser.close();
  }
}

async function runInBrowser(
  browser: Browser,
  workflow: CompiledWorkflow,
  outputDir: string,
  stepSummaries: string[],
  options: RunWorkflowOptions
): Promise<RunWorkflowResult> {
  const storageStatePath =
    options.storageStatePath ?? path.join("playwright", ".auth", "user.json");

  const context = await browser.newContext({
    viewport: DEFAULT_VIEWPORT,
    recordVideo: {
      dir: outputDir,
      size: DEFAULT_VIEWPORT
    },
    ...(existsSync(storageStatePath) ? { storageState: storageStatePath } : {})
  });

  const page = await context.newPage();
  let videoPath: string | undefined;
  let report: ExecutionReport | undefined;
  let reportPath: string | undefined;
  let executionError: unknown;
  const reportBuilder = new ExecutionReportBuilder(workflow);

  try {
    for (const instruction of workflow.instructions) {
      const startedStep = reportBuilder.startStep(instruction);

      try {
        await executeInstruction(page, instruction, {
          locatorResolver: options.locatorResolver
        });
        reportBuilder.finishStepSuccess(startedStep);
      } catch (error) {
        executionError = error;
        reportBuilder.finishStepFailure(startedStep, error);
        break;
      }
    }
  } finally {
    const video = page.video();
    await context.close();
    if (video) {
      videoPath = await video.path();
    }

    report = reportBuilder.finalize(
      executionError ? "failed" : "success",
      videoPath
    );
    reportPath =
      options.reportPath ??
      createExecutionReportPath(workflow, options.reportDir);
    await writeExecutionReport(reportPath, report);
  }

  if (executionError) {
    throw new WorkflowExecutionError(
      `Workflow ${workflow.id} failed: ${errorToMessage(executionError)}`,
      {
        cause: executionError,
        report,
        reportPath
      }
    );
  }

  return {
    workflowId: workflow.id,
    dryRun: false,
    steps: stepSummaries,
    videoPath,
    reportPath,
    report
  };
}

export function describeStepAction(step: WorkflowStep): string {
  switch (step.action.type) {
    case "goto":
      return `go to ${step.action.url}`;
    case "click":
      return `click ${locatorToString(step.action.locator)}`;
    case "fill":
      return `fill ${locatorToString(step.action.locator)}`;
    case "wait":
      return `wait ${step.action.durationMs}ms`;
    case "assertVisible":
      return `assert visible ${locatorToString(step.action.locator)}`;
    default:
      throw new Error(`Unsupported action in step ${step.id}`);
  }
}
