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
