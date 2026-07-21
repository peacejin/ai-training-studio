import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { compileWorkflow } from "../compiler";
import { startDemoServer, type DemoServerHandle } from "../demo/server";
import { discoverWorkflowFile } from "../discovery/discovery-runner";
import { StagehandDiscoveryProvider } from "../discovery/stagehand-discovery-provider";
import { runWorkflowFile } from "../executor/workflow-runner";
import { nullLogger, type Logger } from "../logging";
import { planWorkflowFile } from "../planner/plan-workflow-file";
import { parseWorkflowJson, type Workflow } from "../schema/workflow";
import { generateVoiceForWorkflowFile } from "../voice";
import { composeTrainingVideoForWorkflowFile } from "../video";
import {
  copyWorkflowIntoArtifactRun,
  resolveArtifactRun,
  sanitizeArtifactPart,
  voiceManifestPathForRun,
  type ArtifactRun
} from "./artifact-manager";
import { loadPipelineConfig, type PipelineConfig } from "./pipeline-config";
import type {
  PipelineReport,
  PipelineRunResult,
  PipelineRunStatus,
  PipelineStageName,
  PipelineStageReport,
  PipelineStageStatus
} from "./types";

export interface PipelineRunnerOptions {
  workflowPath?: string;
  sourcePath?: string;
  configPath?: string;
  configOverrides?: Partial<PipelineConfig>;
  artifactsRoot?: string;
  runId?: string;
  dryRun?: boolean;
  headed?: boolean;
  storageStatePath?: string;
  plannerModel?: string;
  discoveryModel?: string;
  voiceModel?: string;
  voice?: string;
  ffmpegBinary?: string;
  logger?: Logger;
  adapters?: PipelineAdapters;
}

export interface PipelineAdapters {
  planWorkflowFile?: typeof planWorkflowFile;
  discoverWorkflowFile?: typeof discoverWorkflowFile;
  runWorkflowFile?: typeof runWorkflowFile;
  generateVoiceForWorkflowFile?: typeof generateVoiceForWorkflowFile;
  composeTrainingVideoForWorkflowFile?: typeof composeTrainingVideoForWorkflowFile;
}

const DEFAULT_WORKFLOW_PATH = "workflows/search-client/workflow.json";

export async function runPipeline(
  options: PipelineRunnerOptions = {}
): Promise<PipelineRunResult> {
  const logger = options.logger ?? nullLogger;
  const workflowInputPath = options.workflowPath ?? DEFAULT_WORKFLOW_PATH;
  const sourcePath =
    options.sourcePath ?? path.join(path.dirname(workflowInputPath), "source.md");
  const loadedConfig = await loadPipelineConfig(options.configPath);
  const config = {
    ...loadedConfig,
    ...options.configOverrides
  };
  const initialWorkflowId = await inferWorkflowId(workflowInputPath, sourcePath);
  const artifactRun = await resolveArtifactRun({
    workflowId: initialWorkflowId,
    artifactsRoot: options.artifactsRoot,
    runId: options.runId,
    resume: config.resume,
    dryRun: options.dryRun
  });
  const builder = new PipelineReportBuilder(
    artifactRun,
    config,
    Boolean(options.dryRun),
    logger
  );
  let demoServer: DemoServerHandle | undefined;

  try {
    logger.info({
      event: "pipeline.started",
      workflowId: artifactRun.workflowId,
      runId: artifactRun.runId,
      workflowPath: workflowInputPath,
      sourcePath,
      artifactDir: artifactRun.runDir,
      dryRun: Boolean(options.dryRun)
    });

    if (options.dryRun) {
      await planDryRunStages(builder, artifactRun, config);
      const report = builder.finalize("dry-run");
      logger.info({
        event: "pipeline.completed",
        workflowId: artifactRun.workflowId,
        runId: artifactRun.runId,
        status: report.status,
        dryRun: report.dryRun,
        durationMs: report.durationMs
      });
      return {
        workflowId: artifactRun.workflowId,
        runId: artifactRun.runId,
        artifactRun,
        report
      };
    }

    const adapters = {
      planWorkflowFile,
      discoverWorkflowFile,
      runWorkflowFile,
      generateVoiceForWorkflowFile,
      composeTrainingVideoForWorkflowFile,
      ...options.adapters
    };

    await ensureRunDirectory(artifactRun);
    let activeWorkflowPath = artifactRun.paths.workflowPath;
    let workflow: Workflow;

    if (config.planner) {
      await runStage(builder, "plan", async () => {
        const result = await adapters.planWorkflowFile(sourcePath, {
          outputPath: artifactRun.paths.workflowPath,
          referencePath: workflowInputPath,
          reviewOutputPath: artifactRun.paths.plannerReviewPath,
          diffOutputPath: artifactRun.paths.plannerDiffPath,
          model: options.plannerModel
        });

        return [
          result.generatedPath,
          result.reviewPath,
          result.diffPath
        ];
      });
    } else {
      await copyWorkflowIntoArtifactRun(workflowInputPath, artifactRun, {
        preserveExisting: config.resume
      });
      builder.addSkippedStage("plan", "Planner disabled by pipeline config.", [
        artifactRun.paths.workflowPath
      ]);
    }

    workflow = await readWorkflow(activeWorkflowPath);

    if (workflow.environment === "local_demo" && (config.discovery || config.execute)) {
      demoServer = await startDemoServer(0);
      workflow = withDemoServerUrl(workflow, `${demoServer.url}/demo-crm.html`);
      await writeWorkflow(activeWorkflowPath, workflow);
    }

    await runStage(builder, "compile", async () => {
      const compiled = compileWorkflow(workflow);
      return [`${compiled.instructions.length} executable instruction(s)`];
    });

    if (config.discovery) {
      await runStage(builder, "discover", async () => {
        const discoveryOptions: Parameters<typeof discoverWorkflowFile>[1] = {
          outputPath: artifactRun.paths.locatorCandidatesPath,
          headed: options.headed,
          storageStatePath: options.storageStatePath
        };

        if (!options.adapters?.discoverWorkflowFile) {
          discoveryOptions.discoveryProvider = new StagehandDiscoveryProvider({
            model: options.discoveryModel
          });
        }

        const result = await adapters.discoverWorkflowFile(
          activeWorkflowPath,
          discoveryOptions
        );
        return [result.outputPath];
      });
    } else {
      builder.addSkippedStage(
        "discover",
        "Locator discovery disabled by pipeline config."
      );
    }

    if (config.execute) {
      await runStage(builder, "execute", async () => {
        const result = await adapters.runWorkflowFile(activeWorkflowPath, {
          outputDir: artifactRun.paths.recordingDir,
          reportPath: artifactRun.paths.executionReportPath,
          headed: options.headed,
          storageStatePath: options.storageStatePath
        });

        return [
          artifactRun.paths.executionReportPath,
          ...(result.videoPath ? [result.videoPath] : [])
        ];
      });
    } else {
      builder.addSkippedStage(
        "execute",
        "Execution disabled by pipeline config.",
        existingOutputs([artifactRun.paths.executionReportPath])
      );
    }

    const voiceManifestPath = voiceManifestPathForRun(artifactRun, workflow.id);

    if (config.voice) {
      await runStage(builder, "voice", async () => {
        const result = await adapters.generateVoiceForWorkflowFile(activeWorkflowPath, {
          outputDir: artifactRun.paths.voiceRootDir,
          providerName: config.voiceProvider,
          force: !config.cache,
          continueOnError: config.continueOnError,
          allowSensitive: config.allowSensitive,
          model: options.voiceModel,
          voice: options.voice
        });

        return [result.manifestPath];
      });
    } else {
      builder.addSkippedStage(
        "voice",
        "Voice generation disabled by pipeline config.",
        existingOutputs([voiceManifestPath])
      );
    }

    if (config.video) {
      await runStage(builder, "video", async () => {
        const result = await adapters.composeTrainingVideoForWorkflowFile(
          activeWorkflowPath,
          {
            executionReportPath: artifactRun.paths.executionReportPath,
            voiceManifestPath,
            outputDir: artifactRun.paths.videoOutputDir,
            force: !config.cache,
            ffmpegBinary: options.ffmpegBinary
          }
        );

        return [
          result.timeline.timelinePath,
          result.captionsPath,
          result.trainingVideoPath
        ];
      });
    } else {
      builder.addSkippedStage(
        "video",
        "Video composition disabled by pipeline config.",
        existingOutputs([
          artifactRun.paths.timelinePath,
          artifactRun.paths.captionsPath,
          artifactRun.paths.trainingVideoPath
        ])
      );
    }

    const report = builder.finalize("success");
    await writePipelineReport(artifactRun.paths.pipelineReportPath, report);
    logger.info({
      event: "pipeline.completed",
      workflowId: artifactRun.workflowId,
      runId: artifactRun.runId,
      status: report.status,
      dryRun: report.dryRun,
      durationMs: report.durationMs,
      artifactDir: artifactRun.runDir
    });

    return {
      workflowId: artifactRun.workflowId,
      runId: artifactRun.runId,
      artifactRun,
      report
    };
  } catch (error) {
    const report = builder.finalize("failed");

    if (!options.dryRun) {
      await writePipelineReport(artifactRun.paths.pipelineReportPath, report);
    }

    logger.error({
      event: "pipeline.failed",
      workflowId: artifactRun.workflowId,
      runId: artifactRun.runId,
      status: report.status,
      dryRun: report.dryRun,
      durationMs: report.durationMs,
      artifactDir: artifactRun.runDir,
      error
    });

    throw new PipelineExecutionError(
      `Pipeline ${artifactRun.workflowId}/${artifactRun.runId} failed: ${errorToMessage(error)}`,
      {
        cause: error,
        artifactRun,
        report
      }
    );
  } finally {
    if (demoServer) {
      await demoServer.close();
    }
  }
}

export class PipelineExecutionError extends Error {
  readonly artifactRun: ArtifactRun;
  readonly report: PipelineReport;

  constructor(
    message: string,
    options: {
      cause: unknown;
      artifactRun: ArtifactRun;
      report: PipelineReport;
    }
  ) {
    super(message);
    this.name = "PipelineExecutionError";
    this.artifactRun = options.artifactRun;
    this.report = options.report;
    (this as { cause?: unknown }).cause = options.cause;
  }
}

export async function writePipelineReport(
  reportPath: string,
  report: PipelineReport
): Promise<void> {
  await mkdir(path.dirname(reportPath), { recursive: true });
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
}

class PipelineReportBuilder {
  private readonly startedAt = new Date();
  private readonly startedAtMs = Date.now();
  private readonly stages: PipelineStageReport[] = [];

  constructor(
    private readonly artifactRun: ArtifactRun,
    private readonly config: PipelineConfig,
    private readonly dryRun: boolean,
    private readonly logger: Logger
  ) {}

  addSkippedStage(
    name: PipelineStageName,
    reason: string,
    outputs: string[] = []
  ): void {
    const timestamp = new Date().toISOString();
    this.stages.push({
      name,
      status: this.dryRun ? "planned" : "skipped",
      startedAt: timestamp,
      finishedAt: timestamp,
      durationMs: 0,
      outputs,
      reason
    });
    this.logger.info({
      event: "pipeline.stage.skipped",
      workflowId: this.artifactRun.workflowId,
      runId: this.artifactRun.runId,
      stage: name,
      status: this.dryRun ? "planned" : "skipped",
      outputs,
      reason
    });
  }

  async runStage(
    name: PipelineStageName,
    run: () => Promise<string[]>
  ): Promise<void> {
    const startedAtMs = Date.now();
    const startedAt = new Date(startedAtMs).toISOString();
    this.logger.info({
      event: "pipeline.stage.started",
      workflowId: this.artifactRun.workflowId,
      runId: this.artifactRun.runId,
      stage: name
    });

    try {
      const outputs = await run();
      const finishedAtMs = Date.now();
      this.stages.push({
        name,
        status: "success",
        startedAt,
        finishedAt: new Date(finishedAtMs).toISOString(),
        durationMs: finishedAtMs - startedAtMs,
        outputs
      });
      this.logger.info({
        event: "pipeline.stage.completed",
        workflowId: this.artifactRun.workflowId,
        runId: this.artifactRun.runId,
        stage: name,
        status: "success",
        durationMs: finishedAtMs - startedAtMs,
        outputs
      });
    } catch (error) {
      const finishedAtMs = Date.now();
      this.stages.push({
        name,
        status: "failed",
        startedAt,
        finishedAt: new Date(finishedAtMs).toISOString(),
        durationMs: finishedAtMs - startedAtMs,
        outputs: [],
        reason: errorToMessage(error)
      });
      this.logger.error({
        event: "pipeline.stage.failed",
        workflowId: this.artifactRun.workflowId,
        runId: this.artifactRun.runId,
        stage: name,
        status: "failed",
        durationMs: finishedAtMs - startedAtMs,
        error
      });
      throw error;
    }
  }

  finalize(status: PipelineRunStatus): PipelineReport {
    const finishedAtMs = Date.now();
    return {
      workflowId: this.artifactRun.workflowId,
      runId: this.artifactRun.runId,
      artifactDir: this.artifactRun.runDir,
      status,
      dryRun: this.dryRun,
      resumed: this.artifactRun.resumed,
      config: this.config,
      startedAt: this.startedAt.toISOString(),
      finishedAt: new Date(finishedAtMs).toISOString(),
      durationMs: finishedAtMs - this.startedAtMs,
      stages: [...this.stages]
    };
  }
}

async function runStage(
  builder: PipelineReportBuilder,
  name: PipelineStageName,
  run: () => Promise<string[]>
): Promise<void> {
  await builder.runStage(name, run);
}

async function planDryRunStages(
  builder: PipelineReportBuilder,
  artifactRun: ArtifactRun,
  config: PipelineConfig
): Promise<void> {
  builder.addSkippedStage(
    "plan",
    config.planner
      ? "Planner would generate workflow.json."
      : "Planner disabled by pipeline config.",
    [artifactRun.paths.workflowPath]
  );
  builder.addSkippedStage("compile", "Workflow would be validated and compiled.");
  builder.addSkippedStage(
    "discover",
    config.discovery
      ? "Locator discovery would write locator-candidates.json."
      : "Locator discovery disabled by pipeline config.",
    config.discovery ? [artifactRun.paths.locatorCandidatesPath] : []
  );
  builder.addSkippedStage(
    "execute",
    config.execute
      ? "Executor would record the browser and write execution-report.json."
      : "Execution disabled by pipeline config.",
    config.execute
      ? [artifactRun.paths.recordingDir, artifactRun.paths.executionReportPath]
      : []
  );
  builder.addSkippedStage(
    "voice",
    config.voice
      ? "Voice generation would write per-step audio and manifest.json."
      : "Voice generation disabled by pipeline config.",
    config.voice ? [artifactRun.paths.voiceRootDir] : []
  );
  builder.addSkippedStage(
    "video",
    config.video
      ? "Video composer would write timeline, captions, clips, and training.mp4."
      : "Video composition disabled by pipeline config.",
    config.video
      ? [
          artifactRun.paths.timelinePath,
          artifactRun.paths.captionsPath,
          artifactRun.paths.trainingVideoPath
        ]
      : []
  );
}

async function inferWorkflowId(
  workflowPath: string,
  sourcePath: string
): Promise<string> {
  if (existsSync(workflowPath)) {
    try {
      return parseWorkflowJson(
        JSON.parse(await readFile(workflowPath, "utf8"))
      ).id;
    } catch {
      return sanitizeArtifactPart(path.basename(workflowPath, path.extname(workflowPath)));
    }
  }

  return sanitizeArtifactPart(path.basename(path.dirname(sourcePath)));
}

async function readWorkflow(workflowPath: string): Promise<Workflow> {
  return parseWorkflowJson(JSON.parse(await readFile(workflowPath, "utf8")));
}

async function writeWorkflow(workflowPath: string, workflow: Workflow): Promise<void> {
  await writeFile(workflowPath, `${JSON.stringify(workflow, null, 2)}\n`, "utf8");
}

function withDemoServerUrl(workflow: Workflow, demoUrl: string): Workflow {
  return {
    ...workflow,
    steps: workflow.steps.map((step) => {
      if (
        step.action.type === "goto" &&
        /\/demo-crm\.html$/.test(step.action.url)
      ) {
        return {
          ...step,
          action: {
            ...step.action,
            url: demoUrl
          }
        };
      }

      return step;
    })
  };
}

async function ensureRunDirectory(artifactRun: ArtifactRun): Promise<void> {
  await mkdir(artifactRun.runDir, { recursive: true });
}

function existingOutputs(paths: string[]): string[] {
  return paths.filter((outputPath) => existsSync(outputPath));
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
