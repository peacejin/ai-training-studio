import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import {
  PlannerOutputSchema,
  type PlannerOutput
} from "./planner-schema";
import {
  PLANNER_SYSTEM_PROMPT,
  buildPlannerUserPrompt,
  type PlannerPromptInput
} from "./prompt";

export interface PlannerModelClient {
  createPlan(input: PlannerPromptInput): Promise<PlannerOutput>;
}

export interface OpenAIPlannerClientOptions {
  apiKey?: string;
  model?: string;
}

const DEFAULT_MODEL = "gpt-5.6";

export class OpenAIPlannerClient implements PlannerModelClient {
  private readonly client: OpenAI;
  private readonly model: string;

  constructor(options: OpenAIPlannerClientOptions = {}) {
    this.model = options.model ?? process.env.OPENAI_MODEL ?? DEFAULT_MODEL;
    this.client = new OpenAI({
      apiKey: options.apiKey ?? process.env.OPENAI_API_KEY
    });
  }

  async createPlan(input: PlannerPromptInput): Promise<PlannerOutput> {
    const response = await this.client.responses.parse({
      model: this.model,
      input: [
        {
          role: "system",
          content: PLANNER_SYSTEM_PROMPT
        },
        {
          role: "user",
          content: buildPlannerUserPrompt(input)
        }
      ],
      store: false,
      text: {
        format: zodTextFormat(PlannerOutputSchema, "workflow_plan")
      }
    });

    if (!response.output_parsed) {
      throw new Error("OpenAI response did not include parsed workflow output.");
    }

    return PlannerOutputSchema.parse(response.output_parsed);
  }
}

export function createOpenAIPlannerClient(
  options: OpenAIPlannerClientOptions = {}
): PlannerModelClient {
  if (!options.apiKey && !process.env.OPENAI_API_KEY) {
    throw new Error(
      "OPENAI_API_KEY is required to generate a workflow plan. Set OPENAI_API_KEY or pass an API key to OpenAIPlannerClient."
    );
  }

  return new OpenAIPlannerClient(options);
}
