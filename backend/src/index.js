const express = require("express");
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { promisify } = require("node:util");
const { MongoClient } = require("mongodb");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.MERK_DATA_DIR
  ? path.resolve(process.env.MERK_DATA_DIR)
  : path.join(__dirname, "..", "data");
const DATA_FILE = path.join(DATA_DIR, "warehouse.json");
const MONGODB_DB = process.env.MONGODB_DB || "coglas_mini";
const FRONTEND_DIR = path.join(__dirname, "..", "..", "frontend");
const SESSION_COOKIE = "merk_session";
const ADMIN_SESSION_COOKIE = "merk_admin_session";
const SESSION_TTL = 12 * 60 * 60 * 1000;
const scrypt = promisify(crypto.scrypt);

let data;
let pendingWrite = Promise.resolve();
let mongoClient;
let companiesCollection;
let movementsCollection;
let adminsCollection;
const sessions = new Map();

async function writeLocalSnapshot(snapshot) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const temporaryFile = `${DATA_FILE}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(temporaryFile, snapshot, "utf8");
  await fs.rename(temporaryFile, DATA_FILE);
}

async function writeMongoSnapshot(company, newMovements, snapshot) {
  const session = mongoClient.startSession();
  try {
    await session.withTransaction(async () => {
      if (snapshot) {
        const companies = snapshot.companies.map(({ movements, ...item }) => item);
        if (companies.length) {
          await companiesCollection.bulkWrite(companies.map((item) => ({
            replaceOne: { filter: { id: item.id }, replacement: item, upsert: true }
          })), { session });
        }
        const movements = snapshot.companies.flatMap((item) =>
          item.movements.map((movement) => ({ ...movement, companyId: item.id }))
        );
        if (movements.length) {
          await movementsCollection.bulkWrite(movements.map((item) => ({
            replaceOne: { filter: { id: item.id }, replacement: item, upsert: true }
          })), { session });
        }
        if (snapshot.admin) {
          const admin = { ...snapshot.admin, _id: "platform-admin" };
          await adminsCollection.replaceOne({ _id: "platform-admin" }, admin, { upsert: true, session });
        }
        return;
      }

      const companyDocument = { ...company };
      delete companyDocument.movements;
      await companiesCollection.replaceOne({ id: company.id }, companyDocument, { upsert: true, session });
      if (newMovements.length) {
        const movements = newMovements.map((item) => ({ ...item, companyId: company.id }));
        await movementsCollection.bulkWrite(movements.map((item) => ({
          replaceOne: { filter: { id: item.id }, replacement: item, upsert: true }
        })), { session });
      }
    });
  } finally {
    await session.endSession();
  }
}

function persist(company = null, newMovements = []) {
  const snapshot = company ? null : structuredClone(data);
  const companySnapshot = company ? structuredClone(company) : null;
  const movementsSnapshot = structuredClone(newMovements);
  const localSnapshot = JSON.stringify(data, null, 2);
  const write = pendingWrite.catch(() => {}).then(async () => {
    if (companiesCollection) {
      await writeMongoSnapshot(companySnapshot, movementsSnapshot, snapshot);
    } else {
      await writeLocalSnapshot(localSnapshot);
    }
  });
  pendingWrite = write;
  return write;
}

async function readLocalData() {
  try {
    const localData = JSON.parse(await fs.readFile(DATA_FILE, "utf8"));
    if (!localData || !Array.isArray(localData.companies)) {
      throw new Error("Warehouse data file has an invalid format.");
    }
    localData.companies.forEach((company) => {
      if (!Array.isArray(company.movements)) company.movements = [];
    });
    return localData;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
}

async function loadData() {
  if (process.env.NODE_ENV === "production" && !process.env.MONGODB_URI) {
    throw new Error("Set MONGODB_URI before starting Coglas Mini in production.");
  }

  if (process.env.MONGODB_URI) {
    mongoClient = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
    await mongoClient.connect();
    const database = mongoClient.db(MONGODB_DB);
    companiesCollection = database.collection("companies");
    movementsCollection = database.collection("stock_movements");
    adminsCollection = database.collection("platform_admins");
    await Promise.all([
      companiesCollection.createIndex({ id: 1 }, { unique: true }),
      companiesCollection.createIndex({ email: 1 }, { unique: true }),
      movementsCollection.createIndex({ id: 1 }, { unique: true }),
      movementsCollection.createIndex({ companyId: 1, createdAt: -1 })
    ]);

    const [companyDocuments, adminDocument, movementDocuments] = await Promise.all([
      companiesCollection.find({}, { projection: { _id: 0 } }).toArray(),
      adminsCollection.findOne({ _id: "platform-admin" }),
      movementsCollection.find({}, { projection: { _id: 0 } }).toArray()
    ]);
    data = {
      companies: companyDocuments.map((company) => ({ ...company, movements: [] })),
      admin: adminDocument
        ? { email: adminDocument.email, passwordSalt: adminDocument.passwordSalt, passwordHash: adminDocument.passwordHash, createdAt: adminDocument.createdAt }
        : null
    };
    const companiesById = new Map(data.companies.map((company) => [company.id, company]));
    movementDocuments.forEach((movement) => {
      const company = companiesById.get(movement.companyId);
      if (company) company.movements.push(movement);
    });
    data.companies.forEach((company) => {
      company.movements.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    });

    if (!companyDocuments.length && !adminDocument) {
      const legacyData = await readLocalData();
      if (legacyData && (legacyData.companies.length || legacyData.admin)) {
        data = legacyData;
        await persist();
        console.log(`Migrated ${data.companies.length} company workspace(s) from local JSON to MongoDB.`);
      }
    }
  } else {
    data = await readLocalData() || { companies: [], admin: null };
  }

  if (!data.admin) {
    const email = (process.env.MERK_ADMIN_EMAIL || "admin@merk.local").trim().toLowerCase();
    const password = process.env.MERK_ADMIN_PASSWORD || crypto.randomBytes(24).toString("base64url");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error("MERK_ADMIN_EMAIL must be a valid email address.");
    }
    if (password.length < 8 || password.length > 128) {
      throw new Error("MERK_ADMIN_PASSWORD must be between 8 and 128 characters.");
    }
    const passwordSalt = crypto.randomBytes(16).toString("hex");
    const passwordHash = (await scrypt(password, passwordSalt, 64)).toString("hex");
    data.admin = { email, passwordSalt, passwordHash, createdAt: new Date().toISOString() };
    await persist();
    if (!process.env.MERK_ADMIN_PASSWORD) {
      console.log("One-time Coglas Mini admin sign-in:");
      console.log(`Email: ${email}`);
      console.log(`Password: ${password}`);
      console.log("Save this password; it will not be shown again.");
    }
  }
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function requiredText(value, label, maxLength = 120) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw httpError(400, `${label} is required and must be shorter than ${maxLength + 1} characters.`);
  }
  return value.trim();
}

function quantityValue(value, label, { allowZero = true } = {}) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 1_000_000_000 ||
      (!allowZero && number === 0) || Math.abs(Math.round(number * 1000) - number * 1000) > 0.000001) {
    throw httpError(400, `${label} must be a valid quantity with no more than 3 decimal places.`);
  }
  return number;
}

function rounded(number) {
  return Math.round((number + Number.EPSILON) * 1000) / 1000;
}

function parseCookies(header = "") {
  return Object.fromEntries(header.split(";").map((part) => {
    const separator = part.indexOf("=");
    if (separator === -1) return ["", ""];
    return [part.slice(0, separator).trim(), part.slice(separator + 1).trim()];
  }).filter(([key]) => key));
}

function createSession(identity, res, cookieName = SESSION_COOKIE) {
  const token = crypto.randomBytes(32).toString("base64url");
  sessions.set(token, { ...identity, expiresAt: Date.now() + SESSION_TTL });
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${cookieName}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL / 1000}${secure}`);
}

function clearSession(req, res, cookieName = SESSION_COOKIE) {
  const token = parseCookies(req.headers.cookie)[cookieName];
  if (token) sessions.delete(token);
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${cookieName}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
}

function passwordMatches(password, user) {
  return scrypt(password, user.passwordSalt, 64).then((hash) => {
    const savedHash = Buffer.from(user.passwordHash, "hex");
    return hash.length === savedHash.length && crypto.timingSafeEqual(hash, savedHash);
  });
}

function getCompany(req) {
  return data.companies.find((company) => company.id === req.companyId);
}

function requireCompany(req, res, next) {
  if (!req.companySession || !req.companyId || !getCompany(req)) {
    return res.status(401).json({ error: "Sign in to access this company workspace." });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.adminSession || !data.admin) {
    return res.status(401).json({ error: "Sign in as an administrator to access this console." });
  }
  next();
}

function findWarehouse(company, warehouseId) {
  return company.warehouses.find((warehouse) => warehouse.id === warehouseId);
}

function productView(company, product) {
  const warehouse = findWarehouse(company, product.warehouseId);
  return { ...product, warehouseName: warehouse ? warehouse.name : "Unassigned" };
}

function recordMovement(company, product, type, change, note = "", reference = "") {
  product.onHand = rounded(product.onHand + change);
  const movement = {
    id: crypto.randomUUID(),
    productId: product.id,
    productName: product.name,
    sku: product.sku,
    warehouseId: product.warehouseId,
    warehouseName: findWarehouse(company, product.warehouseId)?.name || "Unassigned",
    type,
    change,
    balance: product.onHand,
    note,
    reference,
    createdAt: new Date().toISOString()
  };
  company.movements.unshift(movement);
  return movement;
}

app.disable("x-powered-by");
app.use(express.json({ limit: "100kb" }));
app.use(express.static(FRONTEND_DIR));
app.use((req, res, next) => {
  const cookies = parseCookies(req.headers.cookie);
  const companySession = cookies[SESSION_COOKIE] && sessions.get(cookies[SESSION_COOKIE]);
  const adminSession = cookies[ADMIN_SESSION_COOKIE] && sessions.get(cookies[ADMIN_SESSION_COOKIE]);
  if (companySession && companySession.expiresAt > Date.now() && companySession.type === "company") {
    req.companySession = companySession;
    req.companyId = companySession.companyId;
  } else if (cookies[SESSION_COOKIE]) sessions.delete(cookies[SESSION_COOKIE]);
  if (adminSession && adminSession.expiresAt > Date.now() && adminSession.type === "admin") {
    req.adminSession = adminSession;
  } else if (cookies[ADMIN_SESSION_COOKIE]) sessions.delete(cookies[ADMIN_SESSION_COOKIE]);
  next();
});

app.get("/api/health", (req, res) => res.json({ status: "ok" }));

app.post("/api/auth/register", asyncRoute(async (req, res) => {
  const companyName = requiredText(req.body?.companyName, "Company name", 100);
  const email = requiredText(req.body?.email, "Email", 254).toLowerCase();
  const password = req.body?.password;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw httpError(400, "Enter a valid work email address.");
  }
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    throw httpError(400, "Password must be between 8 and 128 characters.");
  }
  if (data.companies.some((company) => company.email === email)) {
    throw httpError(409, "An account already exists for this email.");
  }

  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = (await scrypt(password, salt, 64)).toString("hex");
  if (data.companies.some((company) => company.email === email)) {
    throw httpError(409, "An account already exists for this email.");
  }
  const company = {
    id: crypto.randomUUID(),
    name: companyName,
    email,
    passwordSalt: salt,
    passwordHash,
    warehouses: [{
      id: crypto.randomUUID(),
      name: "Main warehouse",
      location: "",
      createdAt: new Date().toISOString()
    }],
    products: [],
    movements: [],
    createdAt: new Date().toISOString()
  };
  data.companies.push(company);
  await persist(company);
  createSession({ type: "company", companyId: company.id }, res);
  res.status(201).json({ company: { id: company.id, name: company.name, email: company.email } });
}));

app.post("/api/auth/login", asyncRoute(async (req, res) => {
  const email = requiredText(req.body?.email, "Email", 254).toLowerCase();
  const password = req.body?.password;
  if (typeof password !== "string" || password.length > 128) {
    throw httpError(400, "Enter your email and password.");
  }
  const company = data.companies.find((item) => item.email === email);
  if (!company) throw httpError(401, "Email or password is incorrect.");
  if (!(await passwordMatches(password, company))) {
    throw httpError(401, "Email or password is incorrect.");
  }
  createSession({ type: "company", companyId: company.id }, res);
  res.json({ company: { id: company.id, name: company.name, email: company.email } });
}));

app.post("/api/auth/logout", (req, res) => {
  clearSession(req, res);
  res.status(204).end();
});

app.get("/api/session", (req, res) => {
  if (!req.companySession || !req.companyId) return res.json({ company: null });
  const company = getCompany(req);
  if (!company) return res.json({ company: null });
  res.json({ company: { id: company.id, name: company.name, email: company.email } });
});

app.post("/api/admin/auth/login", asyncRoute(async (req, res) => {
  const email = requiredText(req.body?.email, "Email", 254).toLowerCase();
  const password = req.body?.password;
  if (!data.admin || email !== data.admin.email || typeof password !== "string" || password.length > 128 ||
      !(await passwordMatches(password, data.admin))) {
    throw httpError(401, "Administrator email or password is incorrect.");
  }
  createSession({ type: "admin" }, res, ADMIN_SESSION_COOKIE);
  res.json({ admin: { email: data.admin.email } });
}));

app.post("/api/admin/auth/logout", (req, res) => {
  clearSession(req, res, ADMIN_SESSION_COOKIE);
  res.status(204).end();
});

app.get("/api/admin/session", (req, res) => {
  res.json({ admin: req.adminSession && data.admin ? { email: data.admin.email } : null });
});

app.use("/api", (req, res, next) => {
  if (req.path.startsWith("/admin/")) return requireAdmin(req, res, next);
  return requireCompany(req, res, next);
});

app.post("/api/admin/auth/password", asyncRoute(async (req, res) => {
  const currentPassword = req.body?.currentPassword;
  const newPassword = req.body?.newPassword;
  if (typeof currentPassword !== "string" || !(await passwordMatches(currentPassword, data.admin))) {
    throw httpError(401, "Current administrator password is incorrect.");
  }
  if (typeof newPassword !== "string" || newPassword.length < 8 || newPassword.length > 128) {
    throw httpError(400, "New password must be between 8 and 128 characters.");
  }
  const passwordSalt = crypto.randomBytes(16).toString("hex");
  const passwordHash = (await scrypt(newPassword, passwordSalt, 64)).toString("hex");
  data.admin.passwordSalt = passwordSalt;
  data.admin.passwordHash = passwordHash;
  await persist();
  res.json({ updated: true });
}));

app.get("/api/admin/overview", (req, res) => {
  const companies = data.companies;
  const products = companies.flatMap((company) => company.products);
  const lowStock = products.filter((product) => product.onHand <= product.minStock);
  res.json({
    companies: companies.length,
    warehouses: companies.reduce((count, company) => count + company.warehouses.length, 0),
    products: companies.reduce((count, company) =>
      count + new Set(company.products.map((product) => product.sku.toLowerCase())).size, 0),
    unitsOnHand: rounded(products.reduce((sum, product) => sum + product.onHand, 0)),
    lowStock: lowStock.length
  });
});

app.get("/api/admin/companies", (req, res) => {
  res.json(data.companies.map((company) => ({
    id: company.id,
    name: company.name,
    email: company.email,
    createdAt: company.createdAt,
    warehouses: company.warehouses.length,
    products: new Set(company.products.map((product) => product.sku.toLowerCase())).size,
    unitsOnHand: rounded(company.products.reduce((sum, product) => sum + product.onHand, 0)),
    lowStock: company.products.filter((product) => product.onHand <= product.minStock).length
  })));
});

app.get("/api/overview", (req, res) => {
  const company = getCompany(req);
  const lowStock = company.products.filter((product) => product.onHand <= product.minStock);
  const unitsOnHand = rounded(company.products.reduce((sum, product) => sum + product.onHand, 0));
  const stockValue = company.products.reduce((sum, product) => sum + product.onHand * product.unitCost, 0);
  res.json({
    metrics: {
      products: new Set(company.products.map((product) => product.sku.toLowerCase())).size,
      unitsOnHand,
      stockValue: rounded(stockValue),
      lowStock: lowStock.length,
      warehouses: company.warehouses.length
    },
    lowStock: lowStock.slice(0, 6).map((product) => productView(company, product)),
    recentMovements: company.movements.slice(0, 8)
  });
});

app.get("/api/products", (req, res) => {
  const company = getCompany(req);
  const query = String(req.query.q || "").trim().toLowerCase();
  const warehouseId = String(req.query.warehouseId || "");
  const stockStatus = String(req.query.stockStatus || "");
  const products = company.products.filter((product) => {
    const searchable = [product.sku, product.name, product.category, product.location].join(" ").toLowerCase();
    const low = product.onHand <= product.minStock;
    return (!query || searchable.includes(query)) &&
      (!warehouseId || product.warehouseId === warehouseId) &&
      (!stockStatus || (stockStatus === "low" ? low : !low));
  }).map((product) => productView(company, product));
  res.json(products);
});

app.post("/api/products", asyncRoute(async (req, res) => {
  const company = getCompany(req);
  const sku = requiredText(req.body?.sku, "SKU", 50);
  const name = requiredText(req.body?.name, "Product name", 120);
  const category = requiredText(req.body?.category, "Category", 80);
  const unit = requiredText(req.body?.unit, "Unit", 24);
  const location = requiredText(req.body?.location, "Shelf or bin", 80);
  const warehouseId = requiredText(req.body?.warehouseId, "Warehouse", 64);
  if (!findWarehouse(company, warehouseId)) throw httpError(400, "Choose a warehouse in your company.");
  if (company.products.some((product) =>
    product.sku.toLowerCase() === sku.toLowerCase() && product.warehouseId === warehouseId
  )) {
    throw httpError(409, "That SKU already has a stock entry in this warehouse.");
  }
  const initialStock = quantityValue(req.body?.initialStock ?? 0, "Starting stock");
  const minStock = quantityValue(req.body?.minStock ?? 0, "Low stock alert");
  const unitCost = quantityValue(req.body?.unitCost ?? 0, "Unit cost");
  const product = {
    id: crypto.randomUUID(),
    sku,
    name,
    category,
    unit,
    warehouseId,
    location,
    onHand: 0,
    minStock,
    unitCost,
    createdAt: new Date().toISOString()
  };
  company.products.push(product);
  const openingMovement = initialStock > 0
    ? recordMovement(company, product, "received", initialStock, "Opening balance")
    : null;
  await persist(company, openingMovement ? [openingMovement] : []);
  res.status(201).json(productView(company, product));
}));

app.patch("/api/products/:id", asyncRoute(async (req, res) => {
  const company = getCompany(req);
  const product = company.products.find((item) => item.id === req.params.id);
  if (!product) return res.status(404).json({ error: "Product not found." });
  const body = req.body || {};
  const sku = body.sku === undefined ? product.sku : requiredText(body.sku, "SKU", 50);
  const warehouseId = body.warehouseId === undefined
    ? product.warehouseId
    : requiredText(body.warehouseId, "Warehouse", 64);
  if (!findWarehouse(company, warehouseId)) throw httpError(400, "Choose a warehouse in your company.");
  if (company.products.some((item) =>
    item.id !== product.id && item.sku.toLowerCase() === sku.toLowerCase() && item.warehouseId === warehouseId
  )) {
    throw httpError(409, "That SKU already has a stock entry in this warehouse.");
  }
  product.sku = sku;
  product.warehouseId = warehouseId;
  if (body.name !== undefined) product.name = requiredText(body.name, "Product name", 120);
  if (body.category !== undefined) product.category = requiredText(body.category, "Category", 80);
  if (body.unit !== undefined) product.unit = requiredText(body.unit, "Unit", 24);
  if (body.location !== undefined) product.location = requiredText(body.location, "Shelf or bin", 80);
  if (body.minStock !== undefined) product.minStock = quantityValue(body.minStock, "Low stock alert");
  if (body.unitCost !== undefined) product.unitCost = quantityValue(body.unitCost, "Unit cost");
  await persist(company);
  res.json(productView(company, product));
}));

app.delete("/api/products/:id", asyncRoute(async (req, res) => {
  const company = getCompany(req);
  const index = company.products.findIndex((item) => item.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: "Product not found." });
  const [product] = company.products.splice(index, 1);
  await persist(company);
  res.json({ id: product.id });
}));

app.post("/api/products/:id/movements", asyncRoute(async (req, res) => {
  const company = getCompany(req);
  const product = company.products.find((item) => item.id === req.params.id);
  if (!product) return res.status(404).json({ error: "Product not found." });
  const { type } = req.body || {};
  if (!["received", "issued", "adjustment"].includes(type)) {
    throw httpError(400, "Movement type must be received, issued, or adjustment.");
  }
  let change;
  if (type === "adjustment") {
    change = Number(req.body.quantity);
    if (!Number.isFinite(change) || Math.abs(change) > 1_000_000_000 ||
        Math.abs(Math.round(change * 1000) - change * 1000) > 0.000001 || change === 0) {
      throw httpError(400, "Adjustment must be a non-zero quantity with no more than 3 decimal places.");
    }
  } else {
    change = quantityValue(req.body.quantity, "Quantity", { allowZero: false });
    if (type === "issued") change = -change;
  }
  if (rounded(product.onHand + change) < 0) {
    throw httpError(409, "This movement would make stock negative.");
  }
  const note = req.body.note === undefined || req.body.note === "" ? "" : requiredText(req.body.note, "Note", 200);
  const reference = req.body.reference === undefined || req.body.reference === "" ? "" : requiredText(req.body.reference, "Reference", 80);
  const movement = recordMovement(company, product, type, rounded(change), note, reference);
  await persist(company, [movement]);
  res.status(201).json({ product: productView(company, product), movement });
}));

app.get("/api/movements", (req, res) => {
  const company = getCompany(req);
  const productId = String(req.query.productId || "");
  const type = String(req.query.type || "");
  res.json(company.movements.filter((movement) =>
    (!productId || movement.productId === productId) && (!type || movement.type === type)
  ));
});

app.get("/api/warehouses", (req, res) => {
  const company = getCompany(req);
  res.json(company.warehouses.map((warehouse) => ({
    ...warehouse,
    productCount: company.products.filter((product) => product.warehouseId === warehouse.id).length,
    unitsOnHand: rounded(company.products.filter((product) => product.warehouseId === warehouse.id)
      .reduce((sum, product) => sum + product.onHand, 0))
  })));
});

app.post("/api/warehouses", asyncRoute(async (req, res) => {
  const company = getCompany(req);
  const warehouse = {
    id: crypto.randomUUID(),
    name: requiredText(req.body?.name, "Warehouse name", 100),
    location: req.body?.location === undefined || req.body.location === ""
      ? ""
      : requiredText(req.body.location, "Warehouse location", 150),
    createdAt: new Date().toISOString()
  };
  company.warehouses.push(warehouse);
  await persist(company);
  res.status(201).json({ ...warehouse, productCount: 0, unitsOnHand: 0 });
}));

app.patch("/api/warehouses/:id", asyncRoute(async (req, res) => {
  const company = getCompany(req);
  const warehouse = findWarehouse(company, req.params.id);
  if (!warehouse) return res.status(404).json({ error: "Warehouse not found." });
  if (req.body.name !== undefined) warehouse.name = requiredText(req.body.name, "Warehouse name", 100);
  if (req.body.location !== undefined) {
    warehouse.location = req.body.location === "" ? "" : requiredText(req.body.location, "Warehouse location", 150);
  }
  await persist(company);
  res.json(warehouse);
}));

app.delete("/api/warehouses/:id", asyncRoute(async (req, res) => {
  const company = getCompany(req);
  const warehouse = findWarehouse(company, req.params.id);
  if (!warehouse) return res.status(404).json({ error: "Warehouse not found." });
  if (company.warehouses.length === 1) throw httpError(409, "Keep at least one warehouse in your company.");
  if (company.products.some((product) => product.warehouseId === warehouse.id)) {
    throw httpError(409, "Move or remove this warehouse's products before deleting it.");
  }
  company.warehouses = company.warehouses.filter((item) => item.id !== warehouse.id);
  await persist(company);
  res.json({ id: warehouse.id });
}));

app.get("/api/*", (req, res) => res.status(404).json({ error: "API endpoint not found." }));
app.get("*", (req, res, next) => {
  res.sendFile(path.join(FRONTEND_DIR, "index.html"), (error) => {
    if (error) next(error);
  });
});
app.use((error, req, res, next) => {
  console.error(error);
  if (res.headersSent) return next(error);
  res.status(error.status || 500).json({
    error: error.status ? error.message : "An unexpected server error occurred."
  });
});

loadData().then(() => {
  app.listen(PORT, () => console.log(`Coglas Mini Warehouse is running at http://localhost:${PORT}`));
}).catch((error) => {
  console.error("Unable to initialize warehouse data:", error);
  process.exitCode = 1;
});
