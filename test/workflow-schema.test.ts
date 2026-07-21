import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  assertNoHighRiskSteps,
  parseWorkflowJson,
  type Workflow
} from "../src/schema/workflow";

test("example workflow validates and uses synthetic data only", () => {
  const workflow = parseWorkflowJson(
    JSON.parse(readFileSync("workflows/search-client/workflow.json", "utf8"))
  );

  assert.equal(workflow.id, "search-client");
  assert.equal(workflow.dataPolicy, "synthetic_only");
  assert.equal(workflow.steps.length, 7);
  assert.deepEqual(
    workflow.steps.map((step) => step.action.type),
    ["goto", "fill", "wait", "assertVisible", "click", "click", "assertVisible"]
  );
});

test("high-risk steps are blocked before execution", () => {
  const workflow: Workflow = parseWorkflowJson({
    id: "blocked-submit",
    title: "Blocked submit example",
    application: "Demo CRM",
    dataPolicy: "synthetic_only",
    steps: [
      {
        id: "submit-form",
        risk: "high",
        action: {
          type: "click",
          locator: {
            type: "role",
            role: "button",
            name: "Submit"
          }
        }
      }
    ]
  });

  assert.throws(
    () => assertNoHighRiskSteps(workflow),
    /Workflow contains high-risk step/
  );
});

test("workflow files must declare the synthetic-only data policy", () => {
  assert.throws(
    () =>
      parseWorkflowJson({
        id: "missing-policy",
        title: "Missing policy",
        application: "Demo CRM",
        steps: [
          {
            id: "open",
            action: {
              type: "goto",
              url: "http://127.0.0.1:4173/demo-crm.html"
            }
          }
        ]
      }),
    /dataPolicy/
  );
});
