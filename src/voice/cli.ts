import "dotenv/config";
import { generateVoiceForWorkflowFile } from "./voice-runner";
import type { VoiceProviderKind } from "./types";

interface VoiceCliOptions {
  workflowPath?: string;
  providerName: VoiceProviderKind;
  voice?: string;
  outputDir?: string;
  force: boolean;
  stepId?: string;
  dryRun: boolean;
  continueOnError: boolean;
  allowSensitive: boolean;
  model?: string;
  speakingRate?: number;
  instructions?: string;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));

  if (!options.workflowPath) {
    printUsage();
    process.exitCode = 1;
    return;
  }

  const result = await generateVoiceForWorkflowFile(options.workflowPath, {
    providerName: options.providerName,
    voice: options.voice,
    outputDir: options.outputDir,
    force: options.force,
    stepId: options.stepId,
    dryRun: options.dryRun,
    continueOnError: options.continueOnError,
    allowSensitive: options.allowSensitive,
    model: options.model,
    speakingRate: options.speakingRate,
    instructions: options.instructions
  });

  console.log(`Workflow: ${result.workflowId}`);
  console.log(`Mode: ${result.dryRun ? "dry-run" : "generate"}`);
  console.log(`Status: ${result.status}`);
  console.log(`Output: ${result.outputDir}`);

  for (const warning of result.warnings) {
    console.warn(`Warning: ${warning}`);
  }

  for (const step of result.steps) {
    const duration =
      step.durationMs !== undefined ? ` (${step.durationMs}ms)` : "";
    const reason = step.reason ? ` - ${step.reason}` : "";
    console.log(
      `- ${String(step.order).padStart(3, "0")} ${step.stepId}: ${step.status}${duration} -> ${step.audioPath}${reason}`
    );
  }

  if (!result.dryRun) {
    console.log(`Manifest: ${result.manifestPath}`);
  } else {
    console.log(`Manifest: ${result.manifestPath} (dry-run, not written)`);
  }

  if (result.status === "failed" || result.status === "partial") {
    process.exitCode = 1;
  }
}

function parseArgs(args: string[]): VoiceCliOptions {
  const options: VoiceCliOptions = {
    providerName: "mock",
    force: false,
    dryRun: false,
    continueOnError: false,
    allowSensitive: false
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    switch (arg) {
      case "--provider":
        options.providerName = parseProvider(readValue(args, index, arg));
        index += 1;
        break;

      case "--voice":
        options.voice = readValue(args, index, arg);
        index += 1;
        break;

      case "--output-dir":
        options.outputDir = readValue(args, index, arg);
        index += 1;
        break;

      case "--force":
        options.force = true;
        break;

      case "--step":
        options.stepId = readValue(args, index, arg);
        index += 1;
        break;

      case "--dry-run":
        options.dryRun = true;
        break;

      case "--continue-on-error":
        options.continueOnError = true;
        break;

      case "--allow-sensitive":
        options.allowSensitive = true;
        break;

      case "--model":
        options.model = readValue(args, index, arg);
        index += 1;
        break;

      case "--speaking-rate":
        options.speakingRate = parseSpeakingRate(readValue(args, index, arg));
        index += 1;
        break;

      case "--instructions":
        options.instructions = readValue(args, index, arg);
        index += 1;
        break;

      case "--help":
      case "-h":
        printUsage();
        process.exit(0);
        break;

      default:
        if (arg.startsWith("--")) {
          throw new Error(`Unknown argument: ${arg}`);
        }

        if (options.workflowPath) {
          throw new Error(`Unexpected extra argument: ${arg}`);
        }

        options.workflowPath = arg;
        break;
    }
  }

  return options;
}

function parseProvider(value: string): VoiceProviderKind {
  if (value === "mock" || value === "openai") {
    return value;
  }

  throw new Error("--provider must be mock or openai.");
}

function parseSpeakingRate(value: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error("--speaking-rate must be a number.");
  }

  return parsed;
}

function readValue(args: string[], index: number, flag: string): string {
  const value = args[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`${flag} requires a value`);
  }

  return value;
}

function printUsage(): void {
  console.log(`Usage:
  pnpm workflow:voice workflows/search-client/workflow.json [flags]

Flags:
  --provider <mock|openai>       Voice provider. Default: mock.
  --voice <voice-name>           Voice name. Default: provider default.
  --output-dir <directory>       Voice output root. Default: outputs/voice.
  --force                        Regenerate audio even when cache matches.
  --step <step-id>               Regenerate one workflow step.
  --dry-run                      Validate, show cache status, and write no audio.
  --continue-on-error            Continue after a step fails.
  --allow-sensitive              Allow flagged narration to use an external provider.
  --model <model>                Provider model. OpenAI default: OPENAI_TTS_MODEL or gpt-4o-mini-tts.
  --speaking-rate <number>       Speaking rate from 0.25 to 4.
  --instructions <text>          Provider-specific voice style instructions.
`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[workflow:voice] ${message}`);
  process.exitCode = 1;
});
