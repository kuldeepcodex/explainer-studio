const assert = require("node:assert/strict");
const test = require("node:test");
const { buildCaptions, renderSrt } = require("../dist/subtitles.js");
const { validatePlan } = require("../dist/plan.js");
const { buildTimeline } = require("../dist/timeline.js");
const { spawnSync } = require("node:child_process");
const { resolve } = require("node:path");

const narration = "A".repeat(36) + " " + "B".repeat(36) + " final";
const plan = validatePlan({title: "Demo", scenes: [
  {id: "a", title: "A", narration},
  {id: "b", title: "B", narration: "Keep <text> & marks."},
  {id: "c", title: "C", narration: "Last scene."}
]});
const timings = [1001, 2000, 3000].map((durationMs, i) => ({sceneId: plan.scenes[i].id, durationMs}));

test("splits and times narration cues without gaps across scenes", () => {
  const cues = buildCaptions(plan, buildTimeline(plan, timings));
  assert.deepEqual(cues.map(c => [c.sceneId, c.startMs, c.endMs]), [
    ["a", 0, 500], ["a", 500, 1001], ["b", 1001, 3001], ["c", 3001, 6001]
  ]);
  assert.equal(cues[0].text, "A".repeat(36) + "\n" + "B".repeat(36));
  assert.equal(cues[1].text, "final");
  assert.match(renderSrt(cues), /^1\n00:00:00,000 --> 00:00:00,500\n/);
  assert.match(renderSrt(cues), /00:00:01,001 --> 00:00:03,001\nKeep &lt;text&gt; &amp; marks\./);
  assert.match(renderSrt(cues), /00:00:03,001 --> 00:00:06,001\nLast scene\.\n$/);
});

test("rejects too-short scenes, control characters and oversized narration", () => {
  const short = [{sceneId:"a", durationMs:799}, ...timings.slice(1)];
  assert.throws(() => buildCaptions(plan, buildTimeline(plan, short)), /too short/);
  for (const narration of ["x".repeat(1201), "x\u0000y"]) {
    const bad = {...plan, scenes: [{...plan.scenes[0], narration}, ...plan.scenes.slice(1)]};
    assert.throws(() => buildCaptions(bad, buildTimeline(bad, timings)), /printable narration/);
  }
});

test("CLI emits only SRT for valid input and fails without output for wrong arguments", () => {
  const cli = resolve(__dirname, "../dist/cli.js");
  const example = resolve(__dirname, "../examples/docker-multistage.json");
  const timingFile = resolve(__dirname, "../examples/docker-timings.json");
  const result = spawnSync(process.execPath, [cli, "--srt", example, timingFile], {encoding: "utf8"});
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^1\n00:00:00,000 --> /);
  assert.match(result.stdout, /00:00:41,000/);
  const bad = spawnSync(process.execPath, [cli, "--srt", example], {encoding: "utf8"});
  assert.equal(bad.status, 1);
  assert.equal(bad.stdout, "");
});
