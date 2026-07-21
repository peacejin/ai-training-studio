import crypto from "node:crypto";
import path from "node:path";
import type { Workflow } from "../schema/workflow";
import { detectSensitiveNarration } from "./sensitive-data";
import type {
  NarrationPlan,
  NarrationStep,
  VoiceAudioFormat
} from "./types";

export interface BuildNarrationPlanOptions {
  outputDir?: string;
  provider: string;
  model: string;
  voice: string;
  format: VoiceAudioFormat;
  speakingRate?: number;
  instructions?: string;
  stepId?: string;
}

export interface VoiceCacheKeyInput {
  text: string;
  provider: string;
  model: string;
  voice: string;
  format: VoiceAudioFormat;
  speakingRate?: number;
  instructions?: string;
}

export function buildNarrationPlan(
  workflow: Workflow,
  options: BuildNarrationPlanOptions
): NarrationPlan {
  const outputRoot = options.outputDir ?? path.join("outputs", "voice");
  const outputDir = path.join(outputRoot, sanitizeFilePart(workflow.id));
  const selectedStepId = options.stepId;

  if (
    selectedStepId &&
    !workflow.steps.some((step) => step.id === selectedStepId)
  ) {
    throw new Error(`Workflow does not contain step: ${selectedStepId}`);
  }

  const settingsHash = createSettingsHash({
    provider: options.provider,
    model: options.model,
    voice: options.voice,
    format: options.format,
    speakingRate: options.speakingRate,
    instructions: options.instructions
  });

  const steps: NarrationStep[] = workflow.steps.map((step, index) => {
    const text = step.narration ?? "";
    const outputPath = path.join(
      outputDir,
      `step-${String(index + 1).padStart(3, "0")}.${options.format}`
    );

    return {
      order: index + 1,
      stepId: step.id,
      title: step.title,
      text,
      outputPath,
      textHash: createTextHash(text),
      cacheKey: createVoiceCacheKey({
        text,
        provider: options.provider,
        model: options.model,
        voice: options.voice,
        format: options.format,
        speakingRate: options.speakingRate,
        instructions: options.instructions
      }),
      selected: selectedStepId ? step.id === selectedStepId : true,
      hasNarration: text.trim().length > 0,
      sensitiveFindings: detectSensitiveNarration(text)
    };
  });

  return {
    workflow,
    outputDir,
    manifestPath: path.join(outputDir, "manifest.json"),
    provider: options.provider,
    model: options.model,
    voice: options.voice,
    format: options.format,
    speakingRate: options.speakingRate,
    instructions: options.instructions,
    settingsHash,
    steps
  };
}

export function createTextHash(text: string): string {
  return sha256(text);
}

export function createVoiceCacheKey(input: VoiceCacheKeyInput): string {
  return sha256(
    stableStringify({
      version: 1,
      text: input.text,
      provider: input.provider,
      model: input.model,
      voice: input.voice,
      format: input.format,
      speakingRate: input.speakingRate ?? null,
      instructions: input.instructions ?? null
    })
  );
}

export function createSettingsHash(
  input: Omit<VoiceCacheKeyInput, "text">
): string {
  return sha256(
    stableStringify({
      version: 1,
      provider: input.provider,
      model: input.model,
      voice: input.voice,
      format: input.format,
      speakingRate: input.speakingRate ?? null,
      instructions: input.instructions ?? null
    })
  );
}

export function instructionsHash(instructions?: string): string | undefined {
  return instructions ? sha256(instructions) : undefined;
}

export function durationSeconds(durationMs: number): number {
  return Number((durationMs / 1000).toFixed(3));
}

export function sanitizeFilePart(value: string): string {
  const sanitized = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

  return sanitized || "workflow";
}

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function stableStringify(value: unknown): string {
  return JSON.stringify(value);
}
