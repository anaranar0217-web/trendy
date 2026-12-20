const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const DATA_FILE = process.env.TRENDY_DATA_FILE || path.join(__dirname, "data", "store.json");
const DEFAULT_HERO_IMAGE = "/images/trendy-hero-art.jpg";

const starterProductDetails = [
  {
    name: "Black Denim Jacket",
    category: "Гадуур хувцас",
    description: "Цэвэр хар деним, металл товч, шулуун эсгүүртэй өдөр тутмын шинэ хүрэм.",
    price: 289000,
    imageUrl: "/images/trendy-black-jacket.jpg",
    badge: "ШИНЭ",
    stock: 10,
    featured: true
  },
  {
    name: "Wide-Leg Black Jeans",
    category: "Өмд",
    description: "Өргөн шулуун эсгүүртэй хар жинс — өдөр бүрийн минимал хослол.",
    price: 179000,
    imageUrl: "/images/trendy-black-jeans.jpg",
    badge: "ШИНЭ",
    stock: 14,
    featured: true
  },
  {
    name: "Classic Black Loafers",
    category: "Гутал",
    description: "Гялгар хар өнгө, сонгодог хэлбэртэй шинэ лофер.",
    price: 249000,
    imageUrl: "/images/trendy-black-loafers.jpg",
    badge: "ШИНЭ",
    stock: 8,
    featured: true
  },
  {
    name: "Black Buckle Belt",
    category: "Аксессуар",
    description: "Мөнгөлөг тэврэлттэй хар бүс. Жижиг деталь, цэвэрхэн төрх.",
    price: 139000,
    imageUrl: "/images/trendy-black-belt.jpg",
    badge: "ШИНЭ",
    stock: 12,
    featured: true
  },
  {
    name: "Black Frame Sunglasses",
    category: "Аксессуар",
    description: "Хар хүрээ, цэвэр хэлбэртэй өдөр тутмын нарны шил.",
    price: 119000,
    imageUrl: "/images/trendy-black-sunglasses.jpg",
    badge: "ШИНЭ",
    stock: 10,
    featured: true
  },
  {
    name: "Black Dial Wristwatch",
    category: "Аксессуар",
    description: "Хар нүүртэй, мөнгөлөг металл оосортой минимал бугуйн цаг.",
    price: 189000,
    imageUrl: "/images/trendy-black-watch.jpg",
    badge: "ШИНЭ",
    stock: 8,
    featured: false
  },
  {
    name: "Silver Chain Necklace",
    category: "Аксессуар",
    description: "Мөнгөлөг гинжин зүүлт. Хар хувцастай зохицох энгийн деталь.",
    price: 99000,
    imageUrl: "/images/trendy-black-chain.jpg",
    badge: "ШИНЭ",
    stock: 12,
    featured: false
  },
  {
    name: "Monochrome Denim Set",
    category: "Гадуур хувцас",
    description: "Хар деним хүрэм, өргөн жинсний бэлэн хослолын санаа.",
    price: 399000,
    imageUrl: "/images/trendy-monochrome-outfit.jpg",
    badge: "ШИНЭ",
    stock: 6,
    featured: false
  }
];

const starterProducts = starterProductDetails.map((product) => ({ id: randomUUID(), ...product }));

const previousStarterProducts = [
  ["Black Raw Denim Jacket", "/images/archive-denim-jacket.jpg", 0],
  ["The Sunday Blazer", "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=900&q=85", 0],
  ["Wide-Leg Archive Denim", "/images/archive-wide-leg-denim.jpg", 1],
  ["Weekend Denim", "https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=900&q=85", 1],
  ["Polished Archive Loafers", "/images/archive-loafers.jpg", 2],
  ["City Walk Loafer", "https://images.unsplash.com/photo-1543163521-1bf539c55dd2?auto=format&fit=crop&w=900&q=85", 2],
  ["Chrome Chain Belt", "/images/archive-chain-belt.jpg", 3],
  ["90s Rectangle Shades", "/images/archive-sunglasses.jpg", 4],
  ["Vintage Heavyweight Tee", "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85", 5],
  ["Washed Leather Jacket", "https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=900&q=85", 0],
  ["Archive Knit Sweater", "https://images.unsplash.com/photo-1576566588028-4147f3842f27?auto=format&fit=crop&w=900&q=85", 7],
  ["Everyday Knit", "https://images.unsplash.com/photo-1576566588028-4147f3842f27?auto=format&fit=crop&w=900&q=85", 7],
  ["Soft Structure Bag", "https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=900&q=85", 3],
  ["Sunday Shirt", "https://images.unsplash.com/photo-1598033129183-c4f50c736f10?auto=format&fit=crop&w=900&q=85", 4],
  ["Warm Days Jacket", "https://images.unsplash.com/photo-1539533018447-63fcce2678e3?auto=format&fit=crop&w=900&q=85", 0],
  ["Little Everyday Tote", "https://images.unsplash.com/photo-1590874103328-eac38a683ce7?auto=format&fit=crop&w=900&q=85", 3]
].map(([name, imageUrl, replacementIndex]) => ({
  name,
  imageUrl,
  replacement: starterProductDetails[replacementIndex]
}));

class Store {
  constructor() {
    this.mysql = Boolean(process.env.DB_HOST);
    this.mysqlSchema = null;
    this.pool = null;
    this.queue = Promise.resolve();
  }

  async init() {
    if (this.mysql) {
      const mysql = require("mysql2/promise");
      this.pool = mysql.createPool({
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT || 3306),
        user: process.env.DB_USER || "root",
        password: process.env.DB_PASSWORD || "",
        database: process.env.DB_NAME || "trendy_db",
        charset: "utf8mb4",
        waitForConnections: true,
        connectionLimit: 10,
        decimalNumbers: true
      });
      const [schemaRows] = await this.pool.query(
        "SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()"
      );
      const tableColumns = new Map();
      for (const row of schemaRows) {
        if (!tableColumns.has(row.tableName)) tableColumns.set(row.tableName, new Set());
        tableColumns.get(row.tableName).add(row.columnName);
      }
      const relationalColumns = {
        categories: ["id", "name"],
        users: ["id", "name", "email", "password", "role"],
        products: ["id", "category_id", "name", "price", "stock", "image_url", "description"],
        orders: ["id", "user_id", "total_price", "status"],
        order_items: ["id", "order_id", "product_id", "quantity", "price"]
      };
      const isRelationalSchema = Object.entries(relationalColumns).every(([table, required]) =>
        required.every((column) => tableColumns.get(table)?.has(column))
      );
      if (isRelationalSchema) {
        this.mysqlSchema = "relational";
        await this.initRelationalSchema(tableColumns);
        return;
      }

      const requiredColumns = {
        users: ["id", "name", "email", "password_hash", "role"],
        products: ["id", "name", "category", "description", "price", "image_url", "badge", "stock", "featured"],
        orders: ["id", "user_id", "items", "shipping", "total", "status"]
      };
      for (const [table, required] of Object.entries(requiredColumns)) {
        const existing = tableColumns.get(table) || new Set();
        if (existing.size && required.some((column) => !existing.has(column))) {
          await this.pool.end();
          this.pool = null;
          throw new Error(
            `The configured MySQL database has an incompatible ${table} table. ` +
            "The existing relational Trendy schema is supported when it includes categories and order_items. " +
            "Keep the database unchanged and check backend/README.md for the supported schemas."
          );
        }
      }
      await this.pool.query(`CREATE TABLE IF NOT EXISTS users (
        id CHAR(36) PRIMARY KEY, name VARCHAR(100) NOT NULL,
        email VARCHAR(190) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL,
        role ENUM('customer','admin') NOT NULL DEFAULT 'customer',
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`);
      await this.pool.query(`CREATE TABLE IF NOT EXISTS products (
        id CHAR(36) PRIMARY KEY, name VARCHAR(140) NOT NULL, category VARCHAR(60) NOT NULL,
        description TEXT NOT NULL, price DECIMAL(12,2) NOT NULL, image_url TEXT NOT NULL,
        badge VARCHAR(40) NULL, stock INT NOT NULL DEFAULT 0, featured BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`);
      await this.pool.query(`CREATE TABLE IF NOT EXISTS orders (
        id CHAR(36) PRIMARY KEY, user_id CHAR(36) NOT NULL, items JSON NOT NULL,
        shipping JSON NOT NULL, total DECIMAL(12,2) NOT NULL,
        status ENUM('Шинэ','Бэлтгэж байна','Хүргэлтэд гарсан','Хүргэгдсэн','Цуцалсан')
          NOT NULL DEFAULT 'Шинэ',
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(id)
      )`);
      await this.pool.query(`CREATE TABLE IF NOT EXISTS password_resets (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id CHAR(36) NOT NULL,
        token_hash CHAR(64) NOT NULL UNIQUE,
        expires_at BIGINT UNSIGNED NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_password_resets_user_id (user_id),
        CONSTRAINT fk_password_resets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`);
      await this.pool.query(`CREATE TABLE IF NOT EXISTS site_settings (
        setting_key VARCHAR(64) PRIMARY KEY,
        setting_value TEXT NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )`);
      await this.initCartStorage();
      await this.migratePasswordResetExpiry();
      this.mysqlSchema = "standard";
      await this.refreshLegacyStarterProducts();
      const [rows] = await this.pool.query("SELECT COUNT(*) AS count FROM products");
      if (Number(rows[0].count) === 0) {
        for (const product of starterProducts) await this.createProduct(product);
      }
      return;
    }

    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
    try {
      await fs.access(DATA_FILE);
    } catch {
      await this.writeState({ users: [], products: starterProducts, orders: [], carts: [] });
    }
    await this.refreshLegacyStarterProducts();
  }

  async initRelationalSchema(tableColumns) {
    const addColumn = async (table, name, definition) => {
      if (!tableColumns.get(table)?.has(name)) {
        await this.pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${name}\` ${definition}`);
        tableColumns.get(table).add(name);
      }
    };

    await addColumn("products", "badge", "VARCHAR(40) NULL");
    await addColumn("products", "featured", "BOOLEAN NOT NULL DEFAULT FALSE");
    await addColumn("order_items", "size", "VARCHAR(2) NULL");
    await addColumn("orders", "shipping", "TEXT NULL");
    await addColumn("orders", "store_status", "VARCHAR(32) NULL");
    await this.pool.query(
      `UPDATE orders SET store_status = CASE LOWER(COALESCE(status, ''))
         WHEN 'processing' THEN 'Бэлтгэж байна'
         WHEN 'completed' THEN 'Хүргэгдсэн'
         WHEN 'cancelled' THEN 'Цуцалсан'
         ELSE 'Шинэ'
       END WHERE store_status IS NULL`
    );
    await this.pool.query("ALTER TABLE orders MODIFY store_status VARCHAR(32) NOT NULL DEFAULT 'Шинэ'");
    await this.pool.query("ALTER TABLE users MODIFY email VARCHAR(190) NOT NULL");
    await this.pool.query("ALTER TABLE products MODIFY image_url TEXT NULL");
    await this.pool.query(`CREATE TABLE IF NOT EXISTS password_resets (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT(11) NOT NULL,
      token_hash CHAR(64) NOT NULL UNIQUE,
      expires_at BIGINT UNSIGNED NOT NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_password_resets_user_id (user_id),
      CONSTRAINT fk_password_resets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await this.pool.query(`CREATE TABLE IF NOT EXISTS site_settings (
      setting_key VARCHAR(64) PRIMARY KEY,
      setting_value TEXT NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await this.migratePasswordResetExpiry();
    await this.initCartStorage();
    const [rows] = await this.pool.query("SELECT COUNT(*) AS count FROM products");
    if (Number(rows[0].count) === 0) {
      for (const product of starterProductDetails) await this.createProduct(product);
    }
  }

  relationalImageFor(product) {
    if (product.imageUrl) return product.imageUrl;
    const name = `${product.name} ${product.category}`.toLocaleLowerCase("mn");
    if (/жинс|jean|өмд/.test(name)) return "/images/trendy-black-jeans.jpg";
    if (/гутал|пүүз|sneaker|loafer/.test(name)) return "/images/trendy-black-loafers.jpg";
    if (/бүс|belt/.test(name)) return "/images/trendy-black-belt.jpg";
    if (/нүдний шил|нарны шил|sunglass/.test(name)) return "/images/trendy-black-sunglasses.jpg";
    if (/хүрэм|пальто|jacket|coat/.test(name)) return "/images/trendy-black-jacket.jpg";
    return "/images/trendy-monochrome-outfit.jpg";
  }

  async relationalCategoryId(name, connection = this.pool) {
    const [rows] = await connection.execute("SELECT id FROM categories WHERE name=? ORDER BY id LIMIT 1", [name]);
    if (rows.length) return rows[0].id;
    const [result] = await connection.execute("INSERT INTO categories (name,description) VALUES (?,?)", [name, "Trendy барааны ангилал"]);
    return result.insertId;
  }

  async migratePasswordResetExpiry() {
    const [columns] = await this.pool.query(
      "SELECT DATA_TYPE AS dataType FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='password_resets' AND COLUMN_NAME='expires_at'"
    );
    if (columns[0]?.dataType === "bigint") return;
    await this.pool.query("ALTER TABLE password_resets MODIFY expires_at BIGINT UNSIGNED NOT NULL");
    await this.pool.query(
      `UPDATE password_resets
       SET expires_at=COALESCE(
         UNIX_TIMESTAMP(STR_TO_DATE(CAST(expires_at AS CHAR),'%Y%m%d%H%i%s'))*1000,
         0
       )
       WHERE expires_at BETWEEN 20000101000000 AND 99991231235959`
    );
    await this.pool.query("DELETE FROM password_resets WHERE expires_at=0 OR expires_at<?", [Date.now()]);
  }

  async initCartStorage() {
    await this.pool.query(`CREATE TABLE IF NOT EXISTS carts (
      id CHAR(36) PRIMARY KEY,
      items JSON NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )`);
  }

  async refreshLegacyStarterProducts() {
    if (this.mysql) {
      for (const legacy of legacyStarterProducts) {
        const { replacement } = legacy;
        await this.pool.execute(
          "UPDATE products SET name=?,category=?,description=?,image_url=?,badge=?,featured=? WHERE name=? AND image_url=?",
          [
            replacement.name, replacement.category, replacement.description, replacement.imageUrl,
            replacement.badge, replacement.featured, legacy.name, legacy.imageUrl
          ]
        );
      }
      return;
    }

    await this.mutate((state) => {
      for (const legacy of previousStarterProducts) {
        const { replacement } = legacy;
        const product = state.products.find((item) => item.name === legacy.name && item.imageUrl === legacy.imageUrl);
        if (product) Object.assign(product, replacement, { id: product.id, price: product.price, stock: product.stock });
      }
    });
  }

  async readState() {
    return JSON.parse(await fs.readFile(DATA_FILE, "utf8"));
  }

  async writeState(state) {
    const temporaryFile = `${DATA_FILE}.tmp`;
    await fs.writeFile(temporaryFile, JSON.stringify(state, null, 2), "utf8");
    await fs.rename(temporaryFile, DATA_FILE);
  }

  async snapshot() {
    await this.queue;
    return this.readState();
  }

  async getSetting(key) {
    if (this.mysql) {
      const [rows] = await this.pool.execute(
        "SELECT setting_value AS value FROM site_settings WHERE setting_key=?",
        [key]
      );
      return rows[0]?.value ?? null;
    }
    const state = await this.snapshot();
    return state.settings?.[key] ?? null;
  }

  async setSetting(key, value) {
    if (this.mysql) {
      await this.pool.execute(
        `INSERT INTO site_settings (setting_key,setting_value) VALUES (?,?)
         ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)`,
        [key, value]
      );
      return value;
    }
    return this.mutate((state) => {
      state.settings ||= {};
      state.settings[key] = value;
      return value;
    });
  }

  mutate(change) {
    const operation = this.queue.then(async () => {
      const state = await this.readState();
      const result = await change(state);
      await this.writeState(state);
      return result;
    });
    this.queue = operation.catch(() => {});
    return operation;
  }

  async getCart(id) {
    if (this.mysql) {
      const [rows] = await this.pool.execute("SELECT items FROM carts WHERE id=?", [id]);
      if (!rows.length) return [];
      return typeof rows[0].items === "string" ? JSON.parse(rows[0].items) : rows[0].items;
    }
    const state = await this.snapshot();
    return state.carts?.find((cart) => cart.id === id)?.items || [];
  }

  async saveCart(id, items) {
    if (this.mysql) {
      await this.pool.execute(
        `INSERT INTO carts (id,items) VALUES (?,?)
         ON DUPLICATE KEY UPDATE items=VALUES(items)`,
        [id, JSON.stringify(items)]
      );
      return items;
    }
    return this.mutate((state) => {
      state.carts ||= [];
      const cart = state.carts.find((item) => item.id === id);
      if (cart) cart.items = items;
      else state.carts.push({ id, items });
      return items;
    });
  }

  async removeCartItem(id, lineId) {
    if (this.mysql) {
      const connection = await this.pool.getConnection();
      try {
        await connection.beginTransaction();
        const [rows] = await connection.execute("SELECT items FROM carts WHERE id=? FOR UPDATE", [id]);
        if (!rows.length) {
          await connection.rollback();
          return false;
        }
        const items = typeof rows[0].items === "string" ? JSON.parse(rows[0].items) : rows[0].items;
        const updatedItems = items.filter((item) => item.id !== lineId);
        if (updatedItems.length === items.length) {
          await connection.rollback();
          return false;
        }
        await connection.execute("UPDATE carts SET items=? WHERE id=?", [JSON.stringify(updatedItems), id]);
        await connection.commit();
        return true;
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    }
    return this.mutate((state) => {
      const cart = state.carts?.find((item) => item.id === id);
      if (!cart) return false;
      const items = cart.items.filter((item) => item.id !== lineId);
      if (items.length === cart.items.length) return false;
      cart.items = items;
      return true;
    });
  }

  async listProducts() {
    if (this.mysql) {
      if (this.mysqlSchema === "relational") {
        const [rows] = await this.pool.query(
          `SELECT p.id,p.name,c.name AS category,COALESCE(p.description,'') AS description,
                  p.price,p.image_url AS imageUrl,p.badge,p.stock,p.featured,p.created_at AS createdAt
           FROM products p LEFT JOIN categories c ON c.id=p.category_id
           ORDER BY p.created_at DESC,p.id DESC`
        );
        return rows.map((product) => ({
          ...product,
          id: String(product.id),
          imageUrl: this.relationalImageFor(product),
          featured: Boolean(product.featured)
        }));
      }
      const [rows] = await this.pool.query(
        "SELECT id, name, category, description, price, image_url AS imageUrl, badge, stock, featured FROM products ORDER BY created_at DESC"
      );
      return rows;
    }
    return (await this.snapshot()).products;
  }

  async getProduct(id) {
    if (this.mysql) {
      if (this.mysqlSchema === "relational") {
        const [rows] = await this.pool.execute(
          `SELECT p.id,p.name,c.name AS category,COALESCE(p.description,'') AS description,
                  p.price,p.image_url AS imageUrl,p.badge,p.stock,p.featured,p.created_at AS createdAt
           FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE p.id=?`,
          [id]
        );
        const product = rows[0];
        return product ? {
          ...product,
          id: String(product.id),
          imageUrl: this.relationalImageFor(product),
          featured: Boolean(product.featured)
        } : null;
      }
      const [rows] = await this.pool.execute(
        "SELECT id, name, category, description, price, image_url AS imageUrl, badge, stock, featured FROM products WHERE id = ?",
        [id]
      );
      return rows[0] ? { ...rows[0], id: String(rows[0].id) } : null;
    }
    return (await this.snapshot()).products.find((product) => product.id === id) || null;
  }

  async createProduct(product) {
    if (this.mysql) {
      if (this.mysqlSchema === "relational") {
        const categoryId = await this.relationalCategoryId(product.category);
        const [result] = await this.pool.execute(
          "INSERT INTO products (category_id,name,price,stock,image_url,description,badge,featured) VALUES (?,?,?,?,?,?,?,?)",
          [categoryId, product.name, product.price, product.stock, product.imageUrl || null, product.description, product.badge || null, product.featured]
        );
        return { id: String(result.insertId), ...product };
      }
      const saved = { id: randomUUID(), ...product };
      await this.pool.execute(
        "INSERT INTO products (id,name,category,description,price,image_url,badge,stock,featured) VALUES (?,?,?,?,?,?,?,?,?)",
        [saved.id, saved.name, saved.category, saved.description, saved.price, saved.imageUrl, saved.badge, saved.stock, saved.featured]
      );
      return saved;
    }
    const saved = { id: randomUUID(), ...product };
    return this.mutate((state) => {
      state.products.push(saved);
      return saved;
    });
  }

  async updateProduct(id, product) {
    if (this.mysql) {
      if (this.mysqlSchema === "relational") {
        const categoryId = await this.relationalCategoryId(product.category);
        const [result] = await this.pool.execute(
          "UPDATE products SET category_id=?,name=?,price=?,stock=?,image_url=?,description=?,badge=?,featured=? WHERE id=?",
          [categoryId, product.name, product.price, product.stock, product.imageUrl || null, product.description, product.badge || null, product.featured, id]
        );
        return result.affectedRows ? { id: String(id), ...product } : null;
      }
      const [result] = await this.pool.execute(
        "UPDATE products SET name=?,category=?,description=?,price=?,image_url=?,badge=?,stock=?,featured=? WHERE id=?",
        [product.name, product.category, product.description, product.price, product.imageUrl, product.badge, product.stock, product.featured, id]
      );
      return result.affectedRows ? { id, ...product } : null;
    }
    return this.mutate((state) => {
      const index = state.products.findIndex((item) => item.id === id);
      if (index < 0) return null;
      state.products[index] = { ...state.products[index], ...product };
      return state.products[index];
    });
  }

  async deleteProduct(id) {
    if (this.mysql) {
      if (this.mysqlSchema === "relational") {
        const [orders] = await this.pool.execute("SELECT id FROM order_items WHERE product_id=? LIMIT 1", [id]);
        if (orders.length) {
          const error = new Error("Энэ бараатай холбоотой захиалгын түүх байгаа тул барааг устгах боломжгүй.");
          error.code = "PRODUCT_HAS_ORDERS";
          throw error;
        }
      }
      const [result] = await this.pool.execute("DELETE FROM products WHERE id=?", [id]);
      return result.affectedRows > 0;
    }
    return this.mutate((state) => {
      const length = state.products.length;
      state.products = state.products.filter((item) => item.id !== id);
      return state.products.length !== length;
    });
  }

  async getUserByEmail(email) {
    if (this.mysql) {
      if (this.mysqlSchema === "relational") {
        const [rows] = await this.pool.execute(
          `SELECT id,name,email,password AS passwordHash,
                  CASE WHEN role='admin' THEN 'admin' ELSE 'customer' END AS role,
                  created_at AS createdAt
           FROM users WHERE email=?`,
          [email]
        );
        return rows[0] ? { ...rows[0], id: String(rows[0].id) } : null;
      }
      const [rows] = await this.pool.execute("SELECT * FROM users WHERE email=?", [email]);
      return rows[0] || null;
    }
    return (await this.snapshot()).users.find((user) => user.email === email) || null;
  }

  async getUserById(id) {
    if (this.mysql) {
      if (this.mysqlSchema === "relational") {
        const [rows] = await this.pool.execute(
          `SELECT id,name,email,
                  CASE WHEN role='admin' THEN 'admin' ELSE 'customer' END AS role,
                  created_at AS createdAt
           FROM users WHERE id=?`,
          [id]
        );
        return rows[0] ? { ...rows[0], id: String(rows[0].id) } : null;
      }
      const [rows] = await this.pool.execute(
        "SELECT id,name,email,role,created_at AS createdAt FROM users WHERE id=?", [id]
      );
      return rows[0] || null;
    }
    const user = (await this.snapshot()).users.find((item) => item.id === id);
    return user ? { id: user.id, name: user.name, email: user.email, role: user.role, createdAt: user.createdAt } : null;
  }

  async createUser(user) {
    if (this.mysql) {
      if (this.mysqlSchema === "relational") {
        const [result] = await this.pool.execute(
          "INSERT INTO users (name,email,password,role) VALUES (?,?,?,?)",
          [user.name, user.email, user.passwordHash, user.role === "admin" ? "admin" : "user"]
        );
        return { id: String(result.insertId), role: user.role || "customer", createdAt: new Date().toISOString(), ...user };
      }
      const saved = { id: randomUUID(), role: "customer", createdAt: new Date().toISOString(), ...user };
      await this.pool.execute(
        "INSERT INTO users (id,name,email,password_hash,role) VALUES (?,?,?,?,?)",
        [saved.id, saved.name, saved.email, saved.passwordHash, saved.role]
      );
      return saved;
    }
    const saved = { id: randomUUID(), role: "customer", createdAt: new Date().toISOString(), ...user };
    return this.mutate((state) => {
      if (state.users.some((item) => item.email === saved.email)) {
        const error = new Error("Энэ имэйлээр бүртгэл үүссэн байна.");
        error.code = "DUPLICATE_EMAIL";
        throw error;
      }
      state.users.push(saved);
      return saved;
    });
  }

  async createPasswordReset(userId, tokenHash, expiresAt) {
    if (this.mysql) {
      const connection = await this.pool.getConnection();
      try {
        await connection.beginTransaction();
        await connection.execute("DELETE FROM password_resets WHERE user_id=?", [userId]);
        const [result] = await connection.execute(
          "INSERT INTO password_resets (user_id,token_hash,expires_at) VALUES (?,?,?)",
          [userId, tokenHash, expiresAt]
        );
        await connection.commit();
        return String(result.insertId);
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    }
    return this.mutate((state) => {
      state.passwordResets ||= [];
      state.passwordResets = state.passwordResets.filter((reset) => reset.userId !== userId);
      state.passwordResets.push({ id: randomUUID(), userId, tokenHash, expiresAt });
    });
  }

  async revokePasswordReset(tokenHash) {
    if (this.mysql) {
      await this.pool.execute("DELETE FROM password_resets WHERE token_hash=?", [tokenHash]);
      return;
    }
    await this.mutate((state) => {
      state.passwordResets ||= [];
      state.passwordResets = state.passwordResets.filter((reset) => reset.tokenHash !== tokenHash);
    });
  }

  async resetPassword(tokenHash, passwordHash, now = Date.now()) {
    if (this.mysql) {
      const connection = await this.pool.getConnection();
      try {
        await connection.beginTransaction();
        const [rows] = await connection.execute(
          "SELECT user_id AS userId FROM password_resets WHERE token_hash=? AND expires_at>? FOR UPDATE",
          [tokenHash, now]
        );
        if (!rows.length) {
          await connection.rollback();
          return false;
        }
        const userId = rows[0].userId;
        const passwordColumn = this.mysqlSchema === "relational" ? "password" : "password_hash";
        await connection.execute(`UPDATE users SET \`${passwordColumn}\`=? WHERE id=?`, [passwordHash, userId]);
        await connection.execute("DELETE FROM password_resets WHERE user_id=?", [userId]);
        await connection.commit();
        return true;
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    }
    return this.mutate((state) => {
      state.passwordResets ||= [];
      const reset = state.passwordResets.find((item) => item.tokenHash === tokenHash && item.expiresAt > now);
      if (!reset) return false;
      const user = state.users.find((item) => String(item.id) === String(reset.userId));
      if (!user) return false;
      user.passwordHash = passwordHash;
      state.passwordResets = state.passwordResets.filter((item) => String(item.userId) !== String(reset.userId));
      return true;
    });
  }

  async createOrder(userId, requestedItems, shipping) {
    if (this.mysql) {
      if (this.mysqlSchema === "relational") {
        const connection = await this.pool.getConnection();
        try {
          await connection.beginTransaction();
          const orderItems = [];
          for (const requested of requestedItems) {
            const [rows] = await connection.execute(
              "SELECT id,name,price,image_url AS imageUrl,stock FROM products WHERE id=? FOR UPDATE",
              [requested.productId]
            );
            const product = rows[0];
            if (!product || Number(product.stock) < requested.quantity) {
              const error = new Error(`${product?.name || "Бараа"}-ны үлдэгдэл хүрэлцэхгүй байна.`);
              error.status = 409;
              throw error;
            }
            await connection.execute("UPDATE products SET stock=stock-? WHERE id=?", [requested.quantity, product.id]);
            orderItems.push({
              productId: String(product.id),
              name: product.name,
              price: Number(product.price),
              imageUrl: this.relationalImageFor(product),
              quantity: requested.quantity,
              ...(requested.size ? { size: requested.size } : {})
            });
          }
          const total = orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
          const [result] = await connection.execute(
            "INSERT INTO orders (user_id,total_price,status,shipping,store_status) VALUES (?,?,'pending',?,'Шинэ')",
            [userId, total, JSON.stringify(shipping)]
          );
          for (const item of orderItems) {
            await connection.execute(
              "INSERT INTO order_items (order_id,product_id,quantity,price,size) VALUES (?,?,?,?,?)",
              [result.insertId, item.productId, item.quantity, item.price, item.size || null]
            );
          }
          await connection.commit();
          return {
            id: String(result.insertId),
            userId: String(userId),
            items: orderItems,
            shipping,
            total,
            status: "Шинэ",
            createdAt: new Date().toISOString()
          };
        } catch (error) {
          await connection.rollback();
          throw error;
        } finally {
          connection.release();
        }
      }
      const connection = await this.pool.getConnection();
      try {
        await connection.beginTransaction();
        const orderItems = [];
        for (const requested of requestedItems) {
          const [rows] = await connection.execute(
            "SELECT id,name,price,image_url AS imageUrl,stock FROM products WHERE id=? FOR UPDATE",
            [requested.productId]
          );
          const product = rows[0];
          if (!product || Number(product.stock) < requested.quantity) {
            const error = new Error(`${product?.name || "Бараа"}-ны үлдэгдэл хүрэлцэхгүй байна.`);
            error.status = 409;
            throw error;
          }
          await connection.execute("UPDATE products SET stock=stock-? WHERE id=?", [requested.quantity, product.id]);
          orderItems.push({
            productId: product.id,
            name: product.name,
            price: Number(product.price),
            imageUrl: product.imageUrl,
            quantity: requested.quantity,
            ...(requested.size ? { size: requested.size } : {})
          });
        }
        const total = orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
        const id = randomUUID();
        await connection.execute(
          "INSERT INTO orders (id,user_id,items,shipping,total) VALUES (?,?,?,?,?)",
          [id, userId, JSON.stringify(orderItems), JSON.stringify(shipping), total]
        );
        await connection.commit();
        return { id, userId, items: orderItems, shipping, total, status: "Шинэ", createdAt: new Date().toISOString() };
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    }
    return this.mutate((state) => {
      const orderItems = requestedItems.map((requested) => {
        const product = state.products.find((item) => item.id === requested.productId);
        if (!product || product.stock < requested.quantity) {
          const error = new Error(`${product?.name || "Бараа"}-ны үлдэгдэл хүрэлцэхгүй байна.`);
          error.status = 409;
          throw error;
        }
        product.stock -= requested.quantity;
        return {
          productId: product.id,
          name: product.name,
          price: product.price,
          imageUrl: product.imageUrl,
          quantity: requested.quantity,
          ...(requested.size ? { size: requested.size } : {})
        };
      });
      const order = {
        id: randomUUID(), userId, items: orderItems, shipping,
        total: orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0),
        status: "Шинэ", createdAt: new Date().toISOString()
      };
      state.orders.unshift(order);
      return order;
    });
  }

  async listOrders(userId) {
    if (this.mysql) {
      if (this.mysqlSchema === "relational") {
        const [rows] = await this.pool.execute(
          `SELECT o.id,o.user_id AS userId,o.total_price AS total,o.status AS legacyStatus,
                  o.store_status AS status,o.shipping,o.created_at AS createdAt,
                  u.name AS customerName,u.email AS customerEmail
           FROM orders o JOIN users u ON u.id=o.user_id
           ${userId ? "WHERE o.user_id=?" : ""}
           ORDER BY o.created_at DESC,o.id DESC`,
          userId ? [userId] : []
        );
        if (!rows.length) return [];
        const orderIds = rows.map((row) => row.id);
        const [items] = await this.pool.query(
          `SELECT oi.order_id AS orderId,oi.product_id AS productId,oi.quantity,oi.price,oi.size,
                  p.name,p.image_url AS imageUrl
           FROM order_items oi LEFT JOIN products p ON p.id=oi.product_id
           WHERE oi.order_id IN (?) ORDER BY oi.id`,
          [orderIds]
        );
        const itemsByOrder = new Map();
        for (const item of items) {
          if (!itemsByOrder.has(item.orderId)) itemsByOrder.set(item.orderId, []);
          itemsByOrder.get(item.orderId).push({
            productId: String(item.productId),
            name: item.name || "Бараа",
            price: Number(item.price),
            imageUrl: this.relationalImageFor({ name: item.name || "", category: "", imageUrl: item.imageUrl }),
            quantity: Number(item.quantity),
            ...(item.size ? { size: item.size } : {})
          });
        }
        return rows.map((row) => {
          let shipping = row.shipping;
          if (typeof shipping === "string") {
            try {
              shipping = JSON.parse(shipping);
            } catch (error) {
              throw new Error(`Захиалга #${row.id}-ийн хүргэлтийн мэдээллийг уншиж чадсангүй.`, { cause: error });
            }
          }
          return {
            id: String(row.id),
            userId: String(row.userId),
            items: itemsByOrder.get(row.id) || [],
            shipping: shipping || { name: "", phone: "", address: "" },
            total: Number(row.total),
            status: row.status || this.relationalStatusFor(row.legacyStatus),
            createdAt: row.createdAt,
            customerName: row.customerName,
            customerEmail: row.customerEmail
          };
        });
      }
      const [rows] = await this.pool.execute(
        `SELECT o.id,o.user_id AS userId,o.items,o.shipping,o.total,o.status,o.created_at AS createdAt,
                u.name AS customerName,u.email AS customerEmail
         FROM orders o JOIN users u ON u.id=o.user_id
         ${userId ? "WHERE o.user_id=?" : ""}
         ORDER BY o.created_at DESC`,
        userId ? [userId] : []
      );
      return rows.map((row) => ({
        ...row,
        items: typeof row.items === "string" ? JSON.parse(row.items) : row.items,
        shipping: typeof row.shipping === "string" ? JSON.parse(row.shipping) : row.shipping
      }));
    }
    const state = await this.snapshot();
    const users = new Map(state.users.map((user) => [user.id, user]));
    return state.orders
      .filter((order) => !userId || order.userId === userId)
      .map((order) => {
        const user = users.get(order.userId);
        return { ...order, customerName: user?.name || "", customerEmail: user?.email || "" };
      });
  }

  async updateOrderStatus(id, status) {
    if (this.mysql) {
      if (this.mysqlSchema === "relational") {
        const connection = await this.pool.getConnection();
        try {
          await connection.beginTransaction();
          const [rows] = await connection.execute(
            "SELECT status,store_status FROM orders WHERE id=? FOR UPDATE",
            [id]
          );
          if (!rows.length) {
            await connection.rollback();
            return false;
          }
          const currentStatus = rows[0].store_status || this.relationalStatusFor(rows[0].status);
          const wasCancelled = currentStatus === "Цуцалсан";
          const willCancel = status === "Цуцалсан";
          if (wasCancelled !== willCancel) {
            const [items] = await connection.execute(
              "SELECT product_id AS productId,quantity FROM order_items WHERE order_id=?",
              [id]
            );
            for (const item of items) {
              const [products] = await connection.execute(
                "SELECT stock FROM products WHERE id=? FOR UPDATE",
                [item.productId]
              );
              if (!products.length || (!willCancel && Number(products[0].stock) < item.quantity)) {
                const error = new Error("Цуцалсан захиалгыг сэргээхэд барааны үлдэгдэл хүрэлцэхгүй байна.");
                error.status = 409;
                throw error;
              }
              await connection.execute(
                "UPDATE products SET stock=stock+? WHERE id=?",
                [willCancel ? item.quantity : -item.quantity, item.productId]
              );
            }
          }
          await connection.execute(
            "UPDATE orders SET status=?,store_status=? WHERE id=?",
            [this.relationalLegacyStatusFor(status), status, id]
          );
          await connection.commit();
          return true;
        } catch (error) {
          await connection.rollback();
          throw error;
        } finally {
          connection.release();
        }
      }
      const connection = await this.pool.getConnection();
      try {
        await connection.beginTransaction();
        const [rows] = await connection.execute("SELECT items,status FROM orders WHERE id=? FOR UPDATE", [id]);
        if (!rows.length) {
          await connection.rollback();
          return false;
        }
        const items = typeof rows[0].items === "string" ? JSON.parse(rows[0].items) : rows[0].items;
        const wasCancelled = rows[0].status === "Цуцалсан";
        const willCancel = status === "Цуцалсан";
        if (wasCancelled !== willCancel) {
          for (const item of items) {
            const [products] = await connection.execute("SELECT stock FROM products WHERE id=? FOR UPDATE", [item.productId]);
            if (!products.length || (!willCancel && Number(products[0].stock) < item.quantity)) {
              const error = new Error("Цуцалсан захиалгыг сэргээхэд барааны үлдэгдэл хүрэлцэхгүй байна.");
              error.status = 409;
              throw error;
            }
            await connection.execute("UPDATE products SET stock=stock+? WHERE id=?", [willCancel ? item.quantity : -item.quantity, item.productId]);
          }
        }
        await connection.execute("UPDATE orders SET status=? WHERE id=?", [status, id]);
        await connection.commit();
        return true;
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    }
    return this.mutate((state) => {
      const order = state.orders.find((item) => item.id === id);
      if (!order) return false;
      const wasCancelled = order.status === "Цуцалсан";
      const willCancel = status === "Цуцалсан";
      if (wasCancelled !== willCancel) {
        const products = order.items.map((item) => ({
          item,
          product: state.products.find((product) => product.id === item.productId)
        }));
        if (!willCancel && products.some(({ item, product }) => !product || product.stock < item.quantity)) {
          const error = new Error("Цуцалсан захиалгыг сэргээхэд барааны үлдэгдэл хүрэлцэхгүй байна.");
          error.status = 409;
          throw error;
        }
        for (const { item, product } of products) {
          if (product) product.stock += willCancel ? item.quantity : -item.quantity;
        }
      }
      order.status = status;
      return true;
    });
  }

  async close() {
    if (this.pool) await this.pool.end();
  }

  relationalStatusFor(status) {
    return ({
      processing: "Бэлтгэж байна",
      completed: "Хүргэгдсэн",
      cancelled: "Цуцалсан"
    })[String(status || "").toLowerCase()] || "Шинэ";
  }

  relationalLegacyStatusFor(status) {
    return ({
      "Бэлтгэж байна": "processing",
      "Хүргэлтэд гарсан": "processing",
      "Хүргэгдсэн": "completed",
      "Цуцалсан": "cancelled"
    })[status] || "pending";
  }
}

module.exports = { Store, DEFAULT_HERO_IMAGE };
