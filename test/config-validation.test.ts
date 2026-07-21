import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { validateRuntimeConfiguration } from "../src";

test("validateRuntimeConfiguration passes a local mock pipeline setup", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "config-valid-"));

  try {
    const workflowPath = path.join(tempDir, "workflow.json");
    const sourcePath = path.join(tempDir, "source.md");
    const configPath = path.join(tempDir, "pipeline.json");
    const artifactsRoot = path.join(tempDir, "artifacts");
    await mkdir(artifactsRoot);
    await writeWorkflow(workflowPath);
    await writeFile(sourcePath, "Open the demo app.\n", "utf8");
    await writeJson(configPath, {
      planner: false,
      discovery: false,
      execute: true,
      voice: true,
      video: false,
      cache: true,
      resume: true,
      voiceProvider: "mock",
      allowSensitive: false,
      continueOnError: false
    });

    const report = await validateRuntimeConfiguration({
      configPath,
      workflowPath,
      sourcePath,
      artifactsRoot,
      env: {}
    });

    assert.equal(report.status, "pass");
    assert.ok(report.checks.every((check) => check.status === "pass"));
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("validateRuntimeConfiguration reports strict config errors", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "config-invalid-"));

  try {
    const workflowPath = path.join(tempDir, "workflow.json");
    const configPath = path.join(tempDir, "pipeline.json");
    const artifactsRoot = path.join(tempDir, "artifacts");
    await mkdir(artifactsRoot);
    await writeWorkflow(workflowPath);
    await writeJson(configPath, {
      planner: false,
      discovery: false,
      execute: true,
      typo: true
    });

    const report = await validateRuntimeConfiguration({
      configPath,
      workflowPath,
      artifactsRoot,
      env: {}
    });

    assert.equal(report.status, "fail");
    assert.equal(
      report.checks.find((check) => check.id === "pipeline_config")?.status,
      "fail"
    );
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("validateRuntimeConfiguration requires OpenAI credentials for AI stages", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "config-openai-"));

  try {
    const workflowPath = path.join(tempDir, "workflow.json");
    const sourcePath = path.join(tempDir, "source.md");
    const configPath = path.join(tempDir, "pipeline.json");
    const artifactsRoot = path.join(tempDir, "artifacts");
    await mkdir(artifactsRoot);
    await writeWorkflow(workflowPath);
    await writeFile(sourcePath, "Open the demo app.\n", "utf8");
    await writeJson(configPath, {
      planner: true,
      discovery: false,
      execute: false,
      voice: false,
      video: false,
      cache: true,
      resume: true,
      voiceProvider: "mock",
      allowSensitive: false,
      continueOnError: false
    });

    const report = await validateRuntimeConfiguration({
      configPath,
      workflowPath,
      sourcePath,
      artifactsRoot,
      env: {}
    });

    assert.equal(report.status, "fail");
    assert.equal(
      report.checks.find((check) => check.id === "openai_api_key")?.status,
      "fail"
    );
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

async function writeWorkflow(workflowPath: string): Promise<void> {
  await writeJson(workflowPath, {
    id: "config-test",
    title: "Config Test",
    application: "Demo CRM",
    environment: "training",
    dataPolicy: "synthetic_only",
    version: "0.1.0",
    steps: [
      {
        id: "wait",
        narration: "Pause briefly.",
        risk: "safe",
        pauseBeforeMs: 0,
        pauseAfterMs: 0,
        action: {
          type: "wait",
          durationMs: 1
        }
      }
    ]
  });
}

async function writeJson(filePath: string, data: unknown): Promise<void> {
  await writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}
