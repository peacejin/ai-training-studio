import type { Workflow } from "../schema/workflow";

export type VoiceProviderKind = "mock" | "openai";

export type VoiceAudioFormat = "mp3" | "opus" | "aac" | "flac" | "wav" | "pcm";

export type VoiceStepStatus =
  | "pending"
  | "generated"
  | "cached"
  | "failed"
  | "blocked"
  | "skipped";

export type VoiceRunStatus = "success" | "failed" | "partial" | "dry-run";

export interface VoiceSettings {
  voice?: string;
  speakingRate?: number;
  instructions?: string;
}

export interface VoiceSynthesisInput extends VoiceSettings {
  workflowId: string;
  stepId: string;
  text: string;
  outputPath: string;
}

export interface VoiceSynthesisResult {
  provider: string;
  model: string;
  outputPath: string;
  format: VoiceAudioFormat;
  durationMs: number;
  generatedAt: string;
  textHash: string;
}

export interface SensitiveDataFinding {
  type:
    | "email"
    | "ssn"
    | "phone"
    | "account_number"
    | "long_number";
  message: string;
}

export interface NarrationStep {
  order: number;
  stepId: string;
  title?: string;
  text: string;
  outputPath: string;
  textHash: string;
  cacheKey: string;
  selected: boolean;
  hasNarration: boolean;
  sensitiveFindings: SensitiveDataFinding[];
}

export interface NarrationPlan {
  workflow: Workflow;
  outputDir: string;
  manifestPath: string;
  provider: string;
  model: string;
  voice: string;
  format: VoiceAudioFormat;
  speakingRate?: number;
  instructions?: string;
  settingsHash: string;
  steps: NarrationStep[];
}

export interface VoiceManifestStep {
  order: number;
  stepId: string;
  title?: string;
  narration: string;
  audioPath: string;
  durationMs?: number;
  durationSeconds?: number;
  textHash: string;
  cacheKey: string;
  status: VoiceStepStatus;
  provider?: string;
  model?: string;
  format?: VoiceAudioFormat;
  generatedAt?: string;
  reason?: string;
  sensitiveFindings?: SensitiveDataFinding[];
}

export interface VoiceManifest {
  workflowId: string;
  workflowTitle: string;
  application: string;
  version: string;
  provider: string;
  model: string;
  voice: string;
  format: VoiceAudioFormat;
  speakingRate?: number;
  instructionsHash?: string;
  settingsHash: string;
  generatedAt: string;
  status: VoiceRunStatus;
  totalDurationMs: number;
  totalDurationSeconds: number;
  steps: VoiceManifestStep[];
}

export interface VoiceRunStep extends VoiceManifestStep {}

export interface VoiceRunResult {
  workflowId: string;
  dryRun: boolean;
  status: VoiceRunStatus;
  outputDir: string;
  manifestPath: string;
  steps: VoiceRunStep[];
  warnings: string[];
  manifest?: VoiceManifest;
}

export interface GenerateVoiceOptions extends VoiceSettings {
  providerName?: VoiceProviderKind;
  outputDir?: string;
  force?: boolean;
  stepId?: string;
  dryRun?: boolean;
  continueOnError?: boolean;
  allowSensitive?: boolean;
  model?: string;
}
