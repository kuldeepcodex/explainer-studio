const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const test = require("node:test");

const cli = resolve(__dirname, "../dist/cli.js");
function run(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", timeout: 30000 });
  if (result.error) throw result.error;
  return result;
}
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "explainer-mp4-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const plan = join(dir, "plan.json");
  const timings = join(dir, "timings.json");
  const output = join(dir, "preview with spaces.mp4");
  writeFileSync(plan, JSON.stringify({
    title: "Demo",
    scenes: ["first", "second", "third"].map(id => ({
      id, title: id + " 100% 'quoted': [text]", narration: "Demo"
    }))
  }));
  writeFileSync(timings, JSON.stringify(["first", "second", "third"].map(sceneId => ({ sceneId, durationMs: 400 }))));
  return {plan, timings, output};
}

test("renders a playable three-scene H.264 MP4 without audio", (t) => {
  const {plan, timings, output} = fixture(t);
  const result = run("--render", plan, timings, output);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Rendered silent MP4/);
  const probe = spawnSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", output], { encoding: "utf8" });
  assert.equal(probe.status, 0, probe.stderr);
  const data = JSON.parse(probe.stdout);
  assert.equal(data.streams.length, 1);
  const video = data.streams[0];
  assert.equal(video.codec_name, "h264");
  assert.equal(video.width, 960);
  assert.equal(video.height, 540);
  assert.equal(video.avg_frame_rate, "25/1");
  assert.equal(Number(video.nb_frames), 30);
  assert.equal(Number(data.format.duration), 1.2);
  // Confirm the file decodes and each scene boundary changes the image.
  const decoded = spawnSync("ffmpeg", ["-v", "error", "-i", output, "-f", "framemd5", "-"], { encoding: "utf8" });
  assert.equal(decoded.status, 0, decoded.stderr);
  const frames = decoded.stdout.split("\n").filter(line => /^\s*0,/.test(line)).map(line => line.split(",").pop().trim());
  assert.equal(frames.length, 30);
  assert.equal(new Set([frames[0], frames[10], frames[20]]).size, 3);
  const bytes = readFileSync(output);
  const again = run("--render", plan, timings, output);
  assert.equal(again.status, 1);
  assert.match(again.stderr, /already exists/);
  assert.deepEqual(readFileSync(output), bytes);
});

test("rejects invalid render paths and non-frame-aligned durations without creating output", (t) => {
  const {plan, timings, output} = fixture(t);
  let result = run("--render", plan, timings);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Usage:/);
  result = run("--render", plan, timings, output + ".txt");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\.mp4 file/);
  writeFileSync(timings, JSON.stringify(["first", "second", "third"].map(sceneId => ({ sceneId, durationMs: 401 }))));
  result = run("--render", plan, timings, output);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /divisible by 40 ms/);
  assert.equal(existsSync(output), false);
});

test("burns changing caption text into MP4 frames in the same scene", (t) => {
  const {plan, timings, output} = fixture(t);
  const data = JSON.parse(readFileSync(plan, "utf8"));
  data.scenes[0].narration = "A".repeat(36) + " " + "B".repeat(36) + " Next cue: 100% <literal>";
  writeFileSync(plan, JSON.stringify(data));
  writeFileSync(timings, JSON.stringify(["first", "second", "third"].map(sceneId => ({sceneId, durationMs: 1200}))));
  const result = run("--render-captioned", plan, timings, output);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Rendered captioned silent MP4/);
  const frame = (seconds, file) => spawnSync("ffmpeg", ["-v", "error", "-ss", seconds, "-i", file, "-frames:v", "1", "-vf", "crop=960:140:0:400", "-f", "rawvideo", "-pix_fmt", "gray", "-"], {maxBuffer: 1024*1024});
  const first = frame("0.2", output);
  const next = frame("0.8", output);
  assert.equal(first.status, 0, first.stderr.toString());
  assert.equal(next.status, 0, next.stderr.toString());
  assert.equal(first.stdout.length, 960*140);
  assert.equal(next.stdout.length, 960*140);
  // Bright pixels in both frames prove visible glyphs, not just a dark bar.
  assert.ok(first.stdout.some(pixel => pixel > 200));
  assert.ok(next.stdout.some(pixel => pixel > 200));
  assert.notDeepEqual(first.stdout, next.stdout);
  const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "json", output], {encoding:"utf8"});
  assert.equal(probe.status, 0, probe.stderr);
  assert.equal(Number(JSON.parse(probe.stdout).format.duration), 3.6);
});
