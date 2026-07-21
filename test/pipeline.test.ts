import assert from "node:assert/strict";
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { PipelineAdapters } from "../src/pipeline";
import {
  parsePipelineConfig,
  resolveArtifactRun,
  runPipeline
} from "../src/pipeline";

test("parsePipelineConfig fills safe defaults", () => {
  const config = parsePipelineConfig({
    planner: true,
    discovery: true
  });

  assert.equal(config.planner, true);
  assert.equal(config.discovery, true);
  assert.equal(config.execute, true);
  assert.equal(config.voice, true);
  assert.equal(config.video, true);
  assert.equal(config.cache, true);
  assert.equal(config.resume, true);
  assert.equal(config.voiceProvider, "mock");
});

test("artifact manager creates numbered runs and resumes incomplete runs", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "pipeline-artifacts-"));

  try {
    const firstRun = await resolveArtifactRun({
      artifactsRoot: tempDir,
      workflowId: "Search Client",
      resume: true
    });
    const resumedRun = await resolveArtifactRun({
      artifactsRoot: tempDir,
      workflowId: "Search Client",
      resume: true
    });

    assert.equal(firstRun.runId, "run-001");
    assert.equal(resumedRun.runId, "run-001");
    assert.equal(resumedRun.resumed, true);

    await writeFile(
      firstRun.paths.pipelineReportPath,
      JSON.stringify({ status: "success" })
    );

    const secondRun = await resolveArtifactRun({
      artifactsRoot: tempDir,
      workflowId: "Search Client",
      resume: true
    });

    assert.equal(secondRun.runId, "run-002");
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("runPipeline dry-run reports planned artifacts without creating a run", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "pipeline-dry-run-"));

  try {
    const workflowPath = path.join(tempDir, "workflow.json");
    await writeWorkflow(workflowPath);

    const result = await runPipeline({
      workflowPath,
      artifactsRoot: path.join(tempDir, "artifacts"),
      dryRun: true,
      configOverrides: {
        planner: true,
        discovery: true,
        execute: true,
        voice: true,
        video: true
      }
    });

    assert.equal(result.report.status, "dry-run");
    assert.deepEqual(
      result.report.stages.map((stage) => stage.status),
      ["planned", "planned", "planned", "planned", "planned", "planned"]
    );
    await assert.rejects(() => access(result.artifactRun.runDir), /ENOENT/);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("runPipeline orchestrates enabled stages into a reproducible artifact run", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "pipeline-run-"));

  try {
    const workflowPath = path.join(tempDir, "workflow.json");
    const artifactsRoot = path.join(tempDir, "artifacts");
    const calls: string[] = [];
    await writeWorkflow(workflowPath);

    const adapters: PipelineAdapters = {
      discoverWorkflowFile: async (_workflowPath, options = {}) => {
        calls.push("discover");
        await writeFile(
          options.outputPath ?? "",
          JSON.stringify({ steps: [] }, null, 2)
        );
        return {
          outputPath: options.outputPath ?? "",
          report: {
            generatedAt: "2026-07-20T10:00:00.000Z",
            workflowPath: _workflowPath,
            outputPath: options.outputPath ?? "",
            requiresHumanApproval: true,
            notes: [],
            steps: []
          }
        };
      },
      runWorkflowFile: async (_workflowPath, options = {}) => {
        calls.push("execute");
        await mkdir(options.outputDir ?? "", { recursive: true });
        const videoPath = path.join(options.outputDir ?? "", "screen.webm");
        await writeFile(videoPath, "recording");
        await writeFile(
          options.reportPath ?? "",
          JSON.stringify(
            {
              workflowId: "pipeline-test",
              workflowTitle: "Pipeline test",
              application: "Demo CRM",
              version: "0.1.0",
              status: "success",
              startedAt: "2026-07-20T10:00:00.000Z",
              finishedAt: "2026-07-20T10:00:01.000Z",
              durationMs: 1000,
              durationSeconds: 1,
              videoPath,
              steps: []
            },
            null,
            2
          )
        );
        return {
          workflowId: "pipeline-test",
          dryRun: false,
          steps: [],
          videoPath,
          reportPath: options.reportPath
        };
      },
      generateVoiceForWorkflowFile: async (_workflowPath, options = {}) => {
        calls.push("voice");
        const manifestPath = path.join(
          options.outputDir ?? "",
          "pipeline-test",
          "manifest.json"
        );
        await mkdir(path.dirname(manifestPath), { recursive: true });
        await writeFile(manifestPath, JSON.stringify({ workflowId: "pipeline-test" }));
        return {
          workflowId: "pipeline-test",
          dryRun: false,
          status: "success",
          outputDir: options.outputDir ?? "",
          manifestPath,
          steps: [],
          warnings: []
        };
      },
      composeTrainingVideoForWorkflowFile: async (_workflowPath, options = {}) => {
        calls.push("video");
        const outputDir = options.outputDir ?? "";
        const timelinePath = path.join(outputDir, "timeline.json");
        const captionsPath = path.join(outputDir, "captions.srt");
        const trainingVideoPath = path.join(outputDir, "training.mp4");
        await writeFile(timelinePath, JSON.stringify({ workflowId: "pipeline-test" }));
        await writeFile(captionsPath, "1\n00:00:00,000 --> 00:00:01,000\nCaption\n");
        await writeFile(trainingVideoPath, "video");
        return {
          workflowId: "pipeline-test",
          outputDir,
          dryRun: false,
          timelinePath,
          captionsPath,
          trainingVideoPath,
          clipListPath: path.join(outputDir, "clips.txt"),
          steps: [],
          concatStatus: "pending",
          commands: [],
          timeline: {
            workflowId: "pipeline-test",
            workflowTitle: "Pipeline test",
            application: "Demo CRM",
            version: "0.1.0",
            generatedAt: "2026-07-20T10:00:00.000Z",
            outputDir,
            timelinePath,
            captionsPath,
            clipListPath: path.join(outputDir, "clips.txt"),
            trainingVideoPath,
            transition: "fade",
            totalDurationMs: 0,
            totalDurationSeconds: 0,
            source: {},
            steps: []
          }
        };
      }
    };

    const result = await runPipeline({
      workflowPath,
      artifactsRoot,
      configOverrides: {
        planner: false,
        discovery: true,
        execute: true,
        voice: true,
        video: true,
        cache: true,
        resume: false
      },
      adapters
    });

    assert.deepEqual(calls, ["discover", "execute", "voice", "video"]);
    assert.equal(result.report.status, "success");
    assert.equal(result.runId, "run-001");
    assert.equal(result.artifactRun.runDir, path.join(artifactsRoot, "pipeline-test", "run-001"));
    await access(path.join(result.artifactRun.runDir, "workflow.json"));
    await access(path.join(result.artifactRun.runDir, "execution-report.json"));
    await access(path.join(result.artifactRun.runDir, "locator-candidates.json"));
    await access(path.join(result.artifactRun.runDir, "voice", "pipeline-test", "manifest.json"));
    await access(path.join(result.artifactRun.runDir, "timeline.json"));
    await access(path.join(result.artifactRun.runDir, "captions.srt"));
    await access(path.join(result.artifactRun.runDir, "training.mp4"));

    const report = JSON.parse(
      await readFile(path.join(result.artifactRun.runDir, "pipeline-report.json"), "utf8")
    ) as { stages: Array<{ name: string; status: string }> };
    assert.deepEqual(
      report.stages.map((stage) => `${stage.name}:${stage.status}`),
      [
        "plan:skipped",
        "compile:success",
        "discover:success",
        "execute:success",
        "voice:success",
        "video:success"
      ]
    );
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

async function writeWorkflow(workflowPath: string): Promise<void> {
  await mkdir(path.dirname(workflowPath), { recursive: true });
  await writeFile(
    workflowPath,
    JSON.stringify(
      {
        id: "pipeline-test",
        title: "Pipeline test",
        application: "Demo CRM",
        environment: "training",
        dataPolicy: "synthetic_only",
        version: "0.1.0",
        steps: [
          {
            id: "wait",
            narration: "Pause briefly.",
            risk: "safe",
            action: {
              type: "wait",
              durationMs: 1
            }
          }
        ]
      },
      null,
      2
    )
  );
}
