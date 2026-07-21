import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";

export interface ArtifactRunPaths {
  workflowPath: string;
  plannerReviewPath: string;
  plannerDiffPath: string;
  locatorCandidatesPath: string;
  executionReportPath: string;
  recordingDir: string;
  voiceRootDir: string;
  voiceManifestPath: string;
  videoOutputDir: string;
  timelinePath: string;
  captionsPath: string;
  trainingVideoPath: string;
  pipelineReportPath: string;
}

export interface ArtifactRun {
  workflowId: string;
  runId: string;
  projectDir: string;
  runDir: string;
  paths: ArtifactRunPaths;
  resumed: boolean;
}

export interface ResolveArtifactRunOptions {
  artifactsRoot?: string;
  workflowId: string;
  runId?: string;
  resume?: boolean;
  dryRun?: boolean;
}

export const DEFAULT_ARTIFACTS_ROOT = "artifacts";

export async function resolveArtifactRun(
  options: ResolveArtifactRunOptions
): Promise<ArtifactRun> {
  const artifactsRoot = options.artifactsRoot ?? DEFAULT_ARTIFACTS_ROOT;
  const workflowId = sanitizeArtifactPart(options.workflowId);
  const projectDir = path.join(artifactsRoot, workflowId);
  const existingRunIds = await listRunIds(projectDir);
  const explicitRunId = options.runId ? normalizeRunId(options.runId) : undefined;
  const resumableRunId =
    options.resume && !explicitRunId
      ? await findLatestIncompleteRunId(projectDir, existingRunIds)
      : undefined;
  const runId =
    explicitRunId ?? resumableRunId ?? nextRunId(existingRunIds);
  const runDir = path.join(projectDir, runId);
  const artifactRun = createArtifactRun({
    workflowId,
    runId,
    projectDir,
    runDir,
    resumed: Boolean(explicitRunId ?? resumableRunId)
  });

  if (!options.dryRun) {
    await mkdir(runDir, { recursive: true });
    await Promise.all([
      mkdir(artifactRun.paths.recordingDir, { recursive: true }),
      mkdir(artifactRun.paths.voiceRootDir, { recursive: true }),
      mkdir(artifactRun.paths.videoOutputDir, { recursive: true })
    ]);
  }

  return artifactRun;
}

export async function copyWorkflowIntoArtifactRun(
  sourceWorkflowPath: string,
  artifactRun: ArtifactRun,
  options: { preserveExisting?: boolean } = {}
): Promise<void> {
  if (options.preserveExisting && existsSync(artifactRun.paths.workflowPath)) {
    return;
  }

  await mkdir(path.dirname(artifactRun.paths.workflowPath), { recursive: true });
  await copyFile(sourceWorkflowPath, artifactRun.paths.workflowPath);
}

export function voiceManifestPathForRun(
  artifactRun: ArtifactRun,
  workflowId = artifactRun.workflowId
): string {
  return path.join(
    artifactRun.paths.voiceRootDir,
    sanitizeArtifactPart(workflowId),
    "manifest.json"
  );
}

export function sanitizeArtifactPart(value: string): string {
  const sanitized = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

  return sanitized || "workflow";
}

async function listRunIds(projectDir: string): Promise<string[]> {
  try {
    const entries = await readdir(projectDir, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory() && /^run-\d{3}$/.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }

    throw error;
  }
}

async function findLatestIncompleteRunId(
  projectDir: string,
  runIds: string[]
): Promise<string | undefined> {
  for (const runId of [...runIds].reverse()) {
    if (!(await isRunComplete(path.join(projectDir, runId)))) {
      return runId;
    }
  }

  return undefined;
}

async function isRunComplete(runDir: string): Promise<boolean> {
  const reportPath = path.join(runDir, "pipeline-report.json");

  try {
    const report = JSON.parse(await readFile(reportPath, "utf8")) as {
      status?: string;
    };
    return report.status === "success";
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }

    throw error;
  }
}

function nextRunId(existingRunIds: string[]): string {
  const latest = existingRunIds
    .map((runId) => Number(runId.replace("run-", "")))
    .filter((runNumber) => Number.isFinite(runNumber))
    .sort((left, right) => right - left)[0];
  return `run-${String((latest ?? 0) + 1).padStart(3, "0")}`;
}

function normalizeRunId(value: string): string {
  if (/^run-\d{3}$/.test(value)) {
    return value;
  }

  if (/^\d+$/.test(value)) {
    return `run-${String(Number(value)).padStart(3, "0")}`;
  }

  throw new Error(`Invalid run id: ${value}. Expected run-001 or 1.`);
}

function createArtifactRun(input: {
  workflowId: string;
  runId: string;
  projectDir: string;
  runDir: string;
  resumed: boolean;
}): ArtifactRun {
  const voiceRootDir = path.join(input.runDir, "voice");

  return {
    workflowId: input.workflowId,
    runId: input.runId,
    projectDir: input.projectDir,
    runDir: input.runDir,
    resumed: input.resumed,
    paths: {
      workflowPath: path.join(input.runDir, "workflow.json"),
      plannerReviewPath: path.join(input.runDir, "workflow.generated.review.json"),
      plannerDiffPath: path.join(input.runDir, "workflow.generated.diff"),
      locatorCandidatesPath: path.join(input.runDir, "locator-candidates.json"),
      executionReportPath: path.join(input.runDir, "execution-report.json"),
      recordingDir: path.join(input.runDir, "recording"),
      voiceRootDir,
      voiceManifestPath: path.join(voiceRootDir, input.workflowId, "manifest.json"),
      videoOutputDir: input.runDir,
      timelinePath: path.join(input.runDir, "timeline.json"),
      captionsPath: path.join(input.runDir, "captions.srt"),
      trainingVideoPath: path.join(input.runDir, "training.mp4"),
      pipelineReportPath: path.join(input.runDir, "pipeline-report.json")
    }
  };
}
