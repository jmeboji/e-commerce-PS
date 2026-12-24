import { ADMIN, addToCart, checkout, expect, logInToAdmin, open, SHOP, test } from "./support";

test("admin ships a confirmed order, then marks it delivered; the shopper sees each step", async ({ browser, page, data }) => {
  const lamp = await data.product("E2E Shipping Lamp", { price: 30, stock: 5 });
  const admin = await data.user("Admin", { admin: true });

  // A guest orders.
  await addToCart(page, lamp, 1);
  const orderId = await checkout(page);
  await expect(page.getByRole("heading", { name: "Order confirmed" })).toBeVisible({ timeout: 30_000 });

  // The admin, in their own browser, ships it.
  const context = await browser.newContext();
  const adminPage = await context.newPage();
  await logInToAdmin(adminPage, admin);
  await open(adminPage, `${ADMIN}/orders/${orderId}`);
  await adminPage.getByLabel("Carrier").fill("Royal Mail");
  await adminPage.getByLabel("Tracking number").fill("RM123456789GB");
  await adminPage.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(adminPage.getByText("Shipped", { exact: true }).first()).toBeVisible();
  await expect(adminPage.getByText("RM123456789GB")).toBeVisible();
  await expect(adminPage.getByRole("button", { name: "Mark as shipped" })).toHaveCount(0);

  // The shopper sees the tracking number.
  await open(page, `${SHOP}/orders/${orderId}`);
  await expect(page.getByRole("heading", { name: "Your order is on its way" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Sent with Royal Mail, tracking number RM123456789GB.");

  // Delivered.
  await adminPage.getByRole("button", { name: "Mark as delivered" }).click();
  await expect(adminPage.getByRole("button", { name: "Mark as delivered" })).toHaveCount(0);
  await expect(adminPage.getByText("Delivered", { exact: true }).first()).toBeVisible();
  await context.close();

  await open(page, `${SHOP}/orders/${orderId}`);
  await expect(page.getByRole("heading", { name: "Order delivered" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Delivered on");
});

test("a stale admin page is told the order already moved on", async ({ browser, page, data }) => {
  const mug = await data.product("E2E Shipping Mug", { price: 8, stock: 5 });
  const admin = await data.user("Admin", { admin: true });

  await addToCart(page, mug, 1);
  const orderId = await checkout(page);
  await expect(page.getByRole("heading", { name: "Order confirmed" })).toBeVisible({ timeout: 30_000 });

  // Two admin tabs open on the same order; the first ships it.
  const context = await browser.newContext();
  const [first, second] = [await context.newPage(), await context.newPage()];
  await logInToAdmin(first, admin);
  for (const tab of [first, second]) await open(tab, `${ADMIN}/orders/${orderId}`);
  for (const tab of [first, second]) {
    await tab.getByLabel("Carrier").fill("DPD");
    await tab.getByLabel("Tracking number").fill("DPD-1");
  }
  await first.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(first.getByText("DPD-1")).toBeVisible();

  await second.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(second.getByText("This order's status has changed since the page loaded. Reload to see it.")).toBeVisible();
  await context.close();
});
