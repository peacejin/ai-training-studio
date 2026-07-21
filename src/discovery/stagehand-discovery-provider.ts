import type { Page } from "playwright";
import { locatorToString } from "../executor/locator";
import type { WorkflowStep } from "../schema/workflow";
import type {
  CandidateLocator,
  LocatorDiscoveryProvider
} from "./types";

export interface StagehandLike {
  init(): Promise<void>;
  observe(
    instruction: string,
    options?: Record<string, unknown>
  ): Promise<StagehandAction[]>;
  close(options?: { force?: boolean }): Promise<void>;
}

export interface StagehandAction {
  selector: string;
  description: string;
  method?: string;
  arguments?: string[];
}

interface StagehandConstructor {
  new (options: {
    env: "LOCAL" | "BROWSERBASE";
    model: string;
    disablePino: boolean;
    serverCache: boolean;
  }): StagehandLike;
}

export interface StagehandDiscoveryProviderOptions {
  stagehand?: StagehandLike;
  env?: "LOCAL" | "BROWSERBASE";
  model?: string;
  timeoutMs?: number;
}

export class StagehandDiscoveryProvider implements LocatorDiscoveryProvider {
  private readonly env: "LOCAL" | "BROWSERBASE";
  private readonly model: string;
  private readonly timeoutMs: number;
  private stagehand?: StagehandLike;
  private initialized = false;

  constructor(options: StagehandDiscoveryProviderOptions = {}) {
    this.env =
      options.env ??
      (process.env.STAGEHAND_ENV === "BROWSERBASE" ? "BROWSERBASE" : "LOCAL");
    this.model = options.model ?? process.env.STAGEHAND_MODEL ?? "openai/gpt-5";
    this.timeoutMs = options.timeoutMs ?? 30000;
    this.stagehand = options.stagehand;
  }

  async discover(step: WorkflowStep, page: Page): Promise<CandidateLocator[]> {
    const stagehand = await this.getStagehand();
    const actions = await stagehand.observe(buildObserveInstruction(step), {
      page: page as never,
      timeout: this.timeoutMs,
      serverCache: false
    });

    return actions.map((action, index) =>
      stagehandActionToCandidate(step, action, index)
    );
  }

  async close(): Promise<void> {
    if (this.initialized && this.stagehand) {
      await this.stagehand.close({ force: true });
      this.initialized = false;
    }
  }

  private async getStagehand(): Promise<StagehandLike> {
    if (!this.stagehand) {
      const Stagehand = await loadStagehandConstructor();
      this.stagehand = new Stagehand({
        env: this.env,
        model: this.model,
        disablePino: true,
        serverCache: false
      });
    }

    if (!this.initialized) {
      await this.stagehand.init();
      this.initialized = true;
    }

    return this.stagehand;
  }
}

async function loadStagehandConstructor(): Promise<StagehandConstructor> {
  const stagehandModule = (await import("@browserbasehq/stagehand")) as unknown as {
    Stagehand?: StagehandConstructor;
    default?: StagehandConstructor | { Stagehand?: StagehandConstructor };
  };
  const defaultExport = stagehandModule.default;
  const Stagehand =
    stagehandModule.Stagehand ??
    (typeof defaultExport === "function"
      ? defaultExport
      : defaultExport?.Stagehand);

  if (!Stagehand) {
    throw new Error("Stagehand package did not export a Stagehand constructor.");
  }

  return Stagehand;
}

export function buildObserveInstruction(step: WorkflowStep): string {
  return [
    `Find possible locators for workflow step "${step.id}".`,
    `Action type: ${step.action.type}.`,
    `Risk: ${step.risk}.`,
    step.title ? `Title: ${step.title}.` : "",
    step.narration ? `Narration: ${step.narration}.` : "",
    locatorDescription(step),
    "Do not click, type, upload, submit, approve, sign, trade, transfer, delete, or change anything.",
    "Only observe the current page and return candidate selectors for a human to review."
  ]
    .filter(Boolean)
    .join(" ");
}

function locatorDescription(step: WorkflowStep): string {
  switch (step.action.type) {
    case "click":
    case "fill":
    case "assertVisible":
      return `Existing locator: ${locatorToString(step.action.locator)}.`;

    case "goto":
    case "wait":
      return "";

    default:
      return assertNever(step.action);
  }
}

function stagehandActionToCandidate(
  step: WorkflowStep,
  action: StagehandAction,
  index: number
): CandidateLocator {
  const selector = normalizeSelector(action.selector);
  const type = inferSelectorType(selector);
  const method = action.method ?? "unknown";

  return {
    type,
    confidence: scoreCandidate(step, action, index),
    strategy: "stagehand.observe",
    description: action.description || `Stagehand candidate for ${step.id}`,
    playwrightLocator: `page.locator(${JSON.stringify(selector)})`,
    reason: `Stagehand observe suggested a ${method} candidate for step ${step.id}. Human approval is required before updating workflow.json.`
  };
}

function normalizeSelector(selector: string): string {
  const trimmed = selector.trim();
  if (trimmed.startsWith("/") || trimmed.startsWith("(")) {
    return `xpath=${trimmed}`;
  }

  return trimmed;
}

function inferSelectorType(selector: string): string {
  if (selector.startsWith("xpath=")) {
    return "xpath";
  }

  if (selector.startsWith("text=")) {
    return "text";
  }

  if (selector.startsWith("role=")) {
    return "role";
  }

  return "css";
}

function scoreCandidate(
  step: WorkflowStep,
  action: StagehandAction,
  index: number
): number {
  let score = 0.6;
  const method = action.method?.toLowerCase();

  if (
    (step.action.type === "click" && method === "click") ||
    (step.action.type === "fill" && method === "fill")
  ) {
    score += 0.2;
  }

  if (step.action.type === "assertVisible") {
    score += 0.1;
  }

  if (index === 0) {
    score += 0.05;
  }

  return Math.min(0.95, Number(score.toFixed(2)));
}

function assertNever(value: never): never {
  throw new Error(`Unsupported workflow action: ${JSON.stringify(value)}`);
}
