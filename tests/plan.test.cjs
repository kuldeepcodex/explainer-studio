const test = require("node:test");
const assert = require("node:assert/strict");
const { validatePlan } = require("../dist/plan.js");

const validPlan = {
  title: "A short explainer",
  scenes: [
    { id: "intro", title: "Introduction", narration: "Set up the topic." },
    { id: "details", title: "Details", narration: "Explain the key idea." },
    { id: "outro", title: "Conclusion", narration: "Summarize the takeaway." }
  ]
};

test("accepts a valid plan with three scenes", () => {
  assert.deepEqual(validatePlan(validPlan), validPlan);
});

test("rejects duplicate scene IDs", () => {
  const plan = structuredClone(validPlan);
  plan.scenes[1].id = plan.scenes[0].id;
  assert.throws(() => validatePlan(plan), /Duplicate scene ID/);
});

test("rejects missing narration", () => {
  const plan = structuredClone(validPlan);
  delete plan.scenes[1].narration;
  assert.throws(() => validatePlan(plan), /narration must be a non-empty string/);
});

test("rejects a scene count outside the 3–6 range", () => {
  const plan = structuredClone(validPlan);
  plan.scenes.pop();
  assert.throws(() => validatePlan(plan), /between 3 and 6 scenes/);
});
