import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_MONITOR_SETTINGS,
  evaluateMonitorThreshold,
  validateMonitorSettings
} from "../src/monitor-settings.js";

test("monitor settings preserve supported intervals and alert preferences", () => {
  assert.deepEqual(validateMonitorSettings(DEFAULT_MONITOR_SETTINGS), DEFAULT_MONITOR_SETTINGS);
  assert.deepEqual(validateMonitorSettings({
    ...DEFAULT_MONITOR_SETTINGS,
    cpuAlertsEnabled: true
  }), {
    ...DEFAULT_MONITOR_SETTINGS,
    cpuAlertsEnabled: true
  });
  assert.deepEqual(validateMonitorSettings({
    intervalMs: 1200,
    alertsEnabled: true,
    cpuThresholdPercent: 85,
    memoryThresholdPercent: 85
  }), {
    intervalMs: 1200,
    cpuAlertsEnabled: true,
    memoryAlertsEnabled: true,
    cpuThresholdPercent: 85,
    memoryThresholdPercent: 85
  });
  assert.throws(() => validateMonitorSettings({
    ...DEFAULT_MONITOR_SETTINGS,
    intervalMs: 500
  }), RangeError);
  assert.throws(() => validateMonitorSettings({
    ...DEFAULT_MONITOR_SETTINGS,
    cpuThresholdPercent: 100
  }), RangeError);
  assert.throws(() => validateMonitorSettings({
    ...DEFAULT_MONITOR_SETTINGS,
    memoryAlertsEnabled: "yes"
  }), TypeError);
});

test("resource alerts trigger once and rearm after usage falls five points below threshold", () => {
  assert.deepEqual(evaluateMonitorThreshold(85, 85, false), { latched: true, trigger: true });
  assert.deepEqual(evaluateMonitorThreshold(81, 85, true), { latched: true, trigger: false });
  assert.deepEqual(evaluateMonitorThreshold(80, 85, true), { latched: false, trigger: false });
  assert.deepEqual(evaluateMonitorThreshold(null, 85, false), { latched: false, trigger: false });
});
