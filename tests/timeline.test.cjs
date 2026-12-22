const assert = require("node:assert/strict");
const test = require("node:test");
const { buildTimeline } = require("../dist/timeline.js");
const { validatePlan } = require("../dist/plan.js");

const plan = validatePlan({
  title: "Demo",
  scenes: ["a", "b", "c"].map(id => ({ id, title: id, narration: "Sample" }))
});
const timings = [
  { sceneId: "c", durationMs: 1234 },
  { sceneId: "a", durationMs: 1500 },
  { sceneId: "b", durationMs: 250 }
];

test("builds contiguous integer-millisecond timestamps in plan order", () => {
  assert.deepEqual(buildTimeline(plan, timings), {
    title: "Demo",
    totalDurationMs: 2984,
    scenes: [
      { sceneId: "a", startMs: 0, endMs: 1500, durationMs: 1500 },
      { sceneId: "b", startMs: 1500, endMs: 1750, durationMs: 250 },
      { sceneId: "c", startMs: 1750, endMs: 2984, durationMs: 1234 }
    ]
  });
});

test("rejects missing, extra, duplicate and unknown scene timings", () => {
  assert.throws(() => buildTimeline(plan, timings.slice(1)), /exactly one/);
  assert.throws(() => buildTimeline(plan, [...timings, timings[0]]), /exactly one/);
  assert.throws(() => buildTimeline(plan, [timings[0], timings[0], timings[1]]), /Duplicate/);
  assert.throws(() => buildTimeline(plan, [{ sceneId: "other", durationMs: 100 }, ...timings.slice(1)]), /identify a scene/);
  assert.throws(() => buildTimeline(plan, [null, ...timings.slice(1)]), /identify a scene/);
});

test("rejects invalid and overflowing durations", () => {
  for (const durationMs of [0, -1, 1.5, "1", NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => buildTimeline(plan, [{ ...timings[0], durationMs }, ...timings.slice(1)]), /positive safe integer/);
  }
  assert.throws(() => buildTimeline(plan, [{ ...timings[0], durationMs: Number.MAX_SAFE_INTEGER }, ...timings.slice(1)]), /Total duration/);
});
