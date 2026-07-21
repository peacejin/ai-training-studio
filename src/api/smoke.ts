import "dotenv/config";
import { nullLogger } from "../logging";
import { listenDashboardServer } from "./server";

export interface ApiSmokeTestOptions {
  artifactsRoot?: string;
  publicDir?: string;
}

export interface ApiSmokeCheck {
  name: string;
  url: string;
  status: "pass" | "fail";
  statusCode?: number;
  message?: string;
}

export interface ApiSmokeTestResult {
  status: "pass" | "fail";
  checks: ApiSmokeCheck[];
}

export async function runApiSmokeTest(
  options: ApiSmokeTestOptions = {}
): Promise<ApiSmokeTestResult> {
  const handle = await listenDashboardServer({
    host: "127.0.0.1",
    port: 0,
    artifactsRoot: options.artifactsRoot,
    publicDir: options.publicDir,
    logger: nullLogger
  });

  try {
    const checks = await Promise.all([
      checkEndpoint("health", `${handle.url}/api/health`),
      checkEndpoint("openapi", `${handle.url}/api/openapi.json`),
      checkEndpoint("docs", `${handle.url}/api/docs`, "text/html"),
      checkEndpoint("projects", `${handle.url}/api/projects`),
      checkEndpoint("dashboard", handle.url, "text/html")
    ]);

    return {
      status: checks.every((check) => check.status === "pass") ? "pass" : "fail",
      checks
    };
  } finally {
    await handle.close();
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const result = await runApiSmokeTest(options);

  for (const check of result.checks) {
    const suffix = check.message ? ` - ${check.message}` : "";
    console.log(
      `${check.status.toUpperCase()} ${check.name} ${check.statusCode ?? ""} ${check.url}${suffix}`
    );
  }

  if (result.status === "fail") {
    process.exitCode = 1;
  }
}

async function checkEndpoint(
  name: string,
  url: string,
  expectedContentType = "application/json"
): Promise<ApiSmokeCheck> {
  try {
    const response = await fetch(url);
    const contentType = response.headers.get("content-type") ?? "";

    if (!response.ok) {
      return {
        name,
        url,
        status: "fail",
        statusCode: response.status,
        message: `Expected 2xx, received ${response.status}.`
      };
    }

    if (!contentType.includes(expectedContentType)) {
      return {
        name,
        url,
        status: "fail",
        statusCode: response.status,
        message: `Expected ${expectedContentType}, received ${contentType}.`
      };
    }

    return {
      name,
      url,
      status: "pass",
      statusCode: response.status
    };
  } catch (error) {
    return {
      name,
      url,
      status: "fail",
      message: error instanceof Error ? error.message : String(error)
    };
  }
}

function parseArgs(args: string[]): ApiSmokeTestOptions {
  const options: ApiSmokeTestOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    switch (arg) {
      case "--artifacts-dir":
        options.artifactsRoot = readValue(args, index, arg);
        index += 1;
        break;

      case "--public-dir":
        options.publicDir = readValue(args, index, arg);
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
  pnpm api:smoke [flags]

Flags:
  --artifacts-dir <dir>          Artifact root. Default: artifacts.
  --public-dir <dir>             Dashboard static asset directory. Default: src/dashboard.
`);
}

if (require.main === module) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[api:smoke] ${message}`);
    process.exitCode = 1;
  });
}
