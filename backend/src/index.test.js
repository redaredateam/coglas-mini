const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");

const serverPath = path.join(__dirname, "index.js");
let serverProcess;
let dataDirectory;
let baseUrl;

async function freePort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const { port } = probe.address();
  await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function request(route, { method = "GET", body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = cookie;
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const payload = response.status === 204 ? null : await response.json();
  const setCookie = response.headers.get("set-cookie");
  return {
    status: response.status,
    payload,
    cookie: setCookie ? setCookie.split(";")[0] : cookie
  };
}

before(async () => {
  dataDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "merk-stock-test-"));
  const port = await freePort();
  baseUrl = `http://127.0.0.1:${port}`;
  serverProcess = spawn(process.execPath, [serverPath], {
    env: {
      ...process.env,
      PORT: String(port),
      MERK_DATA_DIR: dataDirectory,
      MERK_ADMIN_EMAIL: "admin@merk-test.example",
      MERK_ADMIN_PASSWORD: "test-admin-password-1",
      NODE_ENV: "test"
    },
    stdio: "ignore"
  });
  for (let attempt = 0; attempt < 40; attempt++) {
    if (serverProcess.exitCode !== null) throw new Error(`Test server exited with code ${serverProcess.exitCode}.`);
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error("Test server did not become ready.");
});

after(async () => {
  if (serverProcess && serverProcess.exitCode === null) {
    const exited = once(serverProcess, "exit");
    serverProcess.kill();
    await exited;
  }
  if (dataDirectory) await fs.rm(dataDirectory, { recursive: true, force: true });
});

test("company accounts have isolated inventory and auditable stock movements", async () => {
  assert.equal((await request("/api/overview")).status, 401);
  assert.equal((await request("/api/admin/overview")).status, 401);

  const firstSignup = await request("/api/auth/register", {
    method: "POST",
    body: { companyName: "Northwind Parts", email: "owner@northwind.example", password: "warehouse-pass-1" }
  });
  assert.equal(firstSignup.status, 201);
  const firstCookie = firstSignup.cookie;
  const firstWarehouse = await request("/api/warehouses", { cookie: firstCookie });
  assert.equal(firstWarehouse.status, 200);
  assert.equal(firstWarehouse.payload.length, 1);

  const productResponse = await request("/api/products", {
    method: "POST",
    cookie: firstCookie,
    body: {
      sku: "BEAR-104",
      name: "Ball bearing",
      category: "Components",
      unit: "pcs",
      warehouseId: firstWarehouse.payload[0].id,
      location: "A-01-04",
      initialStock: 5.5,
      minStock: 2,
      unitCost: 3.25
    }
  });
  assert.equal(productResponse.status, 201);
  const product = productResponse.payload;
  assert.equal(product.onHand, 5.5);
  assert.equal(product.warehouseName, "Main warehouse");

  const receipt = await request(`/api/products/${product.id}/movements`, {
    method: "POST",
    cookie: firstCookie,
    body: { type: "received", quantity: 0.5, note: "Supplier delivery" }
  });
  assert.equal(receipt.status, 201);
  assert.equal(receipt.payload.product.onHand, 6);

  const issue = await request(`/api/products/${product.id}/movements`, {
    method: "POST",
    cookie: firstCookie,
    body: { type: "issued", quantity: 2 }
  });
  assert.equal(issue.status, 201);
  assert.equal(issue.payload.product.onHand, 4);

  const adjustment = await request(`/api/products/${product.id}/movements`, {
    method: "POST",
    cookie: firstCookie,
    body: { type: "adjustment", quantity: -3 }
  });
  assert.equal(adjustment.status, 201);
  assert.equal(adjustment.payload.product.onHand, 1);
  assert.equal(adjustment.payload.movement.warehouseName, "Main warehouse");

  const oversell = await request(`/api/products/${product.id}/movements`, {
    method: "POST",
    cookie: firstCookie,
    body: { type: "issued", quantity: 2 }
  });
  assert.equal(oversell.status, 409);
  const overview = await request("/api/overview", { cookie: firstCookie });
  assert.equal(overview.payload.metrics.lowStock, 1);
  assert.equal(overview.payload.metrics.products, 1);
  assert.equal(overview.payload.metrics.unitsOnHand, 1);
  assert.equal(overview.payload.metrics.stockValue, 3.25);

  const secondWarehouse = await request("/api/warehouses", {
    method: "POST",
    cookie: firstCookie,
    body: { name: "Overflow storage", location: "North site" }
  });
  assert.equal(secondWarehouse.status, 201);
  const secondLocationStock = await request("/api/products", {
    method: "POST",
    cookie: firstCookie,
    body: {
      sku: "BEAR-104",
      name: "Ball bearing",
      category: "Components",
      unit: "pcs",
      warehouseId: secondWarehouse.payload.id,
      location: "B-02-01",
      initialStock: 4,
      minStock: 1,
      unitCost: 3.25
    }
  });
  assert.equal(secondLocationStock.status, 201);
  const duplicateInWarehouse = await request("/api/products", {
    method: "POST",
    cookie: firstCookie,
    body: {
      sku: "BEAR-104",
      name: "Ball bearing",
      category: "Components",
      unit: "pcs",
      warehouseId: secondWarehouse.payload.id,
      location: "B-02-02",
      initialStock: 0
    }
  });
  assert.equal(duplicateInWarehouse.status, 409);
  const companyOverview = await request("/api/overview", { cookie: firstCookie });
  assert.equal(companyOverview.payload.metrics.products, 1);
  assert.equal(companyOverview.payload.metrics.unitsOnHand, 5);
  assert.equal(companyOverview.payload.metrics.stockValue, 16.25);

  const secondSignup = await request("/api/auth/register", {
    method: "POST",
    body: { companyName: "Contoso Supply", email: "owner@contoso.example", password: "warehouse-pass-2" }
  });
  assert.equal(secondSignup.status, 201);
  const secondCookie = secondSignup.cookie;
  assert.deepEqual((await request("/api/products", { cookie: secondCookie })).payload, []);
  assert.deepEqual((await request("/api/movements", { cookie: secondCookie })).payload, []);
  assert.equal((await request(`/api/products/${product.id}`, { cookie: secondCookie })).status, 404);

  const foreignWarehouse = await request("/api/products", {
    method: "POST",
    cookie: secondCookie,
    body: {
      sku: "FOREIGN-1",
      name: "Foreign stock",
      category: "Parts",
      unit: "pcs",
      warehouseId: firstWarehouse.payload[0].id,
      location: "B-01",
      initialStock: 1
    }
  });
  assert.equal(foreignWarehouse.status, 400);

  const wrongPassword = await request("/api/auth/login", {
    method: "POST",
    body: { email: "owner@northwind.example", password: "not-the-password" }
  });
  assert.equal(wrongPassword.status, 401);

  const wrongAdminPassword = await request("/api/admin/auth/login", {
    method: "POST",
    body: { email: "admin@merk-test.example", password: "wrong-password" }
  });
  assert.equal(wrongAdminPassword.status, 401);
  const adminLogin = await request("/api/admin/auth/login", {
    method: "POST",
    body: { email: "admin@merk-test.example", password: "test-admin-password-1" }
  });
  assert.equal(adminLogin.status, 200);
  const adminCookie = adminLogin.cookie;
  const adminOverview = await request("/api/admin/overview", { cookie: adminCookie });
  assert.equal(adminOverview.status, 200);
  assert.equal(adminOverview.payload.companies, 2);
  assert.equal((await request("/api/admin/companies", { cookie: adminCookie })).payload.length, 2);
  assert.equal((await request("/api/products", { cookie: adminCookie })).status, 401);
  assert.equal((await request("/api/admin/overview", { cookie: firstCookie })).status, 401);
  const combinedCookies = `${firstCookie}; ${adminCookie}`;
  assert.equal((await request("/api/session", { cookie: combinedCookies })).payload.company.email, "owner@northwind.example");
  assert.equal((await request("/api/admin/session", { cookie: combinedCookies })).payload.admin.email, "admin@merk-test.example");

  const changePassword = await request("/api/admin/auth/password", {
    method: "POST",
    cookie: adminCookie,
    body: { currentPassword: "test-admin-password-1", newPassword: "test-admin-password-2" }
  });
  assert.equal(changePassword.status, 200);
  assert.equal((await request("/api/admin/auth/login", {
    method: "POST",
    body: { email: "admin@merk-test.example", password: "test-admin-password-1" }
  })).status, 401);
  assert.equal((await request("/api/admin/auth/login", {
    method: "POST",
    body: { email: "admin@merk-test.example", password: "test-admin-password-2" }
  })).status, 200);
  assert.equal((await request("/api/products", { cookie: combinedCookies })).status, 200);

  const signedOut = await request("/api/auth/logout", { method: "POST", cookie: secondCookie });
  assert.equal(signedOut.status, 204);
  assert.equal((await request("/api/session", { cookie: secondCookie })).payload.company, null);
});

test("production refuses to start without a MongoDB connection string", async () => {
  const env = { ...process.env, NODE_ENV: "production" };
  delete env.MONGODB_URI;
  const child = spawn(process.execPath, [serverPath], {
    env,
    stdio: ["ignore", "ignore", "pipe"]
  });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  const [exitCode] = await once(child, "exit");
  assert.equal(exitCode, 1);
  assert.match(stderr, /Set MONGODB_URI before starting Coglas Mini in production/);
});
