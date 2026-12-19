export interface Scene {
  id: string;
  title: string;
  narration: string;
}

export interface ExplainerPlan {
  title: string;
  scenes: Scene[];
}

export function validatePlan(value: unknown): ExplainerPlan {
  if (!isRecord(value)) {
    throw new Error("Plan must be a JSON object.");
  }
  if (!isNonEmptyString(value.title)) {
    throw new Error("Plan title must be a non-empty string.");
  }
  if (!Array.isArray(value.scenes) || value.scenes.length < 3 || value.scenes.length > 6) {
    throw new Error("Plan must contain between 3 and 6 scenes.");
  }

  const seenIds = new Set<string>();
  const scenes = value.scenes.map((scene, index): Scene => {
    const label = `Scene ${index + 1}`;
    if (!isRecord(scene)) {
      throw new Error(`${label} must be an object.`);
    }
    if (!isNonEmptyString(scene.id)) {
      throw new Error(`${label} ID must be a non-empty string.`);
    }
    if (seenIds.has(scene.id)) {
      throw new Error(`Duplicate scene ID: "${scene.id}".`);
    }
    seenIds.add(scene.id);

    if (!isNonEmptyString(scene.title)) {
      throw new Error(`${label} title must be a non-empty string.`);
    }
    if (!isNonEmptyString(scene.narration)) {
      throw new Error(`${label} narration must be a non-empty string.`);
    }

    return { id: scene.id, title: scene.title, narration: scene.narration };
  });

  return { title: value.title, scenes };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
