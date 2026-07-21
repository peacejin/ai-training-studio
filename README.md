# Training Video Agent

Milestone 1 turns an approved `workflow.json` into a recorded browser demonstration with Playwright. Milestone 2 adds an AI planner that converts a markdown transcript into a generated workflow draft. Milestone 4 compiles validated workflows into executable instructions and writes an execution report for every browser run. Milestone 5 generates one narration audio file per workflow step. Milestone 6 composes recordings, narration, and captions into a training video timeline. Milestone 6.5 adds a single-command pipeline runner and reproducible artifact runs. Milestone 7 adds a lightweight REST API and read-only artifact dashboard. Milestone 8 adds platform polish for diagnostics, logs, API docs, Docker, and CI. Milestone 9 turns the dashboard into AI Training Studio, a product-oriented training-content workspace for operations managers.

This version intentionally does not include a database, authentication, or cloud deployment.

## What It Does

- Validates workflow files with Zod.
- Supports `goto`, `click`, `fill`, `wait`, and `assertVisible` actions.
- Blocks any step marked `risk: "high"` before launching a browser.
- Runs Playwright at `1440x900` and saves videos under `outputs/recordings`.
- Reuses authenticated state from `playwright/.auth/user.json` when that file exists.
- Includes a dry-run mode that validates and prints the workflow without clicking.
- Includes a local demo CRM page using fake training data only.
- Converts markdown transcripts into `workflow.generated.json` with OpenAI structured outputs.
- Writes `workflow.generated.review.json` for `needs_review` and voice-planning metadata.
- Writes `workflow.generated.diff` comparing the generated workflow to the existing `workflow.json`.
- Routes every locator-based browser action through a locator resolver boundary.
- Uses Stagehand `observe()` for locator discovery when existing locators fail inspection.
- Compiles `workflow.json` into typed executable instructions before browser execution.
- Writes an execution report for each non-dry-run workflow attempt.
- Generates step-level narration audio through a replaceable voice provider.
- Builds a video timeline, captions, step clips, and final training video through an FFmpeg composer.
- Orchestrates planning, discovery, execution, voice, and video with `pnpm workflow:run`.
- Serves project/run artifacts through a lightweight REST API.
- Displays workflow artifacts through a product-oriented training studio.
- Preserves raw workflow JSON, execution reports, timeline JSON, logs, diagnostics, and artifact files under `/developer`.
- Validates local configuration with a setup report.
- Emits structured JSON logs from the dashboard/API and pipeline runner.
- Publishes OpenAPI JSON and local API docs.
- Includes Docker, Docker Compose, and GitHub Actions CI scaffolding.

## Setup

```bash
pnpm install
pnpm exec playwright install chromium
```

For AI planning, set an OpenAI API key:

```bash
cp .env.example .env
```

The planner defaults to `gpt-5.6`. Override it with `OPENAI_MODEL` or `--model`.

The OpenAI voice provider uses the same `OPENAI_API_KEY`. It defaults to `gpt-4o-mini-tts`; override it with `OPENAI_TTS_MODEL` or `--model`.

The project installs local FFmpeg and FFprobe binaries through `ffmpeg-static` and `ffprobe-static`. Override them with `FFMPEG_PATH`, `FFPROBE_PATH`, or `--ffmpeg-binary` when you want to use a system install.

Non-WAV audio duration is measured with FFprobe. The mock provider writes WAV files and does not require FFprobe.

Use `pnpm workflow:video --dry-run` to validate artifacts and print FFmpeg commands without rendering.

## Commands

```bash
pnpm test
pnpm workflow:plan workflows/search-client/source.md
pnpm workflow:discover workflows/search-client/workflow.json
pnpm workflow:voice workflows/search-client/workflow.json --provider mock
pnpm workflow:video --dry-run
pnpm workflow:run
pnpm workflow:dashboard
pnpm workflow:doctor
pnpm api:smoke
pnpm run workflow:dry-run
pnpm run workflow:demo
```

`pnpm workflow:plan workflows/search-client/source.md` reads a markdown transcript and writes:

```text
workflows/search-client/workflow.generated.json
workflows/search-client/workflow.generated.review.json
workflows/search-client/workflow.generated.diff
```

The generated workflow is validated against the existing Zod workflow schema. The planner does not execute the browser automatically.

## Locator Resolution

Milestone 2.5 inserts a resolver between `workflow.json` and Playwright:

```text
workflow.json
-> Locator Resolver
-> Playwright
```

The executor no longer reads action locators directly for `click`, `fill`, or `assertVisible`. It calls `resolveLocator(page, step)` through a `LocatorResolver`. The default resolver only maps the existing workflow locator into a Playwright locator, but it also exposes a `resolveAfterFailure` hook for a future Stagehand-backed resolver.

This keeps Stagehand out of Playwright execution. Later, a resolver can handle a missing locator, ask Stagehand for candidates, require human approval, and save a corrected locator for future runs.

## Locator Discovery

Milestone 3 adds read-only AI locator discovery:

```text
workflow.json
-> Locator Resolver probe
-> Stagehand observe on failure
-> locator-candidates.json
-> human approval
```

Run it with:

```bash
pnpm workflow:discover workflows/search-client/workflow.json
```

The command writes:

```text
workflows/search-client/locator-candidates.json
```

Discovery does not click, fill, upload, submit, approve, sign, trade, transfer, delete, or modify `workflow.json`. It only navigates explicit `goto` steps, waits for existing locators to be visible, and asks Stagehand for locator candidates when the existing locator cannot be found. Each candidate is a suggestion requiring human approval before it is copied into `workflow.json`.

## Workflow Compiler

Milestone 4 inserts a compiler between validated workflow JSON and the Playwright executor:

```text
workflow.json
-> Workflow Compiler
-> Executable Instructions
-> Executor
```

The executor no longer interprets raw workflow actions directly. It receives executable instruction objects such as `ClickInstruction`, `FillInstruction`, `WaitInstruction`, and `AssertVisibleInstruction`. This keeps the execution loop small as new actions are added later.

Locator-based instructions still use the locator resolver boundary. Playwright does not know whether a locator came from the original workflow, a static resolver, or a future human-approved discovery path.

## Execution Reports

Every real browser run writes a JSON report under `outputs/reports` by default. Reports include workflow metadata, start and finish timestamps, total duration, video path, and per-step success or failure details.

Example shape:

```json
{
  "workflowId": "search-client",
  "workflowTitle": "Search Client",
  "status": "failed",
  "durationSeconds": 12.4,
  "steps": [
    {
      "id": "open-client",
      "actionType": "click",
      "status": "failed",
      "reason": "Locator not found"
    }
  ]
}
```

Use `--report-dir` to choose the report folder or `--report-path` to write to an exact file:

```bash
pnpm run workflow -- --workflow workflows/search-client/workflow.json --report-dir outputs/reports
pnpm run workflow -- --workflow workflows/search-client/workflow.json --report-path outputs/reports/latest.json
```

## Step-Level Voice

Milestone 5 keeps narration separate from browser execution:

```text
workflow.json
-> narration from workflow steps
-> VoiceProvider
-> per-step audio files
-> manifest.json
```

The voice module does not depend on Playwright, Stagehand, browser pages, execution reports, or video composition. It uses the `narration` field already present on each validated workflow step and does not rewrite narration text.

Generate mock audio first:

```bash
pnpm workflow:voice workflows/search-client/workflow.json --provider mock
```

Expected output:

```text
outputs/voice/search-client/
├── step-001.wav
├── step-002.wav
├── step-003.wav
└── manifest.json
```

The mock provider creates small deterministic WAV files for local testing. The OpenAI provider creates MP3 files by default:

```bash
pnpm workflow:voice workflows/search-client/workflow.json --provider openai --voice alloy
```

Useful voice flags:

```bash
--provider mock
--provider openai
--voice alloy
--output-dir outputs/voice
--force
--step open-cases-tab
--dry-run
--continue-on-error
--allow-sensitive
--model gpt-4o-mini-tts
--speaking-rate 1
--instructions "Speak clearly and calmly."
```

Dry-run validates the workflow, lists each narration step, shows intended output paths, marks cached versus pending steps, and writes no audio or manifest.

Audio is cached by narration text, provider, model, voice, audio format, speaking rate, and instructions. If those values match the manifest and the audio file still exists, the step is marked `cached` and is not regenerated. Use `--force` to regenerate; with `--step <step-id>`, force applies only to that selected step.

The manifest includes workflow metadata, provider, model, voice, generation time, total duration, and an ordered record for every step. Step records include narration text, audio path, duration, text hash, cache key, status, and any failure reason.

Narration is scanned for email addresses, SSNs, phone numbers, account-like identifiers, and long numeric identifiers. If flagged narration would be sent to an external provider, generation is blocked unless `--allow-sensitive` is provided. API keys are read from environment variables only and are never written to manifests.

## Video Composition

Milestone 6 composes training videos from a timeline artifact:

```text
workflow.json
execution report
voice manifest
-> timeline.json
-> VideoComposer
-> clip001.mp4
-> clip002.mp4
-> training.mp4
```

The video composer reads `timeline.json` rather than workflow, browser, or voice internals. Each timeline step includes the step ID, narration, audio path, audio duration, browser recording path and source offsets, transition metadata, caption text, final start time, final end time, and clip path.

Run a dry-run first:

```bash
pnpm workflow:video --dry-run
```

By default, this uses `workflows/search-client/workflow.json`, the latest matching execution report under `outputs/reports`, and `outputs/voice/<workflow-id>/manifest.json`.

Render the video:

```bash
pnpm workflow:video workflows/search-client/workflow.json
```

Expected output:

```text
outputs/video/
├── timeline.json
├── captions.srt
├── clips.txt
├── clip001.mp4
├── clip002.mp4
└── training.mp4
```

Useful video flags:

```bash
--workflow workflows/search-client/workflow.json
--execution-report outputs/reports/search-client-20260720T233500Z.json
--voice-manifest outputs/voice/search-client/manifest.json
--output-dir outputs/video
--transition fade
--dry-run
--force
--ffmpeg-binary ffmpeg
```

Resume behavior is clip-based. If `clip008.mp4` already exists and `--force` is not set, the composer skips it and renders missing clips such as `clip009.mp4` onward, then refreshes the final `training.mp4` when needed.

Captions are generated automatically as `captions.srt` from the timeline captions and final step timings.

## Pipeline Runner

Milestone 6.5 adds a single command:

```bash
pnpm workflow:run
```

The pipeline composes the existing modules:

```text
source.md
-> planner
-> compileWorkflow()
-> locator discovery
-> Playwright execution and recording
-> step-level voice
-> timeline and captions
-> training video
```

The default `pipeline.json` is local-demo friendly:

```json
{
  "planner": false,
  "discovery": false,
  "execute": true,
  "voice": true,
  "video": true,
  "cache": true,
  "resume": true
}
```

Enable AI planning and locator discovery when credentials and target browser access are ready:

```json
{
  "planner": true,
  "discovery": true,
  "execute": true,
  "voice": true,
  "video": true,
  "cache": true,
  "resume": true
}
```

Useful pipeline flags:

```bash
--workflow workflows/search-client/workflow.json
--source workflows/search-client/source.md
--config pipeline.json
--artifacts-dir artifacts
--run-id run-001
--dry-run
--headed
--plan
--discover
--no-plan
--no-discover
--no-execute
--no-voice
--no-video
--no-cache
--no-resume
--voice-provider mock
--voice-provider openai
--planner-model gpt-5.6
--discovery-model openai/gpt-5
--voice-model gpt-4o-mini-tts
```

## Artifacts

Pipeline runs are stored under `artifacts/<workflow-id>/<run-id>` instead of scattered `outputs` folders:

```text
artifacts/search-client/run-001/
├── workflow.json
├── execution-report.json
├── pipeline-report.json
├── locator-candidates.json
├── timeline.json
├── captions.srt
├── clips.txt
├── clip001.mp4
├── clip002.mp4
├── training.mp4
├── recording/
└── voice/
```

Each run is reproducible because it contains the workflow copy, report, recording, voice manifest/audio, timeline, captions, clips, and final video used for that run. If a run fails and `resume` is enabled, the next `workflow:run` resumes the latest incomplete run. Successful runs are left untouched and the next run becomes `run-002`, `run-003`, and so on.

## Dashboard and REST API

Milestone 9 makes the root dashboard a product workspace called AI Training Studio:

```bash
pnpm workflow:dashboard
```

The command starts a local server at `http://127.0.0.1:5174` by default. The main UI is designed for an operations manager reviewing and publishing training content, not for inspecting pipeline internals. It only reads the REST API and maps stored artifacts into product-friendly views.

Product routes:

```text
/
/projects
/projects/:projectId/overview
/projects/:projectId/steps
/projects/:projectId/video
/projects/:projectId/sop
/projects/:projectId/checklist
/projects/:projectId/faq
/projects/:projectId/troubleshooting
/projects/:projectId/files
/projects/:projectId/settings
/new
/processing
/knowledge
/published
/settings
```

The technical artifact dashboard is preserved at:

```text
/developer
```

Developer Tools still expose raw workflow JSON, execution reports, locator candidates, timeline JSON, logs, artifact files, API documentation, and diagnostics.

The Video tab is a step-level video/transcript matching workspace. Reviewers can
select a workflow section, replace the section video, import transcript files
from text, Markdown, subtitle, Word `.docx`, or PDF `.pdf` sources, edit the
matched transcript/caption fields, add or delete local sections, export the
transcript, and export a video/transcript match map. When a section transcript
includes an explicit `https://` or `http://` URL, the guided capture panel can
open that page and rerecord the selected screen with browser permission, then
attach the recording to the active section. These edits are currently
browser-session edits; persistable media approval should be stored in a future
training package manifest.

The New Training page can create local draft training projects from a title,
creator, description, and pasted or uploaded steps, including Word `.docx` and
text-based PDF `.pdf` files. Draft sections can be edited or deleted before the
page is created, and explicit webpage URLs or domains in the transcript are
detected so the video workspace can open the right page for section recording.
The draft opens in the same step-level video/transcript workspace for adding,
deleting, replacing, or rerecording section media. These draft projects are
stored in browser local storage until a backend training package manifest is
added.

Some user-facing training content is derived client-side from the existing workflow, timeline, and report artifacts until dedicated backend generators exist. Derived or placeholder surfaces currently include SOP prose, checklist sections, FAQ answers, troubleshooting guidance, and publish/share actions.

Useful dashboard flags:

```bash
--host 127.0.0.1
--port 5174
--artifacts-dir artifacts
--workflow workflows/search-client/workflow.json
--source workflows/search-client/source.md
--config pipeline.json
```

REST endpoints are available under the `/api` prefix so product routes such as
`/projects/:projectId/video` can be reloaded and shared as dashboard URLs:

```text
GET /api/projects
GET /api/projects/:projectId
GET /api/projects/:projectId/runs
GET /api/projects/:projectId/runs/:runId
GET /api/projects/:projectId/runs/:runId/artifacts
GET /api/projects/:projectId/runs/:runId/files/:artifactPath
POST /api/workflow/run
```

`POST /api/workflow/run` delegates to the existing pipeline runner. It accepts the same major inputs as `pnpm workflow:run`, including `workflowPath`, `sourcePath`, `configPath`, `artifactsRoot`, `runId`, `dryRun`, `headed`, model overrides, and `configOverrides`.

OpenAPI documentation is served locally:

```text
GET /api/openapi.json
GET /api/docs
```

Run the API smoke test without rendering a workflow:

```bash
pnpm api:smoke
```

## Diagnostics and Logging

Validate the local runtime configuration before asking someone else to run the pipeline:

```bash
pnpm workflow:doctor
pnpm workflow:doctor --json
```

The doctor checks `pipeline.json`, the workflow schema, planner transcript availability, required OpenAI credentials for enabled AI stages, artifact directory access, FFmpeg/FFprobe resolution, and stage compatibility.

Useful doctor flags:

```bash
--config pipeline.json
--workflow workflows/search-client/workflow.json
--source workflows/search-client/source.md
--artifacts-dir artifacts
--json
```

The dashboard/API and pipeline runner emit structured JSON logs when started through their CLIs. Control verbosity with `LOG_LEVEL` or `--log-level`:

```bash
LOG_LEVEL=debug pnpm workflow:dashboard
pnpm workflow:run --log-level info
```

Log events include request completion, request failures, pipeline start/completion, and per-stage start/success/failure durations.

## Docker and CI

Build and run the dashboard/API with Docker:

```bash
docker build -t training-video-agent:local .
docker run --rm -p 5174:5174 \
  -v "$PWD/artifacts:/app/artifacts" \
  -v "$PWD/outputs:/app/outputs" \
  training-video-agent:local
```

Or use Compose:

```bash
docker compose up --build
```

The Compose service exposes the dashboard at `http://127.0.0.1:5174` and mounts `artifacts`, `outputs`, `workflows`, `pipeline.json`, and `demo` into the container.

GitHub Actions CI is configured in `.github/workflows/ci.yml` to install dependencies, run tests, validate configuration, and smoke-test the API.

`pnpm run workflow:demo` starts the local demo server, executes `workflows/search-client/workflow.json`, and saves the browser recording in `outputs/recordings`.

To run a different workflow:

```bash
pnpm run workflow -- --workflow path/to/workflow.json
```

Useful flags:

```bash
--dry-run
--headed
--output-dir outputs/recordings
--report-dir outputs/reports
--report-path outputs/reports/latest.json
--storage-state playwright/.auth/user.json
```

## Workflow Safety

Use `risk: "high"` for any action that could submit, approve, send, sign, trade, transfer, delete, pay, or change a real client record. The runner refuses to execute high-risk workflows.

Keep real credentials and client information out of workflow files. If login is required, authenticate manually once and save Playwright storage state under `playwright/.auth/user.json`, which is ignored by Git.
