import { createReadStream } from "node:fs";
import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import http, {
  type IncomingMessage,
  type Server,
  type ServerResponse
} from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { validateRuntimeConfiguration } from "../config";
import { createTimer, nullLogger, type Logger } from "../logging";
import { runPipeline, PipelineExecutionError } from "../pipeline";
import { ArtifactStore, getMimeType } from "./artifact-store";
import { buildOpenApiDocument, renderApiDocsHtml } from "./openapi";
import { extractTranscriptText } from "./transcript-extractor";
import type {
  ApiRequestContext,
  DashboardServerHandle,
  DashboardServerOptions,
  ListenDashboardServerOptions,
  RunWorkflowApiRequest
} from "./types";

const DEFAULT_DASHBOARD_PORT = 5174;
const DEFAULT_HOST = "127.0.0.1";
const MAX_JSON_BODY_BYTES = 1024 * 1024;
const MAX_TRANSCRIPT_UPLOAD_BYTES = 20 * 1024 * 1024;

interface ServerRuntimeOptions {
  store: ArtifactStore;
  publicDir: string;
  workflowPath?: string;
  sourcePath?: string;
  configPath?: string;
  artifactsRoot?: string;
  pipelineRunner: NonNullable<DashboardServerOptions["pipelineRunner"]>;
  logger: Logger;
}

export function createDashboardServer(
  options: DashboardServerOptions = {}
): Server {
  const store = new ArtifactStore({
    artifactsRoot: options.artifactsRoot
  });
  const publicDir =
    options.publicDir ?? path.join(process.cwd(), "src", "dashboard");
  const pipelineRunner = options.pipelineRunner ?? runPipeline;
  const logger = options.logger ?? nullLogger;

  return http.createServer((request, response) => {
    void handleRequest(request, response, {
      store,
      publicDir,
      workflowPath: options.workflowPath,
      sourcePath: options.sourcePath,
      configPath: options.configPath,
      artifactsRoot: options.artifactsRoot,
      pipelineRunner,
      logger
    });
  });
}

export async function listenDashboardServer(
  options: ListenDashboardServerOptions = {}
): Promise<DashboardServerHandle> {
  const host = options.host ?? DEFAULT_HOST;
  const port = options.port ?? DEFAULT_DASHBOARD_PORT;
  const server = createDashboardServer(options);

  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => {
      server.off("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve();
    };

    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, host);
  });

  const address = server.address() as AddressInfo | string | null;
  const actualPort =
    typeof address === "object" && address ? address.port : port;

  return {
    server,
    url: `http://${host}:${actualPort}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }

          resolve();
        });
      })
  };
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  options: ServerRuntimeOptions
): Promise<void> {
  const method = request.method ?? "GET";
  const url = new URL(request.url ?? "/", "http://localhost");
  const requestId = randomUUID();
  const timer = createTimer();
  const context: ApiRequestContext = {
    request,
    requestId,
    method,
    pathname: url.pathname,
    searchParams: url.searchParams
  };

  response.once("finish", () => {
    options.logger.info({
      event: "api.request.completed",
      requestId,
      method,
      path: url.pathname,
      statusCode: response.statusCode,
      durationMs: timer.elapsedMs()
    });
  });

  try {
    if (method === "OPTIONS") {
      sendNoContent(response, 204);
      return;
    }

    if (isApiPath(url.pathname)) {
      await routeApi(context, response, options);
      return;
    }

    await serveStaticFile(context, response, options.publicDir);
  } catch (error) {
    if (response.headersSent) {
      response.destroy(error instanceof Error ? error : undefined);
      return;
    }

    const apiError = toApiError(error);
    options.logger.error({
      event: "api.request.failed",
      requestId,
      method,
      path: url.pathname,
      statusCode: apiError.statusCode,
      error
    });
    sendError(response, apiError.statusCode, apiError.code, apiError.message, {
      requestId,
      hint: apiError.hint
    });
  }
}

async function routeApi(
  context: ApiRequestContext,
  response: ServerResponse,
  options: ServerRuntimeOptions
): Promise<void> {
  const segments = apiSegments(context.pathname);

  if (context.method === "GET" && segments.length === 0) {
    sendJson(response, 200, {
      name: "Training Video Agent API",
      docs: "/api/docs",
      openapi: "/api/openapi.json"
    });
    return;
  }

  if (context.method === "GET" && segments.length === 1 && segments[0] === "health") {
    sendJson(response, 200, {
      status: "ok",
      artifactsRoot: options.store.artifactsRoot,
      uptimeSeconds: Math.round(process.uptime())
    });
    return;
  }

  if (
    (context.method === "GET" || context.method === "HEAD") &&
    segments.length === 1 &&
    segments[0] === "docs"
  ) {
    sendHtml(response, 200, renderApiDocsHtml(), context.method);
    return;
  }

  if (
    context.method === "GET" &&
    segments.length === 1 &&
    segments[0] === "openapi.json"
  ) {
    const host = context.request.headers.host ?? "127.0.0.1:5174";
    sendJson(response, 200, buildOpenApiDocument({
      serverUrl: `http://${host}/api`
    }));
    return;
  }

  if (
    context.method === "GET" &&
    segments.length === 2 &&
    segments[0] === "config" &&
    segments[1] === "validate"
  ) {
    const report = await validateRuntimeConfiguration({
      configPath: context.searchParams.get("configPath") ?? options.configPath,
      workflowPath: context.searchParams.get("workflowPath") ?? options.workflowPath,
      sourcePath: context.searchParams.get("sourcePath") ?? options.sourcePath,
      artifactsRoot:
        context.searchParams.get("artifactsRoot") ?? options.artifactsRoot
    });
    sendJson(response, 200, report);
    return;
  }

  if (context.method === "GET" && segments.length === 1 && segments[0] === "projects") {
    sendJson(response, 200, {
      projects: await options.store.listProjects()
    });
    return;
  }

  if (
    context.method === "GET" &&
    segments.length === 2 &&
    segments[0] === "projects"
  ) {
    const project = await options.store.getProject(segments[1]);
    sendMaybeJson(response, project, { project });
    return;
  }

  if (
    context.method === "GET" &&
    segments.length === 3 &&
    segments[0] === "projects" &&
    segments[2] === "runs"
  ) {
    sendJson(response, 200, {
      runs: await options.store.listRuns(segments[1])
    });
    return;
  }

  if (
    context.method === "GET" &&
    segments.length === 5 &&
    segments[0] === "projects" &&
    segments[2] === "runs" &&
    segments[4] === "artifacts"
  ) {
    const run = await options.store.getRunSummary(segments[1], segments[3]);
    if (!run) {
      sendNotFound(response, "Run not found.");
      return;
    }

    sendJson(response, 200, {
      artifacts: await options.store.listArtifactFiles(segments[1], segments[3])
    });
    return;
  }

  if (
    (context.method === "GET" || context.method === "HEAD") &&
    segments.length >= 6 &&
    segments[0] === "projects" &&
    segments[2] === "runs" &&
    segments[4] === "files"
  ) {
    const relativePath = segments.slice(5).join("/");
    const artifact = await options.store.readArtifactFile(
      segments[1],
      segments[3],
      relativePath
    );

    if (!artifact) {
      sendNotFound(response, "Artifact file not found.");
      return;
    }

    await serveFile(context.request, response, artifact.absolutePath, {
      mimeType: artifact.file.mimeType,
      method: context.method
    });
    return;
  }

  if (
    context.method === "GET" &&
    segments.length === 4 &&
    segments[0] === "projects" &&
    segments[2] === "runs"
  ) {
    const detail = await options.store.getRunDetail(segments[1], segments[3]);
    sendMaybeJson(response, detail, detail);
    return;
  }

  if (
    context.method === "POST" &&
    segments.length === 2 &&
    segments[0] === "workflow" &&
    segments[1] === "run"
  ) {
    await handleWorkflowRun(context, response, options);
    return;
  }

  if (
    context.method === "POST" &&
    segments.length === 2 &&
    segments[0] === "transcripts" &&
    segments[1] === "extract"
  ) {
    await handleTranscriptExtract(context, response);
    return;
  }

  sendNotFound(response, "API route not found.");
}

async function handleTranscriptExtract(
  context: ApiRequestContext,
  response: ServerResponse
): Promise<void> {
  const filename =
    context.searchParams.get("filename") ??
    context.request.headers["x-filename"]?.toString() ??
    "transcript.txt";
  const data = await readBinaryBody(
    context.request,
    MAX_TRANSCRIPT_UPLOAD_BYTES,
    "Transcript file is too large."
  );
  const result = extractTranscriptText({
    filename,
    mimeType: context.request.headers["content-type"],
    data
  });

  sendJson(response, 200, result);
}

async function handleWorkflowRun(
  context: ApiRequestContext,
  response: ServerResponse,
  options: ServerRuntimeOptions
): Promise<void> {
  const body = await readJsonBody(context.request);
  const request = parseRunWorkflowRequest(body);

  try {
    const result = await options.pipelineRunner({
      workflowPath: request.workflowPath ?? options.workflowPath,
      sourcePath: request.sourcePath ?? options.sourcePath,
      configPath: request.configPath ?? options.configPath,
      artifactsRoot: request.artifactsRoot ?? options.artifactsRoot,
      runId: request.runId,
      dryRun: request.dryRun,
      headed: request.headed,
      storageStatePath: request.storageStatePath,
      plannerModel: request.plannerModel,
      discoveryModel: request.discoveryModel,
      voiceModel: request.voiceModel,
      voice: request.voice,
      ffmpegBinary: request.ffmpegBinary,
      logger: options.logger,
      configOverrides: request.configOverrides
    });

    sendJson(response, 200, {
      workflowId: result.workflowId,
      runId: result.runId,
      artifactDir: result.artifactRun.runDir,
      report: result.report
    });
  } catch (error) {
    if (error instanceof PipelineExecutionError) {
      sendJson(response, 500, {
        error: "pipeline_failed",
        message: error.message,
        requestId: context.requestId,
        hint: "Open the returned artifact directory and inspect pipeline-report.json for the failed stage.",
        workflowId: error.artifactRun.workflowId,
        runId: error.artifactRun.runId,
        artifactDir: error.artifactRun.runDir,
        report: error.report
      });
      return;
    }

    throw error;
  }
}

async function serveStaticFile(
  context: ApiRequestContext,
  response: ServerResponse,
  publicDir: string
): Promise<void> {
  if (context.method !== "GET" && context.method !== "HEAD") {
    sendJson(response, 405, {
      error: "method_not_allowed",
      message: "Only GET and HEAD are supported for dashboard assets."
    });
    return;
  }

  const requestedPath =
    context.pathname === "/"
      ? "index.html"
      : decodeURIComponent(context.pathname.replace(/^\/+/, ""));
  const candidatePath = resolveInside(publicDir, requestedPath);
  const filePath = await fileExists(candidatePath)
    ? candidatePath
    : path.join(publicDir, "index.html");

  if (!(await fileExists(filePath))) {
    sendNotFound(response, "Dashboard asset not found.");
    return;
  }

  await serveFile(context.request, response, filePath, {
    mimeType: getMimeType(filePath),
    method: context.method
  });
}

async function serveFile(
  request: IncomingMessage,
  response: ServerResponse,
  filePath: string,
  options: {
    mimeType: string;
    method: string;
  }
): Promise<void> {
  const stats = await stat(filePath);
  const rangeHeader = request.headers.range;
  const commonHeaders = {
    "Accept-Ranges": "bytes",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-cache",
    "Content-Type": options.mimeType
  };

  if (rangeHeader) {
    const range = parseRangeHeader(rangeHeader, stats.size);

    if (!range) {
      response.writeHead(416, {
        ...commonHeaders,
        "Content-Range": `bytes */${stats.size}`
      });
      response.end();
      return;
    }

    response.writeHead(206, {
      ...commonHeaders,
      "Content-Length": range.end - range.start + 1,
      "Content-Range": `bytes ${range.start}-${range.end}/${stats.size}`
    });

    if (options.method === "HEAD") {
      response.end();
      return;
    }

    createReadStream(filePath, {
      start: range.start,
      end: range.end
    }).pipe(response);
    return;
  }

  response.writeHead(200, {
    ...commonHeaders,
    "Content-Length": stats.size
  });

  if (options.method === "HEAD") {
    response.end();
    return;
  }

  createReadStream(filePath).pipe(response);
}

function sendMaybeJson(
  response: ServerResponse,
  foundValue: unknown,
  body: unknown
): void {
  if (!foundValue) {
    sendNotFound(response, "Resource not found.");
    return;
  }

  sendJson(response, 200, body);
}

function sendJson(
  response: ServerResponse,
  statusCode: number,
  body: unknown
): void {
  response.writeHead(statusCode, {
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-cache",
    "Content-Type": "application/json; charset=utf-8"
  });
  response.end(`${JSON.stringify(body, null, 2)}\n`);
}

function sendHtml(
  response: ServerResponse,
  statusCode: number,
  html: string,
  method = "GET"
): void {
  const body = Buffer.from(html, "utf8");
  response.writeHead(statusCode, {
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-cache",
    "Content-Length": body.byteLength,
    "Content-Type": "text/html; charset=utf-8"
  });
  response.end(method === "HEAD" ? undefined : body);
}

function sendError(
  response: ServerResponse,
  statusCode: number,
  code: string,
  message: string,
  options: {
    requestId: string;
    hint?: string;
  }
): void {
  sendJson(response, statusCode, {
    error: code,
    message,
    requestId: options.requestId,
    ...(options.hint ? { hint: options.hint } : {})
  });
}

function sendNoContent(response: ServerResponse, statusCode: number): void {
  response.writeHead(statusCode, {
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Origin": "*"
  });
  response.end();
}

function sendNotFound(response: ServerResponse, message: string): void {
  sendJson(response, 404, {
    error: "not_found",
    message
  });
}

function isApiPath(pathname: string): boolean {
  const firstSegment = pathname.split("/").filter(Boolean)[0];
  return [
    "api",
    "config",
    "docs",
    "health",
    "openapi.json",
    "runs",
    "artifacts",
    "workflow"
  ].includes(firstSegment ?? "");
}

function apiSegments(pathname: string): string[] {
  const segments = pathname
    .split("/")
    .filter(Boolean)
    .map((segment) => decodeURIComponent(segment));

  return segments[0] === "api" ? segments.slice(1) : segments;
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;

    if (size > MAX_JSON_BODY_BYTES) {
      throw new ApiError(
        413,
        "request_too_large",
        "Request body is too large.",
        "Send only the pipeline options needed for this run."
      );
    }

    chunks.push(buffer);
  }

  if (chunks.length === 0) {
    return {};
  }

  const raw = Buffer.concat(chunks).toString("utf8").trim();

  try {
    return raw ? JSON.parse(raw) : {};
  } catch (error) {
    throw new ApiError(
      400,
      "bad_request",
      `Request body is not valid JSON: ${errorToMessage(error)}`,
      "Send a JSON object with Content-Type: application/json."
    );
  }
}

async function readBinaryBody(
  request: IncomingMessage,
  maxBytes: number,
  tooLargeMessage: string
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;

    if (size > maxBytes) {
      throw new ApiError(
        413,
        "request_too_large",
        tooLargeMessage,
        "Use a smaller transcript file or extract the text first."
      );
    }

    chunks.push(buffer);
  }

  if (!chunks.length) {
    throw new ApiError(
      400,
      "bad_request",
      "Transcript upload body is empty.",
      "Upload a .txt, .md, .srt, .vtt, .docx, or .pdf transcript file."
    );
  }

  return Buffer.concat(chunks);
}

function parseRunWorkflowRequest(input: unknown): RunWorkflowApiRequest {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ApiError(
      400,
      "bad_request",
      "Request body must be a JSON object."
    );
  }

  const body = input as Record<string, unknown>;
  return {
    workflowPath: optionalString(body, "workflowPath"),
    sourcePath: optionalString(body, "sourcePath"),
    configPath: optionalString(body, "configPath"),
    artifactsRoot: optionalString(body, "artifactsRoot"),
    runId: optionalString(body, "runId"),
    dryRun: optionalBoolean(body, "dryRun"),
    headed: optionalBoolean(body, "headed"),
    storageStatePath: optionalString(body, "storageStatePath"),
    plannerModel: optionalString(body, "plannerModel"),
    discoveryModel: optionalString(body, "discoveryModel"),
    voiceModel: optionalString(body, "voiceModel"),
    voice: optionalString(body, "voice"),
    ffmpegBinary: optionalString(body, "ffmpegBinary"),
    configOverrides: optionalObject(body, "configOverrides") as
      | RunWorkflowApiRequest["configOverrides"]
      | undefined
  };
}

function optionalString(
  body: Record<string, unknown>,
  key: string
): string | undefined {
  const value = body[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new ApiError(400, "bad_request", `${key} must be a string.`);
  }

  return value;
}

function optionalBoolean(
  body: Record<string, unknown>,
  key: string
): boolean | undefined {
  const value = body[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "boolean") {
    throw new ApiError(400, "bad_request", `${key} must be a boolean.`);
  }

  return value;
}

function optionalObject(
  body: Record<string, unknown>,
  key: string
): Record<string, unknown> | undefined {
  const value = body[key];
  if (value === undefined) {
    return undefined;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ApiError(400, "bad_request", `${key} must be an object.`);
  }

  return value as Record<string, unknown>;
}

function parseRangeHeader(
  value: string,
  size: number
): { start: number; end: number } | undefined {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);

  if (!match) {
    return undefined;
  }

  const [, startValue, endValue] = match;
  const suffixRange = !startValue && Boolean(endValue);
  const suffixLength = suffixRange ? Number(endValue) : undefined;
  const start =
    suffixRange && suffixLength !== undefined
      ? Math.max(size - suffixLength, 0)
      : startValue
        ? Number(startValue)
        : 0;
  const end =
    suffixRange || !endValue
      ? size - 1
      : Number(endValue);

  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    (suffixLength !== undefined &&
      (!Number.isInteger(suffixLength) || suffixLength <= 0)) ||
    size <= 0 ||
    start < 0 ||
    end < start ||
    end >= size
  ) {
    return undefined;
  }

  return { start, end };
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    const stats = await stat(filePath);
    return stats.isFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }

    throw error;
  }
}

function resolveInside(rootDir: string, requestedPath: string): string {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedPath = path.resolve(resolvedRoot, requestedPath);

  if (
    resolvedPath !== resolvedRoot &&
    !resolvedPath.startsWith(`${resolvedRoot}${path.sep}`)
  ) {
    throw new Error(`Unsafe static asset path: ${requestedPath}`);
  }

  return resolvedPath;
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly hint?: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  const message = errorToMessage(error);

  if (message.startsWith("Unsafe ")) {
    return new ApiError(
      400,
      "bad_request",
      message,
      "Use project ids, run ids, and artifact paths returned by the API."
    );
  }

  return new ApiError(
    500,
    "internal_error",
    message,
    "Check the structured server logs for the matching requestId."
  );
}
