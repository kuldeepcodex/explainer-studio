const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const test = require("node:test");

const cli = resolve(__dirname, "../dist/cli.js");
function run(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], {encoding: "utf8", timeout: 60000});
  if (result.error) throw result.error;
  return result;
}
function writeWav(file, samples, rate = 16000, frequency = 0) {
  // Generate a silent PCM fixture with an exact number of samples.
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(samples * 2, 40);
  if (frequency) {
    for (let i = 0; i < samples; i++) wav.writeInt16LE(Math.round(12000 * Math.sin(2*Math.PI*frequency*i/rate)), 44+i*2);
  }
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

test("renders supplied narration in scene order with individual frame-boundary padding", (t) => {
  const {dir, plan, manifest, entries} = fixture(t);
  // Unequal lengths, all slightly off-frame. Isolated test signals identify
  // each clip in decoded audio and reveal any accumulation of timing errors.
  writeWav(join(dir, entries[0].path), 15376, 16000, 440);  // 961 ms -> 1000
  writeWav(join(dir, entries[1].path), 18576, 16000, 760);  // 1161 ms -> 1200
  writeWav(join(dir, entries[2].path), 14096, 16000, 1200); // 881 ms -> 920
  writeFileSync(manifest, JSON.stringify([entries[2], entries[0], entries[1]]));
  const output = join(dir, "narrated preview.mp4");
  const result = run("--render-narrated", plan, manifest, output);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /supplied narration/);

  const probe = spawnSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", output], {encoding:"utf8"});
  assert.equal(probe.status, 0, probe.stderr);
  const data = JSON.parse(probe.stdout);
  assert.equal(data.streams.length, 2);
  const video = data.streams.find(s => s.codec_type === "video");
  const audio = data.streams.find(s => s.codec_type === "audio");
  assert.equal(video.codec_name, "h264");
  assert.equal(video.nb_frames, "78");
  assert.equal(video.avg_frame_rate, "25/1");
  assert.equal(audio.codec_name, "aac");
  assert.equal(audio.sample_rate, "48000");
  assert.equal(audio.channels, 1);
  assert.ok(Math.abs(Number(data.format.duration) - 3.12) <= 0.04);
  assert.ok(Math.abs(Number(audio.duration) - 3.12) <= 0.04);

  const decoded = spawnSync("ffmpeg", ["-v", "error", "-i", output, "-map", "0:a:0", "-f", "s16le", "-ar", "48000", "-ac", "1", "-"], {maxBuffer: 1024*1024});
  assert.equal(decoded.status, 0, decoded.stderr.toString());
  const pcm = decoded.stdout;
  assert.ok(pcm.length >= 3.12 * 48000 * 2 - 2048);
  function amplitude(frequency, seconds, length = 0.02) {
    const start = Math.round(seconds * 48000);
    const count = Math.round(length * 48000);
    let sine = 0, cosine = 0;
    for (let i = 0; i < count; i++) {
      const value = pcm.readInt16LE(2*(start+i));
      const angle = 2*Math.PI*frequency*i/48000;
      sine += value*Math.sin(angle); cosine += value*Math.cos(angle);
    }
    return 2*Math.hypot(sine, cosine)/count;
  }
  assert.ok(amplitude(440, 0.2) > 5000);
  assert.ok(amplitude(760, 1.04) > 5000);
  assert.ok(amplitude(1200, 2.24) > 5000);
  // In the first and second padding gaps, a later clip must not start early.
  assert.ok(amplitude(760, 0.976, 0.012) < amplitude(760, 1.04) * 0.2);
  assert.ok(amplitude(1200, 2.176, 0.012) < amplitude(1200, 2.24) * 0.2);

  const original = readFileSync(output);
  const again = run("--render-narrated", plan, manifest, output);
  assert.equal(again.status, 1);
  assert.match(again.stderr, /already exists/);
  assert.deepEqual(readFileSync(output), original);
  writeFileSync(manifest, JSON.stringify(entries.slice(1)));
  const missing = join(dir, "missing.mp4");
  const invalid = run("--render-narrated", plan, manifest, missing);
  assert.equal(invalid.status, 1);
  assert.equal(existsSync(missing), false);
});
