import test from "node:test";
import assert from "node:assert/strict";
import { canTransitionOrder } from "./order-workflow.js";

test("order workflow permits the next production step", () => {
  assert.equal(canTransitionOrder("new", "confirmed"), true);
  assert.equal(canTransitionOrder("quality_check", "ready"), true);
});

test("order workflow rejects skipped and terminal-state transitions", () => {
  assert.equal(canTransitionOrder("new", "ready"), false);
  assert.equal(canTransitionOrder("completed", "confirmed"), false);
  assert.equal(canTransitionOrder("unknown", "confirmed"), false);
});
