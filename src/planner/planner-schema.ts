import { z } from "zod";

export const PlannerRiskSchema = z.enum(["safe", "review", "high"]);
export const PlannerEnvironmentSchema = z.enum([
  "local_demo",
  "sandbox",
  "training"
]);

export const PlannerLocatorSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("role"),
    role: z.string().min(1),
    name: z.string().min(1),
    exact: z.boolean()
  }),
  z.object({
    type: z.literal("label"),
    text: z.string().min(1),
    exact: z.boolean()
  }),
  z.object({
    type: z.literal("placeholder"),
    text: z.string().min(1),
    exact: z.boolean()
  }),
  z.object({
    type: z.literal("text"),
    text: z.string().min(1),
    exact: z.boolean()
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

export const PlannerActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("goto"),
    url: z.string().url()
  }),
  z.object({
    type: z.literal("click"),
    locator: PlannerLocatorSchema
  }),
  z.object({
    type: z.literal("fill"),
    locator: PlannerLocatorSchema,
    value: z.string()
  }),
  z.object({
    type: z.literal("wait"),
    durationMs: z.number().int().nonnegative()
  }),
  z.object({
    type: z.literal("assertVisible"),
    locator: PlannerLocatorSchema,
    timeoutMs: z.number().int().positive()
  })
]);

export const PlannerStepSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    voice: z.string().min(1),
    needs_review: z.boolean(),
    review_reason: z.string(),
    risk: PlannerRiskSchema,
    pauseAfterMs: z.number().int().nonnegative(),
    action: PlannerActionSchema
  })
  .strict();

export const PlannerOutputSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    application: z.string().min(1),
    environment: PlannerEnvironmentSchema,
    dataPolicy: z.literal("synthetic_only"),
    version: z.string().min(1),
    steps: z.array(PlannerStepSchema).min(1)
  })
  .strict();

export type PlannerOutput = z.infer<typeof PlannerOutputSchema>;
export type PlannerStep = z.infer<typeof PlannerStepSchema>;
export type PlannerLocator = z.infer<typeof PlannerLocatorSchema>;
