import "dotenv/config";
import fs from "node:fs";
import { timingSafeEqual } from "node:crypto";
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
  countOwners,
  createOrder,
  createOwnerApplication,
  createUser,
  getAnalytics,
  getBusinessSettings,
  getCustomerDetails,
  getCustomerOwnerApplication,
  findUserByEmail,
  getDashboardStats,
  getOrder,
  initializeDatabase,
  listCustomerOrders,
  listAllProducts,
  listCustomers,
  listOwnerApplications,
  listOrders,
  listProducts,
  reviewOwnerApplication,
  saveBusinessSettings,
  updateCustomerProfile,
  updateProduct,
  updateOrderStatus
} from "./db.js";

const app = express();
const port = Number(process.env.PORT || 4000);
const jwtSecret = process.env.JWT_SECRET || "development-only-not-for-production";
const production = process.env.NODE_ENV === "production";
const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173").split(",").map((origin) => origin.trim());
const clientDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");

if (production && jwtSecret === "development-only-not-for-production") {
  throw new Error("Set JWT_SECRET to a long, unique value before starting in production.");
}

app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use((request, response, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method) && request.headers.origin && !allowedOrigins.includes(request.headers.origin)) {
    return response.status(403).json({ error: "This request origin is not allowed." });
  }
  next();
});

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

const credentialsSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  password: z.string().min(10).max(128)
});
const ownerSetupSchema = credentialsSchema.extend({ setupToken: z.string().min(1).max(256) });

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
  notes: z.string().trim().max(500).optional()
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
  imageUrl: z.string().url().refine((value) => new URL(value).protocol === "https:", "Product image must use HTTPS."),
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

function createToken(user) {
  return jwt.sign({ sub: user.id, role: user.role, name: user.name, email: user.email }, jwtSecret, { expiresIn: "12h" });
}

function startSession(response, user) {
  response.cookie("chanda_session", createToken(user), {
    httpOnly: true,
    secure: production,
    sameSite: "strict",
    path: "/",
    maxAge: 12 * 60 * 60 * 1000
  });
}

function sessionToken(request) {
  return request.cookies?.chanda_session;
}

function authenticatedSession(request, response, next) {
  try {
    const token = sessionToken(request);
    if (!token) throw new Error("Missing session");
    request.user = jwt.verify(token, jwtSecret);
    next();
  } catch {
    response.status(401).json({ error: "Please sign in to continue." });
  }
}

function isSetupTokenValid(candidate, configured) {
  const candidateBuffer = Buffer.from(candidate);
  const configuredBuffer = Buffer.from(configured);
  return candidateBuffer.length === configuredBuffer.length && timingSafeEqual(candidateBuffer, configuredBuffer);
}

function authenticatedAs(role) {
  return (request, response, next) => {
    authenticatedSession(request, response, () => {
      if (request.user.role !== role) return response.status(403).json({ error: `This page is for ${role} accounts.` });
      next();
    });
  };
}

function optionalCustomer(request, response, next) {
  const token = sessionToken(request);
  if (!token) return next();
  try {
    const user = jwt.verify(token, jwtSecret);
    if (user.role !== "customer") throw new Error("Not a customer account");
    request.customer = user;
    next();
  } catch {
    response.status(401).json({ error: "Please sign in with a customer account to place an account order." });
  }
}

const requireOwner = authenticatedAs("owner");
const requireCustomer = authenticatedAs("customer");

app.get("/api/health", (_request, response) => response.json({ status: "ok" }));
app.get("/api/products", (_request, response) => response.json(listProducts()));
app.get("/api/operations", (_request, response) => {
  const settings = getBusinessSettings();
  response.json({
    ...settings,
    deliveryEnabled: settings.deliveryEnabled && settings.deliveryZones.length > 0
  });
});
app.get("/api/auth/status", (_request, response) => response.json({
  setupRequired: countOwners() === 0,
  ownerSetupConfigured: Boolean(process.env.OWNER_SETUP_TOKEN)
}));
app.get("/api/auth/me", authenticatedSession, (request, response) => response.json({
  user: { id: request.user.sub, name: request.user.name, email: request.user.email, role: request.user.role }
}));
app.post("/api/auth/logout", (_request, response) => {
  response.clearCookie("chanda_session", { httpOnly: true, secure: production, sameSite: "strict", path: "/" });
  response.status(204).end();
});

app.post("/api/auth/setup", setupLimiter, async (request, response) => {
  const parsed = ownerSetupSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Enter your name, email, password, and owner setup key." });
  const setupSecret = process.env.OWNER_SETUP_TOKEN;
  if (!setupSecret) return response.status(503).json({ error: "Owner setup is not configured. Set OWNER_SETUP_TOKEN on the server." });
  if (!isSetupTokenValid(parsed.data.setupToken, setupSecret)) return response.status(403).json({ error: "The owner setup key is incorrect." });
  if (countOwners() > 0) return response.status(409).json({ error: "Owner setup is already complete. Please sign in." });
  try {
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    if (countOwners() > 0) return response.status(409).json({ error: "Owner setup has already been completed." });
    const user = createUser({ ...parsed.data, passwordHash, role: "owner" });
    startSession(response, user);
    response.status(201).json({ user });
  } catch (error) {
    console.error("Owner setup failed:", error);
    response.status(500).json({ error: "Unable to complete owner setup." });
  }
});

app.post("/api/auth/register", authLimiter, async (request, response) => {
  const parsed = credentialsSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Enter your name, a valid email, and a password with at least 10 characters." });
  if (findUserByEmail(parsed.data.email)) return response.status(409).json({ error: "That email already has an account. Please sign in instead." });
  try {
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    if (findUserByEmail(parsed.data.email)) return response.status(409).json({ error: "That email already has an account. Please sign in instead." });
    const user = createUser({ ...parsed.data, passwordHash, role: "customer" });
    startSession(response, user);
    response.status(201).json({ user });
  } catch (error) {
    console.error("Customer registration failed:", error);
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
  startSession(response, user);
  response.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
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
    console.error("Owner application failed:", error);
    response.status(500).json({ error: "We couldn't send your application just now. Please try again." });
  }
});

app.post("/api/orders", optionalCustomer, (request, response) => {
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

app.get("/api/admin/stats", requireOwner, (_request, response) => response.json(getDashboardStats()));
app.get("/api/admin/orders", requireOwner, (_request, response) => response.json(listOrders()));
app.get("/api/admin/analytics", requireOwner, (request, response) => {
  const parsed = z.coerce.number().int().refine((days) => [7, 30, 90].includes(days)).safeParse(request.query.days || 30);
  if (!parsed.success) return response.status(400).json({ error: "Choose an analytics period of 7, 30, or 90 days." });
  response.json(getAnalytics(parsed.data));
});
app.get("/api/admin/customers", requireOwner, (request, response) => {
  const parsed = z.string().trim().max(100).safeParse(request.query.search || "");
  if (!parsed.success) return response.status(400).json({ error: "Customer search must be 100 characters or fewer." });
  response.json(listCustomers(parsed.data));
});
app.get("/api/admin/customers/:id", requireOwner, (request, response) => {
  const id = z.coerce.number().int().positive().safeParse(request.params.id);
  if (!id.success) return response.status(400).json({ error: "Customer not found." });
  const customer = getCustomerDetails(id.data);
  if (!customer) return response.status(404).json({ error: "Customer not found." });
  response.json(customer);
});
app.patch("/api/admin/customers/:id", requireOwner, (request, response) => {
  const id = z.coerce.number().int().positive().safeParse(request.params.id);
  const profile = customerProfileSchema.safeParse(request.body);
  if (!id.success || !profile.success) return response.status(400).json({ error: "Check the customer notes and tags, then try again." });
  const customer = updateCustomerProfile(id.data, profile.data);
  if (!customer) return response.status(404).json({ error: "Customer not found." });
  response.json({ customer });
});
app.get("/api/admin/products", requireOwner, (_request, response) => response.json(listAllProducts()));
app.patch("/api/admin/products/:id", requireOwner, (request, response) => {
  const parsed = productUpdateSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Check the product name, prices, image URL, and visibility settings." });
  const product = updateProduct({ ...parsed.data, id: request.params.id });
  if (!product) return response.status(404).json({ error: "Product not found." });
  response.json({ product });
});
app.get("/api/admin/settings", requireOwner, (_request, response) => response.json(getBusinessSettings()));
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

app.post("/api/admin/orders", requireOwner, (request, response) => {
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

app.patch("/api/admin/orders/:id/status", requireOwner, (request, response) => {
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
  const order = updateOrderStatus(orderId, status);
  if (!order || order.invalidTransition) return response.status(409).json({ error: "The order status changed. Refresh the order and try again." });
  response.json({ order });
});

await initializeDatabase();
if (production) {
  const indexFile = path.join(clientDirectory, "index.html");
  if (!fs.existsSync(indexFile)) throw new Error("Build the storefront with `npm run build` before starting in production.");
  app.use(express.static(clientDirectory));
  app.get(/^(?!\/api\/).*/, (_request, response) => response.sendFile(indexFile));
}
app.listen(port, () => {
  console.log(`Chanda Bakery API listening on http://localhost:${port}`);
});
