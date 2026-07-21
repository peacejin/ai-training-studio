import { readdir, readFile, stat, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { ExecutionReport } from "../executor/execution-report";
import { parseWorkflowJson } from "../schema/workflow";
import type { VoiceManifest } from "../voice";
import { buildSrtCaptions } from "./caption-builder";
import { VideoComposer } from "./composer";
import { formatFfmpegCommand, type FfmpegRunner } from "./ffmpeg-runner";
import { buildVideoTimeline } from "./timeline-builder";
import { writeVideoTimeline } from "./timeline";
import type {
  VideoRunResult,
  VideoTimeline,
  VideoTransition
} from "./types";

export interface VideoRunnerOptions {
  executionReportPath?: string;
  voiceManifestPath?: string;
  outputDir?: string;
  transition?: VideoTransition;
  dryRun?: boolean;
  force?: boolean;
  ffmpegRunner?: FfmpegRunner;
  ffmpegBinary?: string;
}

export interface PreparedVideoArtifacts {
  workflowId: string;
  executionReportPath: string;
  voiceManifestPath: string;
  timeline: VideoTimeline;
}

export async function composeTrainingVideoForWorkflowFile(
  workflowPath: string,
  options: VideoRunnerOptions = {}
): Promise<VideoRunResult> {
  const prepared = await prepareVideoArtifacts(workflowPath, options);
  const composer = new VideoComposer({
    ffmpegRunner: options.ffmpegRunner,
    ffmpegBinary: options.ffmpegBinary
  });

  if (options.dryRun) {
    const plan = await composer.compose(prepared.timeline, {
      dryRun: true,
      force: options.force,
      ffmpegBinary: options.ffmpegBinary
    });

    return {
      ...plan,
      workflowId: prepared.workflowId,
      outputDir: prepared.timeline.outputDir,
      timeline: prepared.timeline
    };
  }

  await mkdir(prepared.timeline.outputDir, { recursive: true });
  await writeVideoTimeline(prepared.timeline.timelinePath, prepared.timeline);
  await writeCaptions(prepared.timeline);

  const result = await composer.composeFromFile(prepared.timeline.timelinePath, {
    force: options.force,
    ffmpegBinary: options.ffmpegBinary
  });

  return {
    ...result,
    workflowId: prepared.workflowId,
    outputDir: prepared.timeline.outputDir,
    timeline: prepared.timeline
  };
}

export async function prepareVideoArtifacts(
  workflowPath: string,
  options: VideoRunnerOptions = {}
): Promise<PreparedVideoArtifacts> {
  const workflow = parseWorkflowJson(JSON.parse(await readFile(workflowPath, "utf8")));
  const executionReportPath =
    options.executionReportPath ??
    (await findLatestExecutionReportPath(workflow.id));
  const voiceManifestPath =
    options.voiceManifestPath ??
    path.join("outputs", "voice", sanitizeFilePart(workflow.id), "manifest.json");
  const executionReport = JSON.parse(
    await readFile(executionReportPath, "utf8")
  ) as ExecutionReport;
  const voiceManifest = JSON.parse(
    await readFile(voiceManifestPath, "utf8")
  ) as VoiceManifest;
  const timeline = buildVideoTimeline(
    {
      workflow,
      executionReport,
      voiceManifest
    },
    {
      outputDir: options.outputDir,
      workflowPath,
      executionReportPath,
      voiceManifestPath,
      transition: options.transition
    }
  );

  return {
    workflowId: workflow.id,
    executionReportPath,
    voiceManifestPath,
    timeline
  };
}

export async function writeCaptions(timeline: VideoTimeline): Promise<void> {
  await mkdir(path.dirname(timeline.captionsPath), { recursive: true });
  await writeFile(timeline.captionsPath, buildSrtCaptions(timeline), "utf8");
}

export async function findLatestExecutionReportPath(
  workflowId: string,
  reportDir = path.join("outputs", "reports")
): Promise<string> {
  const prefix = `${sanitizeFilePart(workflowId)}-`;
  let entries: Array<{ filePath: string; modifiedMs: number }> = [];

  try {
    const dirEntries = await readdir(reportDir, { withFileTypes: true });
    entries = await Promise.all(
      dirEntries
        .filter(
          (entry) =>
            entry.isFile() &&
            entry.name.startsWith(prefix) &&
            entry.name.endsWith(".json")
        )
        .map(async (entry) => {
          const filePath = path.join(reportDir, entry.name);
          return {
            filePath,
            modifiedMs: (await stat(filePath)).mtimeMs
          };
        })
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }

  entries.sort((left, right) => right.modifiedMs - left.modifiedMs);

  if (!entries[0]) {
    throw new Error(
      `No execution report found for workflow ${workflowId} in ${reportDir}. Run the workflow first or pass --execution-report.`
    );
  }

  return entries[0].filePath;
}

export function formatVideoCommands(commands: Array<{ binary: string; args: string[] }>): string[] {
  return commands.map((command) => formatFfmpegCommand({
    label: "command",
    outputPath: "",
    ...command
  }));
}

function sanitizeFilePart(value: string): string {
  const sanitized = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

  return sanitized || "workflow";
}
