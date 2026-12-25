const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, mkdirSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const test = require("node:test");

const cli = resolve(__dirname, "../dist/cli.js");
function run(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], {encoding: "utf8", timeout: 60000});
  if (result.error) throw result.error;
  return result;
}
function writeWav(file, samples, rate = 16000) {
  // Generate a silent PCM fixture with an exact number of samples.
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(samples * 2, 40);
  writeFileSync(file, wav);
}
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "explainer-audio-"));
  t.after(() => rmSync(dir, {recursive: true, force:true}));
  mkdirSync(join(dir, "clips"));
  const plan = join(dir, "plan.json");
  const manifest = join(dir, "audio.json");
  const entries = ["a", "b", "c"].map(sceneId => ({sceneId, path: "clips/" + sceneId + " voice.wav"}));
  writeFileSync(plan, JSON.stringify({ title: "Demo", scenes: entries.map(({sceneId:id}) => ({id, title:id, narration:"Demo"})) }));
  writeWav(join(dir, entries[0].path), 16000);
  writeWav(join(dir, entries[1].path), 16001);
  writeWav(join(dir, entries[2].path), 4800, 8000);
  return {dir, plan, manifest, entries};
}

test("measures local WAV clips in plan order and rounds up without cutting audio", (t) => {
  const {dir, plan, manifest, entries} = fixture(t);
  writeFileSync(manifest, JSON.stringify([entries[2], entries[0], entries[1]]));
  const result = run("--audio-timings", plan, manifest);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.deepEqual(JSON.parse(result.stdout), [
    {sceneId: "a", durationMs: 1000},
    {sceneId: "b", durationMs: 1040},
    {sceneId: "c", durationMs: 600}
  ]);
  const timings = join(dir, "measured.json");
  writeFileSync(timings, result.stdout);
  const timeline = run("--timeline", plan, timings);
  assert.equal(timeline.status, 0, timeline.stderr);
  assert.equal(JSON.parse(timeline.stdout).totalDurationMs, 2640);
});

test("rejects invalid manifests, remote URLs and missing paths before emitting timings", (t) => {
  const {plan, manifest, entries} = fixture(t);
  for (const [input, error] of [
    [entries.slice(1), /exactly one/],
    [[entries[0], entries[0], entries[2]], /Duplicate audio/],
    [[{...entries[0], sceneId:"other"}, ...entries.slice(1)], /identify a scene/],
    [[{...entries[0], path:"https://example.invalid/remote.wav"}, ...entries.slice(1)], /local .wav/],
    [[{...entries[0], path:"clips/missing.wav"}, ...entries.slice(1)], /readable local WAV/]
  ]) {
    writeFileSync(manifest, JSON.stringify(input));
    const result = run("--audio-timings", plan, manifest);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, error);
  }
});

test("rejects an invalid or empty WAV file", (t) => {
  const {dir, plan, manifest, entries} = fixture(t);
  writeFileSync(manifest, JSON.stringify(entries));
  const file = join(dir, entries[0].path);
  writeFileSync(file, "not a WAV");
  let result = run("--audio-timings", plan, manifest);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /Could not measure WAV audio/);
  writeWav(file, 0);
  result = run("--audio-timings", plan, manifest);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /Expected nonempty|Could not measure WAV audio/);
});
