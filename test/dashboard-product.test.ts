import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { test } from "node:test";

type ProductModule = {
  buildProjectViewModel: (project: unknown, detail: unknown) => ProductProject;
  buildProjectViewModels: (projects: unknown[], details: Record<string, unknown>) => ProductProject[];
  renderAppShell: (input: { route: unknown; content: string; projectTitle?: string }) => string;
  renderDeveloperPage: (projects: ProductProject[]) => string;
  renderEmptyState: (title: string, message: string) => string;
  renderErrorState: (message: string) => string;
  renderHomePage: (projects: ProductProject[]) => string;
  renderNewTrainingPage: () => string;
  renderOverviewPage: (project: ProductProject) => string;
  renderProjectCard: (project: ProductProject) => string;
  renderProjectsPage: (projects: ProductProject[]) => string;
  renderStepsPage: (project: ProductProject) => string;
  renderTrainingEditorPage: (project: ProductProject) => string;
  renderVideoPage: (project: ProductProject) => string;
  routeToView: (pathname: string) => Record<string, string>;
  isDeveloperRoute: (pathname: string) => boolean;
};

interface ProductProject {
  id: string;
  title: string;
  status: string;
  stepCount: number;
  durationMs: number;
  progress: number;
  steps: Array<{
    title: string;
    narration?: string;
    caption?: string;
    sop?: string;
    checklist?: string;
    faq?: string;
    startMs?: number;
    endMs?: number;
    timeRangeLabel?: string;
  }>;
}

test("home page rendering presents a product studio instead of artifacts", async () => {
  const product = await loadProductModule();
  const project = product.buildProjectViewModel(projectSummary(), runDetail());
  const html = product.renderAppShell({
    route: { name: "home" },
    content: product.renderHomePage([project])
  });

  assert.match(html, /AI Training Studio/);
  assert.match(html, /Create New Training/);
  assert.match(html, /Training workspace/);
  assert.doesNotMatch(html, /workflow\.json|execution-report|timeline\.json|artifacts\//i);
});

test("project card rendering maps technical run data into training language", async () => {
  const product = await loadProductModule();
  const project = product.buildProjectViewModel(projectSummary(), runDetail());
  const html = product.renderProjectCard(project);

  assert.match(html, /Search for a client/);
  assert.match(html, /Ready to Publish/);
  assert.match(html, /2 steps/);
  assert.match(html, /Open Project/);
  assert.doesNotMatch(html, /run-001|training\.mp4|pipeline-report/i);
});

test("new training page presents the guided transcript-to-video workflow", async () => {
  const product = await loadProductModule();
  const html = product.renderNewTrainingPage();

  assert.match(html, /Create New Training/);
  assert.match(html, /Turn a transcript into a guided, AI-narrated training video/);
  assert.match(html, /data-new-training-form/);
  assert.match(html, /Created by/);
  assert.match(html, /data-new-created-by/);
  assert.match(html, /AI will suggest a title after analysis/);
  assert.doesNotMatch(html, /value="Client search workflow"/);
  assert.match(html, /Import Transcript/);
  assert.match(html, /Detected Webpage/);
  assert.match(html, /Access &amp; Prepare/);
  assert.match(html, /Extracted Steps/);
  assert.match(html, /Create Training Video/);
  assert.match(html, /data-new-transcript/);
  assert.match(html, /data-new-transcript-file/);
  assert.match(html, /From Loom/);
  assert.match(html, /From Scribe/);
  assert.match(html, /data-build-training-steps/);
  assert.match(html, /data-new-step-list/);
  assert.match(html, /data-create-training/);
  assert.match(html, /Analyze Transcript/);
  assert.match(html, /Start Guided Recording/);
  assert.match(html, /data-new-page-target-select/);
  assert.match(html, /data-open-new-training-page-target/);
  assert.match(html, /data-confirm-new-training-access/);
  assert.match(html, /data-ready-transcript/);
  assert.match(html, /AI will identify the most likely webpage automatically/);
  assert.match(html, /\.docx/);
  assert.match(html, /\.pdf/);
});

test("project navigation resolves product workspace routes", async () => {
  const product = await loadProductModule();

  assert.deepEqual(product.routeToView("/projects/search-client/editor"), {
    name: "project",
    projectId: "search-client",
    tab: "editor"
  });
  assert.deepEqual(product.routeToView("/projects/search-client/video"), {
    name: "project",
    projectId: "search-client",
    tab: "video"
  });
  assert.equal(product.isDeveloperRoute("/developer"), true);
});

test("project overview hides raw technical file names", async () => {
  const product = await loadProductModule();
  const project = product.buildProjectViewModel(projectSummary(), runDetail());
  const html = product.renderOverviewPage(project);

  assert.match(html, /Training package/);
  assert.match(html, /Workflow steps/);
  assert.match(html, /Narration/);
  assert.match(html, /Training video/);
  assert.doesNotMatch(html, /workflow\.json|execution-report|locator-candidates|timeline\.json|artifacts\//i);
});

test("steps display uses editable training cards with advanced details collapsed", async () => {
  const product = await loadProductModule();
  const project = product.buildProjectViewModel(projectSummary(), runDetail());
  const html = product.renderStepsPage(project);

  assert.match(html, /Workflow Steps/);
  assert.match(html, /Step title/);
  assert.match(html, /Narration/);
  assert.match(html, /Regenerate narration/);
  assert.match(html, /Advanced Details/);
  assert.match(html, /Locator strategy/);
  assert.doesNotMatch(html, /"selector"|getByRole|raw locator/i);
});

test("video workspace centers the workflow timeline instead of global video settings", async () => {
  const product = await loadProductModule();
  const project = product.buildProjectViewModel(projectSummary(), runDetail());
  const html = product.renderVideoPage(project);

  assert.match(html, /Workflow Timeline/);
  assert.match(html, /Video \+ Transcript Match/);
  assert.match(html, /Current step preview/);
  assert.match(html, /Step Properties/);
  assert.match(html, /Guided capture/);
  assert.match(html, /Web page recording/);
  assert.match(html, /Detected page/);
  assert.match(html, /Open page/);
  assert.match(html, /Rerecord section/);
  assert.match(html, /Stop recording/);
  assert.match(html, /Matched Transcript/);
  assert.match(html, /SOP highlight/);
  assert.match(html, /Checklist highlight/);
  assert.match(html, /Transcript/);
  assert.match(html, /Caption/);
  assert.match(html, /Replace video/);
  assert.match(html, /Import transcript/);
  assert.match(html, /Export transcript/);
  assert.match(html, /Export match map/);
  assert.match(html, /Add section/);
  assert.match(html, /Delete section/);
  assert.match(html, /Section title/);
  assert.match(html, /\.docx/);
  assert.match(html, /\.pdf/);
  assert.match(html, /data-import-video/);
  assert.match(html, /data-import-transcript/);
  assert.match(html, /data-export-video/);
  assert.match(html, /data-page-target-select/);
  assert.match(html, /data-start-recording/);
  assert.match(html, /data-stop-recording/);
  assert.match(html, /data-video-step="open-demo"/);
  assert.match(html, /data-step-video-player/);
  assert.doesNotMatch(html, /Video settings|Regenerate video/);
});

test("training editor presents a workflow-centric synchronized workspace", async () => {
  const product = await loadProductModule();
  const project = product.buildProjectViewModel(projectSummary(), runDetail());
  const html = product.renderTrainingEditorPage(project);

  assert.match(html, /Training Editor/);
  assert.match(html, /Workflow source of truth/);
  assert.match(html, /Workflow Timeline/);
  assert.match(html, /Live Preview|data-step-video-player|Step recording is ready to be captured/);
  assert.match(html, /Step Properties/);
  assert.match(html, /Step Information/);
  assert.match(html, /Expected outcome/);
  assert.match(html, /AI Narration/);
  assert.match(html, /Voice Settings/);
  assert.match(html, /Captions/);
  assert.match(html, /Pause duration/);
  assert.match(html, /Zoom effect/);
  assert.match(html, /Highlight effects/);
  assert.match(html, /Cursor emphasis/);
  assert.match(html, /Regenerate This Step/);
  assert.match(html, /Re-record This Step/);
  assert.match(html, /Reset AI Suggestions/);
  assert.match(html, /data-video-workspace/);
  assert.match(html, /data-video-step="open-demo"/);
  assert.match(html, /data-video-step-sync="open-demo"/);
  assert.match(html, /data-property-expected-result/);
  assert.match(html, /draggable="true"/);
  assert.doesNotMatch(html, /Video settings|Regenerate video/);
});

test("project view model exposes one unified training step for synced assets", async () => {
  const product = await loadProductModule();
  const project = product.buildProjectViewModel(projectSummary(), runDetail());

  assert.equal(project.steps[0].caption, "Open the demo CRM.");
  assert.equal(project.steps[0].narration, "Open the demo CRM.");
  assert.equal(project.steps[0].startMs, 0);
  assert.equal(project.steps[0].endMs, 2000);
  assert.equal(project.steps[0].timeRangeLabel, "0:00 - 0:02");
  assert.match(project.steps[0].sop ?? "", /Open the demo CRM/);
  assert.match(project.steps[0].checklist ?? "", /Confirm/);
  assert.match(project.steps[0].faq ?? "", /What should I confirm/);
  assert.equal(project.steps[1].startMs, 2000);
  assert.equal(project.steps[1].endMs, 5000);
});

test("empty project state is friendly", async () => {
  const product = await loadProductModule();
  const html = product.renderProjectsPage([]);

  assert.match(html, /No training projects found/);
  assert.doesNotMatch(html, /artifact browser/i);
});

test("API error state is human readable", async () => {
  const product = await loadProductModule();
  const html = product.renderErrorState("Unable to load training projects.");

  assert.match(html, /Something needs attention/);
  assert.match(html, /Try again/);
});

test("developer dashboard route preserves technical data access", async () => {
  const product = await loadProductModule();
  const project = product.buildProjectViewModel(projectSummary(), runDetail());
  const html = product.renderDeveloperPage([project]);

  assert.match(html, /Developer Tools/);
  assert.match(html, /Workflow JSON/);
  assert.match(html, /Execution Report/);
  assert.match(html, /Timeline JSON/);
  assert.match(html, /Artifact files/);
  assert.match(html, /workflow\.json|training\.mp4/);
});

test("technical data is hidden from normal product pages", async () => {
  const product = await loadProductModule();
  const projects = product.buildProjectViewModels([projectSummary()], {
    "search-client": runDetail()
  });
  const home = product.renderHomePage(projects);
  const overview = product.renderOverviewPage(projects[0]);

  assert.doesNotMatch(`${home}\n${overview}`, /Workflow JSON|Timeline JSON|pipeline-report|locator-candidates|artifacts\//i);
});

async function loadProductModule(): Promise<ProductModule> {
  return import(
    pathToFileURL(path.join(process.cwd(), "src", "dashboard", "product.mjs")).href
  ) as Promise<ProductModule>;
}

function projectSummary() {
  return {
    id: "search-client",
    name: "Search for a client",
    runCount: 1,
    latestRun: {
      projectId: "search-client",
      runId: "run-001",
      status: "success",
      startedAt: "2026-07-21T00:00:00.000Z",
      finishedAt: "2026-07-21T00:00:05.000Z",
      durationMs: 5000,
      artifacts: {
        workflow: true,
        pipelineReport: true,
        executionReport: true,
        locatorCandidates: false,
        timeline: true,
        captions: true,
        finalVideo: true,
        recordings: true,
        voice: true
      }
    },
    updatedAt: "2026-07-21T00:00:05.000Z"
  };
}

function runDetail() {
  return {
    run: projectSummary().latestRun,
    artifacts: [
      {
        name: "workflow.json",
        kind: "workflow",
        relativePath: "workflow.json",
        url: "/api/projects/search-client/runs/run-001/files/workflow.json",
        sizeBytes: 500
      },
      {
        name: "training.mp4",
        kind: "final_video",
        relativePath: "training.mp4",
        url: "/api/projects/search-client/runs/run-001/files/training.mp4",
        sizeBytes: 120000
      },
      {
        name: "clip001.mp4",
        kind: "clip",
        relativePath: "clip001.mp4",
        url: "/api/projects/search-client/runs/run-001/files/clip001.mp4",
        sizeBytes: 60000
      },
      {
        name: "clip002.mp4",
        kind: "clip",
        relativePath: "clip002.mp4",
        url: "/api/projects/search-client/runs/run-001/files/clip002.mp4",
        sizeBytes: 60000
      }
    ],
    workflow: {
      id: "search-client",
      title: "Search for a client",
      application: "Demo CRM",
      steps: [
        {
          id: "open-demo",
          narration: "Open the demo CRM.",
          risk: "safe",
          action: {
            type: "goto",
            url: "http://localhost/demo"
          }
        },
        {
          id: "open-client",
          narration: "Open the fake training client profile.",
          risk: "safe",
          action: {
            type: "click",
            locator: {
              type: "role",
              role: "button",
              name: "Open Profile"
            }
          }
        }
      ]
    },
    executionReport: {
      workflowTitle: "Search for a client",
      application: "Demo CRM",
      status: "success",
      durationMs: 5000,
      steps: [
        {
          id: "open-demo",
          actionType: "goto",
          status: "success",
          durationMs: 2000
        },
        {
          id: "open-client",
          actionType: "click",
          status: "success",
          durationMs: 3000
        }
      ]
    },
    timeline: {
      workflowTitle: "Search for a client",
      application: "Demo CRM",
      totalDurationMs: 5000,
      steps: [
        {
          stepId: "open-demo",
          caption: "Open the demo CRM.",
          startMs: 0,
          durationMs: 2000,
          clipPath: "clip001.mp4"
        },
        {
          stepId: "open-client",
          caption: "Open the fake training client profile.",
          startMs: 2000,
          durationMs: 3000,
          clipPath: "clip002.mp4"
        }
      ]
    },
    pipelineReport: {
      status: "success",
      stages: []
    }
  };
}
