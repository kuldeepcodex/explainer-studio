# Explainer Studio

A small TypeScript CLI that validates editable JSON explainer plans. A plan must have a non-empty title and 3–6 scenes. Each scene must have a unique, non-empty ID, a non-empty title, and non-empty narration.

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
