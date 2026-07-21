import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { VideoTimeline } from "./types";

export async function readVideoTimeline(
  timelinePath: string
): Promise<VideoTimeline> {
  return JSON.parse(await readFile(timelinePath, "utf8")) as VideoTimeline;
}

export async function writeVideoTimeline(
  timelinePath: string,
  timeline: VideoTimeline
): Promise<void> {
  await mkdir(path.dirname(timelinePath), { recursive: true });
  await writeFile(timelinePath, `${JSON.stringify(timeline, null, 2)}\n`, "utf8");
}

export function formatSeconds(durationMs: number): string {
  return (durationMs / 1000).toFixed(3);
}

export function secondsNumber(durationMs: number): number {
  return Number((durationMs / 1000).toFixed(3));
}
