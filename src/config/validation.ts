import { constants } from "node:fs";
import { access, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { resolveFfprobeBinary } from "../voice/audio-metadata";
import { resolveFfmpegBinary } from "../video/ffmpeg-runner";
import {
  DEFAULT_PIPELINE_CONFIG_PATH,
  PipelineConfigSchema,
  type PipelineConfig
} from "../pipeline/pipeline-config";
import { parseWorkflowJson, listHighRiskSteps } from "../schema/workflow";

export type ValidationCheckStatus = "pass" | "warn" | "fail";
export type ValidationReportStatus = "pass" | "warning" | "fail";

export interface ValidationCheck {
  id: string;
  status: ValidationCheckStatus;
  message: string;
  hint?: string;
  details?: unknown;
}

export interface RuntimeConfigValidationReport {
  status: ValidationReportStatus;
  generatedAt: string;
  inputs: {
    configPath: string;
    workflowPath: string;
    sourcePath: string;
    artifactsRoot: string;
  };
  config?: PipelineConfig;
  checks: ValidationCheck[];
}

export interface RuntimeConfigValidationOptions {
  configPath?: string;
  workflowPath?: string;
  sourcePath?: string;
  artifactsRoot?: string;
  env?: NodeJS.ProcessEnv;
}

const DEFAULT_WORKFLOW_PATH = "workflows/search-client/workflow.json";
const DEFAULT_ARTIFACTS_ROOT = "artifacts";

export async function validateRuntimeConfiguration(
  options: RuntimeConfigValidationOptions = {}
): Promise<RuntimeConfigValidationReport> {
  const configPath = options.configPath ?? DEFAULT_PIPELINE_CONFIG_PATH;
  const workflowPath = options.workflowPath ?? DEFAULT_WORKFLOW_PATH;
  const sourcePath =
    options.sourcePath ?? path.join(path.dirname(workflowPath), "source.md");
  const artifactsRoot = options.artifactsRoot ?? DEFAULT_ARTIFACTS_ROOT;
  const env = options.env ?? process.env;
  const checks: ValidationCheck[] = [];
  const config = await readPipelineConfig(configPath, checks);

  checks.push(await validateWorkflow(workflowPath));

  if (config?.planner) {
    checks.push(await validateReadableFile("source", sourcePath, {
      failMessage: `Planner transcript not found: ${sourcePath}`,
      hint: "Create the transcript file or pass --source with the correct path."
    }));
  } else {
    checks.push({
      id: "source",
      status: "pass",
      message: "Planner is disabled, so a transcript is not required."
    });
  }

  checks.push(await validateArtifactsRoot(artifactsRoot));

  if (config) {
    checks.push(...validateCredentials(config, env));
    checks.push(...(await validateBinaryResolution(config)));
    checks.push(...validateStageCompatibility(config));
  }

  return {
    status: summarizeStatus(checks),
    generatedAt: new Date().toISOString(),
    inputs: {
      configPath,
      workflowPath,
      sourcePath,
      artifactsRoot
    },
    config,
    checks
  };
}

async function readPipelineConfig(
  configPath: string,
  checks: ValidationCheck[]
): Promise<PipelineConfig | undefined> {
  let raw: string | undefined;

  try {
    raw = await readFile(configPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      const config = PipelineConfigSchema.parse({});
      checks.push({
        id: "pipeline_config",
        status: "warn",
        message: `Pipeline config not found at ${configPath}; defaults will be used.`,
        hint: "Create pipeline.json when you want reproducible stage settings."
      });
      return config;
    }

    checks.push({
      id: "pipeline_config",
      status: "fail",
      message: `Unable to read pipeline config: ${errorToMessage(error)}`
    });
    return undefined;
  }

  try {
    const parsed = PipelineConfigSchema.safeParse(JSON.parse(raw));

    if (!parsed.success) {
      checks.push({
        id: "pipeline_config",
        status: "fail",
        message: `Pipeline config failed validation: ${formatZodError(parsed.error)}`,
        hint: "Check boolean fields and voiceProvider in pipeline.json.",
        details: parsed.error.issues
      });
      return undefined;
    }

    checks.push({
      id: "pipeline_config",
      status: "pass",
      message: `Pipeline config is valid: ${configPath}`
    });
    return parsed.data;
  } catch (error) {
    checks.push({
      id: "pipeline_config",
      status: "fail",
      message: `Pipeline config is not valid JSON: ${errorToMessage(error)}`,
      hint: "Fix the JSON syntax before running the pipeline."
    });
    return undefined;
  }
}

async function validateWorkflow(workflowPath: string): Promise<ValidationCheck> {
  const readable = await validateReadableFile("workflow", workflowPath, {
    failMessage: `Workflow file not found: ${workflowPath}`,
    hint: "Pass --workflow or create the default workflow file."
  });

  if (readable.status === "fail") {
    return readable;
  }

  try {
    const workflow = parseWorkflowJson(
      JSON.parse(await readFile(workflowPath, "utf8"))
    );
    const highRiskSteps = listHighRiskSteps(workflow);

    if (highRiskSteps.length > 0) {
      return {
        id: "workflow",
        status: "warn",
        message: `Workflow is valid but contains ${highRiskSteps.length} high-risk step(s).`,
        hint: "High-risk steps are blocked before browser execution.",
        details: highRiskSteps.map((step) => step.id)
      };
    }

    return {
      id: "workflow",
      status: "pass",
      message: `Workflow schema is valid: ${workflow.title}`,
      details: {
        workflowId: workflow.id,
        steps: workflow.steps.length
      }
    };
  } catch (error) {
    return {
      id: "workflow",
      status: "fail",
      message: `Workflow failed validation: ${errorToMessage(error)}`,
      hint: "Fix workflow.json before planning, execution, voice, or video stages."
    };
  }
}

async function validateReadableFile(
  id: string,
  filePath: string,
  messages: {
    failMessage: string;
    hint: string;
  }
): Promise<ValidationCheck> {
  try {
    const stats = await stat(filePath);

    if (!stats.isFile()) {
      return {
        id,
        status: "fail",
        message: `${filePath} exists but is not a file.`,
        hint: messages.hint
      };
    }

    await access(filePath, constants.R_OK);
    return {
      id,
      status: "pass",
      message: `Readable file found: ${filePath}`
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return {
        id,
        status: "fail",
        message: messages.failMessage,
        hint: messages.hint
      };
    }

    return {
      id,
      status: "fail",
      message: `Unable to read ${filePath}: ${errorToMessage(error)}`,
      hint: messages.hint
    };
  }
}

async function validateArtifactsRoot(
  artifactsRoot: string
): Promise<ValidationCheck> {
  try {
    const stats = await stat(artifactsRoot);

    if (!stats.isDirectory()) {
      return {
        id: "artifacts_root",
        status: "fail",
        message: `Artifacts path exists but is not a directory: ${artifactsRoot}`,
        hint: "Choose a directory path for --artifacts-dir."
      };
    }

    await access(artifactsRoot, constants.R_OK | constants.W_OK);
    return {
      id: "artifacts_root",
      status: "pass",
      message: `Artifacts directory is readable and writable: ${artifactsRoot}`
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      const parent = path.dirname(path.resolve(artifactsRoot));
      try {
        await access(parent, constants.W_OK);
        return {
          id: "artifacts_root",
          status: "warn",
          message: `Artifacts directory does not exist yet: ${artifactsRoot}`,
          hint: "The pipeline will create it on the first non-dry-run execution."
        };
      } catch {
        return {
          id: "artifacts_root",
          status: "fail",
          message: `Artifacts directory cannot be created under ${parent}.`,
          hint: "Choose a writable --artifacts-dir."
        };
      }
    }

    return {
      id: "artifacts_root",
      status: "fail",
      message: `Unable to inspect artifacts directory: ${errorToMessage(error)}`,
      hint: "Choose a readable and writable artifacts directory."
    };
  }
}

function validateCredentials(
  config: PipelineConfig,
  env: NodeJS.ProcessEnv
): ValidationCheck[] {
  const requiresOpenAi =
    config.planner || config.discovery || config.voiceProvider === "openai";

  if (!requiresOpenAi) {
    return [
      {
        id: "openai_api_key",
        status: "pass",
        message: "OpenAI API key is not required by the enabled stages."
      }
    ];
  }

  if (env.OPENAI_API_KEY) {
    return [
      {
        id: "openai_api_key",
        status: "pass",
        message: "OPENAI_API_KEY is configured for AI-enabled stages."
      }
    ];
  }

  return [
    {
      id: "openai_api_key",
      status: "fail",
      message: "OPENAI_API_KEY is required by the enabled AI stage(s).",
      hint: "Set OPENAI_API_KEY in .env or disable planner/discovery/openai voice."
    }
  ];
}

async function validateBinaryResolution(
  config: PipelineConfig
): Promise<ValidationCheck[]> {
  const checks: ValidationCheck[] = [];

  if (config.video) {
    checks.push(await validateResolvedBinary("ffmpeg", resolveFfmpegBinary()));
  } else {
    checks.push({
      id: "ffmpeg",
      status: "pass",
      message: "Video is disabled, so FFmpeg is not required."
    });
  }

  if (config.voice && config.voiceProvider === "openai") {
    checks.push(await validateResolvedBinary("ffprobe", resolveFfprobeBinary()));
  } else {
    checks.push({
      id: "ffprobe",
      status: "pass",
      message: "Non-WAV audio duration checks are not required by the enabled stages."
    });
  }

  return checks;
}

async function validateResolvedBinary(
  id: string,
  binaryPath: string
): Promise<ValidationCheck> {
  if (binaryPath.includes(path.sep) || path.isAbsolute(binaryPath)) {
    try {
      await access(binaryPath, constants.X_OK);
      return {
        id,
        status: "pass",
        message: `${id} binary is executable: ${binaryPath}`
      };
    } catch {
      return {
        id,
        status: "fail",
        message: `${id} binary is not executable: ${binaryPath}`,
        hint: `Set ${id.toUpperCase()}_PATH or reinstall dependencies.`
      };
    }
  }

  return {
    id,
    status: "warn",
    message: `${id} will be resolved from PATH at runtime: ${binaryPath}`,
    hint: `Run the relevant command with --dry-run or set ${id.toUpperCase()}_PATH to verify an exact binary.`
  };
}

function validateStageCompatibility(config: PipelineConfig): ValidationCheck[] {
  const checks: ValidationCheck[] = [];

  if (config.video && (!config.execute || !config.voice)) {
    checks.push({
      id: "stage_compatibility",
      status: "warn",
      message: "Video is enabled while execution or voice is disabled.",
      hint: "This is valid only when the run already has recording and voice artifacts."
    });
  } else {
    checks.push({
      id: "stage_compatibility",
      status: "pass",
      message: "Enabled stages are compatible."
    });
  }

  return checks;
}

function summarizeStatus(checks: ValidationCheck[]): ValidationReportStatus {
  if (checks.some((check) => check.status === "fail")) {
    return "fail";
  }
  if (checks.some((check) => check.status === "warn")) {
    return "warning";
  }

  return "pass";
}

function formatZodError(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join(".") || "config"}: ${issue.message}`)
    .join("; ");
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
