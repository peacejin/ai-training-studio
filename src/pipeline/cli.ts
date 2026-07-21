import "dotenv/config";
import { createConsoleLogger, type LogLevel } from "../logging";
import { PipelineExecutionError, runPipeline } from "./pipeline-runner";
import type { PipelineConfig } from "./pipeline-config";

interface PipelineCliOptions {
  workflowPath?: string;
  sourcePath?: string;
  configPath?: string;
  artifactsRoot?: string;
  runId?: string;
  dryRun: boolean;
  headed: boolean;
  storageStatePath?: string;
  plannerModel?: string;
  discoveryModel?: string;
  voiceModel?: string;
  voice?: string;
  ffmpegBinary?: string;
  logLevel?: LogLevel;
  configOverrides: Partial<PipelineConfig>;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const result = await runPipeline({
    workflowPath: options.workflowPath,
    sourcePath: options.sourcePath,
    configPath: options.configPath,
    artifactsRoot: options.artifactsRoot,
    runId: options.runId,
    dryRun: options.dryRun,
    headed: options.headed,
    storageStatePath: options.storageStatePath,
    plannerModel: options.plannerModel,
    discoveryModel: options.discoveryModel,
    voiceModel: options.voiceModel,
    voice: options.voice,
    ffmpegBinary: options.ffmpegBinary,
    logger: createConsoleLogger({ level: options.logLevel }),
    configOverrides: options.configOverrides
  });

  printResult(result.report);
}

function parseArgs(args: string[]): PipelineCliOptions {
  const options: PipelineCliOptions = {
    dryRun: false,
    headed: false,
    configOverrides: {}
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    switch (arg) {
      case "--workflow":
        options.workflowPath = readValue(args, index, arg);
        index += 1;
        break;

      case "--source":
        options.sourcePath = readValue(args, index, arg);
        index += 1;
        break;

      case "--config":
        options.configPath = readValue(args, index, arg);
        index += 1;
        break;

      case "--artifacts-dir":
        options.artifactsRoot = readValue(args, index, arg);
        index += 1;
        break;

      case "--run-id":
        options.runId = readValue(args, index, arg);
        index += 1;
        break;

      case "--dry-run":
        options.dryRun = true;
        break;

      case "--headed":
        options.headed = true;
        break;

      case "--storage-state":
        options.storageStatePath = readValue(args, index, arg);
        index += 1;
        break;

      case "--planner-model":
        options.plannerModel = readValue(args, index, arg);
        index += 1;
        break;

      case "--discovery-model":
        options.discoveryModel = readValue(args, index, arg);
        index += 1;
        break;

      case "--voice-model":
        options.voiceModel = readValue(args, index, arg);
        index += 1;
        break;

      case "--voice":
        options.voice = readValue(args, index, arg);
        index += 1;
        break;

      case "--voice-provider":
        options.configOverrides.voiceProvider = parseVoiceProvider(
          readValue(args, index, arg)
        );
        index += 1;
        break;

      case "--ffmpeg-binary":
        options.ffmpegBinary = readValue(args, index, arg);
        index += 1;
        break;

      case "--log-level":
        options.logLevel = parseLogLevelFlag(readValue(args, index, arg));
        index += 1;
        break;

      case "--no-cache":
        options.configOverrides.cache = false;
        break;

      case "--no-resume":
        options.configOverrides.resume = false;
        break;

      case "--plan":
        options.configOverrides.planner = true;
        break;

      case "--no-plan":
        options.configOverrides.planner = false;
        break;

      case "--discover":
        options.configOverrides.discovery = true;
        break;

      case "--no-discover":
        options.configOverrides.discovery = false;
        break;

      case "--no-execute":
        options.configOverrides.execute = false;
        break;

      case "--no-voice":
        options.configOverrides.voice = false;
        break;

      case "--no-video":
        options.configOverrides.video = false;
        break;

      case "--allow-sensitive":
        options.configOverrides.allowSensitive = true;
        break;

      case "--continue-on-error":
        options.configOverrides.continueOnError = true;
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

function printResult(report: {
  workflowId: string;
  runId: string;
  artifactDir: string;
  status: string;
  dryRun: boolean;
  resumed: boolean;
  stages: Array<{
    name: string;
    status: string;
    durationMs: number;
    outputs: string[];
    reason?: string;
  }>;
}): void {
  console.log(`Workflow: ${report.workflowId}`);
  console.log(`Run: ${report.runId}${report.resumed ? " (resumed)" : ""}`);
  console.log(`Mode: ${report.dryRun ? "dry-run" : "run"}`);
  console.log(`Status: ${report.status}`);
  console.log(`Artifacts: ${report.artifactDir}`);

  for (const stage of report.stages) {
    const reason = stage.reason ? ` - ${stage.reason}` : "";
    console.log(
      `- ${stage.name}: ${stage.status} (${stage.durationMs}ms)${reason}`
    );

    for (const output of stage.outputs) {
      console.log(`  ${output}`);
    }
  }
}

function parseVoiceProvider(value: string): "mock" | "openai" {
  if (value === "mock" || value === "openai") {
    return value;
  }

  throw new Error("--voice-provider must be mock or openai.");
}

function parseLogLevelFlag(value: string): LogLevel {
  if (
    value === "debug" ||
    value === "info" ||
    value === "warn" ||
    value === "error"
  ) {
    return value;
  }

  throw new Error("--log-level must be debug, info, warn, or error.");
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
  pnpm workflow:run [workflow.json] [flags]

Flags:
  --workflow <path>             Workflow path. Default: workflows/search-client/workflow.json.
  --source <path>               Transcript path for planner. Default: source.md next to workflow.
  --config <path>               Pipeline config. Default: pipeline.json.
  --artifacts-dir <dir>         Artifact root. Default: artifacts.
  --run-id <run-001|1>          Resume or target a specific run directory.
  --dry-run                     Show planned stages and artifact paths without executing.
  --headed                      Show the browser for execution/discovery.
  --storage-state <path>        Auth state path for browser stages.
  --plan / --no-plan            Override planner config.
  --discover / --no-discover    Override locator discovery config.
  --no-execute                  Skip browser execution.
  --no-voice                    Skip voice generation.
  --no-video                    Skip video composition.
  --no-cache                    Regenerate cacheable voice/video artifacts.
  --no-resume                   Always create the next run directory.
  --voice-provider <mock|openai>
  --voice <voice-name>
  --allow-sensitive             Allow flagged narration for external voice providers.
  --continue-on-error           Continue through voice generation failures when supported.
  --planner-model <model>
  --discovery-model <model>
  --voice-model <model>
  --ffmpeg-binary <path>
  --log-level <debug|info|warn|error>
`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[workflow:run] ${message}`);

  if (error instanceof PipelineExecutionError) {
    console.error(`Artifacts: ${error.artifactRun.runDir}`);
  }

  process.exitCode = 1;
});
