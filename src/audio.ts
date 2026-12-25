declare const require: (name: string) => any;
import type { ExplainerPlan } from "./plan";
import { buildTimeline } from "./timeline";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

export interface AudioScene {
  sceneId: string;
  audioPath: string;
  durationMs: number;
}

function measureWav(file: string): number {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > 128 * 1024 * 1024) throw new Error();
  } catch {
    throw new Error(`Audio must be a readable local WAV file of at most 128 MiB: ${file}`);
  }
  // Force the WAV demuxer and local file protocol; do not accept external URLs or
  // streaming playlists. Pass arguments directly, never interpolate a shell command.
  const result = spawnSync("ffprobe", [
    "-v", "error", "-protocol_whitelist", "file", "-f", "wav",
    "-show_entries", "stream=codec_name,codec_type,sample_rate,channels,time_base,duration_ts",
    "-of", "json", "-i", file
  ], { encoding: "utf8", timeout: 15000, maxBuffer: 1024 * 1024 });
  if (result.error?.code === "ENOENT") throw new Error("FFprobe is required to measure narration.");
  if (result.error || result.status !== 0 || result.stderr.trim()) {
    throw new Error(`Could not measure WAV audio: ${file}`);
  }
  let streams: any[];
  try {
    streams = JSON.parse(result.stdout).streams;
  } catch {
    throw new Error(`Invalid FFprobe response for: ${file}`);
  }
  const stream = Array.isArray(streams) && streams.length === 1 ? streams[0] : null;
  const sampleRate = Number(stream?.sample_rate);
  const samples = Number(stream?.duration_ts);
  if (!stream || stream.codec_type !== "audio" || stream.codec_name !== "pcm_s16le" ||
      ![1, 2].includes(stream.channels) || !Number.isSafeInteger(sampleRate) ||
      sampleRate < 8000 || sampleRate > 48000 || stream.time_base !== `1/${sampleRate}` ||
      !Number.isSafeInteger(samples) || samples <= 0) {
    throw new Error(`Expected nonempty 16-bit PCM WAV (mono/stereo, 8–48 kHz): ${file}`);
  }
  // Round up to the next frame exactly, so an audio clip is never cut short by
  // the 25 fps renderer. Use integer math to avoid rounding floating point ties.
  const frames = (BigInt(samples) * 25n + BigInt(sampleRate) - 1n) / BigInt(sampleRate);
  const durationMs = Number(frames * 40n);
  if (!Number.isSafeInteger(durationMs) || durationMs > 600000) {
    throw new Error("Narration duration exceeds 10 minutes.");
  }
  return durationMs;
}

export function measureAudioScenes(plan: ExplainerPlan, input: unknown, manifestFile: string): AudioScene[] {
  if (!Array.isArray(input) || input.length !== plan.scenes.length) {
    throw new Error("Audio manifest must contain exactly one entry per scene.");
  }
  const ids = new Set(plan.scenes.map(scene => scene.id));
  const paths = new Map<string, string>();
  for (const entry of input) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) ||
        typeof entry.sceneId !== "string" || !ids.has(entry.sceneId) ||
        typeof entry.path !== "string" || !entry.path.trim() ||
        !entry.path.toLowerCase().endsWith(".wav") || entry.path.includes("\u0000") ||
        /^[a-z][a-z0-9+.-]*:\/\//i.test(entry.path)) {
      throw new Error("Each audio entry must identify a scene and a local .wav path.");
    }
    if (paths.has(entry.sceneId)) throw new Error(`Duplicate audio for scene "${entry.sceneId}".`);
    paths.set(entry.sceneId, path.resolve(path.dirname(path.resolve(manifestFile)), entry.path));
  }
  const audio = plan.scenes.map(scene => {
    const audioPath = paths.get(scene.id);
    if (audioPath === undefined) throw new Error(`Missing audio for scene "${scene.id}".`);
    return { sceneId: scene.id, audioPath, durationMs: measureWav(audioPath) };
  });
  if (buildTimeline(plan, audio).totalDurationMs > 600000) {
    throw new Error("Total narration duration exceeds 10 minutes.");
  }
  return audio;
}
