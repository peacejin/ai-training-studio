import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseWorkflowJson, type Workflow } from "../schema/workflow";
import {
  buildNarrationPlan,
  durationSeconds,
  instructionsHash
} from "./narration-builder";
import type {
  NarrationPlan,
  NarrationStep,
  VoiceManifest,
  VoiceManifestStep,
  VoiceRunResult,
  VoiceRunStatus,
  VoiceRunStep
} from "./types";
import { createVoiceProvider, type VoiceProvider } from "./voice-provider";

export interface VoiceRunnerOptions {
  providerName?: "mock" | "openai";
  voiceProvider?: VoiceProvider;
  outputDir?: string;
  voice?: string;
  speakingRate?: number;
  instructions?: string;
  force?: boolean;
  stepId?: string;
  dryRun?: boolean;
  continueOnError?: boolean;
  allowSensitive?: boolean;
  model?: string;
}

export async function generateVoiceForWorkflowFile(
  workflowPath: string,
  options: VoiceRunnerOptions = {}
): Promise<VoiceRunResult> {
  const rawWorkflow = await readFile(workflowPath, "utf8");
  const workflow = parseWorkflowJson(JSON.parse(rawWorkflow));
  return generateVoiceForWorkflow(workflow, options);
}

export async function generateVoiceForWorkflow(
  workflow: Workflow,
  options: VoiceRunnerOptions = {}
): Promise<VoiceRunResult> {
  validateVoiceOptions(options);

  const provider =
    options.voiceProvider ??
    (await createVoiceProvider(options.providerName ?? "mock", {
      model: options.model
    }));
  const voice = options.voice ?? provider.defaultVoice;
  const plan = buildNarrationPlan(workflow, {
    outputDir: options.outputDir,
    provider: provider.provider,
    model: provider.model,
    voice,
    format: provider.format,
    speakingRate: options.speakingRate,
    instructions: options.instructions,
    stepId: options.stepId
  });
  const previousManifest = await readExistingManifest(plan.manifestPath);
  const warnings = buildPrivacyWarnings(plan);
  const records = await buildInitialRecords(plan, previousManifest, provider, options);

  if (options.dryRun) {
    return {
      workflowId: workflow.id,
      dryRun: true,
      status: "dry-run",
      outputDir: plan.outputDir,
      manifestPath: plan.manifestPath,
      steps: records,
      warnings
    };
  }

  await mkdir(plan.outputDir, { recursive: true });
  let manifest = buildManifest(plan, records, inferStatus(records));
  await writeVoiceManifest(plan.manifestPath, manifest);

  for (let index = 0; index < plan.steps.length; index += 1) {
    const step = plan.steps[index];
    const record = records[index];

    if (!step.selected || record.status === "cached" || record.status === "skipped") {
      continue;
    }

    if (record.status === "failed" || record.status === "blocked") {
      if (!options.continueOnError) {
        markRemainingSkipped(records, plan, index);
        break;
      }

      continue;
    }

    try {
      const result = await provider.synthesize({
        workflowId: workflow.id,
        stepId: step.stepId,
        text: step.text,
        outputPath: step.outputPath,
        voice,
        speakingRate: options.speakingRate,
        instructions: options.instructions
      });

      records[index] = {
        ...record,
        status: "generated",
        audioPath: result.outputPath,
        durationMs: result.durationMs,
        durationSeconds: durationSeconds(result.durationMs),
        provider: result.provider,
        model: result.model,
        format: result.format,
        generatedAt: result.generatedAt,
        textHash: result.textHash
      };
    } catch (error) {
      records[index] = {
        ...record,
        status: "failed",
        reason: errorToMessage(error)
      };

      if (!options.continueOnError) {
        markRemainingSkipped(records, plan, index);
        manifest = buildManifest(plan, records, inferStatus(records));
        await writeVoiceManifest(plan.manifestPath, manifest);
        break;
      }
    }

    manifest = buildManifest(plan, records, inferStatus(records));
    await writeVoiceManifest(plan.manifestPath, manifest);
  }

  manifest = buildManifest(plan, records, inferStatus(records));
  await writeVoiceManifest(plan.manifestPath, manifest);

  return {
    workflowId: workflow.id,
    dryRun: false,
    status: manifest.status,
    outputDir: plan.outputDir,
    manifestPath: plan.manifestPath,
    steps: records,
    warnings,
    manifest
  };
}

export async function writeVoiceManifest(
  manifestPath: string,
  manifest: VoiceManifest
): Promise<void> {
  await mkdir(path.dirname(manifestPath), { recursive: true });
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

export async function readExistingManifest(
  manifestPath: string
): Promise<VoiceManifest | undefined> {
  try {
    return JSON.parse(await readFile(manifestPath, "utf8")) as VoiceManifest;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}

async function buildInitialRecords(
  plan: NarrationPlan,
  previousManifest: VoiceManifest | undefined,
  provider: VoiceProvider,
  options: VoiceRunnerOptions
): Promise<VoiceRunStep[]> {
  const records: VoiceRunStep[] = [];

  for (const step of plan.steps) {
    const shouldBypassCache = options.force && step.selected;
    const cachedRecord = shouldBypassCache
      ? undefined
      : await findCachedRecord(previousManifest, step);

    if (!step.selected) {
      records.push(
        cachedRecord ?? {
          ...baseRecord(step),
          status: "skipped",
          reason: "Step was not selected for voice generation."
        }
      );
      continue;
    }

    if (!step.hasNarration) {
      records.push({
        ...baseRecord(step),
        status: "failed",
        reason: "Step has no narration text."
      });
      continue;
    }

    if (
      provider.isExternal &&
      step.sensitiveFindings.length > 0 &&
      !options.allowSensitive
    ) {
      records.push({
        ...baseRecord(step),
        status: "blocked",
        reason:
          "Sensitive narration detected. Re-run with --allow-sensitive to send this step to an external voice provider."
      });
      continue;
    }

    records.push(
      cachedRecord ?? {
        ...baseRecord(step),
        status: "pending"
      }
    );
  }

  return records;
}

async function findCachedRecord(
  previousManifest: VoiceManifest | undefined,
  step: NarrationStep
): Promise<VoiceRunStep | undefined> {
  const previousRecord = previousManifest?.steps.find(
    (record) =>
      record.stepId === step.stepId &&
      record.cacheKey === step.cacheKey &&
      record.audioPath === step.outputPath &&
      record.durationMs !== undefined &&
      (record.status === "generated" || record.status === "cached")
  );

  if (!previousRecord) {
    return undefined;
  }

  const durationMs = previousRecord.durationMs;
  if (durationMs === undefined) {
    return undefined;
  }

  if (!(await fileExists(previousRecord.audioPath))) {
    return undefined;
  }

  return {
    ...baseRecord(step),
    status: "cached",
    durationMs,
    durationSeconds:
      previousRecord.durationSeconds ?? durationSeconds(durationMs),
    provider: previousRecord.provider,
    model: previousRecord.model,
    format: previousRecord.format,
    generatedAt: previousRecord.generatedAt
  };
}

function baseRecord(step: NarrationStep): Omit<VoiceRunStep, "status"> {
  return {
    order: step.order,
    stepId: step.stepId,
    title: step.title,
    narration: step.text,
    audioPath: step.outputPath,
    textHash: step.textHash,
    cacheKey: step.cacheKey,
    sensitiveFindings:
      step.sensitiveFindings.length > 0 ? step.sensitiveFindings : undefined
  };
}

function markRemainingSkipped(
  records: VoiceRunStep[],
  plan: NarrationPlan,
  failedIndex: number
): void {
  for (let index = failedIndex + 1; index < records.length; index += 1) {
    if (!plan.steps[index].selected || records[index].status === "cached") {
      continue;
    }

    records[index] = {
      ...records[index],
      status: "skipped",
      reason: "Step was skipped because a previous voice step failed."
    };
  }
}

function buildManifest(
  plan: NarrationPlan,
  records: VoiceRunStep[],
  status: VoiceRunStatus
): VoiceManifest {
  const totalDurationMs = records.reduce(
    (total, record) => total + (record.durationMs ?? 0),
    0
  );

  return {
    workflowId: plan.workflow.id,
    workflowTitle: plan.workflow.title,
    application: plan.workflow.application,
    version: plan.workflow.version,
    provider: plan.provider,
    model: plan.model,
    voice: plan.voice,
    format: plan.format,
    speakingRate: plan.speakingRate,
    instructionsHash: instructionsHash(plan.instructions),
    settingsHash: plan.settingsHash,
    generatedAt: new Date().toISOString(),
    status,
    totalDurationMs,
    totalDurationSeconds: durationSeconds(totalDurationMs),
    steps: records
  };
}

function inferStatus(records: VoiceRunStep[]): VoiceRunStatus {
  const hasPending = records.some((record) => record.status === "pending");
  const hasFailure = records.some(
    (record) => record.status === "failed" || record.status === "blocked"
  );
  const hasGeneratedOrCached = records.some(
    (record) => record.status === "generated" || record.status === "cached"
  );

  if (hasPending) {
    return "partial";
  }

  if (hasFailure && hasGeneratedOrCached) {
    return "partial";
  }

  if (hasFailure) {
    return "failed";
  }

  return "success";
}

function buildPrivacyWarnings(plan: NarrationPlan): string[] {
  return plan.steps
    .filter((step) => step.sensitiveFindings.length > 0)
    .map((step) => {
      const findingTypes = step.sensitiveFindings
        .map((finding) => finding.type)
        .join(", ");
      return `Step ${step.stepId} narration may contain sensitive data: ${findingTypes}.`;
    });
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function validateVoiceOptions(options: VoiceRunnerOptions): void {
  if (
    options.speakingRate !== undefined &&
    (options.speakingRate < 0.25 || options.speakingRate > 4)
  ) {
    throw new Error("--speaking-rate must be between 0.25 and 4.");
  }
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
