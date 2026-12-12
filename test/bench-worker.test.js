import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { Worker } from "node:worker_threads";

test("benchmark worker returns a positive operation count", async () => {
  const worker = new Worker(new URL("../src/bench-worker.js", import.meta.url), {
    workerData: { durationMs: 100 }
  });
  const [result] = await once(worker, "message");
  await once(worker, "exit");

  assert.equal(Number.isInteger(result.operations), true);
  assert.ok(result.operations > 0);
});
