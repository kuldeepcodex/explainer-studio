import type { ExplainerPlan } from "./plan";

const entities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => entities[character]);
}

export function renderStoryboardPreview(plan: ExplainerPlan): string {
  const title = escapeHtml(plan.title);
  const scenes = plan.scenes.map((scene) => [
    "      <li>",
    `        <h2>${escapeHtml(scene.title)}</h2>`,
    `        <p class="narration">${escapeHtml(scene.narration)}</p>`,
    "      </li>"
  ].join("\n")).join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} | Explainer Studio</title>
  <style>
    body { font: 1rem/1.55 system-ui, sans-serif; color: #172336; background: #f5f7fb; margin: 0; }
    main { max-width: 46rem; margin: auto; padding: 2rem 1rem; overflow-wrap: anywhere; }
    h1 { margin-block: .25rem .5rem; }
    h2 { margin: 0 0 .5rem; font-size: 1.15rem; }
    li { background: white; border: 1px solid #cbd5e1; border-radius: .65rem; margin-block: .8rem; padding: 1rem; }
    li::marker { font-weight: bold; }
    .narration { margin: 0; white-space: pre-wrap; }
  </style>
</head>
<body>
  <main>
    <header>
      <p>Explainer Studio · Storyboard preview</p>
      <h1>${title}</h1>
      <p>${plan.scenes.length} scenes</p>
    </header>
    <ol>
${scenes}
    </ol>
  </main>
</body>
</html>`;
}
