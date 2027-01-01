# E-Commerce Platform

Monorepo for the e-commerce platform, managed with pnpm workspaces.

## Structure

```
apps/            customer-facing and internal frontends
  web/            storefront
  admin/          admin dashboard (Next.js, port 3001, admins only)
  api-gateway/    BFF / routing layer in front of services

services/        backend microservices
  users/          user accounts (Express + TypeScript + Prisma/Postgres) — implemented
  products/       product catalog — implemented
  cart/           shopping cart, calls products over HTTP — implemented
  orders/         checkout: calls cart over HTTP, publishes OrderCreated via SNS — implemented
  inventory/      owns stock: HTTP API (port 4005), consumes OrderCreated (decrements) and ProductChanged (creates/removes rows) — implemented
  notifications/  consumes OrderCreated over SQS, records order receipts — implemented
  recommendations/ semantic product search (Python/FastAPI + pgvector), consumes ProductChanged over SQS — implemented

packages/         shared code
  ui/             shared UI components
  shared-types/   shared TypeScript types
  eslint-config/  shared lint config

docker/           local infra (Postgres init scripts)
terraform/        LocalStack SQS/SNS topology (see "Local messaging" below)
docs/             architecture notes
```

## Requirements

- Node `>=20.12.0` (repo is pinned to `22.23.1` via `.nvmrc` — run `nvm use`)
- pnpm `10.12.1` (see `packageManager` in [package.json](package.json))
- Docker, for local Postgres and LocalStack
- Terraform `>= 1.5`, for provisioning the local SQS/SNS topology (`brew install hashicorp/tap/terraform` — plain `brew install terraform` no longer works since HashiCorp pulled it from `homebrew-core`)
- Python `>=3.11`, for `recommendations` only — every other service is Node. **On Intel Macs specifically, use Python 3.12, not 3.13**: `torch` (a `sentence-transformers` dependency) has no macOS x86_64 wheel past version 2.2.2, which doesn't support 3.13. `brew install python@3.12` if you don't already have it. See `services/recommendations/pyproject.toml` for the exact dependency versions this pins to work around it (also affects `numpy`/`scipy`/`transformers`, all pinned narrowly to that platform).
- **`apps/web` is pinned to TypeScript `^6`, not `^7.0.2` like every other package.** `typescript-eslint` has no support for TypeScript 7 yet (tracked upstream: [typescript-eslint#10940](https://github.com/typescript-eslint/typescript-eslint/issues/10940), blocked on TypeScript exposing a stable API for the new Go-based compiler). `apps/web` is the only package that runs ESLint's type-aware rules against its own source in this repo, so it's the only one affected. Revisit this pin once typescript-eslint adds support.

## Setup

```bash
nvm use               # match the Node version this repo is tested against
pnpm install           # install all workspace packages
pnpm docker:up         # start Postgres + LocalStack (see docker-compose.yml)
pnpm infra:apply       # provision the SQS/SNS topology into the now-running LocalStack
```

Everything listens on `127.0.0.1` only: the services, the shop and admin app, and Docker's Postgres and LocalStack ports. Other devices on your network can't reach them. The database uses a dev password, so that matters. To try the shop from a phone on the same network, start just the shop with `pnpm --dir apps/web exec next start -H 0.0.0.0` for that session. The browser only ever talks to the shop, and the shop calls the services from the server, so they can stay local. Each service also reads a `HOST` setting (default `127.0.0.1`) if one ever needs opening up.

### Service tokens

The services only answer our own callers. Each caller (the shop, the admin app, and the `orders`, `cart` and `recommendations` services) has its own secret token, sent in an `X-Service-Token` header. Only `/health` is open; anything else without a valid token gets 401.

- **Which callers a service accepts:** `API_TOKENS` in that service's `.env`, as `caller:token` pairs, e.g. `API_TOKENS="shop:…,admin:…"`. A service refuses to start without it.
- **What each caller sends:** `SERVICE_TOKEN` in its own `.env` (or `.env.local` for the apps).
- **Who may do what:** each route says which callers may use it (see the `routes/` files); anyone else gets 403. For example, only the admin app can change products, set stock, list every order, or ship one; the shop handles sign-up, carts and the shopper's own orders; `orders` may only read and clear carts. A cancellation is recorded as the customer's or the shop's according to which app asked.

The `.env.example` files hold matching dev tokens, so a fresh checkout works as is. They contain `not-secret`, and a service running with `NODE_ENV=production` refuses them. To make new ones: `openssl rand -base64 32`, then put the same value in the caller's `SERVICE_TOKEN` and in the `API_TOKENS` of every service it calls. To call a service by hand, pass the admin app's token, e.g. `curl -H "X-Service-Token: $TOKEN" localhost:4002/products`.

`recommendations`' own API (search) isn't locked yet: it's read-only over the public catalogue.

Then, per service (example: `users`):

```bash
cd services/users
cp .env.example .env
pnpm prisma:migrate    # create tables
pnpm dev               # start with live reload
```

`recommendations` is Python, not Node, so its setup is different — no `pnpm`, no Prisma migrations (tables are created via SQLAlchemy `create_all()` at startup, by either `main.py` or `worker.py`, whichever runs first):

```bash
cd services/recommendations
python3.12 -m venv .venv        # 3.12, not 3.13 — see Requirements above
source .venv/bin/activate
pip install -e ".[dev]"
cp .env.example .env
uvicorn src.main:app --reload --port 4007   # the search HTTP API
python -m src.worker                        # separately: the ProductChanged consumer
```

### Admin dashboard (`apps/admin`)

A separate Next.js app on port 3001, only for accounts with the `ADMIN` role. It has its own login and its own `admin_session` cookie; a shop login never grants access. Manages products (add, edit, delete) and their stock, lists every order (newest first, 50 per page) and shows stock levels lowest first. Needs the `users`, `products`, `inventory` and `orders` services running.

```bash
cd apps/admin
cp .env.local.example .env.local
pnpm dev                                    # http://localhost:3001
```

Roles can't be changed through any API. To give an existing account admin access (or take it away):

```bash
cd services/users
pnpm make-admin someone@example.com           # grant
pnpm make-admin someone@example.com --revoke  # revoke
```

### Stock

The `inventory` service owns stock (ECOM-30): the shop and admin app read and set it through inventory's HTTP API (`pnpm dev`, port 4005), and its worker (`pnpm worker:dev`) creates a product's stock row when the product is created and decrements stock when an order is placed. `products` no longer stores stock.

**One-time step on an existing database** (anywhere set up before ECOM-30): copy the old `products.stock` values into inventory, with the inventory worker running (or start it afterwards; the events wait in its queue):

```bash
cd services/products
pnpm backfill-stock
```

It's safe to run more than once: inventory only creates stock rows that don't exist yet.

## Root scripts

| Script             | What it does                                      |
| ------------------ | -------------------------------------------------- |
| `pnpm build`        | Runs `build` in every workspace package that has one |
| `pnpm test`         | Runs `test:unit` in every service, in parallel — see [Running tests](#running-tests) |
| `pnpm test:integration` | Runs `test:integration` in every service, sequentially — see [Running tests](#running-tests) |
| `pnpm test:all`     | Runs `pnpm test` then `pnpm test:integration` |
| `pnpm test:e2e`     | Runs the browser tests in `e2e/` (see [Browser tests](#browser-tests-e2e)) |
| `pnpm typecheck`    | Runs `typecheck` in every workspace package that has one |
| `pnpm lint`         | Runs `lint` in every workspace package that has one (currently `apps/web`) |
| `pnpm docker:up`    | Starts local infra (Postgres + LocalStack) in the background |
| `pnpm docker:down`  | Stops local infra                                   |
| `pnpm docker:logs`  | Tails the Postgres container logs                   |
| `pnpm docker:reset` | Stops local infra and wipes its data volume          |
| `pnpm infra:apply`  | Provisions the SQS/SNS topology into LocalStack (`terraform apply`) |
| `pnpm infra:destroy`| Tears down the SQS/SNS topology (`terraform destroy`) |

Each app/service/package that implements a script (build/test/typecheck/dev) defines it in its own `package.json`; `pnpm -r` skips workspace members that don't define it.

## Running tests

- `pnpm test` (root) — runs every service's **unit tests** in parallel. Fast, safe to run anytime.
- `pnpm test:integration` (root) — runs every service's **integration tests sequentially**, not in parallel. Several integration tests (`orders`, `inventory`) interact with the same real LocalStack SQS queue; running them concurrently can cause one test to consume or purge a message another test is asserting on, producing an intermittent false failure that is not a real product bug (see ECOM-14c).
- **Integration tests won't empty a queue unless told to.** Several need an empty queue to start from. They purge it only when `ALLOW_QUEUE_PURGE=1` is set (CI sets it, on a brand-new LocalStack); otherwise, if the queue holds anything, they stop with a message instead of deleting it, since locally that could be real orders waiting for a worker. Only set it locally when you know nothing real is queued (e.g. right after `pnpm docker:reset` and `pnpm infra:apply`).
- `pnpm test:all` (root) — runs both, in the correct order.
- Within a single service (e.g. `cd services/orders && pnpm test`), unit and integration tests always run together safely — the collision only happens *across* services sharing infra, run in parallel.
- `recommendations` (Python): `cd services/recommendations && python -m pytest`. Its tests use their own `recommendations_test_db`, never the dev `recommendations_db`; `src/tests/conftest.py` creates it (with the `vector` extension) on first run and empties `product_embeddings` at the start of each run. Override with `TEST_DATABASE_URL` (the database name must contain `test`).

### Browser tests (`e2e/`)

Playwright tests for the shop and admin app, end to end against the real services: browsing, cart, stock checks, guest checkout, accounts and order history, two shoppers racing for the last items (one confirmed, one rejected), and the admin's access rules, product management and stock page. Search isn't covered (it needs the Python service and its model; it has its own tests).

```bash
pnpm docker:up && pnpm infra:apply    # Postgres + LocalStack with the queues
(cd apps/web && pnpm build) && (cd apps/admin && pnpm build)
(cd e2e && pnpm install-browsers)     # once; skip on older macOS (see below)
pnpm test:e2e
```

Playwright starts any service or app that isn't already running (and stops what it started), plus the `inventory` and `orders` workers. Each test creates its own products and accounts through the APIs and deletes them afterwards, so your own products' stock is never touched; orders can't be deleted through any API, so the test orders stay in `orders_db`. Locally the tests run in the installed Google Chrome, because Playwright's bundled Chromium doesn't support older macOS (13); in CI they use the bundled Chromium. `pnpm --dir e2e test:e2e:ui` opens Playwright's UI mode.

### CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every pull request and on pushes to `main`, against a pgvector Postgres on port 5433 (so the `.env.example` files work as-is):

- **Node:** `pnpm typecheck`, `pnpm lint`, `pnpm build`, then `prisma migrate deploy` for each service and `pnpm test` (unit tests).
- **Recommendations:** `pytest`, minus the two tests that need LocalStack and a running `products` service.
- **Integration:** a fresh LocalStack with the Terraform topology applied, then `pnpm test:integration` and those two Python tests (with `ALLOW_QUEUE_PURGE=1`).
- **Browser tests:** the same fresh Postgres and LocalStack, the shop and admin app built, then `pnpm test:e2e` in Playwright's Chromium. On failure the HTML report and traces are kept as a build artifact for 7 days.


## Local messaging (LocalStack)

LocalStack emulates SQS/SNS on `http://localhost:4566`. Resources are provisioned declaratively via Terraform ([terraform/](terraform/)) — run `pnpm infra:apply` after `pnpm docker:up` (LocalStack has to already be running; Terraform is just an AWS API client pointed at it):

| Resource | Name | Purpose |
| --- | --- | --- |
| SNS Topic | `local-orders-order-placed-topic` | Published to by `orders` when a checkout completes |
| SQS Queue | `local-inventory-order-placed-queue` | Consumed by `inventory` to deduct stock |
| SQS Queue (DLQ) | `local-inventory-order-placed-dlq` | Failed inventory processing jobs (after 3 receives) |
| SQS Queue | `local-email-order-placed-queue` | Consumed by `notifications` to record order receipts |
| SQS Queue (DLQ) | `local-email-order-placed-dlq` | Failed notification processing jobs (after 3 receives) |
| SNS Topic | `local-products-product-changed-topic` | Published to by `products` on create/update/delete |
| SQS Queue | `local-recommendations-product-changed-queue` | Consumed by `recommendations` to keep embeddings in sync |
| SQS Queue (DLQ) | `local-recommendations-product-changed-dlq` | Failed embedding upserts/deletes (after 3 receives) |
| SQS Queue | `local-inventory-product-changed-queue` | Consumed by `inventory` to create/remove a product's stock row |
| SQS Queue (DLQ) | `local-inventory-product-changed-dlq` | Failed stock row creates/removes (after 3 receives) |
| SNS Topic | `local-inventory-stock-result-topic` | Published to by `inventory` with each order's outcome: reserved or rejected |
| SQS Queue | `local-orders-stock-result-queue` | Consumed by `orders` to move each order to CONFIRMED or REJECTED |
| SNS Topic | `local-orders-order-cancelled-topic` | Published by `orders` when a confirmed order is cancelled |
| SQS Queue | `local-inventory-order-cancelled-queue` | Consumed by `inventory` to return a cancelled order's stock |
| SQS Queue (DLQ) | `local-inventory-order-cancelled-dlq` | Failed stock returns (after 3 receives) |
| SQS Queue (DLQ) | `local-orders-stock-result-dlq` | Failed status updates (after 3 receives) |

`local-orders-order-placed-topic` fans out to both the inventory and email queues with raw message delivery enabled (consumers get the plain event JSON, not an SNS-wrapped envelope). `orders` publishes; `inventory` and `notifications` each run a worker (`pnpm worker:dev`) that long-polls its own queue.

`inventory` answers every `OrderCreated` on `local-inventory-stock-result-topic`: `reserved` (stock decremented for every item) or `rejected` (nothing decremented; lists what was short). Running out of stock is a normal outcome, not an error, so those orders don't end up in the DLQ. The outcome is stored per order, so a repeat delivery re-announces it without touching stock again. `orders` runs a worker too (`pnpm worker:dev`) that moves each order from `PENDING` to `CONFIRMED` or `REJECTED` (keeping the shortages); only a `PENDING` order changes, so duplicates are harmless.

After that, an admin ships a `CONFIRMED` order from its page in the admin app (carrier and tracking number; `POST /orders/:id/ship`) and later marks it delivered (`POST /orders/:id/deliver`). Each step only applies from the status before it, so a stale page or a double click gets a 409 instead of changing the order twice. The shop's order page shows the tracking details.

A `CONFIRMED` order can instead be cancelled, by the shopper from their order page or by an admin (`POST /orders/:id/cancel` with `by`). `PENDING` orders can't be cancelled; that state only lasts seconds, and waiting means the stock has definitely been reserved. `orders` changes the status and publishes `OrderCancelled` (with the items) in one transaction, so if the publish fails nothing changes and the cancel can be retried. `inventory` moves the reservation from `RESERVED` to `RELEASED` and adds the stock back in one transaction, so a repeat delivery returns nothing extra.

`local-products-product-changed-topic` fans out to two queues the same way. `products` publishes on every create/update/delete. `inventory`'s worker creates a stock row on `created` (with the product's `initialStock`, never overwriting an existing row) and removes it on `deleted`. `recommendations` runs a Python consumer (`python -m src.worker` — this service isn't Node, so no `pnpm worker:dev`) that keeps `product_embeddings` in sync in real time. `scripts/ingest_products.py` is a separate backfill/recovery tool for seeding or repairing the embedding index, not part of this real-time flow — see its own docstring.

**`OrderCreated` payload** (published by `services/orders/src/clients/sns.client.ts`):

```json
{
  "orderId": "uuid",
  "userId": "uuid",
  "total": "25.25",
  "items": [{ "productId": "uuid", "quantity": 2, "price": "10.00" }]
}
```

**`ProductChanged` payload** (published by `services/products/src/clients/sns.client.ts`) — a discriminated union on `eventType`; `name`/`description` only appear on `created`/`updated` (that's what gets embedded), since removing an embedding only needs `productId`:

```json
// created / updated (initialStock only on created, for inventory)
{
  "eventType": "created",
  "productId": "uuid",
  "name": "string",
  "description": "string",
  "initialStock": 25
}

// deleted
{
  "eventType": "deleted",
  "productId": "uuid"
}
```

**`StockResult` payload** (published by `services/inventory/src/clients/sns.client.ts`) — a discriminated union on `eventType`; `available` is 0 for a product with no stock record:

```json
// reserved
{ "eventType": "reserved", "orderId": "uuid" }

// rejected
{
  "eventType": "rejected",
  "orderId": "uuid",
  "shortages": [{ "productId": "uuid", "requested": 3, "available": 1 }]
}
```

To connect from a service, point the AWS SDK at LocalStack with dummy credentials — same pattern across all the Node clients:

```ts
new SNSClient({
  endpoint: "http://localhost:4566",
  region: "us-east-1",
  credentials: { accessKeyId: "test", secretAccessKey: "test" },
});
```

`recommendations` is Python, so it uses `boto3` instead of the AWS SDK for JS:

```python
boto3.client(
    "sqs",
    endpoint_url="http://localhost:4566",
    region_name="us-east-1",
    aws_access_key_id="test",
    aws_secret_access_key="test",
)
```

To inspect resources manually: `docker exec e-commerce-localstack awslocal sqs list-queues --region us-east-1` (swap `sqs` for `sns` as needed).

## Contributing

- Use the pull request template in [.github/pull_request_template.md](.github/pull_request_template.md) when opening a PR.
- Record architectural decisions in [adr/README.md](adr/README.md) and add new ADRs under [adr](adr).
