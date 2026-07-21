import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { promisify } from "node:util";
import { formatSeconds } from "./timeline";
import type { FfmpegCommand, VideoTimeline, VideoTimelineStep } from "./types";

const execFileAsync = promisify(execFile);
const nodeRequire = createRequire(__filename);

export interface FfmpegRunner {
  run(command: FfmpegCommand): Promise<void>;
}

export class LocalFfmpegRunner implements FfmpegRunner {
  constructor(private readonly binary = resolveFfmpegBinary()) {}

  async run(command: FfmpegCommand): Promise<void> {
    try {
      await execFileAsync(this.binary, command.args);
    } catch (error) {
      throw new Error(
        `FFmpeg failed for ${command.label}: ${errorToMessage(error)}`
      );
    }
  }
}

export function buildClipCommand(
  step: VideoTimelineStep,
  binary = resolveFfmpegBinary()
): FfmpegCommand {
  const videoPadSeconds = Math.max(
    0,
    (step.durationMs - step.browser.durationMs) / 1000
  );
  const videoFilter = [
    "scale=1280:720:force_original_aspect_ratio=decrease",
    "pad=1280:720:(ow-iw)/2:(oh-ih)/2",
    "format=yuv420p",
    `tpad=stop_mode=clone:stop_duration=${videoPadSeconds.toFixed(3)}`
  ].join(",");

  return {
    label: `render clip ${step.order}`,
    binary,
    outputPath: step.clipPath,
    args: [
      "-y",
      "-ss",
      formatSeconds(step.browser.startMs),
      "-t",
      formatSeconds(step.browser.durationMs),
      "-i",
      step.browser.path,
      "-i",
      step.audioPath,
      "-filter_complex",
      `[0:v]${videoFilter}[vout];[1:a]apad[aout]`,
      "-map",
      "[vout]",
      "-map",
      "[aout]",
      "-t",
      formatSeconds(step.durationMs),
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "23",
      "-c:a",
      "aac",
      "-movflags",
      "+faststart",
      step.clipPath
    ]
  };
}

export function buildConcatCommand(
  timeline: VideoTimeline,
  binary = resolveFfmpegBinary()
): FfmpegCommand {
  return {
    label: "concatenate training video",
    binary,
    outputPath: timeline.trainingVideoPath,
    args: [
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      timeline.clipListPath,
      "-c",
      "copy",
      timeline.trainingVideoPath
    ]
  };
}

export function formatFfmpegCommand(command: FfmpegCommand): string {
  return [command.binary, ...command.args].map(shellQuote).join(" ");
}

export async function assertFfmpegAvailable(
  binary = resolveFfmpegBinary()
): Promise<void> {
  try {
    await execFileAsync(binary, ["-version"]);
  } catch {
    throw new Error(
      `FFmpeg binary "${binary}" is required to render training videos. Install ffmpeg or run with --dry-run.`
    );
  }
}

export function resolveFfmpegBinary(): string {
  const envBinary = process.env.FFMPEG_PATH;
  if (envBinary) {
    return envBinary;
  }

  try {
    const ffmpegStaticPath = nodeRequire("ffmpeg-static") as string | null;
    if (ffmpegStaticPath) {
      return ffmpegStaticPath;
    }
  } catch {
    // Fall through to the system PATH.
  }

  return "ffmpeg";
}

function shellQuote(value: string): string {
  if (/^[A-Za-z0-9_./:=+-]+$/.test(value)) {
    return value;
  }

  return `'${value.replace(/'/g, "'\\''")}'`;
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
