const iconPaths = {
  mark: '<path d="M3 20V7l4-3 4 3v13M11 11l4-3 6 3v9h-8"/><path d="M6 9h2M6 13h2M6 17h2M16 13h2M16 17h2M14 20v-4h4v4"/>',
  overview: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="4.5" rx="1.5"/><rect x="13.5" y="10.5" width="7" height="10" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/>',
  products: '<path d="m4 7 8-4 8 4v10l-8 4-8-4z"/><path d="m4.5 7.2 7.5 4 7.5-4M12 11.4V21"/>',
  warehouse: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M9 21v-7h6v7M3 10h18"/>',
  movements: '<path d="M7 7h13m0 0-3-3m3 3-3 3M17 17H4m0 0 3-3m-3 3 3 3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/>',
  logout: '<path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/>',
  arrowUp: '<path d="M12 19V5m-6 6 6-6 6 6"/>',
  arrowDown: '<path d="M12 5v14m6-6-6 6-6-6"/>',
  arrowRight: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  alert: '<path d="M10.3 3.9 2.7 17a2 2 0 0 0 1.7 3h15.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  box: '<path d="m4 7 8-4 8 4-8 4z"/><path d="M4 7v10l8 4 8-4V7M12 11v10"/>',
  currency: '<path d="M12 2v20m5-16H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  filter: '<path d="M4 6h16M7 12h10m-7 6h4"/>',
  download: '<path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M5 17v3h14v-3"/>',
  pin: '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9a7 7 0 0 1 11.6-2L20 12M4 12l2.9 5a7 7 0 0 0 11.6-2"/>'
};

const icon = (name, className = "icon") =>
  `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name] || iconPaths.box}</svg>`;
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[character]));
const formatNumber = (value) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(Number(value) || 0);
const formatMoney = (value) => new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(Number(value) || 0);
const initials = (value) => String(value || "C").split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

const navigation = [
  { id: "overview", label: "Overview", icon: "overview" },
  { id: "stock", label: "Stock", icon: "products" },
  { id: "movements", label: "Stock movements", icon: "movements" },
  { id: "warehouses", label: "Warehouses", icon: "warehouse" }
];
const state = {
  company: null,
  page: "overview",
  overview: null,
  products: [],
  movements: [],
  movementFilter: "",
  warehouses: [],
  query: "",
  stockFilter: "all",
  warehouseFilter: "",
  loading: true
};
const adminState = { admin: null, overview: null, companies: [] };
const isAdminPortal = location.pathname.replace(/\/+$/, "") === "/admin";

const app = document.querySelector("#app");
const modalRoot = document.querySelector("#modal-root");
const toastRoot = document.querySelector("#toast-root");

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(path, { ...options, headers, credentials: "same-origin" });
  let payload = null;
  if (response.status !== 204) {
    const contentType = response.headers.get("content-type") || "";
    payload = contentType.includes("application/json") ? await response.json() : null;
  }
  if (!response.ok) {
    const error = new Error(payload?.error || `Request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return payload;
}

function authPage(mode, errorMessage = "") {
  const registering = mode === "register";
  app.innerHTML = `<main class="auth-page">
    <section class="auth-story">
      <a class="brand" href="#" aria-label="Coglas Mini home"><span class="brand-mark">${icon("mark")}</span><span class="brand-name">coglas mini</span></a>
      <div class="auth-story-content"><span class="auth-eyebrow">Stock, under control</span><h1>Know what you have. Know where it is.</h1><p>One calm, clear place for your company to organize products, warehouse stock, and every movement in between.</p>
        <div class="auth-points"><div class="auth-point">${icon("check")} One stock list for your whole team</div><div class="auth-point">${icon("check")} Know what is on every shelf</div><div class="auth-point">${icon("check")} Keep a clear record of every stock change</div></div>
      </div>
      <div class="auth-footnote">Private workspace for your company · © Coglas Mini</div>
    </section>
    <section class="auth-form-side"><div class="auth-form-wrap"><h2>${registering ? "Set up your company" : "Welcome back"}</h2><p class="auth-subtitle">${registering ? "Create a private workspace for your company inventory." : "Sign in to see your company’s warehouse stock."}</p>
      <form class="auth-form" id="auth-form" data-mode="${mode}">
        ${registering ? `<div class="form-field"><label for="company-name">Company name</label><input id="company-name" name="companyName" required maxlength="100" autocomplete="organization" placeholder="Your company"></div>` : ""}
        <div class="form-field"><label for="email">Work email</label><input id="email" name="email" type="email" required maxlength="254" autocomplete="email" placeholder="you@company.com"></div>
        <div class="form-field"><label for="password">Password</label><input id="password" name="password" type="password" required minlength="${registering ? 8 : 1}" maxlength="128" autocomplete="${registering ? "new-password" : "current-password"}" placeholder="${registering ? "At least 8 characters" : "Your password"}"></div>
        ${registering ? '<p class="form-hint">Use at least 8 characters. Your stock data will be private to this company account.</p>' : ""}
        <p class="auth-error" id="auth-error" role="alert">${escapeHtml(errorMessage)}</p>
        <button class="primary-button" type="submit">${registering ? "Create company workspace" : "Sign in"} ${icon("arrowRight", "icon")}</button>
      </form>
      <p class="auth-switch">${registering ? "Already have a company account?" : "New to Coglas Mini?"}<button type="button" data-action="switch-auth" data-mode="${registering ? "login" : "register"}">${registering ? "Sign in" : "Create a company workspace"}</button></p>
      <p class="auth-switch">Platform administrator? <a href="/admin">Admin sign in</a></p>
    </div></section>
  </main>`;
}

function adminLoginPage(errorMessage = "") {
  app.innerHTML = `<main class="admin-auth-page"><section class="admin-auth-card">
    <a class="brand" href="/" aria-label="Coglas Mini company login"><span class="brand-mark">${icon("mark")}</span><span class="brand-name">coglas mini</span></a>
    <span class="admin-eyebrow">Platform administration</span>
    <h1>Admin sign in</h1>
    <p class="admin-copy">Sign in to review company workspaces and platform-wide stock summaries.</p>
    <form id="admin-login-form" class="auth-form">
      <div class="form-field"><label for="admin-email">Administrator email</label><input id="admin-email" name="email" type="email" required autocomplete="username" value="admin@merk.local"></div>
      <div class="form-field"><label for="admin-password">Administrator password</label><input id="admin-password" name="password" type="password" required autocomplete="current-password" placeholder="Enter your admin password"></div>
      <p id="admin-error" class="auth-error" role="alert">${escapeHtml(errorMessage)}</p>
      <button class="primary-button" type="submit">Sign in to admin</button>
    </form>
    <p class="auth-switch"><a href="/">Back to company sign in</a></p>
  </section></main>`;
}

function adminLoadingPage() {
  app.innerHTML = '<main class="loading-state"><div><div class="spinner"></div>Opening the admin console…</div></main>';
}

function adminConsole() {
  const metrics = adminState.overview;
  const companies = adminState.companies;
  app.innerHTML = `<div class="admin-shell">
    <header class="admin-topbar"><a class="brand" href="/" aria-label="Coglas Mini company login"><span class="brand-mark">${icon("mark")}</span><span class="brand-name">coglas mini</span></a><span class="admin-top-label">Platform admin</span><div class="admin-top-actions"><span class="admin-email">${escapeHtml(adminState.admin.email)}</span><button class="secondary-button" data-admin-action="change-password">Change password</button><button class="secondary-button" data-admin-action="logout">Sign out</button><a class="secondary-button" href="/">Company app</a></div></header>
    <main class="admin-content"><div class="page-intro"><div><h1>Company accounts</h1><p>Platform-wide overview of the companies using Coglas Mini.</p></div></div>
      <div class="metrics-grid admin-metrics">
        ${metricCard("Companies", formatNumber(metrics.companies), "Registered company workspaces", "warehouse")}
        ${metricCard("Warehouses", formatNumber(metrics.warehouses), "Across all companies", "products")}
        ${metricCard("Products", formatNumber(metrics.products), "Unique SKUs across workspaces", "box")}
        ${metricCard("Units on hand", formatNumber(metrics.unitsOnHand), `${formatNumber(metrics.lowStock)} low-stock entries`, "alert")}
      </div>
      <article class="panel table-panel"><div class="panel-header"><div><h2 class="panel-title">Company workspaces</h2><p class="panel-subtitle">Account and stock totals by company</p></div><button class="secondary-button" data-admin-action="refresh">${icon("refresh")} Refresh</button></div>
        <div class="data-table-wrap"><table class="data-table"><thead><tr><th>COMPANY</th><th>ADMIN EMAIL</th><th>WAREHOUSES</th><th>PRODUCTS</th><th>UNITS ON HAND</th><th>LOW STOCK</th><th>CREATED</th></tr></thead><tbody>${companies.length ? companies.map((company) => `<tr><td><div class="product-primary">${escapeHtml(company.name)}</div></td><td>${escapeHtml(company.email)}</td><td>${company.warehouses}</td><td>${company.products}</td><td>${formatNumber(company.unitsOnHand)}</td><td>${company.lowStock ? `<span class="stock-badge stock-low">${company.lowStock} alerts</span>` : '<span class="stock-badge stock-ok">Clear</span>'}</td><td>${new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(company.createdAt))}</td></tr>`).join("") : '<tr><td colspan="7"><div class="empty-state"><strong>No company accounts yet</strong>Company sign-ups will appear here.</div></td></tr>'}</tbody></table></div>
      </article>
      <p class="admin-footnote">Admin access is separate from company sign-in. Company stock details remain isolated from other company accounts.</p>
    </main>
  </div>`;
}

function showAdminPasswordForm() {
  modalRoot.innerHTML = `<div class="modal-backdrop" data-close-modal><section class="modal" role="dialog" aria-modal="true" aria-labelledby="admin-password-title"><header class="modal-header"><div><h2 id="admin-password-title">Change admin password</h2><p>Choose a new password for the platform admin account.</p></div><button class="close-button" data-admin-action="close-modal" aria-label="Close">${icon("close")}</button></header>
    <form id="admin-password-form" class="modal-form"><div class="form-grid">
      <div class="form-field full"><label for="current-admin-password">Current password</label><input id="current-admin-password" name="currentPassword" type="password" required autocomplete="current-password"></div>
      <div class="form-field"><label for="new-admin-password">New password</label><input id="new-admin-password" name="newPassword" type="password" required minlength="8" maxlength="128" autocomplete="new-password"></div>
      <div class="form-field"><label for="confirm-admin-password">Confirm new password</label><input id="confirm-admin-password" name="confirmPassword" type="password" required minlength="8" maxlength="128" autocomplete="new-password"></div>
    </div><p id="admin-password-error" class="modal-error" role="alert"></p><div class="modal-actions"><button type="button" class="secondary-button" data-admin-action="close-modal">Cancel</button><button type="submit" class="primary-button">Update password</button></div></form></section></div>`;
}

function loadingPage() {
  app.innerHTML = '<main class="loading-state"><div><div class="spinner"></div>Opening your company workspace…</div></main>';
}

function shell() {
  const title = navigation.find((item) => item.id === state.page)?.label || "Overview";
  app.innerHTML = `<div class="app-shell">
    <aside class="sidebar">
      <a class="brand" href="#" data-view="overview"><span class="brand-mark">${icon("mark")}</span><span class="brand-name">coglas mini</span></a>
      <div class="company-card"><div class="company-label">Company workspace</div><div class="company-name" title="${escapeHtml(state.company.name)}">${escapeHtml(state.company.name)}</div><div class="company-email" title="${escapeHtml(state.company.email)}">${escapeHtml(state.company.email)}</div></div>
      <p class="side-label">Inventory</p>
      <nav class="nav-list" aria-label="Main navigation">${navigation.map((item) => `<button class="nav-link ${state.page === item.id ? "active" : ""}" data-view="${item.id}" aria-label="${item.label}" ${state.page === item.id ? 'aria-current="page"' : ""}>${icon(item.icon)}<span>${item.label}</span></button>`).join("")}</nav>
      <div class="sidebar-spacer"></div>
      <div class="account-box"><div class="account-avatar">${escapeHtml(initials(state.company.name))}</div><div class="account-meta"><strong>${escapeHtml(state.company.name)}</strong><span>Company administrator</span></div><button class="logout-button" data-action="logout" title="Sign out" aria-label="Sign out">${icon("logout")}</button></div>
    </aside>
    <main class="main-area">
      <header class="topbar"><div><h1 class="page-heading">${title}</h1></div><div class="topbar-actions">${state.page === "stock" ? `<label class="search-box">${icon("search")}<input id="stock-search" type="search" aria-label="Search products" placeholder="Search SKU or product…" value="${escapeHtml(state.query)}"></label>` : `<span class="topbar-note">${escapeHtml(state.company.name)} · Private company workspace</span>`}</div></header>
      <section id="main-content" class="page-content"></section>
    </main>
  </div>`;
}

function metricCard(label, value, caption, iconName) {
  return `<article class="metric-card"><div class="metric-heading"><span>${label}</span><span class="metric-icon">${icon(iconName)}</span></div><div class="metric-value">${value}</div><div class="metric-caption">${caption}</div></article>`;
}

function statusFor(product) {
  return Number(product.onHand) <= Number(product.minStock)
    ? '<span class="stock-badge stock-low">Low stock</span>'
    : '<span class="stock-badge stock-ok">In stock</span>';
}

function filteredProducts() {
  const query = state.query.trim().toLowerCase();
  return state.products.filter((product) => {
    const content = [product.sku, product.name, product.category, product.location, product.warehouseName].join(" ").toLowerCase();
    const low = Number(product.onHand) <= Number(product.minStock);
    return (!query || content.includes(query)) &&
      (state.stockFilter === "all" || (state.stockFilter === "low" ? low : !low)) &&
      (!state.warehouseFilter || product.warehouseId === state.warehouseFilter);
  });
}

function productRows(products) {
  if (!products.length) {
    const hasProducts = state.products.length > 0;
    return `<tr><td colspan="8"><div class="empty-state"><strong>${hasProducts ? "No products match these filters" : "No products in your stock yet"}</strong>${hasProducts ? "Try another search or filter." : "Add your first product to start organizing company stock."}${hasProducts ? "" : '<br><button class="primary-button" data-action="new-product" style="margin-top:13px">Add first product</button>'}</div></td></tr>`;
  }
  return products.map((product) => `<tr>
    <td><div class="product-primary">${escapeHtml(product.sku)}</div></td>
    <td><div class="product-primary">${escapeHtml(product.name)}</div><div class="product-secondary">${escapeHtml(product.category)}</div></td>
    <td>${escapeHtml(product.warehouseName)}</td>
    <td><div class="product-primary">${escapeHtml(product.location)}</div></td>
    <td><span class="quantity">${formatNumber(product.onHand)}</span><span class="quantity-unit">${escapeHtml(product.unit)}</span></td>
    <td><span class="quantity">${formatNumber(product.minStock)}</span><span class="quantity-unit">${escapeHtml(product.unit)}</span></td>
    <td>${statusFor(product)}</td>
    <td><button class="table-action" data-action="move-stock" data-id="${escapeHtml(product.id)}" title="Record stock movement">${icon("movements")} Move</button><button class="table-action" data-action="edit-product" data-id="${escapeHtml(product.id)}" title="Edit product">${icon("edit")}</button></td>
  </tr>`).join("");
}

function productTable(products) {
  return `<div class="data-table-wrap"><table class="data-table"><thead><tr><th>SKU</th><th>PRODUCT</th><th>WAREHOUSE</th><th>SHELF / BIN</th><th>ON HAND</th><th>LOW-STOCK ALERT</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>${productRows(products)}</tbody></table></div>`;
}

function movementRows(movements) {
  if (!movements.length) return '<tr><td colspan="7"><div class="empty-state"><strong>No stock movements yet</strong>Receiving, issuing, or adjusting stock will show up here.</div></td></tr>';
  return movements.map((movement) => {
    const change = Number(movement.change);
    const signClass = movement.type === "received" ? "movement-in" : movement.type === "issued" ? "movement-out" : "movement-adjustment";
    const label = movement.type === "received" ? "Received" : movement.type === "issued" ? "Issued" : "Adjustment";
    return `<tr><td>${new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(movement.createdAt))}</td><td><div class="product-primary">${escapeHtml(movement.productName)}</div><div class="product-secondary">${escapeHtml(movement.sku)}</div></td><td>${escapeHtml(movement.warehouseName || state.warehouses.find((item) => item.id === movement.warehouseId)?.name || "—")}</td><td>${label}</td><td><span class="movement-sign ${signClass}">${change > 0 ? "+" : ""}${formatNumber(change)}</span></td><td>${formatNumber(movement.balance)}</td><td>${escapeHtml(movement.note || movement.reference || "—")}</td></tr>`;
  }).join("");
}

function movementTable(movements) {
  return `<div class="data-table-wrap"><table class="data-table"><thead><tr><th>DATE</th><th>PRODUCT</th><th>WAREHOUSE</th><th>TYPE</th><th>CHANGE</th><th>BALANCE</th><th>NOTE / REFERENCE</th></tr></thead><tbody>${movementRows(movements)}</tbody></table></div>`;
}

function filteredMovements() {
  return state.movements.filter((movement) => !state.movementFilter || movement.type === state.movementFilter);
}

function overviewView() {
  const metrics = state.overview.metrics;
  const lowItems = state.overview.lowStock;
  const recentMovements = state.overview.recentMovements;
  const warehouseRows = state.warehouses.length
    ? state.warehouses.map((warehouse) => `<div class="warehouse-row"><div><strong>${escapeHtml(warehouse.name)}</strong><span>${escapeHtml(warehouse.location || "Location not set")}</span></div><div><strong>${warehouse.productCount}</strong><span>products</span></div><div class="warehouse-number">${formatNumber(warehouse.unitsOnHand)} units</div></div>`).join("")
    : '<div class="empty-state"><strong>No warehouses yet</strong>Add a warehouse to organize your stock by location.</div>';
  return `<div class="page-intro"><div><h2>Stock overview</h2><p>A clear view of the products and stock your company has on hand.</p></div><div class="intro-actions"><button class="secondary-button" data-view="warehouses">${icon("warehouse")} Warehouses</button><button class="primary-button" data-action="new-product">${icon("plus")} Add product</button></div></div>
    <div class="metrics-grid">
      ${metricCard("Products", formatNumber(metrics.products), "Unique products in your stock", "products")}
      ${metricCard("Units on hand", formatNumber(metrics.unitsOnHand), "Across all company warehouses", "box")}
      ${metricCard("Low-stock alerts", formatNumber(metrics.lowStock), metrics.lowStock ? "Products at or below their alert level" : "Everything is above its alert level", "alert")}
      ${metricCard("Stock value", formatMoney(metrics.stockValue), "Based on your unit cost entries", "currency")}
    </div>
    <div class="dashboard-grid">
      <article class="panel"><div class="panel-header"><div><h3 class="panel-title">Stock by warehouse</h3><p class="panel-subtitle">Products and units stored at each location</p></div><button class="panel-link" data-view="warehouses">Manage warehouses</button></div><div class="warehouse-summary">${warehouseRows}</div></article>
      <article class="panel"><div class="panel-header"><div><h3 class="panel-title">Needs attention</h3><p class="panel-subtitle">Products at or below their low-stock alert</p></div><button class="panel-link" data-view="stock">View stock</button></div><div class="low-list">${lowItems.length ? lowItems.map((product) => `<div class="low-item"><span class="low-indicator"></span><div class="low-item-main"><strong>${escapeHtml(product.name)}</strong><span>${escapeHtml(product.sku)} · ${escapeHtml(product.warehouseName)}</span></div><span class="low-qty">${formatNumber(product.onHand)} ${escapeHtml(product.unit)} left</span></div>`).join("") : '<div class="empty-state"><strong>No low-stock products</strong>Stock alerts will appear here when a product reaches its minimum.</div>'}</div></article>
    </div>
    <article class="panel table-panel"><div class="panel-header"><div><h3 class="panel-title">Recent stock movements</h3><p class="panel-subtitle">Latest receipts, issues, and stock adjustments</p></div><button class="panel-link" data-view="movements">View all movements</button></div>${movementTable(recentMovements)}</article>`;
}

function stockView() {
  const products = filteredProducts();
  return `<div class="page-intro"><div><h2>Company stock</h2><p>Products, quantities, and the warehouse locations where they belong.</p></div><div class="intro-actions"><button class="secondary-button" data-action="export-stock">${icon("download")} Export stock</button><button class="primary-button" data-action="new-product">${icon("plus")} Add product</button></div></div>
    <div class="page-section">
      <div class="filter-bar"><div class="filter-group"><label class="sr-only" for="stock-filter">Stock level</label><select id="stock-filter" class="filter-select"><option value="all" ${state.stockFilter === "all" ? "selected" : ""}>All stock levels</option><option value="low" ${state.stockFilter === "low" ? "selected" : ""}>Low stock</option><option value="ok" ${state.stockFilter === "ok" ? "selected" : ""}>In stock</option></select><label class="sr-only" for="warehouse-filter">Warehouse</label><select id="warehouse-filter" class="filter-select"><option value="">All warehouses</option>${state.warehouses.map((warehouse) => `<option value="${escapeHtml(warehouse.id)}" ${state.warehouseFilter === warehouse.id ? "selected" : ""}>${escapeHtml(warehouse.name)}</option>`).join("")}</select></div><span class="results-label">${products.length} ${products.length === 1 ? "product" : "products"}</span></div>
      <article class="panel table-panel">${productTable(products)}</article>
    </div>`;
}

function movementsView() {
  const movements = filteredMovements();
  return `<div class="page-intro"><div><h2>Stock movements</h2><p>A running record of every receipt, issue, and adjustment.</p></div><div class="intro-actions"><button class="primary-button" data-action="new-movement">${icon("plus")} Record movement</button></div></div>
    <div class="page-section"><div class="filter-bar"><label class="sr-only" for="movement-filter">Movement type</label><select id="movement-filter" class="filter-select"><option value="" ${!state.movementFilter ? "selected" : ""}>All movement types</option><option value="received" ${state.movementFilter === "received" ? "selected" : ""}>Received</option><option value="issued" ${state.movementFilter === "issued" ? "selected" : ""}>Issued</option><option value="adjustment" ${state.movementFilter === "adjustment" ? "selected" : ""}>Adjustment</option></select><span class="results-label">${movements.length} ${movements.length === 1 ? "movement" : "movements"}</span></div><article class="panel table-panel">${movementTable(movements)}</article></div>`;
}

function warehousesView() {
  return `<div class="page-intro"><div><h2>Warehouses</h2><p>Organize stock across the storage locations used by your company.</p></div><div class="intro-actions"><button class="primary-button" data-action="new-warehouse">${icon("plus")} Add warehouse</button></div></div>
    ${state.warehouses.length ? `<div class="warehouse-grid">${state.warehouses.map((warehouse) => `<article class="panel warehouse-card"><div class="warehouse-card-top"><span class="warehouse-symbol">${icon("warehouse")}</span><div class="warehouse-card-actions"><button data-action="edit-warehouse" data-id="${escapeHtml(warehouse.id)}" aria-label="Edit ${escapeHtml(warehouse.name)}">${icon("edit")}</button><button data-action="delete-warehouse" data-id="${escapeHtml(warehouse.id)}" aria-label="Delete ${escapeHtml(warehouse.name)}">${icon("trash")}</button></div></div><h3>${escapeHtml(warehouse.name)}</h3><div class="warehouse-location">${escapeHtml(warehouse.location || "Location not set")}</div><div class="warehouse-card-stats"><div><strong>${warehouse.productCount}</strong><span>products</span></div><div><strong>${formatNumber(warehouse.unitsOnHand)}</strong><span>units on hand</span></div></div></article>`).join("")}</div>` : '<article class="panel empty-state"><strong>No warehouses yet</strong>Create a warehouse before adding stock locations.</article>'}`;
}

function renderContent(errorMessage = "") {
  const content = document.querySelector("#main-content");
  if (!content) return;
  if (state.loading) {
    content.innerHTML = '<div class="loading-state"><div><div class="spinner"></div>Loading your company stock…</div></div>';
    return;
  }
  if (errorMessage) {
    content.innerHTML = `<div class="error-state"><div><strong>Could not load company stock.</strong><p>${escapeHtml(errorMessage)}</p><button class="secondary-button" data-action="retry">${icon("refresh")} Try again</button></div></div>`;
    return;
  }
  const views = { overview: overviewView, stock: stockView, movements: movementsView, warehouses: warehousesView };
  content.innerHTML = views[state.page]();
  document.querySelectorAll(".nav-link").forEach((link) => {
    const active = link.dataset.view === state.page;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  const heading = document.querySelector(".page-heading");
  if (heading) heading.textContent = navigation.find((item) => item.id === state.page)?.label || "Overview";
}

async function loadWorkspace() {
  state.loading = true;
  shell();
  renderContent();
  try {
    const [overview, products, warehouses, movements] = await Promise.all([
      api("/api/overview"), api("/api/products"), api("/api/warehouses"), api("/api/movements")
    ]);
    state.overview = overview;
    state.products = products;
    state.warehouses = warehouses;
    state.movements = movements;
    state.loading = false;
    shell();
    renderContent();
  } catch (error) {
    if (error.status === 401) {
      state.company = null;
      authPage("login");
      return;
    }
    state.loading = false;
    renderContent(error.message);
  }
}

async function refreshWorkspace() {
  const [overview, products, warehouses, movements] = await Promise.all([
    api("/api/overview"), api("/api/products"), api("/api/warehouses"), api("/api/movements")
  ]);
  state.overview = overview;
  state.products = products;
  state.warehouses = warehouses;
  state.movements = movements;
}

function navigate(page) {
  if (!navigation.some((item) => item.id === page)) return;
  state.page = page;
  shell();
  renderContent();
}

function showToast(message, isError = false) {
  toastRoot.innerHTML = `<div class="toast ${isError ? "error" : ""}">${icon(isError ? "close" : "check")}<span>${escapeHtml(message)}</span></div>`;
  window.setTimeout(() => { toastRoot.innerHTML = ""; }, 3500);
}

function closeModal() {
  modalRoot.innerHTML = "";
}

function warehouseOptions(selectedId = "") {
  return state.warehouses.map((warehouse) => `<option value="${escapeHtml(warehouse.id)}" ${warehouse.id === selectedId ? "selected" : ""}>${escapeHtml(warehouse.name)}</option>`).join("");
}

function showProductForm(productId = "") {
  const product = state.products.find((item) => item.id === productId);
  const editing = Boolean(product);
  modalRoot.innerHTML = `<div class="modal-backdrop" data-close-modal><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header class="modal-header"><div><h2 id="modal-title">${editing ? "Edit product" : "Add a product"}</h2><p>${editing ? "Update the product details. Record stock changes separately." : "Add a product to your company stock list."}</p></div><button class="close-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></header>
    <form id="product-form" class="modal-form" data-id="${escapeHtml(productId)}"><div class="form-grid">
      <div class="form-field"><label for="product-sku">SKU</label><input id="product-sku" name="sku" required maxlength="50" value="${escapeHtml(product?.sku || "")}" placeholder="e.g. PART-1042"></div>
      <div class="form-field"><label for="product-name">Product name</label><input id="product-name" name="name" required maxlength="120" value="${escapeHtml(product?.name || "")}" placeholder="Product name"></div>
      <div class="form-field"><label for="product-category">Category</label><input id="product-category" name="category" required maxlength="80" value="${escapeHtml(product?.category || "")}" placeholder="e.g. Components"></div>
      <div class="form-field"><label for="product-unit">Stock unit</label><input id="product-unit" name="unit" required maxlength="24" value="${escapeHtml(product?.unit || "pcs")}" placeholder="pcs, kg, box…"></div>
      <div class="form-field"><label for="product-warehouse">Warehouse</label><select id="product-warehouse" name="warehouseId" required>${warehouseOptions(product?.warehouseId || state.warehouses[0]?.id || "")}</select></div>
      <div class="form-field"><label for="product-location">Shelf / bin</label><input id="product-location" name="location" required maxlength="80" value="${escapeHtml(product?.location || "")}" placeholder="e.g. Aisle A · Shelf 03"></div>
      ${editing ? `<div class="form-field"><label for="product-minimum">Low-stock alert</label><input id="product-minimum" name="minStock" type="number" min="0" step="0.001" required value="${Number(product.minStock)}"></div><div class="form-field"><label for="product-cost">Unit cost ($)</label><input id="product-cost" name="unitCost" type="number" min="0" step="0.01" value="${Number(product.unitCost)}"></div>` : `<div class="form-field"><label for="product-initial">Starting stock</label><input id="product-initial" name="initialStock" type="number" min="0" step="0.001" value="0"></div><div class="form-field"><label for="product-minimum">Low-stock alert</label><input id="product-minimum" name="minStock" type="number" min="0" step="0.001" value="0"></div><div class="form-field"><label for="product-cost">Unit cost ($)</label><input id="product-cost" name="unitCost" type="number" min="0" step="0.01" value="0"></div>`}
    </div>${editing ? '<p class="modal-note">Current quantity: ' + formatNumber(product.onHand) + " " + escapeHtml(product.unit) + ". Use a stock movement to change it and keep the stock history accurate.</p>" : '<p class="modal-note">Starting stock is recorded as an opening-balance receipt in your movement history.</p>'}<p id="modal-error" class="modal-error" role="alert"></p><div class="modal-actions">${editing ? `<button type="button" class="table-action" data-action="delete-product" data-id="${escapeHtml(product.id)}" style="margin-right:auto;color:#a94b45">${icon("trash")} Remove product</button>` : ""}<button type="button" class="secondary-button" data-action="close-modal">Cancel</button><button type="submit" class="primary-button">${editing ? "Save changes" : "Add product"}</button></div></form></section></div>`;
  document.querySelector("#product-sku").focus();
}

function showMovementForm(productId = "") {
  const product = state.products.find((item) => item.id === productId);
  if (!state.products.length) {
    showToast("Add a product before recording stock movements.", true);
    return;
  }
  modalRoot.innerHTML = `<div class="modal-backdrop" data-close-modal><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header class="modal-header"><div><h2 id="modal-title">Record stock movement</h2><p>Update on-hand quantity and keep an auditable stock record.</p></div><button class="close-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></header>
    <form id="movement-form" class="modal-form"><div class="form-grid">
      <div class="form-field full"><label for="movement-product">Product</label><select id="movement-product" name="productId" required>${state.products.map((item) => `<option value="${escapeHtml(item.id)}" ${item.id === product?.id ? "selected" : ""}>${escapeHtml(item.sku)} · ${escapeHtml(item.name)} — ${escapeHtml(item.warehouseName)} (${formatNumber(item.onHand)} ${escapeHtml(item.unit)})</option>`).join("")}</select></div>
      <div class="form-field"><label for="movement-type">Movement type</label><select id="movement-type" name="type"><option value="received">Receive stock</option><option value="issued">Issue stock</option><option value="adjustment">Adjust stock</option></select></div>
      <div class="form-field"><label for="movement-quantity">Quantity</label><input id="movement-quantity" name="quantity" type="number" min="0.001" step="0.001" required placeholder="Enter quantity"></div>
      <div class="form-field"><label for="movement-reference">Reference (optional)</label><input id="movement-reference" name="reference" maxlength="80" placeholder="PO or order number"></div>
      <div class="form-field"><label for="movement-note">Note (optional)</label><input id="movement-note" name="note" maxlength="200" placeholder="Reason for this change"></div>
    </div><p class="modal-note" id="movement-hint">Receive adds stock. Issue removes stock. Adjust lets you enter a positive or negative correction.</p><p id="modal-error" class="modal-error" role="alert"></p><div class="modal-actions"><button type="button" class="secondary-button" data-action="close-modal">Cancel</button><button type="submit" class="primary-button">Record movement</button></div></form></section></div>`;
}

function showWarehouseForm(warehouseId = "") {
  const warehouse = state.warehouses.find((item) => item.id === warehouseId);
  const editing = Boolean(warehouse);
  modalRoot.innerHTML = `<div class="modal-backdrop" data-close-modal><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header class="modal-header"><div><h2 id="modal-title">${editing ? "Edit warehouse" : "Add a warehouse"}</h2><p>Keep company stock organized by storage location.</p></div><button class="close-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></header>
    <form id="warehouse-form" class="modal-form" data-id="${escapeHtml(warehouseId)}"><div class="form-grid">
      <div class="form-field full"><label for="warehouse-name">Warehouse name</label><input id="warehouse-name" name="name" required maxlength="100" value="${escapeHtml(warehouse?.name || "")}" placeholder="e.g. North warehouse"></div>
      <div class="form-field full"><label for="warehouse-location">Address or location (optional)</label><input id="warehouse-location" name="location" maxlength="150" value="${escapeHtml(warehouse?.location || "")}" placeholder="City, address, or site code"></div>
    </div><p id="modal-error" class="modal-error" role="alert"></p><div class="modal-actions"><button type="button" class="secondary-button" data-action="close-modal">Cancel</button><button type="submit" class="primary-button">${editing ? "Save warehouse" : "Add warehouse"}</button></div></form></section></div>`;
  document.querySelector("#warehouse-name").focus();
}

function exportStock() {
  const columns = ["SKU", "Product", "Category", "Warehouse", "Shelf / Bin", "On Hand", "Unit", "Low Stock Alert", "Unit Cost"];
  const rows = filteredProducts().map((product) => [
    product.sku, product.name, product.category, product.warehouseName, product.location,
    product.onHand, product.unit, product.minStock, product.unitCost
  ]);
  const csv = [columns, ...rows].map((row) => row.map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `coglas-mini-stock-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
  showToast(`${rows.length} products exported.`);
}

async function loadAdminWorkspace() {
  adminLoadingPage();
  try {
    const [overview, companies] = await Promise.all([
      api("/api/admin/overview"), api("/api/admin/companies")
    ]);
    adminState.overview = overview;
    adminState.companies = companies;
    adminConsole();
  } catch (error) {
    if (error.status === 401) {
      adminState.admin = null;
      adminLoginPage();
      return;
    }
    app.innerHTML = `<main class="error-state"><div><strong>Could not load the admin console.</strong><p>${escapeHtml(error.message)}</p><button class="secondary-button" data-admin-action="refresh">Try again</button></div></main>`;
  }
}

async function bootAdmin() {
  adminLoadingPage();
  try {
    const result = await api("/api/admin/session");
    if (!result.admin) {
      adminLoginPage();
      return;
    }
    adminState.admin = result.admin;
    await loadAdminWorkspace();
  } catch (error) {
    app.innerHTML = `<main class="error-state"><div><strong>Could not connect to the admin console.</strong><p>${escapeHtml(error.message)}</p><button class="secondary-button" data-admin-action="refresh">Try again</button></div></main>`;
  }
}

async function handleAdminAction(button) {
  const action = button.dataset.adminAction;
  if (action === "refresh") await loadAdminWorkspace();
  if (action === "change-password") showAdminPasswordForm();
  if (action === "close-modal") closeModal();
  if (action === "logout") {
    try {
      await api("/api/admin/auth/logout", { method: "POST" });
      adminState.admin = null;
      adminLoginPage();
    } catch (error) {
      showToast(error.message, true);
    }
  }
}

async function handleAction(actionButton) {
  const action = actionButton.dataset.action;
  const id = actionButton.dataset.id;
  if (action === "switch-auth") authPage(actionButton.dataset.mode);
  if (action === "new-product") showProductForm();
  if (action === "edit-product") showProductForm(id);
  if (action === "move-stock") showMovementForm(id);
  if (action === "new-movement") showMovementForm();
  if (action === "new-warehouse") showWarehouseForm();
  if (action === "edit-warehouse") showWarehouseForm(id);
  if (action === "close-modal") closeModal();
  if (action === "export-stock") exportStock();
  if (action === "retry") loadWorkspace();
  if (action === "reload") location.reload();
  if (action === "logout") {
    try {
      await api("/api/auth/logout", { method: "POST" });
      state.company = null;
      state.page = "overview";
      authPage("login");
    } catch (error) {
      showToast(error.message, true);
    }
  }
  if (action === "delete-product") {
    const product = state.products.find((item) => item.id === id);
    if (!product || !window.confirm(`Remove ${product.name} (${product.sku}) from this company’s stock list? Its movement history will be kept.`)) return;
    try {
      await api(`/api/products/${encodeURIComponent(id)}`, { method: "DELETE" });
      await refreshWorkspace();
      closeModal();
      renderContent();
      showToast("Product removed from stock.");
    } catch (error) {
      showToast(error.message, true);
    }
  }
  if (action === "delete-warehouse") {
    const warehouse = state.warehouses.find((item) => item.id === id);
    if (!warehouse || !window.confirm(`Delete the ${warehouse.name} warehouse?`)) return;
    try {
      await api(`/api/warehouses/${encodeURIComponent(id)}`, { method: "DELETE" });
      await refreshWorkspace();
      renderContent();
      showToast("Warehouse deleted.");
    } catch (error) {
      showToast(error.message, true);
    }
  }
}

document.addEventListener("click", async (event) => {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  if (isAdminPortal) {
    const adminButton = target.closest("[data-admin-action]");
    if (adminButton) {
      event.preventDefault();
      await handleAdminAction(adminButton);
      return;
    }
    if (target.classList.contains("modal-backdrop") && target.hasAttribute("data-close-modal")) closeModal();
    return;
  }
  const viewButton = target.closest("[data-view]");
  if (viewButton) {
    event.preventDefault();
    navigate(viewButton.dataset.view);
    return;
  }
  const actionButton = target.closest("[data-action]");
  if (actionButton) {
    event.preventDefault();
    await handleAction(actionButton);
    return;
  }
  if (target.classList.contains("modal-backdrop") && target.hasAttribute("data-close-modal")) closeModal();
});

document.addEventListener("input", (event) => {
  if (event.target.id === "stock-search") {
    state.query = event.target.value;
    renderContent();
  }
});

document.addEventListener("change", (event) => {
  if (event.target.id === "stock-filter") {
    state.stockFilter = event.target.value;
    renderContent();
  }
  if (event.target.id === "warehouse-filter") {
    state.warehouseFilter = event.target.value;
    renderContent();
  }
  if (event.target.id === "movement-filter") {
    state.movementFilter = event.target.value;
    renderContent();
  }
  if (event.target.id === "movement-type") {
    const quantity = document.querySelector("#movement-quantity");
    const hint = document.querySelector("#movement-hint");
    if (event.target.value === "adjustment") {
      quantity.removeAttribute("min");
      hint.textContent = "Enter a positive number to add stock or a negative number to remove it.";
    } else {
      quantity.min = "0.001";
      hint.textContent = "Receive adds stock. Issue removes stock. Adjust lets you enter a positive or negative correction.";
    }
  }
});

document.addEventListener("submit", async (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  const submitButton = form.querySelector('[type="submit"]');
  if (submitButton) submitButton.disabled = true;

  if (form.id === "admin-login-form") {
    const body = Object.fromEntries(new FormData(form).entries());
    try {
      const result = await api("/api/admin/auth/login", { method: "POST", body: JSON.stringify(body) });
      adminState.admin = result.admin;
      await loadAdminWorkspace();
    } catch (error) {
      document.querySelector("#admin-error").textContent = error.message;
      if (submitButton) submitButton.disabled = false;
    }
    return;
  }

  if (form.id === "admin-password-form") {
    const body = Object.fromEntries(new FormData(form).entries());
    if (body.newPassword !== body.confirmPassword) {
      document.querySelector("#admin-password-error").textContent = "The new passwords do not match.";
      if (submitButton) submitButton.disabled = false;
      return;
    }
    delete body.confirmPassword;
    try {
      await api("/api/admin/auth/password", { method: "POST", body: JSON.stringify(body) });
      closeModal();
      showToast("Administrator password updated.");
    } catch (error) {
      document.querySelector("#admin-password-error").textContent = error.message;
      if (submitButton) submitButton.disabled = false;
    }
    return;
  }

  if (form.id === "auth-form") {
    const body = Object.fromEntries(new FormData(form).entries());
    const endpoint = form.dataset.mode === "register" ? "/api/auth/register" : "/api/auth/login";
    try {
      const result = await api(endpoint, { method: "POST", body: JSON.stringify(body) });
      state.company = result.company;
      state.page = "overview";
      state.query = "";
      await loadWorkspace();
    } catch (error) {
      document.querySelector("#auth-error").textContent = error.message;
      if (submitButton) submitButton.disabled = false;
    }
    return;
  }

  if (form.id === "product-form") {
    const body = Object.fromEntries(new FormData(form).entries());
    for (const field of ["minStock", "unitCost", "initialStock"]) {
      if (body[field] !== undefined) body[field] = Number(body[field] || 0);
    }
    const id = form.dataset.id;
    try {
      if (id) {
        delete body.initialStock;
        await api(`/api/products/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
      } else {
        await api("/api/products", { method: "POST", body: JSON.stringify(body) });
      }
      await refreshWorkspace();
      closeModal();
      state.page = "stock";
      state.query = "";
      shell();
      renderContent();
      showToast(id ? "Product details saved." : "Product added to company stock.");
    } catch (error) {
      document.querySelector("#modal-error").textContent = error.message;
      if (submitButton) submitButton.disabled = false;
    }
    return;
  }

  if (form.id === "movement-form") {
    const body = Object.fromEntries(new FormData(form).entries());
    body.quantity = Number(body.quantity);
    try {
      await api(`/api/products/${encodeURIComponent(body.productId)}/movements`, { method: "POST", body: JSON.stringify(body) });
      await refreshWorkspace();
      closeModal();
      renderContent();
      showToast("Stock movement recorded.");
    } catch (error) {
      document.querySelector("#modal-error").textContent = error.message;
      if (submitButton) submitButton.disabled = false;
    }
    return;
  }

  if (form.id === "warehouse-form") {
    const body = Object.fromEntries(new FormData(form).entries());
    const id = form.dataset.id;
    try {
      if (id) await api(`/api/warehouses/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
      else await api("/api/warehouses", { method: "POST", body: JSON.stringify(body) });
      await refreshWorkspace();
      closeModal();
      renderContent();
      showToast(id ? "Warehouse updated." : "Warehouse added.");
    } catch (error) {
      document.querySelector("#modal-error").textContent = error.message;
      if (submitButton) submitButton.disabled = false;
    }
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeModal();
});

async function boot() {
  if (isAdminPortal) {
    await bootAdmin();
    return;
  }
  loadingPage();
  try {
    const result = await api("/api/session");
    if (!result.company) {
      authPage("login");
      return;
    }
    state.company = result.company;
    await loadWorkspace();
  } catch (error) {
    if (error.status === 401) authPage("login");
    else app.innerHTML = `<main class="error-state"><div><strong>Coglas Mini could not connect to the workspace.</strong><p>${escapeHtml(error.message)}</p><button class="secondary-button" data-action="reload">Try again</button></div></main>`;
  }
}

boot();
