import { ADMIN, SHOP, expect, logInToAdmin, logInToShop, open, test } from "./support";

test("only admins get in; shop logins don't count", async ({ browser, page, data }) => {
  const customer = await data.user("Customer");
  const admin = await data.user("Admin", { admin: true });

  await open(page, `${ADMIN}/products`);
  await expect(page).toHaveURL(`${ADMIN}/login`);

  await page.getByLabel("Email").fill(customer.email);
  await page.getByLabel("Password").fill(customer.password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("This account doesn't have admin access.")).toBeVisible();

  // Logged in to the shop as an admin: still not logged in to the admin app.
  const context = await browser.newContext();
  const shopThenAdmin = await context.newPage();
  await logInToShop(shopThenAdmin, admin);
  await open(shopThenAdmin, `${ADMIN}/`);
  await expect(shopThenAdmin).toHaveURL(`${ADMIN}/login`);
  await context.close();

  await logInToAdmin(page, admin);
  await expect(page.getByText(`Welcome, ${admin.name}.`)).toBeVisible();
});

test("products: add, edit and delete, each visible in the shop", async ({ page, data }) => {
  const admin = await data.user("Admin", { admin: true });
  const sku = `E2E-ADMIN-${Date.now()}`;
  await logInToAdmin(page, admin);

  await open(page, `${ADMIN}/products/new`);
  await page.getByLabel("Name").fill("E2E Admin Socks");
  await page.getByLabel("Description").fill("Socks added by a browser test");
  await page.getByLabel("Price (USD)").fill("9.999");
  await page.getByLabel("SKU").fill(sku);
  await page.getByLabel("Stock").fill("40");
  await page.getByRole("button", { name: "Add product" }).click();
  await expect(page.getByText("Enter a price above 0, with at most two decimal places")).toBeVisible();

  await page.getByLabel("Price (USD)").fill("12.50");
  await page.getByRole("button", { name: "Add product" }).click();
  await expect(page.getByText("Product added.")).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: sku });
  await expect(row).toContainText("$12.50");
  await expect(row).toContainText("40");
  const productUrl = await row.getByRole("link").getAttribute("href");

  const shop = await page.context().newPage();
  await open(shop, SHOP);
  await expect(shop.getByRole("link", { name: "E2E Admin Socks" })).toBeVisible();

  await open(page, `${ADMIN}${productUrl}`);
  await page.getByLabel("Price (USD)").fill("14.00");
  await page.getByLabel("Stock").fill("35");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Product saved.")).toBeVisible();
  await open(shop, `${SHOP}${productUrl}`);
  await expect(shop.getByText("$14.00")).toBeVisible();
  await expect(shop.getByText(/^35 in stock/)).toBeVisible();

  await open(page, `${ADMIN}${productUrl}`);
  await page.getByRole("button", { name: "Delete product" }).click();
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.getByText("Product deleted.")).toBeVisible();
  await open(shop, `${SHOP}${productUrl}`);
  await expect(shop.getByText("Product not found")).toBeVisible();
});

test("stock page flags low and out-of-stock products, lowest first", async ({ page, data }) => {
  const admin = await data.user("Admin", { admin: true });
  const out = await data.product("E2E Stock Out", { stock: 0 });
  const low = await data.product("E2E Stock Low", { stock: 3 });
  await logInToAdmin(page, admin);

  await open(page, `${ADMIN}/stock`);
  const outRow = page.getByRole("row").filter({ hasText: out.name });
  const lowRow = page.getByRole("row").filter({ hasText: low.name });
  await expect(outRow).toContainText("Out of stock");
  await expect(lowRow).toContainText("Low");

  const levels = await page.locator("tbody tr td:nth-child(3)").allInnerTexts();
  const numbers = levels.map(Number);
  expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
});
