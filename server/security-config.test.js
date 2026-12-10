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

test("owner, staff, and customer sign up individually and log in with their own credentials", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "chanda-roles-auth-"));
  const port = 5400 + Math.floor(Math.random() * 400);
  const jwtSecret = "A9kLmP2qRtV7xYz3BcDfGhJkMnPqRsTvWxYz123456";
  const env = {
    ...process.env,
    PORT: String(port),
    NODE_ENV: "development",
    DATABASE_PATH: path.join(tempDir, "roles.sqlite"),
    JWT_SECRET: jwtSecret,
    CORS_ORIGIN: "http://localhost:5173"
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

  const cookieJar = (cookies = {}) => ({
    absorb(res) {
      for (const line of res.headers.getSetCookie()) {
        const [pair] = line.split(";");
        const eq = pair.indexOf("=");
        const name = pair.slice(0, eq);
        const value = pair.slice(eq + 1);
        if (value) cookies[name] = value;
        else delete cookies[name];
      }
    },
    header() {
      return Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ");
    },
    csrf() {
      return cookies.chanda_csrf || "";
    }
  });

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

    const base = `http://127.0.0.1:${port}`;
    const ownerJar = cookieJar();
    const csrfRes = await fetch(`${base}/api/auth/status`);
    ownerJar.absorb(csrfRes);
    assert.deepEqual(await csrfRes.json(), { setupRequired: true });

    const ownerSignup = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ownerJar.header(), "X-CSRF-Token": ownerJar.csrf() },
      body: JSON.stringify({ name: "Priya Owner", email: "owner@bakery.test", password: "OwnerPassword1", role: "owner" })
    });
    assert.equal(ownerSignup.status, 201);
    const ownerSignupData = await ownerSignup.json();
    assert.equal(ownerSignupData.pendingApproval, false);
    assert.equal(ownerSignupData.user.role, "owner");

    const ownerLogin = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ownerJar.header(), "X-CSRF-Token": ownerJar.csrf() },
      body: JSON.stringify({ email: "owner@bakery.test", password: "OwnerPassword1" })
    });
    ownerJar.absorb(ownerLogin);
    assert.equal(ownerLogin.status, 200);
    assert.equal((await ownerLogin.json()).user.role, "owner");

    const staffJar = cookieJar();
    staffJar.absorb(await fetch(`${base}/api/auth/status`));
    const staffSignup = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: staffJar.header(), "X-CSRF-Token": staffJar.csrf() },
      body: JSON.stringify({ name: "Riya Staff", email: "staff@bakery.test", password: "StaffPassword1", role: "staff" })
    });
    assert.equal(staffSignup.status, 201);
    const staffSignupData = await staffSignup.json();
    assert.equal(staffSignupData.pendingApproval, true);
    assert.equal(staffSignupData.user.role, "staff");

    const staffPendingLogin = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: staffJar.header(), "X-CSRF-Token": staffJar.csrf() },
      body: JSON.stringify({ email: "staff@bakery.test", password: "StaffPassword1" })
    });
    assert.equal(staffPendingLogin.status, 403);

    const teamListRes = await fetch(`${base}/api/admin/team-requests`, { headers: { Cookie: ownerJar.header() } });
    assert.equal(teamListRes.status, 200);
    const pendingList = await teamListRes.json();
    assert.equal(pendingList.length, 1);
    assert.equal(pendingList[0].email, "staff@bakery.test");

    const approveRes = await fetch(`${base}/api/admin/team-requests/${pendingList[0].id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: ownerJar.header(), "X-CSRF-Token": ownerJar.csrf() },
      body: JSON.stringify({ decision: "approved" })
    });
    assert.equal(approveRes.status, 200);

    const staffLogin = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: staffJar.header(), "X-CSRF-Token": staffJar.csrf() },
      body: JSON.stringify({ email: "staff@bakery.test", password: "StaffPassword1" })
    });
    staffJar.absorb(staffLogin);
    assert.equal(staffLogin.status, 200);
    assert.equal((await staffLogin.json()).user.role, "staff");

    const staffOrdersRes = await fetch(`${base}/api/admin/orders`, { headers: { Cookie: staffJar.header() } });
    assert.equal(staffOrdersRes.status, 200);
    const staffOwnerOnlyRes = await fetch(`${base}/api/admin/team-requests`, { headers: { Cookie: staffJar.header() } });
    assert.equal(staffOwnerOnlyRes.status, 403);

    const custJar = cookieJar();
    custJar.absorb(await fetch(`${base}/api/auth/status`));
    const custSignup = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: custJar.header(), "X-CSRF-Token": custJar.csrf() },
      body: JSON.stringify({ name: "Asha Customer", email: "asha@bakery.test", password: "CustomerPass1" })
    });
    assert.equal(custSignup.status, 201);
    const custLogin = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: custJar.header(), "X-CSRF-Token": custJar.csrf() },
      body: JSON.stringify({ email: "asha@bakery.test", password: "CustomerPass1" })
    });
    custJar.absorb(custLogin);
    assert.equal(custLogin.status, 200);
    assert.equal((await custLogin.json()).user.role, "customer");
    assert.equal((await fetch(`${base}/api/admin/orders`, { headers: { Cookie: custJar.header() } })).status, 403);
  } finally {
    child.kill();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("server allows same-origin HTTPS Vercel preview signups when proxy host matches", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "chanda-proxy-origin-"));
  const port = 5800 + Math.floor(Math.random() * 400);
  const jwtSecret = "A9kLmP2qRtV7xYz3BcDfGhJkMnPqRsTvWxYz123456";
  const proxyToken = "Z8nKpQ4wSyU6vXz2CdFgHjKmNpQrStVwXyZ9876543";
  const child = spawn(process.execPath, [path.join(process.cwd(), "server", "index.js")], {
    cwd: isolatedCwd,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: "development",
      DATABASE_PATH: path.join(tempDir, "origin.sqlite"),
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

    const base = `http://127.0.0.1:${port}`;
    const statusRes = await fetch(`${base}/api/auth/status`, {
      headers: { "X-Chanda-Proxy-Token": proxyToken }
    });
    const csrfCookie = statusRes.headers.getSetCookie().find((c) => c.startsWith("chanda_csrf="));
    const csrfToken = csrfCookie.split(";")[0].split("=")[1];

    const previewSignup = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `chanda_csrf=${csrfToken}`,
        Origin: "https://chanda-bakery-git-main.vercel.app",
        "X-Chanda-Proxy-Host": "chanda-bakery-git-main.vercel.app",
        "X-Chanda-Proxy-Token": proxyToken,
        "X-CSRF-Token": csrfToken
      },
      body: JSON.stringify({ name: "Preview User", email: "preview@bakery.test", password: "PreviewPass1" })
    });
    assert.equal(previewSignup.status, 201);

    const mismatchedSignup = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `chanda_csrf=${csrfToken}`,
        Origin: "https://evil.example",
        "X-Chanda-Proxy-Host": "chanda-bakery-git-main.vercel.app",
        "X-Chanda-Proxy-Token": proxyToken,
        "X-CSRF-Token": csrfToken
      },
      body: JSON.stringify({ name: "Evil User", email: "evil@bakery.test", password: "EvilPass123" })
    });
    assert.equal(mismatchedSignup.status, 403);
  } finally {
    child.kill();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
