import type { ExplainerPlan } from "./plan";
import type { Timeline } from "./timeline";

export interface Caption {
  sceneId: string;
  startMs: number;
  endMs: number;
  text: string;
}

const MAX_LINE = 36;
const MIN_CUE_MS = 400;

function splitText(narration: string): string[] {
  const normalized = narration.trim().replace(/\s+/gu, " ");
  const chars = Array.from(normalized);
  if (chars.length > 1200 || /[\u0000-\u001f\u007f]/u.test(normalized)) {
    throw new Error("Captions require at most 1200 printable narration characters per scene.");
  }
  const lines: string[] = [];
  let line = "";
  for (const word of normalized.split(" ")) {
    const wordChars = Array.from(word);
    if (Array.from(line + " " + word).length <= MAX_LINE && line) {
      line += " " + word;
      continue;
    }
    if (line) lines.push(line);
    while (wordChars.length > MAX_LINE) lines.push(wordChars.splice(0, MAX_LINE).join(""));
    line = wordChars.join("");
  }
  if (line) lines.push(line);
  const texts: string[] = [];
  for (let i = 0; i < lines.length; i += 2) texts.push(lines.slice(i, i + 2).join("\n"));
  return texts;
}

export function buildCaptions(plan: ExplainerPlan, timeline: Timeline): Caption[] {
  if (timeline.totalDurationMs > 600000) throw new Error("Captions support a total duration of at most 10 minutes.");
  return plan.scenes.flatMap((scene, index) => {
    const timing = timeline.scenes[index];
    const texts = splitText(scene.narration);
    if (timing.durationMs < texts.length * MIN_CUE_MS) {
      throw new Error(`Scene "${scene.id}" is too short for its narration captions.`);
    }
    // Estimated equal intervals within the scene, not word-level audio alignment.
    return texts.map((text, i) => ({
      sceneId: scene.id,
      startMs: timing.startMs + Math.floor(timing.durationMs * i / texts.length),
      endMs: timing.startMs + Math.floor(timing.durationMs * (i + 1) / texts.length),
      text
    }));
  });
}

function timestamp(ms: number): string {
  const pad = (value: number, width = 2) => String(value).padStart(width, "0");
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

export function renderSrt(captions: Caption[]): string {
  return captions.map((cue, i) =>
    `${i + 1}\n${timestamp(cue.startMs)} --> ${timestamp(cue.endMs)}\n${cue.text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}`
  ).join("\n\n") + "\n";
}
