import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  mkdir,
  mkdtemp,
  rm,
  writeFile
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  ArtifactStore,
  createDashboardServer,
  type PipelineRunResult,
  type PipelineRunnerOptions
} from "../src";
import { runApiSmokeTest } from "../src/api/smoke";

test("ArtifactStore summarizes projects, runs, and known artifacts", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "api-artifacts-"));

  try {
    await writeArtifactRun(tempDir);
    const store = new ArtifactStore({ artifactsRoot: tempDir });
    const projects = await store.listProjects();

    assert.equal(projects.length, 1);
    assert.equal(projects[0]?.id, "search-client");
    assert.equal(projects[0]?.name, "Search Client");
    assert.equal(projects[0]?.runCount, 1);
    assert.equal(projects[0]?.latestRun?.status, "success");

    const detail = await store.getRunDetail("search-client", "run-001");
    assert.ok(detail);
    assert.equal(readRecord(detail.workflow)?.title, "Search Client");
    assert.equal(detail.run.artifacts.finalVideo, true);
    assert.equal(detail.run.artifacts.voice, true);
    assert.ok(detail.artifacts.some((file) => file.kind === "recording"));
    assert.ok(detail.artifacts.some((file) => file.kind === "voice_audio"));
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("ArtifactStore rejects unsafe artifact paths", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "api-artifacts-"));

  try {
    await writeArtifactRun(tempDir);
    const store = new ArtifactStore({ artifactsRoot: tempDir });

    await assert.rejects(
      () => store.readArtifactFile("search-client", "run-001", "../workflow.json"),
      /Unsafe artifact path/
    );
    await assert.rejects(
      () => store.getProject("../search-client"),
      /Unsafe project id/
    );
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("dashboard API serves projects, details, files, ranges, and static assets", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "api-server-"));
  const server = createDashboardServer({
    artifactsRoot: tempDir,
    publicDir: path.join(process.cwd(), "src", "dashboard")
  });

  try {
    await writeArtifactRun(tempDir);
    const url = await listen(server);

    const health = await fetchJson<{ status: string; uptimeSeconds: number }>(
      `${url}/api/health`
    );
    assert.equal(health.status, "ok");
    assert.equal(typeof health.uptimeSeconds, "number");

    const openapi = await fetchJson<{ openapi: string; paths: Record<string, unknown> }>(
      `${url}/api/openapi.json`
    );
    assert.equal(openapi.openapi, "3.1.0");
    assert.ok(openapi.paths["/workflow/run"]);

    const docsResponse = await fetch(`${url}/api/docs`);
    assert.equal(docsResponse.status, 200);
    assert.match(docsResponse.headers.get("content-type") ?? "", /text\/html/);
    assert.match(await docsResponse.text(), /Training Video Agent API/);

    const docsHeadResponse = await fetch(`${url}/api/docs`, {
      method: "HEAD"
    });
    assert.equal(docsHeadResponse.status, 200);
    assert.match(
      docsHeadResponse.headers.get("content-type") ?? "",
      /text\/html/
    );

    const projects = await fetchJson<{ projects: Array<{ id: string }> }>(
      `${url}/api/projects`
    );
    assert.equal(projects.projects[0]?.id, "search-client");

    const projectDeepLinkResponse = await fetch(
      `${url}/projects/search-client/video`
    );
    assert.equal(projectDeepLinkResponse.status, 200);
    assert.match(
      projectDeepLinkResponse.headers.get("content-type") ?? "",
      /text\/html/
    );
    assert.match(await projectDeepLinkResponse.text(), /AI Training Studio/);

    const detail = await fetchJson<{
      artifacts: Array<{ kind: string; relativePath: string; url: string }>;
    }>(`${url}/api/projects/search-client/runs/run-001`);
    const captions = detail.artifacts.find((file) => file.kind === "captions");
    assert.ok(captions);

    const captionResponse = await fetch(`${url}${captions.url}`);
    assert.equal(captionResponse.status, 200);
    assert.match(await captionResponse.text(), /Hello/);

    const rangeResponse = await fetch(`${url}${captions.url}`, {
      headers: { Range: "bytes=0-4" }
    });
    assert.equal(rangeResponse.status, 206);
    assert.equal(await rangeResponse.text(), "1\n00:");

    const indexResponse = await fetch(url);
    assert.equal(indexResponse.status, 200);
    assert.match(await indexResponse.text(), /AI Training Studio/);

    const invalidResponse = await fetch(`${url}/api/workflow/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{"
    });
    const invalidBody = await invalidResponse.json() as {
      error: string;
      requestId: string;
    };
    assert.equal(invalidResponse.status, 400);
    assert.equal(invalidBody.error, "bad_request");
    assert.ok(invalidBody.requestId);
  } finally {
    await close(server);
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("runApiSmokeTest checks health, docs, projects, and dashboard", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "api-smoke-"));

  try {
    await writeArtifactRun(tempDir);
    const result = await runApiSmokeTest({ artifactsRoot: tempDir });

    assert.equal(result.status, "pass");
    assert.deepEqual(
      result.checks.map((check) => `${check.name}:${check.status}`),
      [
        "health:pass",
        "openapi:pass",
        "docs:pass",
        "projects:pass",
        "dashboard:pass"
      ]
    );
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("POST /workflow/run delegates to the injected pipeline runner", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "api-pipeline-"));
  let receivedOptions: PipelineRunnerOptions | undefined;
  const server = createDashboardServer({
    artifactsRoot: tempDir,
    pipelineRunner: async (options) => {
      receivedOptions = options;
      return fakePipelineResult(tempDir);
    }
  });

  try {
    const url = await listen(server);
    const response = await fetch(`${url}/api/workflow/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workflowPath: "workflows/search-client/workflow.json",
        dryRun: true,
        configOverrides: {
          voice: false,
          video: false
        }
      })
    });
    const body = await response.json() as {
      workflowId: string;
      runId: string;
      report: { status: string };
    };

    assert.equal(response.status, 200);
    assert.equal(body.workflowId, "search-client");
    assert.equal(body.runId, "run-002");
    assert.equal(body.report.status, "dry-run");
    assert.equal(receivedOptions?.workflowPath, "workflows/search-client/workflow.json");
    assert.equal(receivedOptions?.dryRun, true);
    assert.equal(receivedOptions?.artifactsRoot, tempDir);
    assert.equal(receivedOptions?.configOverrides?.voice, false);
  } finally {
    await close(server);
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("transcript extraction API accepts DOCX and PDF uploads", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "api-transcripts-"));
  const server = createDashboardServer({
    artifactsRoot: tempDir,
    publicDir: path.join(process.cwd(), "src", "dashboard")
  });

  try {
    const url = await listen(server);
    const docxResponse = await fetch(
      `${url}/api/transcripts/extract?filename=training.docx`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        },
        body: bufferBlob(createDocxBuffer("Open the CRM.\nSearch the client."))
      }
    );
    const docx = await docxResponse.json() as {
      kind: string;
      text: string;
      lineCount: number;
    };

    assert.equal(docxResponse.status, 200);
    assert.equal(docx.kind, "docx");
    assert.match(docx.text, /Open the CRM/);
    assert.match(docx.text, /Search the client/);
    assert.equal(docx.lineCount, 2);

    const pdfResponse = await fetch(
      `${url}/api/transcripts/extract?filename=training.pdf`,
      {
        method: "POST",
        headers: { "Content-Type": "application/pdf" },
        body: bufferBlob(createPdfBuffer("Open the portal."))
      }
    );
    const pdf = await pdfResponse.json() as {
      kind: string;
      text: string;
    };

    assert.equal(pdfResponse.status, 200);
    assert.equal(pdf.kind, "pdf");
    assert.match(pdf.text, /Open the portal/);
  } finally {
    await close(server);
    await rm(tempDir, { recursive: true, force: true });
  }
});

async function writeArtifactRun(artifactsRoot: string): Promise<void> {
  const runDir = path.join(artifactsRoot, "search-client", "run-001");
  const voiceDir = path.join(runDir, "voice", "search-client");
  const recordingDir = path.join(runDir, "recording");
  await mkdir(voiceDir, { recursive: true });
  await mkdir(recordingDir, { recursive: true });

  await writeJson(path.join(runDir, "workflow.json"), {
    id: "search-client",
    title: "Search Client",
    application: "Demo CRM",
    environment: "training",
    dataPolicy: "synthetic_only",
    version: "0.1.0",
    steps: [
      {
        id: "open",
        narration: "Open the client profile.",
        risk: "safe",
        pauseBeforeMs: 0,
        pauseAfterMs: 0,
        action: { type: "wait", durationMs: 1 }
      }
    ]
  });
  await writeJson(path.join(runDir, "pipeline-report.json"), {
    workflowId: "search-client",
    runId: "run-001",
    artifactDir: runDir,
    status: "success",
    dryRun: false,
    resumed: false,
    startedAt: "2026-07-20T10:00:00.000Z",
    finishedAt: "2026-07-20T10:00:01.000Z",
    durationMs: 1000,
    stages: [
      {
        name: "execute",
        status: "success",
        durationMs: 1000,
        outputs: []
      }
    ]
  });
  await writeJson(path.join(runDir, "execution-report.json"), {
    workflowId: "search-client",
    workflowTitle: "Search Client",
    application: "Demo CRM",
    version: "0.1.0",
    status: "success",
    durationMs: 1000,
    steps: [
      {
        id: "open",
        actionType: "wait",
        status: "success",
        durationMs: 1000
      }
    ]
  });
  await writeJson(path.join(runDir, "timeline.json"), {
    workflowId: "search-client",
    workflowTitle: "Search Client",
    application: "Demo CRM",
    version: "0.1.0",
    transition: "fade",
    totalDurationMs: 1000,
    steps: [
      {
        stepId: "open",
        caption: "Hello",
        startMs: 0,
        endMs: 1000,
        clipPath: path.join(runDir, "clip001.mp4")
      }
    ]
  });
  await writeJson(path.join(voiceDir, "manifest.json"), {
    workflowId: "search-client",
    status: "success",
    provider: "mock",
    voice: "mock",
    steps: [
      {
        stepId: "open",
        narration: "Hello",
        status: "generated",
        durationMs: 1000
      }
    ]
  });
  await writeFile(
    path.join(runDir, "captions.srt"),
    "1\n00:00:00,000 --> 00:00:01,000\nHello\n",
    "utf8"
  );
  await writeFile(path.join(runDir, "training.mp4"), "video", "utf8");
  await writeFile(path.join(runDir, "clip001.mp4"), "clip", "utf8");
  await writeFile(path.join(voiceDir, "step-001.wav"), "audio", "utf8");
  await writeFile(path.join(recordingDir, "screen.webm"), "recording", "utf8");
}

async function writeJson(filePath: string, data: unknown): Promise<void> {
  await writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function createDocxBuffer(text: string): Buffer {
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${text
    .split(/\r?\n/)
    .map((line) => `<w:p><w:r><w:t>${escapeXml(line)}</w:t></w:r></w:p>`)
    .join("")}</w:body></w:document>`;

  return createZipBuffer("word/document.xml", Buffer.from(documentXml, "utf8"));
}

function bufferBlob(buffer: Buffer): Blob {
  return new Blob([new Uint8Array(buffer)]);
}

function createZipBuffer(filename: string, content: Buffer): Buffer {
  const filenameBuffer = Buffer.from(filename, "utf8");
  const localHeader = Buffer.alloc(30);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4);
  localHeader.writeUInt16LE(0, 6);
  localHeader.writeUInt16LE(0, 8);
  localHeader.writeUInt32LE(0, 10);
  localHeader.writeUInt32LE(0, 14);
  localHeader.writeUInt32LE(content.length, 18);
  localHeader.writeUInt32LE(content.length, 22);
  localHeader.writeUInt16LE(filenameBuffer.length, 26);
  localHeader.writeUInt16LE(0, 28);

  const centralDirectoryOffset =
    localHeader.length + filenameBuffer.length + content.length;
  const centralDirectory = Buffer.alloc(46);
  centralDirectory.writeUInt32LE(0x02014b50, 0);
  centralDirectory.writeUInt16LE(20, 4);
  centralDirectory.writeUInt16LE(20, 6);
  centralDirectory.writeUInt16LE(0, 8);
  centralDirectory.writeUInt16LE(0, 10);
  centralDirectory.writeUInt32LE(0, 12);
  centralDirectory.writeUInt32LE(0, 16);
  centralDirectory.writeUInt32LE(content.length, 20);
  centralDirectory.writeUInt32LE(content.length, 24);
  centralDirectory.writeUInt16LE(filenameBuffer.length, 28);
  centralDirectory.writeUInt16LE(0, 30);
  centralDirectory.writeUInt16LE(0, 32);
  centralDirectory.writeUInt16LE(0, 34);
  centralDirectory.writeUInt16LE(0, 36);
  centralDirectory.writeUInt32LE(0, 38);
  centralDirectory.writeUInt32LE(0, 42);

  const endOfCentralDirectory = Buffer.alloc(22);
  endOfCentralDirectory.writeUInt32LE(0x06054b50, 0);
  endOfCentralDirectory.writeUInt16LE(0, 4);
  endOfCentralDirectory.writeUInt16LE(0, 6);
  endOfCentralDirectory.writeUInt16LE(1, 8);
  endOfCentralDirectory.writeUInt16LE(1, 10);
  endOfCentralDirectory.writeUInt32LE(
    centralDirectory.length + filenameBuffer.length,
    12
  );
  endOfCentralDirectory.writeUInt32LE(centralDirectoryOffset, 16);
  endOfCentralDirectory.writeUInt16LE(0, 20);

  return Buffer.concat([
    localHeader,
    filenameBuffer,
    content,
    centralDirectory,
    filenameBuffer,
    endOfCentralDirectory
  ]);
}

function createPdfBuffer(text: string): Buffer {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Length ${text.length + 12} >>\nstream\nBT (${escapePdfLiteral(text)}) Tj ET\nendstream\nendobj\n%%EOF\n`,
    "latin1"
  );
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapePdfLiteral(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });

  const address = server.address() as AddressInfo;
  return `http://127.0.0.1:${address.port}`;
}

async function close(server: Server): Promise<void> {
  if (!server.listening) {
    return;
  }

  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  assert.equal(response.status, 200);
  return response.json() as Promise<T>;
}

function fakePipelineResult(artifactsRoot: string): PipelineRunResult {
  const runDir = path.join(artifactsRoot, "search-client", "run-002");
  return {
    workflowId: "search-client",
    runId: "run-002",
    artifactRun: {
      workflowId: "search-client",
      runId: "run-002",
      projectDir: path.dirname(runDir),
      runDir,
      resumed: false,
      paths: {
        workflowPath: path.join(runDir, "workflow.json"),
        plannerReviewPath: path.join(runDir, "workflow.generated.review.json"),
        plannerDiffPath: path.join(runDir, "workflow.generated.diff"),
        locatorCandidatesPath: path.join(runDir, "locator-candidates.json"),
        executionReportPath: path.join(runDir, "execution-report.json"),
        recordingDir: path.join(runDir, "recording"),
        voiceRootDir: path.join(runDir, "voice"),
        voiceManifestPath: path.join(runDir, "voice", "search-client", "manifest.json"),
        videoOutputDir: runDir,
        timelinePath: path.join(runDir, "timeline.json"),
        captionsPath: path.join(runDir, "captions.srt"),
        trainingVideoPath: path.join(runDir, "training.mp4"),
        pipelineReportPath: path.join(runDir, "pipeline-report.json")
      }
    },
    report: {
      workflowId: "search-client",
      runId: "run-002",
      artifactDir: runDir,
      status: "dry-run",
      dryRun: true,
      resumed: false,
      config: {
        planner: false,
        discovery: false,
        execute: true,
        voice: false,
        video: false,
        cache: true,
        resume: true,
        voiceProvider: "mock",
        allowSensitive: false,
        continueOnError: false
      },
      startedAt: "2026-07-20T10:00:00.000Z",
      finishedAt: "2026-07-20T10:00:00.000Z",
      durationMs: 0,
      stages: []
    }
  };
}

function readRecord(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return undefined;
}
