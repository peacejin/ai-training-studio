import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { z } from "zod";

export const PipelineConfigSchema = z.object({
  planner: z.boolean().default(false),
  discovery: z.boolean().default(false),
  execute: z.boolean().default(true),
  voice: z.boolean().default(true),
  video: z.boolean().default(true),
  cache: z.boolean().default(true),
  resume: z.boolean().default(true),
  voiceProvider: z.enum(["mock", "openai"]).default("mock"),
  allowSensitive: z.boolean().default(false),
  continueOnError: z.boolean().default(false)
}).strict();

export type PipelineConfig = z.infer<typeof PipelineConfigSchema>;

export const DEFAULT_PIPELINE_CONFIG_PATH = "pipeline.json";

export function parsePipelineConfig(input: unknown): PipelineConfig {
  return PipelineConfigSchema.parse(input ?? {});
}

export async function loadPipelineConfig(
  configPath?: string
): Promise<PipelineConfig> {
  const resolvedConfigPath = configPath ?? DEFAULT_PIPELINE_CONFIG_PATH;

  if (!existsSync(resolvedConfigPath)) {
    return parsePipelineConfig({});
  }

  const raw = await readFile(resolvedConfigPath, "utf8");
  return parsePipelineConfig(JSON.parse(raw));
}
