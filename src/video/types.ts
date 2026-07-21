import type { ExecutionReport } from "../executor/execution-report";
import type { Workflow } from "../schema/workflow";
import type { VoiceManifest } from "../voice";

export type VideoTransition = "none" | "fade";

export type VideoRenderStatus =
  | "pending"
  | "rendered"
  | "cached"
  | "skipped";

export interface BrowserRecordingSegment {
  path: string;
  startMs: number;
  endMs: number;
  durationMs: number;
}

export interface VideoTimelineStep {
  order: number;
  stepId: string;
  narration: string;
  audioPath: string;
  audioDurationMs: number;
  audioDurationSeconds: number;
  browserRecording: string;
  browser: BrowserRecordingSegment;
  transition: VideoTransition;
  caption: string;
  startMs: number;
  endMs: number;
  durationMs: number;
  durationSeconds: number;
  clipPath: string;
  clipCacheKey: string;
}

export interface VideoTimelineSource {
  workflowPath?: string;
  executionReportPath?: string;
  voiceManifestPath?: string;
}

export interface VideoTimeline {
  workflowId: string;
  workflowTitle: string;
  application: string;
  version: string;
  generatedAt: string;
  outputDir: string;
  timelinePath: string;
  captionsPath: string;
  clipListPath: string;
  trainingVideoPath: string;
  transition: VideoTransition;
  totalDurationMs: number;
  totalDurationSeconds: number;
  source: VideoTimelineSource;
  steps: VideoTimelineStep[];
}

export interface BuildTimelineInput {
  workflow: Workflow;
  executionReport: ExecutionReport;
  voiceManifest: VoiceManifest;
}

export interface BuildTimelineOptions {
  outputDir?: string;
  workflowPath?: string;
  executionReportPath?: string;
  voiceManifestPath?: string;
  transition?: VideoTransition;
}

export interface FfmpegCommand {
  label: string;
  binary: string;
  args: string[];
  outputPath: string;
}

export interface VideoCompositionPlanStep {
  order: number;
  stepId: string;
  clipPath: string;
  status: VideoRenderStatus;
  command?: FfmpegCommand;
}

export interface VideoCompositionPlan {
  timelinePath: string;
  captionsPath: string;
  trainingVideoPath: string;
  clipListPath: string;
  steps: VideoCompositionPlanStep[];
  concatStatus: VideoRenderStatus;
  concatCommand?: FfmpegCommand;
  commands: FfmpegCommand[];
}

export interface VideoCompositionResult extends VideoCompositionPlan {
  dryRun: boolean;
}

export interface VideoRunResult extends VideoCompositionResult {
  workflowId: string;
  outputDir: string;
  timeline: VideoTimeline;
}
