"use strict";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const API_BASE_URL = /^(localhost|127\.0\.0\.1):5500$/.test(window.location.host)
  ? "http://localhost:3000"
  : "";
const money = (amount) => `${new Intl.NumberFormat("mn-MN", { maximumFractionDigits: 0 }).format(Number(amount) || 0)}₮`;
const clothingCategories = new Set(["Гадуур хувцас", "Өмд"]);
const clothingSizes = ["S", "M", "L", "XL"];
const requiresClothingSize = (product) => clothingCategories.has(product.category);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);
const cartKey = (productId, size) => size ? `${productId}::${size}` : productId;
function parseCartKey(key) {
  const separator = key.lastIndexOf("::");
  return separator < 0
    ? { productId: key, size: null }
    : { productId: key.slice(0, separator), size: key.slice(separator + 2) };
}
function orderItemLabel(item) {
  return `${escapeHtml(item.name)}${item.size ? ` · ${escapeHtml(item.size)}` : ""} × ${Number(item.quantity)}`;
}
const imageFallback = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 500'%3E%3Crect width='400' height='500' fill='%23171719'/%3E%3Cpath d='M140 230h120v180H140z' fill='%235b5b60'/%3E%3C/svg%3E";

const state = {
  products: [],
  categories: [],
  heroImage: "",
  adminProductCategory: "",
  adminProductSearch: "",
  adminProducts: [],
  category: "Бүгд",
  search: "",
  sort: "featured",
  cart: readCart(),
  user: readSession(),
  token: localStorage.getItem("trendy-token"),
  passwordResetToken: null,
  authMode: "login",
  pendingCheckout: false,
  toastTimer: null
};

function readCart() {
  try {
    const stored = JSON.parse(localStorage.getItem("trendy-cart") || "{}");
    return stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
  } catch {
    return {};
  }
}

function readSession() {
  try {
    return JSON.parse(localStorage.getItem("trendy-user") || "null");
  } catch {
    return null;
  }
}

function saveCart() {
  localStorage.setItem("trendy-cart", JSON.stringify(state.cart));
  renderCartCount();
}

function normalizeCart() {
  const normalized = {};
  const quantitiesByProduct = new Map();
  for (const [key, rawQuantity] of Object.entries(state.cart)) {
    const { productId, size: storedSize } = parseCartKey(key);
    const product = state.products.find((item) => item.id === productId);
    const quantity = Math.floor(Number(rawQuantity));
    if (!product || !Number.isSafeInteger(quantity) || quantity < 1) continue;

    const size = requiresClothingSize(product) && clothingSizes.includes(storedSize) ? storedSize : null;
    const used = quantitiesByProduct.get(productId) || 0;
    const accepted = Math.min(quantity, Math.max(0, Number(product.stock) - used));
    if (!accepted) continue;

    const normalizedKey = cartKey(productId, size);
    normalized[normalizedKey] = (normalized[normalizedKey] || 0) + accepted;
    quantitiesByProduct.set(productId, used + accepted);
  }
  state.cart = normalized;
}

function saveSession(session) {
  state.user = session?.user || null;
  state.token = session?.token || null;
  if (state.user && state.token) {
    localStorage.setItem("trendy-token", state.token);
    localStorage.setItem("trendy-user", JSON.stringify(state.user));
  } else {
    localStorage.removeItem("trendy-token");
    localStorage.removeItem("trendy-user");
  }
  updateAccountButton();
}

async function api(url, options = {}) {
  const headers = { ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const response = await fetch(`${API_BASE_URL}${url}`, { ...options, headers });
  if (response.status === 204) return null;
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && state.token && !url.includes("/auth/login")) {
      saveSession(null);
    }
    throw new Error(result.error || "Алдаа гарлаа. Дахин оролдоно уу.");
  }
  return result;
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
}

async function loadStore() {
  try {
    const [products, categories, settings] = await Promise.all([
      api("/api/products"), api("/api/categories"), api("/api/settings")
    ]);
    state.products = products;
    state.categories = categories;
    state.heroImage = settings.heroImage;
    delete $("#hero-image").dataset.fallback;
    $("#hero-image").src = resolveImageUrl(state.heroImage);
    const visibleCategories = ["Бүгд", ...categories];
    if (!visibleCategories.includes(state.category)) state.category = "Бүгд";
    renderFilters();
    renderProducts();
    renderCart();
    if (state.user?.role === "admin" && !$("#admin-section").hidden) await loadAdmin();
  } catch (error) {
    showToast(error.message);
    $("#product-grid").innerHTML = "";
    $("#empty-products").hidden = false;
    $("#empty-products").textContent = "Дэлгүүртэй холбогдож чадсангүй. Серверээ асаагаад дахин ачаална уу.";
  }
}

function renderFilters() {
  $("#category-filters").innerHTML = ["Бүгд", ...state.categories].map((category) =>
    `<button class="filter-chip${category === state.category ? " active" : ""}" data-filter-category="${escapeHtml(category)}" aria-pressed="${category === state.category}">${escapeHtml(category)}</button>`
  ).join("");
}

function populateCategorySelect(select, selectedCategory = "") {
  const categories = [...new Set([...state.categories, selectedCategory].filter(Boolean))];
  select.innerHTML = `<option value="">Ангилал сонгох</option>${categories.map((category) =>
    `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`
  ).join("")}`;
  select.value = selectedCategory;
}

function populateBadgeSelect(select, selectedBadge = "") {
  const badges = ["", "ШИНЭ", "ЭРЭЛТТЭЙ", "ХЯМДРАЛ"];
  if (selectedBadge && !badges.includes(selectedBadge)) badges.push(selectedBadge);
  select.innerHTML = badges.map((badge) =>
    `<option value="${escapeHtml(badge)}">${escapeHtml(badge || "Шошгогүй")}</option>`
  ).join("");
  select.value = selectedBadge;
}

function resolveImageUrl(imageUrl) {
  const value = String(imageUrl || "").trim();
  return API_BASE_URL && value.startsWith("/") ? `${API_BASE_URL}${value}` : value;
}

function updateHeroImagePreview() {
  const image = $("#hero-image-preview");
  const value = $("#hero-image-url").value.trim();
  if (value) image.src = resolveImageUrl(value);
  else image.removeAttribute("src");
}

function visibleProducts() {
  let items = [...state.products];
  if (state.category !== "Бүгд") items = items.filter((product) => product.category === state.category);
  const search = state.search.toLocaleLowerCase("mn");
  if (search) items = items.filter((product) =>
    `${product.name} ${product.category} ${product.description}`.toLocaleLowerCase("mn").includes(search)
  );
  if (state.sort === "price-asc") items.sort((a, b) => a.price - b.price);
  else if (state.sort === "price-desc") items.sort((a, b) => b.price - a.price);
  else items.sort((a, b) => Number(b.featured) - Number(a.featured));
  return items;
}

function renderProducts() {
  const items = visibleProducts();
  $("#empty-products").hidden = items.length > 0;
  const grid = $("#product-grid");
  grid.innerHTML = items.map((product) => `
    <article class="product-card">
      <div class="product-image-wrap">
        <img class="product-image" src="${escapeHtml(resolveImageUrl(product.imageUrl))}" alt="${escapeHtml(product.name)}" loading="lazy">
        ${product.badge ? `<span class="product-badge">${escapeHtml(product.badge)}</span>` : ""}
        <button class="add-to-cart" data-add-product="${escapeHtml(product.id)}" ${Number(product.stock) < 1 ? "disabled" : ""}>
          ${Number(product.stock) < 1 ? "Дууссан" : "Сагсанд нэмэх ＋"}
        </button>
      </div>
      <div class="product-meta">
        <div><p class="product-category">${escapeHtml(product.category)}</p><h3 class="product-name">${escapeHtml(product.name)}</h3><p class="product-stock">${Number(product.stock) < 1 ? "Түр дууссан" : "Бэлэн байгаа"}</p></div>
        <p class="product-price">${money(product.price)}</p>
      </div>
      ${requiresClothingSize(product) ? `
        <label class="product-size-control">Хэмжээ
          <select data-product-size="${escapeHtml(product.id)}" aria-label="${escapeHtml(product.name)} хувцасны хэмжээ">
            <option value="">Сонгох</option>
            ${clothingSizes.map((size) => `<option value="${size}">${size}</option>`).join("")}
          </select>
        </label>` : ""}
    </article>`).join("");
  const scrollBehavior = grid.style.scrollBehavior;
  grid.style.scrollBehavior = "auto";
  grid.scrollLeft = 0;
  grid.style.scrollBehavior = scrollBehavior;
  updateProductCarouselControls();
}

function updateProductCarouselControls() {
  const grid = $("#product-grid");
  const controls = $(".carousel-controls");
  const previous = $("#products-previous");
  const next = $("#products-next");
  const maxScroll = Math.max(0, grid.scrollWidth - grid.clientWidth);
  const overflows = maxScroll > 1;
  const pageStep = Math.max(1, grid.clientWidth);
  const totalPages = overflows ? Math.ceil(maxScroll / pageStep) + 1 : 1;
  const currentPage = Math.min(totalPages, Math.round(grid.scrollLeft / pageStep) + 1);
  $("#products-page-indicator").textContent = `${currentPage} / ${totalPages}`;
  controls.hidden = !overflows;
  previous.disabled = !overflows || grid.scrollLeft <= 1;
  next.disabled = !overflows || grid.scrollLeft >= maxScroll - 1;
}

function renderCartCount() {
  const count = Object.values(state.cart).reduce((sum, quantity) => sum + Number(quantity || 0), 0);
  $("#cart-count").textContent = String(count);
  $("#cart-count").setAttribute("aria-label", `${count} бараа`);
  $("#cart-title-count").textContent = count ? `(${count})` : "";
}

function cartLines() {
  return Object.entries(state.cart)
    .map(([key, quantity]) => {
      const { productId, size } = parseCartKey(key);
      const product = state.products.find((item) => item.id === productId);
      return product && Number(quantity) > 0 ? { key, product, size, quantity: Number(quantity) } : null;
    })
    .filter((line) => line && line.quantity > 0);
}

function cartQuantity(productId) {
  return cartLines()
    .filter((line) => line.product.id === productId)
    .reduce((sum, line) => sum + line.quantity, 0);
}

function renderCart() {
  normalizeCart();
  saveCart();
  const lines = cartLines();
  const root = $("#cart-content");
  if (!lines.length) {
    root.innerHTML = `<div class="cart-empty"><span>♡</span><p>Таны сагс одоогоор хоосон байна.</p><button class="button button-outline" data-close="cart-modal">Загвар үзэх</button></div>`;
    return;
  }
  const total = lines.reduce((sum, line) => sum + Number(line.product.price) * line.quantity, 0);
  root.innerHTML = `
    <div class="cart-list">${lines.map(({ key, product, size, quantity }) => `
      <article class="cart-item">
        <img src="${escapeHtml(resolveImageUrl(product.imageUrl))}" alt="${escapeHtml(product.name)}">
        <div><h3>${escapeHtml(product.name)}</h3><small>${escapeHtml(product.category)}</small>
          ${requiresClothingSize(product) && size ? `<small class="cart-item-size">Хэмжээ: ${escapeHtml(size)}</small>` : ""}
          ${requiresClothingSize(product) && !size ? `
            <label class="cart-size-control">Хэмжээ сонгох
              <select data-cart-size="${escapeHtml(product.id)}" aria-label="${escapeHtml(product.name)} хувцасны хэмжээ сонгох">
                <option value="">Сонгох</option>
                ${clothingSizes.map((option) => `<option value="${option}">${option}</option>`).join("")}
              </select>
            </label>` : ""}
          <div class="quantity-control">
            <button type="button" aria-label="Хасах" data-cart-change="${escapeHtml(key)}" data-quantity="-1">−</button>
            <span>${quantity}</span>
            <button type="button" aria-label="Нэмэх" data-cart-change="${escapeHtml(key)}" data-quantity="1" ${cartQuantity(product.id) >= Number(product.stock) ? "disabled" : ""}>+</button>
          </div>
        </div>
        <strong class="cart-item-price">${money(product.price * quantity)}</strong>
      </article>`).join("")}</div>
    <div class="cart-summary"><span>Нийт дүн</span><strong>${money(total)}</strong></div>
    <p class="cart-help">${total >= 200000 ? "Таны захиалгад үнэгүй хүргэлт үйлчилнэ." : "Нийслэлд 200,000₮-өөс дээш захиалгад хүргэлт үнэгүй."}</p>
    ${state.user ? `
      <form class="checkout-form" id="checkout-form">
        <h3>Хүргэлтийн мэдээлэл</h3>
        <label>Хүлээн авагч<input name="name" required minlength="2" maxlength="100" value="${escapeHtml(state.user.name)}" autocomplete="name"></label>
        <label>Утасны дугаар<input name="phone" required minlength="6" maxlength="30" type="tel" autocomplete="tel" placeholder="9911 2233"></label>
        <label>Хүргэлтийн хаяг<textarea name="address" required minlength="5" maxlength="300" rows="2" autocomplete="street-address" placeholder="Дүүрэг, хороо, байр..."></textarea></label>
        <p class="form-message" id="checkout-message" role="alert"></p>
        <button class="button button-dark button-full" type="submit">Захиалга баталгаажуулах · ${money(total)}</button>
      </form>` : `
      <div class="cart-login-note">Захиалгаа баталгаажуулахын тулд бүртгэлдээ нэвтэрнэ үү.<br><br><button class="button button-dark button-full" id="checkout-login">Нэвтэрч үргэлжлүүлэх</button></div>`}`;
}

function addToCart(productId, size) {
  const product = state.products.find((item) => item.id === productId);
  if (!product || product.stock < 1) return;
  if (requiresClothingSize(product) && !clothingSizes.includes(size)) {
    showToast("Хувцсаа сагслахын өмнө хэмжээгээ сонгоно уу.");
    return;
  }
  const selectedSize = requiresClothingSize(product) ? size : null;
  const key = cartKey(productId, selectedSize);
  if (cartQuantity(productId) >= Number(product.stock)) {
    showToast("Энэ барааны үлдэгдэл хүрэлцэхгүй байна.");
    return;
  }
  state.cart[key] = Number(state.cart[key] || 0) + 1;
  saveCart();
  showToast(`${product.name}${selectedSize ? ` · ${selectedSize}` : ""} сагсанд нэмэгдлээ.`);
}

function openAuth(mode = "login") {
  setAuthMode(mode);
  $("#auth-message").textContent = "";
  $("#auth-modal").showModal();
}

function setAuthMode(mode) {
  state.authMode = mode;
  const registering = mode === "register";
  $("#auth-title").textContent = registering ? "Шинээр бүртгүүлэх." : "Тавтай морил.";
  $("#auth-intro").textContent = registering ? "Trendy-д нэгдэж дуртай загваруудаа хадгалаарай." : "Бүртгэлдээ нэвтэрч захиалгуудаа хараарай.";
  $("#name-field").hidden = !registering;
  $("#name-field input").required = registering;
  $("#forgot-password-button").hidden = registering;
  $("#auth-form [name=password]").autocomplete = registering ? "new-password" : "current-password";
  $("#auth-submit").textContent = registering ? "Бүртгэл үүсгэх" : "Нэвтрэх";
  $$(".auth-tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.authMode === mode));
}

function updateAccountButton() {
  const button = $(".account-button");
  button.title = state.user ? `Сайн байна уу, ${state.user.name}` : "Миний бүртгэл";
  button.setAttribute("aria-label", button.title);
  const adminSection = $("#admin-section");
  if (state.user?.role !== "admin") adminSection.hidden = true;
}

async function loadAccount() {
  $("#account-name").textContent = state.user.name;
  $("#account-email").textContent = state.user.email;
  $("#admin-link").hidden = state.user.role !== "admin";
  $("#account-orders").innerHTML = `<p class="modal-intro">Захиалгуудыг ачаалж байна...</p>`;
  $("#account-modal").showModal();
  try {
    const orders = await api("/api/orders");
    $("#account-orders").innerHTML = orders.length ? `<h3 class="admin-subheading">Захиалгын түүх</h3>${orders.map((order) => `
      <article class="account-order"><div class="account-order-top"><strong>№ ${escapeHtml(order.id.slice(0, 8).toUpperCase())}</strong><span>${escapeHtml(order.status)}</span><strong>${money(order.total)}</strong></div>
      <p>${order.items.map(orderItemLabel).join("<br>")}<br>${new Intl.DateTimeFormat("mn-MN", { dateStyle: "medium" }).format(new Date(order.createdAt))}</p></article>`).join("")}` : `<p class="modal-intro">Одоогоор захиалгын түүх алга байна.</p>`;
  } catch (error) {
    $("#account-orders").innerHTML = `<p class="form-message">${escapeHtml(error.message)}</p>`;
  }
}

async function loadAdmin() {
  const [stats, orders, products, settings] = await Promise.all([
    api("/api/admin/stats"), api("/api/orders"), api("/api/products"), api("/api/settings")
  ]);
  state.adminProducts = products;
  state.heroImage = settings.heroImage;
  $("#hero-image-url").value = settings.heroImage;
  $("#hero-image-preview").src = resolveImageUrl(settings.heroImage);
  $("#admin-stats").innerHTML = [
    ["Нийт бараа", stats.products],
    ["Захиалга", stats.orders],
    ["Борлуулалт", money(stats.revenue)],
    ["Үлдэгдэл багассан", stats.lowStock]
  ].map(([label, value]) => `<article class="stat-card"><small>${label}</small><strong>${value}</strong></article>`).join("");
  $("#admin-orders").innerHTML = orders.length ? orders.map((order) => `
    <tr><td>#${escapeHtml(order.id.slice(0, 8).toUpperCase())}<br>${new Intl.DateTimeFormat("mn-MN", { dateStyle: "medium" }).format(new Date(order.createdAt))}</td>
    <td>${escapeHtml(order.customerName || "Харилцагч")}<br>${escapeHtml(order.customerEmail || "")}<br>${escapeHtml(order.shipping.phone || "")}</td>
    <td>${order.items.map(orderItemLabel).join("<br>")}</td>
    <td>${money(order.total)}</td><td><select aria-label="Захиалгын төлөв" data-order-status="${escapeHtml(order.id)}">
      ${["Шинэ", "Бэлтгэж байна", "Хүргэлтэд гарсан", "Хүргэгдсэн", "Цуцалсан"].map((status) => `<option ${status === order.status ? "selected" : ""}>${status}</option>`).join("")}</select></td></tr>`).join("") : `<tr><td colspan="5">Одоогоор захиалга алга.</td></tr>`;
  renderAdminProducts(products);
}

function renderAdminProducts(products) {
  const categorySelect = $("#admin-product-category");
  const categories = [...new Set(products.map((product) => product.category).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "mn"));
  categorySelect.innerHTML = `<option value="">Бүх ангилал</option>${categories.map((category) =>
    `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`
  ).join("")}`;
  if (state.adminProductCategory && categories.includes(state.adminProductCategory)) {
    categorySelect.value = state.adminProductCategory;
  } else {
    state.adminProductCategory = "";
    categorySelect.value = "";
  }

  const query = state.adminProductSearch.toLocaleLowerCase("mn");
  const filtered = products.filter((product) =>
    (!state.adminProductCategory || product.category === state.adminProductCategory) &&
    (!query || `${product.name} ${product.category}`.toLocaleLowerCase("mn").includes(query))
  );
  $("#admin-products-count").textContent = `${filtered.length} бараа${filtered.length !== products.length ? ` / нийт ${products.length}` : ""}`;
  const grouped = new Map();
  for (const product of filtered) {
    const category = product.category || "Ангилалгүй";
    if (!grouped.has(category)) grouped.set(category, []);
    grouped.get(category).push(product);
  }

  const sortedGroups = [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b, "mn"));
  $("#admin-products").innerHTML = sortedGroups.length ? sortedGroups.map(([category, items]) => `
    <tr class="admin-product-group"><th colspan="4"><span>${escapeHtml(category)}</span><small>${items.length} бараа</small></th></tr>
    ${items.sort((a, b) => a.name.localeCompare(b.name, "mn")).map((product) => `
      <tr class="admin-product-row">
        <td><div class="admin-product-identity">
          <img src="${escapeHtml(resolveImageUrl(product.imageUrl))}" alt="" loading="lazy">
          <div><strong>${escapeHtml(product.name)}</strong>${product.badge ? `<small class="admin-product-badge">${escapeHtml(product.badge)}</small>` : ""}</div>
        </div></td>
        <td class="admin-product-price">${money(product.price)}</td>
        <td><span class="admin-stock${Number(product.stock) < 1 ? " out-of-stock" : Number(product.stock) < 5 ? " low-stock" : ""}">${Number(product.stock)} ш</span></td>
        <td><div class="admin-row-actions"><button class="admin-edit-button" data-edit-product="${escapeHtml(product.id)}">Засах</button><button class="admin-delete-button" data-delete-product="${escapeHtml(product.id)}">Устгах</button></div></td>
      </tr>`).join("")}`).join("") : `<tr><td colspan="4" class="admin-products-empty">Хайлтад тохирох бараа олдсонгүй.</td></tr>`;
}

function openProductForm(product = null) {
  const form = $("#product-form");
  form.reset();
  populateCategorySelect(form.elements.category, product?.category || "");
  populateBadgeSelect(form.elements.badge, product?.badge || "");
  form.elements.id.value = product?.id || "";
  form.elements.name.value = product?.name || "";
  form.elements.description.value = product?.description || "";
  form.elements.price.value = product?.price || "";
  form.elements.stock.value = product?.stock ?? 0;
  form.elements.imageUrl.value = product?.imageUrl || "";
  form.elements.badge.value = product?.badge || "";
  form.elements.featured.checked = Boolean(product?.featured);
  $("#product-modal-title").textContent = product ? "Бараа засах." : "Шинэ бараа.";
  $("#product-message").textContent = "";
  updateProductImagePreview();
  $("#product-modal").showModal();
}

function updateProductImagePreview() {
  const url = $("#product-form").elements.imageUrl.value.trim();
  const previewWrap = $("#product-image-preview-wrap");
  const preview = $("#product-image-preview");
  const message = $("#product-image-preview-message");
  preview.hidden = true;
  message.textContent = "";
  previewWrap.hidden = !url;
  if (url) {
    message.textContent = "Зургийг ачаалж байна…";
    preview.src = resolveImageUrl(url);
  } else {
    preview.removeAttribute("src");
  }
}

function addBulkProductRow() {
  const row = $("#bulk-product-row-template").content.firstElementChild.cloneNode(true);
  populateCategorySelect(row.querySelector('[name="category"]'));
  $("#bulk-product-rows").append(row);
  updateBulkProductRowLabels();
  row.querySelector('[name="name"]').focus();
}

function updateBulkProductRowLabels() {
  $$(".bulk-product-row").forEach((row, index) => {
    row.querySelector("legend").textContent = `Бараа ${index + 1}`;
    row.querySelector(".bulk-product-remove").hidden = $$(".bulk-product-row").length <= 1;
  });
}

function updateBulkProductPreview(row) {
  const url = row.querySelector('[name="imageUrl"]').value.trim();
  const previewWrap = row.querySelector(".bulk-product-preview");
  const preview = previewWrap.querySelector("img");
  const message = previewWrap.querySelector("small");
  preview.hidden = true;
  message.textContent = "";
  previewWrap.hidden = !url;
  if (url) {
    message.textContent = "Зургийг ачаалж байна…";
    preview.src = resolveImageUrl(url);
  } else {
    preview.removeAttribute("src");
  }
}

async function saveBulkProducts(form) {
  const rows = $$(".bulk-product-row", form);
  const filledRows = rows.filter((row) =>
    [...row.querySelectorAll("input")].some((input) => input.value.trim() && !["stock", "description"].includes(input.name))
  );
  const message = $("#bulk-product-message");
  if (!filledRows.length) {
    message.textContent = "Эхлээд барааны мэдээлэл оруулна уу.";
    return;
  }

  for (const row of filledRows) {
    const invalidInput = [...row.querySelectorAll("input, select")].find((input) => !input.checkValidity());
    if (invalidInput) {
      invalidInput.reportValidity();
      return;
    }
  }

  const submit = $("#save-bulk-products");
  const addRow = $("#add-bulk-product-row");
  submit.disabled = true;
  addRow.disabled = true;
  let saved = 0;
  try {
    for (const row of filledRows) {
      const body = Object.fromEntries([...row.querySelectorAll("input, select")].map((input) => [input.name, input.value.trim()]));
      body.badge = "";
      body.featured = false;
      try {
        await api("/api/admin/products", { method: "POST", body: JSON.stringify(body) });
        row.remove();
        saved += 1;
        updateBulkProductRowLabels();
        message.textContent = `${saved} бараа хадгалагдлаа${index + 1 < filledRows.length ? ` · ${filledRows.length - index - 1} бараа үлдсэн` : ""}.`;
      } catch (error) {
        message.textContent = `${saved ? `${saved} бараа хадгалагдсан. ` : ""}"${body.name}" барааг хадгалж чадсангүй: ${error.message} Үлдсэн мөрүүд хадгалагдаагүй.`;
        await loadStore();
        await loadAdmin().catch((loadError) => showToast(loadError.message));
        return;
      }
    }

    if (!$$("#bulk-product-rows .bulk-product-row").some((row) =>
      [...row.querySelectorAll("input")].some((input) => input.value.trim() && !["stock", "description"].includes(input.name))
    )) {
      $("#bulk-product-rows").innerHTML = "";
      addBulkProductRow();
      addBulkProductRow();
      addBulkProductRow();
    }
    await loadStore();
    await loadAdmin().catch((error) => showToast(error.message));
    showToast(`${saved} бараа амжилттай нэмэгдлээ.`);
  } finally {
    submit.disabled = false;
    addRow.disabled = false;
  }
}

document.addEventListener("click", async (event) => {
  const target = event.target.closest("button, a");
  if (!target) return;
  if (target.matches("[data-filter-category]")) {
    state.category = target.dataset.filterCategory;
    renderFilters();
    renderProducts();
  } else if (target.matches("[data-add-product]")) {
    const productCard = target.closest(".product-card");
    const sizeSelect = productCard.querySelector("[data-product-size]");
    if (sizeSelect && !sizeSelect.value) {
      sizeSelect.setAttribute("aria-invalid", "true");
      sizeSelect.focus();
    } else {
      sizeSelect?.removeAttribute("aria-invalid");
      addToCart(target.dataset.addProduct, sizeSelect?.value);
    }
  } else if (target.matches("[data-category]")) {
    state.category = target.dataset.category;
    renderFilters();
    renderProducts();
    $("#shop").scrollIntoView({ behavior: "smooth" });
  } else if (target.id === "products-previous" || target.id === "products-next") {
    const grid = $("#product-grid");
    grid.scrollBy({
      left: (target.id === "products-next" ? 1 : -1) * grid.clientWidth,
      behavior: "smooth"
    });
  } else if (target.matches("[data-close]")) {
    $(`#${target.dataset.close}`)?.close();
  } else if (target.id === "checkout-login") {
    $("#cart-modal").close();
    state.pendingCheckout = true;
    openAuth("login");
  } else if (target.id === "forgot-password-button") {
    const email = $("#auth-form [name=email]").value.trim();
    $("#forgot-password-form [name=email]").value = email;
    $("#forgot-password-message").textContent = "";
    $("#reset-link-container").hidden = true;
    $("#auth-modal").close();
    $("#forgot-password-modal").showModal();
  } else if (target.id === "back-to-login") {
    $("#forgot-password-modal").close();
    openAuth("login");
  } else if (target.id === "add-product-button") {
    openProductForm();
  } else if (target.id === "add-bulk-products-button") {
    if (!$(".bulk-product-row")) {
      addBulkProductRow();
      addBulkProductRow();
      addBulkProductRow();
    }
    $("#bulk-product-message").textContent = "";
    $("#bulk-product-modal").showModal();
  } else if (target.id === "add-bulk-product-row") {
    addBulkProductRow();
  } else if (target.matches(".bulk-product-remove")) {
    target.closest(".bulk-product-row").remove();
    updateBulkProductRowLabels();
  } else if (target.matches("[data-edit-product]")) {
    const product = state.products.find((item) => item.id === target.dataset.editProduct);
    if (product) openProductForm(product);
  } else if (target.matches("[data-delete-product]")) {
    if (!window.confirm("Энэ барааг дэлгүүрээс устгах уу?")) return;
    try {
      await api(`/api/admin/products/${encodeURIComponent(target.dataset.deleteProduct)}`, { method: "DELETE" });
      showToast("Бараа устгагдлаа.");
      await loadStore();
      await loadAdmin();
    } catch (error) {
      showToast(error.message);
    }
  } else if (target.matches("[data-cart-change]")) {
    const key = target.dataset.cartChange;
    const line = cartLines().find((item) => item.key === key);
    if (!line) return;
    const change = Number(target.dataset.quantity);
    if (change > 0 && cartQuantity(line.product.id) >= Number(line.product.stock)) {
      showToast("Энэ барааны үлдэгдэл хүрэлцэхгүй байна.");
      return;
    }
    state.cart[key] = Number(state.cart[key] || 0) + change;
    if (state.cart[key] < 1) delete state.cart[key];
    saveCart();
    renderCart();
  } else if (target.matches("[data-auth-mode]")) {
    setAuthMode(target.dataset.authMode);
  } else if (target.classList.contains("account-button")) {
    if (state.user) await loadAccount();
    else openAuth("login");
  } else if (target.classList.contains("cart-button")) {
    renderCart();
    $("#cart-modal").showModal();
  } else if (target.classList.contains("search-toggle")) {
    $("#shop").scrollIntoView({ behavior: "smooth" });
    setTimeout(() => $("#search-input").focus(), 350);
  } else if (target.id === "logout-button") {
    saveSession(null);
    $("#account-modal").close();
    showToast("Та системээс гарлаа.");
  } else if (target.id === "admin-link") {
    $("#account-modal").close();
    $("#admin-section").hidden = false;
    $("#admin-section").scrollIntoView({ behavior: "smooth" });
    try {
      await loadAdmin();
    } catch (error) {
      showToast(error.message);
    }
  }
});

document.addEventListener("submit", async (event) => {
  if (event.target.id === "auth-form") {
    event.preventDefault();
    const form = event.target;
    const message = $("#auth-message");
    message.textContent = "";
    const body = Object.fromEntries(new FormData(form));
    try {
      const session = await api(`/api/auth/${state.authMode}`, { method: "POST", body: JSON.stringify(body) });
      saveSession(session);
      $("#auth-modal").close();
      showToast(state.authMode === "register" ? "Бүртгэл амжилттай үүслээ." : `Тавтай морил, ${session.user.name}!`);
      form.reset();
      if (session.user.role === "admin" && !$("#admin-section").hidden) await loadAdmin();
      if (state.pendingCheckout) {
        state.pendingCheckout = false;
        renderCart();
        $("#cart-modal").showModal();
      }
    } catch (error) {
      message.textContent = error.message;
    }
  } else if (event.target.id === "forgot-password-form") {
    event.preventDefault();
    const form = event.target;
    const message = $("#forgot-password-message");
    const submit = $("#forgot-password-submit");
    message.textContent = "";
    $("#reset-link-container").hidden = true;
    submit.disabled = true;
    try {
      const result = await api("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: form.elements.email.value.trim() })
      });
      message.textContent = result.message;
      if (result.resetUrl) {
        $("#reset-link").href = result.resetUrl;
        $("#reset-link-container").hidden = false;
      }
    } catch (error) {
      message.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  } else if (event.target.id === "reset-password-form") {
    event.preventDefault();
    const form = event.target;
    const message = $("#reset-password-message");
    message.textContent = "";
    if (form.elements.password.value !== form.elements.confirmPassword.value) {
      message.textContent = "Оруулсан нууц үгнүүд таарахгүй байна.";
      return;
    }
    const submit = $("#reset-password-submit");
    submit.disabled = true;
    try {
      const result = await api("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({
          token: state.passwordResetToken,
          password: form.elements.password.value
        })
      });
      state.passwordResetToken = null;
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
      form.reset();
      $("#reset-password-modal").close();
      openAuth("login");
      $("#auth-message").textContent = result.message;
    } catch (error) {
      message.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  } else if (event.target.id === "checkout-form") {
    event.preventDefault();
    const form = event.target;
    const message = $("#checkout-message");
    message.textContent = "";
    const shipping = Object.fromEntries(new FormData(form));
    const lines = cartLines();
    if (lines.some(({ product, size }) => requiresClothingSize(product) && !size)) {
      message.textContent = "Хувцас бүрийн хэмжээг сонгоно уу.";
      return;
    }
    const items = lines.map(({ product, size, quantity }) => ({
      productId: product.id,
      ...(size ? { size } : {}),
      quantity
    }));
    try {
      const order = await api("/api/orders", { method: "POST", body: JSON.stringify({ items, shipping }) });
      state.cart = {};
      saveCart();
      renderCart();
      $("#cart-modal").close();
      showToast(`Захиалга #${order.id.slice(0, 8).toUpperCase()} амжилттай баталгаажлаа!`);
      await loadStore();
    } catch (error) {
      message.textContent = error.message;
    }
  } else if (event.target.id === "hero-image-form") {
    event.preventDefault();
    const form = event.target;
    const message = $("#hero-image-message");
    const submit = $("#save-hero-image");
    message.textContent = "";
    message.classList.remove("is-success");
    submit.disabled = true;
    try {
      const settings = await api("/api/admin/settings/hero-image", {
        method: "PUT",
        body: JSON.stringify({ heroImage: form.elements.heroImage.value.trim() })
      });
      state.heroImage = settings.heroImage;
      delete $("#hero-image").dataset.fallback;
      $("#hero-image").src = resolveImageUrl(settings.heroImage);
      updateHeroImagePreview();
      message.textContent = "Нүүрний зураг амжилттай хадгалагдлаа.";
      message.classList.add("is-success");
      showToast("Нүүрний зураг шинэчлэгдлээ.");
    } catch (error) {
      message.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  } else if (event.target.getAttribute("id") === "product-form") {
    event.preventDefault();
    const form = event.target;
    const message = $("#product-message");
    message.textContent = "";
    const formData = new FormData(form);
    const id = String(formData.get("id") || "");
    const body = Object.fromEntries(formData);
    body.featured = form.elements.featured.checked;
    try {
      await api(id ? `/api/admin/products/${encodeURIComponent(id)}` : "/api/admin/products", {
        method: id ? "PUT" : "POST", body: JSON.stringify(body)
      });
      $("#product-modal").close();
      showToast(id ? "Барааны мэдээлэл шинэчлэгдлээ." : "Шинэ бараа нэмэгдлээ.");
      await loadStore();
      await loadAdmin();
    } catch (error) {
      message.textContent = error.message;
    }
  } else if (event.target.id === "bulk-product-form") {
    event.preventDefault();
    await saveBulkProducts(event.target);
  }
});

document.addEventListener("change", async (event) => {
  if (event.target.matches("[data-cart-size]")) {
    const productId = event.target.dataset.cartSize;
    const size = event.target.value;
    if (!clothingSizes.includes(size)) return;
    const oldQuantity = Number(state.cart[productId] || 0);
    if (!oldQuantity) return;
    const sizedKey = cartKey(productId, size);
    state.cart[sizedKey] = Number(state.cart[sizedKey] || 0) + oldQuantity;
    delete state.cart[productId];
    saveCart();
    renderCart();
  } else if (event.target.matches("[data-order-status]")) {
    try {
      await api(`/api/admin/orders/${encodeURIComponent(event.target.dataset.orderStatus)}`, {
        method: "PATCH", body: JSON.stringify({ status: event.target.value })
      });
      showToast("Захиалгын төлөв шинэчлэгдлээ.");
      await loadAdmin();
    } catch (error) {
      showToast(error.message);
      await loadAdmin().catch((loadError) => showToast(loadError.message));
    }
  } else if (event.target.id === "sort-select") {
    state.sort = event.target.value;
    renderProducts();
  } else if (event.target.id === "admin-product-category") {
    state.adminProductCategory = event.target.value;
    renderAdminProducts(state.adminProducts);
  }
});

document.addEventListener("input", (event) => {
  if (event.target.id === "search-input") {
    state.search = event.target.value.trim();
    $("#clear-search").hidden = !event.target.value;
    renderProducts();
  } else if (event.target.id === "admin-product-search") {
    state.adminProductSearch = event.target.value.trim();
    renderAdminProducts(state.adminProducts);
  } else if (event.target.name === "imageUrl" && event.target.form?.getAttribute("id") === "product-form") {
    updateProductImagePreview();
  } else if (event.target.name === "imageUrl" && event.target.closest(".bulk-product-row")) {
    updateBulkProductPreview(event.target.closest(".bulk-product-row"));
  } else if (event.target.id === "hero-image-url") {
    const message = $("#hero-image-message");
    message.textContent = "";
    message.classList.remove("is-success");
    updateHeroImagePreview();
  }
});

$("#clear-search").addEventListener("click", () => {
  $("#search-input").value = "";
  $("#clear-search").hidden = true;
  state.search = "";
  renderProducts();
  $("#search-input").focus();
});

$("#product-grid").addEventListener("scroll", updateProductCarouselControls, { passive: true });
window.addEventListener("resize", updateProductCarouselControls);

document.addEventListener("error", (event) => {
  if (event.target instanceof HTMLImageElement && event.target.id === "hero-image-preview") {
    $("#hero-image-message").textContent = "Зургийг ачаалж чадсангүй. Зургийн шууд холбоос эсэхийг шалгана уу.";
    return;
  }
  if (event.target instanceof HTMLImageElement && event.target.id === "hero-image") {
    if (!event.target.dataset.fallback) {
      event.target.dataset.fallback = "true";
      event.target.src = imageFallback;
    }
    return;
  }
  if (event.target instanceof HTMLImageElement && event.target.id === "product-image-preview") {
    event.target.hidden = true;
    $("#product-image-preview-message").textContent = "Зургийг ачаалж чадсангүй. Шууд зурагны URL мөн эсэхийг шалгана уу.";
    return;
  }
  if (event.target instanceof HTMLImageElement && event.target.closest(".bulk-product-row")) {
    const previewWrap = event.target.closest(".bulk-product-row").querySelector(".bulk-product-preview");
    event.target.hidden = true;
    previewWrap.querySelector("small").textContent = "Зургийг ачаалж чадсангүй. Шууд URL эсэхийг шалгана уу.";
    return;
  }
  if (event.target instanceof HTMLImageElement && !event.target.dataset.fallback) {
    event.target.dataset.fallback = "true";
    event.target.src = imageFallback;
  }
}, true);

$("#product-image-preview").addEventListener("load", (event) => {
  event.target.hidden = false;
  $("#product-image-preview-message").textContent = "";
});

document.addEventListener("load", (event) => {
  if (event.target instanceof HTMLImageElement && event.target.closest(".bulk-product-row")) {
    event.target.hidden = false;
    event.target.closest(".bulk-product-row").querySelector(".bulk-product-preview small").textContent = "";
  }
}, true);

$("#bulk-product-rows").addEventListener("submit", (event) => event.preventDefault());

$$("dialog").forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
});

updateAccountButton();
renderCartCount();
loadStore();

const pageParams = new URLSearchParams(window.location.search);
const resetParams = new URLSearchParams(window.location.hash.slice(1));
if (resetParams.has("reset")) {
  state.passwordResetToken = resetParams.get("reset");
  $("#reset-password-modal").showModal();
} else if (pageParams.get("auth") === "login" || pageParams.get("auth") === "register") {
  openAuth(pageParams.get("auth"));
} else if (pageParams.get("open") === "cart") {
  $("#cart-modal").showModal();
}
