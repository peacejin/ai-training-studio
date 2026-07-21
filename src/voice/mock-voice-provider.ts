import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { measureAudioDurationMs } from "./audio-metadata";
import { createTextHash } from "./narration-builder";
import type { VoiceProvider } from "./voice-provider";
import type { VoiceSynthesisInput, VoiceSynthesisResult } from "./types";

export interface MockVoiceProviderOptions {
  model?: string;
  durationMs?: number;
}

export class MockVoiceProvider implements VoiceProvider {
  readonly provider = "mock";
  readonly model: string;
  readonly format = "wav";
  readonly defaultVoice = "mock";
  readonly isExternal = false;
  private readonly durationMs: number;

  constructor(options: MockVoiceProviderOptions = {}) {
    this.model = options.model ?? "mock-tts";
    this.durationMs = options.durationMs ?? 250;
  }

  async synthesize(
    input: VoiceSynthesisInput
  ): Promise<VoiceSynthesisResult> {
    await mkdir(path.dirname(input.outputPath), { recursive: true });
    await writeFile(input.outputPath, createSilentWavBuffer(this.durationMs));

    return {
      provider: this.provider,
      model: this.model,
      outputPath: input.outputPath,
      format: this.format,
      durationMs: await measureAudioDurationMs(input.outputPath, this.format),
      generatedAt: new Date().toISOString(),
      textHash: createTextHash(input.text)
    };
  }
}

function createSilentWavBuffer(durationMs: number): Buffer {
  const sampleRate = 8000;
  const channelCount = 1;
  const bitsPerSample = 16;
  const blockAlign = (channelCount * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const sampleCount = Math.max(1, Math.round((durationMs / 1000) * sampleRate));
  const dataSize = sampleCount * blockAlign;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(channelCount, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataSize, 40);

  return buffer;
}
