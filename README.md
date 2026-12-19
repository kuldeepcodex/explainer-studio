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

To validate a different JSON plan, pass its path after `--`:

```sh
npm run build
node dist/cli.js path/to/plan.json
```

The example plan is at `examples/docker-multistage.json`. The CLI prints the scene count for a valid plan and prints an error with a nonzero exit status for invalid input.
