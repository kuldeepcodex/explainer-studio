declare const require: (name: string) => any;
declare const process: { argv: string[]; exitCode?: number };

import { validatePlan } from "./plan";
import { renderStoryboardPreview } from "./preview";
import { buildTimeline } from "./timeline";
import { renderMp4, renderNarratedMp4 } from "./render";
import { buildCaptions, renderSrt } from "./subtitles";
import { measureAudioScenes } from "./audio";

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
  const captioned = args[0] === "--render-captioned";
  const narrated = args[0] === "--render-narrated";
  const render = args[0] === "--render" || captioned || narrated;
  const srt = args[0] === "--srt";
  const audioTimings = args[0] === "--audio-timings";
  const paths = preview || timeline || srt || render || audioTimings ? args.slice(1) : args;
  if (paths.length !== (render ? 3 : timeline || srt || audioTimings ? 2 : 1) || paths.some(path => !path || path.startsWith("-"))) {
    throw new Error("Usage: node dist/cli.js <plan.json> or node dist/cli.js --preview <plan.json> or node dist/cli.js --timeline <plan.json> <timings.json> or node dist/cli.js --render <plan.json> <timings.json> <output.mp4> or node dist/cli.js --render-captioned <plan.json> <timings.json> <output.mp4> or node dist/cli.js --srt <plan.json> <timings.json> or node dist/cli.js --audio-timings <plan.json> <audio.json> or node dist/cli.js --render-narrated <plan.json> <audio.json> <output.mp4> (run npm run build first)");
  }

  const plan = validatePlan(readJson(paths[0], "Plan"));
  if (narrated) {
    const audio = measureAudioScenes(plan, readJson(paths[1], "Audio manifest"), paths[1]);
    renderNarratedMp4(plan, audio, paths[2]);
    console.log("Rendered captioned MP4 with supplied narration.");
  } else if (render) {
    renderMp4(plan, buildTimeline(plan, readJson(paths[1], "Timings")), paths[2], captioned);
    console.log(captioned ? "Rendered captioned silent MP4." : "Rendered silent MP4 scene cards.");
  } else if (audioTimings) {
    const audio = measureAudioScenes(plan, readJson(paths[1], "Audio manifest"), paths[1]);
    console.log(JSON.stringify(audio.map(({sceneId, durationMs}) => ({sceneId, durationMs})), null, 2));
  } else if (srt) {
    console.log(renderSrt(buildCaptions(plan, buildTimeline(plan, readJson(paths[1], "Timings")))));
  } else if (timeline) {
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
