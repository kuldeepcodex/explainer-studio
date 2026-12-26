# Explainer Studio

A local TypeScript and FFmpeg CLI for validating explainer plans, previewing storyboards, and exporting captioned MP4 videos with optional supplied narration. A plan must have a non-empty title and 3–6 scenes. Each scene must have a unique, non-empty ID, a non-empty title, and non-empty narration.

## Install

```sh
npm install
```

## Test

```sh
npm test
```

## Run the Docker multi-stage builds example

```sh
npm run example
```

`npm run example` always validates the bundled Docker plan. To validate your own plan, build the CLI and pass exactly one file path:

```sh
npm run build
node dist/cli.js path/to/plan.json
```

The example plan is at `examples/docker-multistage.json`. The CLI prints the scene count for a valid plan and prints an error with a nonzero exit status for invalid input.

## Preview the storyboard

```sh
npm run build
node dist/cli.js --preview examples/docker-multistage.json > docker-preview.html
```

Open `docker-preview.html` in any browser to review the scene titles and narration in order. You can substitute the path to your own plan. The preview is a static page that works offline; it does not render a video.

## Build a scene timeline

Supply the duration of each scene in milliseconds (for example, measured from its narration audio). The timings file is a JSON array of objects with `sceneId` and a positive integer `durationMs`. Each plan scene must appear exactly once. Input timing order does not matter.

```sh
npm run build
node dist/cli.js --timeline examples/docker-multistage.json examples/docker-timings.json > docker-timeline.json
```

The output is JSON with contiguous start and end times in plan order, each scene's duration, and a total duration. The bundled timing values are illustrative, not measured audio; this command does not generate narration or render video. Use actual measured durations for a real video.

## Render a silent MP4 preview

Install FFmpeg with the `drawtext` filter (font support) and `libx264` encoder on your computer. No network or media API is used by the renderer.

```sh
npm run build
node dist/cli.js --render examples/docker-multistage.json examples/docker-timings.json docker-preview.mp4
```

The first video renderer makes 960×540 scene-title cards at 25 frames per second. Scene durations must be multiples of 40 ms, with a total of at most 10 minutes. Titles are limited to 100 printable characters and require a font that supports their characters. The output must be a new MP4 file; existing files are not overwritten. The Docker example is 41 seconds of silent title cards, not a narrated explainer yet.

Run the renderer integration test with FFmpeg and FFprobe installed:

```sh
npm run build
node --test tests/render.integration.cjs
```

## Export subtitles and render them visibly

```sh
npm run build
node dist/cli.js --srt examples/docker-multistage.json examples/docker-timings.json > docker.srt
node dist/cli.js --render-captioned examples/docker-multistage.json examples/docker-timings.json docker-captioned.mp4
```

The SRT file and captioned MP4 both use the same narration cues. Long narration is wrapped into one- or two-line captions (up to 36 characters per line), spaced evenly within each scene. These timings are estimates, not word-level audio alignment. Captions require at most 1200 narration characters per scene, at least 400 ms per cue and a total duration of at most 10 minutes. The captioned MP4 is still silent and uses the same frame duration and output safety rules as `--render`. The original `--render` command still exports plain title cards.

## Measure scene durations from narration files

If you have a local recording for each scene, create an audio manifest (JSON). Each plan scene needs exactly one WAV file. Paths are relative to the manifest file unless absolute. For the bundled Docker plan, an example manifest is:

```json
[
  {"sceneId": "the-problem", "path": "audio/scene-1.wav"},
  {"sceneId": "separate-stages", "path": "audio/scene-2.wav"},
  {"sceneId": "small-runtime", "path": "audio/scene-3.wav"}
]
```

Use FFprobe (included with FFmpeg) and nonempty 16-bit PCM WAV recordings, mono or stereo, at 8–48 kHz. No media API or network access is needed. Each duration is rounded up to the next 40 ms video frame, so there is less than 40 ms of extra scene time per recording. The total is limited to 10 minutes.

```sh
npm run build
node dist/cli.js --audio-timings examples/docker-multistage.json audio.json > measured-timings.json
node dist/cli.js --timeline examples/docker-multistage.json measured-timings.json
```

The resulting timings can also be used with the existing SRT and MP4 commands. This step measures supplied audio. Use the narrated render command below to include the recordings; the earlier render commands are silent.

Run the WAV integration tests with FFprobe installed:

```sh
npm run build
node --test tests/audio.integration.cjs
```

## Render with supplied narration

Use the same audio manifest with one local PCM WAV recording per scene:

```sh
npm run build
node dist/cli.js --render-narrated examples/docker-multistage.json audio.json docker-narrated.mp4
```

This command measures the recordings, uses the measured scene timeline to render the captioned video, pads each audio clip to its scene's exact frame boundary and combines the audio and video in one MP4 (H.264 + mono AAC). It requires FFmpeg with `libx264`, `drawtext`, and AAC encoding plus FFprobe. The output must not exist yet. Captions are still approximate within each scene, not word-aligned. You supply the recordings; the project does not generate speech. The earlier render commands still produce silent previews.

Run all local checks:

```sh
npm test
npm run example
node --test tests/audio.integration.cjs tests/render.integration.cjs
```
