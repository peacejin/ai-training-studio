import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CompiledWorkflow, ExecutableInstruction } from "../compiler";

export type ExecutionStatus = "success" | "failed";
export type ExecutionStepStatus = "success" | "failed";

export interface ExecutionStepReport {
  id: string;
  title?: string;
  actionType: string;
  status: ExecutionStepStatus;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  durationSeconds: number;
  reason?: string;
}

export interface ExecutionReport {
  workflowId: string;
  workflowTitle: string;
  application: string;
  version: string;
  status: ExecutionStatus;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  durationSeconds: number;
  videoPath?: string;
  steps: ExecutionStepReport[];
}

export interface StartedExecutionStep {
  instruction: ExecutableInstruction;
  startedAt: string;
  startedAtMs: number;
}

export class ExecutionReportBuilder {
  private readonly startedAt = new Date();
  private readonly startedAtMs = Date.now();
  private readonly steps: ExecutionStepReport[] = [];

  constructor(private readonly workflow: CompiledWorkflow) {}

  startStep(instruction: ExecutableInstruction): StartedExecutionStep {
    return {
      instruction,
      startedAt: new Date().toISOString(),
      startedAtMs: Date.now()
    };
  }

  finishStepSuccess(startedStep: StartedExecutionStep): void {
    this.steps.push(this.createStepReport(startedStep, "success"));
  }

  finishStepFailure(startedStep: StartedExecutionStep, error: unknown): void {
    this.steps.push(
      this.createStepReport(startedStep, "failed", errorToMessage(error))
    );
  }

  finalize(status: ExecutionStatus, videoPath?: string): ExecutionReport {
    const finishedAtMs = Date.now();
    const finishedAt = new Date(finishedAtMs);
    const durationMs = finishedAtMs - this.startedAtMs;

    return {
      workflowId: this.workflow.id,
      workflowTitle: this.workflow.title,
      application: this.workflow.application,
      version: this.workflow.version,
      status,
      startedAt: this.startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs,
      durationSeconds: millisecondsToSeconds(durationMs),
      videoPath,
      steps: [...this.steps]
    };
  }

  private createStepReport(
    startedStep: StartedExecutionStep,
    status: ExecutionStepStatus,
    reason?: string
  ): ExecutionStepReport {
    const finishedAtMs = Date.now();
    const durationMs = finishedAtMs - startedStep.startedAtMs;
    const { instruction } = startedStep;

    return {
      id: instruction.id,
      title: instruction.title,
      actionType: instruction.type,
      status,
      startedAt: startedStep.startedAt,
      finishedAt: new Date(finishedAtMs).toISOString(),
      durationMs,
      durationSeconds: millisecondsToSeconds(durationMs),
      reason
    };
  }
}

export function createExecutionReportPath(
  workflow: CompiledWorkflow,
  reportDir = path.join("outputs", "reports")
): string {
  const timestamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
  return path.join(reportDir, `${sanitizeFilePart(workflow.id)}-${timestamp}.json`);
}

export async function writeExecutionReport(
  filePath: string,
  report: ExecutionReport
): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
}

export function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function millisecondsToSeconds(durationMs: number): number {
  return Number((durationMs / 1000).toFixed(3));
}

function sanitizeFilePart(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
