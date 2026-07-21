import "dotenv/config";
import { planWorkflowFile } from "./plan-workflow-file";

interface PlannerCliOptions {
  sourcePath?: string;
  outputPath?: string;
  referencePath?: string;
  reviewOutputPath?: string;
  diffOutputPath?: string;
  model?: string;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));

  if (!options.sourcePath) {
    printUsage();
    process.exitCode = 1;
    return;
  }

  const result = await planWorkflowFile(options.sourcePath, {
    outputPath: options.outputPath,
    referencePath: options.referencePath,
    reviewOutputPath: options.reviewOutputPath,
    diffOutputPath: options.diffOutputPath,
    model: options.model
  });

  console.log(`Generated: ${result.generatedPath}`);
  console.log(`Review: ${result.reviewPath}`);
  console.log(`Diff: ${result.diffPath}`);
  console.log(`Steps: ${result.stepCount}`);
  console.log(`Needs review: ${result.needsReview ? "yes" : "no"}`);
}

function parseArgs(args: string[]): PlannerCliOptions {
  const options: PlannerCliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    switch (arg) {
      case "--output":
        options.outputPath = readValue(args, index, arg);
        index += 1;
        break;

      case "--reference":
        options.referencePath = readValue(args, index, arg);
        index += 1;
        break;

      case "--review-output":
        options.reviewOutputPath = readValue(args, index, arg);
        index += 1;
        break;

      case "--diff-output":
        options.diffOutputPath = readValue(args, index, arg);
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

        if (options.sourcePath) {
          throw new Error(`Unexpected extra argument: ${arg}`);
        }

        options.sourcePath = arg;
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
  pnpm workflow:plan workflows/search-client/source.md [flags]

Flags:
  --output <path>             Generated workflow path. Default: workflow.generated.json next to the transcript.
  --reference <path>          Existing workflow to diff against. Default: workflow.json next to the transcript.
  --review-output <path>      Review metadata path. Default: workflow.generated.review.json.
  --diff-output <path>        Diff output path. Default: workflow.generated.diff.
  --model <model>             OpenAI model. Default: OPENAI_MODEL or gpt-5.6.
`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[workflow:plan] ${message}`);
  process.exitCode = 1;
});
