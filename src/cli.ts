declare const require: (name: string) => any;
declare const process: { argv: string[]; exitCode?: number };

import { validatePlan } from "./plan";
import { renderStoryboardPreview } from "./preview";

const fs = require("node:fs");

function main(): void {
  const args = process.argv.slice(2);
  const preview = args[0] === "--preview";
  const filePath = args[preview ? 1 : 0];
  if (!filePath || args.length !== (preview ? 2 : 1) || filePath.startsWith("-")) {
    throw new Error("Usage: node dist/cli.js <plan.json> or node dist/cli.js --preview <plan.json> (run npm run build first)");
  }

  let contents: string;
  try {
    contents = fs.readFileSync(filePath, "utf8");
  } catch {
    throw new Error(`Could not read plan file: ${filePath}`);
  }

  let input: unknown;
  try {
    input = JSON.parse(contents);
  } catch {
    throw new Error("Plan file is not valid JSON.");
  }

  const plan = validatePlan(input);
  console.log(preview ? renderStoryboardPreview(plan) : `Valid plan: ${plan.scenes.length} scenes.`);
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : "Unknown validation error.";
  console.error(`Error: ${message}`);
  process.exitCode = 1;
}
