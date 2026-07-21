import type { Page } from "playwright";
import { z } from "zod";
import type { WorkflowStep } from "../schema/workflow";

export const CandidateLocatorSchema = z
  .object({
    type: z.string().min(1),
    confidence: z.number().min(0).max(1),
    strategy: z.string().min(1),
    description: z.string().min(1),
    playwrightLocator: z.string().min(1),
    reason: z.string().min(1)
  })
  .strict();

export const LocatorCandidateStepResultSchema = z
  .object({
    stepId: z.string().min(1),
    actionType: z.string().min(1),
    risk: z.enum(["safe", "review", "high"]),
    status: z.enum([
      "skipped_no_locator",
      "navigated",
      "waited",
      "existing_locator_found",
      "candidates_generated",
      "discovery_failed"
    ]),
    existingLocator: z.string().optional(),
    failureReason: z.string().optional(),
    candidates: z.array(CandidateLocatorSchema)
  })
  .strict();

export const LocatorCandidateReportSchema = z
  .object({
    generatedAt: z.string().min(1),
    workflowPath: z.string().min(1),
    outputPath: z.string().min(1),
    requiresHumanApproval: z.literal(true),
    notes: z.array(z.string()),
    steps: z.array(LocatorCandidateStepResultSchema)
  })
  .strict();

export type CandidateLocator = z.infer<typeof CandidateLocatorSchema>;
export type LocatorCandidateStepResult = z.infer<
  typeof LocatorCandidateStepResultSchema
>;
export type LocatorCandidateReport = z.infer<typeof LocatorCandidateReportSchema>;

export interface LocatorDiscoveryProvider {
  discover(step: WorkflowStep, page: Page): Promise<CandidateLocator[]>;
}
