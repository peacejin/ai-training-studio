import { z } from "zod";

export const RiskSchema = z.enum(["safe", "review", "high"]).default("safe");

export const LocatorSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("role"),
    role: z.string().min(1),
    name: z.string().min(1).optional(),
    exact: z.boolean().optional()
  }),
  z.object({
    type: z.literal("label"),
    text: z.string().min(1),
    exact: z.boolean().optional()
  }),
  z.object({
    type: z.literal("placeholder"),
    text: z.string().min(1),
    exact: z.boolean().optional()
  }),
  z.object({
    type: z.literal("text"),
    text: z.string().min(1),
    exact: z.boolean().optional()
  }),
  z.object({
    type: z.literal("testId"),
    value: z.string().min(1)
  }),
  z.object({
    type: z.literal("css"),
    selector: z.string().min(1)
  })
]);

const PauseMsSchema = z.number().int().nonnegative().default(0);

const StepBaseSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).optional(),
  narration: z.string().min(1).optional(),
  risk: RiskSchema,
  pauseBeforeMs: PauseMsSchema,
  pauseAfterMs: PauseMsSchema
});

const GotoActionSchema = z.object({
  type: z.literal("goto"),
  url: z.string().url()
});

const ClickActionSchema = z.object({
  type: z.literal("click"),
  locator: LocatorSchema
});

const FillActionSchema = z.object({
  type: z.literal("fill"),
  locator: LocatorSchema,
  value: z.string()
});

const WaitActionSchema = z.object({
  type: z.literal("wait"),
  durationMs: z.number().int().nonnegative()
});

const AssertVisibleActionSchema = z.object({
  type: z.literal("assertVisible"),
  locator: LocatorSchema,
  timeoutMs: z.number().int().positive().default(5000)
});

export const ActionSchema = z.discriminatedUnion("type", [
  GotoActionSchema,
  ClickActionSchema,
  FillActionSchema,
  WaitActionSchema,
  AssertVisibleActionSchema
]);

export const WorkflowStepSchema = StepBaseSchema.extend({
  action: ActionSchema
});

export const WorkflowSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  application: z.string().min(1),
  environment: z.enum(["local_demo", "sandbox", "training"]).default("training"),
  dataPolicy: z.literal("synthetic_only"),
  version: z.string().min(1).default("0.1.0"),
  steps: z.array(WorkflowStepSchema).min(1)
});

export type Workflow = z.infer<typeof WorkflowSchema>;
export type WorkflowAction = z.infer<typeof ActionSchema>;
export type WorkflowLocator = z.infer<typeof LocatorSchema>;
export type WorkflowStep = z.infer<typeof WorkflowStepSchema>;

export function parseWorkflowJson(input: unknown): Workflow {
  return WorkflowSchema.parse(input);
}

export function listHighRiskSteps(workflow: Workflow): WorkflowStep[] {
  return workflow.steps.filter((step) => step.risk === "high");
}

export function assertNoHighRiskSteps(workflow: Workflow): void {
  const highRiskSteps = listHighRiskSteps(workflow);

  if (highRiskSteps.length === 0) {
    return;
  }

  const blocked = highRiskSteps
    .map((step) => `${step.id} (${step.action.type})`)
    .join(", ");

  throw new Error(
    `Workflow contains high-risk step(s) and will not run: ${blocked}`
  );
}

export function summarizeStep(step: WorkflowStep): string {
  const label = step.title ?? step.narration ?? step.action.type;
  return `${step.id}: ${label} [${step.action.type}, risk=${step.risk}]`;
}
