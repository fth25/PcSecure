import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calculateNetworkRates
} from "../src/activity-metrics.js";

test("network rates are calculated per adapter from elapsed byte counters", () => {
  const before = [{
    iface: "Ethernet",
    rxBytes: 1000,
    txBytes: 500,
    sampledAt: 1000
  }];
  const current = [{ iface: "Ethernet", rxBytes: 3000, txBytes: 1500 }];
  const [rate] = calculateNetworkRates(current, before, 3000);

  assert.equal(rate.rxBytesPerSecond, 1000);
  assert.equal(rate.txBytesPerSecond, 500);
});

test("network rates wait for a baseline and reset safely when counters decrease", () => {
  assert.equal(calculateNetworkRates([{ iface: "Wi-Fi", rxBytes: 10, txBytes: 10 }], [], 1000)[0].rxBytesPerSecond, null);
  const [reset] = calculateNetworkRates(
    [{ iface: "Wi-Fi", rxBytes: 1, txBytes: 1 }],
    [{ iface: "Wi-Fi", rxBytes: 10, txBytes: 10, sampledAt: 1000 }],
    2000
  );
  assert.equal(reset.rxBytesPerSecond, null);
});

