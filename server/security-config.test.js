import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { spawn, spawnSync } from "node:child_process";

const serverModuleUrl = pathToFileURL(path.join(process.cwd(), "server", "index.js")).href;
const isolatedCwd = os.tmpdir();

test("server refuses the known development JWT secret before starting", () => {
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", `import(${JSON.stringify(serverModuleUrl)})`], {
    cwd: isolatedCwd,
    env: { ...process.env, JWT_SECRET: "development-only-not-for-production" },
    encoding: "utf8"
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /JWT_SECRET must be a unique random value/);
});

test("server refuses a missing JWT secret before starting", () => {
  const environment = { ...process.env };
  delete environment.JWT_SECRET;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", `import(${JSON.stringify(serverModuleUrl)})`], {
    cwd: isolatedCwd,
    env: environment,
    encoding: "utf8"
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /JWT_SECRET must be a unique random value/);
});

test("server rate limiting avoids ERR_ERL_PERMISSIVE_TRUST_PROXY when proxy token is enabled", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "chanda-rate-limit-"));
  const port = 4590 + Math.floor(Math.random() * 400);
  const jwtSecret = "A9kLmP2qRtV7xYz3BcDfGhJkMnPqRsTvWxYz123456";
  const proxyToken = "Z8nKpQ4wSyU6vXz2CdFgHjKmNpQrStVwXyZ9876543";
  const child = spawn(process.execPath, [path.join(process.cwd(), "server", "index.js")], {
    cwd: isolatedCwd,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: "development",
      DATABASE_PATH: path.join(tempDir, "test.sqlite"),
      JWT_SECRET: jwtSecret,
      BAKERY_PROXY_TOKEN: proxyToken,
      CORS_ORIGIN: "https://chanda-bakery.vercel.app"
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
  child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });

  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`Server did not start: ${stderr}`)), 10000);
      child.stdout.on("data", () => {
        if (stdout.includes("listening on")) {
          clearTimeout(timeout);
          resolve();
        }
      });
      child.on("exit", (code) => {
        clearTimeout(timeout);
        reject(new Error(`Server exited early (${code}): ${stderr}`));
      });
    });

    const getRes = await fetch(`http://127.0.0.1:${port}/api/products`, {
      headers: { "X-Chanda-Proxy-Token": proxyToken }
    });
    assert.equal(getRes.status, 200);
    const csrfCookie = getRes.headers.getSetCookie().find((c) => c.startsWith("chanda_csrf="));
    const csrfToken = csrfCookie.split(";")[0].split("=")[1];

    const loginRes = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `chanda_csrf=${csrfToken}`,
        Origin: "https://chanda-bakery.vercel.app",
        "X-CSRF-Token": csrfToken,
        "X-Chanda-Proxy-Token": proxyToken,
        "X-Forwarded-For": "203.0.113.10, 10.0.0.1"
      },
      body: JSON.stringify({ email: "nobody@example.com", password: "wrong-password" })
    });
    assert.equal(loginRes.status, 401);
    assert.doesNotMatch(stderr, /ERR_ERL_PERMISSIVE_TRUST_PROXY/);
  } finally {
    child.kill();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("production server normalizes trailing slash in CORS_ORIGIN and passes health check", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "chanda-prod-boot-"));
  const port = 4990 + Math.floor(Math.random() * 400);
  const jwtSecret = "A9kLmP2qRtV7xYz3BcDfGhJkMnPqRsTvWxYz123456";
  const env = {
    ...process.env,
    PORT: String(port),
    NODE_ENV: "production",
    DATABASE_PATH: path.join(tempDir, "prod.sqlite"),
    JWT_SECRET: jwtSecret,
    CORS_ORIGIN: "https://chanda-bakery.vercel.app/"
  };
  delete env.BAKERY_PROXY_TOKEN;
  delete env.OWNER_SETUP_TOKEN;

  const child = spawn(process.execPath, [path.join(process.cwd(), "server", "index.js")], {
    cwd: isolatedCwd,
    env,
    stdio: ["ignore", "pipe", "pipe"]
  });

  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
  child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });

  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`Production server did not start: ${stderr}`)), 10000);
      child.stdout.on("data", () => {
        if (stdout.includes("listening on")) {
          clearTimeout(timeout);
          resolve();
        }
      });
      child.on("exit", (code) => {
        clearTimeout(timeout);
        reject(new Error(`Production server exited early (${code}): ${stderr}`));
      });
    });

    const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.deepEqual(await healthRes.json(), { status: "ok" });
  } finally {
    child.kill();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
