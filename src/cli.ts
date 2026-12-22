declare const require: (name: string) => any;
declare const process: { argv: string[]; exitCode?: number };

import { validatePlan } from "./plan";
import { renderStoryboardPreview } from "./preview";
import { buildTimeline } from "./timeline";

const fs = require("node:fs");

function readJson(filePath: string, label: string): unknown {
  let contents: string;
  try {
    contents = fs.readFileSync(filePath, "utf8");
  } catch {
    throw new Error(`Could not read ${label.toLowerCase()} file: ${filePath}`);
  }
  try {
    return JSON.parse(contents);
  } catch {
    throw new Error(`${label} file is not valid JSON.`);
  }
}

function main(): void {
  const args = process.argv.slice(2);
  const preview = args[0] === "--preview";
  const timeline = args[0] === "--timeline";
  const paths = preview || timeline ? args.slice(1) : args;
  if (paths.length !== (timeline ? 2 : 1) || paths.some(path => !path || path.startsWith("-"))) {
    throw new Error("Usage: node dist/cli.js <plan.json> or node dist/cli.js --preview <plan.json> or node dist/cli.js --timeline <plan.json> <timings.json> (run npm run build first)");
  }

  const plan = validatePlan(readJson(paths[0], "Plan"));
  if (timeline) {
    console.log(JSON.stringify(buildTimeline(plan, readJson(paths[1], "Timings")), null, 2));
  } else {
    console.log(preview ? renderStoryboardPreview(plan) : `Valid plan: ${plan.scenes.length} scenes.`);
  }
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : "Unknown validation error.";
  console.error(`Error: ${message}`);
  process.exitCode = 1;
}
