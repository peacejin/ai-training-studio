import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  AssertVisibleInstruction,
  ClickInstruction,
  FillInstruction,
  GotoInstruction,
  WaitInstruction,
  compileWorkflow,
  compileWorkflowStep,
  instructionToStepSummary
} from "../src/compiler";
import { parseWorkflowJson } from "../src/schema/workflow";

test("compileWorkflow converts workflow actions into executable instructions", () => {
  const workflow = parseWorkflowJson(
    JSON.parse(readFileSync("workflows/search-client/workflow.json", "utf8"))
  );
  const compiled = compileWorkflow(workflow);

  assert.equal(compiled.id, workflow.id);
  assert.equal(compiled.title, workflow.title);
  assert.equal(compiled.instructions.length, workflow.steps.length);
  assert.equal(compiled.instructions[0] instanceof GotoInstruction, true);
  assert.equal(compiled.instructions[1] instanceof FillInstruction, true);
  assert.equal(compiled.instructions[2] instanceof WaitInstruction, true);
  assert.equal(compiled.instructions[3] instanceof AssertVisibleInstruction, true);
  assert.equal(compiled.instructions[4] instanceof ClickInstruction, true);
});

test("compileWorkflowStep maps each supported action type", () => {
  const workflow = parseWorkflowJson({
    id: "compiler-test",
    title: "Compiler test",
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
        id: "click",
        risk: "safe",
        action: {
          type: "click",
          locator: {
            type: "text",
            text: "Training Client"
          }
        }
      },
      {
        id: "fill",
        risk: "safe",
        action: {
          type: "fill",
          locator: {
            type: "placeholder",
            text: "Search"
          },
          value: "Training Client"
        }
      },
      {
        id: "wait",
        risk: "safe",
        action: {
          type: "wait",
          durationMs: 50
        }
      },
      {
        id: "assert",
        risk: "safe",
        action: {
          type: "assertVisible",
          locator: {
            type: "text",
            text: "Open cases"
          },
          timeoutMs: 1000
        }
      }
    ]
  });

  assert.deepEqual(
    workflow.steps.map((step) => compileWorkflowStep(step).type),
    ["goto", "click", "fill", "wait", "assertVisible"]
  );
});

test("instruction summaries preserve the existing dry-run shape", () => {
  const workflow = parseWorkflowJson({
    id: "summary-test",
    title: "Summary test",
    application: "Demo CRM",
    dataPolicy: "synthetic_only",
    steps: [
      {
        id: "open-cases",
        title: "Open cases tab",
        risk: "safe",
        action: {
          type: "click",
          locator: {
            type: "role",
            role: "tab",
            name: "Cases"
          }
        }
      }
    ]
  });

  assert.equal(
    instructionToStepSummary(compileWorkflowStep(workflow.steps[0])),
    "open-cases: Open cases tab [click, risk=safe]"
  );
});
