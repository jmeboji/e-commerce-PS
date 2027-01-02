import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { test as base, expect, type Page } from "@playwright/test";

export const SHOP = "http://localhost:3000";
export const ADMIN = "http://localhost:3001";
const USERS = "http://localhost:4001";
const PRODUCTS = "http://localhost:4002";
const INVENTORY = "http://localhost:4005";

// The services only answer our own apps (ECOM-39). Test data is set up the
// way the apps would do it, with the same tokens the running apps use:
// sign-up as the shop, everything else as the admin app.
function appToken(app: "web" | "admin"): string {
  const token = parseEnv(readFileSync(`../apps/${app}/.env.local`, "utf-8")).SERVICE_TOKEN;
  if (!token) throw new Error(`No SERVICE_TOKEN in apps/${app}/.env.local`);
  return token;
}
const TOKENS = { shop: appToken("web"), admin: appToken("admin") };

async function call(url: string, method: string, body?: unknown, as: keyof typeof TOKENS = "admin") {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json", "X-Service-Token": TOKENS[as] },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok && res.status !== 404) throw new Error(`${method} ${url} -> ${res.status}: ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

export interface TestProduct {
  id: string;
  name: string;
  sku: string;
}

export interface TestUser {
  id: string;
  name: string;
  email: string;
  password: string;
}

// Test data each test creates through the services' APIs, deleted after
// the test (deleting a product also removes its stock row). Orders can't
// be deleted through any API, so a test's orders stay behind.
class TestData {
  private products: string[] = [];
  private users: string[] = [];

  async product(name: string, { price = 10, stock = 10 }: { price?: number; stock?: number } = {}): Promise<TestProduct> {
    const sku = `E2E-${randomUUID().slice(0, 8).toUpperCase()}`;
    const product = (await call(`${PRODUCTS}/products`, "POST", { name, description: `${name} (browser test)`, price, sku, stock })) as {
      id: string;
    };
    this.products.push(product.id);
    // Set directly as well: the created event gives inventory the same
    // number a moment later, and never overwrites an existing row.
    await this.setStock(product.id, stock);
    return { id: product.id, name, sku };
  }

  async setStock(productId: string, stock: number) {
    await call(`${INVENTORY}/inventory/${productId}`, "PUT", { stock });
  }

  async stock(productId: string): Promise<number | null> {
    const row = (await call(`${INVENTORY}/inventory/${productId}`, "GET")) as { stock?: number } | null;
    return row?.stock ?? null;
  }

  async user(name: string, { admin = false } = {}): Promise<TestUser> {
    const email = `e2e-${randomUUID().slice(0, 8)}@example.com`;
    const password = "correct-horse-battery";
    const user = (await call(`${USERS}/users`, "POST", { name, email, password }, "shop")) as { id: string };
    this.users.push(user.id);
    if (admin) {
      // The only way to make an admin; no API sets roles.
      execFileSync("pnpm", ["-s", "make-admin", email], { cwd: "../services/users" });
    }
    return { id: user.id, name, email, password };
  }

  async cleanUp() {
    for (const id of this.products.splice(0)) await call(`${PRODUCTS}/products/${id}`, "DELETE");
    for (const id of this.users.splice(0)) await call(`${USERS}/users/${id}`, "DELETE");
  }
}

export const test = base.extend<{ data: TestData }>({
  data: async ({}, use) => {
    const data = new TestData();
    await use(data);
    await data.cleanUp();
  },
});

export { expect };

// Next.js forms only work once React has hydrated the page; waiting for the
// network to go quiet after navigation covers that and the link prefetches.
export async function open(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
}

export async function addToCart(page: Page, product: TestProduct, quantity: number) {
  await open(page, `${SHOP}/products/${product.id}`);
  await page.getByLabel("Quantity").fill(String(quantity));
  await page.getByRole("button", { name: "Add to cart" }).click();
  // Wait for the result ("Added…" or an error) so a test can't navigate
  // away before the item is in the cart. Tests check the exact message.
  await expect(page.locator("main form p[aria-live]")).not.toBeEmpty();
}

export async function checkout(page: Page): Promise<string> {
  await open(page, `${SHOP}/cart`);
  await page.getByRole("button", { name: "Checkout" }).click();
  await page.waitForURL(/\/orders\/[0-9a-f-]{36}$/);
  return page.url().split("/").pop()!;
}

export async function logInToShop(page: Page, user: TestUser, next = "/") {
  await open(page, `${SHOP}/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("banner")).toContainText(`Hi, ${user.name}`);
}

export async function logInToAdmin(page: Page, user: TestUser) {
  await open(page, `${ADMIN}/login`);
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(`${ADMIN}/`);
}
