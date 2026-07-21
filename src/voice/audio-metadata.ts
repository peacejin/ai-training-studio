import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { VoiceAudioFormat } from "./types";

const execFileAsync = promisify(execFile);
const nodeRequire = createRequire(__filename);

export async function measureAudioDurationMs(
  filePath: string,
  format?: VoiceAudioFormat
): Promise<number> {
  const resolvedFormat = format ?? formatFromPath(filePath);

  if (resolvedFormat === "wav") {
    return readWavDurationMs(filePath);
  }

  return measureWithFfprobe(filePath);
}

export async function assertAudioMetadataAvailable(
  format: VoiceAudioFormat
): Promise<void> {
  if (format === "wav") {
    return;
  }

  await assertFfprobeAvailable();
}

async function measureWithFfprobe(filePath: string): Promise<number> {
  const binary = resolveFfprobeBinary();
  await assertFfprobeAvailable(binary);

  try {
    const { stdout } = await execFileAsync(binary, [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      filePath
    ]);
    const durationSeconds = Number(stdout.trim());

    if (!Number.isFinite(durationSeconds) || durationSeconds < 0) {
      throw new Error(`ffprobe returned an invalid duration: ${stdout.trim()}`);
    }

    return Math.round(durationSeconds * 1000);
  } catch (error) {
    throw new Error(
      `Unable to read audio duration for ${filePath}: ${errorToMessage(error)}`
    );
  }
}

async function assertFfprobeAvailable(
  binary = resolveFfprobeBinary()
): Promise<void> {
  try {
    await execFileAsync(binary, ["-version"]);
  } catch {
    throw new Error(
      `ffprobe binary "${binary}" is required to measure non-WAV audio duration. Install ffmpeg/ffprobe or use the mock WAV provider.`
    );
  }
}

export function resolveFfprobeBinary(): string {
  const envBinary = process.env.FFPROBE_PATH;
  if (envBinary) {
    return envBinary;
  }

  try {
    const ffprobeStatic = nodeRequire("ffprobe-static") as { path?: string };
    if (ffprobeStatic.path) {
      return ffprobeStatic.path;
    }
  } catch {
    // Fall through to the system PATH.
  }

  return "ffprobe";
}

async function readWavDurationMs(filePath: string): Promise<number> {
  const buffer = await readFile(filePath);

  if (
    buffer.length < 44 ||
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WAVE"
  ) {
    throw new Error(`Invalid WAV file: ${filePath}`);
  }

  let offset = 12;
  let byteRate: number | undefined;
  let dataSize: number | undefined;

  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString("ascii", offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;

    if (chunkStart + chunkSize > buffer.length) {
      throw new Error(`Invalid WAV chunk length in ${filePath}`);
    }

    if (chunkId === "fmt ") {
      if (chunkSize < 16) {
        throw new Error(`Invalid WAV fmt chunk in ${filePath}`);
      }

      byteRate = buffer.readUInt32LE(chunkStart + 8);
    }

    if (chunkId === "data") {
      dataSize = chunkSize;
    }

    offset = chunkStart + chunkSize + (chunkSize % 2);
  }

  if (!byteRate || dataSize === undefined) {
    throw new Error(`Unable to read WAV duration metadata from ${filePath}`);
  }

  return Math.round((dataSize / byteRate) * 1000);
}

function formatFromPath(filePath: string): VoiceAudioFormat | undefined {
  const extension = path.extname(filePath).replace(".", "").toLowerCase();

  switch (extension) {
    case "mp3":
    case "opus":
    case "aac":
    case "flac":
    case "wav":
    case "pcm":
      return extension;
    default:
      return undefined;
  }
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
