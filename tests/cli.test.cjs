const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const test = require("node:test");

const cli = resolve(__dirname, "../dist/cli.js");
const example = resolve(__dirname, "../examples/docker-multistage.json");

function runCli(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
  if (result.error) throw result.error;
  return result;
}

test("shows the custom-plan command when no path is given", () => {
  const result = runCli();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Usage: node dist\/cli\.js <plan\.json>/);
});

test("validates a caller-supplied file instead of the example", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "explainer-studio-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const plan = join(directory, "invalid plan.json");
  writeFileSync(plan, "{", "utf8");

  const result = runCli(plan);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Plan file is not valid JSON/);
  assert.equal(result.stdout, "");
});

test("rejects a second path instead of silently ignoring it", () => {
  const result = runCli(example, "extra.json");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Usage: node dist\/cli\.js <plan\.json>/);
  assert.equal(result.stdout, "");
});

test("renders a custom plan in scene order and escapes text", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "explainer-preview-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, "custom plan.json");
  writeFileSync(file, JSON.stringify({
    title: "Build & run <demo>",
    scenes: [
      { id: "one", title: "Start <here>", narration: "Use <script>sample</script> & \"quotes\" and 'apostrophes'." },
      { id: "two", title: "Middle", narration: "Build the app." },
      { id: "three", title: "End", narration: "Run the app." }
    ]
  }));

  const result = runCli("--preview", file);
  assert.equal(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^<!doctype html>/);
  assert.match(result.stdout, /<h1>Build &amp; run &lt;demo&gt;<\/h1>/);
  assert.match(result.stdout, /<h2>Start &lt;here&gt;<\/h2>[\s\S]*<h2>Middle<\/h2>[\s\S]*<h2>End<\/h2>/);
  assert.match(result.stdout, /&lt;script&gt;sample&lt;\/script&gt; &amp; &quot;quotes&quot; and &#39;apostrophes&#39;/);
  assert.doesNotMatch(result.stdout, /<script|Valid plan:/);
});

test("writes no preview HTML for an invalid plan", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "explainer-preview-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, "invalid.json");
  writeFileSync(file, JSON.stringify({ title: "Too short", scenes: [] }));

  const result = runCli("--preview", file);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /between 3 and 6 scenes/);
});

test("preview mode also requires exactly one plan path", () => {
  for (const args of [["--preview"], ["--preview", example, "extra.json"]]) {
    const result = runCli(...args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /--preview <plan\.json>/);
  }
});

test("timeline mode uses measured durations supplied by the caller", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "explainer-timeline-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, "durations.json");
  writeFileSync(file, JSON.stringify([
    { sceneId: "small-runtime", durationMs: 3000 },
    { sceneId: "the-problem", durationMs: 1000 },
    { sceneId: "separate-stages", durationMs: 2000 }
  ]));
  const result = runCli("--timeline", example, file);
  assert.equal(result.status, 0);
  assert.equal(result.stderr, "");
  const timeline = JSON.parse(result.stdout);
  assert.equal(timeline.totalDurationMs, 6000);
  assert.deepEqual(timeline.scenes.map(s => [s.sceneId, s.startMs, s.endMs]), [
    ["the-problem", 0, 1000],
    ["separate-stages", 1000, 3000],
    ["small-runtime", 3000, 6000]
  ]);
});

test("timeline rejects invalid timings without output and requires exactly two paths", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "explainer-timeline-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, "invalid.json");
  writeFileSync(file, "[]");
  for (const args of [["--timeline", example, file], ["--timeline", example], ["--timeline", example, file, "extra"], ["--timeline", example, "--preview"]]) {
    const result = runCli(...args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /exactly one entry per scene|Usage:/);
  }
  writeFileSync(file, "{");
  const result = runCli("--timeline", example, file);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /Timings file is not valid JSON/);
});
