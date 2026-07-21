import assert from "node:assert/strict";
import { test } from "node:test";
import { runWorkflow } from "../src/executor/workflow-runner";
import { parseWorkflowJson } from "../src/schema/workflow";

test("dry-run validates and summarizes without producing a recording", async () => {
  const workflow = parseWorkflowJson({
    id: "dry-run-demo",
    title: "Dry run demo",
    application: "Demo CRM",
    dataPolicy: "synthetic_only",
    steps: [
      {
        id: "open",
        risk: "safe",
        action: {
          type: "goto",
          url: "http://127.0.0.1:4173/demo-crm.html"
        }
      },
      {
        id: "wait",
        risk: "safe",
        action: {
          type: "wait",
          durationMs: 10
        }
      }
    ]
  });

  const result = await runWorkflow(workflow, { dryRun: true });

  assert.equal(result.workflowId, "dry-run-demo");
  assert.equal(result.dryRun, true);
  assert.equal(result.videoPath, undefined);
  assert.equal(result.steps.length, 2);
});

test("dry-run still refuses high-risk workflows", async () => {
  const workflow = parseWorkflowJson({
    id: "unsafe-dry-run",
    title: "Unsafe dry run",
    application: "Demo CRM",
    dataPolicy: "synthetic_only",
    steps: [
      {
        id: "send-message",
        risk: "high",
        action: {
          type: "click",
          locator: {
            type: "role",
            role: "button",
            name: "Send"
          }
        }
      }
    ]
  });

  await assert.rejects(
    () => runWorkflow(workflow, { dryRun: true }),
    /Workflow contains high-risk step/
  );
});
