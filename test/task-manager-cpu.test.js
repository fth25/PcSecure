import assert from "node:assert/strict";
import { test } from "node:test";
import { parseProcessorUtility } from "../src/task-manager-cpu.js";

test("Task Manager CPU counters map total and ordered per-core values", () => {
  const parsed = parseProcessorUtility([
    { name: "0,10", utility: 7 },
    { name: "0,_Total", utility: 50 },
    { name: "0,2", utility: 130 },
    { name: "_Total", utility: 18.26 },
    { name: "0,0", utility: 4 }
  ]);

  assert.equal(parsed.totalPercent, 18.3);
  assert.deepEqual(parsed.corePercents, [4, 100, 7]);
});

test("Task Manager CPU parser rejects incomplete counter output", () => {
  assert.equal(parseProcessorUtility(null), null);
  assert.equal(parseProcessorUtility([{ name: "0,0", utility: 5 }]), null);
  assert.equal(parseProcessorUtility([{ name: "_Total", utility: "x" }]), null);
});
