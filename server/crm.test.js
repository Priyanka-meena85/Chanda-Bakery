import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import initSqlJs from "sql.js";
import { generateTotpSecret, totpAtStep } from "./totp.js";

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "chanda-crm-"));
const freshDatabasePath = path.join(temporaryDirectory, "fresh.sqlite");
process.env.DATABASE_PATH = freshDatabasePath;
const database = await import("./db.js");
await database.initializeDatabase();

function futureIndiaDateTime(hoursAhead = 48) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).format(new Date(Date.now() + hoursAhead * 60 * 60 * 1000)).replace(" ", "T");
}

const baseOrder = {
  customer: { name: "Test Customer", phone: "+91 98765 43210", email: "customer@example.com" },
  items: [{ productId: "cake-1", weight: "0.5kg", quantity: 1 }],
  fulfillment: "pickup",
  source: "website",
  paymentMethod: "upi"
};

test("fresh database seeds safe operational defaults and preserves existing storefront products", () => {
  assert.deepEqual(database.getBusinessSettings(), {
    pickupEnabled: true,
    deliveryEnabled: false,
    minimumLeadTimeHours: 0,
    maximumOrdersPerDay: 0,
    deliveryZones: []
  });
  assert.equal(database.listProducts().length, 25);
});

test("owner MFA enrollment is role-bound and prevents reusing verified time steps", () => {
  const owner = database.createUser({ name: "Bakery Owner", email: "owner-mfa@example.com", passwordHash: "test-hash", role: "owner" });
  const secret = generateTotpSecret();
  assert.equal(database.savePendingMfaSecret(owner.id, secret).mfa_secret, secret);
  const setupStep = 1000;
  const enabledOwner = database.enableOwnerMfa(owner.id, secret, setupStep);
  assert.equal(enabledOwner.mfa_enabled, 1);
  assert.equal(database.consumeOwnerMfaStep(owner.id, setupStep), false);
  assert.equal(database.consumeOwnerMfaStep(owner.id, setupStep + 1), true);
  assert.equal(database.consumeOwnerMfaStep(owner.id, setupStep + 1), false);
  assert.ok(totpAtStep(secret, setupStep + 1));

  const customer = database.createUser({ name: "Bakery Customer", email: "customer-mfa@example.com", passwordHash: "test-hash" });
  assert.equal(database.savePendingMfaSecret(customer.id, secret).mfa_secret, null);
});

test("order rules reject unconfigured delivery and enforce zones, lead time and daily capacity", () => {
  assert.throws(() => database.createOrder({ ...baseOrder, fulfillment: "delivery", deliveryPostalCode: "206244" }), /Delivery is not currently configured/);

  const operations = {
    pickupEnabled: true,
    deliveryEnabled: true,
    minimumLeadTimeHours: 2,
    maximumOrdersPerDay: 1,
    deliveryZones: [{ postalCode: "206244", fee: 45, minimumOrder: 800 }]
  };
  database.saveBusinessSettings(operations);

  assert.throws(() => database.createOrder({
    ...baseOrder, fulfillment: "delivery", deliveryPostalCode: "000000", requestedAt: futureIndiaDateTime()
  }), /don't currently deliver/);
  assert.throws(() => database.createOrder({
    ...baseOrder, fulfillment: "delivery", deliveryPostalCode: "206244",
    requestedAt: futureIndiaDateTime(), items: [{ productId: "cake-1", weight: "0.5kg", quantity: 1 }]
  }), /minimum order/);
  assert.throws(() => database.createOrder({ ...baseOrder, requestedAt: "2025-02-30T12:00" }), /valid requested pickup/);
  database.saveBusinessSettings({
    ...operations,
    deliveryZones: [{ ...operations.deliveryZones[0], minimumOrder: 500 }]
  });

  const requestedAt = futureIndiaDateTime();
  const order = database.createOrder({ ...baseOrder, requestedAt });
  assert.equal(order.requested_service_date, requestedAt.slice(0, 10));
  assert.equal(order.total, 750);
  assert.throws(() => database.createOrder({ ...baseOrder, requestedAt: `${requestedAt.slice(0, 10)}T23:00` }), /capacity/);
  assert.throws(() => database.createOrder({ ...baseOrder, requestedAt: futureIndiaDateTime(1) }), /at least 2 hours/);
});

test("CRM profiles, menu controls, and analytics reflect real order records", () => {
  const customer = database.listCustomers()[0];
  assert.equal(customer.name, baseOrder.customer.name);
  assert.equal(customer.orderCount, 1);
  assert.equal(customer.lifetimeValue, 750);

  const updatedCustomer = database.updateCustomerProfile(customer.id, {
    notes: "Prefers chocolate.",
    tags: ["regular", "birthday"]
  });
  assert.equal(updatedCustomer.notes, "Prefers chocolate.");
  assert.deepEqual(updatedCustomer.tags, ["regular", "birthday"]);
  assert.equal(database.getCustomerDetails(customer.id).orders.length, 1);

  const updatedProduct = database.updateProduct({
    ...database.listAllProducts()[0],
    halfPrice: 775,
    kiloPrice: 1550,
    active: false
  });
  assert.equal(updatedProduct.halfPrice, 775);
  assert.equal(database.listProducts().some((product) => product.id === "cake-1"), false);
  assert.equal(database.getAnalytics(7).summary.bookedSales, 750);
  assert.equal(database.getAnalytics(7).summary.orders, 1);

  database.saveBusinessSettings({
    ...database.getBusinessSettings(),
    minimumLeadTimeHours: 0,
    maximumOrdersPerDay: 0
  });
  const account = database.createUser({
    name: "Account Customer",
    email: "account@example.com",
    passwordHash: "test-hash"
  });
  const accountOrder = {
    ...baseOrder,
    customer: { name: account.name, phone: "+91 90000 11111" },
    items: [{ productId: "cake-2", weight: "0.5kg", quantity: 1 }],
    customerUserId: account.id
  };
  database.createOrder(accountOrder);
  database.createOrder({
    ...accountOrder,
    customer: { name: account.name, phone: "+91 90000 22222" }
  });
  const accountCustomer = database.listCustomers().find((item) => item.accountUserId === account.id);
  assert.equal(accountCustomer.phone, "+91 90000 22222");
  assert.equal(accountCustomer.orderCount, 2);

  const deliveryOrder = database.createOrder({
    ...baseOrder,
    customer: { name: "Delivery Customer", phone: "+91 98888 77777" },
    items: [{ productId: "cake-2", weight: "0.5kg", quantity: 1 }],
    fulfillment: "delivery",
    deliveryPostalCode: "206244",
    requestedAt: futureIndiaDateTime()
  });
  assert.equal(deliveryOrder.delivery_fee, 45);
  assert.equal(deliveryOrder.total, 945);
});

test("legacy databases migrate order columns and backfill CRM customers", async () => {
  const SQL = await initSqlJs();
  const legacyPath = path.join(temporaryDirectory, "legacy.sqlite");
  const legacy = new SQL.Database();
  legacy.run(`
    CREATE TABLE products (id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, half_price INTEGER, kilo_price INTEGER, image_url TEXT NOT NULL, featured INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'customer', created_at TEXT NOT NULL);
    CREATE TABLE customers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT NOT NULL, phone_normalized TEXT NOT NULL UNIQUE, email TEXT, user_id INTEGER UNIQUE REFERENCES users(id), notes TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE orders (id INTEGER PRIMARY KEY AUTOINCREMENT, public_id TEXT UNIQUE, customer_user_id INTEGER REFERENCES users(id), customer_name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT, address TEXT, fulfillment TEXT NOT NULL, source TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', payment_method TEXT NOT NULL, total INTEGER NOT NULL, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE order_items (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, product_id TEXT NOT NULL REFERENCES products(id), product_name TEXT NOT NULL, weight TEXT NOT NULL, quantity INTEGER NOT NULL, unit_price INTEGER NOT NULL, item_total INTEGER NOT NULL);
    CREATE TABLE owner_applications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), business_name TEXT NOT NULL, message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, reviewed_at TEXT, reviewed_by INTEGER REFERENCES users(id));
    INSERT INTO users (name, email, password_hash, role, created_at)
    VALUES ('Account Guest', 'legacy@example.com', 'test-hash', 'customer', '2025-01-01T10:00:00.000Z');
    INSERT INTO customers (name, phone, phone_normalized, user_id, created_at, updated_at)
    VALUES ('Old Account Name', '+91 90000 11111', '919000011111', 1, '2025-01-01T10:00:00.000Z', '2025-01-01T10:00:00.000Z');
    INSERT INTO orders (customer_user_id, customer_name, phone, fulfillment, source, payment_method, total, created_at, updated_at)
    VALUES (1, 'Account Guest', '+91 90000 22222', 'pickup', 'website', 'upi', 750, '2025-01-01T10:00:00.000Z', '2025-01-01T10:00:00.000Z');
    INSERT INTO orders (customer_name, phone, fulfillment, source, payment_method, total, created_at, updated_at)
    VALUES ('Legacy Guest', '+91 91234 56789', 'pickup', 'phone', 'cash', 500, '2025-01-02T10:00:00.000Z', '2025-01-02T10:00:00.000Z');
  `);
  fs.writeFileSync(legacyPath, Buffer.from(legacy.export()));
  legacy.close();

  process.env.DATABASE_PATH = legacyPath;
  const migratedDatabase = await import("./db.js?legacy-migration");
  await migratedDatabase.initializeDatabase();
  const order = migratedDatabase.listOrders()[0];
  assert.equal(order.customer_id, 2);
  assert.equal(order.delivery_fee, 0);
  assert.equal(order.customer_name, "Legacy Guest");
  const accountCustomer = migratedDatabase.listCustomers().find((customer) => customer.accountUserId === 1);
  assert.equal(accountCustomer.phone, "+91 90000 22222");
  assert.equal(accountCustomer.orderCount, 1);

  process.env.DATABASE_PATH = freshDatabasePath;
});

test("createProduct, celebration add-ons, and trackOrder work end to end", () => {
  const fresh = database;
  const createdProduct = fresh.createProduct({
    name: "Belgian Crunch",
    category: "Chocolate",
    halfPrice: 850,
    kiloPrice: 1700,
    imageUrl: "/chanda-logo.webp",
    featured: true,
    active: true
  });
  assert.match(createdProduct.id, /^cake-\d+$/);
  assert.equal(createdProduct.name, "Belgian Crunch");

  const addonOrder = fresh.createOrder({
    customer: { name: "Celebration Buyer", phone: "+91 99112 23344" },
    items: [{ productId: createdProduct.id, weight: "0.5kg", quantity: 1 }],
    fulfillment: "pickup",
    source: "website",
    paymentMethod: "upi",
    eggPreference: "eggless",
    occasion: "Birthday",
    cakeMessage: "Happy Birthday Riya",
    addons: ["candles", "topper"]
  });
  assert.equal(addonOrder.total, 850 + 40 + 60);
  assert.match(addonOrder.notes, /Eggless/);
  assert.match(addonOrder.notes, /Happy Birthday Riya/);

  const tracked = fresh.trackOrder(addonOrder.public_id, "3344");
  assert.equal(tracked.public_id, addonOrder.public_id);
  assert.equal(tracked.status, "new");
  assert.equal(tracked.items[0].product_name, "Belgian Crunch");
  assert.equal("email" in tracked, false);
  assert.equal(fresh.trackOrder(addonOrder.public_id, "0000"), null);
});

test.after(() => {
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});
