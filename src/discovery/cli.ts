import "dotenv/config";
import { discoverWorkflowFile } from "./discovery-runner";
import { StagehandDiscoveryProvider } from "./stagehand-discovery-provider";

interface DiscoveryCliOptions {
  workflowPath?: string;
  outputPath?: string;
  headed: boolean;
  storageStatePath?: string;
  model?: string;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));

  if (!options.workflowPath) {
    printUsage();
    process.exitCode = 1;
    return;
  }

  const provider = new StagehandDiscoveryProvider({
    model: options.model
  });

  const result = await discoverWorkflowFile(options.workflowPath, {
    outputPath: options.outputPath,
    headed: options.headed,
    storageStatePath: options.storageStatePath,
    discoveryProvider: provider
  });

  const generatedCount = result.report.steps.filter(
    (step) => step.status === "candidates_generated"
  ).length;
  const existingCount = result.report.steps.filter(
    (step) => step.status === "existing_locator_found"
  ).length;

  console.log(`Candidates: ${result.outputPath}`);
  console.log(`Existing locators found: ${existingCount}`);
  console.log(`Steps with new candidates: ${generatedCount}`);
  console.log("Workflow was not modified.");
}

function parseArgs(args: string[]): DiscoveryCliOptions {
  const options: DiscoveryCliOptions = {
    headed: false
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    switch (arg) {
      case "--output":
        options.outputPath = readValue(args, index, arg);
        index += 1;
        break;

      case "--headed":
        options.headed = true;
        break;

      case "--storage-state":
        options.storageStatePath = readValue(args, index, arg);
        index += 1;
        break;

      case "--model":
        options.model = readValue(args, index, arg);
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

function readValue(args: string[], index: number, flag: string): string {
  const value = args[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`${flag} requires a value`);
  }

  return value;
}

function printUsage(): void {
  console.log(`Usage:
  pnpm workflow:discover workflows/search-client/workflow.json [flags]

Flags:
  --output <path>             Candidate output path. Default: locator-candidates.json next to the workflow.
  --headed                    Show the browser instead of running headless.
  --storage-state <path>      Auth state path. Default: playwright/.auth/user.json.
  --model <model>             Stagehand model. Default: STAGEHAND_MODEL or openai/gpt-5.
`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[workflow:discover] ${message}`);
  process.exitCode = 1;
});
