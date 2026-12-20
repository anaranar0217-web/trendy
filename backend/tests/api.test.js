const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const { createHash, randomUUID } = require("node:crypto");

const temporaryDirectory = path.join(os.tmpdir(), `trendy-test-${process.pid}`);
process.env.TRENDY_DATA_FILE = path.join(temporaryDirectory, "store.json");
process.env.DB_HOST = "";

const { Store, DEFAULT_HERO_IMAGE } = require("../db");
const { createApp } = require("../server");

let store;
let server;
let baseUrl;
let customerToken;
let adminToken;
let firstProduct;

async function request(endpoint, options = {}, token) {
  const headers = { ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${baseUrl}${endpoint}`, { ...options, headers });
  return { response, body: response.status === 204 ? null : await response.json() };
}

before(async () => {
  await fs.mkdir(temporaryDirectory, { recursive: true });
  store = new Store();
  await store.init();
  firstProduct = (await store.listProducts())[0];
  const passwordHash = await bcrypt.hash("TestPassword123!", 4);
  const admin = await store.createUser({ name: "Test Admin", email: "admin@test.mn", passwordHash, role: "admin" });
  server = createApp(store).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  adminToken = (await (await request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: admin.email, password: "TestPassword123!" })
  })).body).token;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (store) await store.close();
  await fs.rm(temporaryDirectory, { recursive: true, force: true });
});

test("catalog is public and supports category and search filters", async () => {
  const { response, body } = await request("/api/products?search=black%20denim%20jacket");
  assert.equal(response.status, 200);
  assert.equal(body.length, 1);
  assert.equal(body[0].id, firstProduct.id);
});

test("hero image settings are public to read and restricted to admin updates", async () => {
  const initial = await request("/api/settings");
  assert.equal(initial.response.status, 200);
  assert.equal(initial.body.heroImage, DEFAULT_HERO_IMAGE);

  const unauthorized = await request("/api/admin/settings/hero-image", {
    method: "PUT",
    body: JSON.stringify({ heroImage: "/images/hero-test.jpg" })
  });
  assert.equal(unauthorized.response.status, 401);

  const invalid = await request("/api/admin/settings/hero-image", {
    method: "PUT",
    body: JSON.stringify({ heroImage: "/images/../private.jpg" })
  }, adminToken);
  assert.equal(invalid.response.status, 400);

  const updated = await request("/api/admin/settings/hero-image", {
    method: "PUT",
    body: JSON.stringify({ heroImage: "/images/hero-test.jpg" })
  }, adminToken);
  assert.equal(updated.response.status, 200);
  assert.equal(updated.body.heroImage, "/images/hero-test.jpg");
  assert.equal((await request("/api/settings")).body.heroImage, "/images/hero-test.jpg");
  assert.equal(await store.getSetting("hero_image"), "/images/hero-test.jpg");
});

test("Live Server can make API requests from its local development origin", async () => {
  const allowed = await fetch(`${baseUrl}/api/auth/login`, {
    method: "OPTIONS",
    headers: {
      Origin: "http://127.0.0.1:5500",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type,authorization"
    }
  });
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("access-control-allow-origin"), "http://127.0.0.1:5500");

  const rejected = await fetch(`${baseUrl}/api/auth/login`, {
    method: "OPTIONS",
    headers: {
      Origin: "https://untrusted.example",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type"
    }
  });
  assert.equal(rejected.headers.get("access-control-allow-origin"), null);
});

test("new black products use individual images and refresh only untouched starter products", async () => {
  const asset = await fetch(`${baseUrl}/images/trendy-black-jacket.jpg`);
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get("content-type"), /image\/jpeg/);
  assert.equal(asset.headers.get("cross-origin-resource-policy"), "cross-origin");

  const legacy = await store.createProduct({
    name: "Black Raw Denim Jacket",
    category: "Гадуур хувцас",
    description: "Original starter item",
    price: 123000,
    imageUrl: "/images/archive-denim-jacket.jpg",
    badge: "ШИНЭ",
    stock: 3,
    featured: false
  });
  await store.refreshLegacyStarterProducts();
  const refreshed = await store.getProduct(legacy.id);
  assert.equal(refreshed.name, "Black Denim Jacket");
  assert.equal(refreshed.imageUrl, "/images/trendy-black-jacket.jpg");
  assert.equal(refreshed.price, 123000);
  assert.equal(refreshed.stock, 3);
});

test("customer can register, log in, and cannot use admin routes", async () => {
  const registered = await request("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ name: "Test Customer", email: "customer@test.mn", password: "Customer123!" })
  });
  assert.equal(registered.response.status, 201);
  assert.equal(registered.body.user.role, "customer");
  customerToken = registered.body.token;

  const customerSettingsUpdate = await request("/api/admin/settings/hero-image", {
    method: "PUT",
    body: JSON.stringify({ heroImage: "/images/customer-hero.jpg" })
  }, customerToken);
  assert.equal(customerSettingsUpdate.response.status, 403);

  const duplicate = await request("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ name: "Test Customer", email: "customer@test.mn", password: "Customer123!" })
  });
  assert.equal(duplicate.response.status, 409);

  const login = await request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: "customer@test.mn", password: "Customer123!" })
  });
  assert.equal(login.response.status, 200);
  assert.equal(login.body.user.email, "customer@test.mn");

  const forbidden = await request("/api/admin/stats", {}, customerToken);
  assert.equal(forbidden.response.status, 403);
});

test("customer can securely request a one-time password reset", async () => {
  const requested = await request("/api/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email: "customer@test.mn" })
  });
  assert.equal(requested.response.status, 200);
  assert.match(requested.body.resetUrl, /^http:\/\/localhost:3000\/#reset=[a-f0-9]{64}$/);

  const missing = await request("/api/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email: "unknown@test.mn" })
  });
  assert.equal(missing.body.message, requested.body.message);

  const token = new URLSearchParams(new URL(requested.body.resetUrl).hash.slice(1)).get("reset");
  const resets = (await store.snapshot()).passwordResets;
  assert.equal(resets.at(-1).tokenHash, createHash("sha256").update(token).digest("hex"));
  assert.notEqual(resets.at(-1).tokenHash, token);

  const expiredToken = "a".repeat(64);
  await store.createPasswordReset(
    (await store.getUserByEmail("admin@test.mn")).id,
    createHash("sha256").update(expiredToken).digest("hex"),
    Date.now() - 1
  );
  const expired = await request("/api/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token: expiredToken, password: "NewCustomer123!" })
  });
  assert.equal(expired.response.status, 400);

  const reset = await request("/api/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, password: "NewCustomer123!" })
  });
  assert.equal(reset.response.status, 200);

  const reused = await request("/api/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, password: "AnotherPassword123!" })
  });
  assert.equal(reused.response.status, 400);

  const newPasswordLogin = await request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: "customer@test.mn", password: "NewCustomer123!" })
  });
  assert.equal(newPasswordLogin.response.status, 200);

  const oldPasswordLogin = await request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: "customer@test.mn", password: "Customer123!" })
  });
  assert.equal(oldPasswordLogin.response.status, 401);
});

test("admin can manage products and customers can order within stock", async () => {
  const created = await request("/api/admin/products", {
    method: "POST",
    body: JSON.stringify({
      name: "Test Tote", category: "Цүнх", description: "Test product",
      price: 25000, imageUrl: "/images/test-product.jpg", badge: "", stock: 3, featured: true
    })
  }, adminToken);
  assert.equal(created.response.status, 201);
  assert.equal(created.body.name, "Test Tote");
  assert.equal(created.body.imageUrl, "/images/test-product.jpg");

  const invalidImage = await request("/api/admin/products", {
    method: "POST",
    body: JSON.stringify({
      name: "Invalid Image", category: "Цүнх", description: "",
      price: 25000, imageUrl: "/images/../secret.jpg", badge: "", stock: 1, featured: false
    })
  }, adminToken);
  assert.equal(invalidImage.response.status, 400);

  const order = await request("/api/orders", {
    method: "POST",
    body: JSON.stringify({
      items: [{ productId: created.body.id, quantity: 2 }],
      shipping: { name: "Test Customer", phone: "99112233", address: "Ulaanbaatar, district 1" }
    })
  }, customerToken);
  assert.equal(order.response.status, 201);
  assert.equal(order.body.total, 50000);
  assert.equal(Object.hasOwn(order.body.items[0], "size"), false);
  assert.equal((await store.getProduct(created.body.id)).stock, 1);

  const outOfStock = await request("/api/orders", {
    method: "POST",
    body: JSON.stringify({
      items: [{ productId: created.body.id, quantity: 2 }],
      shipping: { name: "Test Customer", phone: "99112233", address: "Ulaanbaatar, district 1" }
    })
  }, customerToken);
  assert.equal(outOfStock.response.status, 409);
  assert.equal((await store.getProduct(created.body.id)).stock, 1);

  const update = await request(`/api/admin/orders/${order.body.id}`, {
    method: "PATCH", body: JSON.stringify({ status: "Бэлтгэж байна" })
  }, adminToken);
  assert.equal(update.response.status, 200);

  const cancel = await request(`/api/admin/orders/${order.body.id}`, {
    method: "PATCH", body: JSON.stringify({ status: "Цуцалсан" })
  }, adminToken);
  assert.equal(cancel.response.status, 200);
  assert.equal((await store.getProduct(created.body.id)).stock, 3);

  const restore = await request(`/api/admin/orders/${order.body.id}`, {
    method: "PATCH", body: JSON.stringify({ status: "Шинэ" })
  }, adminToken);
  assert.equal(restore.response.status, 200);
  assert.equal((await store.getProduct(created.body.id)).stock, 1);

  const stats = await request("/api/admin/stats", {}, adminToken);
  assert.equal(stats.body.orders, 1);
});

test("clothing sizes persist in carts and orders while accessories stay size-free", async () => {
  const clothing = await store.createProduct({
    name: "Sized Hoodie", category: "Өдөр тутмын (Casual)", description: "Test clothing",
    price: 50000, imageUrl: "/images/test-jacket.jpg", badge: "", stock: 4, featured: false
  });
  const accessory = await store.createProduct({
    name: "Test Bag", category: "Аксессуар", description: "Test accessory",
    price: 25000, imageUrl: "/images/test-bag.jpg", badge: "", stock: 4, featured: false
  });
  const shipping = { name: "Test Customer", phone: "99112233", address: "Ulaanbaatar, district 1" };
  const orderRequest = (item) => request("/api/orders", {
    method: "POST",
    body: JSON.stringify({ items: [item], shipping })
  }, customerToken);

  assert.equal((await orderRequest({ productId: clothing.id, quantity: 1 })).response.status, 400);
  assert.equal((await orderRequest({ productId: clothing.id, quantity: 1, size: "XXL" })).response.status, 400);

  const cartId = randomUUID();
  const clothingLines = ["S", "M", "L", "XL"].map((size) => ({
    id: randomUUID(), productId: clothing.id, quantity: 1, size
  }));
  const clothingLineId = clothingLines[0].id;
  const accessoryLineId = randomUUID();
  const invalidCart = await request(`/api/cart/${cartId}`, {
    method: "PUT",
    body: JSON.stringify({ items: [{ id: clothingLineId, productId: clothing.id, quantity: 1 }] })
  });
  assert.equal(invalidCart.response.status, 400);

  const savedCart = await request(`/api/cart/${cartId}`, {
    method: "PUT",
    body: JSON.stringify({
      items: [...clothingLines, { id: accessoryLineId, productId: accessory.id, quantity: 2 }]
    })
  });
  assert.equal(savedCart.response.status, 200);
  assert.deepEqual(savedCart.body.items, [...clothingLines, { id: accessoryLineId, productId: accessory.id, quantity: 2 }]);
  const storedCart = await request(`/api/cart/${cartId}`);
  assert.deepEqual(storedCart.body.items, savedCart.body.items);
  assert.deepEqual((await store.snapshot()).carts.find((cart) => cart.id === cartId).items, savedCart.body.items);

  const removed = await request(`/api/cart/${cartId}/items/${clothingLineId}`, { method: "DELETE" });
  assert.equal(removed.response.status, 204);
  const remaining = await request(`/api/cart/${cartId}`);
  assert.deepEqual(remaining.body.items, [...clothingLines.slice(1), { id: accessoryLineId, productId: accessory.id, quantity: 2 }]);

  const invalidAccessorySize = await request(`/api/cart/${cartId}`, {
    method: "PUT",
    body: JSON.stringify({ items: [{ id: accessoryLineId, productId: accessory.id, quantity: 1, size: "M" }] })
  });
  assert.equal(invalidAccessorySize.response.status, 400);

  const order = await orderRequest({ productId: clothing.id, quantity: 1, size: "XL" });
  assert.equal(order.response.status, 201);
  assert.equal(order.body.items[0].size, "XL");
  const listedOrders = await request("/api/orders", {}, customerToken);
  assert.equal(listedOrders.body.find((item) => item.id === order.body.id).items[0].size, "XL");
  assert.equal((await store.snapshot()).orders.find((item) => item.id === order.body.id).items[0].size, "XL");
});
