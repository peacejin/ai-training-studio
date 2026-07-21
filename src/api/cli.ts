import "dotenv/config";
import { createConsoleLogger, type LogLevel } from "../logging";
import { listenDashboardServer } from "./server";

interface DashboardCliOptions {
  host?: string;
  port?: number;
  artifactsRoot?: string;
  publicDir?: string;
  workflowPath?: string;
  sourcePath?: string;
  configPath?: string;
  logLevel?: LogLevel;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const handle = await listenDashboardServer({
    host: options.host,
    port: options.port,
    artifactsRoot: options.artifactsRoot,
    publicDir: options.publicDir,
    workflowPath: options.workflowPath,
    sourcePath: options.sourcePath,
    configPath: options.configPath,
    logger: createConsoleLogger({ level: options.logLevel })
  });

  console.log(`Dashboard: ${handle.url}`);
  console.log(`API: ${handle.url}/api`);
  console.log(`Artifacts: ${options.artifactsRoot ?? "artifacts"}`);

  const close = async () => {
    await handle.close();
    process.exit(0);
  };

  process.once("SIGINT", () => {
    void close();
  });
  process.once("SIGTERM", () => {
    void close();
  });
}

function parseArgs(args: string[]): DashboardCliOptions {
  const options: DashboardCliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    switch (arg) {
      case "--host":
        options.host = readValue(args, index, arg);
        index += 1;
        break;

      case "--port":
        options.port = Number(readValue(args, index, arg));
        if (!Number.isInteger(options.port) || options.port < 0) {
          throw new Error("--port must be a non-negative integer.");
        }
        index += 1;
        break;

      case "--artifacts-dir":
        options.artifactsRoot = readValue(args, index, arg);
        index += 1;
        break;

      case "--public-dir":
        options.publicDir = readValue(args, index, arg);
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

      case "--config":
        options.configPath = readValue(args, index, arg);
        index += 1;
        break;

      case "--log-level":
        options.logLevel = parseLogLevelFlag(readValue(args, index, arg));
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
  pnpm workflow:dashboard [flags]

Flags:
  --host <host>                  Host. Default: 127.0.0.1.
  --port <port>                  Port. Default: 5174.
  --artifacts-dir <dir>          Artifact root. Default: artifacts.
  --public-dir <dir>             Dashboard static asset directory. Default: src/dashboard.
  --workflow <path>              Default workflow path for POST /api/workflow/run.
  --source <path>                Default transcript path for POST /api/workflow/run.
  --config <path>                Default pipeline config path for POST /api/workflow/run.
  --log-level <level>            debug, info, warn, or error. Default: info.
`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[dashboard] ${message}`);
  process.exitCode = 1;
});
