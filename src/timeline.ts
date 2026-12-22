import type { ExplainerPlan } from "./plan";

interface SceneTiming {
  sceneId: string;
  startMs: number;
  endMs: number;
  durationMs: number;
}

export interface Timeline {
  title: string;
  totalDurationMs: number;
  scenes: SceneTiming[];
}

export function buildTimeline(plan: ExplainerPlan, input: unknown): Timeline {
  if (!Array.isArray(input) || input.length !== plan.scenes.length) {
    throw new Error("Timings must contain exactly one entry per scene.");
  }
  const ids = new Set(plan.scenes.map((scene) => scene.id));
  const durations = new Map<string, number>();
  for (const entry of input) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry) ||
        typeof entry.sceneId !== "string" || !ids.has(entry.sceneId)) {
      throw new Error("Timing entry must identify a scene in the plan.");
    }
    if (durations.has(entry.sceneId)) {
      throw new Error(`Duplicate timing for scene "${entry.sceneId}".`);
    }
    if (!Number.isSafeInteger(entry.durationMs) || entry.durationMs <= 0) {
      throw new Error(`Scene "${entry.sceneId}" durationMs must be a positive safe integer.`);
    }
    durations.set(entry.sceneId, entry.durationMs);
  }

  let cursor = 0;
  const scenes = plan.scenes.map((scene): SceneTiming => {
    const durationMs = durations.get(scene.id);
    if (durationMs === undefined) {
      throw new Error(`Missing timing for scene "${scene.id}".`);
    }
    const startMs = cursor;
    const endMs = startMs + durationMs;
    if (!Number.isSafeInteger(endMs)) {
      throw new Error("Total duration exceeds the safe integer range.");
    }
    cursor = endMs;
    return { sceneId: scene.id, startMs, endMs, durationMs };
  });
  return { title: plan.title, totalDurationMs: cursor, scenes };
}
