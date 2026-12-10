import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

test("server refuses the known development JWT secret before starting", () => {
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", 'import("./server/index.js")'], {
    cwd: process.cwd(),
    env: { ...process.env, JWT_SECRET: "development-only-not-for-production" },
    encoding: "utf8"
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /JWT_SECRET must be a unique random value/);
});

test("server refuses a missing JWT secret before starting", () => {
  const environment = { ...process.env };
  delete environment.JWT_SECRET;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", 'import("./server/index.js")'], {
    cwd: process.cwd(),
    env: environment,
    encoding: "utf8"
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /JWT_SECRET must be a unique random value/);
});
