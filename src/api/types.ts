import type { IncomingMessage, Server } from "node:http";
import type { Logger } from "../logging";
import type { PipelineRunnerOptions, PipelineRunResult } from "../pipeline";

export type ArtifactKind =
  | "workflow"
  | "pipeline_report"
  | "execution_report"
  | "locator_candidates"
  | "timeline"
  | "captions"
  | "final_video"
  | "clip"
  | "recording"
  | "voice_manifest"
  | "voice_audio"
  | "log"
  | "other";

export interface ArtifactFileSummary {
  name: string;
  kind: ArtifactKind;
  relativePath: string;
  url: string;
  sizeBytes: number;
  modifiedAt: string;
  mimeType: string;
}

export interface RunArtifactFlags {
  workflow: boolean;
  pipelineReport: boolean;
  executionReport: boolean;
  locatorCandidates: boolean;
  timeline: boolean;
  captions: boolean;
  finalVideo: boolean;
  recordings: boolean;
  voice: boolean;
}

export interface RunSummary {
  projectId: string;
  runId: string;
  artifactDir: string;
  status: string;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  dryRun?: boolean;
  resumed?: boolean;
  workflowTitle?: string;
  application?: string;
  updatedAt: string;
  artifacts: RunArtifactFlags;
}

export interface ProjectSummary {
  id: string;
  name: string;
  projectDir: string;
  runCount: number;
  latestRun?: RunSummary;
  updatedAt?: string;
}

export interface RunDetail {
  project: ProjectSummary;
  run: RunSummary;
  artifacts: ArtifactFileSummary[];
  workflow?: unknown;
  executionReport?: unknown;
  pipelineReport?: unknown;
  locatorCandidates?: unknown;
  timeline?: unknown;
  voiceManifest?: unknown;
}

export interface ArtifactFileRead {
  absolutePath: string;
  file: ArtifactFileSummary;
}

export interface ArtifactStoreOptions {
  artifactsRoot?: string;
}

export type PipelineRunner = (
  options: PipelineRunnerOptions
) => Promise<PipelineRunResult>;

export interface DashboardServerOptions extends ArtifactStoreOptions {
  publicDir?: string;
  workflowPath?: string;
  sourcePath?: string;
  configPath?: string;
  pipelineRunner?: PipelineRunner;
  logger?: Logger;
}

export interface ListenDashboardServerOptions extends DashboardServerOptions {
  host?: string;
  port?: number;
}

export interface DashboardServerHandle {
  server: Server;
  url: string;
  close: () => Promise<void>;
}

export interface RunWorkflowApiRequest {
  workflowPath?: string;
  sourcePath?: string;
  configPath?: string;
  artifactsRoot?: string;
  runId?: string;
  dryRun?: boolean;
  headed?: boolean;
  storageStatePath?: string;
  plannerModel?: string;
  discoveryModel?: string;
  voiceModel?: string;
  voice?: string;
  ffmpegBinary?: string;
  configOverrides?: PipelineRunnerOptions["configOverrides"];
}

export interface ApiRequestContext {
  request: IncomingMessage;
  requestId: string;
  method: string;
  pathname: string;
  searchParams: URLSearchParams;
}
