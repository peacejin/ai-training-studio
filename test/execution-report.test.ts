import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  ExecutionReportBuilder,
  createExecutionReportPath,
  writeExecutionReport
} from "../src/executor/execution-report";
import { compileWorkflow } from "../src/compiler";
import { parseWorkflowJson } from "../src/schema/workflow";

test("ExecutionReportBuilder records step success and failure timings", () => {
  const workflow = compileWorkflow(
    parseWorkflowJson({
      id: "report-test",
      title: "Report test",
      application: "Demo CRM",
      dataPolicy: "synthetic_only",
      steps: [
        {
          id: "pause",
          risk: "safe",
          action: {
            type: "wait",
            durationMs: 1
          }
        }
      ]
    })
  );
  const builder = new ExecutionReportBuilder(workflow);
  const startedStep = builder.startStep(workflow.instructions[0]);
  builder.finishStepFailure(startedStep, new Error("Locator not found"));

  const report = builder.finalize("failed", "outputs/recordings/example.webm");

  assert.equal(report.workflowId, "report-test");
  assert.equal(report.status, "failed");
  assert.equal(report.videoPath, "outputs/recordings/example.webm");
  assert.equal(report.steps.length, 1);
  assert.equal(report.steps[0].status, "failed");
  assert.equal(report.steps[0].reason, "Locator not found");
  assert.equal(typeof report.steps[0].durationSeconds, "number");
});

test("writeExecutionReport writes stable JSON output", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "execution-report-"));

  try {
    const workflow = compileWorkflow(
      parseWorkflowJson({
        id: "write-report-test",
        title: "Write report test",
        application: "Demo CRM",
        dataPolicy: "synthetic_only",
        steps: [
          {
            id: "pause",
            risk: "safe",
            action: {
              type: "wait",
              durationMs: 1
            }
          }
        ]
      })
    );
    const builder = new ExecutionReportBuilder(workflow);
    const startedStep = builder.startStep(workflow.instructions[0]);
    builder.finishStepSuccess(startedStep);
    const report = builder.finalize("success");
    const reportPath = path.join(tempDir, "report.json");

    await writeExecutionReport(reportPath, report);

    const written = JSON.parse(await readFile(reportPath, "utf8")) as {
      workflowId: string;
      steps: Array<{ status: string }>;
    };
    assert.equal(written.workflowId, "write-report-test");
    assert.equal(written.steps[0].status, "success");
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("createExecutionReportPath creates a report path under the report directory", () => {
  const workflow = compileWorkflow(
    parseWorkflowJson({
      id: "Search Client!",
      title: "Search Client",
      application: "Demo CRM",
      dataPolicy: "synthetic_only",
      steps: [
        {
          id: "pause",
          risk: "safe",
          action: {
            type: "wait",
            durationMs: 1
          }
        }
      ]
    })
  );

  assert.match(
    createExecutionReportPath(workflow, "outputs/reports"),
    /^outputs\/reports\/search-client-\d{8}T\d{6}Z\.json$/
  );
});
