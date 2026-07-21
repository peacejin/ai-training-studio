import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { parseWorkflowJson } from "../src/schema/workflow";
import { createUnifiedDiff } from "../src/planner/diff";
import { planWorkflowFile } from "../src/planner/plan-workflow-file";
import { plannerOutputToWorkflow } from "../src/planner/workflow-builder";
import type { PlannerModelClient } from "../src/planner/openai-client";
import type { PlannerOutput } from "../src/planner/planner-schema";

const fakePlannerOutput: PlannerOutput = {
  id: "wealthbox-case-upload",
  title: "Create a Wealthbox case and upload a PDF",
  application: "Wealthbox",
  environment: "training",
  dataPolicy: "synthetic_only",
  version: "0.1.0",
  steps: [
    {
      id: "confirm-wealthbox-open",
      title: "Open Wealthbox",
      voice: "Open Wealthbox in the training environment.",
      needs_review: true,
      review_reason: "The transcript does not include a Wealthbox URL.",
      risk: "review",
      pauseAfterMs: 1000,
      action: {
        type: "assertVisible",
        locator: {
          type: "placeholder",
          text: "confirm Wealthbox home screen",
          exact: false
        },
        timeoutMs: 5000
      }
    },
    {
      id: "search-john-smith",
      title: "Search John Smith",
      voice: "Search for John Smith exactly as shown in the transcript.",
      needs_review: true,
      review_reason:
        "Confirm this is approved synthetic training data before execution.",
      risk: "review",
      pauseAfterMs: 1000,
      action: {
        type: "fill",
        locator: {
          type: "placeholder",
          text: "confirm Wealthbox search field",
          exact: false
        },
        value: "John Smith"
      }
    },
    {
      id: "create-new-case",
      title: "Create New Case",
      voice: "Select the New Case control, stopping for review before any real record is created.",
      needs_review: true,
      review_reason: "Creating a record is sensitive and must be approved.",
      risk: "high",
      pauseAfterMs: 1200,
      action: {
        type: "click",
        locator: {
          type: "text",
          text: "Create New Case",
          exact: true
        }
      }
    }
  ]
};

test("planner output converts to the existing workflow schema", () => {
  const workflow = plannerOutputToWorkflow(fakePlannerOutput);

  assert.equal(workflow.id, "wealthbox-case-upload");
  assert.equal(workflow.steps[0].action.type, "assertVisible");
  assert.equal(workflow.steps[0].narration, fakePlannerOutput.steps[0].voice);
  assert.equal(workflow.steps[0].risk, "review");
  assert.equal(workflow.steps[2].risk, "high");
});

test("planWorkflowFile writes generated workflow, review report, and diff without running a browser", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "workflow-plan-"));

  try {
    const sourcePath = path.join(tempDir, "source.md");
    const referencePath = path.join(tempDir, "workflow.json");
    await writeFile(
      sourcePath,
      [
        "Open Wealthbox.",
        "",
        "Search John Smith.",
        "",
        "Create New Case."
      ].join("\n"),
      "utf8"
    );
    await writeFile(
      referencePath,
      JSON.stringify(
        {
          id: "old-workflow",
          title: "Old workflow",
          application: "Demo",
          dataPolicy: "synthetic_only",
          steps: [
            {
              id: "old-step",
              risk: "safe",
              action: {
                type: "wait",
                durationMs: 100
              }
            }
          ]
        },
        null,
        2
      ) + "\n",
      "utf8"
    );

    const fakeClient: PlannerModelClient = {
      async createPlan() {
        return fakePlannerOutput;
      }
    };

    const result = await planWorkflowFile(sourcePath, {
      client: fakeClient
    });

    const generated = parseWorkflowJson(
      JSON.parse(await readFile(result.generatedPath, "utf8"))
    );
    const review = JSON.parse(await readFile(result.reviewPath, "utf8")) as {
      overall_needs_review: boolean;
      steps: Array<{ needs_review: boolean; voice: string }>;
    };
    const diff = await readFile(result.diffPath, "utf8");

    assert.equal(generated.id, "wealthbox-case-upload");
    assert.equal(generated.steps.length, 3);
    assert.equal(generated.steps[0].narration, fakePlannerOutput.steps[0].voice);
    assert.equal(review.overall_needs_review, true);
    assert.equal(review.steps[0].needs_review, true);
    assert.match(review.steps[0].voice, /Open Wealthbox/);
    assert.match(diff, /--- .*workflow\.json/);
    assert.match(diff, /\+\+\+ .*workflow\.generated\.json/);
    assert.match(diff, /wealthbox-case-upload/);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("createUnifiedDiff reports no differences for identical text", () => {
  assert.equal(
    createUnifiedDiff("{ }\n", "{ }\n", {
      fromFile: "workflow.json",
      toFile: "workflow.generated.json"
    }),
    "No differences between workflow.json and workflow.generated.json.\n"
  );
});
