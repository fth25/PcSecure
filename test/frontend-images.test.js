import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";

async function createImageLoader(getImage) {
  const source = await readFile(new URL("../frontend/app.js", import.meta.url), "utf8");
  const start = source.indexOf("async function loadOfficialProductImages()");
  const end = source.indexOf("\nfunction renderCpu(", start);
  assert.ok(start >= 0 && end > start);
  const context = {
    hardware: {
      cpu: { name: "CPU", vendor: "AMD" },
      graphics: [{ name: "GPU", vendor: "NVIDIA" }]
    },
    activeTab: "cpu",
    officialProductImages: new Map(),
    officialProductImageRequests: new Set(),
    productImageKey: (kind, name, vendor) => `${kind}:${vendor}:${name}`,
    gpuTestStarting: false,
    activeGpuTest: null,
    window: { pcsecure: { getOfficialProductImage: getImage } },
    renderCount: 0,
    console
  };
  context.render = () => { context.renderCount++; };
  runInNewContext(`${source.slice(start, end)}; this.loadImages = loadOfficialProductImages;`, context);
  return context;
}

test("product images are requested only for the active hardware tab", async () => {
  const calls = [];
  const context = await createImageLoader(async ({ name }) => {
    calls.push(name);
    return null;
  });
  await context.loadImages();
  context.activeTab = "memory";
  await context.loadImages();
  assert.deepEqual(calls, ["CPU"]);
  context.activeTab = "graphics";
  await context.loadImages();
  assert.deepEqual(calls, ["CPU", "GPU"]);
  assert.equal(context.renderCount, 0);
});

test("an image arriving during a GPU test does not replace the test view", async () => {
  let resolveImage;
  const context = await createImageLoader(() => new Promise((resolve) => { resolveImage = resolve; }));
  context.activeTab = "graphics";
  const pending = context.loadImages();
  context.gpuTestStarting = true;
  resolveImage("data:image/png;base64,AA==");
  await pending;
  assert.equal(context.renderCount, 0);
  assert.equal(context.officialProductImages.size, 1);
});
