import "dotenv/config";
import { composeTrainingVideoForWorkflowFile } from "./video-runner";
import { formatFfmpegCommand } from "./ffmpeg-runner";
import type { VideoTransition } from "./types";

const DEFAULT_WORKFLOW_PATH = "workflows/search-client/workflow.json";

interface VideoCliOptions {
  workflowPath: string;
  executionReportPath?: string;
  voiceManifestPath?: string;
  outputDir?: string;
  transition?: VideoTransition;
  dryRun: boolean;
  force: boolean;
  ffmpegBinary?: string;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const result = await composeTrainingVideoForWorkflowFile(options.workflowPath, {
    executionReportPath: options.executionReportPath,
    voiceManifestPath: options.voiceManifestPath,
    outputDir: options.outputDir,
    transition: options.transition,
    dryRun: options.dryRun,
    force: options.force,
    ffmpegBinary: options.ffmpegBinary
  });

  console.log(`Workflow: ${result.workflowId}`);
  console.log(`Mode: ${result.dryRun ? "dry-run" : "render"}`);
  console.log(`Output: ${result.outputDir}`);
  console.log(
    `Timeline: ${result.timeline.timelinePath}${result.dryRun ? " (dry-run, not written)" : ""}`
  );
  console.log(
    `Captions: ${result.captionsPath}${result.dryRun ? " (dry-run, not written)" : ""}`
  );

  for (const step of result.steps) {
    console.log(
      `- ${String(step.order).padStart(3, "0")} ${step.stepId}: ${step.status} -> ${step.clipPath}`
    );
  }

  if (result.commands.length > 0) {
    console.log("FFmpeg commands:");
    for (const command of result.commands) {
      console.log(`$ ${formatFfmpegCommand(command)}`);
    }
  } else {
    console.log("FFmpeg commands: none; video outputs are cached.");
  }

  console.log(`Training video: ${result.trainingVideoPath}`);
}

function parseArgs(args: string[]): VideoCliOptions {
  const options: VideoCliOptions = {
    workflowPath: DEFAULT_WORKFLOW_PATH,
    dryRun: false,
    force: false
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    switch (arg) {
      case "--workflow":
        options.workflowPath = readValue(args, index, arg);
        index += 1;
        break;

      case "--execution-report":
        options.executionReportPath = readValue(args, index, arg);
        index += 1;
        break;

      case "--voice-manifest":
        options.voiceManifestPath = readValue(args, index, arg);
        index += 1;
        break;

      case "--output-dir":
        options.outputDir = readValue(args, index, arg);
        index += 1;
        break;

      case "--transition":
        options.transition = parseTransition(readValue(args, index, arg));
        index += 1;
        break;

      case "--dry-run":
        options.dryRun = true;
        break;

      case "--force":
        options.force = true;
        break;

      case "--ffmpeg-binary":
        options.ffmpegBinary = readValue(args, index, arg);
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

        options.workflowPath = arg;
        break;
    }
  }

  return options;
}

function parseTransition(value: string): VideoTransition {
  if (value === "fade" || value === "none") {
    return value;
  }

  throw new Error("--transition must be fade or none.");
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
  pnpm workflow:video [workflow.json] [flags]
  pnpm workflow:video --dry-run

Flags:
  --workflow <path>             Workflow path. Default: workflows/search-client/workflow.json.
  --execution-report <path>     Execution report path. Default: latest report for the workflow.
  --voice-manifest <path>       Voice manifest path. Default: outputs/voice/<workflow-id>/manifest.json.
  --output-dir <directory>      Video output directory. Default: outputs/video.
  --transition <fade|none>      Timeline transition metadata. Default: fade.
  --dry-run                     Validate files, compute timeline, and print FFmpeg commands.
  --force                       Rebuild clips and final video even when outputs exist.
  --ffmpeg-binary <path>        FFmpeg binary. Default: ffmpeg.
`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[workflow:video] ${message}`);
  process.exitCode = 1;
});
