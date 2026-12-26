declare const require: (name: string) => any;
import type { ExplainerPlan } from "./plan";
import { buildTimeline } from "./timeline";
import type { Timeline } from "./timeline";
import type { AudioScene } from "./audio";
import { buildCaptions } from "./subtitles";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");

const FRAME_MS = 40; // 25 frames per second
const COLORS = ["0x172336", "0x204c53", "0x363359"];

function cardTitle(title: string): string {
  const chars = Array.from(title.trim().replace(/\s+/gu, " "));
  if (chars.length > 100 || /[\u0000-\u001f\u007f]/u.test(chars.join(""))) {
    throw new Error("MP4 scene titles must contain at most 100 printable characters.");
  }
  const lines: string[] = [];
  while (chars.length > 28) {
    const split = chars.slice(0, 29).lastIndexOf(" ");
    const end = split >= 20 ? split : 28;
    lines.push(chars.splice(0, end).join(""));
    if (chars[0] === " ") chars.shift();
  }
  if (chars.length) lines.push(chars.join(""));
  return lines.join("\n");
}

function ffmpeg(args: string[], directory: string): void {
  const result = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-n", ...args], {
    cwd: directory, encoding: "utf8", timeout: 120000, maxBuffer: 1024 * 1024
  });
  if (result.error) {
    if (result.error.code === "ENOENT") throw new Error("FFmpeg is required for MP4 rendering.");
    throw new Error(`FFmpeg failed: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`FFmpeg failed: ${String(result.stderr).trim() || "unknown error"}`);
  }
}

export function renderMp4(plan: ExplainerPlan, timeline: Timeline, outputFile: string, captioned = false): void {
  if (!outputFile.toLowerCase().endsWith(".mp4")) {
    throw new Error("Render output must be an .mp4 file.");
  }
  const output = path.resolve(outputFile);
  // Never overwrite an existing file, even if it appears while rendering.
  if (fs.existsSync(output)) throw new Error("Render output already exists.");
  if (timeline.totalDurationMs > 600000 ||
      timeline.scenes.some(scene => scene.durationMs % FRAME_MS !== 0)) {
    throw new Error("MP4 requires scene durations divisible by 40 ms and a total of at most 10 minutes.");
  }
  const titles = plan.scenes.map(scene => cardTitle(scene.title));
  const captions = captioned ? buildCaptions(plan, timeline) : [];
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "explainer-render-"));
  try {
    const files: string[] = [];
    for (let i = 0; i < plan.scenes.length; i++) {
      // Keep caller-controlled text out of the filter and concat syntax.
      fs.writeFileSync(path.join(directory, "title.txt"), titles[i], "utf8");
      const file = `scene-${i}.mp4`;
      const filters = [
        "drawbox=x=64:y=80:w=832:h=380:color=white@0.10:t=fill",
        `drawtext=textfile=title.txt:expansion=none:fontcolor=white:fontsize=32:line_spacing=10:x=(w-tw)/2:y=${captioned ? "(h-th)/2-40" : "(h-th)/2"}`,
        `drawtext=text='SCENE ${i + 1} / ${plan.scenes.length}':fontcolor=white:fontsize=20:x=(w-tw)/2:y=${captioned ? 75 : 105}`
      ];
      if (captioned) {
        filters.push("drawbox=x=0:y=400:w=960:h=140:color=black@0.75:t=fill");
        const timing = timeline.scenes[i];
        captions.filter(cue => cue.sceneId === timing.sceneId).forEach((cue, index) => {
          const captionFile = `caption-${index}.txt`;
          fs.writeFileSync(path.join(directory, captionFile), cue.text, "utf8");
          const start = ((cue.startMs - timing.startMs) / 1000).toFixed(3);
          const end = ((cue.endMs - timing.startMs) / 1000).toFixed(3);
          filters.push(`drawtext=textfile=${captionFile}:expansion=none:fontcolor=white:fontsize=24:line_spacing=8:x=(w-tw)/2:y=430:enable='gte(t,${start})*lt(t,${end})'`);
        });
      }
      const filter = filters.join(",");
      ffmpeg(["-f", "lavfi", "-i", `color=c=${COLORS[i % COLORS.length]}:s=960x540:r=25`,
        "-filter_threads", "1", "-vf", filter, "-frames:v", String(timeline.scenes[i].durationMs / FRAME_MS),
        "-an", "-c:v", "libx264", "-threads", "2", "-preset", "fast", "-pix_fmt", "yuv420p", file], directory);
      files.push(file);
    }
    fs.writeFileSync(path.join(directory, "scenes.txt"), files.map(file => `file '${file}'`).join("\n") + "\n");
    ffmpeg(["-f", "concat", "-safe", "1", "-i", "scenes.txt", "-c", "copy",
      "-movflags", "+faststart", "video.mp4"], directory);
    fs.copyFileSync(path.join(directory, "video.mp4"), output, fs.constants.COPYFILE_EXCL);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

/** Render a captioned preview with one supplied WAV recording per scene. */
export function renderNarratedMp4(plan: ExplainerPlan, audio: AudioScene[], outputFile: string): void {
  if (!outputFile.toLowerCase().endsWith(".mp4")) {
    throw new Error("Render output must be an .mp4 file.");
  }
  const output = path.resolve(outputFile);
  if (fs.existsSync(output)) throw new Error("Render output already exists.");
  const timeline = buildTimeline(plan, audio);
  const byId = new Map(audio.map(scene => [scene.sceneId, scene.audioPath]));
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "explainer-narrated-"));
  try {
    renderMp4(plan, timeline, path.join(directory, "silent.mp4"), true);

    const track = path.join(directory, "narration.pcm");
    // Mono 48 kHz signed 16-bit PCM: 48 samples per millisecond. Pad each
    // recording separately to the corresponding exact video frame boundary.
    for (const timing of timeline.scenes) {
      const source = byId.get(timing.sceneId);
      if (source === undefined) throw new Error("Missing narration file.");
      const sampleCount = timing.durationMs * 48;
      ffmpeg(["-protocol_whitelist", "file", "-f", "wav", "-i", source,
        "-map", "0:a:0", "-af", `aresample=48000,apad=whole_len=${sampleCount},atrim=end_sample=${sampleCount}`,
        "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", "-f", "s16le", "scene.pcm"], directory);
      const segment = path.join(directory, "scene.pcm");
      const pcm = fs.readFileSync(segment);
      if (pcm.length !== sampleCount * 2) throw new Error("Unexpected narration sample count.");
      fs.appendFileSync(track, pcm);
      fs.unlinkSync(segment);
    }
    // Encode the complete continuous audio track only once, avoiding per-scene
    // AAC encoder-delay gaps. Existing MP4 video is copied without re-encoding.
    ffmpeg(["-i", "silent.mp4", "-f", "s16le", "-ar", "48000", "-ac", "1", "-i", "narration.pcm",
      "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "96k",
      "-movflags", "+faststart", "narrated.mp4"], directory);
    fs.copyFileSync(path.join(directory, "narrated.mp4"), output, fs.constants.COPYFILE_EXCL);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}
