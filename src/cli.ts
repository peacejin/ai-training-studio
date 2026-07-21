import {
  WorkflowExecutionError,
  runWorkflowFile
} from "./executor/workflow-runner";

interface CliOptions {
  workflowPath?: string;
  dryRun: boolean;
  headed: boolean;
  outputDir?: string;
  reportDir?: string;
  reportPath?: string;
  storageStatePath?: string;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));

  if (!options.workflowPath) {
    printUsage();
    process.exitCode = 1;
    return;
  }

  const result = await runWorkflowFile(options.workflowPath, {
    dryRun: options.dryRun,
    headed: options.headed,
    outputDir: options.outputDir,
    reportDir: options.reportDir,
    reportPath: options.reportPath,
    storageStatePath: options.storageStatePath
  });

  console.log(`Workflow: ${result.workflowId}`);
  console.log(`Mode: ${result.dryRun ? "dry-run" : "record"}`);
  for (const step of result.steps) {
    console.log(`- ${step}`);
  }

  if (result.videoPath) {
    console.log(`Video: ${result.videoPath}`);
  }

  if (result.reportPath) {
    console.log(`Report: ${result.reportPath}`);
  }
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {
    dryRun: false,
    headed: false
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    switch (arg) {
      case "--workflow":
        options.workflowPath = readValue(args, index, arg);
        index += 1;
        break;

      case "--dry-run":
        options.dryRun = true;
        break;

      case "--headed":
        options.headed = true;
        break;

      case "--output-dir":
        options.outputDir = readValue(args, index, arg);
        index += 1;
        break;

      case "--report-dir":
        options.reportDir = readValue(args, index, arg);
        index += 1;
        break;

      case "--report-path":
        options.reportPath = readValue(args, index, arg);
        index += 1;
        break;

      case "--storage-state":
        options.storageStatePath = readValue(args, index, arg);
        index += 1;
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

function readValue(args: string[], index: number, flag: string): string {
  const value = args[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`${flag} requires a value`);
  }

  return value;
}

function printUsage(): void {
  console.log(`Usage:
  pnpm run workflow -- --workflow workflows/search-client/workflow.json [flags]

Flags:
  --dry-run                         Validate and print steps without browser actions.
  --headed                          Show the browser instead of running headless.
  --output-dir <dir>                Recording directory. Default: outputs/recordings.
  --report-dir <dir>                Report directory. Default: outputs/reports.
  --report-path <path>              Exact report file path.
  --storage-state <path>            Auth state path. Default: playwright/.auth/user.json.
`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[workflow] ${message}`);

  if (error instanceof WorkflowExecutionError && error.reportPath) {
    console.error(`Report: ${error.reportPath}`);
  }

  process.exitCode = 1;
});
