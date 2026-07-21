import crypto from "node:crypto";
import path from "node:path";
import type { ExecutionStepReport } from "../executor/execution-report";
import type { WorkflowStep } from "../schema/workflow";
import type { VoiceManifestStep } from "../voice";
import { secondsNumber } from "./timeline";
import type {
  BuildTimelineInput,
  BuildTimelineOptions,
  VideoTimeline,
  VideoTimelineStep
} from "./types";

export function buildVideoTimeline(
  input: BuildTimelineInput,
  options: BuildTimelineOptions = {}
): VideoTimeline {
  const { workflow, executionReport, voiceManifest } = input;

  validateTimelineInputs(input);

  const outputDir = options.outputDir ?? path.join("outputs", "video");
  const transition = options.transition ?? "fade";
  const reportStartedAtMs = Date.parse(executionReport.startedAt);
  let outputCursorMs = 0;
  let fallbackBrowserCursorMs = 0;

  const executionSteps = new Map(
    executionReport.steps.map((step) => [step.id, step])
  );
  const voiceSteps = new Map(
    voiceManifest.steps.map((step) => [step.stepId, step])
  );

  const steps = workflow.steps.map((workflowStep, index) => {
    const executionStep = requireExecutionStep(executionSteps, workflowStep);
    const voiceStep = requireVoiceStep(voiceSteps, workflowStep);
    const browserSegment = buildBrowserSegment(
      executionReport.videoPath ?? "",
      executionStep,
      reportStartedAtMs,
      fallbackBrowserCursorMs
    );
    fallbackBrowserCursorMs = browserSegment.endMs;

    const durationMs = Math.max(
      browserSegment.durationMs,
      voiceStep.durationMs ?? 0
    );
    const step: VideoTimelineStep = {
      order: index + 1,
      stepId: workflowStep.id,
      narration: voiceStep.narration,
      audioPath: voiceStep.audioPath,
      audioDurationMs: voiceStep.durationMs ?? 0,
      audioDurationSeconds: secondsNumber(voiceStep.durationMs ?? 0),
      browserRecording: browserSegment.path,
      browser: browserSegment,
      transition,
      caption: buildCaptionText(workflowStep, voiceStep),
      startMs: outputCursorMs,
      endMs: outputCursorMs + durationMs,
      durationMs,
      durationSeconds: secondsNumber(durationMs),
      clipPath: path.join(
        outputDir,
        `clip${String(index + 1).padStart(3, "0")}.mp4`
      ),
      clipCacheKey: ""
    };

    step.clipCacheKey = createClipCacheKey(step);
    outputCursorMs = step.endMs;
    return step;
  });

  return {
    workflowId: workflow.id,
    workflowTitle: workflow.title,
    application: workflow.application,
    version: workflow.version,
    generatedAt: new Date().toISOString(),
    outputDir,
    timelinePath: path.join(outputDir, "timeline.json"),
    captionsPath: path.join(outputDir, "captions.srt"),
    clipListPath: path.join(outputDir, "clips.txt"),
    trainingVideoPath: path.join(outputDir, "training.mp4"),
    transition,
    totalDurationMs: outputCursorMs,
    totalDurationSeconds: secondsNumber(outputCursorMs),
    source: {
      workflowPath: options.workflowPath,
      executionReportPath: options.executionReportPath,
      voiceManifestPath: options.voiceManifestPath
    },
    steps
  };
}

export function createClipCacheKey(step: Omit<VideoTimelineStep, "clipCacheKey">): string {
  return sha256(
    JSON.stringify({
      version: 1,
      stepId: step.stepId,
      narration: step.narration,
      audioPath: step.audioPath,
      audioDurationMs: step.audioDurationMs,
      browserRecording: step.browserRecording,
      browserStartMs: step.browser.startMs,
      browserEndMs: step.browser.endMs,
      transition: step.transition,
      caption: step.caption,
      durationMs: step.durationMs
    })
  );
}

function validateTimelineInputs(input: BuildTimelineInput): void {
  const { workflow, executionReport, voiceManifest } = input;

  if (workflow.id !== executionReport.workflowId) {
    throw new Error(
      `Workflow ID mismatch: workflow ${workflow.id}, execution report ${executionReport.workflowId}.`
    );
  }

  if (workflow.id !== voiceManifest.workflowId) {
    throw new Error(
      `Workflow ID mismatch: workflow ${workflow.id}, voice manifest ${voiceManifest.workflowId}.`
    );
  }

  if (executionReport.status !== "success") {
    throw new Error(
      `Execution report must be successful before video composition. Current status: ${executionReport.status}.`
    );
  }

  if (voiceManifest.status !== "success") {
    throw new Error(
      `Voice manifest must be successful before video composition. Current status: ${voiceManifest.status}.`
    );
  }

  if (!executionReport.videoPath) {
    throw new Error("Execution report does not include a browser recording path.");
  }
}

function requireExecutionStep(
  steps: Map<string, ExecutionStepReport>,
  workflowStep: WorkflowStep
): ExecutionStepReport {
  const step = steps.get(workflowStep.id);

  if (!step) {
    throw new Error(`Execution report is missing step: ${workflowStep.id}`);
  }

  if (step.status !== "success") {
    throw new Error(`Execution step ${workflowStep.id} did not succeed.`);
  }

  return step;
}

function requireVoiceStep(
  steps: Map<string, VoiceManifestStep>,
  workflowStep: WorkflowStep
): VoiceManifestStep {
  const step = steps.get(workflowStep.id);

  if (!step) {
    throw new Error(`Voice manifest is missing step: ${workflowStep.id}`);
  }

  if (step.status !== "generated" && step.status !== "cached") {
    throw new Error(`Voice step ${workflowStep.id} is not ready: ${step.status}.`);
  }

  if (!step.durationMs || step.durationMs <= 0) {
    throw new Error(`Voice step ${workflowStep.id} is missing audio duration.`);
  }

  return step;
}

function buildBrowserSegment(
  recordingPath: string,
  step: ExecutionStepReport,
  reportStartedAtMs: number,
  fallbackStartMs: number
): VideoTimelineStep["browser"] {
  const parsedStepStartedAtMs = Date.parse(step.startedAt);
  const startMs =
    Number.isFinite(reportStartedAtMs) && Number.isFinite(parsedStepStartedAtMs)
      ? Math.max(0, parsedStepStartedAtMs - reportStartedAtMs)
      : fallbackStartMs;
  const durationMs = Math.max(1, step.durationMs);

  return {
    path: recordingPath,
    startMs,
    endMs: startMs + durationMs,
    durationMs
  };
}

function buildCaptionText(
  workflowStep: WorkflowStep,
  voiceStep: VoiceManifestStep
): string {
  return voiceStep.narration || workflowStep.narration || workflowStep.title || workflowStep.id;
}

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}
