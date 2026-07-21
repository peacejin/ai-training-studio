import type { Locator, Page } from "playwright";
import { locatorToString } from "../executor/locator";
import type {
  LocatorResolver,
  LocatorResolution
} from "../resolver/locator-resolver";
import type {
  WorkflowLocator,
  WorkflowStep
} from "../schema/workflow";

export type InstructionType =
  | "goto"
  | "click"
  | "fill"
  | "wait"
  | "assertVisible";

export interface InstructionExecutionContext {
  page: Page;
  locatorResolver: LocatorResolver;
}

export interface ExecutableInstruction {
  id: string;
  type: InstructionType;
  title?: string;
  narration?: string;
  risk: "safe" | "review" | "high";
  pauseBeforeMs: number;
  pauseAfterMs: number;
  sourceStep: WorkflowStep;
  execute(context: InstructionExecutionContext): Promise<void>;
  describe(): string;
}

abstract class BaseInstruction implements ExecutableInstruction {
  readonly id: string;
  abstract readonly type: InstructionType;
  readonly title?: string;
  readonly narration?: string;
  readonly risk: "safe" | "review" | "high";
  readonly pauseBeforeMs: number;
  readonly pauseAfterMs: number;
  readonly sourceStep: WorkflowStep;

  constructor(step: WorkflowStep) {
    this.id = step.id;
    this.title = step.title;
    this.narration = step.narration;
    this.risk = step.risk;
    this.pauseBeforeMs = step.pauseBeforeMs;
    this.pauseAfterMs = step.pauseAfterMs;
    this.sourceStep = step;
  }

  abstract execute(context: InstructionExecutionContext): Promise<void>;
  abstract describe(): string;

  protected label(): string {
    return this.title ?? this.narration ?? this.type;
  }
}

abstract class LocatorInstruction extends BaseInstruction {
  readonly locatorSpec: WorkflowLocator;

  constructor(step: WorkflowStep, locatorSpec: WorkflowLocator) {
    super(step);
    this.locatorSpec = locatorSpec;
  }

  protected async withResolvedLocator(
    context: InstructionExecutionContext,
    runAction: (locator: Locator) => Promise<void>
  ): Promise<void> {
    const firstResolution = await context.locatorResolver.resolve(
      context.page,
      this.sourceStep
    );

    try {
      await runAction(firstResolution.locator);
    } catch (error) {
      const recoveredResolution =
        await context.locatorResolver.resolveAfterFailure?.({
          page: context.page,
          step: this.sourceStep,
          previousResolution: firstResolution,
          error
        });

      if (!recoveredResolution) {
        throw error;
      }

      await runAction(recoveredResolution.locator);
    }
  }

  protected locatorDescription(): string {
    return locatorToString(this.locatorSpec);
  }
}

export class GotoInstruction extends BaseInstruction {
  readonly type = "goto";
  readonly url: string;

  constructor(step: WorkflowStep, url: string) {
    super(step);
    this.url = url;
  }

  async execute(context: InstructionExecutionContext): Promise<void> {
    await context.page.goto(this.url, { waitUntil: "domcontentloaded" });
  }

  describe(): string {
    return `go to ${this.url}`;
  }
}

export class ClickInstruction extends LocatorInstruction {
  readonly type = "click";

  async execute(context: InstructionExecutionContext): Promise<void> {
    await this.withResolvedLocator(context, (locator) => locator.click());
  }

  describe(): string {
    return `click ${this.locatorDescription()}`;
  }
}

export class FillInstruction extends LocatorInstruction {
  readonly type = "fill";
  readonly value: string;

  constructor(step: WorkflowStep, locatorSpec: WorkflowLocator, value: string) {
    super(step, locatorSpec);
    this.value = value;
  }

  async execute(context: InstructionExecutionContext): Promise<void> {
    await this.withResolvedLocator(context, (locator) => locator.fill(this.value));
  }

  describe(): string {
    return `fill ${this.locatorDescription()}`;
  }
}

export class WaitInstruction extends BaseInstruction {
  readonly type = "wait";
  readonly durationMs: number;

  constructor(step: WorkflowStep, durationMs: number) {
    super(step);
    this.durationMs = durationMs;
  }

  async execute(context: InstructionExecutionContext): Promise<void> {
    await context.page.waitForTimeout(this.durationMs);
  }

  describe(): string {
    return `wait ${this.durationMs}ms`;
  }
}

export class AssertVisibleInstruction extends LocatorInstruction {
  readonly type = "assertVisible";
  readonly timeoutMs: number;

  constructor(
    step: WorkflowStep,
    locatorSpec: WorkflowLocator,
    timeoutMs: number
  ) {
    super(step, locatorSpec);
    this.timeoutMs = timeoutMs;
  }

  async execute(context: InstructionExecutionContext): Promise<void> {
    await this.withResolvedLocator(context, (locator) =>
      locator.waitFor({
        state: "visible",
        timeout: this.timeoutMs
      })
    );
  }

  describe(): string {
    return `assert visible ${this.locatorDescription()}`;
  }
}

export function instructionToStepSummary(
  instruction: ExecutableInstruction
): string {
  const label = instruction.title ?? instruction.narration ?? instruction.type;
  return `${instruction.id}: ${label} [${instruction.type}, risk=${instruction.risk}]`;
}

export function instructionLocatorResolution(
  instruction: ExecutableInstruction,
  resolution: LocatorResolution
): string {
  return `${instruction.id}: ${resolution.description}`;
}
