import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import initSqlJs from "sql.js";
import { seedProducts } from "./seed.js";
import { canTransitionOrder } from "./order-workflow.js";

const serverDirectory = path.dirname(fileURLToPath(import.meta.url));
const configuredPath = process.env.DATABASE_PATH || "./data/chanda.sqlite";
const databasePath = path.resolve(process.cwd(), configuredPath);

let database;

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

export async function initializeDatabase() {
  const SQL = await initSqlJs({
    locateFile: (file) => path.join(serverDirectory, "..", "node_modules", "sql.js", "dist", file)
  });
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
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
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      public_id TEXT UNIQUE,
      customer_user_id INTEGER REFERENCES users(id),
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      address TEXT,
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
    CREATE INDEX IF NOT EXISTS orders_created_at_idx ON orders(created_at);
    CREATE INDEX IF NOT EXISTS orders_status_idx ON orders(status);
  `);
  const orderColumns = rows("PRAGMA table_info(orders)").map((column) => column.name);
  if (!orderColumns.includes("customer_user_id")) {
    database.run("ALTER TABLE orders ADD COLUMN customer_user_id INTEGER REFERENCES users(id)");
  }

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
  return rows("SELECT * FROM products WHERE active = 1 ORDER BY CAST(SUBSTR(id, 6) AS INTEGER)").map((product) => ({
    id: product.id,
    name: product.name,
    category: product.category,
    halfPrice: product.half_price,
    kiloPrice: product.kilo_price,
    imageUrl: product.image_url,
    featured: Boolean(product.featured)
  }));
}

export function getProduct(id) {
  return row("SELECT * FROM products WHERE id = ? AND active = 1", [id]);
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

export function createOrder({ customer, items, fulfillment, source, paymentMethod, notes, customerUserId = null }) {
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

  const now = new Date().toISOString();
  const total = orderItems.reduce((sum, item) => sum + item.total, 0);
  database.run("BEGIN TRANSACTION");
  try {
    const internalId = run(
      `INSERT INTO orders (customer_user_id, customer_name, phone, email, address, fulfillment, source, payment_method, total, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [customerUserId, customer.name, customer.phone, customer.email || null, customer.address || null, fulfillment, source, paymentMethod, total, notes || null, now, now]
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

export function updateOrderStatus(id, status) {
  const existing = getOrder(id);
  if (!existing) return null;
  if (!canTransitionOrder(existing.status, status)) return { invalidTransition: true };
  const now = new Date().toISOString();
  database.run("UPDATE orders SET status = ?, updated_at = ? WHERE id = ? AND status = ?", [status, now, id, existing.status]);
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

export function countOwners() {
  return row("SELECT COUNT(*) AS count FROM users WHERE role = 'owner'").count;
}

export function createUser({ name, email, passwordHash, role = "customer" }) {
  const id = run(
    "INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)",
    [name, email.toLowerCase(), passwordHash, role, new Date().toISOString()]
  );
  persist();
  return row("SELECT id, name, email, role FROM users WHERE id = ?", [id]);
}

export function findUserByEmail(email) {
  return row("SELECT * FROM users WHERE email = ?", [email.toLowerCase()]);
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
