import {
  buildProjectViewModels,
  renderAppShell,
  renderDeveloperPage,
  renderEmptyState,
  renderErrorState,
  renderHomePage,
  renderKnowledgePage,
  renderLoadingState,
  renderNewTrainingPage,
  renderProcessingPage,
  renderProjectWorkspace,
  renderProjectsPage,
  renderPublishedPage,
  renderSettingsPage,
  routeToView
} from "./product.mjs";

const api = createApiClient("/api");
const LOCAL_PROJECTS_KEY = "ai-training-studio.local-projects";
const NEW_TRAINING_DRAFT_KEY = "ai-training-studio.new-training-draft";
const MAX_LOCAL_PROJECTS = 25;
const KNOWN_TRAINING_APPS = [
  "Wealthbox",
  "Athene",
  "AIMS",
  "Brighthouse",
  "WebCapture",
  "Custodian Portal",
  "CRM"
];
const KNOWN_TRAINING_APP_TARGETS = {
  Wealthbox: "https://wealthbox.com",
  Athene: "https://www.athene.com",
  AIMS: "https://aims.achievable.com",
  Brighthouse: "https://www.brighthousefinancial.com",
  WebCapture: "https://www.webcapture.com"
};

const state = {
  loading: true,
  error: undefined,
  projectSummaries: [],
  detailsByProject: {},
  localProjects: loadLocalTrainingProjects(),
  projects: [],
  knowledgeQuery: "",
  faqQuery: ""
};

const recordingState = {
  recorder: undefined,
  stream: undefined,
  chunks: [],
  objectUrl: "",
  fileName: ""
};

const app = document.querySelector("#app");

window.addEventListener("popstate", () => {
  render();
});

document.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target : undefined;
  const link = target?.closest("[data-link]");

  if (!link || link.target === "_blank") {
    return;
  }

  const url = new URL(link.href, window.location.origin);
  if (url.origin !== window.location.origin) {
    return;
  }

  event.preventDefault();
  navigate(url.pathname);
});

document.addEventListener("input", (event) => {
  const target = event.target instanceof Element ? event.target : undefined;

  if (target?.matches("[data-knowledge-search]")) {
    state.knowledgeQuery = event.target.value;
    render();
  }

  if (target?.matches("[data-faq-search]")) {
    state.faqQuery = event.target.value;
    render();
  }

  const newTrainingForm = target?.closest("[data-new-training-form]");
  if (newTrainingForm instanceof HTMLElement) {
    if (target?.matches("[data-new-transcript]")) {
      newTrainingForm.dataset.transcriptAnalyzed = "false";
    }
    if (target?.matches("[data-new-title]")) {
      newTrainingForm.dataset.titleTouched = getControlValue(newTrainingForm, "[data-new-title]") ? "true" : "false";
    }
    updateTranscriptStatus(newTrainingForm);
    updateNewTrainingPageTargets(newTrainingForm);
    updateNewTrainingReadiness(newTrainingForm);
    persistNewTrainingDraft(newTrainingForm);
  }

  const workspace = target?.closest("[data-video-workspace]");
  if (workspace instanceof HTMLElement) {
    updateActiveStepFromField(workspace, target);
  }
});

document.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target : undefined;

  if (target?.matches("[data-retry]")) {
    void load();
  }

  const newTrainingForm = target?.closest("[data-new-training-form]");
  if (newTrainingForm instanceof HTMLElement) {
    if (target?.matches("[data-build-training-steps]")) {
      event.preventDefault();
      buildNewTrainingSections(newTrainingForm);
    }

    const deleteButton = target?.closest("[data-new-step-delete]");
    if (deleteButton instanceof HTMLElement) {
      event.preventDefault();
      deleteDraftTrainingSection(deleteButton);
    }

    if (target?.matches("[data-create-training]")) {
      event.preventDefault();
      createTrainingPage(newTrainingForm);
    }

    if (target?.matches("[data-open-new-training-page-target]")) {
      event.preventDefault();
      openNewTrainingPageTarget(newTrainingForm);
    }

    if (target?.matches("[data-confirm-new-training-access]")) {
      event.preventDefault();
      confirmNewTrainingAccess(newTrainingForm);
    }

    if (target?.matches("[data-add-new-training-step]")) {
      event.preventDefault();
      addNewTrainingStep(newTrainingForm);
    }

    if (target?.matches("[data-clear-new-transcript]")) {
      event.preventDefault();
      clearNewTrainingTranscript(newTrainingForm);
    }

    const placeholderSource = target?.closest("[data-import-source-placeholder]");
    if (placeholderSource instanceof HTMLElement) {
      event.preventDefault();
      setText(
        newTrainingForm,
        "[data-new-training-status]",
        `${placeholderSource.dataset.importSourcePlaceholder} import will connect here. Paste or upload the transcript for now.`
      );
    }
  }

  const stepButton = target?.closest("[data-video-step]");
  if (stepButton instanceof HTMLElement) {
    event.preventDefault();
    const workspace = stepButton.closest("[data-video-workspace]");
    if (workspace instanceof HTMLElement) {
      selectVideoStep(workspace, stepButton, { seek: true });
    }
  }

  const syncedStepButton = target?.closest("[data-video-step-sync]");
  if (syncedStepButton instanceof HTMLElement) {
    event.preventDefault();
    const workspace = syncedStepButton.closest("[data-video-workspace]");
    const stepId = syncedStepButton.dataset.videoStepSync;
    const matchingStep = workspace instanceof HTMLElement && stepId
      ? getVideoSteps(workspace).find((step) => step.dataset.videoStep === stepId)
      : undefined;
    if (workspace instanceof HTMLElement && matchingStep instanceof HTMLElement) {
      selectVideoStep(workspace, matchingStep, { seek: true });
    }
  }

  const workspace = target?.closest("[data-video-workspace]");
  if (!(workspace instanceof HTMLElement)) {
    return;
  }

  if (target?.matches("[data-add-video-step]")) {
    event.preventDefault();
    addVideoStep(workspace);
  }

  if (target?.matches("[data-merge-video-step]")) {
    event.preventDefault();
    mergeActiveVideoStep(workspace);
  }

  if (target?.matches("[data-split-video-step]")) {
    event.preventDefault();
    splitActiveVideoStep(workspace);
  }

  if (target?.matches("[data-delete-video-step]")) {
    event.preventDefault();
    deleteActiveVideoStep(workspace);
  }

  if (target?.matches("[data-export-transcript]")) {
    event.preventDefault();
    exportTranscript(workspace);
  }

  if (target?.matches("[data-export-match-map]")) {
    event.preventDefault();
    exportMatchMap(workspace);
  }

  if (target?.matches("[data-export-video]")) {
    event.preventDefault();
    exportActiveVideo(workspace);
  }

  if (target?.matches("[data-open-page-target]")) {
    event.preventDefault();
    openDetectedPage(workspace);
  }

  if (target?.matches("[data-start-recording]")) {
    event.preventDefault();
    void startScreenRecording(workspace);
  }

  if (target?.matches("[data-stop-recording]")) {
    event.preventDefault();
    stopScreenRecording(workspace);
  }

  if (target?.matches("[data-regenerate-step]")) {
    event.preventDefault();
    regenerateActiveEditorStep(workspace);
  }

  if (target?.matches("[data-preview-voice]")) {
    event.preventDefault();
    previewActiveStepVoice(workspace);
  }

  if (target?.matches("[data-reset-ai-suggestions]")) {
    event.preventDefault();
    resetActiveStepAiSuggestions(workspace);
  }
});

let draggedTimelineStep;

document.addEventListener("dragstart", (event) => {
  const target = event.target instanceof Element ? event.target : undefined;
  const step = target?.closest("[data-video-step]");
  if (step instanceof HTMLElement) {
    draggedTimelineStep = step;
    event.dataTransfer?.setData("text/plain", step.dataset.videoStep ?? "");
    event.dataTransfer?.setDragImage(step, 12, 12);
  }
});

document.addEventListener("dragover", (event) => {
  const target = event.target instanceof Element ? event.target : undefined;
  if (target?.closest("[data-video-step]") && draggedTimelineStep) {
    event.preventDefault();
  }
});

document.addEventListener("drop", (event) => {
  const target = event.target instanceof Element ? event.target : undefined;
  const dropTarget = target?.closest("[data-video-step]");
  if (!(draggedTimelineStep instanceof HTMLElement) || !(dropTarget instanceof HTMLElement)) {
    draggedTimelineStep = undefined;
    return;
  }

  const workspace = dropTarget.closest("[data-video-workspace]");
  const sourceWorkspace = draggedTimelineStep.closest("[data-video-workspace]");
  if (!(workspace instanceof HTMLElement) || workspace !== sourceWorkspace || draggedTimelineStep === dropTarget) {
    draggedTimelineStep = undefined;
    return;
  }

  event.preventDefault();
  const rect = dropTarget.getBoundingClientRect();
  const insertAfter = event.clientY > rect.top + rect.height / 2;
  dropTarget.parentElement?.insertBefore(
    draggedTimelineStep,
    insertAfter ? dropTarget.nextElementSibling : dropTarget
  );
  renumberVideoSteps(workspace);
  selectVideoStep(workspace, draggedTimelineStep, { seek: false });
  setText(workspace, "[data-recording-status]", "Workflow steps reordered.");
  draggedTimelineStep = undefined;
});

document.addEventListener("change", (event) => {
  const target = event.target instanceof Element ? event.target : undefined;
  const newTrainingForm = target?.closest("[data-new-training-form]");

  if (
    newTrainingForm instanceof HTMLElement &&
    target instanceof HTMLInputElement &&
    target.matches("[data-new-transcript-file]")
  ) {
    const file = target.files?.[0];
    if (file) {
      void importNewTrainingTranscript(newTrainingForm, file).finally(() => {
        target.value = "";
      });
    }
    return;
  }

  const workspace = target?.closest("[data-video-workspace]");
  if (!(workspace instanceof HTMLElement)) {
    return;
  }

  if (target instanceof HTMLInputElement && target.matches("[data-import-video]")) {
    const file = target.files?.[0];
    if (file) {
      importVideoForActiveStep(workspace, file);
      target.value = "";
    }
  }

  if (target instanceof HTMLInputElement && target.matches("[data-import-transcript]")) {
    const file = target.files?.[0];
    if (file) {
      void importTranscript(workspace, file).finally(() => {
        target.value = "";
      });
    }
  }

  updateActiveStepFromField(workspace, target);
});

void load();

async function load() {
  state.loading = true;
  state.error = undefined;
  render();

  try {
    const { projects } = await api.listProjects();
    const detailsByProject = {};

    await Promise.all(
      (projects ?? []).map(async (project) => {
        const runId = project.latestRun?.runId;
        if (!runId) {
          return;
        }

        detailsByProject[project.id] = await api.getRunDetail(project.id, runId);
      })
    );

    state.projectSummaries = projects ?? [];
    state.detailsByProject = detailsByProject;
    state.localProjects = loadLocalTrainingProjects();
    state.projects = mergeProjectLists(
      state.localProjects,
      buildProjectViewModels(state.projectSummaries, detailsByProject)
    );
    state.loading = false;
    render();
  } catch (error) {
    state.loading = false;
    state.error = error instanceof Error ? error.message : String(error);
    render();
  }
}

function render() {
  const route = routeToView(window.location.pathname);
  const content = state.loading
    ? renderLoadingState()
    : state.error
      ? renderErrorState(state.error)
      : renderRoute(route);
  const projectTitle =
    route.name === "project"
      ? state.projects.find((project) => project.id === route.projectId)?.title
      : "";

  app.innerHTML = renderAppShell({
    route,
    content,
    projectTitle
  });
  initializeNewTrainingPage();
  initializeVideoWorkspace();
}

function renderRoute(route) {
  switch (route.name) {
    case "home":
      return renderHomePage(state.projects);
    case "projects":
      return renderProjectsPage(state.projects);
    case "project":
      return renderProjectWorkspace(
        state.projects.find((project) => project.id === route.projectId),
        route.tab,
        {
          faqQuery: state.faqQuery
        }
      );
    case "new":
      return renderNewTrainingPage();
    case "processing":
      return renderProcessingPage(state.projects);
    case "knowledge":
      return renderKnowledgePage(state.projects, state.knowledgeQuery);
    case "published":
      return renderPublishedPage(state.projects);
    case "settings":
      return renderSettingsPage();
    case "developer":
      return renderDeveloperPage(state.projects);
    default:
      return renderEmptyState("Page not found", "Choose a destination from the navigation.");
  }
}

function navigate(pathname) {
  if (window.location.pathname !== pathname) {
    window.history.pushState({}, "", pathname);
  }
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function initializeNewTrainingPage() {
  const form = document.querySelector("[data-new-training-form]");
  if (form instanceof HTMLElement) {
    const restored = restoreNewTrainingDraft(form);
    updateTranscriptStatus(form);
    updateNewTrainingPageTargets(form);
    updateNewTrainingAccessState(form);
    updateNewTrainingReadiness(form);
    if (restored && form.dataset.accessConfirmed !== "true") {
      const hasSteps = form.querySelectorAll("[data-draft-section]").length > 0;
      const hasWebsite = extractNewTrainingTargets(form).length > 0;
      setText(
        form,
        "[data-new-training-status]",
        form.dataset.browserOpened === "true" && hasWebsite
          ? "Draft restored. Log in on the website, then confirm access."
          : hasSteps
            ? "Draft restored. Review steps before recording."
            : "Draft restored. Analyze transcript when ready."
      );
    }
  }
}

function buildNewTrainingSections(form) {
  const transcript = getControlValue(form, "[data-new-transcript]");
  const sections = parseDraftTrainingSections(transcript);
  const list = form.querySelector("[data-new-step-list]");

  if (!(list instanceof HTMLElement)) {
    return;
  }

  list.replaceChildren();
  if (!sections.length) {
    appendDraftEmptyState(list);
    setText(form, "[data-new-training-status]", "Paste or import transcript text first.");
    form.dataset.transcriptAnalyzed = "false";
    updateNewTrainingPageTargets(form);
    updateNewTrainingReadiness(form);
    persistNewTrainingDraft(form);
    return;
  }

  sections.forEach((section, index) => {
    list.append(createDraftSectionItem(section, index));
  });
  form.dataset.transcriptAnalyzed = "true";
  applySuggestedTrainingMetadata(form, getDraftTrainingSections(form));
  updateTranscriptStatus(form);
  updateNewTrainingPageTargets(form);
  updateNewTrainingReadiness(form);
  persistNewTrainingDraft(form);
  const pages = extractNewTrainingTargets(form);
  setText(
    form,
    "[data-new-training-status]",
    pages.length
      ? `${sections.length} sections ready. ${pages.length} webpage${pages.length === 1 ? "" : "s"} detected for recording.`
      : `${sections.length} sections ready. Add full URLs in the steps to open webpages for recording.`
  );
}

async function importNewTrainingTranscript(form, file) {
  setText(form, "[data-new-training-status]", `Importing transcript: ${file.name}`);
  let text;
  try {
    const result = await api.extractTranscript(file);
    text = result.text;
  } catch (error) {
    if (isTextTranscriptFile(file)) {
      text = await file.text();
    } else {
      setText(form, "[data-new-training-status]", error instanceof Error ? error.message : String(error));
      return;
    }
  }

  setControlValue(form, "[data-new-transcript]", text);
  buildNewTrainingSections(form);
  const pages = extractNewTrainingTargets(form);
  setText(
    form,
    "[data-new-training-status]",
    pages.length
      ? `Imported ${file.name}. ${pages.length} webpage${pages.length === 1 ? "" : "s"} ready for recording.`
      : `Imported ${file.name}. Add full URLs in the steps if this training needs webpage access.`
  );
}

function deleteDraftTrainingSection(deleteButton) {
  const section = deleteButton.closest("[data-draft-section]");
  const list = deleteButton.closest("[data-new-step-list]");

  if (!(section instanceof HTMLElement) || !(list instanceof HTMLElement)) {
    return;
  }

  section.remove();
  renumberDraftTrainingSections(list);
  const remaining = list.querySelectorAll("[data-draft-section]").length;
  if (!remaining) {
    appendDraftEmptyState(list);
  }

  const form = list.closest("[data-new-training-form]");
  if (form instanceof HTMLElement) {
    updateNewTrainingPageTargets(form);
    updateNewTrainingReadiness(form);
    persistNewTrainingDraft(form);
    setText(
      form,
      "[data-new-training-status]",
      remaining
        ? `${remaining} sections remain.`
        : "All sections removed. Add transcript text before creating."
    );
  }
}

function createTrainingPage(form) {
  let sections = getDraftTrainingSections(form);

  if (!sections.length) {
    buildNewTrainingSections(form);
    sections = getDraftTrainingSections(form);
  }

  if (!sections.length) {
    setText(form, "[data-new-training-status]", "Add at least one section before creating the page.");
    return;
  }

  if (form.dataset.accessConfirmed !== "true") {
    setText(form, "[data-new-training-status]", "Confirm website access before starting guided recording.");
    return;
  }

  applySuggestedTrainingMetadata(form, sections);
  const title = getControlValue(form, "[data-new-title]") || inferTrainingTitle(form, sections);
  const project = createLocalTrainingProject({
    title,
    createdBy: getControlValue(form, "[data-new-created-by]") || "Training Studio",
    category: "Workflow Training",
    audience: "Operations team",
    applications: inferApplicationsFromSections(sections),
    description: getControlValue(form, "[data-new-description]"),
    sections
  });

  const localProjects = [
    project,
    ...loadLocalTrainingProjects().filter((item) => item.id !== project.id)
  ].slice(0, MAX_LOCAL_PROJECTS);

  saveLocalTrainingProjects(localProjects);
  state.localProjects = localProjects;
  state.projects = mergeProjectLists(
    state.localProjects,
    buildProjectViewModels(state.projectSummaries, state.detailsByProject)
  );
  clearStoredNewTrainingDraft();
  setText(form, "[data-new-training-status]", `Created video editor for ${project.title}.`);
  navigate(`/projects/${encodeURIComponent(project.id)}/video`);
}

function updateTranscriptStatus(form) {
  const transcript = getControlValue(form, "[data-new-transcript]");
  const words = transcript.split(/\s+/).filter(Boolean).length;
  setText(
    form,
    "[data-transcript-status]",
    words
      ? `Transcript detected (${words} word${words === 1 ? "" : "s"})`
      : "Waiting for transcript."
  );
}

function clearNewTrainingTranscript(form) {
  setControlValue(form, "[data-new-transcript]", "");
  form.dataset.transcriptAnalyzed = "false";
  form.dataset.accessConfirmed = "false";
  form.dataset.titleTouched = "false";
  const list = form.querySelector("[data-new-step-list]");
  if (list instanceof HTMLElement) {
    list.replaceChildren();
    appendDraftEmptyState(list);
  }
  updateTranscriptStatus(form);
  updateNewTrainingPageTargets(form);
  updateNewTrainingAccessState(form);
  updateNewTrainingReadiness(form);
  clearStoredNewTrainingDraft();
  setText(form, "[data-new-training-status]", "Import a transcript to begin.");
}

function addNewTrainingStep(form) {
  const list = form.querySelector("[data-new-step-list]");
  if (!(list instanceof HTMLElement)) {
    return;
  }

  const empty = list.querySelector(".empty-copy");
  empty?.remove();
  const count = list.querySelectorAll("[data-draft-section]").length;
  list.append(createDraftSectionItem("Describe the next workflow action.", count));
  form.dataset.transcriptAnalyzed = "true";
  renumberDraftTrainingSections(list);
  updateNewTrainingReadiness(form);
  persistNewTrainingDraft(form);
  setText(form, "[data-new-training-status]", `${count + 1} workflow steps approved.`);
}

function confirmNewTrainingAccess(form) {
  form.dataset.accessConfirmed = "true";
  updateNewTrainingAccessState(form);
  updateNewTrainingReadiness(form);
  persistNewTrainingDraft(form);
  setText(form, "[data-new-training-status]", "Ready to record. Start guided recording when you are ready.");
}

function createDraftSectionItem(text, index) {
  const titleText = draftStepTitle(text, index);
  const section = document.createElement("article");
  section.className = "draft-step-item";
  section.dataset.draftSection = "";

  const number = document.createElement("span");
  number.className = "timeline-step-number";
  number.dataset.draftSectionNumber = "";
  number.textContent = String(index + 1);

  const fields = document.createElement("div");
  fields.className = "draft-step-fields";

  const titleLabel = document.createElement("label");
  titleLabel.className = "property-field";
  const titleCaption = document.createElement("span");
  titleCaption.textContent = "Action";
  const title = document.createElement("input");
  title.dataset.draftSectionTitle = "";
  title.value = titleText;
  titleLabel.append(titleCaption, title);

  const appLabel = document.createElement("label");
  appLabel.className = "property-field";
  const appCaption = document.createElement("span");
  appCaption.textContent = "Webpage or application";
  const app = document.createElement("input");
  app.dataset.draftSectionApplication = "";
  const targets = extractWebTargets(text);
  const mentionedApps = extractMentionedWebApps(text);
  app.value = targets[0] ?? mentionedApps[0] ?? "Application pending";
  appLabel.append(appCaption, app);

  const textLabel = document.createElement("label");
  textLabel.className = "property-field";
  const textCaption = document.createElement("span");
  textCaption.textContent = "Narration";
  const body = document.createElement("textarea");
  body.dataset.draftSectionText = "";
  body.value = text;
  textLabel.append(textCaption, body);

  const expectedLabel = document.createElement("label");
  expectedLabel.className = "property-field";
  const expectedCaption = document.createElement("span");
  expectedCaption.textContent = "Expected result";
  const expected = document.createElement("input");
  expected.dataset.draftSectionExpected = "";
  expected.value = expectedResultFromText(titleText);
  expectedLabel.append(expectedCaption, expected);

  fields.append(titleLabel, appLabel, textLabel, expectedLabel);
  if (targets.length) {
    const targetSummary = document.createElement("small");
    targetSummary.className = "draft-step-target";
    targetSummary.textContent = `Webpage: ${targets.join(", ")}`;
    fields.append(targetSummary);
  }

  const deleteButton = document.createElement("button");
  deleteButton.className = "danger-button small";
  deleteButton.type = "button";
  deleteButton.dataset.newStepDelete = "";
  deleteButton.textContent = "Delete";

  section.append(number, fields, deleteButton);
  return section;
}

function getDraftTrainingSections(form) {
  return [...form.querySelectorAll("[data-draft-section]")]
    .filter((section) => section instanceof HTMLElement)
    .map((section, index) => {
      const narration = getControlValue(section, "[data-draft-section-text]").trim();
      const title = getControlValue(section, "[data-draft-section-title]").trim() || draftStepTitle(narration, index);
      return {
        title,
        narration,
        application: getControlValue(section, "[data-draft-section-application]").trim(),
        expectedResult: getControlValue(section, "[data-draft-section-expected]").trim(),
        pageTargets: extractWebTargets(narration)
      };
    })
    .filter((section) => section.narration || section.title);
}

function applySuggestedTrainingMetadata(form, sections) {
  const currentTitle = getControlValue(form, "[data-new-title]");
  const canSuggestTitle =
    form.dataset.titleTouched !== "true" ||
    !currentTitle ||
    /^(?:client search workflow|new training draft)$/i.test(currentTitle);
  if (canSuggestTitle) {
    setControlValue(form, "[data-new-title]", inferTrainingTitle(form, sections));
    form.dataset.titleTouched = "false";
  }

  const description = getControlValue(form, "[data-new-description]");
  if (!description || /^AI-generated workflow training from an imported transcript\.$/i.test(description)) {
    const app = inferPrimaryApplication(form, sections);
    setControlValue(
      form,
      "[data-new-description]",
      `Guided workflow training generated from the imported transcript${app ? ` for ${app}` : ""}.`
    );
  }
}

function inferTrainingTitle(form, sections) {
  const transcript = getControlValue(form, "[data-new-transcript]");
  const intent = transcript.match(/\b(?:show you how to|walk through how to|learn how to|how to)\s+([^.\n]+)/i)?.[1];
  const intentTitle = cleanTrainingTitle(intent);
  if (intentTitle) {
    return intentTitle;
  }

  const sectionTitle = sections
    .map((section) => section.title || section.narration)
    .find((value) => value && !/^open\s+(?:https?:\/\/|www\.|[a-z0-9.-]+\.[a-z]{2,})/i.test(stripStepPrefix(value)));
  const cleanedSectionTitle = cleanTrainingTitle(sectionTitle);
  if (cleanedSectionTitle) {
    return cleanedSectionTitle;
  }

  const app = inferPrimaryApplication(form, sections);
  return app ? `${app} Training` : "New Training";
}

function inferPrimaryApplication(form, sections) {
  const joined = [
    getControlValue(form, "[data-new-transcript]"),
    sections.map((section) => `${section.title} ${section.narration} ${section.application}`).join("\n")
  ].join("\n");
  const mentionedApp = extractMentionedWebApps(joined)[0];
  if (mentionedApp) {
    return mentionedApp;
  }

  const target = extractWebTargets(joined)[0];
  return target ? detectedWebsiteName(target) : "";
}

function cleanTrainingTitle(value) {
  const stripped = stripStepPrefix(value)
    .replace(/\b(?:in|on|using|inside)\s+(?:your\s+)?browser\b.*$/i, "")
    .replace(/\b(?:for example|e\.g\.).*$/i, "")
    .replace(/\bhttps?:\/\/\S+/gi, "")
    .replace(/\bwww\.\S+/gi, "")
    .replace(/[.?!]\s*$/g, "")
    .trim();

  if (!stripped || stripped.length < 3) {
    return "";
  }

  const title = titleizeLocal(stripped);
  return title.length > 72 ? `${title.slice(0, 69).trim()}...` : title;
}

function stripStepPrefix(value) {
  return String(value ?? "")
    .replace(/^\s*(?:[-*]|\d+[.)]|Step\s+\d+[:.)-]?)\s*/i, "")
    .replace(/^(?:first|next|then|after that|finally|from here),?\s*/i, "")
    .replace(/^(?:click|select|open|enter|type|review|confirm|use|navigate to|go to|search|create|upload|save|submit)\s+/i, "")
    .trim();
}

function restoreNewTrainingDraft(form) {
  const draft = readNewTrainingDraft();
  if (!draft) {
    return false;
  }

  setControlValue(form, "[data-new-title]", draft.title);
  setControlValue(form, "[data-new-created-by]", draft.createdBy);
  setControlValue(form, "[data-new-description]", draft.description);
  setControlValue(form, "[data-new-transcript]", draft.transcript);
  form.dataset.transcriptAnalyzed = draft.transcriptAnalyzed ? "true" : "false";
  form.dataset.browserOpened = draft.browserOpened ? "true" : "false";
  form.dataset.accessConfirmed = draft.accessConfirmed ? "true" : "false";
  form.dataset.titleTouched = draft.titleTouched ? "true" : "false";

  const list = form.querySelector("[data-new-step-list]");
  if (list instanceof HTMLElement && Array.isArray(draft.sections) && draft.sections.length) {
    restoreDraftTrainingSections(list, draft.sections);
    form.dataset.transcriptAnalyzed = "true";
  }

  return true;
}

function restoreDraftTrainingSections(list, sections) {
  list.replaceChildren();
  sections.forEach((section, index) => {
    const item = createDraftSectionItem(section.narration || section.title || "Describe the workflow action.", index);
    setControlValue(item, "[data-draft-section-title]", section.title);
    setControlValue(item, "[data-draft-section-application]", section.application);
    setControlValue(item, "[data-draft-section-text]", section.narration);
    setControlValue(item, "[data-draft-section-expected]", section.expectedResult);
    list.append(item);
  });
  renumberDraftTrainingSections(list);
}

function persistNewTrainingDraft(form) {
  try {
    window.localStorage.setItem(
      NEW_TRAINING_DRAFT_KEY,
      JSON.stringify({
        title: getControlValue(form, "[data-new-title]"),
        createdBy: getControlValue(form, "[data-new-created-by]"),
        description: getControlValue(form, "[data-new-description]"),
        transcript: getControlValue(form, "[data-new-transcript]"),
        transcriptAnalyzed: form.dataset.transcriptAnalyzed === "true",
        browserOpened: form.dataset.browserOpened === "true",
        accessConfirmed: form.dataset.accessConfirmed === "true",
        titleTouched: form.dataset.titleTouched === "true",
        sections: getDraftTrainingSections(form)
      })
    );
  } catch {
    // The draft is a convenience layer; the page still works if storage is unavailable.
  }
}

function readNewTrainingDraft() {
  try {
    const raw = window.localStorage.getItem(NEW_TRAINING_DRAFT_KEY);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

function clearStoredNewTrainingDraft() {
  try {
    window.localStorage.removeItem(NEW_TRAINING_DRAFT_KEY);
  } catch {
    // Ignore storage failures.
  }
}

function renumberDraftTrainingSections(list) {
  [...list.querySelectorAll("[data-draft-section]")].forEach((section, index) => {
    const number = section.querySelector("[data-draft-section-number]");
    if (number) {
      number.textContent = String(index + 1);
    }
  });
}

function appendDraftEmptyState(list) {
  const empty = document.createElement("p");
  empty.className = "empty-copy";
  empty.textContent = "Paste a transcript and build sections. Delete anything unrelated before creating the page.";
  list.append(empty);
}

function updateNewTrainingPageTargets(form) {
  const select = form.querySelector("[data-new-page-target-select]");
  if (!(select instanceof HTMLSelectElement)) {
    return;
  }

  const targets = extractNewTrainingTargets(form);
  const previousTarget = form.dataset.detectedTarget ?? "";
  const nextTarget = targets[0] ?? "";
  if (previousTarget && previousTarget !== nextTarget) {
    form.dataset.browserOpened = "false";
    form.dataset.accessConfirmed = "false";
  }
  form.dataset.detectedTarget = nextTarget;

  const mentionedApps = extractMentionedWebApps([
    getControlValue(form, "[data-new-transcript]"),
    [...form.querySelectorAll("[data-draft-section-text]")]
      .filter((field) => field instanceof HTMLTextAreaElement)
      .map((field) => field.value)
      .join("\n")
  ].join("\n"));
  select.replaceChildren();
  if (!targets.length) {
    select.append(new Option("No webpage detected", ""));
    select.disabled = true;
    setDisabled(form, "[data-open-new-training-page-target]", true);
    setDisabled(form, "[data-confirm-new-training-access]", true);
    setText(form, "[data-detected-website-name]", mentionedApps[0] ?? "Waiting for transcript");
    setText(form, "[data-detected-website-url]", mentionedApps.length ? "URL needed" : "Add transcript text to detect a website.");
    setText(form, "[data-detected-page-confidence]", mentionedApps.length ? "Needs URL" : "Pending");
    setText(form, "[data-website-preview-name]", mentionedApps[0] ?? "Website preview");
    setText(form, "[data-detected-login-status]", mentionedApps.length ? "Platform name detected" : "No login page detected yet.");
    setText(form, "[data-open-page-helper]", mentionedApps.length ? `Add the ${mentionedApps[0]} URL before opening the webpage.` : "We will open the detected page in a browser for you.");
    setText(
      form,
      "[data-new-page-target-summary]",
      mentionedApps.length
        ? `Mentioned ${mentionedApps.join(", ")}. Add a full URL or domain to open it automatically.`
        : "Add a transcript containing a website URL or platform name. AI will identify the most likely webpage automatically."
    );
    updateNewTrainingAccessState(form);
    updateNewTrainingReadiness(form);
    return;
  }

  targets.forEach((target) => {
    select.append(new Option(target, target));
  });
  select.disabled = false;
  setDisabled(form, "[data-open-new-training-page-target]", false);
  setDisabled(form, "[data-confirm-new-training-access]", form.dataset.browserOpened !== "true");
  const websiteName = detectedWebsiteName(targets[0], mentionedApps);
  setText(form, "[data-detected-website-name]", websiteName);
  setText(form, "[data-detected-website-url]", targets[0]);
  setText(form, "[data-detected-page-confidence]", "High");
  setText(form, "[data-website-preview-name]", websiteName);
  setText(form, "[data-detected-login-status]", /login|sign[-\s]?in/i.test(getControlValue(form, "[data-new-transcript]")) ? "Login page detected" : "Website detected");
  setText(form, "[data-open-page-helper]", `We will open ${websiteName} in a browser for you.`);
  setText(
    form,
    "[data-new-page-target-summary]",
    `${targets.length} webpage${targets.length === 1 ? "" : "s"} detected: ${targets.join(", ")}`
  );
  updateNewTrainingAccessState(form);
  updateNewTrainingReadiness(form);
}

function openNewTrainingPageTarget(form) {
  const select = form.querySelector("[data-new-page-target-select]");
  if (!(select instanceof HTMLSelectElement) || !select.value) {
    setText(form, "[data-new-training-status]", "No webpage detected. Add a full URL in the steps.");
    return;
  }

  window.open(select.value, "_blank", "noopener,noreferrer");
  form.dataset.browserOpened = "true";
  form.dataset.accessConfirmed = "false";
  updateNewTrainingAccessState(form);
  updateNewTrainingReadiness(form);
  persistNewTrainingDraft(form);
  setText(form, "[data-new-training-status]", `Opened ${select.value}. Log in on the website, then confirm access.`);
}

function extractNewTrainingTargets(form) {
  const draftText = [...form.querySelectorAll("[data-draft-section-text]")]
    .filter((field) => field instanceof HTMLTextAreaElement)
    .map((field) => field.value)
    .join("\n");

  return extractWebTargets([
    getControlValue(form, "[data-new-transcript]"),
    draftText
  ].join("\n"));
}

function updateNewTrainingAccessState(form) {
  const hasTarget = extractNewTrainingTargets(form).length > 0;
  const browserOpened = form.dataset.browserOpened === "true";
  const accessConfirmed = form.dataset.accessConfirmed === "true";

  setAccessStatus(form, "[data-access-browser]", browserOpened, browserOpened ? "Browser launched" : "Browser not launched");
  setAccessStatus(form, "[data-access-website]", browserOpened && hasTarget, browserOpened && hasTarget ? "Website opened" : "Website not opened");
  setAccessStatus(form, "[data-access-login]", accessConfirmed, accessConfirmed ? "Access confirmed" : "Waiting for login");
  setAccessStatus(form, "[data-access-ready]", accessConfirmed, accessConfirmed ? "Ready to record" : "Ready to record");
  setDisabled(form, "[data-confirm-new-training-access]", !(browserOpened && hasTarget));
}

function updateNewTrainingReadiness(form) {
  const transcriptAnalyzed = form.dataset.transcriptAnalyzed === "true";
  const hasWebsite = extractNewTrainingTargets(form).length > 0;
  const accessConfirmed = form.dataset.accessConfirmed === "true";
  const stepCount = form.querySelectorAll("[data-draft-section]").length;
  const ready = transcriptAnalyzed && hasWebsite && accessConfirmed && stepCount > 0;

  setReadyStatus(form, "[data-ready-transcript]", transcriptAnalyzed, transcriptAnalyzed ? "Transcript analyzed" : "Transcript not analyzed");
  setReadyStatus(form, "[data-ready-website]", hasWebsite, hasWebsite ? "Website detected" : "Website not detected");
  setReadyStatus(form, "[data-ready-access]", accessConfirmed, accessConfirmed ? "Browser access confirmed" : "Browser access not confirmed");
  setReadyStatus(form, "[data-ready-steps]", stepCount > 0, stepCount > 0 ? `${stepCount} workflow steps approved` : "No workflow steps approved");
  setReadyStatus(form, "[data-ready-permission]", ready, ready ? "Recording permission requested during recording" : "Recording permission requested during recording");
  setDisabled(form, "[data-create-training]", !ready);
  if (ready) {
    setText(form, "[data-new-training-status]", "Ready to Record");
  }
}

function setAccessStatus(root, selector, complete, label) {
  const element = root.querySelector(selector);
  if (!element) {
    return;
  }

  element.textContent = label;
  element.classList.toggle("complete", complete);
}

function setReadyStatus(root, selector, complete, label) {
  const element = root.querySelector(selector);
  if (!element) {
    return;
  }

  element.textContent = `${complete ? "✓" : "•"} ${label}`;
  element.classList.toggle("complete", complete);
}

function createLocalTrainingProject(input) {
  const now = new Date().toISOString();
  const id = uniqueProjectId(input.title, now);
  const runId = `local-${Date.now()}`;
  const applications = input.applications.length ? input.applications : ["Training workflow"];
  const steps = input.sections.map((section, index) => {
    const startMs = index * 1000;
    const endMs = startMs + 1000;

    return {
      id: `${id}-step-${String(index + 1).padStart(2, "0")}`,
      order: index + 1,
      title: section.title,
      instruction: section.narration,
      narration: section.narration,
      pageTargets: section.pageTargets ?? extractWebTargets(section.narration),
      application: section.application || applications[0],
      expectedResult: section.expectedResult,
      warning: "",
      tip: "Match this transcript section to the correct screen recording before publishing.",
      reviewStatus: "Needs Review",
      durationMs: 1000,
      durationLabel: "1s",
      startMs,
      endMs,
      startLabel: formatTimestamp(startMs),
      endLabel: formatTimestamp(endMs),
      timeRangeLabel: `${formatTimestamp(startMs)} - ${formatTimestamp(endMs)}`,
      clipPath: "",
      clipUrl: "",
      videoName: "Video pending",
      audioPath: "",
      audioUrl: "",
      browserRecording: "",
      recordingUrl: "",
      caption: section.narration,
      sop: section.narration,
      checklist: section.expectedResult || `Confirm "${section.title}" is complete before moving to the next workflow step.`,
      faq: `What should I confirm before "${section.title}"? Confirm ${section.expectedResult || "the video and transcript match this section"}.`,
      voice: "Studio Voice",
      speed: "1.0x",
      transition: "Fade",
      clipStatus: "Video pending",
      actionType: "draft",
      locator: undefined,
      execution: undefined,
      timeline: undefined,
      risk: "review"
    };
  });
  const durationMs = steps.length * 1000;

  return {
    id,
    title: input.title,
    createdBy: input.createdBy,
    status: "Draft",
    updatedAt: now,
    stepCount: steps.length,
    durationMs,
    progress: 20,
    difficulty: difficultyFromStepCount(steps.length),
    applications,
    audience: input.audience,
    category: input.category,
    source: "local",
    thumbnailLabel: initials(input.title),
    runId,
    run: {
      runId,
      status: "draft",
      startedAt: now,
      finishedAt: now,
      durationMs
    },
    detail: undefined,
    workflow: {
      id,
      title: input.title,
      description: input.description,
      application: applications.join(", "),
      steps: steps.map((step) => ({
        id: step.id,
        title: step.title,
        narration: step.narration,
        expectedResult: step.expectedResult,
        pageTargets: step.pageTargets,
        risk: "review",
        action: { type: "manual" }
      }))
    },
    executionReport: {
      workflowTitle: input.title,
      status: "draft",
      durationMs,
      steps: steps.map((step) => ({
        id: step.id,
        status: "needs_review",
        reason: "Draft section needs video matching."
      }))
    },
    timeline: {
      totalDurationMs: durationMs,
      steps: steps.map((step) => ({
        stepId: step.id,
        startMs: step.startMs,
        endMs: step.endMs,
        durationMs: step.durationMs,
        caption: step.caption,
        transition: step.transition.toLowerCase()
      }))
    },
    generatedAssets: [
      { label: "Workflow steps", status: "Needs Review" },
      { label: "SOP", status: "Needs Review" },
      { label: "Checklist", status: "Needs Review" },
      { label: "Narration", status: "Missing" },
      { label: "Training video", status: "Missing" },
      { label: "FAQ", status: "Needs Review" }
    ],
    steps,
    finalVideo: undefined,
    recordings: [],
    voiceFiles: []
  };
}

function loadLocalTrainingProjects() {
  try {
    const raw = window.localStorage.getItem(LOCAL_PROJECTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter(isLocalProjectLike).map(normalizeLocalProject);
  } catch {
    return [];
  }
}

function saveLocalTrainingProjects(projects) {
  try {
    window.localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(projects));
  } catch {
    // Local drafts are a convenience layer; the UI still works for the current page.
  }
}

function mergeProjectLists(localProjects, generatedProjects) {
  const localIds = new Set(localProjects.map((project) => project.id));
  return [...localProjects, ...generatedProjects.filter((project) => !localIds.has(project.id))]
    .sort((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime());
}

function isLocalProjectLike(project) {
  return Boolean(
    project &&
      typeof project.id === "string" &&
      typeof project.title === "string" &&
      Array.isArray(project.steps)
  );
}

function normalizeLocalProject(project) {
  return {
    ...project,
    status: project.status ?? "Draft",
    updatedAt: project.updatedAt ?? new Date().toISOString(),
    stepCount: Number(project.stepCount) || project.steps.length,
    durationMs: Number(project.durationMs) || project.steps.length * 1000,
    progress: Number(project.progress) || 20,
    difficulty: project.difficulty ?? difficultyFromStepCount(project.steps.length),
    applications: Array.isArray(project.applications) && project.applications.length
      ? project.applications
      : ["Training workflow"],
    audience: project.audience ?? "Operations team",
    category: project.category ?? "Workflow Training",
    source: "local",
    createdBy: project.createdBy,
    thumbnailLabel: project.thumbnailLabel ?? initials(project.title),
    generatedAssets: Array.isArray(project.generatedAssets)
      ? project.generatedAssets
      : [
          { label: "Workflow steps", status: "Needs Review" },
          { label: "SOP", status: "Needs Review" },
          { label: "Checklist", status: "Needs Review" },
          { label: "Narration", status: "Missing" },
          { label: "Training video", status: "Missing" },
          { label: "FAQ", status: "Needs Review" }
        ],
    finalVideo: project.finalVideo,
    recordings: Array.isArray(project.recordings) ? project.recordings : [],
    voiceFiles: Array.isArray(project.voiceFiles) ? project.voiceFiles : []
  };
}

function parseDraftTrainingSections(text) {
  const candidates = parseTranscriptLines(text).flatMap(splitTranscriptLineIntoCandidateSteps);
  const workflowSections = candidates.filter(isLikelyWorkflowInstruction);

  if (workflowSections.length >= 2) {
    return workflowSections;
  }

  return candidates;
}

function splitTranscriptLineIntoCandidateSteps(line) {
  return String(line ?? "")
    .split(/(?<=[.!?])\s+(?=(?:First|Next|Then|After that|Finally|From here|Open|Click|Select|Search|Create|Upload|Enter|Go|Navigate|Choose|Review|Confirm|Save|Submit|Return|Close|Type|Use|Wait|Hover|Download)\b)/i)
    .map((line) => line.trim())
    .filter(Boolean);
}

function isLikelyWorkflowInstruction(text) {
  const normalized = String(text ?? "")
    .replace(/^\s*(?:[-*]|\d+[.)]|Step\s+\d+[:.)-]?)\s*/i, "")
    .replace(/^(?:first|next|then|after that|finally|from here),?\s*/i, "")
    .replace(/^you\s+(?:will|can|should)\s+/i, "")
    .trim();

  return /^(?:open|click|select|search|create|upload|enter|go|navigate|choose|review|confirm|save|submit|return|close|type|use|wait|hover|download|log\s*in|sign\s*in)\b/i.test(normalized);
}

function getControlValue(root, selector) {
  const element = root.querySelector(selector);
  if (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement
  ) {
    return element.value.trim();
  }

  return element?.textContent?.trim() ?? "";
}

function splitList(value) {
  return String(value ?? "")
    .split(/[,\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function inferApplicationsFromSections(sections) {
  const joined = sections
    .map((section) => `${section.title} ${section.narration} ${section.application}`)
    .join("\n");
  const names = extractMentionedWebApps(joined);
  const explicitApplications = sections
    .map((section) => section.application)
    .filter((value) => value && value !== "Application pending");
  const applications = unique([...names, ...explicitApplications]);

  return applications.length ? applications : ["Training workflow"];
}

function extractMentionedWebApps(text) {
  return KNOWN_TRAINING_APPS.filter((name) =>
    new RegExp(`\\b${escapeRegExp(name)}\\b`, "i").test(String(text ?? ""))
  );
}

function knownAppTargets(text) {
  return extractMentionedWebApps(text)
    .map((name) => KNOWN_TRAINING_APP_TARGETS[name])
    .filter(Boolean);
}

function detectedWebsiteName(target, mentionedApps = []) {
  if (mentionedApps.length) {
    return mentionedApps[0];
  }

  try {
    const hostname = new URL(target).hostname.replace(/^www\./, "");
    return titleizeLocal(hostname.split(".")[0]);
  } catch {
    return "Detected website";
  }
}

function expectedResultFromText(text) {
  const value = String(text ?? "").trim();
  if (!value) {
    return "The step is completed successfully.";
  }

  if (/log\s*in|sign\s*in/i.test(value)) {
    return "The user is logged in and ready to continue.";
  }
  if (/search|enter|type/i.test(value)) {
    return "The expected matching results are visible.";
  }
  if (/click|select|open/i.test(value)) {
    return "The expected page or panel opens.";
  }
  if (/review|confirm|verify/i.test(value)) {
    return "The expected information is confirmed.";
  }

  return "The workflow advances to the next step.";
}

function titleizeLocal(value) {
  return String(value)
    .replace(/[-_]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}

function draftStepTitle(text, index) {
  const cleaned = String(text ?? "")
    .replace(/^\s*(?:[-*]|\d+[.)]|Step\s+\d+[:.)-]?)\s*/i, "")
    .replace(/[.?!]\s*$/, "")
    .trim();
  if (!cleaned) {
    return `Section ${index + 1}`;
  }

  return cleaned.length > 64 ? `${cleaned.slice(0, 61).trim()}...` : cleaned;
}

function uniqueProjectId(title, timestamp) {
  const base = downloadSlug(title) || "training";
  const suffix = new Date(timestamp).getTime().toString(36);
  const existingIds = new Set([
    ...state.projects.map((project) => project.id),
    ...loadLocalTrainingProjects().map((project) => project.id)
  ]);
  let candidate = `${base}-${suffix}`;
  let index = 2;

  while (existingIds.has(candidate)) {
    candidate = `${base}-${suffix}-${index}`;
    index += 1;
  }

  return candidate;
}

function difficultyFromStepCount(stepCount) {
  if (stepCount >= 16) {
    return "Advanced";
  }
  if (stepCount >= 8) {
    return "Intermediate";
  }
  return "Easy";
}

function initials(value) {
  return String(value ?? "")
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.slice(0, 1).toUpperCase())
    .join("") || "AI";
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function createApiClient(baseUrl) {
  return {
    async listProjects() {
      return fetchJson(`${baseUrl}/projects`);
    },
    async getRunDetail(projectId, runId) {
      return fetchJson(
        `${baseUrl}/projects/${encodeURIComponent(projectId)}/runs/${encodeURIComponent(runId)}`
      );
    },
    async extractTranscript(file) {
      const response = await fetch(
        `${baseUrl}/transcripts/extract?filename=${encodeURIComponent(file.name)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": file.type || "application/octet-stream"
          },
          body: file
        }
      );

      if (!response.ok) {
        let message = `Transcript import failed: ${response.status}`;
        try {
          const body = await response.json();
          message = body.message ?? message;
        } catch {
          // Keep the HTTP status fallback.
        }
        throw new Error(message);
      }

      return response.json();
    }
  };
}

async function fetchJson(url) {
  const response = await fetch(url);

  if (!response.ok) {
    let message = `Request failed: ${response.status}`;
    try {
      const body = await response.json();
      message = body.message ?? message;
    } catch {
      // Keep the HTTP status fallback.
    }
    throw new Error(message);
  }

  return response.json();
}

function initializeVideoWorkspace() {
  const workspace = document.querySelector("[data-video-workspace]");
  if (!(workspace instanceof HTMLElement)) {
    return;
  }

  const activeStep =
    workspace.querySelector("[data-video-step].active") ??
    workspace.querySelector("[data-video-step]");
  if (activeStep instanceof HTMLElement) {
    selectVideoStep(workspace, activeStep, { seek: false });
  }

  const player = workspace.querySelector("[data-step-video-player]");
  if (player instanceof HTMLVideoElement) {
    player.addEventListener("timeupdate", () => syncVideoStepFromPlayback(workspace, player));
  }
  updateCaptureTargets(workspace);
}

function selectVideoStep(workspace, stepButton, options = {}) {
  for (const button of workspace.querySelectorAll("[data-video-step]")) {
    button.classList.toggle("active", button === stepButton);
    if (button === stepButton) {
      button.setAttribute("aria-current", "step");
    } else {
      button.removeAttribute("aria-current");
    }
  }

  const data = stepButton.dataset;
  setText(workspace, "[data-current-step-label]", data.stepLabel);
  setText(workspace, "[data-current-step-title]", data.stepTitle);
  setText(workspace, "[data-current-step-range]", data.stepTimeRange);
  setText(workspace, "[data-current-time]", `Current time: ${data.stepStartLabel ?? "0:00"}`);
  setText(workspace, "[data-step-transcript]", data.stepNarration);
  setText(workspace, "[data-step-sop-highlight]", data.stepSop);
  setText(workspace, "[data-step-checklist-highlight]", data.stepChecklist);
  setText(workspace, "[data-media-status]", data.stepVideoName ? `Video: ${data.stepVideoName}` : "Video pending");
  setText(workspace, "[data-property-step-label]", data.stepLabel);
  setControlValue(workspace, "[data-property-title]", data.stepTitle);
  setControlValue(workspace, "[data-property-description]", data.stepDescription);
  setControlValue(workspace, "[data-property-expected-result]", data.stepExpectedResult);
  setControlValue(workspace, "[data-property-voice]", data.stepVoice);
  setControlValue(workspace, "[data-property-speed]", data.stepSpeed);
  setControlValue(workspace, "[data-property-tone]", data.stepTone);
  setControlValue(workspace, "[data-property-language]", data.stepLanguage);
  setControlValue(workspace, "[data-property-pronunciation]", data.stepPronunciation);
  setControlValue(workspace, "[data-property-transition]", data.stepTransition);
  setControlValue(workspace, "[data-property-pause]", data.stepPause);
  setControlValue(workspace, "[data-property-zoom]", data.stepZoom);
  setControlValue(workspace, "[data-property-highlight]", data.stepHighlight);
  setControlValue(workspace, "[data-property-cursor]", data.stepCursor);
  setControlValue(workspace, "[data-property-video-source]", data.stepVideoName || "Video pending");
  setControlValue(workspace, "[data-property-duration]", data.stepDuration);
  setControlValue(workspace, "[data-property-narration]", data.stepNarration);
  setControlValue(workspace, "[data-property-caption]", data.stepCaption);
  setControlValue(workspace, "[data-property-sop]", data.stepSop);
  setControlValue(workspace, "[data-property-checklist]", data.stepChecklist);
  setControlValue(workspace, "[data-property-faq]", data.stepFaq);

  const player = workspace.querySelector("[data-step-video-player]");
  if (player instanceof HTMLVideoElement) {
    const videoUrl = data.stepVideoUrl;
    const seekMs = Number(data.stepSeekMs);
    if (videoUrl && player.getAttribute("src") !== videoUrl) {
      player.setAttribute("src", videoUrl);
      player.load();
    }
    player.dataset.mediaMode = data.stepMediaMode ?? "";
    player.dataset.stepStartMs = data.stepStartMs ?? "0";
    player.dataset.stepEndMs = data.stepEndMs ?? "0";

    if (options.seek && Number.isFinite(seekMs)) {
      seekVideo(player, seekMs);
    }
  }
  syncEditorDerivedHighlights(workspace, stepButton);
  updateCaptureTargets(workspace);
}

function updateActiveStepFromField(workspace, target) {
  if (
    !(
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement
    )
  ) {
    return;
  }

  const activeStep = getActiveStep(workspace);
  if (!activeStep) {
    return;
  }

  const fieldMap = [
    { selector: "[data-property-title]", key: "stepTitle", preview: "[data-current-step-title]" },
    { selector: "[data-property-description]", key: "stepDescription" },
    { selector: "[data-property-expected-result]", key: "stepExpectedResult" },
    { selector: "[data-property-narration]", key: "stepNarration", preview: "[data-step-transcript]" },
    { selector: "[data-property-caption]", key: "stepCaption" },
    { selector: "[data-property-sop]", key: "stepSop", preview: "[data-step-sop-highlight]" },
    { selector: "[data-property-checklist]", key: "stepChecklist", preview: "[data-step-checklist-highlight]" },
    { selector: "[data-property-faq]", key: "stepFaq" },
    { selector: "[data-property-voice]", key: "stepVoice" },
    { selector: "[data-property-speed]", key: "stepSpeed" },
    { selector: "[data-property-tone]", key: "stepTone" },
    { selector: "[data-property-language]", key: "stepLanguage" },
    { selector: "[data-property-pronunciation]", key: "stepPronunciation" },
    { selector: "[data-property-transition]", key: "stepTransition" },
    { selector: "[data-property-pause]", key: "stepPause" },
    { selector: "[data-property-zoom]", key: "stepZoom" },
    { selector: "[data-property-highlight]", key: "stepHighlight" },
    { selector: "[data-property-cursor]", key: "stepCursor" }
  ];
  const match = fieldMap.find((item) => target.matches(item.selector));

  if (!match) {
    return;
  }

  activeStep.dataset[match.key] = target.value;
  if (match.preview) {
    setText(workspace, match.preview, target.value);
  }
  updateTimelineButtonSummary(activeStep);
  syncEditorDerivedHighlights(workspace, activeStep);
  updateCaptureTargets(workspace);
}

function importVideoForActiveStep(workspace, file) {
  const activeStep = getActiveStep(workspace);
  if (!activeStep) {
    return;
  }

  revokeStepObjectUrl(activeStep);
  const objectUrl = URL.createObjectURL(file);
  activeStep.dataset.stepVideoUrl = objectUrl;
  activeStep.dataset.stepVideoObjectUrl = objectUrl;
  activeStep.dataset.stepVideoName = file.name;
  activeStep.dataset.stepMediaMode = "clip";
  activeStep.dataset.stepSeekMs = "0";
  updateTimelineButtonSummary(activeStep);
  selectVideoStep(workspace, activeStep, { seek: false });
  setText(workspace, "[data-recording-status]", `Imported video: ${file.name}`);
}

async function importTranscript(workspace, file) {
  setText(workspace, "[data-recording-status]", `Importing transcript: ${file.name}`);
  let text;
  try {
    const result = await api.extractTranscript(file);
    text = result.text;
  } catch (error) {
    if (isTextTranscriptFile(file)) {
      text = await file.text();
    } else {
      setText(workspace, "[data-recording-status]", error instanceof Error ? error.message : String(error));
      return;
    }
  }
  const lines = parseTranscriptLines(text);
  const steps = [...workspace.querySelectorAll("[data-video-step]")].filter(
    (step) => step instanceof HTMLElement
  );

  if (!lines.length || !steps.length) {
    setText(workspace, "[data-media-status]", `Transcript import was empty: ${file.name}`);
    updateCaptureTargets(workspace);
    return;
  }

  if (lines.length === 1) {
    const activeStep = getActiveStep(workspace) ?? steps[0];
    applyTranscriptToStep(activeStep, lines[0]);
    selectVideoStep(workspace, activeStep, { seek: false });
    setText(workspace, "[data-recording-status]", `Imported transcript: ${file.name}`);
    return;
  }

  lines.slice(0, steps.length).forEach((line, index) => {
    applyTranscriptToStep(steps[index], line);
  });
  const activeStep = getActiveStep(workspace) ?? steps[0];
  selectVideoStep(workspace, activeStep, { seek: false });
  setText(workspace, "[data-media-status]", `Imported transcript: ${file.name}`);
  setText(workspace, "[data-recording-status]", `Imported transcript: ${file.name}`);
}

function applyTranscriptToStep(stepButton, text) {
  stepButton.dataset.stepNarration = text;
  stepButton.dataset.stepCaption = text;
  stepButton.dataset.stepPageTargets = extractWebTargets(text).join("\n");
  updateTimelineButtonSummary(stepButton);
}

function addVideoStep(workspace) {
  const list = workspace.querySelector(".workflow-timeline-list");
  if (!(list instanceof HTMLElement)) {
    return;
  }

  const steps = [...workspace.querySelectorAll("[data-video-step]")].filter(
    (step) => step instanceof HTMLElement
  );
  const previous = steps.at(-1);
  const order = steps.length + 1;
  const startMs = Number(previous?.dataset.stepEndMs ?? 0);
  const endMs = startMs + 1000;
  const step = createVideoStepButton({
    id: `local-video-step-${Date.now()}`,
    order,
    title: "New section",
    startMs,
    endMs,
    narration: "Add transcript for this section.",
    videoName: "Video pending"
  });

  list.append(step);
  updateStepCount(workspace);
  selectVideoStep(workspace, step, { seek: false });
}

function mergeActiveVideoStep(workspace) {
  const steps = getVideoSteps(workspace);
  const activeStep = getActiveStep(workspace);
  if (!activeStep || steps.length <= 1) {
    setText(workspace, "[data-media-status]", "Keep at least one section");
    return;
  }

  const activeIndex = steps.indexOf(activeStep);
  const mergeStep = steps[activeIndex + 1] ?? steps[activeIndex - 1];
  if (!(mergeStep instanceof HTMLElement)) {
    return;
  }

  const keepStep = activeIndex + 1 < steps.length ? activeStep : mergeStep;
  const removeStep = activeIndex + 1 < steps.length ? mergeStep : activeStep;
  keepStep.dataset.stepTitle = `${keepStep.dataset.stepTitle ?? "Step"} / ${removeStep.dataset.stepTitle ?? "Step"}`;
  keepStep.dataset.stepNarration = compactJoin(keepStep.dataset.stepNarration, removeStep.dataset.stepNarration);
  keepStep.dataset.stepCaption = compactJoin(keepStep.dataset.stepCaption, removeStep.dataset.stepCaption);
  keepStep.dataset.stepSop = compactJoin(keepStep.dataset.stepSop, removeStep.dataset.stepSop);
  keepStep.dataset.stepChecklist = compactJoin(keepStep.dataset.stepChecklist, removeStep.dataset.stepChecklist);
  keepStep.dataset.stepFaq = compactJoin(keepStep.dataset.stepFaq, removeStep.dataset.stepFaq);
  keepStep.dataset.stepDescription = compactJoin(keepStep.dataset.stepDescription, removeStep.dataset.stepDescription);
  keepStep.dataset.stepExpectedResult = compactJoin(keepStep.dataset.stepExpectedResult, removeStep.dataset.stepExpectedResult);
  keepStep.dataset.stepStartMs = String(Math.min(Number(keepStep.dataset.stepStartMs ?? 0), Number(removeStep.dataset.stepStartMs ?? 0)));
  keepStep.dataset.stepEndMs = String(Math.max(Number(keepStep.dataset.stepEndMs ?? 0), Number(removeStep.dataset.stepEndMs ?? 0)));
  updateVideoStepTiming(keepStep);
  revokeStepObjectUrl(removeStep);
  removeStep.remove();
  renumberVideoSteps(workspace);
  selectVideoStep(workspace, keepStep, { seek: false });
  setText(workspace, "[data-recording-status]", "Merged selected workflow steps.");
}

function splitActiveVideoStep(workspace) {
  const activeStep = getActiveStep(workspace);
  const list = activeStep?.parentElement;
  if (!(activeStep instanceof HTMLElement) || !(list instanceof HTMLElement)) {
    return;
  }

  const startMs = Number(activeStep.dataset.stepStartMs ?? 0);
  const endMs = Number(activeStep.dataset.stepEndMs ?? startMs + 2000);
  const adjustedEndMs = endMs > startMs ? endMs : startMs + 2000;
  const midpoint = Math.max(startMs + 1000, Math.floor((startMs + adjustedEndMs) / 2));
  const originalEndLabel = formatTimestamp(adjustedEndMs);
  activeStep.dataset.stepEndMs = String(midpoint);
  updateVideoStepTiming(activeStep);

  const steps = getVideoSteps(workspace);
  const order = steps.indexOf(activeStep) + 2;
  const splitStep = createVideoStepButton({
    id: `local-video-step-${Date.now()}`,
    order,
    title: `${activeStep.dataset.stepTitle ?? "Workflow step"} continued`,
    startMs: midpoint,
    endMs: adjustedEndMs,
    narration: activeStep.dataset.stepNarration ?? "Continue this workflow step.",
    videoName: activeStep.dataset.stepVideoName || "Video pending"
  });
  splitStep.dataset.stepVideoUrl = activeStep.dataset.stepVideoUrl ?? "";
  splitStep.dataset.stepMediaMode = activeStep.dataset.stepMediaMode ?? "missing";
  splitStep.dataset.stepDescription = activeStep.dataset.stepDescription ?? "";
  splitStep.dataset.stepExpectedResult = activeStep.dataset.stepExpectedResult ?? "";
  splitStep.dataset.stepSop = activeStep.dataset.stepSop ?? "";
  splitStep.dataset.stepChecklist = activeStep.dataset.stepChecklist ?? "";
  splitStep.dataset.stepFaq = activeStep.dataset.stepFaq ?? "";
  list.insertBefore(splitStep, activeStep.nextElementSibling);
  renumberVideoSteps(workspace);
  selectVideoStep(workspace, splitStep, { seek: false });
  setText(workspace, "[data-recording-status]", `Split selected step at ${formatTimestamp(midpoint)} of ${originalEndLabel}.`);
}

function deleteActiveVideoStep(workspace) {
  const steps = [...workspace.querySelectorAll("[data-video-step]")].filter(
    (step) => step instanceof HTMLElement
  );
  const activeStep = getActiveStep(workspace);

  if (!activeStep || steps.length <= 1) {
    setText(workspace, "[data-media-status]", "Keep at least one section");
    return;
  }

  const activeIndex = steps.indexOf(activeStep);
  revokeStepObjectUrl(activeStep);
  activeStep.remove();
  renumberVideoSteps(workspace);

  const remainingSteps = [...workspace.querySelectorAll("[data-video-step]")].filter(
    (step) => step instanceof HTMLElement
  );
  const nextStep = remainingSteps[Math.min(activeIndex, remainingSteps.length - 1)];
  if (nextStep instanceof HTMLElement) {
    selectVideoStep(workspace, nextStep, { seek: false });
  }
  setText(workspace, "[data-recording-status]", "Deleted selected workflow step.");
}

function exportTranscript(workspace) {
  const markdown = getVideoSteps(workspace)
    .map((step, index) => {
      const title = step.dataset.stepTitle ?? `Step ${index + 1}`;
      const narration = step.dataset.stepNarration ?? "";
      return `## Step ${index + 1}: ${title}\n\n${narration}`;
    })
    .join("\n\n");

  downloadText(`${downloadSlug(workspace.dataset.projectTitle)}-transcript.md`, markdown);
}

function exportMatchMap(workspace) {
  const steps = getVideoSteps(workspace).map((step, index) => ({
    step: index + 1,
    id: step.dataset.videoStep,
    title: step.dataset.stepTitle,
    video: step.dataset.stepVideoName || "Video pending",
    transcript: step.dataset.stepNarration ?? "",
    caption: step.dataset.stepCaption ?? "",
    start: step.dataset.stepStartLabel,
    end: step.dataset.stepEndLabel
  }));

  downloadText(
    `${downloadSlug(workspace.dataset.projectTitle)}-video-transcript-map.json`,
    `${JSON.stringify({ project: workspace.dataset.projectTitle, steps }, null, 2)}\n`,
    "application/json"
  );
}

function exportActiveVideo(workspace) {
  const activeStep = getActiveStep(workspace);
  const videoUrl = activeStep?.dataset.stepVideoUrl;
  if (!activeStep || !videoUrl) {
    setText(workspace, "[data-media-status]", "No video available for this step");
    return;
  }

  downloadUrl(videoUrl, activeStep.dataset.stepVideoName || `${activeStep.dataset.videoStep}.mp4`);
}

function regenerateActiveEditorStep(workspace) {
  const activeStep = getActiveStep(workspace);
  if (!activeStep) {
    return;
  }

  const narration = getControlValue(workspace, "[data-property-narration]") || activeStep.dataset.stepNarration || "";
  activeStep.dataset.stepNarration = narration;
  activeStep.dataset.stepCaption = getControlValue(workspace, "[data-property-caption]") || narration;
  activeStep.dataset.stepStatus = "Needs Review";
  selectVideoStep(workspace, activeStep, { seek: false });
  setText(workspace, "[data-media-status]", `${activeStep.dataset.stepLabel} regenerated. Other steps unchanged.`);
}

function previewActiveStepVoice(workspace) {
  const activeStep = getActiveStep(workspace);
  if (!activeStep) {
    return;
  }

  setText(
    workspace,
    "[data-recording-status]",
    `Voice preview ready for ${activeStep.dataset.stepLabel ?? "selected step"}.`
  );
}

function resetActiveStepAiSuggestions(workspace) {
  const activeStep = getActiveStep(workspace);
  if (!activeStep) {
    return;
  }

  const fallback = activeStep.dataset.stepDescription || activeStep.dataset.stepTitle || "Review this workflow step.";
  activeStep.dataset.stepNarration = fallback;
  activeStep.dataset.stepCaption = fallback;
  activeStep.dataset.stepSop = fallback;
  activeStep.dataset.stepChecklist = activeStep.dataset.stepExpectedResult || `Confirm "${activeStep.dataset.stepTitle}" is complete.`;
  selectVideoStep(workspace, activeStep, { seek: false });
  setText(workspace, "[data-media-status]", `${activeStep.dataset.stepLabel} AI suggestions reset.`);
}

function openDetectedPage(workspace) {
  const select = workspace.querySelector("[data-page-target-select]");
  if (!(select instanceof HTMLSelectElement) || !select.value) {
    setText(workspace, "[data-recording-status]", "No page detected");
    return;
  }

  window.open(select.value, "_blank", "noopener,noreferrer");
  setText(workspace, "[data-recording-status]", `Opened ${select.value}`);
}

async function startScreenRecording(workspace) {
  if (!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === "undefined") {
    setText(workspace, "[data-recording-status]", "Screen recording is not supported");
    return;
  }

  if (recordingState.recorder && recordingState.recorder.state !== "inactive") {
    setText(workspace, "[data-recording-status]", "Recording already in progress");
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: true
    });
    const mimeType = preferredRecordingMimeType();
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);

    recordingState.recorder = recorder;
    recordingState.stream = stream;
    recordingState.chunks = [];
    setRecordingControls(workspace, true);
    setText(workspace, "[data-recording-status]", "Recording");

    recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size > 0) {
        recordingState.chunks.push(event.data);
      }
    });
    recorder.addEventListener("stop", () => {
      attachRecordingToActiveStep(workspace, recorder.mimeType || "video/webm");
      stopRecordingTracks();
      setRecordingControls(workspace, false);
    });
    stream.getVideoTracks().forEach((track) => {
      track.addEventListener("ended", () => {
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      });
    });

    recorder.start();
  } catch (error) {
    stopRecordingTracks();
    setRecordingControls(workspace, false);
    setText(workspace, "[data-recording-status]", "Recording cancelled");
  }
}

function stopScreenRecording(workspace) {
  const recorder = recordingState.recorder;
  if (!recorder || recorder.state === "inactive") {
    setText(workspace, "[data-recording-status]", "No recording in progress");
    return;
  }

  recorder.stop();
}

function attachRecordingToActiveStep(workspace, mimeType) {
  const activeStep = getActiveStep(workspace);
  if (!activeStep || !recordingState.chunks.length) {
    setText(workspace, "[data-recording-status]", "No recording captured");
    return;
  }

  if (recordingState.objectUrl) {
    URL.revokeObjectURL(recordingState.objectUrl);
  }
  revokeStepObjectUrl(activeStep);

  const blob = new Blob(recordingState.chunks, { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const extension = mimeType.includes("mp4") ? "mp4" : "webm";
  const label = (activeStep.dataset.stepLabel ?? "step").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const fileName = `${label}-recording.${extension}`;

  recordingState.objectUrl = objectUrl;
  recordingState.fileName = fileName;
  activeStep.dataset.stepVideoUrl = objectUrl;
  activeStep.dataset.stepVideoObjectUrl = objectUrl;
  activeStep.dataset.stepVideoName = fileName;
  activeStep.dataset.stepMediaMode = "clip";
  activeStep.dataset.stepSeekMs = "0";
  updateTimelineButtonSummary(activeStep);
  selectVideoStep(workspace, activeStep, { seek: false });
  setText(workspace, "[data-recording-status]", `Recorded ${fileName}`);
}

function setRecordingControls(workspace, isRecording) {
  setDisabled(workspace, "[data-start-recording]", isRecording);
  setDisabled(workspace, "[data-stop-recording]", !isRecording);
}

function stopRecordingTracks() {
  recordingState.stream?.getTracks().forEach((track) => track.stop());
  recordingState.stream = undefined;
  recordingState.recorder = undefined;
  recordingState.chunks = [];
}

function preferredRecordingMimeType() {
  const types = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm"
  ];

  return types.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

function updateCaptureTargets(workspace) {
  const select = workspace.querySelector("[data-page-target-select]");
  if (!(select instanceof HTMLSelectElement)) {
    return;
  }

  const activeStep = getActiveStep(workspace);
  const targets = activeStep
    ? extractWebTargets([
        activeStep.dataset.stepNarration,
        activeStep.dataset.stepCaption,
        activeStep.dataset.stepSop,
        activeStep.dataset.stepFaq,
        activeStep.dataset.stepTitle,
        activeStep.dataset.stepPageTargets
      ].join("\n"))
    : [];

  select.replaceChildren();
  if (!targets.length) {
    select.append(new Option("No page detected", ""));
    select.disabled = true;
    setDisabled(workspace, "[data-open-page-target]", true);
    return;
  }

  targets.forEach((target) => {
    select.append(new Option(target, target));
  });
  select.disabled = false;
  setDisabled(workspace, "[data-open-page-target]", false);
}

function extractWebTargets(text) {
  const value = String(text ?? "");
  const withScheme = value.match(/\bhttps?:\/\/[^\s<>"')\]]+/gi) ?? [];
  const withoutScheme = value.match(/\b(?:www\.)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:com|net|org|io|ai|app|co|us|edu|gov|portal|finance|wealth|crm)(?:\/[^\s<>"')\]]*)?/gi) ?? [];

  return unique(
    [...withScheme, ...withoutScheme, ...knownAppTargets(value)]
      .map((url) => url.replace(/[.,;:!?]+$/g, ""))
      .map((url) => /^https?:\/\//i.test(url) ? url : `https://${url}`)
  );
}

function syncVideoStepFromPlayback(workspace, player) {
  const activeStep = workspace.querySelector("[data-video-step].active");
  const offsetMs =
    player.dataset.mediaMode === "clip"
      ? Number(activeStep?.dataset.stepStartMs ?? 0)
      : 0;
  const currentMs = offsetMs + player.currentTime * 1000;
  setText(workspace, "[data-current-time]", `Current time: ${formatTimestamp(currentMs)}`);

  if (player.dataset.mediaMode === "clip") {
    return;
  }

  const matchingStep = [...workspace.querySelectorAll("[data-video-step]")].find((button) => {
    if (!(button instanceof HTMLElement)) {
      return false;
    }

    const startMs = Number(button.dataset.stepStartMs);
    const endMs = Number(button.dataset.stepEndMs);
    return Number.isFinite(startMs) && Number.isFinite(endMs) && currentMs >= startMs && currentMs < endMs;
  });

  if (matchingStep instanceof HTMLElement && matchingStep !== activeStep) {
    selectVideoStep(workspace, matchingStep, { seek: false });
  }
}

function createVideoStepButton(input) {
  const startLabel = formatTimestamp(input.startMs);
  const endLabel = formatTimestamp(input.endMs);
  const button = document.createElement("button");
  button.className = "workflow-timeline-step";
  button.type = "button";
  button.dataset.videoStep = input.id;
  button.dataset.stepLabel = `Step ${input.order}`;
  button.dataset.stepTitle = input.title;
  button.dataset.stepStatus = "Needs Review";
  button.dataset.stepDescription = input.narration;
  button.dataset.stepExpectedResult = `Confirm "${input.title}" is complete before moving to the next workflow step.`;
  button.dataset.stepStartMs = String(input.startMs);
  button.dataset.stepEndMs = String(input.endMs);
  button.dataset.stepSeekMs = "0";
  button.dataset.stepStartLabel = startLabel;
  button.dataset.stepEndLabel = endLabel;
  button.dataset.stepTimeRange = `${startLabel} - ${endLabel}`;
  button.dataset.stepDuration = "1s";
  button.dataset.stepNarration = input.narration;
  button.dataset.stepCaption = input.narration;
  button.dataset.stepSop = input.narration;
  button.dataset.stepChecklist = `Confirm "${input.title}" is complete before moving to the next workflow step.`;
  button.dataset.stepFaq = `What should I confirm before "${input.title}"? Confirm the transcript matches the imported video clip.`;
  button.dataset.stepPageTargets = extractWebTargets(input.narration).join("\n");
  button.dataset.stepVoice = "Studio Voice";
  button.dataset.stepSpeed = "1.0x";
  button.dataset.stepTone = "Professional";
  button.dataset.stepLanguage = "English";
  button.dataset.stepPronunciation = "";
  button.dataset.stepTransition = "Fade";
  button.dataset.stepPause = "0.5 sec";
  button.dataset.stepZoom = "Auto";
  button.dataset.stepHighlight = "Cursor target";
  button.dataset.stepCursor = "Standard";
  button.dataset.stepVideoUrl = "";
  button.dataset.stepVideoName = input.videoName;
  button.dataset.stepMediaMode = "missing";

  const number = document.createElement("span");
  number.className = "timeline-step-number";
  number.textContent = String(input.order);
  const content = document.createElement("span");
  const title = document.createElement("strong");
  title.dataset.stepTitleText = "";
  title.textContent = input.title;
  const meta = document.createElement("small");
  meta.dataset.stepSummary = "";
  meta.textContent = `${button.dataset.stepTimeRange} · Video pending`;
  content.append(title, meta);
  button.append(number, content);

  return button;
}

function isTextTranscriptFile(file) {
  return (
    /^text\//.test(file.type) ||
    /\.(txt|md|srt|vtt)$/i.test(file.name)
  );
}

function renumberVideoSteps(workspace) {
  getVideoSteps(workspace).forEach((step, index) => {
    const order = index + 1;
    step.dataset.stepLabel = `Step ${order}`;
    const number = step.querySelector(".timeline-step-number");
    if (number) {
      number.textContent = String(order);
    }
    updateTimelineButtonSummary(step);
  });
  updateStepCount(workspace);
}

function updateTimelineButtonSummary(stepButton) {
  const title = stepButton.querySelector("[data-step-title-text]") ?? stepButton.querySelector("strong");
  const meta = stepButton.querySelector("[data-step-summary]") ?? stepButton.querySelector("small");
  if (title) {
    title.textContent = stepButton.dataset.stepTitle ?? "Workflow step";
  }
  if (meta) {
    const videoName = stepButton.dataset.stepVideoName;
    const videoStatus = videoName && videoName !== "Video pending"
      ? `Video: ${videoName}`
      : "Video pending";
    meta.textContent = `${stepButton.dataset.stepTimeRange ?? "0:00 - 0:00"} · ${videoStatus}`;
  }
}

function updateStepCount(workspace) {
  const label = workspace.classList.contains("training-editor-workspace")
    ? "workflow steps"
    : "video + transcript steps";
  setText(
    workspace,
    "[data-step-count]",
    `${getVideoSteps(workspace).length} ${label}`
  );
}

function updateVideoStepTiming(stepButton) {
  const startMs = Number(stepButton.dataset.stepStartMs ?? 0);
  const endMs = Number(stepButton.dataset.stepEndMs ?? startMs);
  const durationMs = Math.max(0, endMs - startMs);
  stepButton.dataset.stepStartLabel = formatTimestamp(startMs);
  stepButton.dataset.stepEndLabel = formatTimestamp(endMs);
  stepButton.dataset.stepTimeRange = `${stepButton.dataset.stepStartLabel} - ${stepButton.dataset.stepEndLabel}`;
  stepButton.dataset.stepDuration = formatDuration(durationMs);
  updateTimelineButtonSummary(stepButton);
}

function compactJoin(...values) {
  return values
    .map((value) => String(value ?? "").trim())
    .filter(Boolean)
    .join("\n\n");
}

function syncEditorDerivedHighlights(workspace, activeStep) {
  const activeId = activeStep.dataset.videoStep;
  for (const line of workspace.querySelectorAll("[data-video-step-sync]")) {
    if (line instanceof HTMLElement) {
      line.classList.toggle("active", line.dataset.videoStepSync === activeId);
    }
  }
}

function getActiveStep(workspace) {
  const activeStep = workspace.querySelector("[data-video-step].active");
  return activeStep instanceof HTMLElement ? activeStep : undefined;
}

function getVideoSteps(workspace) {
  return [...workspace.querySelectorAll("[data-video-step]")].filter(
    (step) => step instanceof HTMLElement
  );
}

function parseTranscriptLines(text) {
  return String(text)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) =>
      line &&
      !/^WEBVTT$/i.test(line) &&
      !/^\d+$/.test(line) &&
      !/^\d{1,2}:\d{2}:\d{2}[,.]\d{3}\s+-->\s+\d{1,2}:\d{2}:\d{2}[,.]\d{3}/.test(line)
    );
}

function downloadText(filename, text, type = "text/markdown") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  downloadUrl(url, filename);
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function downloadUrl(url, filename) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noreferrer";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}

function revokeStepObjectUrl(stepButton) {
  const objectUrl = stepButton.dataset.stepVideoObjectUrl;
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl);
    delete stepButton.dataset.stepVideoObjectUrl;
  }
}

function downloadSlug(value) {
  return String(value ?? "training")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "training";
}

function seekVideo(player, seekMs) {
  const seconds = Math.max(0, seekMs / 1000);
  const applySeek = () => {
    try {
      player.currentTime = seconds;
    } catch {
      // Some browsers reject seeks before metadata is available.
    }
  };

  if (Number.isFinite(player.duration)) {
    applySeek();
    return;
  }

  player.addEventListener("loadedmetadata", applySeek, { once: true });
}

function setText(root, selector, value) {
  const element = root.querySelector(selector);
  if (element) {
    element.textContent = value ?? "";
  }
}

function setControlValue(root, selector, value) {
  const element = root.querySelector(selector);
  if (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement
  ) {
    if (element instanceof HTMLSelectElement && value && !selectHasValue(element, value)) {
      element.append(new Option(value, value));
    }
    element.value = value ?? "";
  }
}

function setDisabled(root, selector, disabled) {
  const element = root.querySelector(selector);
  if (
    element instanceof HTMLButtonElement ||
    element instanceof HTMLInputElement ||
    element instanceof HTMLSelectElement
  ) {
    element.disabled = disabled;
  }
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function selectHasValue(select, value) {
  return [...select.options].some((option) => option.value === value);
}

function formatTimestamp(durationMs) {
  const totalSeconds = Math.max(0, Math.floor(Number(durationMs) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const paddedSeconds = String(seconds).padStart(2, "0");
  const paddedMinutes = String(minutes).padStart(hours ? 2 : 1, "0");

  return hours
    ? `${hours}:${paddedMinutes}:${paddedSeconds}`
    : `${paddedMinutes}:${paddedSeconds}`;
}

function escapeAttribute(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
