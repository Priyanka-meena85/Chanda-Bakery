import "dotenv/config";
import fs from "node:fs";
import { randomBytes, timingSafeEqual } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { rateLimit } from "express-rate-limit";
import cors from "cors";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { canTransitionOrder } from "./order-workflow.js";
import { orderTransitions } from "./order-workflow.js";
import {
  ADDON_CATALOG,
  bulkUpdateCustomerTags,
  countOwners,
  createOrder,
  createOwnerApplication,
  createProduct,
  createUser,
  consumeOwnerMfaStep,
  enableOwnerMfa,
  getAnalytics,
  getBusinessSettings,
  getCustomerDetails,
  getCustomerOwnerApplication,
  findUserByEmail,
  getDashboardStats,
  getOrder,
  findUserById,
  initializeDatabase,
  listCustomerOrders,
  listAllProducts,
  listCustomers,
  listOwnerApplications,
  listOrders,
  listPendingTeamUsers,
  listProducts,
  listStaffDirectory,
  reviewOwnerApplication,
  reviewPendingTeamUser,
  saveBusinessSettings,
  savePendingMfaSecret,
  trackOrder,
  updateCustomerProfile,
  updateProduct,
  updateOrderStatus
} from "./db.js";
import { generateTotpSecret, totpProvisioningUri, verifyTotp } from "./totp.js";

const app = express();
const port = Number(process.env.PORT || 4000);
const jwtSecret = process.env.JWT_SECRET?.trim();
const bakeryProxyToken = process.env.BAKERY_PROXY_TOKEN?.trim();
const production = process.env.NODE_ENV === "production";
const defaultProductionOrigin = "https://chanda-bakery.vercel.app";
if (production && !process.env.CORS_ORIGIN?.trim()) {
  console.warn(`CORS_ORIGIN is not set; defaulting to ${defaultProductionOrigin}.`);
}
const rawCorsOrigin = process.env.CORS_ORIGIN?.trim() || (production ? defaultProductionOrigin : "http://localhost:5173");
const allowedOrigins = rawCorsOrigin
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);
const allowedOriginSet = new Set(allowedOrigins);
const clientDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");

function isAllowedRequestOrigin(origin, request) {
  if (!origin) return true;
  if (allowedOriginSet.has(origin)) return true;
  if (bakeryProxyToken) {
    try {
      const originUrl = new URL(origin);
      const proxiedHost = request.get("X-Chanda-Proxy-Host");
      if (originUrl.protocol === "https:" && proxiedHost && originUrl.host === proxiedHost) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

function secretEntropy(value) {
  const counts = new Map();
  for (const character of value) counts.set(character, (counts.get(character) || 0) + 1);
  return [...counts.values()].reduce((entropy, count) => {
    const probability = count / value.length;
    return entropy - probability * Math.log2(probability);
  }, 0);
}

function isStrongSecret(value) {
  return typeof value === "string" &&
    value.length >= 32 &&
    new Set(value).size >= 12 &&
    secretEntropy(value) >= 3.5 &&
    !/development-only-not-for-production|replace-with|change-me|your-secret|example-secret/i.test(value);
}

if (!isStrongSecret(jwtSecret)) {
  throw new Error("JWT_SECRET must be a unique random value of at least 32 characters. Generate one with: node -e \"console.log(require('node:crypto').randomBytes(48).toString('base64url'))\"");
}
if (bakeryProxyToken && !isStrongSecret(bakeryProxyToken)) {
  throw new Error("BAKERY_PROXY_TOKEN must be a unique random value of at least 32 characters.");
}
if (allowedOrigins.length === 0 || allowedOrigins.some((origin) => origin === "*" || new URL(origin).origin !== origin)) {
  throw new Error("CORS_ORIGIN must contain exact origins without paths or wildcards.");
}

app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
if (bakeryProxyToken) {
  // Trust Render's proxy plus Vercel's proxy hop without enabling permissive `trust proxy: true`.
  app.set("trust proxy", 2);
  app.use("/api", (request, response, next) => {
    if (request.path === "/health") return next();
    const suppliedToken = request.get("X-Chanda-Proxy-Token") || "";
    const suppliedBuffer = Buffer.from(suppliedToken);
    const expectedBuffer = Buffer.from(bakeryProxyToken);
    if (suppliedBuffer.length !== expectedBuffer.length || !timingSafeEqual(suppliedBuffer, expectedBuffer)) {
      return response.status(403).json({ error: "This API is available through the bakery website only." });
    }
    next();
  });
} else if (production) {
  app.set("trust proxy", 1);
}
app.use((request, response, next) => {
  const writes = ["POST", "PUT", "PATCH", "DELETE"].includes(request.method);
  if (writes && request.headers.origin && !isAllowedRequestOrigin(request.headers.origin, request)) {
    return response.status(403).json({ error: "This request origin is not allowed." });
  }
  if (!writes) {
    if (!request.cookies?.chanda_csrf) {
      response.cookie("chanda_csrf", randomBytes(32).toString("base64url"), {
        httpOnly: false,
        secure: production,
        sameSite: "strict",
        path: "/"
      });
    }
    return next();
  }
  const csrfCookie = request.cookies?.chanda_csrf;
  const csrfHeader = request.get("X-CSRF-Token");
  if (typeof csrfCookie !== "string" || typeof csrfHeader !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(csrfCookie) || !/^[A-Za-z0-9_-]{43}$/.test(csrfHeader) ||
    !timingSafeEqual(Buffer.from(csrfCookie), Buffer.from(csrfHeader))) {
    return response.status(403).json({ error: "This request could not be verified. Refresh the page and try again." });
  }
  next();
});
if (production) {
  app.use((_request, response, next) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("X-Frame-Options", "DENY");
    response.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    response.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' https: data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
    next();
  });
}

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts. Please wait a little and try again." }
});
const setupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many setup attempts. Please wait before trying again." }
});
const mfaLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 6,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many verification attempts. Please wait before trying again." }
});
const orderLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many order requests. Please wait before placing another order." }
});
const trackLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many tracking checks. Please wait a little and try again." }
});

const credentialsSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128)
});
const registerSchema = credentialsSchema.extend({
  role: z.enum(["customer", "staff", "owner"]).optional().default("customer")
});

const orderSchema = z.object({
  customer: z.object({
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(7).max(25),
    email: z.union([z.string().email().max(254), z.literal("")]).optional(),
    address: z.string().trim().max(500).optional()
  }),
  items: z.array(z.object({
    productId: z.string().min(1),
    weight: z.enum(["0.5kg", "1kg"]),
    quantity: z.number().int().min(1).max(20)
  })).min(1).max(30),
  fulfillment: z.enum(["pickup", "delivery"]),
  requestedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).nullable().optional(),
  deliveryPostalCode: z.string().regex(/^\d{6}$/).nullable().optional(),
  source: z.enum(["website", "walk-in", "phone", "whatsapp"]),
  paymentMethod: z.enum(["cash", "upi"]),
  notes: z.string().trim().max(500).optional(),
  eggPreference: z.enum(["eggless", "regular"]).optional(),
  cakeMessage: z.string().trim().max(80).optional(),
  occasion: z.string().trim().max(40).optional(),
  addons: z.array(z.enum(["candles", "topper", "knife"])).max(3).optional().default([])
});
const businessSettingsSchema = z.object({
  pickupEnabled: z.boolean(),
  deliveryEnabled: z.boolean(),
  minimumLeadTimeHours: z.number().int().min(0).max(168),
  maximumOrdersPerDay: z.number().int().min(0).max(1000),
  deliveryZones: z.array(z.object({
    postalCode: z.string().regex(/^\d{6}$/),
    fee: z.number().int().min(0).max(100000),
    minimumOrder: z.number().int().min(0).max(1000000)
  })).max(100)
}).superRefine((settings, context) => {
  const postalCodes = settings.deliveryZones.map((zone) => zone.postalCode);
  if (new Set(postalCodes).size !== postalCodes.length) {
    context.addIssue({ code: "custom", path: ["deliveryZones"], message: "Each delivery postal code must be unique." });
  }
  if (settings.deliveryEnabled && settings.deliveryZones.length === 0) {
    context.addIssue({ code: "custom", path: ["deliveryZones"], message: "Add at least one delivery area before enabling delivery." });
  }
});
const productUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  category: z.string().trim().min(2).max(50),
  halfPrice: z.number().int().positive().max(1000000).nullable(),
  kiloPrice: z.number().int().positive().max(1000000).nullable(),
  imageUrl: z.string().trim().min(2).max(500).refine((value) => {
    if (value.startsWith("/") && !value.startsWith("//")) return true;
    try {
      return new URL(value).protocol === "https:";
    } catch {
      return false;
    }
  }, "Product image must use HTTPS or a site-relative path."),
  featured: z.boolean(),
  active: z.boolean()
}).refine((product) => (product.halfPrice === null) === (product.kiloPrice === null), {
  message: "Enter both cake prices or leave both blank for enquiry-only pricing.",
  path: ["halfPrice"]
});
const customerProfileSchema = z.object({
  notes: z.string().trim().max(2000),
  tags: z.array(z.string().trim().min(1).max(30)).max(12)
}).refine((profile) => new Set(profile.tags).size === profile.tags.length, {
  message: "Customer tags must be unique.",
  path: ["tags"]
});

const customerListQuerySchema = z.object({
  search: z.string().trim().max(100).optional().default(""),
  tag: z.string().trim().max(30).optional().default(""),
  sort: z.enum(["name", "orderCount", "lifetimeValue", "lastOrderAt"]).catch("lastOrderAt"),
  dir: z.enum(["asc", "desc"]).catch("desc")
});

const bulkTagSchema = z.object({
  ids: z.array(z.coerce.number().int().positive()).min(1).max(200),
  tag: z.string().trim().min(1).max(30),
  action: z.enum(["add", "remove"])
});

function createToken(user) {
  return jwt.sign({ sub: user.id }, jwtSecret, { expiresIn: "12h" });
}

function startSession(response, user) {
  clearPreAuthCookies(response);
  response.cookie("chanda_session", createToken(user), {
    httpOnly: true,
    secure: production,
    sameSite: "strict",
    path: "/",
    maxAge: 12 * 60 * 60 * 1000
  });
}

function clearPreAuthCookies(response) {
  for (const name of ["chanda_mfa_setup", "chanda_mfa_challenge"]) {
    response.clearCookie(name, { httpOnly: true, secure: production, sameSite: "strict", path: "/" });
  }
}

function startPreAuth(response, user, flow) {
  const cookieName = flow === "setup" ? "chanda_mfa_setup" : "chanda_mfa_challenge";
  const maxAge = flow === "setup" ? 10 * 60 * 1000 : 5 * 60 * 1000;
  clearPreAuthCookies(response);
  response.clearCookie("chanda_session", { httpOnly: true, secure: production, sameSite: "strict", path: "/" });
  response.cookie(cookieName, jwt.sign({ sub: user.id, purpose: flow }, jwtSecret, { expiresIn: flow === "setup" ? "10m" : "5m" }), {
    httpOnly: true,
    secure: production,
    sameSite: "strict",
    path: "/",
    maxAge
  });
}

function logRequestFailure(context, error) {
  if (production) console.error(`${context} failed.`);
  else console.error(`${context} failed:`, error);
}

function sessionToken(request) {
  return request.cookies?.chanda_session;
}

function optionalSessionUser(request) {
  try {
    const token = sessionToken(request);
    if (!token) return null;
    const claims = jwt.verify(token, jwtSecret);
    const user = findUserById(Number(claims.sub));
    if (!user || user.approval_status !== "approved") return null;
    return { id: user.id, name: user.name, email: user.email, role: user.role };
  } catch {
    return null;
  }
}

function getPreAuthUser(request, flow) {
  const cookieName = flow === "setup" ? "chanda_mfa_setup" : "chanda_mfa_challenge";
  let claims;
  try {
    claims = jwt.verify(request.cookies?.[cookieName] || "", jwtSecret);
  } catch {
    return null;
  }
  if (claims.purpose !== flow) return null;
  const user = findUserById(Number(claims.sub));
  if (!user || user.role !== "owner") return null;
  if (flow === "setup" && user.mfa_enabled) return null;
  if (flow === "challenge" && !user.mfa_enabled) return null;
  return user;
}

function authenticatedSession(request, response, next) {
  let claims;
  try {
    const token = sessionToken(request);
    if (!token) throw new Error("Missing session");
    claims = jwt.verify(token, jwtSecret);
  } catch {
    return response.status(401).json({ error: "Please sign in to continue." });
  }
  const user = findUserById(Number(claims.sub));
  if (!user || user.approval_status !== "approved") {
    return response.status(401).json({ error: "Please sign in to continue." });
  }
  request.user = { sub: user.id, role: user.role, name: user.name, email: user.email };
  next();
}

function authenticatedAs(roles) {
  const allowed = Array.isArray(roles) ? roles : [roles];
  return (request, response, next) => {
    authenticatedSession(request, response, () => {
      if (!allowed.includes(request.user.role)) {
        return response.status(403).json({ error: `This page is for ${allowed.join(" or ")} accounts.` });
      }
      next();
    });
  };
}

function optionalCustomer(request, response, next) {
  const token = sessionToken(request);
  if (!token) return next();
  let claims;
  try {
    claims = jwt.verify(token, jwtSecret);
  } catch {
    return response.status(401).json({ error: "Please sign in with a customer account to place an account order." });
  }
  const user = findUserById(Number(claims.sub));
  if (!user || user.role !== "customer") {
    return response.status(401).json({ error: "Please sign in with a customer account to place an account order." });
  }
  request.customer = { sub: user.id, name: user.name, email: user.email, role: user.role };
  next();
}

const requireOwner = authenticatedAs("owner");
const requireTeam = authenticatedAs(["owner", "staff"]);
const requireCustomer = authenticatedAs("customer");

app.get("/api/health", (_request, response) => response.json({ status: "ok" }));
app.get("/api/products", (_request, response) => response.json(listProducts()));
app.get("/api/operations", (_request, response) => {
  const settings = getBusinessSettings();
  response.json({
    ...settings,
    addons: Object.values(ADDON_CATALOG),
    deliveryEnabled: settings.deliveryEnabled && settings.deliveryZones.length > 0
  });
});
app.get("/api/orders/track", trackLimiter, (request, response) => {
  const order = trackOrder(request.query.orderId, request.query.phoneLast4);
  if (!order) {
    return response.status(404).json({ error: "No matching order found. Check your Order ID (e.g. CB-00001) and last 4 phone digits." });
  }
  response.json({ order });
});
app.get("/api/auth/status", (_request, response) => response.json({
  setupRequired: countOwners() === 0
}));
app.get("/api/auth/session", (request, response) => response.json({
  user: optionalSessionUser(request)
}));
app.get("/api/auth/mfa/pending", (request, response) => {
  const setupUser = getPreAuthUser(request, "setup");
  if (setupUser) return response.json({ mfaStep: "setup", user: { name: setupUser.name, email: setupUser.email } });
  const challengeUser = getPreAuthUser(request, "challenge");
  if (challengeUser) return response.json({ mfaStep: "verify", user: { name: challengeUser.name, email: challengeUser.email } });
  response.json({ mfaStep: null });
});
app.get("/api/auth/mfa/enrollment", (request, response) => {
  const user = getPreAuthUser(request, "setup");
  if (!user) return response.status(401).json({ error: "Sign in again to set up owner verification." });
  const enrolledUser = user.mfa_secret ? user : savePendingMfaSecret(user.id, generateTotpSecret());
  if (!enrolledUser?.mfa_secret) return response.status(409).json({ error: "Unable to start owner verification. Please sign in again." });
  response.json({
    secret: enrolledUser.mfa_secret,
    provisioningUri: totpProvisioningUri(enrolledUser.mfa_secret, user.email)
  });
});
app.post("/api/auth/mfa/enable", mfaLimiter, (request, response) => {
  const user = getPreAuthUser(request, "setup");
  if (!user) return response.status(401).json({ error: "Sign in again to set up owner verification." });
  const parsed = z.object({ code: z.string().regex(/^\d{6}$/) }).safeParse(request.body);
  if (!parsed.success || !user.mfa_secret) return response.status(400).json({ error: "Enter the six-digit code from your authenticator app." });
  const verifiedStep = verifyTotp(user.mfa_secret, parsed.data.code);
  if (verifiedStep === null) return response.status(401).json({ error: "That verification code is incorrect or expired." });
  const enabledUser = enableOwnerMfa(user.id, user.mfa_secret, verifiedStep);
  if (!enabledUser) return response.status(409).json({ error: "Owner verification has already been enabled. Sign in again." });
  startSession(response, enabledUser);
  response.json({ user: { id: enabledUser.id, name: enabledUser.name, email: enabledUser.email, role: enabledUser.role } });
});
app.post("/api/auth/mfa/verify", mfaLimiter, (request, response) => {
  const user = getPreAuthUser(request, "challenge");
  if (!user) return response.status(401).json({ error: "Sign in again to verify your owner account." });
  const parsed = z.object({ code: z.string().regex(/^\d{6}$/) }).safeParse(request.body);
  if (!parsed.success || !user.mfa_secret) return response.status(400).json({ error: "Enter the six-digit code from your authenticator app." });
  const verifiedStep = verifyTotp(user.mfa_secret, parsed.data.code, Date.now(), user.mfa_last_step);
  if (verifiedStep === null || !consumeOwnerMfaStep(user.id, verifiedStep)) {
    return response.status(401).json({ error: "That verification code is incorrect, expired, or already used." });
  }
  startSession(response, user);
  response.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});
app.get("/api/auth/me", authenticatedSession, (request, response) => response.json({
  user: { id: request.user.sub, name: request.user.name, email: request.user.email, role: request.user.role }
}));
app.post("/api/auth/logout", (_request, response) => {
  response.clearCookie("chanda_session", { httpOnly: true, secure: production, sameSite: "strict", path: "/" });
  clearPreAuthCookies(response);
  response.status(204).end();
});

app.post("/api/auth/setup", setupLimiter, async (request, response) => {
  const parsed = credentialsSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Enter your name, a valid email, and a password with at least 8 characters." });
  if (countOwners() > 0) return response.status(409).json({ error: "An owner account already exists. Sign up or sign in instead." });
  if (findUserByEmail(parsed.data.email)) return response.status(409).json({ error: "That email already has an account. Please sign in instead." });
  try {
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    if (countOwners() > 0) return response.status(409).json({ error: "An owner account already exists. Sign up or sign in instead." });
    const user = createUser({ ...parsed.data, passwordHash, role: "owner", approvalStatus: "approved" });
    response.status(201).json({ user, pendingApproval: false });
  } catch (error) {
    logRequestFailure("Owner setup", error);
    response.status(500).json({ error: "Unable to create owner account." });
  }
});

app.post("/api/auth/register", authLimiter, async (request, response) => {
  const parsed = registerSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Enter your name, a valid email, and a password with at least 8 characters." });
  if (findUserByEmail(parsed.data.email)) return response.status(409).json({ error: "That email already has an account. Please sign in instead." });
  try {
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    if (findUserByEmail(parsed.data.email)) return response.status(409).json({ error: "That email already has an account. Please sign in instead." });
    const requestedRole = parsed.data.role;
    const isFirstOwner = requestedRole === "owner" && countOwners() === 0;
    const approvalStatus = requestedRole === "customer" || isFirstOwner ? "approved" : "pending";
    const user = createUser({
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
      role: requestedRole,
      approvalStatus
    });
    response.status(201).json({ user, pendingApproval: approvalStatus === "pending" });
  } catch (error) {
    logRequestFailure("Account registration", error);
    response.status(500).json({ error: "We couldn't create your account just now. Please try again." });
  }
});

app.post("/api/auth/login", authLimiter, async (request, response) => {
  const parsed = z.object({ email: z.string().email(), password: z.string().min(1).max(128) }).safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Enter a valid email and password." });
  const user = findUserByEmail(parsed.data.email);
  if (!user || !(await bcrypt.compare(parsed.data.password, user.password_hash))) {
    return response.status(401).json({ error: "Email or password is incorrect." });
  }
  const currentUser = findUserById(user.id);
  if (currentUser.approval_status === "pending") {
    return response.status(403).json({ error: "Your account is waiting for owner approval. Once approved, sign in with your email and password." });
  }
  if (currentUser.approval_status === "rejected") {
    return response.status(403).json({ error: "This account request was declined by the bakery owner." });
  }
  if (currentUser.role === "owner" && currentUser.mfa_enabled) {
    startPreAuth(response, currentUser, "challenge");
    response.json({
      user: { id: currentUser.id, name: currentUser.name, email: currentUser.email, role: currentUser.role },
      mfaStep: "verify"
    });
    return;
  }
  startSession(response, currentUser);
  response.json({ user: { id: currentUser.id, name: currentUser.name, email: currentUser.email, role: currentUser.role } });
});

app.get("/api/customer/orders", requireCustomer, (request, response) => response.json(listCustomerOrders(request.user.sub)));
app.get("/api/customer/owner-application", requireCustomer, (request, response) => {
  response.json(getCustomerOwnerApplication(request.user.sub));
});
app.post("/api/customer/owner-application", requireCustomer, (request, response) => {
  const parsed = z.object({
    businessName: z.string().trim().min(2).max(100),
    message: z.string().trim().min(10).max(1000)
  }).safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Add your bakery name and a short note for the owner." });
  const existing = getCustomerOwnerApplication(request.user.sub);
  if (existing?.status === "pending") return response.status(409).json({ error: "You already have an application waiting for review." });
  try {
    response.status(201).json(createOwnerApplication({ userId: request.user.sub, ...parsed.data }));
  } catch (error) {
    logRequestFailure("Owner application", error);
    response.status(500).json({ error: "We couldn't send your application just now. Please try again." });
  }
});

app.post("/api/orders", orderLimiter, optionalCustomer, (request, response) => {
  const parsed = orderSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Check the customer details and order items, then try again." });
  if (parsed.data.fulfillment === "delivery" && !parsed.data.customer.address) {
    return response.status(400).json({ error: "A delivery address is required." });
  }
  try {
    const order = createOrder({ ...parsed.data, customerUserId: request.customer?.sub || null });
    response.status(201).json({ order });
  } catch (error) {
    response.status(400).json({ error: error.message });
  }
});

app.get("/api/admin/stats", requireTeam, (_request, response) => response.json(getDashboardStats()));
app.get("/api/admin/orders", requireTeam, (_request, response) => response.json(listOrders()));
app.get("/api/admin/analytics", requireOwner, (request, response) => {
  const parsed = z.coerce.number().int().refine((days) => [7, 30, 90].includes(days)).safeParse(request.query.days || 30);
  if (!parsed.success) return response.status(400).json({ error: "Choose an analytics period of 7, 30, or 90 days." });
  response.json(getAnalytics(parsed.data));
});
app.get("/api/admin/customers", requireTeam, (request, response) => {
  const parsed = customerListQuerySchema.safeParse(request.query);
  if (!parsed.success) return response.status(400).json({ error: "Check your search, tag filter, and sort options." });
  response.json(listCustomers(parsed.data));
});
app.post("/api/admin/customers/bulk-tag", requireTeam, (request, response) => {
  const parsed = bulkTagSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Choose customers and a single tag to add or remove." });
  const updated = bulkUpdateCustomerTags(parsed.data.ids, parsed.data.tag, parsed.data.action);
  response.json({ updated });
});
app.get("/api/admin/customers/:id", requireTeam, (request, response) => {
  const id = z.coerce.number().int().positive().safeParse(request.params.id);
  if (!id.success) return response.status(400).json({ error: "Customer not found." });
  const customer = getCustomerDetails(id.data);
  if (!customer) return response.status(404).json({ error: "Customer not found." });
  response.json(customer);
});
app.patch("/api/admin/customers/:id", requireTeam, (request, response) => {
  const id = z.coerce.number().int().positive().safeParse(request.params.id);
  const profile = customerProfileSchema.safeParse(request.body);
  if (!id.success || !profile.success) return response.status(400).json({ error: "Check the customer notes and tags, then try again." });
  const customer = updateCustomerProfile(id.data, profile.data);
  if (!customer) return response.status(404).json({ error: "Customer not found." });
  response.json({ customer });
});
app.get("/api/admin/products", requireTeam, (_request, response) => response.json(listAllProducts()));
app.post("/api/admin/products", requireOwner, (request, response) => {
  const parsed = productUpdateSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: parsed.error.issues[0]?.message || "Check the product name, prices, image URL, and visibility settings." });
  const product = createProduct(parsed.data);
  response.status(201).json({ product });
});
app.patch("/api/admin/products/:id", requireOwner, (request, response) => {
  const parsed = productUpdateSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Check the product name, prices, image URL, and visibility settings." });
  const product = updateProduct({ ...parsed.data, id: request.params.id });
  if (!product) return response.status(404).json({ error: "Product not found." });
  response.json({ product });
});
app.get("/api/admin/settings", requireTeam, (_request, response) => response.json(getBusinessSettings()));
app.put("/api/admin/settings", requireOwner, (request, response) => {
  const parsed = businessSettingsSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: parsed.error.issues[0]?.message || "Check the order settings and delivery areas." });
  response.json(saveBusinessSettings(parsed.data));
});
app.get("/api/admin/owner-applications", requireOwner, (_request, response) => response.json(listOwnerApplications()));
app.patch("/api/admin/owner-applications/:id", requireOwner, (request, response) => {
  const parsed = z.object({ decision: z.enum(["approved", "rejected"]) }).safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Choose approve or decline for this application." });
  const application = reviewOwnerApplication(Number(request.params.id), parsed.data.decision, Number(request.user.sub));
  if (!application) return response.status(404).json({ error: "This application was already reviewed or no longer exists." });
  response.json({ application });
});
app.get("/api/admin/staff", requireOwner, (_request, response) => response.json(listStaffDirectory()));
app.get("/api/admin/team-requests", requireOwner, (_request, response) => response.json(listPendingTeamUsers()));
app.patch("/api/admin/team-requests/:id", requireOwner, (request, response) => {
  const parsed = z.object({ decision: z.enum(["approved", "rejected"]) }).safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Choose approve or decline for this team account." });
  const userId = Number(request.params.id);
  if (userId === Number(request.user.sub)) return response.status(400).json({ error: "You cannot review your own account." });
  const member = reviewPendingTeamUser(userId, parsed.data.decision);
  if (!member) return response.status(404).json({ error: "This team request was already reviewed or no longer exists." });
  response.json({ member });
});

app.post("/api/admin/orders", requireTeam, (request, response) => {
  const parsed = orderSchema.safeParse(request.body);
  if (!parsed.success || parsed.data.source === "website") {
    return response.status(400).json({ error: "Enter valid customer and item details for a manual order." });
  }
  if (parsed.data.fulfillment === "delivery" && !parsed.data.customer.address) {
    return response.status(400).json({ error: "A delivery address is required." });
  }
  try {
    response.status(201).json({ order: createOrder(parsed.data) });
  } catch (error) {
    response.status(400).json({ error: error.message });
  }
});

app.patch("/api/admin/orders/:id/status", requireTeam, (request, response) => {
  const status = request.body?.status;
  if (typeof status !== "string" || !Object.hasOwn(orderTransitions, status)) {
    return response.status(400).json({ error: "That order status transition is not allowed." });
  }
  const orderId = Number(request.params.id);
  const currentOrder = getOrder(orderId);
  if (!currentOrder) return response.status(404).json({ error: "Order not found." });
  if (!canTransitionOrder(currentOrder.status, status)) {
    return response.status(409).json({ error: `An order cannot move from ${currentOrder.status} to ${status}.` });
  }
  const order = updateOrderStatus(orderId, status, Number(request.user.sub));
  if (!order || order.invalidTransition) return response.status(409).json({ error: "The order status changed. Refresh the order and try again." });
  response.json({ order });
});

await initializeDatabase();
const indexFile = path.join(clientDirectory, "index.html");
if (production && fs.existsSync(indexFile)) {
  app.use(express.static(clientDirectory));
  app.get(/^(?!\/api\/).*/, (_request, response) => response.sendFile(indexFile));
} else if (production) {
  console.warn("dist/index.html not found; running in API-only mode.");
  app.get("/", (_request, response) => response.json({ status: "ok", service: "chanda-bakery-api" }));
}
app.listen(port, "0.0.0.0", () => {
  console.log(`Chanda Bakery API listening on http://0.0.0.0:${port}`);
});
