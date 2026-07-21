import type { VideoTimeline } from "./types";

export function buildSrtCaptions(timeline: VideoTimeline): string {
  return `${timeline.steps
    .map((step, index) =>
      [
        String(index + 1),
        `${formatSrtTimestamp(step.startMs)} --> ${formatSrtTimestamp(step.endMs)}`,
        normalizeCaptionText(step.caption)
      ].join("\n")
    )
    .join("\n\n")}\n`;
}

export function formatSrtTimestamp(milliseconds: number): string {
  const totalMilliseconds = Math.max(0, Math.round(milliseconds));
  const hours = Math.floor(totalMilliseconds / 3_600_000);
  const minutes = Math.floor((totalMilliseconds % 3_600_000) / 60_000);
  const seconds = Math.floor((totalMilliseconds % 60_000) / 1000);
  const remainder = totalMilliseconds % 1000;

  return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)},${pad(
    remainder,
    3
  )}`;
}

function normalizeCaptionText(text: string): string {
  return text.replace(/\r\n/g, "\n").trim();
}

function pad(value: number, length: number): string {
  return String(value).padStart(length, "0");
}
