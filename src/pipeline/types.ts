import type { ArtifactRun } from "./artifact-manager";
import type { PipelineConfig } from "./pipeline-config";

export type PipelineStageName =
  | "plan"
  | "compile"
  | "discover"
  | "execute"
  | "voice"
  | "video";

export type PipelineStageStatus =
  | "success"
  | "skipped"
  | "failed"
  | "planned";

export type PipelineRunStatus = "success" | "failed" | "dry-run";

export interface PipelineStageReport {
  name: PipelineStageName;
  status: PipelineStageStatus;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  outputs: string[];
  reason?: string;
}

export interface PipelineReport {
  workflowId: string;
  runId: string;
  artifactDir: string;
  status: PipelineRunStatus;
  dryRun: boolean;
  resumed: boolean;
  config: PipelineConfig;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  stages: PipelineStageReport[];
}

export interface PipelineRunResult {
  workflowId: string;
  runId: string;
  artifactRun: ArtifactRun;
  report: PipelineReport;
}
