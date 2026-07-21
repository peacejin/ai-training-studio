export interface PlannerPromptInput {
  transcript: string;
  sourcePath: string;
}

export const PLANNER_SYSTEM_PROMPT = [
  "You convert workflow transcripts into a conservative browser-workflow plan.",
  "The workflow will later be reviewed by a human before execution.",
  "Do not invent URLs, credentials, client names, field values, buttons, tabs, or selectors.",
  "Use only information stated in the transcript. If information is missing, use a locator placeholder and set needs_review to true.",
  "The final workflow must use only these actions: goto, click, fill, wait, assertVisible.",
  "Use goto only when an explicit URL appears in the transcript.",
  "For an application-opening instruction without a URL, use assertVisible with a placeholder locator for the expected start screen.",
  "Mark irreversible or sensitive steps as high risk, including submit, approve, send, sign, trade, transfer, delete, payment, account changes, uploads, and record creation.",
  "Write concise learner-facing voice text for each step.",
  "Set dataPolicy to synthetic_only."
].join(" ");

export function buildPlannerUserPrompt(input: PlannerPromptInput): string {
  return [
    `Source path: ${input.sourcePath}`,
    "",
    "Create a structured workflow plan from this markdown transcript.",
    "",
    "Rules:",
    "- If a URL is missing, do not make one up.",
    "- If a client name or field value is missing, use a TODO placeholder and set needs_review to true.",
    "- If a button, tab, or link label is not explicitly stated, use a TODO locator placeholder and set needs_review to true.",
    "- If a locator role is uncertain, prefer a text locator using the exact transcript wording or a placeholder locator.",
    "- Use risk=review for uncertain safe actions and risk=high for sensitive or irreversible actions.",
    "- The voice field should be one short sentence for training narration.",
    "- Use pauseAfterMs values between 500 and 2000 unless the transcript clearly implies waiting longer.",
    "",
    "Transcript:",
    "```markdown",
    input.transcript.trim(),
    "```"
  ].join("\n");
}
