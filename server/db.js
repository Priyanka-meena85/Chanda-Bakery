import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import initSqlJs from "sql.js";
import { seedProducts } from "./seed.js";
import { canTransitionOrder } from "./order-workflow.js";

const serverDirectory = path.dirname(fileURLToPath(import.meta.url));
const configuredPath = process.env.DATABASE_PATH?.trim() || "./data/chanda.sqlite";
const fallbackDatabasePath = path.resolve(serverDirectory, "..", "data", "chanda.sqlite");
let databasePath = path.resolve(process.cwd(), configuredPath);

let database;

export const ADDON_CATALOG = {
  candles: { id: "candles", label: "Sparkler & Party Candles", price: 40 },
  topper: { id: "topper", label: "Happy Birthday Cake Topper", price: 60 },
  knife: { id: "knife", label: "Cake Knife & Tissue Set", price: 25 }
};

const defaultBusinessSettings = {
  pickupEnabled: true,
  deliveryEnabled: false,
  minimumLeadTimeHours: 0,
  maximumOrdersPerDay: 0,
  deliveryZones: []
};

function persist() {
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  const temporaryPath = `${databasePath}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryPath, Buffer.from(database.export()));
  fs.renameSync(temporaryPath, databasePath);
}

function rows(sql, parameters = []) {
  const statement = database.prepare(sql);
  statement.bind(parameters);
  const result = [];
  while (statement.step()) result.push(statement.getAsObject());
  statement.free();
  return result;
}

function row(sql, parameters = []) {
  return rows(sql, parameters)[0] || null;
}

function run(sql, parameters = []) {
  database.run(sql, parameters);
  return row("SELECT last_insert_rowid() AS id")?.id;
}

function normalizePhone(phone, fallbackId) {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.length >= 7 ? digits : `legacy-${fallbackId}`;
}

function upsertCustomer({ name, phone, email, userId = null, now = new Date().toISOString() }, fallbackId) {
  const phoneNormalized = normalizePhone(phone, fallbackId);
  const existingByPhone = row("SELECT id FROM customers WHERE phone_normalized = ?", [phoneNormalized]);
  const existingByUser = userId ? row("SELECT id FROM customers WHERE user_id = ?", [userId]) : null;
  if (existingByUser && (!existingByPhone || existingByPhone.id === existingByUser.id)) {
    database.run(
      `UPDATE customers
       SET name = ?, phone = ?, phone_normalized = ?, email = COALESCE(?, email), updated_at = ?
       WHERE id = ?`,
      [name, phone, phoneNormalized, email || null, now, existingByUser.id]
    );
    return existingByUser.id;
  }
  if (existingByPhone) {
    database.run(
      `UPDATE customers
       SET name = ?, phone = ?, email = COALESCE(?, email), user_id = COALESCE(user_id, ?), updated_at = ?
       WHERE id = ?`,
      [name, phone, email || null, existingByUser ? null : userId, now, existingByPhone.id]
    );
    return existingByPhone.id;
  }
  return run(
    `INSERT INTO customers (name, phone, phone_normalized, email, user_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [name, phone, phoneNormalized, email || null, userId, now, now]
  );
}

export async function initializeDatabase() {
  const SQL = await initSqlJs({
    locateFile: (file) => path.join(serverDirectory, "..", "node_modules", "sql.js", "dist", file)
  });
  try {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
    fs.accessSync(path.dirname(databasePath), fs.constants.W_OK);
  } catch (error) {
    if (databasePath === fallbackDatabasePath) throw error;
    console.warn(`DATABASE_PATH "${databasePath}" is not writable (${error.code || error.message}); falling back to "${fallbackDatabasePath}".`);
    databasePath = fallbackDatabasePath;
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  }
  database = fs.existsSync(databasePath)
    ? new SQL.Database(new Uint8Array(fs.readFileSync(databasePath)))
    : new SQL.Database();

  database.run(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      half_price INTEGER,
      kilo_price INTEGER,
      image_url TEXT NOT NULL,
      featured INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer',
      approval_status TEXT NOT NULL DEFAULT 'approved',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      phone_normalized TEXT NOT NULL UNIQUE,
      email TEXT,
      user_id INTEGER REFERENCES users(id),
      notes TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      public_id TEXT UNIQUE,
      customer_user_id INTEGER REFERENCES users(id),
      customer_id INTEGER REFERENCES customers(id),
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      address TEXT,
      delivery_postal_code TEXT,
      requested_at TEXT,
      requested_service_date TEXT,
      delivery_fee INTEGER NOT NULL DEFAULT 0,
      fulfillment TEXT NOT NULL,
      source TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new',
      payment_method TEXT NOT NULL,
      total INTEGER NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL REFERENCES products(id),
      product_name TEXT NOT NULL,
      weight TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_price INTEGER NOT NULL,
      item_total INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS owner_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      business_name TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      reviewed_at TEXT,
      reviewed_by INTEGER REFERENCES users(id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS owner_applications_one_pending_idx
      ON owner_applications(user_id) WHERE status = 'pending';
    CREATE TABLE IF NOT EXISTS business_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS orders_created_at_idx ON orders(created_at);
    CREATE INDEX IF NOT EXISTS orders_status_idx ON orders(status);
    CREATE INDEX IF NOT EXISTS customers_user_id_idx ON customers(user_id);
  `);
  const userColumns = rows("PRAGMA table_info(users)").map((column) => column.name);
  const userMigrations = {
    approval_status: "TEXT NOT NULL DEFAULT 'approved'",
    mfa_secret: "TEXT",
    mfa_enabled: "INTEGER NOT NULL DEFAULT 0",
    mfa_last_step: "INTEGER NOT NULL DEFAULT -1"
  };
  let migratedSchema = false;
  for (const [column, definition] of Object.entries(userMigrations)) {
    if (!userColumns.includes(column)) {
      database.run(`ALTER TABLE users ADD COLUMN ${column} ${definition}`);
      migratedSchema = true;
    }
  }
  const orderColumns = rows("PRAGMA table_info(orders)").map((column) => column.name);
  const orderMigrations = {
    customer_user_id: "INTEGER REFERENCES users(id)",
    customer_id: "INTEGER REFERENCES customers(id)",
    delivery_postal_code: "TEXT",
    requested_at: "TEXT",
    requested_service_date: "TEXT",
    delivery_fee: "INTEGER NOT NULL DEFAULT 0",
    handled_by: "INTEGER REFERENCES users(id)"
  };
  for (const [column, definition] of Object.entries(orderMigrations)) {
    if (!orderColumns.includes(column)) {
      database.run(`ALTER TABLE orders ADD COLUMN ${column} ${definition}`);
      migratedSchema = true;
    }
  }
  database.run("CREATE INDEX IF NOT EXISTS orders_requested_date_idx ON orders(requested_service_date)");
  database.run("CREATE INDEX IF NOT EXISTS orders_customer_id_idx ON orders(customer_id)");
  database.run("CREATE INDEX IF NOT EXISTS orders_handled_by_idx ON orders(handled_by)");

  const settings = row("SELECT setting_value FROM business_settings WHERE setting_key = 'operations'");
  if (!settings) {
    database.run("INSERT INTO business_settings (setting_key, setting_value) VALUES ('operations', ?)", [JSON.stringify(defaultBusinessSettings)]);
    migratedSchema = true;
  }

  let migratedCustomers = false;
  for (const order of rows("SELECT id, customer_user_id, customer_name, phone, email, created_at FROM orders WHERE customer_id IS NULL ORDER BY id")) {
    const customerId = upsertCustomer({
      name: order.customer_name,
      phone: order.phone,
      email: order.email,
      userId: order.customer_user_id,
      now: order.created_at
    }, order.id);
    database.run("UPDATE orders SET customer_id = ? WHERE id = ?", [customerId, order.id]);
    migratedCustomers = true;
  }
  if (migratedCustomers || migratedSchema) persist();

  const productCount = row("SELECT COUNT(*) AS count FROM products").count;
  if (productCount === 0) {
    for (const product of seedProducts) {
      run(
        `INSERT INTO products (id, name, category, half_price, kilo_price, image_url, featured)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [product.id, product.name, product.category, product.halfPrice, product.kiloPrice, product.imageUrl, product.featured ? 1 : 0]
      );
    }
    persist();
  }
}

export function listProducts() {
  return rows("SELECT * FROM products WHERE active = 1 ORDER BY CAST(SUBSTR(id, 6) AS INTEGER)").map(mapProduct);
}

export function listAllProducts() {
  return rows("SELECT * FROM products ORDER BY CAST(SUBSTR(id, 6) AS INTEGER)").map(mapProduct);
}

function mapProduct(product) {
  return {
    id: product.id,
    name: product.name,
    category: product.category,
    halfPrice: product.half_price,
    kiloPrice: product.kilo_price,
    imageUrl: product.image_url,
    featured: Boolean(product.featured),
    active: Boolean(product.active)
  };
}

export function getProduct(id) {
  return row("SELECT * FROM products WHERE id = ? AND active = 1", [id]);
}

export function getBusinessSettings() {
  const record = row("SELECT setting_value FROM business_settings WHERE setting_key = 'operations'");
  if (!record) return { ...defaultBusinessSettings };
  return { ...defaultBusinessSettings, ...JSON.parse(record.setting_value) };
}

export function saveBusinessSettings(settings) {
  database.run(
    `INSERT INTO business_settings (setting_key, setting_value) VALUES ('operations', ?)
     ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value`,
    [JSON.stringify(settings)]
  );
  persist();
  return getBusinessSettings();
}

export function createProduct(product) {
  const maxIndexRow = row(
    "SELECT COALESCE(MAX(CAST(SUBSTR(id, 6) AS INTEGER)), 0) AS max_id FROM products WHERE id LIKE 'cake-%'"
  );
  const id = `cake-${(maxIndexRow?.max_id || 0) + 1}`;
  database.run(
    `INSERT INTO products (id, name, category, half_price, kilo_price, image_url, featured, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      product.name,
      product.category,
      product.halfPrice,
      product.kiloPrice,
      product.imageUrl,
      product.featured ? 1 : 0,
      product.active === false ? 0 : 1
    ]
  );
  persist();
  return mapProduct(row("SELECT * FROM products WHERE id = ?", [id]));
}

export function updateProduct(product) {
  database.run(
    `UPDATE products
     SET name = ?, category = ?, half_price = ?, kilo_price = ?, image_url = ?, featured = ?, active = ?
     WHERE id = ?`,
    [product.name, product.category, product.halfPrice, product.kiloPrice, product.imageUrl, product.featured ? 1 : 0, product.active ? 1 : 0, product.id]
  );
  if (database.getRowsModified() === 0) return null;
  persist();
  return mapProduct(row("SELECT * FROM products WHERE id = ?", [product.id]));
}

export function listOrders() {
  return rows("SELECT * FROM orders ORDER BY created_at DESC, id DESC").map((order) => ({
    ...order,
    items: rows("SELECT product_name, weight, quantity, unit_price, item_total FROM order_items WHERE order_id = ?", [order.id])
  }));
}

export function getOrder(id) {
  return row("SELECT * FROM orders WHERE id = ?", [id]);
}

export function trackOrder(publicId, phoneLast4) {
  const normalizedId = String(publicId || "").trim().toUpperCase();
  const digits = String(phoneLast4 || "").replace(/\D/g, "");
  if (!/^CB-\d{1,8}$/.test(normalizedId) || digits.length !== 4) return null;
  const order = row("SELECT * FROM orders WHERE UPPER(public_id) = ?", [normalizedId]);
  if (!order) return null;
  const storedDigits = String(order.phone || "").replace(/\D/g, "");
  if (!storedDigits.endsWith(digits)) return null;
  return {
    public_id: order.public_id,
    status: order.status,
    fulfillment: order.fulfillment,
    total: order.total,
    requested_at: order.requested_at,
    created_at: order.created_at,
    updated_at: order.updated_at,
    items: rows("SELECT product_name, weight, quantity FROM order_items WHERE order_id = ?", [order.id])
  };
}

function parseRequestedAt(value) {
  if (!value) return { storedAt: null, serviceDate: null, instant: null };
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    throw new Error("Choose a valid requested pickup or delivery time.");
  }
  const [date, time] = value.split("T");
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarDate.getUTCFullYear() !== year || calendarDate.getUTCMonth() !== month - 1 ||
    calendarDate.getUTCDate() !== day || hour > 23 || minute > 59
  ) {
    throw new Error("Choose a valid requested pickup or delivery time.");
  }
  const instant = Date.parse(`${value}:00+05:30`);
  if (!Number.isFinite(instant)) throw new Error("Choose a valid requested pickup or delivery time.");
  return { storedAt: new Date(instant).toISOString(), serviceDate: value.slice(0, 10), instant };
}

export function createOrder({
  customer,
  items,
  fulfillment,
  source,
  paymentMethod,
  notes,
  customerUserId = null,
  requestedAt = null,
  deliveryPostalCode = null,
  eggPreference = null,
  cakeMessage = null,
  occasion = null,
  addons = []
}) {
  const orderItems = items.map((item) => {
    const product = getProduct(item.productId);
    if (!product) throw new Error("One or more selected cakes are unavailable.");
    const unitPrice = item.weight === "1kg" ? product.kilo_price : item.weight === "0.5kg" ? product.half_price : null;
    if (!unitPrice) throw new Error(`${product.name} is available by enquiry only.`);
    const quantity = Number(item.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) throw new Error("Cake quantities must be between 1 and 20.");
    return {
      productId: product.id,
      name: product.name,
      weight: item.weight,
      quantity,
      unitPrice,
      total: unitPrice * quantity
    };
  });
  if (orderItems.length < 1 || orderItems.length > 30) throw new Error("An order must contain between 1 and 30 items.");
  if (String(customer.phone || "").replace(/\D/g, "").length < 7) throw new Error("Enter a valid phone number so the bakery can confirm your order.");

  const settings = getBusinessSettings();
  if (source === "website" && fulfillment === "pickup" && !settings.pickupEnabled) throw new Error("Pickup orders are temporarily unavailable. Please contact the bakery.");
  if (fulfillment === "delivery" && (!settings.deliveryEnabled || settings.deliveryZones.length === 0)) {
    throw new Error("Delivery is not currently configured. Please choose pickup or contact the bakery.");
  }

  const subtotal = orderItems.reduce((sum, item) => sum + item.total, 0);
  let deliveryFee = 0;
  if (fulfillment === "delivery") {
    const zone = settings.deliveryZones.find((item) => item.postalCode === deliveryPostalCode);
    if (!zone) throw new Error("We don't currently deliver to that postal code. Please contact the bakery to check.");
    if (subtotal < zone.minimumOrder) throw new Error(`Delivery to this area requires a minimum order of ₹${zone.minimumOrder.toLocaleString("en-IN")}.`);
    deliveryFee = zone.fee;
  }

  const requested = parseRequestedAt(requestedAt);
  if ((settings.minimumLeadTimeHours > 0 || settings.maximumOrdersPerDay > 0) && !requested.storedAt) {
    throw new Error("Choose a requested pickup or delivery time to continue.");
  }
  if (requested.instant !== null) {
    if (requested.instant <= Date.now()) throw new Error("Choose a future pickup or delivery time.");
    const earliestTime = Date.now() + settings.minimumLeadTimeHours * 60 * 60 * 1000;
    if (requested.instant < earliestTime) throw new Error(`Please allow at least ${settings.minimumLeadTimeHours} hours for preparation.`);
    if (settings.maximumOrdersPerDay > 0) {
      const scheduledCount = row(
        "SELECT COUNT(*) AS count FROM orders WHERE requested_service_date = ? AND status != 'cancelled'",
        [requested.serviceDate]
      ).count;
      if (scheduledCount >= settings.maximumOrdersPerDay) throw new Error("That date has reached the bakery's order capacity. Please choose another date.");
    }
  }

  const uniqueAddons = [...new Set(Array.isArray(addons) ? addons : [])]
    .map((id) => ADDON_CATALOG[id])
    .filter(Boolean);
  const addonTotal = uniqueAddons.reduce((sum, addon) => sum + addon.price, 0);
  const noteParts = [];
  if (eggPreference) noteParts.push(`Preference: ${eggPreference === "eggless" ? "Eggless" : "Classic (With Egg)"}`);
  if (occasion) noteParts.push(`Occasion: ${occasion}`);
  if (cakeMessage) noteParts.push(`Cake message: "${cakeMessage}"`);
  if (uniqueAddons.length > 0) noteParts.push(`Add-ons: ${uniqueAddons.map((addon) => `${addon.label} (₹${addon.price})`).join(", ")}`);
  if (notes) noteParts.push(notes);
  const combinedNotes = noteParts.length ? noteParts.join(" · ") : null;

  const now = new Date().toISOString();
  const total = subtotal + addonTotal + deliveryFee;
  database.run("BEGIN TRANSACTION");
  try {
    const customerId = upsertCustomer({ ...customer, userId: customerUserId, now }, "new-order");
    const internalId = run(
      `INSERT INTO orders (
         customer_user_id, customer_id, customer_name, phone, email, address, delivery_postal_code,
         requested_at, requested_service_date, delivery_fee, fulfillment, source, payment_method,
         total, notes, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        customerUserId, customerId, customer.name, customer.phone, customer.email || null,
        customer.address || null, deliveryPostalCode || null, requested.storedAt, requested.serviceDate,
        deliveryFee, fulfillment, source, paymentMethod, total, combinedNotes, now, now
      ]
    );
    const publicId = `CB-${String(internalId).padStart(5, "0")}`;
    database.run("UPDATE orders SET public_id = ? WHERE id = ?", [publicId, internalId]);
    for (const item of orderItems) {
      database.run(
        `INSERT INTO order_items (order_id, product_id, product_name, weight, quantity, unit_price, item_total)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [internalId, item.productId, item.name, item.weight, item.quantity, item.unitPrice, item.total]
      );
    }
    database.run("COMMIT");
    persist();
    return row("SELECT * FROM orders WHERE id = ?", [internalId]);
  } catch (error) {
    database.run("ROLLBACK");
    throw error;
  }
}

export function updateOrderStatus(id, status, handledBy = null) {
  const existing = getOrder(id);
  if (!existing) return null;
  if (!canTransitionOrder(existing.status, status)) return { invalidTransition: true };
  const now = new Date().toISOString();
  database.run(
    "UPDATE orders SET status = ?, updated_at = ?, handled_by = ? WHERE id = ? AND status = ?",
    [status, now, handledBy, id, existing.status]
  );
  if (database.getRowsModified() === 0) return null;
  persist();
  return row("SELECT * FROM orders WHERE id = ?", [id]);
}

export function getDashboardStats() {
  const today = new Date().toISOString().slice(0, 10);
  return {
    ordersToday: row("SELECT COUNT(*) AS count FROM orders WHERE substr(created_at, 1, 10) = ?", [today]).count,
    orderValueToday: row("SELECT COALESCE(SUM(total), 0) AS total FROM orders WHERE substr(created_at, 1, 10) = ? AND status != 'cancelled'", [today]).total,
    activeOrders: row("SELECT COUNT(*) AS count FROM orders WHERE status NOT IN ('completed', 'cancelled')").count,
    totalCustomers: row("SELECT COUNT(DISTINCT phone) AS count FROM orders").count
  };
}

function mapCustomer(customer) {
  return {
    id: customer.id,
    name: customer.name,
    phone: customer.phone,
    email: customer.email,
    notes: customer.notes,
    tags: JSON.parse(customer.tags),
    createdAt: customer.created_at,
    updatedAt: customer.updated_at,
    lastOrderAt: customer.last_order_at,
    orderCount: customer.order_count,
    lifetimeValue: customer.lifetime_value,
    accountUserId: customer.user_id
  };
}

const customerSelect = `
  SELECT customers.*,
         MAX(orders.created_at) AS last_order_at,
         SUM(CASE WHEN orders.status != 'cancelled' THEN 1 ELSE 0 END) AS order_count,
         COALESCE(SUM(CASE WHEN orders.status != 'cancelled' THEN orders.total ELSE 0 END), 0) AS lifetime_value
  FROM customers LEFT JOIN orders ON orders.customer_id = customers.id`;

const CUSTOMER_SORT_COLUMNS = {
  name: "customers.name COLLATE NOCASE",
  orderCount: "order_count",
  lifetimeValue: "lifetime_value",
  lastOrderAt: "last_order_at"
};

export function listCustomers({ search = "", tag = "", sort = "lastOrderAt", dir = "desc" } = {}) {
  const query = search.trim();
  const pattern = `%${query}%`;
  const sortColumn = CUSTOMER_SORT_COLUMNS[sort] || CUSTOMER_SORT_COLUMNS.lastOrderAt;
  const sortDirection = dir === "asc" ? "ASC" : "DESC";
  const trimmedTag = tag.trim();
  const havingClause = trimmedTag ? "HAVING customers.tags LIKE ? ESCAPE '\\'" : "";
  const parameters = [query, pattern, pattern, pattern];
  if (trimmedTag) {
    const escapedTag = trimmedTag.replace(/[\\%_]/g, (char) => `\\${char}`);
    parameters.push(`%"${escapedTag}"%`);
  }
  return rows(
    `${customerSelect}
     WHERE (? = '' OR customers.name LIKE ? COLLATE NOCASE OR customers.phone LIKE ? OR COALESCE(customers.email, '') LIKE ? COLLATE NOCASE)
     GROUP BY customers.id
     ${havingClause}
     ORDER BY ${sortColumn} ${sortDirection}, customers.name COLLATE NOCASE
     LIMIT 200`,
    parameters
  ).map(mapCustomer);
}

export function bulkUpdateCustomerTags(ids, tag, action) {
  if (!ids.length) return 0;
  const placeholders = ids.map(() => "?").join(",");
  const customers = rows(`SELECT id, tags FROM customers WHERE id IN (${placeholders})`, ids);
  const now = new Date().toISOString();
  database.run("BEGIN TRANSACTION");
  try {
    for (const customer of customers) {
      const currentTags = JSON.parse(customer.tags);
      const nextTags = action === "add"
        ? [...new Set([...currentTags, tag])].slice(0, 12)
        : currentTags.filter((existingTag) => existingTag !== tag);
      database.run("UPDATE customers SET tags = ?, updated_at = ? WHERE id = ?", [JSON.stringify(nextTags), now, customer.id]);
    }
    database.run("COMMIT");
  } catch (error) {
    database.run("ROLLBACK");
    throw error;
  }
  persist();
  return customers.length;
}

export function listStaffDirectory() {
  return rows(
    `SELECT users.id, users.name, users.email, users.role, users.approval_status, users.created_at,
            COUNT(CASE WHEN orders.status != 'cancelled' THEN orders.id END) AS orders_handled
     FROM users
     LEFT JOIN orders ON orders.handled_by = users.id
     WHERE users.role IN ('owner', 'staff') AND users.approval_status != 'rejected'
     GROUP BY users.id
     ORDER BY (users.role = 'owner') DESC, users.name COLLATE NOCASE`
  );
}

export function getCustomerDetails(id) {
  const customer = rows(
    `${customerSelect} WHERE customers.id = ? GROUP BY customers.id`,
    [id]
  )[0];
  if (!customer) return null;
  const orders = rows(
    `SELECT * FROM orders WHERE customer_id = ? ORDER BY created_at DESC, id DESC`,
    [id]
  ).map((order) => ({
    ...order,
    items: rows("SELECT product_name, weight, quantity, unit_price, item_total FROM order_items WHERE order_id = ?", [order.id])
  }));
  return { customer: mapCustomer(customer), orders };
}

export function updateCustomerProfile(id, { notes, tags }) {
  database.run("UPDATE customers SET notes = ?, tags = ?, updated_at = ? WHERE id = ?", [
    notes,
    JSON.stringify(tags),
    new Date().toISOString(),
    id
  ]);
  if (database.getRowsModified() === 0) return null;
  persist();
  return getCustomerDetails(id)?.customer || null;
}

export function getAnalytics(days = 30) {
  const period = Math.max(1, Math.min(90, Number(days) || 30));
  const from = new Date(Date.now() - (period - 1) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const summary = row(
    `SELECT COUNT(*) AS orders,
            SUM(CASE WHEN status != 'cancelled' THEN total ELSE 0 END) AS booked_sales,
            SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_orders,
            SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_orders
     FROM orders WHERE substr(created_at, 1, 10) >= ?`,
    [from]
  );
  const customerCounts = row(
    `SELECT COUNT(DISTINCT customer_id) AS customers
     FROM orders WHERE substr(created_at, 1, 10) >= ? AND status != 'cancelled' AND customer_id IS NOT NULL`,
    [from]
  );
  const repeatCustomers = row(
    `SELECT COUNT(*) AS customers FROM (
       SELECT customer_id FROM orders
       WHERE substr(created_at, 1, 10) >= ? AND status != 'cancelled' AND customer_id IS NOT NULL
       GROUP BY customer_id HAVING COUNT(*) > 1
     )`,
    [from]
  ).customers;
  const salesByDay = rows(
    `SELECT substr(created_at, 1, 10) AS date,
            COUNT(*) AS orders,
            SUM(CASE WHEN status != 'cancelled' THEN total ELSE 0 END) AS booked_sales
     FROM orders WHERE substr(created_at, 1, 10) >= ?
     GROUP BY substr(created_at, 1, 10) ORDER BY date`,
    [from]
  );
  const salesByChannel = rows(
    `SELECT source, COUNT(*) AS orders,
            SUM(CASE WHEN status != 'cancelled' THEN total ELSE 0 END) AS booked_sales
     FROM orders WHERE substr(created_at, 1, 10) >= ?
     GROUP BY source ORDER BY orders DESC`,
    [from]
  );
  const topProducts = rows(
    `SELECT order_items.product_name, SUM(order_items.quantity) AS quantity,
            SUM(order_items.item_total) AS sales
     FROM order_items JOIN orders ON orders.id = order_items.order_id
     WHERE substr(orders.created_at, 1, 10) >= ? AND orders.status != 'cancelled'
     GROUP BY order_items.product_name ORDER BY sales DESC LIMIT 5`,
    [from]
  );
  return {
    days: period,
    from,
    summary: {
      orders: summary.orders || 0,
      bookedSales: summary.booked_sales || 0,
      averageOrderValue: summary.orders - (summary.cancelled_orders || 0) > 0
        ? Math.round((summary.booked_sales || 0) / (summary.orders - (summary.cancelled_orders || 0)))
        : 0,
      activeCustomers: customerCounts.customers || 0,
      repeatCustomers,
      repeatCustomerRate: customerCounts.customers ? Math.round(repeatCustomers / customerCounts.customers * 100) : 0,
      cancelledOrders: summary.cancelled_orders || 0,
      completedOrders: summary.completed_orders || 0
    },
    salesByDay,
    salesByChannel,
    topProducts
  };
}

export function countOwners() {
  return row("SELECT COUNT(*) AS count FROM users WHERE role = 'owner' AND approval_status = 'approved'").count;
}

export function createUser({ name, email, passwordHash, role = "customer", approvalStatus = "approved" }) {
  const id = run(
    "INSERT INTO users (name, email, password_hash, role, approval_status, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [name, email.toLowerCase(), passwordHash, role, approvalStatus, new Date().toISOString()]
  );
  persist();
  return row("SELECT id, name, email, role, approval_status FROM users WHERE id = ?", [id]);
}

export function findUserByEmail(email) {
  return row("SELECT * FROM users WHERE email = ?", [email.toLowerCase()]);
}

export function findUserById(id) {
  return row("SELECT id, name, email, role, approval_status, mfa_secret, mfa_enabled, mfa_last_step FROM users WHERE id = ?", [id]);
}

export function listPendingTeamUsers() {
  return rows(
    `SELECT id, name, email, role, approval_status, created_at
     FROM users
     WHERE role IN ('owner', 'staff') AND approval_status = 'pending'
     ORDER BY created_at ASC, id ASC`
  );
}

export function reviewPendingTeamUser(id, decision) {
  database.run(
    `UPDATE users SET approval_status = ?
     WHERE id = ? AND role IN ('owner', 'staff') AND approval_status = 'pending'`,
    [decision, id]
  );
  if (database.getRowsModified() === 0) return null;
  persist();
  return row("SELECT id, name, email, role, approval_status, created_at FROM users WHERE id = ?", [id]);
}

export function savePendingMfaSecret(userId, secret) {
  database.run(
    `UPDATE users SET mfa_secret = ?
     WHERE id = ? AND role = 'owner' AND mfa_enabled = 0 AND mfa_secret IS NULL`,
    [secret, userId]
  );
  if (database.getRowsModified() > 0) persist();
  return findUserById(userId);
}

export function enableOwnerMfa(userId, secret, verifiedStep) {
  database.run(
    `UPDATE users SET mfa_enabled = 1, mfa_last_step = ?
     WHERE id = ? AND role = 'owner' AND mfa_enabled = 0 AND mfa_secret = ?`,
    [verifiedStep, userId, secret]
  );
  if (database.getRowsModified() === 0) return null;
  persist();
  return findUserById(userId);
}

export function consumeOwnerMfaStep(userId, verifiedStep) {
  database.run(
    `UPDATE users SET mfa_last_step = ?
     WHERE id = ? AND role = 'owner' AND mfa_enabled = 1 AND mfa_last_step < ?`,
    [verifiedStep, userId, verifiedStep]
  );
  if (database.getRowsModified() === 0) return false;
  persist();
  return true;
}

export function listCustomerOrders(userId) {
  return rows("SELECT * FROM orders WHERE customer_user_id = ? ORDER BY created_at DESC, id DESC", [userId]).map((order) => ({
    ...order,
    items: rows("SELECT product_name, weight, quantity, unit_price, item_total FROM order_items WHERE order_id = ?", [order.id])
  }));
}

export function createOwnerApplication({ userId, businessName, message }) {
  const id = run(
    "INSERT INTO owner_applications (user_id, business_name, message, created_at) VALUES (?, ?, ?, ?)",
    [userId, businessName, message, new Date().toISOString()]
  );
  persist();
  return getOwnerApplicationById(id);
}

export function getCustomerOwnerApplication(userId) {
  return row(
    `SELECT id, business_name, message, status, created_at, reviewed_at
     FROM owner_applications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 1`,
    [userId]
  );
}

export function listOwnerApplications() {
  return rows(
    `SELECT applications.id, applications.business_name, applications.message, applications.status,
            applications.created_at, users.name, users.email
     FROM owner_applications AS applications
     JOIN users ON users.id = applications.user_id
     WHERE applications.status = 'pending'
     ORDER BY applications.created_at ASC, applications.id ASC`
  );
}

function getOwnerApplicationById(id) {
  return row(
    `SELECT id, user_id, business_name, message, status, created_at, reviewed_at
     FROM owner_applications WHERE id = ?`,
    [id]
  );
}

export function reviewOwnerApplication(id, decision, reviewerId) {
  const application = getOwnerApplicationById(id);
  if (!application || application.status !== "pending") return null;
  const now = new Date().toISOString();
  database.run("BEGIN TRANSACTION");
  try {
    if (decision === "approved") {
      database.run("UPDATE users SET role = 'owner' WHERE id = ?", [application.user_id]);
    }
    database.run(
      "UPDATE owner_applications SET status = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ? AND status = 'pending'",
      [decision, now, reviewerId, id]
    );
    if (database.getRowsModified() === 0) {
      database.run("ROLLBACK");
      return null;
    }
    database.run("COMMIT");
    persist();
    return getOwnerApplicationById(id);
  } catch (error) {
    database.run("ROLLBACK");
    throw error;
  }
}
