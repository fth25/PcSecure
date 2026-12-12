import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isSameExecutableChild,
  isProtectedProcess,
  validateTerminationTarget
} from "../src/process-termination.js";

test("termination requests accept an ordinary process identity", () => {
  assert.deepEqual(
    validateTerminationTarget({ pid: 4321, name: "editor.exe" }),
    { pid: 4321, name: "editor.exe" }
  );
});

test("critical and PCSecure processes cannot be terminated", () => {
  assert.equal(isProtectedProcess(4, "System"), true);
  assert.equal(isProtectedProcess(4321, "C:\\Windows\\System32\\svchost.exe"), true);
  assert.equal(isProtectedProcess(4321, "explorer.exe"), true);
  assert.equal(isProtectedProcess(4321, "editor.exe", new Set([4321])), true);
  assert.throws(() => validateTerminationTarget({ pid: 4, name: "System" }), /protected/);
  assert.throws(() => validateTerminationTarget({ pid: 4321, name: "explorer.exe" }), /protected/);
});

test("same-executable child processes are identified without grouping unrelated apps", () => {
  const processesByPid = new Map([
    [100, { pid: 100, path: "C:\\Apps\\Spotify.exe" }],
    [200, { pid: 200, path: "C:\\Apps\\Other.exe" }]
  ]);
  assert.equal(
    isSameExecutableChild(
      { pid: 101, parentPid: 100, path: "c:/apps/spotify.exe" },
      processesByPid
    ),
    true
  );
  assert.equal(
    isSameExecutableChild(
      { pid: 201, parentPid: 200, path: "C:\\Apps\\Spotify.exe" },
      processesByPid
    ),
    false
  );
});

test("invalid or incomplete termination requests are rejected", () => {
  assert.throws(() => validateTerminationTarget({ pid: "4321", name: "editor.exe" }), RangeError);
  assert.throws(() => validateTerminationTarget({ pid: 4321, name: "" }), TypeError);
  assert.throws(() => validateTerminationTarget(null), TypeError);
});
