import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { locatorToString } from "../executor/locator";
import {
  defaultLocatorResolver,
  stepUsesLocator,
  type LocatorResolver
} from "../resolver/locator-resolver";
import {
  parseWorkflowJson,
  type Workflow,
  type WorkflowStep
} from "../schema/workflow";
import { StagehandDiscoveryProvider } from "./stagehand-discovery-provider";
import {
  LocatorCandidateReportSchema,
  type LocatorCandidateReport,
  type LocatorCandidateStepResult,
  type LocatorDiscoveryProvider
} from "./types";

export interface DiscoverWorkflowOptions {
  outputPath?: string;
  headed?: boolean;
  storageStatePath?: string;
  locatorResolver?: LocatorResolver;
  discoveryProvider?: LocatorDiscoveryProvider;
  existingLocatorTimeoutMs?: number;
}

export interface DiscoverWorkflowResult {
  outputPath: string;
  report: LocatorCandidateReport;
}

const DEFAULT_VIEWPORT = {
  width: 1440,
  height: 900
};

export async function discoverWorkflowFile(
  workflowPath: string,
  options: DiscoverWorkflowOptions = {}
): Promise<DiscoverWorkflowResult> {
  const workflow = parseWorkflowJson(
    JSON.parse(await readFile(workflowPath, "utf8"))
  );
  const outputPath =
    options.outputPath ?? path.join(path.dirname(workflowPath), "locator-candidates.json");

  const report = await discoverWorkflow(workflow, workflowPath, outputPath, options);
  await writeReport(outputPath, report);

  return {
    outputPath,
    report
  };
}

export async function discoverWorkflow(
  workflow: Workflow,
  workflowPath: string,
  outputPath: string,
  options: DiscoverWorkflowOptions = {}
): Promise<LocatorCandidateReport> {
  const browser = await chromium.launch({
    headless: !options.headed
  });

  try {
    return await discoverInBrowser(browser, workflow, workflowPath, outputPath, options);
  } finally {
    await browser.close();
    const provider = options.discoveryProvider;
    if (provider instanceof StagehandDiscoveryProvider) {
      await provider.close();
    }
  }
}

async function discoverInBrowser(
  browser: Browser,
  workflow: Workflow,
  workflowPath: string,
  outputPath: string,
  options: DiscoverWorkflowOptions
): Promise<LocatorCandidateReport> {
  const storageStatePath =
    options.storageStatePath ?? path.join("playwright", ".auth", "user.json");
  const context = await browser.newContext({
    viewport: DEFAULT_VIEWPORT,
    ...(existsSync(storageStatePath) ? { storageState: storageStatePath } : {})
  });

  try {
    const page = await context.newPage();
    return await discoverWorkflowOnPage(page, workflow, workflowPath, outputPath, options);
  } finally {
    await context.close();
  }
}

export async function discoverWorkflowOnPage(
  page: Page,
  workflow: Workflow,
  workflowPath: string,
  outputPath: string,
  options: DiscoverWorkflowOptions = {}
): Promise<LocatorCandidateReport> {
  const locatorResolver = options.locatorResolver ?? defaultLocatorResolver;
  const discoveryProvider =
    options.discoveryProvider ?? new StagehandDiscoveryProvider();
  const steps: LocatorCandidateStepResult[] = [];

  for (const step of workflow.steps) {
    steps.push(
      await inspectStep(page, step, locatorResolver, discoveryProvider, options)
    );
  }

  return LocatorCandidateReportSchema.parse({
    generatedAt: new Date().toISOString(),
    workflowPath,
    outputPath,
    requiresHumanApproval: true,
    notes: [
      "Discovery never clicks, fills, submits, uploads, approves, trades, transfers, signs, deletes, or edits workflow.json.",
      "Candidates are suggestions only. A human must approve and copy an accepted locator into workflow.json."
    ],
    steps
  });
}

async function inspectStep(
  page: Page,
  step: WorkflowStep,
  locatorResolver: LocatorResolver,
  discoveryProvider: LocatorDiscoveryProvider,
  options: DiscoverWorkflowOptions
): Promise<LocatorCandidateStepResult> {
  switch (step.action.type) {
    case "goto":
      await page.goto(step.action.url, { waitUntil: "domcontentloaded" });
      return baseStepResult(step, "navigated");

    case "wait":
      await page.waitForTimeout(step.action.durationMs);
      return baseStepResult(step, "waited");

    case "click":
    case "fill":
    case "assertVisible":
      return inspectLocatorStep(
        page,
        step,
        locatorResolver,
        discoveryProvider,
        options
      );

    default:
      return assertNever(step.action);
  }
}

async function inspectLocatorStep(
  page: Page,
  step: WorkflowStep,
  locatorResolver: LocatorResolver,
  discoveryProvider: LocatorDiscoveryProvider,
  options: DiscoverWorkflowOptions
): Promise<LocatorCandidateStepResult> {
  if (!stepUsesLocator(step)) {
    return baseStepResult(step, "skipped_no_locator");
  }

  try {
    const resolution = await locatorResolver.resolve(page, step);
    await resolution.locator.first().waitFor({
      state: "visible",
      timeout: options.existingLocatorTimeoutMs ?? 1500
    });

    return {
      ...baseStepResult(step, "existing_locator_found"),
      existingLocator: locatorToString(resolution.locatorSpec)
    };
  } catch (error) {
    try {
      const candidates = await discoveryProvider.discover(step, page);
      return {
        ...baseStepResult(step, "candidates_generated"),
        failureReason: errorToMessage(error),
        candidates
      };
    } catch (discoveryError) {
      return {
        ...baseStepResult(step, "discovery_failed"),
        failureReason: errorToMessage(discoveryError)
      };
    }
  }
}

function baseStepResult(
  step: WorkflowStep,
  status: LocatorCandidateStepResult["status"]
): LocatorCandidateStepResult {
  return {
    stepId: step.id,
    actionType: step.action.type,
    risk: step.risk,
    status,
    candidates: []
  };
}

async function writeReport(
  outputPath: string,
  report: LocatorCandidateReport
): Promise<void> {
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function assertNever(value: never): never {
  throw new Error(`Unsupported workflow action: ${JSON.stringify(value)}`);
}
