import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import type { VoiceSynthesisInput, VoiceSynthesisResult } from "../src/voice";
import {
  MockVoiceProvider,
  buildNarrationPlan,
  createTextHash,
  detectSensitiveNarration,
  generateVoiceForWorkflow,
  measureAudioDurationMs
} from "../src/voice";
import type { VoiceProvider } from "../src/voice";
import { parseWorkflowJson, type Workflow } from "../src/schema/workflow";

const execFileAsync = promisify(execFile);

test("buildNarrationPlan extracts narration in workflow order", () => {
  const workflow = createWorkflow(["First narration.", "Second narration."]);
  const plan = buildNarrationPlan(workflow, {
    outputDir: "outputs/voice",
    provider: "mock",
    model: "mock-tts",
    voice: "mock",
    format: "wav"
  });

  assert.deepEqual(
    plan.steps.map((step) => step.stepId),
    ["step-one", "step-two"]
  );
  assert.equal(plan.steps[0].order, 1);
  assert.equal(plan.steps[1].order, 2);
  assert.equal(plan.steps[0].text, "First narration.");
  assert.equal(plan.steps[0].textHash, createTextHash("First narration."));
  assert.equal(plan.steps[0].outputPath, "outputs/voice/voice-test/step-001.wav");
  assert.equal(plan.steps[1].outputPath, "outputs/voice/voice-test/step-002.wav");
});

test("mock provider generates a valid WAV file with measurable duration", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "voice-mock-"));

  try {
    const provider = new MockVoiceProvider({ durationMs: 180 });
    const outputPath = path.join(tempDir, "step-001.wav");
    const result = await provider.synthesize({
      workflowId: "voice-test",
      stepId: "step-one",
      text: "First narration.",
      outputPath
    });

    assert.equal(result.provider, "mock");
    assert.equal(result.format, "wav");
    assert.equal(result.durationMs, 180);
    assert.equal(await measureAudioDurationMs(outputPath, "wav"), 180);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("generateVoiceForWorkflow writes one audio file per step and a manifest", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "voice-manifest-"));

  try {
    const workflow = createWorkflow(["First narration.", "Second narration."]);
    const result = await generateVoiceForWorkflow(workflow, {
      voiceProvider: new MockVoiceProvider({ durationMs: 125 }),
      outputDir: tempDir
    });

    assert.equal(result.status, "success");
    assert.equal(result.steps.length, 2);
    assert.deepEqual(
      result.steps.map((step) => step.status),
      ["generated", "generated"]
    );
    assert.equal(result.manifest?.totalDurationMs, 250);
    assert.equal(result.manifestPath, path.join(tempDir, "voice-test", "manifest.json"));

    await access(path.join(tempDir, "voice-test", "step-001.wav"));
    await access(path.join(tempDir, "voice-test", "step-002.wav"));

    const manifest = JSON.parse(await readFile(result.manifestPath, "utf8")) as {
      workflowId: string;
      steps: Array<{ narration: string; durationMs: number; status: string }>;
    };
    assert.equal(manifest.workflowId, "voice-test");
    assert.equal(manifest.steps[0].narration, "First narration.");
    assert.equal(manifest.steps[0].durationMs, 125);
    assert.equal(manifest.steps[0].status, "generated");
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("voice generation reuses cached audio when text and settings match", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "voice-cache-"));

  try {
    const provider = new CountingMockVoiceProvider();
    const workflow = createWorkflow(["First narration.", "Second narration."]);

    await generateVoiceForWorkflow(workflow, {
      voiceProvider: provider,
      outputDir: tempDir
    });
    const secondRun = await generateVoiceForWorkflow(workflow, {
      voiceProvider: provider,
      outputDir: tempDir
    });

    assert.equal(provider.calls, 2);
    assert.deepEqual(
      secondRun.steps.map((step) => step.status),
      ["cached", "cached"]
    );
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("voice generation invalidates cache when narration text changes", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "voice-cache-change-"));

  try {
    const provider = new CountingMockVoiceProvider();
    const firstWorkflow = createWorkflow(["Original narration."]);
    const secondWorkflow = createWorkflow(["Updated narration."]);

    const firstRun = await generateVoiceForWorkflow(firstWorkflow, {
      voiceProvider: provider,
      outputDir: tempDir
    });
    const secondRun = await generateVoiceForWorkflow(secondWorkflow, {
      voiceProvider: provider,
      outputDir: tempDir
    });

    assert.equal(provider.calls, 2);
    assert.equal(secondRun.steps[0].status, "generated");
    assert.notEqual(firstRun.steps[0].textHash, secondRun.steps[0].textHash);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("voice generation records failures and skips later steps by default", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "voice-failure-"));

  try {
    const workflow = createWorkflow([
      "First narration.",
      "Second narration.",
      "Third narration."
    ]);
    const result = await generateVoiceForWorkflow(workflow, {
      voiceProvider: new FailingVoiceProvider("step-two"),
      outputDir: tempDir
    });

    assert.equal(result.status, "partial");
    assert.deepEqual(
      result.steps.map((step) => step.status),
      ["generated", "failed", "skipped"]
    );
    assert.equal(result.steps[1].reason, "Synthetic provider failure.");
    assert.match(result.steps[2].reason ?? "", /previous voice step failed/);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("sensitive narration is detected and blocked for external providers", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "voice-sensitive-"));

  try {
    const findings = detectSensitiveNarration(
      "Read back the email peace@example.com and SSN 123-45-6789."
    );
    assert.deepEqual(
      findings.map((finding) => finding.type),
      ["email", "ssn"]
    );

    const provider = new CountingExternalVoiceProvider();
    const result = await generateVoiceForWorkflow(
      createWorkflow(["Send the update to peace@example.com."]),
      {
        voiceProvider: provider,
        outputDir: tempDir,
        continueOnError: true
      }
    );

    assert.equal(provider.calls, 0);
    assert.equal(result.status, "failed");
    assert.equal(result.steps[0].status, "blocked");
    assert.match(result.steps[0].reason ?? "", /Sensitive narration detected/);
    assert.equal(result.warnings.length, 1);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("CLI dry-run lists intended voice output without writing files", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "voice-cli-dry-run-"));

  try {
    const { stdout } = await execFileAsync(process.execPath, [
      "dist/src/voice/cli.js",
      "workflows/search-client/workflow.json",
      "--provider",
      "mock",
      "--output-dir",
      tempDir,
      "--dry-run"
    ]);

    assert.match(stdout, /Mode: dry-run/);
    assert.match(stdout, /open-demo-crm: pending/);
    assert.match(stdout, /step-001\.wav/);

    await assert.rejects(
      () => access(path.join(tempDir, "search-client", "manifest.json")),
      /ENOENT/
    );
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("single-step regeneration only calls the provider for the selected step", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "voice-step-"));

  try {
    const provider = new CountingMockVoiceProvider();
    const workflow = createWorkflow([
      "First narration.",
      "Second narration.",
      "Third narration."
    ]);

    await generateVoiceForWorkflow(workflow, {
      voiceProvider: provider,
      outputDir: tempDir
    });
    const secondRun = await generateVoiceForWorkflow(workflow, {
      voiceProvider: provider,
      outputDir: tempDir,
      stepId: "step-two",
      force: true
    });

    assert.equal(provider.calls, 4);
    assert.deepEqual(
      secondRun.steps.map((step) => step.status),
      ["cached", "generated", "cached"]
    );
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

class CountingMockVoiceProvider extends MockVoiceProvider {
  calls = 0;

  override async synthesize(
    input: VoiceSynthesisInput
  ): Promise<VoiceSynthesisResult> {
    this.calls += 1;
    return super.synthesize(input);
  }
}

class FailingVoiceProvider extends MockVoiceProvider {
  constructor(private readonly failedStepId: string) {
    super();
  }

  override async synthesize(
    input: VoiceSynthesisInput
  ): Promise<VoiceSynthesisResult> {
    if (input.stepId === this.failedStepId) {
      throw new Error("Synthetic provider failure.");
    }

    return super.synthesize(input);
  }
}

class CountingExternalVoiceProvider implements VoiceProvider {
  readonly provider = "external-test";
  readonly model = "external-test-model";
  readonly format = "wav";
  readonly defaultVoice = "external-test";
  readonly isExternal = true;
  calls = 0;

  async synthesize(
    input: VoiceSynthesisInput
  ): Promise<VoiceSynthesisResult> {
    this.calls += 1;
    return new MockVoiceProvider().synthesize(input);
  }
}

function createWorkflow(narrations: string[]): Workflow {
  return parseWorkflowJson({
    id: "voice-test",
    title: "Voice test",
    application: "Demo CRM",
    dataPolicy: "synthetic_only",
    steps: narrations.map((narration, index) => ({
      id: index === 0 ? "step-one" : index === 1 ? "step-two" : `step-${index + 1}`,
      narration,
      risk: "safe",
      action: {
        type: "wait",
        durationMs: 1
      }
    }))
  });
}
