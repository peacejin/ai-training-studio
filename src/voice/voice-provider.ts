import type {
  VoiceAudioFormat,
  VoiceProviderKind,
  VoiceSynthesisInput,
  VoiceSynthesisResult
} from "./types";

export interface VoiceProvider {
  readonly provider: string;
  readonly model: string;
  readonly format: VoiceAudioFormat;
  readonly defaultVoice: string;
  readonly isExternal: boolean;
  synthesize(input: VoiceSynthesisInput): Promise<VoiceSynthesisResult>;
}

export interface CreateVoiceProviderOptions {
  model?: string;
}

export async function createVoiceProvider(
  providerName: VoiceProviderKind,
  options: CreateVoiceProviderOptions = {}
): Promise<VoiceProvider> {
  switch (providerName) {
    case "mock": {
      const { MockVoiceProvider } = await import("./mock-voice-provider.js");
      return new MockVoiceProvider({
        model: options.model
      });
    }

    case "openai": {
      const { OpenAIVoiceProvider } = await import("./openai-voice-provider.js");
      return new OpenAIVoiceProvider({
        model: options.model
      });
    }

    default:
      return assertNever(providerName);
  }
}

function assertNever(value: never): never {
  throw new Error(`Unsupported voice provider: ${value}`);
}
