declare const require: (name: string) => any;
import type { ExplainerPlan } from "./plan";
import type { Timeline } from "./timeline";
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
