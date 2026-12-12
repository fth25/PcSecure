import assert from "node:assert/strict";
import { test } from "node:test";
import { applyGpuCounters, parseGpuCounters } from "../src/gpu-counters.js";

const nvidia = "luid_0x00000000_0x0000AF39_phys_0";
const intel = "luid_0x00000000_0x0000D4F6_phys_0";

test("GPU counters sum processes per engine and report the busiest engine", () => {
  const adapters = parseGpuCounters({
    engines: [
      { name: `pid_1_${nvidia}_eng_0_engtype_3D`, utilization: 20 },
      { name: `pid_2_${nvidia}_eng_0_engtype_3D`, utilization: 25 },
      { name: `pid_2_${nvidia}_eng_3_engtype_Copy`, utilization: 10 },
      { name: `pid_3_${intel}_eng_0_engtype_3D`, utilization: 2 }
    ],
    memory: [
      { name: nvidia, dedicatedUsage: 1_073_741_824 },
      { name: intel, dedicatedUsage: 0 }
    ]
  });

  const discrete = adapters.find((entry) => entry.luid.includes("af39"));
  assert.equal(discrete.utilizationPercent, 45);
  assert.equal(discrete.memoryUsedMB, 1024);
  assert.equal(adapters.find((entry) => entry.luid.includes("d4f6")).utilizationPercent, 2);
  assert.deepEqual(parseGpuCounters(null), []);
});

test("GPU counters replace values only for controllers with known VRAM use", () => {
  const adapters = [
    { luid: "a", utilizationPercent: 2, memoryUsedMB: 0 },
    { luid: "b", utilizationPercent: 45, memoryUsedMB: 1024 }
  ];
  const [integrated, discrete] = applyGpuCounters([
    { name: "iGPU", utilizationPercent: null, memoryUsedMB: null },
    { name: "dGPU", utilizationPercent: 10, memoryUsedMB: 1025 }
  ], adapters);

  assert.equal(integrated.utilizationPercent, null);
  assert.equal(discrete.utilizationPercent, 45);
  assert.equal(discrete.memoryUsedMB, 1024);
});
