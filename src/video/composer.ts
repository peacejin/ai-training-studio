import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  assertFfmpegAvailable,
  buildClipCommand,
  buildConcatCommand,
  type FfmpegRunner,
  LocalFfmpegRunner,
  resolveFfmpegBinary
} from "./ffmpeg-runner";
import { readVideoTimeline } from "./timeline";
import type {
  FfmpegCommand,
  VideoCompositionPlan,
  VideoCompositionPlanStep,
  VideoCompositionResult,
  VideoTimeline
} from "./types";

export interface ComposeVideoOptions {
  dryRun?: boolean;
  force?: boolean;
  ffmpegRunner?: FfmpegRunner;
  ffmpegBinary?: string;
}

export class VideoComposer {
  private readonly ffmpegRunner: FfmpegRunner;
  private readonly ffmpegBinary: string;
  private readonly shouldCheckFfmpegBinary: boolean;

  constructor(options: Pick<ComposeVideoOptions, "ffmpegRunner" | "ffmpegBinary"> = {}) {
    this.ffmpegBinary = options.ffmpegBinary ?? resolveFfmpegBinary();
    this.shouldCheckFfmpegBinary = !options.ffmpegRunner;
    this.ffmpegRunner =
      options.ffmpegRunner ?? new LocalFfmpegRunner(this.ffmpegBinary);
  }

  async composeFromFile(
    timelinePath: string,
    options: ComposeVideoOptions = {}
  ): Promise<VideoCompositionResult> {
    const timeline = await readVideoTimeline(timelinePath);
    return this.compose(timeline, options);
  }

  async compose(
    timeline: VideoTimeline,
    options: ComposeVideoOptions = {}
  ): Promise<VideoCompositionResult> {
    await validateTimelineFiles(timeline);
    const plan = await this.plan(timeline, options);

    if (options.dryRun) {
      return {
        ...plan,
        dryRun: true
      };
    }

    if (plan.commands.length > 0 && this.shouldCheckFfmpegBinary) {
      await assertFfmpegAvailable(this.ffmpegBinary);
    }

    await mkdir(timeline.outputDir, { recursive: true });

    for (const step of plan.steps) {
      if (step.command) {
        await this.ffmpegRunner.run(step.command);
      }
    }

    if (plan.concatCommand) {
      await writeClipList(timeline);
      await this.ffmpegRunner.run(plan.concatCommand);
    }

    return {
      ...plan,
      dryRun: false
    };
  }

  async plan(
    timeline: VideoTimeline,
    options: ComposeVideoOptions = {}
  ): Promise<VideoCompositionPlan> {
    const steps: VideoCompositionPlanStep[] = [];
    const commands: FfmpegCommand[] = [];
    let renderedClipCount = 0;

    for (const step of timeline.steps) {
      const clipExists = await fileExists(step.clipPath);
      const shouldRenderClip = options.force || !clipExists;
      const command = shouldRenderClip
        ? buildClipCommand(step, this.ffmpegBinary)
        : undefined;

      if (command) {
        commands.push(command);
        renderedClipCount += 1;
      }

      steps.push({
        order: step.order,
        stepId: step.stepId,
        clipPath: step.clipPath,
        status: command ? "pending" : "cached",
        command
      });
    }

    const trainingVideoExists = await fileExists(timeline.trainingVideoPath);
    const shouldConcat =
      options.force || renderedClipCount > 0 || !trainingVideoExists;
    const concatCommand = shouldConcat
      ? buildConcatCommand(timeline, this.ffmpegBinary)
      : undefined;

    if (concatCommand) {
      commands.push(concatCommand);
    }

    return {
      timelinePath: timeline.timelinePath,
      captionsPath: timeline.captionsPath,
      trainingVideoPath: timeline.trainingVideoPath,
      clipListPath: timeline.clipListPath,
      steps,
      concatStatus: concatCommand ? "pending" : "cached",
      concatCommand,
      commands
    };
  }
}

export async function validateTimelineFiles(
  timeline: VideoTimeline
): Promise<void> {
  for (const step of timeline.steps) {
    await assertReadable(step.audioPath, `Audio file is missing for step ${step.stepId}`);
    await assertReadable(
      step.browser.path,
      `Browser recording is missing for step ${step.stepId}`
    );
  }
}

export async function writeClipList(timeline: VideoTimeline): Promise<void> {
  await mkdir(path.dirname(timeline.clipListPath), { recursive: true });
  const content = timeline.steps
    .map((step) => `file '${escapeConcatPath(path.resolve(step.clipPath))}'`)
    .join("\n");
  await writeFile(timeline.clipListPath, `${content}\n`, "utf8");
}

async function assertReadable(filePath: string, message: string): Promise<void> {
  try {
    await access(filePath);
  } catch {
    throw new Error(`${message}: ${filePath}`);
  }
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function escapeConcatPath(filePath: string): string {
  return filePath.replace(/'/g, "'\\''");
}
