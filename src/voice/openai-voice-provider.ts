import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import OpenAI from "openai";
import { assertAudioMetadataAvailable, measureAudioDurationMs } from "./audio-metadata";
import { createTextHash } from "./narration-builder";
import type { VoiceAudioFormat, VoiceSynthesisInput, VoiceSynthesisResult } from "./types";
import type { VoiceProvider } from "./voice-provider";

const DEFAULT_OPENAI_TTS_MODEL = "gpt-4o-mini-tts";

export interface OpenAIVoiceProviderOptions {
  model?: string;
  format?: VoiceAudioFormat;
}

export class OpenAIVoiceProvider implements VoiceProvider {
  readonly provider = "openai";
  readonly model: string;
  readonly format: VoiceAudioFormat;
  readonly defaultVoice = "alloy";
  readonly isExternal = true;

  constructor(options: OpenAIVoiceProviderOptions = {}) {
    this.model =
      options.model ??
      process.env.OPENAI_TTS_MODEL ??
      DEFAULT_OPENAI_TTS_MODEL;
    this.format = options.format ?? "mp3";
  }

  async synthesize(
    input: VoiceSynthesisInput
  ): Promise<VoiceSynthesisResult> {
    await assertAudioMetadataAvailable(this.format);

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error("OPENAI_API_KEY is required for the OpenAI voice provider.");
    }

    const client = new OpenAI({ apiKey });
    const response = await client.audio.speech.create({
      model: this.model,
      voice: input.voice ?? this.defaultVoice,
      input: input.text,
      response_format: this.format,
      ...(input.speakingRate ? { speed: input.speakingRate } : {}),
      ...(input.instructions ? { instructions: input.instructions } : {})
    });

    await mkdir(path.dirname(input.outputPath), { recursive: true });
    await writeFile(input.outputPath, Buffer.from(await response.arrayBuffer()));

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
