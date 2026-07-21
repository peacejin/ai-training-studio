import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_ARTIFACTS_ROOT } from "../pipeline/artifact-manager";
import type {
  ArtifactFileRead,
  ArtifactFileSummary,
  ArtifactKind,
  ArtifactStoreOptions,
  ProjectSummary,
  RunArtifactFlags,
  RunDetail,
  RunSummary
} from "./types";

const KNOWN_JSON_ARTIFACTS = {
  workflow: "workflow.json",
  pipelineReport: "pipeline-report.json",
  executionReport: "execution-report.json",
  locatorCandidates: "locator-candidates.json",
  timeline: "timeline.json"
} as const;

export class ArtifactStore {
  readonly artifactsRoot: string;

  constructor(options: ArtifactStoreOptions = {}) {
    this.artifactsRoot = options.artifactsRoot ?? DEFAULT_ARTIFACTS_ROOT;
  }

  async listProjects(): Promise<ProjectSummary[]> {
    const entries = await readDirectoryOrEmpty(this.artifactsRoot);
    const projects = await Promise.all(
      entries
        .filter((entry) => entry.isDirectory())
        .map((entry) => this.getProject(entry.name))
    );

    return projects
      .filter((project): project is ProjectSummary => Boolean(project))
      .sort(compareProjects);
  }

  async getProject(projectId: string): Promise<ProjectSummary | undefined> {
    assertSafeSegment(projectId, "project id");
    const projectDir = path.join(this.artifactsRoot, projectId);

    if (!(await directoryExists(projectDir))) {
      return undefined;
    }

    const runs = await this.listRuns(projectId);
    const latestRun = runs[0];
    const updatedAt = latestRun?.updatedAt ?? (await modifiedAt(projectDir));

    return {
      id: projectId,
      name: latestRun?.workflowTitle ?? titleize(projectId),
      projectDir,
      runCount: runs.length,
      latestRun,
      updatedAt
    };
  }

  async listRuns(projectId: string): Promise<RunSummary[]> {
    assertSafeSegment(projectId, "project id");
    const projectDir = path.join(this.artifactsRoot, projectId);
    const entries = await readDirectoryOrEmpty(projectDir);
    const runs = await Promise.all(
      entries
        .filter((entry) => entry.isDirectory() && /^run-\d{3}$/.test(entry.name))
        .map((entry) => this.getRunSummary(projectId, entry.name))
    );

    return runs
      .filter((run): run is RunSummary => Boolean(run))
      .sort(compareRuns);
  }

  async getRunDetail(
    projectId: string,
    runId: string
  ): Promise<RunDetail | undefined> {
    const [project, run] = await Promise.all([
      this.getProject(projectId),
      this.getRunSummary(projectId, runId)
    ]);

    if (!project || !run) {
      return undefined;
    }

    const [
      workflow,
      executionReport,
      pipelineReport,
      locatorCandidates,
      timeline,
      voiceManifest,
      artifacts
    ] = await Promise.all([
      this.readJsonArtifact(projectId, runId, KNOWN_JSON_ARTIFACTS.workflow),
      this.readJsonArtifact(projectId, runId, KNOWN_JSON_ARTIFACTS.executionReport),
      this.readJsonArtifact(projectId, runId, KNOWN_JSON_ARTIFACTS.pipelineReport),
      this.readJsonArtifact(projectId, runId, KNOWN_JSON_ARTIFACTS.locatorCandidates),
      this.readJsonArtifact(projectId, runId, KNOWN_JSON_ARTIFACTS.timeline),
      this.readVoiceManifest(projectId, runId),
      this.listArtifactFiles(projectId, runId)
    ]);

    return {
      project,
      run,
      artifacts,
      workflow,
      executionReport,
      pipelineReport,
      locatorCandidates,
      timeline,
      voiceManifest
    };
  }

  async getRunSummary(
    projectId: string,
    runId: string
  ): Promise<RunSummary | undefined> {
    assertSafeSegment(projectId, "project id");
    assertSafeSegment(runId, "run id");
    const runDir = path.join(this.artifactsRoot, projectId, runId);

    if (!(await directoryExists(runDir))) {
      return undefined;
    }

    const [pipelineReport, executionReport, workflow, timeline, artifacts] =
      await Promise.all([
        this.readJsonArtifact(projectId, runId, KNOWN_JSON_ARTIFACTS.pipelineReport),
        this.readJsonArtifact(projectId, runId, KNOWN_JSON_ARTIFACTS.executionReport),
        this.readJsonArtifact(projectId, runId, KNOWN_JSON_ARTIFACTS.workflow),
        this.readJsonArtifact(projectId, runId, KNOWN_JSON_ARTIFACTS.timeline),
        this.computeArtifactFlags(projectId, runId)
      ]);
    const pipeline = asRecord(pipelineReport);
    const execution = asRecord(executionReport);
    const workflowRecord = asRecord(workflow);
    const timelineRecord = asRecord(timeline);

    return {
      projectId,
      runId,
      artifactDir: runDir,
      status:
        stringField(pipeline, "status") ??
        stringField(execution, "status") ??
        "unknown",
      startedAt:
        stringField(pipeline, "startedAt") ??
        stringField(execution, "startedAt") ??
        stringField(timelineRecord, "generatedAt"),
      finishedAt:
        stringField(pipeline, "finishedAt") ??
        stringField(execution, "finishedAt"),
      durationMs:
        numberField(pipeline, "durationMs") ??
        numberField(execution, "durationMs") ??
        numberField(timelineRecord, "totalDurationMs"),
      dryRun: booleanField(pipeline, "dryRun"),
      resumed: booleanField(pipeline, "resumed"),
      workflowTitle:
        stringField(execution, "workflowTitle") ??
        stringField(timelineRecord, "workflowTitle") ??
        stringField(workflowRecord, "title"),
      application:
        stringField(execution, "application") ??
        stringField(timelineRecord, "application") ??
        stringField(workflowRecord, "application"),
      updatedAt: await modifiedAt(runDir),
      artifacts
    };
  }

  async listArtifactFiles(
    projectId: string,
    runId: string
  ): Promise<ArtifactFileSummary[]> {
    const runDir = await this.resolveRunDir(projectId, runId);
    const files = await listFilesRecursively(runDir);
    const summaries = await Promise.all(
      files.map(async (absolutePath) => {
        const relativePath = toPosixPath(path.relative(runDir, absolutePath));
        const stats = await stat(absolutePath);
        return createArtifactFileSummary(projectId, runId, relativePath, stats);
      })
    );

    return summaries.sort((left, right) =>
      left.relativePath.localeCompare(right.relativePath)
    );
  }

  async readArtifactFile(
    projectId: string,
    runId: string,
    relativePath: string
  ): Promise<ArtifactFileRead | undefined> {
    const runDir = await this.resolveRunDir(projectId, runId);
    const absolutePath = resolveInside(runDir, relativePath);

    let stats;
    try {
      stats = await stat(absolutePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return undefined;
      }

      throw error;
    }

    if (!stats.isFile()) {
      return undefined;
    }

    const normalizedRelativePath = toPosixPath(path.relative(runDir, absolutePath));
    return {
      absolutePath,
      file: createArtifactFileSummary(
        projectId,
        runId,
        normalizedRelativePath,
        stats
      )
    };
  }

  async readTextArtifact(
    projectId: string,
    runId: string,
    relativePath: string
  ): Promise<string | undefined> {
    const artifact = await this.readArtifactFile(projectId, runId, relativePath);

    if (!artifact) {
      return undefined;
    }

    return readFile(artifact.absolutePath, "utf8");
  }

  private async readJsonArtifact(
    projectId: string,
    runId: string,
    relativePath: string
  ): Promise<unknown | undefined> {
    const raw = await this.readTextArtifact(projectId, runId, relativePath);

    if (raw === undefined) {
      return undefined;
    }

    try {
      return JSON.parse(raw);
    } catch {
      return undefined;
    }
  }

  private async readVoiceManifest(
    projectId: string,
    runId: string
  ): Promise<unknown | undefined> {
    const files = await this.listArtifactFiles(projectId, runId);
    const manifest = files.find(
      (file) => file.kind === "voice_manifest"
    );

    if (!manifest) {
      return undefined;
    }

    return this.readJsonArtifact(projectId, runId, manifest.relativePath);
  }

  private async computeArtifactFlags(
    projectId: string,
    runId: string
  ): Promise<RunArtifactFlags> {
    const files = await this.listArtifactFiles(projectId, runId);
    const kinds = new Set(files.map((file) => file.kind));

    return {
      workflow: kinds.has("workflow"),
      pipelineReport: kinds.has("pipeline_report"),
      executionReport: kinds.has("execution_report"),
      locatorCandidates: kinds.has("locator_candidates"),
      timeline: kinds.has("timeline"),
      captions: kinds.has("captions"),
      finalVideo: kinds.has("final_video"),
      recordings: kinds.has("recording"),
      voice: kinds.has("voice_manifest") || kinds.has("voice_audio")
    };
  }

  private async resolveRunDir(projectId: string, runId: string): Promise<string> {
    assertSafeSegment(projectId, "project id");
    assertSafeSegment(runId, "run id");
    const runDir = path.join(this.artifactsRoot, projectId, runId);

    if (!(await directoryExists(runDir))) {
      throw new Error(`Run not found: ${projectId}/${runId}`);
    }

    return runDir;
  }
}

export function createArtifactStore(
  options: ArtifactStoreOptions = {}
): ArtifactStore {
  return new ArtifactStore(options);
}

export function getMimeType(filePath: string): string {
  switch (path.extname(filePath).toLowerCase()) {
    case ".html":
      return "text/html; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".js":
    case ".mjs":
      return "text/javascript; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".srt":
      return "application/x-subrip; charset=utf-8";
    case ".txt":
    case ".log":
    case ".diff":
    case ".md":
      return "text/plain; charset=utf-8";
    case ".mp4":
      return "video/mp4";
    case ".webm":
      return "video/webm";
    case ".wav":
      return "audio/wav";
    case ".mp3":
      return "audio/mpeg";
    case ".m4a":
    case ".aac":
      return "audio/aac";
    case ".ogg":
    case ".opus":
      return "audio/ogg";
    default:
      return "application/octet-stream";
  }
}

function createArtifactFileSummary(
  projectId: string,
  runId: string,
  relativePath: string,
  stats: { size: number; mtime: Date }
): ArtifactFileSummary {
  return {
    name: path.basename(relativePath),
    kind: classifyArtifact(relativePath),
    relativePath,
    url: artifactUrl(projectId, runId, relativePath),
    sizeBytes: stats.size,
    modifiedAt: stats.mtime.toISOString(),
    mimeType: getMimeType(relativePath)
  };
}

function classifyArtifact(relativePath: string): ArtifactKind {
  const normalized = toPosixPath(relativePath);
  const basename = path.posix.basename(normalized);

  if (normalized === "workflow.json") {
    return "workflow";
  }
  if (normalized === "pipeline-report.json") {
    return "pipeline_report";
  }
  if (normalized === "execution-report.json") {
    return "execution_report";
  }
  if (normalized === "locator-candidates.json") {
    return "locator_candidates";
  }
  if (normalized === "timeline.json") {
    return "timeline";
  }
  if (normalized === "captions.srt") {
    return "captions";
  }
  if (normalized === "training.mp4") {
    return "final_video";
  }
  if (/^clip\d+\.mp4$/.test(basename)) {
    return "clip";
  }
  if (normalized.startsWith("recording/")) {
    return "recording";
  }
  if (normalized.startsWith("voice/") && basename === "manifest.json") {
    return "voice_manifest";
  }
  if (
    normalized.startsWith("voice/") &&
    /\.(wav|mp3|aac|m4a|flac|opus|ogg|pcm)$/i.test(basename)
  ) {
    return "voice_audio";
  }
  if (/\.(log|txt|diff)$/i.test(basename)) {
    return "log";
  }

  return "other";
}

function artifactUrl(projectId: string, runId: string, relativePath: string): string {
  const filePath = relativePath
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  return `/api/projects/${encodeURIComponent(projectId)}/runs/${encodeURIComponent(
    runId
  )}/files/${filePath}`;
}

async function listFilesRecursively(rootDir: string): Promise<string[]> {
  const entries = await readDirectoryOrEmpty(rootDir);
  const files = await Promise.all(
    entries.map(async (entry) => {
      const absolutePath = path.join(rootDir, entry.name);

      if (entry.isDirectory()) {
        return listFilesRecursively(absolutePath);
      }

      if (entry.isFile()) {
        return [absolutePath];
      }

      return [];
    })
  );

  return files.flat();
}

async function readDirectoryOrEmpty(dirPath: string) {
  try {
    return await readdir(dirPath, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }

    throw error;
  }
}

async function directoryExists(dirPath: string): Promise<boolean> {
  try {
    const stats = await stat(dirPath);
    return stats.isDirectory();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }

    throw error;
  }
}

async function modifiedAt(filePath: string): Promise<string> {
  try {
    return (await stat(filePath)).mtime.toISOString();
  } catch {
    return new Date(0).toISOString();
  }
}

function assertSafeSegment(value: string, label: string): void {
  if (!/^[A-Za-z0-9._-]+$/.test(value) || value.includes("..")) {
    throw new Error(`Unsafe ${label}: ${value}`);
  }
}

function resolveInside(rootDir: string, relativePath: string): string {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedPath = path.resolve(resolvedRoot, relativePath);

  if (
    resolvedPath !== resolvedRoot &&
    !resolvedPath.startsWith(`${resolvedRoot}${path.sep}`)
  ) {
    throw new Error(`Unsafe artifact path: ${relativePath}`);
  }

  return resolvedPath;
}

function toPosixPath(filePath: string): string {
  return filePath.split(path.sep).join("/");
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return undefined;
}

function stringField(
  record: Record<string, unknown> | undefined,
  key: string
): string | undefined {
  const value = record?.[key];
  return typeof value === "string" ? value : undefined;
}

function numberField(
  record: Record<string, unknown> | undefined,
  key: string
): number | undefined {
  const value = record?.[key];
  return typeof value === "number" ? value : undefined;
}

function booleanField(
  record: Record<string, unknown> | undefined,
  key: string
): boolean | undefined {
  const value = record?.[key];
  return typeof value === "boolean" ? value : undefined;
}

function titleize(value: string): string {
  return value
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}

function compareProjects(left: ProjectSummary, right: ProjectSummary): number {
  return (right.updatedAt ?? "").localeCompare(left.updatedAt ?? "");
}

function compareRuns(left: RunSummary, right: RunSummary): number {
  return right.runId.localeCompare(left.runId);
}
