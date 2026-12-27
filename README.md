# Coglas Mini — Company stock control

Coglas Mini helps a company organize products and stock across its warehouses. Each company creates its own account and gets a private inventory workspace.

## Run locally

Requires Node.js 20.19 or later.

```powershell
cd backend
npm ci
npm start
```

Open [http://localhost:3000](http://localhost:3000). Set `PORT` to choose another port. `npm run dev` starts Node's watch mode. Without `MONGODB_URI`, local development uses `backend/data/warehouse.json`.

Run the backend tests from the project root with:

```powershell
npm test --prefix backend
```

## Use MongoDB Atlas

1. Create an Atlas cluster and database user, then copy its application connection string.
2. Add the connection string as the secret environment variable `MONGODB_URI` on your host. Do not commit it or paste it into source files.
3. Set `MONGODB_DB` to `coglas_mini` (or your preferred database name) and set `NODE_ENV` to `production`.
4. Add the hosting server's outbound IP to the Atlas network access list, or use Atlas's private networking option.

The app refuses to start in production without `MONGODB_URI`. It stores company workspaces in the `companies` collection, stock history in `stock_movements`, and the platform admin hash in `platform_admins`. On its first connection to an empty database, it migrates `backend/data/warehouse.json` if that file is present. To migrate your existing local account and inventory, start the app once with `MONGODB_URI` set before deploying; the local file is ignored by Git. Existing Atlas data is not overwritten by this migration.

Create a company workspace from the sign-in page. New workspaces start with a main warehouse; add products with SKUs, shelf/bin locations, units, starting quantities, low-stock alerts, and unit costs.

The company app is at `/`. The separate platform admin console is at `/admin` and lists company accounts with warehouse and stock totals. On first startup, the app prints a one-time administrator password in the server log unless `MERK_ADMIN_PASSWORD` is set. Configure unique `MERK_ADMIN_EMAIL` and `MERK_ADMIN_PASSWORD` values as secrets before the first production startup, then change the password from the admin console. Admin and company sessions use separate cookies.

## Inventory features

- Private company accounts with sign-up, sign-in, sign-out, and company-scoped inventory
- Product and SKU management with categories, units, warehouse locations, and cost
- Multiple warehouses per company
- Track the same SKU independently in different warehouses
- Receive, issue, and adjust stock, with safeguards against negative inventory
- Low-stock alerts, on-hand totals, stock valuation, and warehouse summaries
- Search, stock-level filters, and CSV export
- Stock movement history with balances, notes, and references

## API

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/session`
- `POST /api/admin/auth/login`
- `POST /api/admin/auth/logout`
- `GET /api/admin/session`
- `POST /api/admin/auth/password`
- `GET /api/admin/overview`
- `GET /api/admin/companies`
- `GET /api/overview`
- `GET /api/products?q=&warehouseId=&stockStatus=`
- `POST /api/products`
- `PATCH /api/products/:id`
- `DELETE /api/products/:id`
- `POST /api/products/:id/movements`
- `GET /api/movements?productId=&type=`
- `GET /api/warehouses`
- `POST /api/warehouses`
- `PATCH /api/warehouses/:id`
- `DELETE /api/warehouses/:id`

## Local data and deployment

Without MongoDB configured, company workspaces, stock, and the salted password hashes for the platform admin are stored in `backend/data/warehouse.json`. A SKU can have a separate stock entry and shelf/bin location in each warehouse. Session cookies are HTTP-only and expire after 12 hours. Sessions are held in memory, so restarting the server signs users out and requires users to sign in again.

For production, use Atlas backups, HTTPS, and a durable session store if you run more than one server instance. Set `MERK_DATA_DIR` to change the local JSON directory.

## Project structure

- `frontend/` — browser interface
- `backend/server.js/index.js` — Express API and static frontend server
- `backend/server.js/index.test.js` — backend integration tests
- `backend/data/warehouse.json` — local-only development data; excluded from Git
- `.github/workflows/test.yml` — runs backend tests on pushes and pull requests
