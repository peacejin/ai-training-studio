import "dotenv/config";
import { validateRuntimeConfiguration } from "./validation";

interface DoctorCliOptions {
  configPath?: string;
  workflowPath?: string;
  sourcePath?: string;
  artifactsRoot?: string;
  json: boolean;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const report = await validateRuntimeConfiguration({
    configPath: options.configPath,
    workflowPath: options.workflowPath,
    sourcePath: options.sourcePath,
    artifactsRoot: options.artifactsRoot
  });

  if (options.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    printReport(report);
  }

  if (report.status === "fail") {
    process.exitCode = 1;
  }
}

function parseArgs(args: string[]): DoctorCliOptions {
  const options: DoctorCliOptions = {
    json: false
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    switch (arg) {
      case "--config":
        options.configPath = readValue(args, index, arg);
        index += 1;
        break;

      case "--workflow":
        options.workflowPath = readValue(args, index, arg);
        index += 1;
        break;

      case "--source":
        options.sourcePath = readValue(args, index, arg);
        index += 1;
        break;

      case "--artifacts-dir":
        options.artifactsRoot = readValue(args, index, arg);
        index += 1;
        break;

      case "--json":
        options.json = true;
        break;

      case "--help":
      case "-h":
        printUsage();
        process.exit(0);
        break;

      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

function printReport(report: Awaited<ReturnType<typeof validateRuntimeConfiguration>>): void {
  console.log(`Configuration: ${report.status}`);
  console.log(`Generated: ${report.generatedAt}`);
  console.log(`Config: ${report.inputs.configPath}`);
  console.log(`Workflow: ${report.inputs.workflowPath}`);
  console.log(`Source: ${report.inputs.sourcePath}`);
  console.log(`Artifacts: ${report.inputs.artifactsRoot}`);

  for (const check of report.checks) {
    console.log(`- ${check.status.toUpperCase()} ${check.id}: ${check.message}`);

    if (check.hint) {
      console.log(`  Hint: ${check.hint}`);
    }
  }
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
  pnpm workflow:doctor [flags]

Flags:
  --config <path>               Pipeline config path. Default: pipeline.json.
  --workflow <path>             Workflow path. Default: workflows/search-client/workflow.json.
  --source <path>               Transcript path. Default: source.md next to workflow.
  --artifacts-dir <dir>         Artifact root. Default: artifacts.
  --json                        Print the validation report as JSON.
`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[workflow:doctor] ${message}`);
  process.exitCode = 1;
});
