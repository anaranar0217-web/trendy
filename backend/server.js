const path = require("node:path");
const { createHash, randomBytes } = require("node:crypto");
require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const { Store, DEFAULT_HERO_IMAGE } = require("./db");
const mailer = require("./mailer");

const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || "local-development-secret-change-before-deploying";
const ORDER_STATUSES = ["Шинэ", "Бэлтгэж байна", "Хүргэлтэд гарсан", "Хүргэгдсэн", "Цуцалсан"];
const CLOTHING_CATEGORY_PATTERN = /хувцас|өмд|цамц|юбк|даашинз|пальто|хүрэм|casual|apparel|clothing|pants|shirt|dress/i;
const VALID_SIZES = new Set(["S", "M", "L", "XL"]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isClothingProduct(product) {
  return CLOTHING_CATEGORY_PATTERN.test(String(product?.category || ""));
}

function createApp(store) {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" }
  }));
  app.use(cors({
    origin: (origin, callback) => callback(null, !origin || /^http:\/\/(?:localhost|127\.0\.0\.1):5500$/.test(origin)),
    allowedHeaders: ["Content-Type", "Authorization"]
  }));
  app.use(express.json({ limit: "1mb" }));

  const authenticate = async (req, res, next) => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return res.status(401).json({ error: "Нэвтэрч орно уу." });
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      const user = await store.getUserById(payload.sub);
      if (!user) return res.status(401).json({ error: "Бүртгэл олдсонгүй. Дахин нэвтэрнэ үү." });
      req.user = user;
      return next();
    } catch (error) {
      if (error.name === "TokenExpiredError" || error.name === "JsonWebTokenError") {
        return res.status(401).json({ error: "Нэвтрэх хугацаа дууссан байна. Дахин нэвтэрнэ үү." });
      }
      return next(error);
    }
  };

  const adminOnly = (req, res, next) => {
    if (req.user?.role !== "admin") return res.status(403).json({ error: "Энэ үйлдлийг админ хийх боломжтой." });
    return next();
  };

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Хэт олон оролдлого хийлээ. Түр хүлээгээд дахин оролдоно уу." }
  });
  const resetRequestLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Хэт олон хүсэлт илгээлээ. Түр хүлээгээд дахин оролдоно уу." }
  });
  const resetPasswordLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Хэт олон оролдлого хийлээ. Түр хүлээгээд дахин оролдоно уу." }
  });

  app.get("/api/health", (_req, res) => res.json({ ok: true, database: store.mysql ? "mysql" : "local" }));
  app.get("/api/settings", async (_req, res, next) => {
    try {
      res.json({ heroImage: (await store.getSetting("hero_image")) || DEFAULT_HERO_IMAGE });
    } catch (error) {
      next(error);
    }
  });
  app.get("/api/categories", async (_req, res, next) => {
    try {
      const products = await store.listProducts();
      res.json([...new Set(products.map((product) => product.category))]);
    } catch (error) {
      next(error);
    }
  });
  app.get("/api/products", async (req, res, next) => {
    try {
      let products = await store.listProducts();
      const search = String(req.query.search || "").trim().toLocaleLowerCase("mn");
      const category = String(req.query.category || "").trim();
      const sort = String(req.query.sort || "");
      if (category && category !== "Бүгд") products = products.filter((item) => item.category === category);
      if (search) products = products.filter((item) =>
        `${item.name} ${item.category} ${item.description}`.toLocaleLowerCase("mn").includes(search)
      );
      if (sort === "price-asc") products.sort((a, b) => a.price - b.price);
      if (sort === "price-desc") products.sort((a, b) => b.price - a.price);
      res.json(products);
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/auth/register", authLimiter, async (req, res, next) => {
    try {
      const name = String(req.body.name || "").trim();
      const email = String(req.body.email || "").trim().toLowerCase();
      const password = String(req.body.password || "");
      if (name.length < 2 || name.length > 100) return res.status(400).json({ error: "Нэрээ 2–100 тэмдэгтээр оруулна уу." });
      if (!emailPattern.test(email) || email.length > 190) return res.status(400).json({ error: "Зөв имэйл хаяг оруулна уу." });
      if (password.length < 8 || password.length > 72) return res.status(400).json({ error: "Нууц үг 8–72 тэмдэгт байна." });
      if (await store.getUserByEmail(email)) return res.status(409).json({ error: "Энэ имэйлээр бүртгэл үүссэн байна." });
      const passwordHash = await bcrypt.hash(password, 12);
      const user = await store.createUser({ name, email, passwordHash });
      return res.status(201).json(issueToken(user));
    } catch (error) {
      if (error.code === "DUPLICATE_EMAIL" || error.code === "ER_DUP_ENTRY") {
        return res.status(409).json({ error: "Энэ имэйлээр бүртгэл үүссэн байна." });
      }
      return next(error);
    }
  });
  app.post("/api/auth/login", authLimiter, async (req, res, next) => {
    try {
      const email = String(req.body.email || "").trim().toLowerCase();
      const user = await store.getUserByEmail(email);
      if (!user || !(await bcrypt.compare(String(req.body.password || ""), user.passwordHash || user.password_hash))) {
        return res.status(401).json({ error: "Имэйл эсвэл нууц үг буруу байна." });
      }
      return res.json(issueToken(user));
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/auth/forgot-password", resetRequestLimiter, async (req, res, next) => {
    try {
      const email = String(req.body.email || "").trim().toLowerCase();
      if (!emailPattern.test(email) || email.length > 190) {
        return res.status(400).json({ error: "Зөв имэйл хаяг оруулна уу." });
      }

      const user = await store.getUserByEmail(email);
      if (!user) return res.json({ message: "Хэрэв энэ имэйл бүртгэлтэй бол нууц үг сэргээх зааврыг илгээлээ." });
      if (!mailer.isConfigured() && process.env.NODE_ENV === "production") {
        return res.status(503).json({ error: "Нууц үг сэргээх имэйл одоогоор тохируулагдаагүй байна." });
      }

      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      const expiresAt = Date.now() + 30 * 60 * 1000;
      const appBaseUrl = process.env.APP_BASE_URL || `http://localhost:${PORT}`;
      const resetUrl = new URL("/", appBaseUrl);
      resetUrl.hash = `reset=${token}`;
      await store.createPasswordReset(user.id, tokenHash, expiresAt);

      if (mailer.isConfigured()) {
        try {
          await mailer.sendPasswordReset({ email: user.email, resetUrl: resetUrl.toString() });
        } catch (error) {
          await store.revokePasswordReset(tokenHash);
          console.error("Password reset email delivery failed:", error.message);
          return res.status(502).json({ error: "Сэргээх имэйл илгээж чадсангүй. Тохиргоогоо шалгаад дахин оролдоно уу." });
        }
      }

      const response = { message: "Хэрэв энэ имэйл бүртгэлтэй бол нууц үг сэргээх зааврыг илгээлээ." };
      if (!mailer.isConfigured()) response.resetUrl = resetUrl.toString();
      return res.json(response);
    } catch (error) {
      return next(error);
    }
  });
  app.post("/api/auth/reset-password", resetPasswordLimiter, async (req, res, next) => {
    try {
      const token = String(req.body.token || "");
      const password = String(req.body.password || "");
      if (!/^[a-f0-9]{64}$/i.test(token)) {
        return res.status(400).json({ error: "Нууц үг сэргээх холбоос буруу эсвэл хугацаа нь дууссан байна." });
      }
      if (password.length < 8 || password.length > 72) {
        return res.status(400).json({ error: "Нууц үг 8–72 тэмдэгт байна." });
      }
      const tokenHash = createHash("sha256").update(token).digest("hex");
      const passwordHash = await bcrypt.hash(password, 12);
      if (!(await store.resetPassword(tokenHash, passwordHash))) {
        return res.status(400).json({ error: "Нууц үг сэргээх холбоос буруу эсвэл хугацаа нь дууссан байна." });
      }
      return res.json({ message: "Нууц үг шинэчлэгдлээ. Шинэ нууц үгээрээ нэвтэрнэ үү." });
    } catch (error) {
      return next(error);
    }
  });
  app.get("/api/auth/me", authenticate, (req, res) => res.json({ user: req.user }));
  app.get("/api/cart/:cartId", async (req, res, next) => {
    try {
      if (!UUID_PATTERN.test(req.params.cartId)) return res.status(400).json({ error: "Сагсны дугаар буруу байна." });
      return res.json({ items: await store.getCart(req.params.cartId) });
    } catch (error) {
      return next(error);
    }
  });
  app.put("/api/cart/:cartId", async (req, res, next) => {
    try {
      if (!UUID_PATTERN.test(req.params.cartId)) return res.status(400).json({ error: "Сагсны дугаар буруу байна." });
      const { items } = req.body;
      if (!Array.isArray(items) || items.length > 50) {
        return res.status(400).json({ error: "Сагсны мэдээлэл буруу байна." });
      }
      const lineIds = new Set();
      const cleanItems = [];
      for (const item of items) {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          return res.status(400).json({ error: "Сагсны барааны мэдээлэл буруу байна." });
        }
        const id = String(item.id || "");
        const productId = String(item.productId || "");
        const quantity = Number(item.quantity);
        const product = await store.getProduct(productId);
        if (!UUID_PATTERN.test(id) || lineIds.has(id) || !productId || productId.length > 64 ||
            !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99 || !product) {
          return res.status(400).json({ error: "Сагсны барааны мэдээлэл буруу байна." });
        }
        lineIds.add(id);
        if (isClothingProduct(product)) {
          if (!VALID_SIZES.has(item.size)) return res.status(400).json({ error: "Хувцасны хэмжээг S, M, L, XL сонгоно уу." });
          cleanItems.push({ id, productId, quantity, size: item.size });
        } else {
          if (item.size != null && item.size !== "") {
            return res.status(400).json({ error: "Хувцас биш бараанд хэмжээ сонгохгүй." });
          }
          cleanItems.push({ id, productId, quantity });
        }
      }
      return res.json({ items: await store.saveCart(req.params.cartId, cleanItems) });
    } catch (error) {
      return next(error);
    }
  });
  app.delete("/api/cart/:cartId/items/:lineId", async (req, res, next) => {
    try {
      if (!UUID_PATTERN.test(req.params.cartId) || !UUID_PATTERN.test(req.params.lineId)) {
        return res.status(400).json({ error: "Сагсны мэдээлэл буруу байна." });
      }
      if (!(await store.removeCartItem(req.params.cartId, req.params.lineId))) {
        return res.status(404).json({ error: "Сагсны бараа олдсонгүй." });
      }
      return res.status(204).end();
    } catch (error) {
      return next(error);
    }
  });
  app.get("/api/orders", authenticate, async (req, res, next) => {
    try {
      res.json(await store.listOrders(req.user.role === "admin" ? null : req.user.id));
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/orders", authenticate, async (req, res, next) => {
    try {
      const { items, shipping } = req.body;
      if (!Array.isArray(items) || items.length < 1 || items.length > 50) {
        return res.status(400).json({ error: "Сагсанд захиалах бараа нэмнэ үү." });
      }
      if (!shipping || String(shipping.name || "").trim().length < 2 ||
          String(shipping.phone || "").trim().length < 6 ||
          String(shipping.address || "").trim().length < 5) {
        return res.status(400).json({ error: "Хүргэлтийн мэдээллээ бүрэн бөглөнө үү." });
      }
      const cleanItems = [];
      for (const item of items) {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          return res.status(400).json({ error: "Сагсны барааны мэдээлэл буруу байна." });
        }
        const productId = String(item.productId || "");
        const quantity = Number(item.quantity);
        if (!productId || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99) {
          return res.status(400).json({ error: "Сагсны барааны мэдээлэл буруу байна." });
        }
        const product = await store.getProduct(productId);
        const size = item.size == null ? "" : String(item.size);
        if (isClothingProduct(product) ? !VALID_SIZES.has(size) : size !== "") {
          return res.status(400).json({
            error: isClothingProduct(product)
              ? "Хувцасны хэмжээг S, M, L, XL сонгоно уу."
              : "Хувцас биш бараанд хэмжээ сонгохгүй."
          });
        }
        const existing = cleanItems.find((line) => line.productId === productId && (line.size || "") === size);
        if (existing) existing.quantity += quantity;
        else cleanItems.push({ productId, quantity, ...(size ? { size } : {}) });
      }
      if (cleanItems.some((item) => item.quantity > 99)) {
        return res.status(400).json({ error: "Нэг бараанаас 99-өөс олон захиалах боломжгүй." });
      }
      const order = await store.createOrder(req.user.id, cleanItems, {
        name: String(shipping.name).trim().slice(0, 100),
        phone: String(shipping.phone).trim().slice(0, 30),
        address: String(shipping.address).trim().slice(0, 300)
      });
      return res.status(201).json(order);
    } catch (error) {
      if (error.status === 409) return res.status(409).json({ error: error.message });
      return next(error);
    }
  });

  app.get("/api/admin/stats", authenticate, adminOnly, async (_req, res, next) => {
    try {
      const [products, orders] = await Promise.all([store.listProducts(), store.listOrders()]);
      res.json({
        products: products.length,
        orders: orders.length,
        revenue: orders.filter((order) => order.status !== "Цуцалсан").reduce((sum, order) => sum + Number(order.total), 0),
        lowStock: products.filter((product) => Number(product.stock) < 5).length
      });
    } catch (error) {
      next(error);
    }
  });
  app.put("/api/admin/settings/hero-image", authenticate, adminOnly, async (req, res, next) => {
    try {
      const heroImage = String(req.body.heroImage || "").trim();
      if (!heroImage || !isAllowedImageUrl(heroImage)) {
        return res.status(400).json({ error: "Нүүрний зургийн /images/... зам эсвэл http://, https:// холбоос оруулна уу." });
      }
      await store.setSetting("hero_image", heroImage);
      return res.json({ heroImage });
    } catch (error) {
      return next(error);
    }
  });
  app.post("/api/admin/products", authenticate, adminOnly, async (req, res, next) => {
    try {
      const product = validateProduct(req.body);
      if (product.error) return res.status(400).json({ error: product.error });
      res.status(201).json(await store.createProduct(product));
    } catch (error) {
      next(error);
    }
  });
  app.put("/api/admin/products/:id", authenticate, adminOnly, async (req, res, next) => {
    try {
      const product = validateProduct(req.body);
      if (product.error) return res.status(400).json({ error: product.error });
      const updated = await store.updateProduct(req.params.id, product);
      if (!updated) return res.status(404).json({ error: "Бараа олдсонгүй." });
      res.json(updated);
    } catch (error) {
      next(error);
    }
  });
  app.delete("/api/admin/products/:id", authenticate, adminOnly, async (req, res, next) => {
    try {
      if (!(await store.deleteProduct(req.params.id))) return res.status(404).json({ error: "Бараа олдсонгүй." });
      res.status(204).end();
    } catch (error) {
      if (error.code === "PRODUCT_HAS_ORDERS") return res.status(409).json({ error: error.message });
      next(error);
    }
  });
  app.patch("/api/admin/orders/:id", authenticate, adminOnly, async (req, res, next) => {
    try {
      const status = String(req.body.status || "");
      if (!ORDER_STATUSES.includes(status)) return res.status(400).json({ error: "Захиалгын төлөв буруу байна." });
      if (!(await store.updateOrderStatus(req.params.id, status))) return res.status(404).json({ error: "Захиалга олдсонгүй." });
      res.json({ ok: true });
    } catch (error) {
      if (error.status === 409) return res.status(409).json({ error: error.message });
      next(error);
    }
  });

  app.get("/products.html", (_req, res) => res.redirect("/#shop"));
  app.get("/cart.html", (_req, res) => res.redirect("/?open=cart"));
  app.get("/login.html", (_req, res) => res.redirect("/?auth=login"));
  app.get("/register.html", (_req, res) => res.redirect("/?auth=register"));
  app.use(express.static(path.resolve(__dirname, "../frontend"), { extensions: ["html"] }));
  app.use((error, _req, res, _next) => {
    console.error(error);
    if (res.headersSent) return;
    res.status(500).json({ error: "Серверийн алдаа гарлаа. Дахин оролдоно уу." });
  });
  return app;
}

function issueToken(user) {
  const payload = { sub: user.id, role: user.role };
  return {
    token: jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" }),
    user: { id: user.id, name: user.name, email: user.email, role: user.role }
  };
}

function validateProduct(input) {
  const name = String(input.name || "").trim();
  const category = String(input.category || "").trim();
  const description = String(input.description || "").trim();
  const imageUrl = String(input.imageUrl || "").trim();
  const price = Number(input.price);
  const stock = Number(input.stock);
  const badge = String(input.badge || "").trim().slice(0, 40);
  if (name.length < 2 || name.length > 140) return { error: "Барааны нэрээ 2–140 тэмдэгтээр оруулна уу." };
  if (category.length < 2 || category.length > 60) return { error: "Ангиллаа 2–60 тэмдэгтээр оруулна уу." };
  if (description.length > 2000) return { error: "Тайлбар 2000 тэмдэгтээс урт байж болохгүй." };
  if (!Number.isFinite(price) || price <= 0 || price > 1000000000) return { error: "Барааны үнийг зөв оруулна уу." };
  if (!Number.isSafeInteger(stock) || stock < 0 || stock > 1000000) return { error: "Үлдэгдлийг зөв оруулна уу." };
  if (imageUrl && !isAllowedImageUrl(imageUrl)) {
    return { error: "Зургийн хаяг /images/... зам эсвэл http://, https:// холбоос байна." };
  }
  return { name, category, description, price, imageUrl, badge, stock, featured: Boolean(input.featured) };
}

function isAllowedImageUrl(value) {
  if (/^https?:\/\//i.test(value)) {
    try {
      return ["http:", "https:"].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\") || /[\u0000-\u001f]/.test(value)) {
    return false;
  }
  try {
    const rawPath = value.split(/[?#]/, 1)[0];
    const pathname = decodeURIComponent(rawPath);
    return !pathname.split("/").some((segment) => segment === "." || segment === "..");
  } catch {
    return false;
  }
}

async function main() {
  if (process.env.NODE_ENV === "production" && JWT_SECRET === "local-development-secret-change-before-deploying") {
    throw new Error("Production орчинд JWT_SECRET-ийг заавал өөрчилнө үү.");
  }
  if (process.env.NODE_ENV === "production" &&
      (!mailer.isConfigured() || !process.env.APP_BASE_URL || !process.env.APP_BASE_URL.startsWith("https://"))) {
    throw new Error("Production орчинд SMTP_HOST, SMTP_USER, SMTP_PASSWORD болон APP_BASE_URL тохируулна уу.");
  }
  const store = new Store();
  await store.init();
  const app = createApp(store);
  const server = app.listen(PORT, () => {
    console.log(`Trendy дэлгүүр ажиллаж байна: http://localhost:${PORT}`);
    console.log(`Өгөгдлийн сан: ${store.mysql ? "MySQL" : "локал JSON"}`);
  });
  const shutdown = () => server.close(async () => {
    await store.close();
    process.exit(0);
  });
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

if (require.main === module) {
  main().catch((error) => {
    console.error("Сервер асаахад алдаа гарлаа:", error);
    process.exitCode = 1;
  });
}

module.exports = { createApp };
