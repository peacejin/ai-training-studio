import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PlannerModelClient } from "./openai-client";
import { createOpenAIPlannerClient } from "./openai-client";
import { createUnifiedDiff } from "./diff";
import {
  buildPlannerReviewReport,
  plannerOutputToWorkflow
} from "./workflow-builder";

export interface PlanWorkflowFileOptions {
  outputPath?: string;
  referencePath?: string;
  reviewOutputPath?: string;
  diffOutputPath?: string;
  model?: string;
  client?: PlannerModelClient;
}

export interface PlanWorkflowFileResult {
  generatedPath: string;
  reviewPath: string;
  diffPath: string;
  needsReview: boolean;
  stepCount: number;
}

export async function planWorkflowFile(
  sourcePath: string,
  options: PlanWorkflowFileOptions = {}
): Promise<PlanWorkflowFileResult> {
  const transcript = await readFile(sourcePath, "utf8");
  const paths = resolvePlannerPaths(sourcePath, options);
  const client =
    options.client ??
    createOpenAIPlannerClient({
      model: options.model
    });

  const plan = await client.createPlan({
    transcript,
    sourcePath
  });
  const workflow = plannerOutputToWorkflow(plan);
  const generatedJson = stringifyJson(workflow);
  const reviewReport = buildPlannerReviewReport(
    plan,
    sourcePath,
    paths.generatedPath
  );
  const reviewJson = stringifyJson(reviewReport);
  const referenceJson = existsSync(paths.referencePath)
    ? await readFile(paths.referencePath, "utf8")
    : "";
  const diff = createUnifiedDiff(referenceJson, generatedJson, {
    fromFile: paths.referencePath,
    toFile: paths.generatedPath
  });

  await Promise.all([
    writeText(paths.generatedPath, generatedJson),
    writeText(paths.reviewPath, reviewJson),
    writeText(paths.diffPath, diff)
  ]);

  return {
    generatedPath: paths.generatedPath,
    reviewPath: paths.reviewPath,
    diffPath: paths.diffPath,
    needsReview: reviewReport.overall_needs_review,
    stepCount: workflow.steps.length
  };
}

interface ResolvedPlannerPaths {
  generatedPath: string;
  referencePath: string;
  reviewPath: string;
  diffPath: string;
}

function resolvePlannerPaths(
  sourcePath: string,
  options: PlanWorkflowFileOptions
): ResolvedPlannerPaths {
  const sourceDir = path.dirname(sourcePath);
  const generatedPath =
    options.outputPath ?? path.join(sourceDir, "workflow.generated.json");

  return {
    generatedPath,
    referencePath: options.referencePath ?? path.join(sourceDir, "workflow.json"),
    reviewPath:
      options.reviewOutputPath ?? path.join(sourceDir, "workflow.generated.review.json"),
    diffPath:
      options.diffOutputPath ?? path.join(sourceDir, "workflow.generated.diff")
  };
}

function stringifyJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

async function writeText(filePath: string, text: string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, text, "utf8");
}
