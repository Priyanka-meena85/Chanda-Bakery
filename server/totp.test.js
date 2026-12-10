import test from "node:test";
import assert from "node:assert/strict";
import { generateTotpSecret, totpAtStep, totpProvisioningUri, verifyTotp } from "./totp.js";

test("TOTP follows RFC 6238 and rejects replayed time steps", () => {
  const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  assert.equal(totpAtStep(secret, 1), "287082");
  assert.equal(verifyTotp(secret, "287082", 30000, 0), 1);
  assert.equal(verifyTotp(secret, "287082", 30000, 1), null);
});

test("generated authenticator secrets are valid Base32 provisioning material", () => {
  const secret = generateTotpSecret();
  assert.match(secret, /^[A-Z2-7]{32}$/);
  assert.match(totpProvisioningUri(secret, "owner@example.com"), /^otpauth:\/\/totp\//);
});
