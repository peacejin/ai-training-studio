import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  VideoComposer,
  buildClipCommand,
  buildSrtCaptions,
  buildVideoTimeline,
  composeTrainingVideoForWorkflowFile,
  writeClipList,
  type FfmpegCommand,
  type FfmpegRunner
} from "../src/video";
import type { ExecutionReport } from "../src/executor/execution-report";
import { parseWorkflowJson, type Workflow } from "../src/schema/workflow";
import type { VoiceManifest } from "../src/voice";

test("buildVideoTimeline creates one ordered record per workflow step", () => {
  const fixtures = createVideoFixtures("artifacts");
  const timeline = buildVideoTimeline(
    {
      workflow: fixtures.workflow,
      executionReport: fixtures.executionReport,
      voiceManifest: fixtures.voiceManifest
    },
    {
      outputDir: "outputs/video",
      workflowPath: "workflow.json",
      executionReportPath: "report.json",
      voiceManifestPath: "manifest.json"
    }
  );

  assert.equal(timeline.workflowId, "video-test");
  assert.equal(timeline.timelinePath, "outputs/video/timeline.json");
  assert.equal(timeline.captionsPath, "outputs/video/captions.srt");
  assert.equal(timeline.trainingVideoPath, "outputs/video/training.mp4");
  assert.equal(timeline.totalDurationMs, 2700);
  assert.deepEqual(
    timeline.steps.map((step) => step.stepId),
    ["open", "search"]
  );
  assert.equal(timeline.steps[0].audioPath, "artifacts/step-001.wav");
  assert.equal(timeline.steps[0].browserRecording, "artifacts/recording.webm");
  assert.equal(timeline.steps[0].browser.startMs, 0);
  assert.equal(timeline.steps[0].browser.endMs, 1000);
  assert.equal(timeline.steps[0].durationMs, 1200);
  assert.equal(timeline.steps[0].clipPath, "outputs/video/clip001.mp4");
  assert.equal(timeline.steps[1].startMs, 1200);
  assert.equal(timeline.steps[1].endMs, 2700);
});

test("buildSrtCaptions emits captions from final timeline timings", () => {
  const fixtures = createVideoFixtures("artifacts");
  const timeline = buildVideoTimeline(
    {
      workflow: fixtures.workflow,
      executionReport: fixtures.executionReport,
      voiceManifest: fixtures.voiceManifest
    },
    {
      outputDir: "outputs/video"
    }
  );

  assert.equal(
    buildSrtCaptions(timeline),
    [
      "1",
      "00:00:00,000 --> 00:00:01,200",
      "Open the demo page.",
      "",
      "2",
      "00:00:01,200 --> 00:00:02,700",
      "Search for the training client.",
      ""
    ].join("\n")
  );
});

test("VideoComposer resumes by skipping existing clips", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "video-resume-"));

  try {
    const timeline = await createTimelineWithFiles(tempDir);
    await writeFile(timeline.steps[0].clipPath, "existing clip");

    const composer = new VideoComposer({
      ffmpegRunner: new CapturingFfmpegRunner()
    });
    const plan = await composer.plan(timeline);

    assert.deepEqual(
      plan.steps.map((step) => step.status),
      ["cached", "pending"]
    );
    assert.equal(plan.commands.length, 2);
    assert.equal(plan.commands[0].outputPath, timeline.steps[1].clipPath);
    assert.equal(plan.commands[1].outputPath, timeline.trainingVideoPath);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("VideoComposer skips all FFmpeg commands when clips and final video are cached", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "video-cache-"));

  try {
    const timeline = await createTimelineWithFiles(tempDir);
    await writeFile(timeline.steps[0].clipPath, "existing clip");
    await writeFile(timeline.steps[1].clipPath, "existing clip");
    await writeFile(timeline.trainingVideoPath, "existing training video");

    const composer = new VideoComposer({
      ffmpegRunner: new CapturingFfmpegRunner()
    });
    const plan = await composer.plan(timeline);

    assert.equal(plan.commands.length, 0);
    assert.deepEqual(
      plan.steps.map((step) => step.status),
      ["cached", "cached"]
    );
    assert.equal(plan.concatStatus, "cached");
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("writeClipList writes absolute clip paths for FFmpeg concat", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "video-clip-list-"));

  try {
    const timeline = await createTimelineWithFiles(tempDir);

    await writeClipList(timeline);

    const clipList = await readFile(timeline.clipListPath, "utf8");
    assert.match(
      clipList,
      new RegExp(`file '${escapeRegExp(path.resolve(timeline.steps[0].clipPath))}'`)
    );
    assert.doesNotMatch(clipList, /video\/video\/clip/);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("timeline clip cache keys change when audio metadata changes", () => {
  const fixtures = createVideoFixtures("artifacts");
  const originalTimeline = buildVideoTimeline(
    {
      workflow: fixtures.workflow,
      executionReport: fixtures.executionReport,
      voiceManifest: fixtures.voiceManifest
    },
    { outputDir: "outputs/video" }
  );
  const changedTimeline = buildVideoTimeline(
    {
      workflow: fixtures.workflow,
      executionReport: fixtures.executionReport,
      voiceManifest: {
        ...fixtures.voiceManifest,
        steps: fixtures.voiceManifest.steps.map((step) =>
          step.stepId === "open" ? { ...step, durationMs: 1600 } : step
        )
      }
    },
    { outputDir: "outputs/video" }
  );

  assert.notEqual(
    originalTimeline.steps[0].clipCacheKey,
    changedTimeline.steps[0].clipCacheKey
  );
});

test("buildClipCommand creates an FFmpeg command for one timeline step", () => {
  const fixtures = createVideoFixtures("artifacts");
  const timeline = buildVideoTimeline(
    {
      workflow: fixtures.workflow,
      executionReport: fixtures.executionReport,
      voiceManifest: fixtures.voiceManifest
    },
    { outputDir: "outputs/video" }
  );
  const command = buildClipCommand(timeline.steps[0], "ffmpeg");

  assert.equal(command.binary, "ffmpeg");
  assert.equal(command.outputPath, "outputs/video/clip001.mp4");
  assert.deepEqual(command.args.slice(0, 8), [
    "-y",
    "-ss",
    "0.000",
    "-t",
    "1.000",
    "-i",
    "artifacts/recording.webm",
    "-i"
  ]);
  assert.equal(command.args.at(-1), "outputs/video/clip001.mp4");
  assert.ok(command.args.includes("[0:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,format=yuv420p,tpad=stop_mode=clone:stop_duration=0.200[vout];[1:a]apad[aout]"));
});

test("composeTrainingVideoForWorkflowFile writes timeline and captions before using mocked FFmpeg", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "video-runner-"));

  try {
    const workflowPath = path.join(tempDir, "workflow.json");
    const reportPath = path.join(tempDir, "report.json");
    const manifestPath = path.join(tempDir, "manifest.json");
    const outputDir = path.join(tempDir, "video");
    const fixture = createVideoFixtures(tempDir);
    const ffmpegRunner = new CapturingFfmpegRunner();

    await writeFile(workflowPath, JSON.stringify(fixture.workflow, null, 2));
    await writeFile(reportPath, JSON.stringify(fixture.executionReport, null, 2));
    await writeFile(manifestPath, JSON.stringify(fixture.voiceManifest, null, 2));
    await writeFile(path.join(tempDir, "recording.webm"), "recording");
    await writeFile(path.join(tempDir, "step-001.wav"), "audio");
    await writeFile(path.join(tempDir, "step-002.wav"), "audio");

    const result = await composeTrainingVideoForWorkflowFile(workflowPath, {
      executionReportPath: reportPath,
      voiceManifestPath: manifestPath,
      outputDir,
      ffmpegRunner
    });

    assert.equal(result.dryRun, false);
    assert.equal(ffmpegRunner.commands.length, 3);
    assert.match(await readFile(path.join(outputDir, "timeline.json"), "utf8"), /"workflowId": "video-test"/);
    assert.match(await readFile(path.join(outputDir, "captions.srt"), "utf8"), /Open the demo page/);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("composeTrainingVideoForWorkflowFile dry-run prints commands without writing outputs", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "video-dry-run-"));

  try {
    const workflowPath = path.join(tempDir, "workflow.json");
    const reportPath = path.join(tempDir, "report.json");
    const manifestPath = path.join(tempDir, "manifest.json");
    const outputDir = path.join(tempDir, "video");
    const fixture = createVideoFixtures(tempDir);

    await writeFile(workflowPath, JSON.stringify(fixture.workflow, null, 2));
    await writeFile(reportPath, JSON.stringify(fixture.executionReport, null, 2));
    await writeFile(manifestPath, JSON.stringify(fixture.voiceManifest, null, 2));
    await writeFile(path.join(tempDir, "recording.webm"), "recording");
    await writeFile(path.join(tempDir, "step-001.wav"), "audio");
    await writeFile(path.join(tempDir, "step-002.wav"), "audio");

    const result = await composeTrainingVideoForWorkflowFile(workflowPath, {
      executionReportPath: reportPath,
      voiceManifestPath: manifestPath,
      outputDir,
      dryRun: true,
      ffmpegRunner: new CapturingFfmpegRunner()
    });

    assert.equal(result.dryRun, true);
    assert.equal(result.commands.length, 3);
    await assert.rejects(
      () => readFile(path.join(outputDir, "timeline.json"), "utf8"),
      /ENOENT/
    );
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

class CapturingFfmpegRunner implements FfmpegRunner {
  readonly commands: FfmpegCommand[] = [];

  async run(command: FfmpegCommand): Promise<void> {
    this.commands.push(command);
  }
}

async function createTimelineWithFiles(tempDir: string) {
  const fixture = createVideoFixtures(tempDir);
  await mkdir(path.join(tempDir, "video"), { recursive: true });
  await writeFile(path.join(tempDir, "recording.webm"), "recording");
  await writeFile(path.join(tempDir, "step-001.wav"), "audio");
  await writeFile(path.join(tempDir, "step-002.wav"), "audio");
  return buildVideoTimeline(
    {
      workflow: fixture.workflow,
      executionReport: fixture.executionReport,
      voiceManifest: fixture.voiceManifest
    },
    {
      outputDir: path.join(tempDir, "video")
    }
  );
}

function createVideoFixtures(baseDir: string): {
  workflow: Workflow;
  executionReport: ExecutionReport;
  voiceManifest: VoiceManifest;
} {
  const workflow = parseWorkflowJson({
    id: "video-test",
    title: "Video test",
    application: "Demo CRM",
    dataPolicy: "synthetic_only",
    steps: [
      {
        id: "open",
        narration: "Open the demo page.",
        risk: "safe",
        action: {
          type: "wait",
          durationMs: 1
        }
      },
      {
        id: "search",
        narration: "Search for the training client.",
        risk: "safe",
        action: {
          type: "wait",
          durationMs: 1
        }
      }
    ]
  });
  const recordingPath = path.join(baseDir, "recording.webm");

  return {
    workflow,
    executionReport: {
      workflowId: "video-test",
      workflowTitle: "Video test",
      application: "Demo CRM",
      version: "0.1.0",
      status: "success",
      startedAt: "2026-07-20T10:00:00.000Z",
      finishedAt: "2026-07-20T10:00:02.500Z",
      durationMs: 2500,
      durationSeconds: 2.5,
      videoPath: recordingPath,
      steps: [
        {
          id: "open",
          actionType: "wait",
          status: "success",
          startedAt: "2026-07-20T10:00:00.000Z",
          finishedAt: "2026-07-20T10:00:01.000Z",
          durationMs: 1000,
          durationSeconds: 1
        },
        {
          id: "search",
          actionType: "wait",
          status: "success",
          startedAt: "2026-07-20T10:00:01.000Z",
          finishedAt: "2026-07-20T10:00:02.500Z",
          durationMs: 1500,
          durationSeconds: 1.5
        }
      ]
    },
    voiceManifest: {
      workflowId: "video-test",
      workflowTitle: "Video test",
      application: "Demo CRM",
      version: "0.1.0",
      provider: "mock",
      model: "mock-tts",
      voice: "mock",
      format: "wav",
      settingsHash: "settings",
      generatedAt: "2026-07-20T10:00:03.000Z",
      status: "success",
      totalDurationMs: 2000,
      totalDurationSeconds: 2,
      steps: [
        {
          order: 1,
          stepId: "open",
          narration: "Open the demo page.",
          audioPath: path.join(baseDir, "step-001.wav"),
          durationMs: 1200,
          durationSeconds: 1.2,
          textHash: "text-1",
          cacheKey: "voice-1",
          status: "generated",
          provider: "mock",
          model: "mock-tts",
          format: "wav",
          generatedAt: "2026-07-20T10:00:03.000Z"
        },
        {
          order: 2,
          stepId: "search",
          narration: "Search for the training client.",
          audioPath: path.join(baseDir, "step-002.wav"),
          durationMs: 800,
          durationSeconds: 0.8,
          textHash: "text-2",
          cacheKey: "voice-2",
          status: "generated",
          provider: "mock",
          model: "mock-tts",
          format: "wav",
          generatedAt: "2026-07-20T10:00:03.000Z"
        }
      ]
    }
  };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
