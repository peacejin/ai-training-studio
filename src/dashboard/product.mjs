export const sampleProjectCards = [
  {
    id: "athene-application",
    title: "Athene Application",
    status: "Needs Review",
    updatedAt: "2026-07-18T16:30:00.000Z",
    stepCount: 18,
    durationMs: 12 * 60 * 1000,
    progress: 68,
    difficulty: "Intermediate",
    applications: ["Athene", "Wealthbox"],
    audience: "Operations team",
    category: "Applications",
    source: "example",
    thumbnailLabel: "AT"
  },
  {
    id: "update-aims-fee",
    title: "Update AIMS Fee",
    status: "Draft",
    updatedAt: "2026-07-17T12:20:00.000Z",
    stepCount: 9,
    durationMs: 7 * 60 * 1000,
    progress: 42,
    difficulty: "Easy",
    applications: ["AIMS", "Wealthbox"],
    audience: "Client service",
    category: "Account Maintenance",
    source: "example",
    thumbnailLabel: "AF"
  },
  {
    id: "trade-review",
    title: "Trade Review",
    status: "Ready to Publish",
    updatedAt: "2026-07-16T18:45:00.000Z",
    stepCount: 14,
    durationMs: 10 * 60 * 1000,
    progress: 92,
    difficulty: "Advanced",
    applications: ["Custodian Portal", "Wealthbox"],
    audience: "Trading operations",
    category: "Compliance",
    source: "example",
    thumbnailLabel: "TR"
  },
  {
    id: "open-new-account",
    title: "Open New Account",
    status: "Published",
    updatedAt: "2026-07-15T15:10:00.000Z",
    stepCount: 21,
    durationMs: 15 * 60 * 1000,
    progress: 100,
    difficulty: "Intermediate",
    applications: ["Custodian Portal", "CRM"],
    audience: "New operations hires",
    category: "Onboarding",
    source: "example",
    thumbnailLabel: "OA"
  },
  {
    id: "webcapture-submission",
    title: "WebCapture Submission",
    status: "Needs Review",
    updatedAt: "2026-07-13T19:00:00.000Z",
    stepCount: 11,
    durationMs: 8 * 60 * 1000,
    progress: 74,
    difficulty: "Easy",
    applications: ["WebCapture", "Wealthbox"],
    audience: "Operations team",
    category: "Document Processing",
    source: "example",
    thumbnailLabel: "WS"
  }
];

export const primaryNav = [
  { label: "Home", href: "/" },
  { label: "Training Projects", href: "/projects" },
  { label: "New Training", href: "/new" },
  { label: "Knowledge Base", href: "/knowledge" },
  { label: "Published", href: "/published" },
  { label: "Settings", href: "/settings" }
];

export const projectTabs = [
  { id: "overview", label: "Overview" },
  { id: "steps", label: "Workflow" },
  { id: "video", label: "Video Edit" },
  { id: "sop", label: "SOP" },
  { id: "checklist", label: "Checklist" },
  { id: "faq", label: "FAQ" },
  { id: "troubleshooting", label: "Troubleshooting" },
  { id: "files", label: "Files" },
  { id: "settings", label: "Settings" }
];

const legacyProjectTabs = new Set(["editor"]);

export function routeToView(pathname) {
  const segments = pathname.split("/").filter(Boolean);

  if (segments.length === 0) {
    return { name: "home" };
  }

  if (segments[0] === "projects") {
    if (segments.length === 1) {
      return { name: "projects" };
    }

    return {
      name: "project",
      projectId: segments[1],
      tab: projectTabs.some((tab) => tab.id === segments[2]) || legacyProjectTabs.has(segments[2])
        ? segments[2]
        : "overview"
    };
  }

  if (segments[0] === "new") {
    return { name: "new" };
  }

  if (segments[0] === "processing") {
    return { name: "processing" };
  }

  if (segments[0] === "knowledge") {
    return { name: "knowledge" };
  }

  if (segments[0] === "published") {
    return { name: "published" };
  }

  if (segments[0] === "settings") {
    return { name: "settings" };
  }

  if (segments[0] === "developer") {
    return { name: "developer" };
  }

  return { name: "notFound" };
}

export function isDeveloperRoute(pathname) {
  return routeToView(pathname).name === "developer";
}

export function buildProjectViewModels(projectSummaries = [], detailsByProject = {}) {
  const apiProjects = projectSummaries.map((project) =>
    buildProjectViewModel(project, detailsByProject[project.id])
  );
  const apiIds = new Set(apiProjects.map((project) => project.id));
  const examples = sampleProjectCards.filter((project) => !apiIds.has(project.id));

  return [...apiProjects, ...examples].sort((left, right) =>
    new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime()
  );
}

export function buildProjectViewModel(projectSummary, detail) {
  const workflow = detail?.workflow ?? {};
  const executionReport = detail?.executionReport ?? {};
  const timeline = detail?.timeline ?? {};
  const run = detail?.run ?? projectSummary.latestRun ?? {};
  const stepCount = Array.isArray(workflow.steps)
    ? workflow.steps.length
    : Array.isArray(executionReport.steps)
      ? executionReport.steps.length
      : 0;
  const durationMs =
    numberValue(timeline.totalDurationMs) ??
    numberValue(executionReport.durationMs) ??
    numberValue(run.durationMs) ??
    0;
  const generatedAssets = generatedAssetsFrom(detail);
  const completeAssets = generatedAssets.filter((asset) => asset.status === "Complete").length;
  const progress = generatedAssets.length
    ? Math.round((completeAssets / generatedAssets.length) * 100)
    : 0;
  const status = projectStatus(run.status, generatedAssets);
  const applications = uniqueStrings([
    stringValue(workflow.application),
    stringValue(executionReport.application),
    stringValue(timeline.application)
  ]);

  return {
    id: projectSummary.id,
    title:
      stringValue(workflow.title) ??
      stringValue(executionReport.workflowTitle) ??
      stringValue(projectSummary.name) ??
      titleize(projectSummary.id),
    status,
    updatedAt:
      stringValue(run.finishedAt) ??
      stringValue(run.startedAt) ??
      stringValue(projectSummary.updatedAt) ??
      new Date().toISOString(),
    stepCount,
    durationMs,
    progress,
    difficulty: difficultyFromSteps(stepCount),
    applications: applications.length ? applications : ["Training workflow"],
    audience: "Operations team",
    category: categoryFromApplication(applications[0]),
    source: "artifact",
    thumbnailLabel: initials(projectSummary.name ?? projectSummary.id),
    runId: run.runId,
    run,
    detail,
    workflow,
    executionReport,
    timeline,
    generatedAssets,
    steps: buildStepViewModels(detail),
    finalVideo: findArtifact(detail, "final_video"),
    recordings: artifactsByKind(detail, "recording"),
    voiceFiles: artifactsByKind(detail, "voice_audio")
  };
}

export function buildStepViewModels(detail) {
  const workflow = detail?.workflow ?? {};
  const timeline = detail?.timeline ?? {};
  const voiceManifest = detail?.voiceManifest ?? {};
  const executionReport = detail?.executionReport ?? {};
  const workflowSteps = Array.isArray(workflow.steps) ? workflow.steps : [];
  const timelineSteps = Array.isArray(timeline.steps) ? timeline.steps : [];
  const voiceSteps = Array.isArray(voiceManifest.steps) ? voiceManifest.steps : [];
  const executionSteps = Array.isArray(executionReport.steps)
    ? executionReport.steps
    : [];
  let cumulativeMs = 0;

  return workflowSteps.map((step, index) => {
    const id = step.id ?? `step-${index + 1}`;
    const timelineStep = timelineSteps.find((item) => item.stepId === id);
    const voiceStep = voiceSteps.find((item) => item.stepId === id);
    const executionStep = executionSteps.find((item) => item.id === id);
    const actionType = step.action?.type ?? executionStep?.actionType ?? "step";
    const title = step.title ?? humanizeAction(actionType, step.narration, index);
    const timelineStartMs = numberValue(timelineStep?.startMs);
    const timelineEndMs = numberValue(timelineStep?.endMs);
    const inferredTimelineDuration =
      timelineStartMs !== undefined && timelineEndMs !== undefined
        ? Math.max(0, timelineEndMs - timelineStartMs)
        : undefined;
    const startMs = timelineStartMs ?? cumulativeMs;
    const durationMs =
      numberValue(timelineStep?.durationMs) ??
      inferredTimelineDuration ??
      numberValue(voiceStep?.durationMs) ??
      numberValue(executionStep?.durationMs) ??
      0;
    const endMs = timelineEndMs ?? startMs + durationMs;
    const narration = voiceStep?.narration ?? step.narration ?? title;
    const instruction = instructionFromStep(step);
    const caption = timelineStep?.caption ?? narration;
    const audioPath = stringValue(timelineStep?.audioPath) ?? stringValue(voiceStep?.audioPath);
    const clipPath = stringValue(timelineStep?.clipPath);
    const browserRecording =
      stringValue(timelineStep?.browserRecording) ??
      stringValue(timelineStep?.browser?.path) ??
      stringValue(executionReport.videoPath);
    const clipArtifact = artifactForPath(detail, clipPath, "clip");
    const audioArtifact = artifactForPath(detail, audioPath, "voice_audio");
    const recordingArtifact = artifactForPath(detail, browserRecording, "recording");

    cumulativeMs = Math.max(cumulativeMs, endMs);

    return {
      id,
      order: index + 1,
      title,
      instruction,
      description: instruction,
      expectedResult: step.expectedResult ?? checklistForStep(title),
      narration,
      application: workflow.application ?? executionReport.application ?? "Application",
      warning: warningForStep(step),
      tip: tipForStep(step),
      reviewStatus: executionStep?.status === "success" ? "Approved" : "Needs Review",
      durationMs,
      durationLabel: formatDuration(durationMs),
      startMs,
      endMs,
      startLabel: formatTimestamp(startMs),
      endLabel: formatTimestamp(endMs),
      timeRangeLabel: `${formatTimestamp(startMs)} - ${formatTimestamp(endMs)}`,
      clipPath,
      clipUrl: clipArtifact?.url,
      videoName: baseNameFromPath(clipPath) || clipArtifact?.name || "Rendered training video",
      audioPath,
      audioUrl: audioArtifact?.url,
      browserRecording,
      recordingUrl: recordingArtifact?.url,
      caption,
      sop: instruction,
      checklist: checklistForStep(title),
      faq: faqForStep(title, workflow.application ?? executionReport.application),
      voice: stringValue(voiceManifest.voice) ?? "Studio Voice",
      speed: formatSpeakingRate(voiceManifest.speakingRate),
      transition: titleize(stringValue(timelineStep?.transition) ?? stringValue(timeline.transition) ?? "fade"),
      clipStatus: clipArtifact ? "Clip ready" : clipPath ? "Clip planned" : "Video pending",
      actionType,
      locator: step.action?.locator,
      execution: executionStep,
      timeline: timelineStep,
      risk: step.risk ?? "safe"
    };
  });
}

export function generatedAssetsFrom(detail) {
  const flags = detail?.run?.artifacts ?? {};
  return [
    { label: "Workflow steps", status: flags.workflow ? "Complete" : "Needs Review" },
    { label: "SOP", status: flags.workflow ? "Complete" : "Needs Review" },
    { label: "Checklist", status: flags.workflow ? "Complete" : "Needs Review" },
    { label: "Narration", status: flags.voice ? "Complete" : "Needs Review" },
    { label: "Training video", status: flags.finalVideo ? "Complete" : "Needs Review" },
    { label: "FAQ", status: flags.workflow ? "Needs Review" : "Missing" }
  ];
}

export function renderAppShell({ route, content, projectTitle = "" }) {
  return `
    <div class="studio-shell">
      <aside class="studio-sidebar">
        <a class="studio-brand" href="/" data-link>
          <span class="brand-mark">AI</span>
          <span>
            <span class="eyebrow">Training</span>
            <strong>AI Training Studio</strong>
          </span>
        </a>
        <nav class="primary-nav" aria-label="Primary">
          ${primaryNav.map((item) => navLink(item, route)).join("")}
        </nav>
        <div class="sidebar-footer">
          <a class="developer-link ${route.name === "developer" ? "active" : ""}" href="/developer" data-link>Developer Tools</a>
          <a class="developer-link" href="/api/docs" target="_blank" rel="noreferrer">API Docs</a>
        </div>
      </aside>
      <main class="studio-main">
        ${renderTopBar(projectTitle)}
        ${content}
      </main>
    </div>
  `;
}

export function renderTopBar(projectTitle = "") {
  return `
    <header class="topbar">
      <div class="search-wrap">
        <span class="search-icon">Search</span>
        <input aria-label="Search training content" placeholder="Search training projects, SOPs, FAQs" data-search />
      </div>
      <a class="primary-button" href="/new" data-link>New Training</a>
      <div class="profile-chip" aria-label="Profile">
        <span class="avatar">E</span>
        <span>${escapeHtml(projectTitle || "Eric")}</span>
      </div>
    </header>
  `;
}

export function renderHomePage(projects) {
  const realProjects = projects.filter((project) => project.source === "artifact");
  const summary = {
    draft: projects.filter((project) => project.status === "Draft").length,
    review: projects.filter((project) => project.status === "Needs Review").length,
    ready: projects.filter((project) => project.status === "Ready to Publish").length,
    published: projects.filter((project) => project.status === "Published").length
  };

  return `
    <section class="hero-band">
      <div>
        <p class="eyebrow">Training content creation</p>
        <h1>Turn workflow recordings and notes into polished training packages.</h1>
        <p class="hero-copy">Create SOPs, checklists, narrated videos, FAQs, and knowledge-base articles from the source material your team already has.</p>
        <div class="hero-actions">
          <a class="primary-button large" href="/new" data-link>Create New Training</a>
          <a class="secondary-button large" href="/projects" data-link>Browse Projects</a>
        </div>
      </div>
      <div class="hero-panel" aria-label="Latest training status">
        <span class="panel-kicker">Latest package</span>
        <strong>${escapeHtml(realProjects[0]?.title ?? "Search for a client")}</strong>
        <span>${escapeHtml(realProjects[0]?.status ?? "Ready to review")}</span>
        <div class="progress-track"><span style="width:${numberPercent(realProjects[0]?.progress ?? 82)}%"></span></div>
      </div>
    </section>

    <section class="summary-grid" aria-label="Training summary">
      ${summaryCard("Draft Projects", summary.draft)}
      ${summaryCard("Needs Review", summary.review)}
      ${summaryCard("Ready to Publish", summary.ready)}
      ${summaryCard("Published Training", summary.published)}
    </section>

    <section class="section-header">
      <div>
        <p class="eyebrow">Recent projects</p>
        <h2>Training workspace</h2>
      </div>
      <a class="text-link" href="/projects" data-link>View all</a>
    </section>

    ${projects.length ? renderProjectGrid(projects.slice(0, 6)) : renderEmptyState("No training projects yet", "Create your first training package from a transcript, SOP, workflow file, or recording.")}
  `;
}

export function renderProjectsPage(projects) {
  return `
    <section class="page-heading">
      <div>
        <p class="eyebrow">Library</p>
        <h1>Training Projects</h1>
        <p>Review, improve, and publish workflow training packages.</p>
      </div>
      <a class="primary-button" href="/new" data-link>Create New Training</a>
    </section>
    ${projects.length ? renderProjectGrid(projects) : renderEmptyState("No training projects found", "Generated workflow runs will appear here as training projects.")}
  `;
}

export function renderProjectGrid(projects) {
  return `<div class="project-grid">${projects.map(renderProjectCard).join("")}</div>`;
}

export function renderProjectCard(project) {
  return `
    <article class="project-card" data-project-card>
      <div class="project-thumb">
        <span>${escapeHtml(project.thumbnailLabel)}</span>
      </div>
      <div class="card-topline">
        ${statusBadge(project.status)}
        ${project.source === "example" ? `<span class="source-pill">Example</span>` : ""}
      </div>
      <h3>${escapeHtml(project.title)}</h3>
      <p>${escapeHtml(project.category)} for ${escapeHtml(project.audience)}.</p>
      <div class="project-meta">
        <span>${escapeHtml(formatDate(project.updatedAt))}</span>
        <span>${project.stepCount} steps</span>
        <span>${escapeHtml(formatDuration(project.durationMs))}</span>
      </div>
      <div class="progress-row">
        <div class="progress-track"><span style="width:${numberPercent(project.progress)}%"></span></div>
        <strong>${numberPercent(project.progress)}%</strong>
      </div>
      <a class="card-action" href="/projects/${encodeURIComponent(project.id)}/overview" data-link>Open Project</a>
    </article>
  `;
}

export function renderNewTrainingPage() {
  return `
    <section class="page-heading new-training-heading">
      <div>
        <h1>Create New Training</h1>
        <p>Turn a transcript into a guided, AI-narrated training video. We will detect the website, extract the workflow, help you access the page, and synchronize every step with the recording.</p>
      </div>
    </section>

    <div class="new-training-workspace" data-new-training-form data-transcript-analyzed="false" data-access-confirmed="false">
      <nav class="new-training-progress" aria-label="Create training progress">
        ${["Import Transcript", "Detect Webpage", "Access & Prepare", "Review Steps", "Create Video"].map((label, index) => `
          <div class="new-training-progress-step ${index === 0 ? "active" : ""}">
            <span>${index + 1}</span>
            <strong>${escapeHtml(label)}</strong>
          </div>
        `).join("")}
      </nav>

      <section class="training-stage-grid">
        <article class="training-stage-card import-stage">
          <div class="stage-title">
            <span class="stage-number">1</span>
            <div>
              <h2>Import Transcript</h2>
              <p>Paste or upload your transcript. AI will identify the workflow, extract the steps, and detect the website used in the process.</p>
            </div>
          </div>

          <div class="new-training-detail-grid">
            <label class="property-field">
              <span>Training title</span>
              <input data-new-title placeholder="AI will suggest a title after analysis" />
            </label>
            <label class="property-field">
              <span>Created by</span>
              <input data-new-created-by value="Peace" />
            </label>
          </div>
          <label class="property-field">
            <span>Description</span>
            <input data-new-description value="AI-generated workflow training from an imported transcript." />
          </label>

          <div class="import-source-row" aria-label="Transcript source">
            <button class="source-tab active" type="button">Paste Text</button>
            <label class="source-tab">
              Upload File
              <input class="file-input" type="file" accept=".txt,.md,.srt,.vtt,.docx,.pdf,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" data-new-transcript-file />
            </label>
            <button class="source-tab" type="button" data-import-source-placeholder="Loom">From Loom</button>
            <button class="source-tab" type="button" data-import-source-placeholder="Scribe">From Scribe</button>
          </div>

          <textarea class="transcript-input" data-new-transcript placeholder="Paste a Loom, Scribe, or workflow transcript here. Include the website URL or platform name when possible."></textarea>
          <div class="transcript-footer">
            <span data-transcript-status>Waiting for transcript.</span>
            <button class="text-link" type="button" data-clear-new-transcript>Clear</button>
          </div>

          <button class="primary-button full-width" type="button" data-build-training-steps>Analyze Transcript</button>
          <p class="center-note">AI will extract steps and detect the webpage automatically.</p>
        </article>

        <article class="training-stage-card detected-stage">
          <div class="stage-title">
            <span class="stage-number">2</span>
            <div>
              <h2>Detected Webpage</h2>
              <p>AI found the most likely webpage based on the transcript. Review it before continuing.</p>
            </div>
          </div>

          <div class="detected-website-banner" data-detected-website-banner>
            <div>
              <span>Detected Website</span>
              <strong data-detected-website-name>Waiting for transcript</strong>
              <small data-detected-website-url>Add transcript text to detect a website.</small>
            </div>
            <strong data-detected-page-confidence>Pending</strong>
          </div>

          <div class="website-preview">
            <div class="website-preview-window">
              <span data-website-preview-name>Website preview</span>
              <small data-detected-login-status>No login page detected yet.</small>
            </div>
          </div>

          <label class="property-field">
            <span>Detected URL</span>
            <select data-new-page-target-select disabled>
              <option>No webpage detected</option>
            </select>
            <small class="draft-step-target" data-new-page-target-summary>Add a transcript containing a website URL or platform name. AI will identify the most likely webpage automatically.</small>
          </label>
          <button class="text-link" type="button" data-change-detected-page>Change detected page</button>

          <div class="how-detect-card">
            <strong>How we detect</strong>
            <p>We scan your transcript for URLs, product names, platform names, login references, and page names, then open the most relevant page.</p>
          </div>
        </article>

        <article class="training-stage-card access-stage">
          <div class="stage-title">
            <span class="stage-number">3</span>
            <div>
              <h2>Access & Prepare</h2>
              <p>Log in directly on the website. Once access is confirmed, the system will prepare the recording workspace.</p>
            </div>
          </div>

          <div class="open-webpage-card">
            <strong>Open the webpage</strong>
            <p data-open-page-helper>We will open the detected page in a browser for you.</p>
            <button class="primary-button full-width" type="button" data-open-new-training-page-target disabled>Open Website</button>
          </div>

          <div class="access-status-card">
            <h3>Browser Access</h3>
            <ul class="access-status-list">
              <li data-access-browser>Browser not launched</li>
              <li data-access-website>Website not opened</li>
              <li data-access-login>Waiting for login</li>
              <li data-access-ready>Ready to record</li>
            </ul>
            <p>Log in directly on the website. Never paste passwords into the training app.</p>
            <button class="secondary-button full-width" type="button" data-confirm-new-training-access disabled>Confirm Access</button>
          </div>

          <div class="tips-card">
            <strong>Tips</strong>
            <ul>
              <li>Use a clean test account if possible</li>
              <li>Make sure pop-ups are allowed</li>
              <li>Keep the website tab open during recording</li>
            </ul>
          </div>
        </article>

        <article class="training-stage-card steps-stage">
          <div class="stage-title">
            <span class="stage-number">4</span>
            <div>
              <h2>Extracted Steps</h2>
              <p>Review the steps before recording. These steps will control the recording guide, AI narration, captions, SOP, and checklist.</p>
            </div>
          </div>
          <div class="step-actions-row">
            <button class="text-link" type="button" data-build-training-steps>Edit All</button>
            <button class="secondary-button small" type="button" data-add-new-training-step>Add Step</button>
          </div>
          <div class="draft-step-list ai-step-list" data-new-step-list>
            <p class="empty-copy">Import or paste a transcript, then analyze it to preview workflow steps.</p>
          </div>
        </article>

        <article class="training-stage-card create-video-stage">
          <div class="stage-title">
            <span class="stage-number">5</span>
            <div>
              <h2>Create Training Video</h2>
              <p>Once the website is accessible and the steps are approved, start guided recording.</p>
            </div>
          </div>

          <div class="next-panel">
            <div>
              <strong>What happens next?</strong>
              <ul>
                <li>We will guide you to record each step</li>
                <li>AI will generate narration and captions</li>
                <li>We will produce SOP, checklist, FAQ, troubleshooting, and a polished training video</li>
              </ul>
            </div>
            <div class="video-clapper">Play</div>
          </div>

          <div class="ready-state-list">
            <span data-ready-transcript>Transcript not analyzed</span>
            <span data-ready-website>Website not detected</span>
            <span data-ready-access>Browser access not confirmed</span>
            <span data-ready-steps>No workflow steps approved</span>
            <span data-ready-permission>Recording permission requested during recording</span>
          </div>

          <button class="primary-button full-width" type="button" data-create-training disabled>Start Guided Recording</button>
          <p class="center-note" data-new-training-status>Import a transcript to begin.</p>
        </article>
      </section>

      <footer class="new-training-footer">
        <span>Your data is private and never shared.</span>
        <span>Auto-save enabled</span>
        <button class="secondary-button small" type="button">Save Draft & Exit</button>
      </footer>
    </div>
  `;
}

export function renderProcessingPage(projects) {
  const latest = projects.find((project) => project.source === "artifact") ?? projects[0];
  const stages = [
    "Analyzing source material",
    "Identifying workflow steps",
    "Creating SOP",
    "Building checklist",
    "Preparing browser demonstration",
    "Generating narration",
    "Rendering training video",
    "Finalizing training package"
  ];
  const completed = Math.min(6, stages.length);

  return `
    <section class="processing-page">
      <div class="processing-card">
        <p class="eyebrow">Training generation</p>
        <h1>${escapeHtml(latest?.title ?? "New Training")}</h1>
        <p>Building a stage-based training package. Precise progress is shown only when backend stage data is available.</p>
        <div class="stage-list">
          ${stages.map((stage, index) => progressStage(stage, index < completed, index === completed)).join("")}
        </div>
        <details class="advanced-card">
          <summary>Technical details</summary>
          <p>Pipeline reports and diagnostics are available in Developer Tools.</p>
        </details>
        <a class="primary-button" href="/projects/${encodeURIComponent(latest?.id ?? "search-client")}/overview" data-link>Open Training Project</a>
      </div>
    </section>
  `;
}

export function renderProjectWorkspace(project, tab = "overview", options = {}) {
  if (!project) {
    return renderEmptyState("Project not found", "Choose a training project from the library.");
  }

  return `
    <section class="project-header">
      <div>
        <p class="eyebrow">${escapeHtml(project.category)}</p>
        <h1>${escapeHtml(project.title)}</h1>
        <div class="project-header-meta">
          ${statusBadge(project.status)}
          <span>${escapeHtml(formatDate(project.updatedAt))}</span>
          <span>${escapeHtml(formatDuration(project.durationMs))}</span>
          <span>${project.stepCount} steps</span>
          <span>${escapeHtml(project.difficulty)}</span>
          ${project.createdBy ? `<span>Created by ${escapeHtml(project.createdBy)}</span>` : ""}
          <span>${project.applications.map(escapeHtml).join(", ")}</span>
        </div>
      </div>
      <div class="project-actions">
        <a class="secondary-button" href="/projects/${encodeURIComponent(project.id)}/video" data-link>Preview Full Training</a>
        <button class="secondary-button" type="button">Save Draft</button>
        <button class="primary-button" type="button">Publish Training</button>
      </div>
    </section>
    <nav class="project-tabs" aria-label="Project views">
      ${projectTabs.map((item) => `
        <a class="${item.id === tab ? "active" : ""}" href="/projects/${encodeURIComponent(project.id)}/${item.id}" data-link>${escapeHtml(item.label)}</a>
      `).join("")}
    </nav>
    <section class="project-tab-panel">
      ${renderProjectTab(project, tab, options)}
    </section>
  `;
}

export function renderProjectTab(project, tab, options = {}) {
  switch (tab) {
    case "steps":
      return renderStepsPage(project);
    case "editor":
    case "video":
      return renderTrainingEditorPage(project);
    case "sop":
      return renderSopPage(project);
    case "checklist":
      return renderChecklistPage(project);
    case "faq":
      return renderFaqPage(project, options.faqQuery ?? "");
    case "troubleshooting":
      return renderTroubleshootingPage(project);
    case "files":
      return renderFilesPage(project);
    case "settings":
      return renderProjectSettingsPage(project);
    case "overview":
    default:
      return renderOverviewPage(project);
  }
}

export function renderOverviewPage(project) {
  return `
    <div class="overview-grid">
      <article class="content-panel wide">
        <p class="eyebrow">Purpose</p>
        <h2>${escapeHtml(project.title)}</h2>
        <p>${escapeHtml(projectPurpose(project))}</p>
        <dl class="definition-grid">
          <div><dt>Audience</dt><dd>${escapeHtml(project.audience)}</dd></div>
          ${project.createdBy ? `<div><dt>Created by</dt><dd>${escapeHtml(project.createdBy)}</dd></div>` : ""}
          <div><dt>Prerequisites</dt><dd>Application access, client context, and required documents.</dd></div>
          <div><dt>Estimated time</dt><dd>${escapeHtml(formatDuration(project.durationMs))}</dd></div>
          <div><dt>Applications used</dt><dd>${project.applications.map(escapeHtml).join(", ")}</dd></div>
        </dl>
      </article>
      <article class="content-panel">
        <p class="eyebrow">Review status</p>
        <h3>${escapeHtml(project.status)}</h3>
        <p>${project.progress}% package completeness.</p>
        <div class="progress-track"><span style="width:${numberPercent(project.progress)}%"></span></div>
      </article>
      <article class="content-panel wide">
        <div class="panel-header">
          <div>
            <p class="eyebrow">Training package</p>
            <h3>Completeness</h3>
          </div>
          <a class="text-link" href="/projects/${encodeURIComponent(project.id)}/steps" data-link>Continue Reviewing</a>
        </div>
        <div class="asset-grid">
          ${project.generatedAssets.map((asset) => assetStatus(asset.label, asset.status)).join("")}
        </div>
      </article>
      <article class="content-panel">
        <p class="eyebrow">Primary actions</p>
        <div class="stacked-actions">
          <a class="primary-button" href="/projects/${encodeURIComponent(project.id)}/steps" data-link>Continue Reviewing</a>
          <a class="secondary-button" href="/projects/${encodeURIComponent(project.id)}/video" data-link>Preview Training</a>
          <button class="secondary-button" type="button">Publish</button>
        </div>
      </article>
    </div>
  `;
}

export function renderStepsPage(project) {
  if (!project.steps.length) {
    return renderEmptyState("No workflow steps yet", "Generate or import a workflow to create editable training steps.");
  }

  const selected = project.steps[0];
  return `
    <div class="steps-workspace">
      <aside class="step-list">
        <div class="panel-header compact">
          <h3>Workflow Steps</h3>
          <button class="icon-button" type="button" title="Add step">Add</button>
        </div>
        ${project.steps.map((step) => `
          <button class="step-list-item ${step.order === 1 ? "active" : ""}" type="button">
            <span>${step.order}</span>
            <strong>${escapeHtml(step.title)}</strong>
            <small>${escapeHtml(step.reviewStatus)} · ${escapeHtml(formatDuration(step.durationMs))}</small>
          </button>
        `).join("")}
      </aside>
      <article class="step-editor">
        <div class="panel-header">
          <div>
            <p class="eyebrow">Step ${selected.order}</p>
            <h2>${escapeHtml(selected.title)}</h2>
          </div>
          ${statusBadge(selected.reviewStatus)}
        </div>
        <div class="editor-grid">
          ${editorField("Step title", selected.title)}
          ${editorField("Instruction", selected.instruction, "textarea")}
          ${editorField("Narration", selected.narration, "textarea")}
          ${editorField("Warning, tip, or note", selected.warning || selected.tip, "textarea")}
          ${editorField("Application or window", selected.application)}
          ${editorField("Duration", formatDuration(selected.durationMs))}
        </div>
        <div class="media-placeholder">
          <span>${escapeHtml(selected.caption)}</span>
        </div>
        <div class="button-row">
          ${["Add step", "Delete step", "Duplicate step", "Move up", "Move down", "Split step", "Merge with next step", "Mark approved", "Regenerate narration", "Regenerate step media"].map((label) => `<button class="secondary-button small" type="button">${escapeHtml(label)}</button>`).join("")}
        </div>
        <details class="advanced-card">
          <summary>Advanced Details</summary>
          <dl class="definition-grid">
            <div><dt>Locator strategy</dt><dd>${escapeHtml(locatorSummary(selected.locator))}</dd></div>
            <div><dt>Locator confidence</dt><dd>${selected.locator ? "From approved workflow" : "Not required for this step"}</dd></div>
            <div><dt>Execution status</dt><dd>${escapeHtml(selected.execution?.status ?? "Not available")}</dd></div>
            <div><dt>Discovery candidates</dt><dd>Available in Developer Tools when generated.</dd></div>
          </dl>
        </details>
      </article>
    </div>
  `;
}

export function renderTrainingEditorPage(project) {
  if (!project.steps.length) {
    return renderEmptyState("No workflow timeline yet", "Complete guided recording before opening the Training Editor.");
  }

  const selected = project.steps[0];
  const selectedVideoUrl = selected.clipUrl ?? selected.recordingUrl ?? project.finalVideo?.url;

  return `
    <div class="training-editor-workspace" data-video-workspace data-project-title="${escapeAttribute(project.title)}">
      <section class="editor-top-toolbar" aria-label="Training editor actions">
        <div>
          <p class="eyebrow">Training Editor</p>
          <h2>Workflow source of truth</h2>
        </div>
        <div class="editor-toolbar-actions">
          <a class="secondary-button small" href="/projects/${encodeURIComponent(project.id)}/video" data-link>Preview Full Training</a>
          <button class="secondary-button small" type="button">Save Draft</button>
          <button class="primary-button small" type="button">Publish Training</button>
        </div>
        <div class="editor-save-state">
          <strong>All changes saved</strong>
          <span>${escapeHtml(project.status)}</span>
        </div>
      </section>

      <aside class="editor-timeline-panel" aria-label="Workflow timeline">
        <div class="panel-header compact">
          <div>
            <p class="eyebrow">Workflow Timeline</p>
            <h3 data-step-count>${project.steps.length} workflow steps</h3>
          </div>
          <button class="secondary-button small" type="button" data-add-video-step>Add Step</button>
        </div>
        <div class="timeline-action-row">
          <button class="secondary-button small" type="button" data-merge-video-step>Merge</button>
          <button class="secondary-button small" type="button" data-split-video-step>Split</button>
          <button class="danger-button small" type="button" data-delete-video-step>Delete</button>
        </div>
        <div class="workflow-timeline-list editor-timeline-list">
          ${project.steps.map((step, index) => renderEditorTimelineStep(step, index, project)).join("")}
        </div>
        <div class="editor-duration-footer">
          <span>Total duration</span>
          <strong>${escapeHtml(formatDuration(project.durationMs))}</strong>
        </div>
      </aside>

      <main class="editor-preview-panel">
        <section class="editor-preview-card">
          <div class="panel-header compact">
            <div>
              <span class="step-kicker" data-current-step-label>Step ${selected.order}</span>
              <h2 data-current-step-title>${escapeHtml(selected.title)}</h2>
            </div>
            ${statusBadge(selected.reviewStatus)}
          </div>
          <div class="step-preview-media editor-preview-media">
            ${selectedVideoUrl
              ? `<video controls preload="metadata" src="${escapeAttribute(selectedVideoUrl)}" data-step-video-player></video>`
              : `<div class="video-empty">Step recording is ready to be captured.</div>`}
            <div class="preview-timebar">
              <span data-current-time>Current time: ${escapeHtml(selected.startLabel)}</span>
              <strong data-current-step-range>${escapeHtml(selected.timeRangeLabel)}</strong>
            </div>
          </div>
          <div class="editor-recording-bar">
            <label class="property-field">
              <span>Detected page</span>
              <select data-page-target-select disabled>
                <option>No page detected</option>
              </select>
            </label>
            <div class="button-row">
              <button class="secondary-button small" type="button" data-open-page-target disabled>Open Page</button>
              <button class="primary-button small" type="button" data-start-recording>Re-record This Step</button>
              <button class="secondary-button small" type="button" data-stop-recording disabled>Stop Recording</button>
            </div>
            <span class="match-status" data-recording-status>Ready</span>
          </div>
          <div class="match-status" data-media-status>${escapeHtml(selected.clipStatus)}</div>
        </section>

        <section class="editor-sync-card" aria-label="Synchronized step assets">
          <nav class="editor-sync-tabs" aria-label="Step asset views">
            <span class="active">Transcript</span>
            <span>Captions</span>
            <span>Notes</span>
            <span>SOP Snippet</span>
          </nav>
          <div class="editor-transcript-list">
            ${project.steps.map((step, index) => `
              <button
                class="editor-transcript-line ${index === 0 ? "active" : ""}"
                type="button"
                data-video-step-sync="${escapeAttribute(step.id)}"
              >
                <span>${escapeHtml(step.startLabel)}</span>
                <strong>${escapeHtml(step.caption)}</strong>
              </button>
            `).join("")}
          </div>
          <div class="editor-synced-assets">
            <article class="sync-card active">
              <span>Transcript</span>
              <p data-step-transcript>${escapeHtml(selected.narration)}</p>
            </article>
            <article class="sync-card active">
              <span>SOP highlight</span>
              <p data-step-sop-highlight>${escapeHtml(selected.sop)}</p>
            </article>
            <article class="sync-card active">
              <span>Checklist highlight</span>
              <p data-step-checklist-highlight>${escapeHtml(selected.checklist)}</p>
            </article>
          </div>
        </section>
      </main>

      <aside class="editor-properties-panel">
        <div class="panel-header compact">
          <div>
            <p class="eyebrow">Step Properties</p>
            <h3 data-property-step-label>Step ${selected.order}</h3>
          </div>
        </div>
        <div class="property-stack">
          <section class="editor-property-section">
            <h3>Step Information</h3>
            <label class="property-field">
              <span>Step title</span>
              <input data-property-title value="${escapeAttribute(selected.title)}" />
            </label>
            <label class="property-field">
              <span>Description</span>
              <textarea data-property-description>${escapeHtml(selected.description ?? selected.instruction)}</textarea>
            </label>
            <label class="property-field">
              <span>Expected outcome</span>
              <textarea data-property-expected-result>${escapeHtml(selected.expectedResult ?? selected.checklist)}</textarea>
            </label>
            <label class="property-field">
              <span>Duration</span>
              <input data-property-duration value="${escapeAttribute(selected.durationLabel)}" readonly />
            </label>
          </section>

          <section class="editor-property-section">
            <h3>AI Narration</h3>
            <label class="property-field">
              <span>Narration text</span>
              <textarea data-property-narration>${escapeHtml(selected.narration)}</textarea>
            </label>
            <div class="button-row two">
              <button class="secondary-button small" type="button" data-regenerate-step>Regenerate</button>
              <button class="secondary-button small" type="button" data-preview-voice>Preview Voice</button>
            </div>
          </section>

          <section class="editor-property-section">
            <h3>Voice Settings</h3>
            ${propertySelect("Voice model", "voice", selected.voice, ["Studio Voice", "Alloy", "Calm Advisor", selected.voice])}
            ${propertySelect("Speaking speed", "speed", selected.speed, ["0.9x", "1.0x", "1.1x", selected.speed])}
            ${propertySelect("Tone", "tone", "Professional", ["Professional", "Friendly", "Concise"])}
            ${propertySelect("Language", "language", "English", ["English", "Spanish", "Chinese"])}
            <label class="property-field">
              <span>Pronunciation</span>
              <input data-property-pronunciation value="" placeholder="Add pronunciation notes" />
            </label>
          </section>

          <section class="editor-property-section">
            <h3>Captions</h3>
            <label class="property-field">
              <span>Caption text</span>
              <textarea data-property-caption>${escapeHtml(selected.caption)}</textarea>
            </label>
          </section>

          <section class="editor-property-section">
            <h3>Video</h3>
            ${propertySelect("Transition", "transition", selected.transition, ["Fade", "None", "Slide", selected.transition])}
            ${propertySelect("Pause duration", "pause", "0.5 sec", ["0 sec", "0.5 sec", "1 sec", "2 sec"])}
            ${propertySelect("Zoom effect", "zoom", "Auto", ["Auto", "None", "Focus field"])}
            ${propertySelect("Highlight effects", "highlight", "Cursor target", ["Cursor target", "Field outline", "None"])}
            ${propertySelect("Cursor emphasis", "cursor", "Standard", ["Standard", "Large cursor", "Click pulse"])}
          </section>

          <section class="editor-property-section">
            <h3>AI Controls</h3>
            <div class="button-row">
              <button class="primary-button small" type="button" data-regenerate-step>Regenerate This Step</button>
              <button class="secondary-button small" type="button" data-start-recording>Re-record This Step</button>
              <button class="secondary-button small" type="button" data-preview-voice>Preview Voice</button>
              <button class="secondary-button small" type="button" data-reset-ai-suggestions>Reset AI Suggestions</button>
            </div>
          </section>
        </div>
      </aside>
    </div>
  `;
}

export function renderVideoPage(project) {
  if (!project.steps.length) {
    return renderEmptyState("No workflow timeline yet", "Generate workflow steps before composing training media.");
  }

  const selected = project.steps[0];
  const selectedVideoUrl = selected.clipUrl ?? project.finalVideo?.url;
  return `
    <div class="workflow-video-studio" data-video-workspace data-project-title="${escapeAttribute(project.title)}">
      <section class="media-toolbar">
        <div>
          <p class="eyebrow">Video + Transcript Match</p>
          <h2>Step media</h2>
        </div>
        <div class="media-actions">
          <label class="secondary-button small">
            Replace video
            <input class="file-input" type="file" accept="video/*" data-import-video />
          </label>
          <label class="secondary-button small">
            Import transcript
            <input class="file-input" type="file" accept=".txt,.md,.srt,.vtt,.docx,.pdf,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" data-import-transcript />
          </label>
          <button class="secondary-button small" type="button" data-export-transcript>Export transcript</button>
          <button class="secondary-button small" type="button" data-export-match-map>Export match map</button>
          <button class="primary-button small" type="button" data-add-video-step>Add section</button>
        </div>
      </section>
      <aside class="workflow-timeline-panel" aria-label="Workflow timeline">
        <div class="panel-header compact">
          <div>
            <p class="eyebrow">Workflow Timeline</p>
            <h3 data-step-count>${project.steps.length} video + transcript steps</h3>
          </div>
        </div>
        <div class="workflow-timeline-list">
          ${project.steps.map((step, index) => renderVideoTimelineStep(step, index, project)).join("")}
        </div>
      </aside>

      <article class="step-preview-panel">
        <div class="panel-header">
          <div>
            <p class="eyebrow">Current step preview</p>
            <span class="step-kicker" data-current-step-label>Step ${selected.order}</span>
            <h2 data-current-step-title>${escapeHtml(selected.title)}</h2>
          </div>
          ${statusBadge(selected.reviewStatus)}
        </div>
        <div class="step-preview-media">
          ${selectedVideoUrl
            ? `<video controls preload="metadata" src="${escapeAttribute(selectedVideoUrl)}" data-step-video-player></video>`
            : `<div class="video-empty">Step video is not rendered yet.</div>`}
          <div class="preview-timebar">
            <span data-current-time>Current time: ${escapeHtml(selected.startLabel)}</span>
            <strong data-current-step-range>${escapeHtml(selected.timeRangeLabel)}</strong>
          </div>
        </div>
        <div class="match-status" data-media-status>${escapeHtml(selected.clipStatus)}</div>
        <section class="capture-panel" aria-label="Guided capture">
          <div class="panel-header compact">
            <div>
              <p class="eyebrow">Guided capture</p>
              <h3>Web page recording</h3>
            </div>
          </div>
          <label class="property-field">
            <span>Detected page</span>
            <select data-page-target-select disabled>
              <option>No page detected</option>
            </select>
          </label>
          <div class="button-row">
            <button class="secondary-button small" type="button" data-open-page-target disabled>Open page</button>
            <button class="primary-button small" type="button" data-start-recording>Rerecord section</button>
            <button class="secondary-button small" type="button" data-stop-recording disabled>Stop recording</button>
          </div>
          <div class="match-status" data-recording-status>Ready</div>
        </section>
        <section class="sync-panel" aria-label="Synchronized training views">
          <div class="sync-row active">
            <span>Matched Transcript</span>
            <p data-step-transcript>${escapeHtml(selected.narration)}</p>
          </div>
          <div class="sync-grid">
            <article class="sync-card active">
              <span>SOP highlight</span>
              <p data-step-sop-highlight>${escapeHtml(selected.sop)}</p>
            </article>
            <article class="sync-card active">
              <span>Checklist highlight</span>
              <p data-step-checklist-highlight>${escapeHtml(selected.checklist)}</p>
            </article>
          </div>
        </section>
      </article>

      <aside class="step-properties-panel">
        <div class="panel-header compact">
          <div>
            <p class="eyebrow">Step Properties</p>
            <h3 data-property-step-label>Step ${selected.order}</h3>
          </div>
        </div>
        <div class="property-stack">
          <label class="property-field">
            <span>Section title</span>
            <input data-property-title value="${escapeAttribute(selected.title)}" />
          </label>
          ${propertySelect("Voice", "voice", selected.voice, ["Studio Voice", "Alloy", "Calm Advisor", selected.voice])}
          ${propertySelect("Speed", "speed", selected.speed, ["1.0x", "0.9x", "1.1x", selected.speed])}
          ${propertySelect("Transition", "transition", selected.transition, ["Fade", "None", selected.transition])}
          <label class="property-field">
            <span>Video clip</span>
            <input data-property-video-source value="${escapeAttribute(selected.videoName ?? project.finalVideo?.name ?? "Video pending")}" readonly />
          </label>
          <label class="property-field">
            <span>Duration</span>
            <input data-property-duration value="${escapeAttribute(selected.durationLabel)}" readonly />
          </label>
          <label class="property-field wide">
            <span>Transcript</span>
            <textarea data-property-narration>${escapeHtml(selected.narration)}</textarea>
          </label>
          <label class="property-field wide">
            <span>Caption</span>
            <textarea data-property-caption>${escapeHtml(selected.caption)}</textarea>
          </label>
          <label class="property-field wide">
            <span>SOP</span>
            <textarea data-property-sop>${escapeHtml(selected.sop)}</textarea>
          </label>
          <label class="property-field wide">
            <span>Checklist</span>
            <textarea data-property-checklist>${escapeHtml(selected.checklist)}</textarea>
          </label>
          <label class="property-field wide">
            <span>FAQ</span>
            <textarea data-property-faq>${escapeHtml(selected.faq)}</textarea>
          </label>
          <div class="button-row">
            <button class="secondary-button small" type="button" data-export-video>Export video</button>
            <button class="danger-button small" type="button" data-delete-video-step>Delete section</button>
          </div>
        </div>
      </aside>
    </div>
  `;
}

function renderVideoTimelineStep(step, index, project) {
  const videoUrl = step.clipUrl ?? project.finalVideo?.url ?? "";
  const mediaMode = step.clipUrl ? "clip" : project.finalVideo ? "training" : "missing";
  const seekMs = step.clipUrl ? 0 : step.startMs;
  const videoName = step.videoName ?? project.finalVideo?.name ?? "";

  return `
    <button
      class="workflow-timeline-step ${index === 0 ? "active" : ""}"
      type="button"
      ${index === 0 ? `aria-current="step"` : ""}
      draggable="true"
      data-video-step="${escapeAttribute(step.id)}"
      data-step-label="Step ${escapeAttribute(step.order)}"
      data-step-title="${escapeAttribute(step.title)}"
      data-step-status="${escapeAttribute(step.reviewStatus)}"
      data-step-description="${escapeAttribute(step.description ?? step.instruction)}"
      data-step-expected-result="${escapeAttribute(step.expectedResult ?? step.checklist)}"
      data-step-start-ms="${escapeAttribute(step.startMs)}"
      data-step-end-ms="${escapeAttribute(step.endMs)}"
      data-step-seek-ms="${escapeAttribute(seekMs)}"
      data-step-start-label="${escapeAttribute(step.startLabel)}"
      data-step-end-label="${escapeAttribute(step.endLabel)}"
      data-step-time-range="${escapeAttribute(step.timeRangeLabel)}"
      data-step-duration="${escapeAttribute(step.durationLabel)}"
      data-step-narration="${escapeAttribute(step.narration)}"
      data-step-caption="${escapeAttribute(step.caption)}"
      data-step-sop="${escapeAttribute(step.sop)}"
      data-step-checklist="${escapeAttribute(step.checklist)}"
      data-step-faq="${escapeAttribute(step.faq)}"
      data-step-page-targets="${escapeAttribute((step.pageTargets ?? []).join("\n"))}"
      data-step-voice="${escapeAttribute(step.voice)}"
      data-step-speed="${escapeAttribute(step.speed)}"
      data-step-tone="Professional"
      data-step-language="English"
      data-step-pronunciation=""
      data-step-transition="${escapeAttribute(step.transition)}"
      data-step-pause="0.5 sec"
      data-step-zoom="Auto"
      data-step-highlight="Cursor target"
      data-step-cursor="Standard"
      data-step-video-url="${escapeAttribute(videoUrl)}"
      data-step-video-name="${escapeAttribute(videoName)}"
      data-step-media-mode="${escapeAttribute(mediaMode)}"
    >
      <span class="timeline-step-number">${step.order}</span>
      <span>
        <strong data-step-title-text>${escapeHtml(step.title)}</strong>
        <small data-step-summary>${escapeHtml(step.timeRangeLabel)} · ${escapeHtml(step.clipStatus)}</small>
      </span>
    </button>
  `;
}

function renderEditorTimelineStep(step, index, project) {
  const videoUrl = step.clipUrl ?? step.recordingUrl ?? project.finalVideo?.url ?? "";
  const mediaMode = step.clipUrl || step.recordingUrl ? "clip" : project.finalVideo ? "training" : "missing";
  const seekMs = step.clipUrl || step.recordingUrl ? 0 : step.startMs;
  const videoName = step.videoName ?? project.finalVideo?.name ?? "";
  const confidence = step.reviewStatus === "Approved" ? "High" : "Review";

  return `
    <button
      class="workflow-timeline-step editor-timeline-step ${index === 0 ? "active" : ""}"
      type="button"
      ${index === 0 ? `aria-current="step"` : ""}
      draggable="true"
      data-video-step="${escapeAttribute(step.id)}"
      data-step-label="Step ${escapeAttribute(step.order)}"
      data-step-title="${escapeAttribute(step.title)}"
      data-step-status="${escapeAttribute(step.reviewStatus)}"
      data-step-description="${escapeAttribute(step.description ?? step.instruction)}"
      data-step-expected-result="${escapeAttribute(step.expectedResult ?? step.checklist)}"
      data-step-start-ms="${escapeAttribute(step.startMs)}"
      data-step-end-ms="${escapeAttribute(step.endMs)}"
      data-step-seek-ms="${escapeAttribute(seekMs)}"
      data-step-start-label="${escapeAttribute(step.startLabel)}"
      data-step-end-label="${escapeAttribute(step.endLabel)}"
      data-step-time-range="${escapeAttribute(step.timeRangeLabel)}"
      data-step-duration="${escapeAttribute(step.durationLabel)}"
      data-step-narration="${escapeAttribute(step.narration)}"
      data-step-caption="${escapeAttribute(step.caption)}"
      data-step-sop="${escapeAttribute(step.sop)}"
      data-step-checklist="${escapeAttribute(step.checklist)}"
      data-step-faq="${escapeAttribute(step.faq)}"
      data-step-page-targets="${escapeAttribute((step.pageTargets ?? []).join("\n"))}"
      data-step-voice="${escapeAttribute(step.voice)}"
      data-step-speed="${escapeAttribute(step.speed)}"
      data-step-tone="Professional"
      data-step-language="English"
      data-step-pronunciation=""
      data-step-transition="${escapeAttribute(step.transition)}"
      data-step-pause="0.5 sec"
      data-step-zoom="Auto"
      data-step-highlight="Cursor target"
      data-step-cursor="Standard"
      data-step-video-url="${escapeAttribute(videoUrl)}"
      data-step-video-name="${escapeAttribute(videoName)}"
      data-step-media-mode="${escapeAttribute(mediaMode)}"
    >
      <span class="timeline-step-number">${step.order}</span>
      <span class="editor-step-body">
        <strong data-step-title-text>${escapeHtml(step.title)}</strong>
        <small>${escapeHtml(step.timeRangeLabel)} · ${escapeHtml(step.durationLabel)}</small>
        <span class="editor-step-meta">
          <span>${escapeHtml(step.reviewStatus)}</span>
          <span>${escapeHtml(confidence)} confidence</span>
          <span data-step-summary>${escapeHtml(step.clipStatus)}</span>
        </span>
      </span>
    </button>
  `;
}

function propertySelect(label, key, value, options) {
  const choices = uniqueStrings(options);
  return `
    <label class="property-field">
      <span>${escapeHtml(label)}</span>
      <select data-property-${escapeAttribute(key)}>
        ${choices.map((option) => `
          <option ${option === value ? "selected" : ""}>${escapeHtml(option)}</option>
        `).join("")}
      </select>
    </label>
  `;
}

export function renderSopPage(project) {
  return `
    <article class="document-view">
      <div class="panel-header">
        <div>
          <p class="eyebrow">Derived SOP</p>
          <h2>${escapeHtml(project.title)}</h2>
        </div>
        <div class="button-row">
          <button class="secondary-button small" type="button">Edit</button>
          <button class="secondary-button small" type="button">Copy</button>
          <button class="secondary-button small" type="button">Export</button>
          <button class="secondary-button small" type="button">Print</button>
          <button class="secondary-button small" type="button">Regenerate</button>
        </div>
      </div>
      ${docSection("Purpose", projectPurpose(project))}
      ${docSection("Scope", "This procedure covers the operational workflow shown in the approved training project.")}
      ${docSection("Audience", project.audience)}
      ${docSection("Prerequisites", "Confirm system access, client context, required documents, and review permissions before starting.")}
      ${docSection("Required systems", project.applications.join(", "))}
      ${docSection("Estimated time", formatDuration(project.durationMs))}
      <h3>Step-by-step procedure</h3>
      <ol class="procedure-list">
        ${project.steps.map((step) => `<li><strong>${escapeHtml(step.title)}</strong><p>${escapeHtml(step.instruction)}</p></li>`).join("")}
      </ol>
      ${docSection("Warnings", "Review any step marked Needs Review before publishing. Avoid submitting or approving real transactions from training mode.")}
      ${docSection("Best practices", "Narrate the business purpose of each step and keep client data synthetic in training examples.")}
      ${docSection("Troubleshooting", "If a page layout changes, review the affected step media and advanced locator details in Developer Tools.")}
      ${docSection("Revision history", `Latest training version generated ${formatDate(project.updatedAt)}.`)}
    </article>
  `;
}

export function renderChecklistPage(project) {
  const before = [
    "Confirm client information",
    "Confirm required documents",
    "Open the correct application"
  ];
  const process = project.steps.map((step) => step.title);
  const after = [
    "Confirm submission status",
    "Add Wealthbox note",
    "Create follow-up task"
  ];
  return `
    <div class="checklist-layout">
      ${checklistSection("Before starting", before)}
      ${checklistSection("Process", process)}
      ${checklistSection("After completion", after)}
    </div>
  `;
}

export function renderFaqPage(project, query = "") {
  const faqs = buildFaqItems(project).filter((item) =>
    `${item.question} ${item.answer}`.toLowerCase().includes(query.toLowerCase())
  );
  return `
    <section class="content-panel">
      <div class="panel-header">
        <div>
          <p class="eyebrow">Derived FAQ</p>
          <h2>Frequently asked questions</h2>
        </div>
        <input class="compact-input" data-faq-search placeholder="Search questions" value="${escapeAttribute(query)}" />
      </div>
      <div class="accordion-list">
        ${faqs.map((item) => `
          <details class="accordion-item">
            <summary>${escapeHtml(item.question)}</summary>
            <p>${escapeHtml(item.answer)}</p>
            <small>Related step: ${escapeHtml(item.step)} · ${escapeHtml(item.timestamp)}</small>
          </details>
        `).join("")}
      </div>
    </section>
  `;
}

export function renderTroubleshootingPage(project) {
  const items = buildTroubleshootingItems(project);
  return `
    <section class="content-panel">
      <p class="eyebrow">Derived guide</p>
      <h2>Troubleshooting</h2>
      <div class="issue-list">
        ${items.map((item) => `
          <article class="issue-card">
            <div>${statusBadge(item.severity)}</div>
            <h3>${escapeHtml(item.issue)}</h3>
            <p><strong>Likely cause:</strong> ${escapeHtml(item.cause)}</p>
            <p><strong>Resolution:</strong> ${escapeHtml(item.resolution)}</p>
            <small>Related step: ${escapeHtml(item.step)}</small>
          </article>
        `).join("")}
      </div>
    </section>
  `;
}

export function renderFilesPage(project) {
  const files = project.detail?.artifacts ?? [];
  return `
    <section class="content-panel">
      <p class="eyebrow">Training package files</p>
      <h2>Exports and source materials</h2>
      <p>Files are available for download here. Technical inspection belongs in Developer Tools.</p>
      <div class="friendly-file-grid">
        ${files.map((file) => `
          <a class="friendly-file" href="${escapeAttribute(file.url)}" target="_blank" rel="noreferrer">
            <strong>${escapeHtml(friendlyFileName(file))}</strong>
            <span>${escapeHtml(file.kind.replace(/_/g, " "))} · ${escapeHtml(formatBytes(file.sizeBytes))}</span>
          </a>
        `).join("")}
      </div>
    </section>
  `;
}

export function renderProjectSettingsPage(project) {
  return `
    <section class="content-panel">
      <p class="eyebrow">Project settings</p>
      <h2>${escapeHtml(project.title)}</h2>
      <div class="form-grid">
        ${field("Default audience", project.audience)}
        ${field("Difficulty", project.difficulty)}
        ${field("Category", project.category)}
        ${field("Applications", project.applications.join(", "))}
      </div>
    </section>
  `;
}

export function renderKnowledgePage(projects, query = "") {
  const results = projects.flatMap((project) => knowledgeResultsForProject(project));
  const filtered = results.filter((item) =>
    `${item.title} ${item.section} ${item.answer}`.toLowerCase().includes(query.toLowerCase())
  );

  return `
    <section class="page-heading">
      <div>
        <p class="eyebrow">Knowledge Base</p>
        <h1>Search training knowledge</h1>
        <p>Find answers across SOP sections, workflow steps, FAQs, and video timestamps.</p>
      </div>
    </section>
    <div class="knowledge-search">
      <input data-knowledge-search placeholder="How do I update an AIMS fee?" value="${escapeAttribute(query)}" />
    </div>
    <div class="result-list">
      ${filtered.length ? filtered.map((item) => `
        <a class="result-card" href="/projects/${encodeURIComponent(item.projectId)}/${item.targetTab}" data-link>
          <span>${escapeHtml(item.section)}</span>
          <strong>${escapeHtml(item.title)}</strong>
          <p>${escapeHtml(item.answer)}</p>
          <small>${escapeHtml(item.timestamp)}</small>
        </a>
      `).join("") : renderEmptyState("No matching training content", "Try searching for an application name, workflow step, or common question.")}
    </div>
  `;
}

export function renderPublishedPage(projects) {
  const published = projects.filter((project) =>
    project.status === "Published" || project.status === "Ready to Publish"
  );
  return `
    <section class="page-heading">
      <div>
        <p class="eyebrow">Published</p>
        <h1>Published Training</h1>
        <p>Review released packages and export training assets.</p>
      </div>
    </section>
    <div class="published-list">
      ${published.map((project, index) => `
        <article class="published-item">
          <div>
            <h3>${escapeHtml(project.title)}</h3>
            <p>Version ${index + 1}.0 · ${escapeHtml(project.audience)} · ${escapeHtml(formatDuration(project.durationMs))}</p>
          </div>
          ${statusBadge(project.status === "Published" ? "Published" : "Ready")}
          <span>${escapeHtml(formatDate(project.updatedAt))}</span>
          <a class="secondary-button small" href="/projects/${encodeURIComponent(project.id)}/video" data-link>Preview</a>
          <button class="secondary-button small" type="button">Copy share link</button>
          <button class="secondary-button small" type="button">Export</button>
        </article>
      `).join("")}
    </div>
  `;
}

export function renderSettingsPage() {
  return `
    <section class="page-heading">
      <div>
        <p class="eyebrow">Workspace</p>
        <h1>Settings</h1>
        <p>Manage product defaults and technical diagnostics.</p>
      </div>
    </section>
    <div class="settings-grid">
      <article class="content-panel">
        <h2>Training defaults</h2>
        ${field("Default audience", "Operations team")}
        ${field("Default voice", "Studio Voice")}
        ${field("Default transition", "Fade")}
      </article>
      <article class="content-panel">
        <h2>System Diagnostics</h2>
        <p>Validate configuration, inspect OpenAPI docs, and open the technical dashboard when needed.</p>
        <div class="stacked-actions">
          <a class="secondary-button" href="/api/config/validate" target="_blank" rel="noreferrer">Configuration report</a>
          <a class="secondary-button" href="/api/docs" target="_blank" rel="noreferrer">API documentation</a>
          <a class="secondary-button" href="/developer" data-link>Developer Tools</a>
        </div>
      </article>
    </div>
  `;
}

export function renderDeveloperPage(projects) {
  const project = projects.find((item) => item.source === "artifact") ?? projects[0];
  const detail = project?.detail;

  if (!project || !detail) {
    return renderEmptyState("No developer artifacts available", "Run the pipeline to generate workflow reports and media artifacts.");
  }

  const files = detail.artifacts ?? [];
  return `
    <section class="page-heading developer-heading">
      <div>
        <p class="eyebrow">Advanced</p>
        <h1>Developer Tools</h1>
        <p>Raw workflow JSON, reports, diagnostics, and artifact files for technical review.</p>
      </div>
      <div class="button-row">
        <a class="secondary-button" href="/api/docs" target="_blank" rel="noreferrer">API Documentation</a>
        <a class="secondary-button" href="/api/config/validate" target="_blank" rel="noreferrer">Diagnostics</a>
      </div>
    </section>
    <div class="developer-grid">
      ${developerJsonPanel("Workflow JSON", detail.workflow)}
      ${developerJsonPanel("Execution Report", detail.executionReport)}
      ${developerJsonPanel("Locator Candidates", detail.locatorCandidates ?? { status: "not generated" })}
      ${developerJsonPanel("Timeline JSON", detail.timeline)}
      ${developerJsonPanel("Pipeline Logs", detail.pipelineReport)}
      <article class="content-panel wide">
        <p class="eyebrow">Artifact files</p>
        <h2>${escapeHtml(project.title)}</h2>
        <div class="technical-file-list">
          ${files.map((file) => `
            <a href="${escapeAttribute(file.url)}" target="_blank" rel="noreferrer">
              <strong>${escapeHtml(file.relativePath)}</strong>
              <span>${escapeHtml(file.kind)} · ${escapeHtml(formatBytes(file.sizeBytes))}</span>
            </a>
          `).join("")}
        </div>
      </article>
    </div>
  `;
}

export function renderErrorState(message) {
  return `
    <section class="error-state">
      <h1>Something needs attention</h1>
      <p>${escapeHtml(message)}</p>
      <button class="primary-button" type="button" data-retry>Try again</button>
    </section>
  `;
}

export function renderLoadingState() {
  return `
    <section class="loading-state">
      <div class="loading-bar"><span></span></div>
      <h1>Loading training workspace</h1>
      <p>Preparing projects, video previews, and generated training materials.</p>
    </section>
  `;
}

export function renderEmptyState(title, message) {
  return `
    <div class="empty-state">
      <strong>${escapeHtml(title)}</strong>
      <p>${escapeHtml(message)}</p>
    </div>
  `;
}

function navLink(item, route) {
  const active =
    (item.href === "/" && route.name === "home") ||
    (item.href !== "/" && route.name === item.href.replace("/", ""));
  return `<a class="${active ? "active" : ""}" href="${item.href}" data-link>${escapeHtml(item.label)}</a>`;
}

function summaryCard(label, value) {
  return `
    <article class="summary-card">
      <span>${escapeHtml(label)}</span>
      <strong>${value}</strong>
    </article>
  `;
}

function statusBadge(status) {
  return `<span class="status-badge ${statusClass(status)}">${escapeHtml(status)}</span>`;
}

function sourceOption(title, description) {
  return `
    <label class="source-option">
      <input type="radio" name="sourceType" />
      <span>
        <strong>${escapeHtml(title)}</strong>
        <small>${escapeHtml(description)}</small>
      </span>
    </label>
  `;
}

function field(label, value, type = "input", attributes = "") {
  const id = label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return `
    <label class="field" for="${id}">
      <span>${escapeHtml(label)}</span>
      ${type === "textarea"
        ? `<textarea id="${id}" rows="4" ${attributes}>${escapeHtml(value)}</textarea>`
        : `<input id="${id}" ${attributes} value="${escapeAttribute(value)}" />`}
    </label>
  `;
}

function editorField(label, value, type = "input") {
  return `
    <label class="field editor-field">
      <span>${escapeHtml(label)}</span>
      ${type === "textarea"
        ? `<textarea rows="4">${escapeHtml(value)}</textarea>`
        : `<input value="${escapeAttribute(value)}" />`}
    </label>
  `;
}

function selectField(label, options) {
  return `
    <label class="field">
      <span>${escapeHtml(label)}</span>
      <select>${options.map((option) => `<option>${escapeHtml(option)}</option>`).join("")}</select>
    </label>
  `;
}

function checkOption(label, checked) {
  return `
    <label class="check-option">
      <input type="checkbox" ${checked ? "checked" : ""} />
      <span>${escapeHtml(label)}</span>
    </label>
  `;
}

function progressStage(label, complete, active) {
  return `
    <div class="progress-stage ${complete ? "complete" : ""} ${active ? "active" : ""}">
      <span>${complete ? "Done" : active ? "Now" : "Next"}</span>
      <strong>${escapeHtml(label)}</strong>
    </div>
  `;
}

function assetStatus(label, status) {
  return `
    <div class="asset-status">
      <span>${escapeHtml(label)}</span>
      ${statusBadge(status)}
    </div>
  `;
}

function docSection(title, body) {
  return `
    <section class="doc-section">
      <h3>${escapeHtml(title)}</h3>
      <p>${escapeHtml(body)}</p>
    </section>
  `;
}

function checklistSection(title, items) {
  return `
    <article class="content-panel">
      <h2>${escapeHtml(title)}</h2>
      <div class="checklist-items">
        ${items.map((item) => `
          <label>
            <input type="checkbox" />
            <span>${escapeHtml(item)}</span>
          </label>
        `).join("")}
      </div>
    </article>
  `;
}

function developerJsonPanel(title, value) {
  return `
    <article class="content-panel developer-panel">
      <p class="eyebrow">${escapeHtml(title)}</p>
      <pre class="json-block">${escapeHtml(JSON.stringify(value ?? {}, null, 2))}</pre>
    </article>
  `;
}

function buildFaqItems(project) {
  const seedSteps = project.steps.slice(0, 6);
  const items = seedSteps.map((step) => ({
    question: `What should I confirm before "${step.title}"?`,
    answer: `Confirm you are in ${step.application} and that the previous step is complete before continuing.`,
    step: step.title,
    timestamp: step.timeline ? formatDuration(step.timeline.startMs) : "Timestamp pending"
  }));

  return items.length
    ? items
    : [
        {
          question: "When will FAQs be available?",
          answer: "FAQs are derived after workflow steps are generated.",
          step: "Workflow setup",
          timestamp: "Timestamp pending"
        }
      ];
}

function buildTroubleshootingItems(project) {
  return project.steps.slice(0, 5).map((step) => ({
    issue: `${step.title} does not match the screen`,
    cause: "The application layout or button label may have changed.",
    resolution: "Review the step media and regenerate the step if the screen has changed.",
    step: step.title,
    severity: step.reviewStatus === "Approved" ? "Low" : "Medium"
  }));
}

function knowledgeResultsForProject(project) {
  return [
    {
      projectId: project.id,
      targetTab: "sop",
      section: "SOP",
      title: project.title,
      answer: projectPurpose(project),
      timestamp: "SOP overview"
    },
    ...project.steps.slice(0, 4).map((step) => ({
      projectId: project.id,
      targetTab: "steps",
      section: "Workflow step",
      title: step.title,
      answer: step.instruction,
      timestamp: step.timeline ? formatDuration(step.timeline.startMs) : "Timestamp pending"
    }))
  ];
}

function projectStatus(status, generatedAssets) {
  if (status === "failed") {
    return "Needs Review";
  }

  const completeAssets = generatedAssets.filter((asset) => asset.status === "Complete").length;
  if (completeAssets >= 5) {
    return "Ready to Publish";
  }
  if (completeAssets >= 2) {
    return "Needs Review";
  }

  return "Draft";
}

function projectPurpose(project) {
  return `Train ${project.audience.toLowerCase()} to complete ${project.title} using ${project.applications.join(", ")} with consistent review quality.`;
}

function instructionFromStep(step) {
  if (step.narration) {
    return step.narration;
  }

  switch (step.action?.type) {
    case "goto":
      return "Open the required application page.";
    case "fill":
      return "Enter the required training value.";
    case "click":
      return "Select the correct control.";
    case "assertVisible":
      return "Confirm the expected information is visible.";
    case "wait":
      return "Pause until the page is ready.";
    default:
      return "Complete this workflow step.";
  }
}

function checklistForStep(title) {
  return `Confirm "${title}" is complete before moving to the next workflow step.`;
}

function faqForStep(title, application) {
  const app = application ?? "the application";
  return `What should I confirm before "${title}"? Confirm you are in ${app} and the previous step is complete.`;
}

function warningForStep(step) {
  if (step.risk === "high") {
    return "High-risk step. Requires manual approval before execution.";
  }
  if (step.risk === "review") {
    return "Review this step before publishing the training package.";
  }
  return "";
}

function tipForStep(step) {
  if (step.action?.type === "assertVisible") {
    return "Use this checkpoint to verify the trainee is on the correct screen.";
  }
  return "Keep narration focused on what the operator should notice.";
}

function humanizeAction(actionType, narration, index) {
  if (narration) {
    return sentenceTitle(narration);
  }

  return `${titleize(actionType)} step ${index + 1}`;
}

function locatorSummary(locator) {
  if (!locator) {
    return "No locator needed";
  }

  if (locator.type === "role") {
    return `Role: ${locator.role}${locator.name ? ` named ${locator.name}` : ""}`;
  }

  if (locator.type === "css") {
    return "CSS selector";
  }

  return titleize(locator.type);
}

function friendlyFileName(file) {
  switch (file.kind) {
    case "final_video":
      return "Final training video";
    case "captions":
      return "Captions";
    case "voice_manifest":
      return "Narration manifest";
    case "voice_audio":
      return "Narration audio";
    case "recording":
      return "Browser recording";
    case "workflow":
      return "Workflow source";
    default:
      return titleize(file.name.replace(/\.[^.]+$/, ""));
  }
}

function findArtifact(detail, kind) {
  return artifactsByKind(detail, kind)[0];
}

function artifactsByKind(detail, kind) {
  return (detail?.artifacts ?? []).filter((artifact) => artifact.kind === kind);
}

function artifactForPath(detail, artifactPath, kind) {
  if (!artifactPath) {
    return undefined;
  }

  const normalizedPath = normalizeArtifactPath(artifactPath);
  const basename = baseNameFromPath(normalizedPath);
  const artifacts = detail?.artifacts ?? [];

  return artifacts.find((artifact) => {
    if (kind && artifact.kind !== kind) {
      return false;
    }

    const artifactRelativePath = normalizeArtifactPath(artifact.relativePath);
    return (
      artifactRelativePath === normalizedPath ||
      artifactRelativePath.endsWith(`/${normalizedPath}`) ||
      artifactRelativePath.endsWith(`/${basename}`) ||
      artifact.name === basename
    );
  });
}

function normalizeArtifactPath(value) {
  return String(value ?? "").replace(/\\/g, "/");
}

function baseNameFromPath(value) {
  return normalizeArtifactPath(value).split("/").filter(Boolean).pop() ?? "";
}

function categoryFromApplication(application) {
  if (!application) {
    return "Workflow Training";
  }
  if (/wealthbox|crm/i.test(application)) {
    return "CRM Workflow";
  }
  return "Operations";
}

function difficultyFromSteps(stepCount) {
  if (stepCount >= 16) {
    return "Advanced";
  }
  if (stepCount >= 8) {
    return "Intermediate";
  }
  return "Easy";
}

function numberValue(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function stringValue(value) {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function uniqueStrings(values) {
  return [...new Set(values.filter(Boolean))];
}

function initials(value) {
  return String(value)
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.slice(0, 1).toUpperCase())
    .join("") || "AI";
}

function sentenceTitle(value) {
  return String(value).replace(/[.?!]\s*$/, "");
}

function titleize(value) {
  return String(value)
    .replace(/[-_]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}

function statusClass(status) {
  return String(status).toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

function numberPercent(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(number)));
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Recently updated";
  }

  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  }).format(date);
}

function formatDuration(durationMs) {
  const number = Number(durationMs);
  if (!Number.isFinite(number) || number <= 0) {
    return "Duration pending";
  }

  const minutes = Math.floor(number / 60000);
  const seconds = Math.round((number % 60000) / 1000);

  if (minutes <= 0) {
    return `${seconds}s`;
  }

  return seconds ? `${minutes}m ${seconds}s` : `${minutes}m`;
}

function formatTimestamp(durationMs) {
  const number = Number(durationMs);
  const totalSeconds = Number.isFinite(number)
    ? Math.max(0, Math.floor(number / 1000))
    : 0;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const paddedSeconds = String(seconds).padStart(2, "0");
  const paddedMinutes = String(minutes).padStart(hours ? 2 : 1, "0");

  return hours
    ? `${hours}:${paddedMinutes}:${paddedSeconds}`
    : `${paddedMinutes}:${paddedSeconds}`;
}

function formatSpeakingRate(value) {
  const rate = numberValue(value) ?? 1;
  return `${rate.toFixed(1)}x`;
}

function formatBytes(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return "0 B";
  }

  const units = ["B", "KB", "MB", "GB"];
  let size = number;
  let index = 0;

  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }

  return `${size.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/'/g, "&#39;");
}
