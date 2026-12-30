import { ADMIN, addToCart, checkout, expect, logInToAdmin, open, SHOP, test } from "./support";

test("a shopper cancels a confirmed order and its stock goes back on sale", async ({ page, data }) => {
  const vase = await data.product("E2E Cancel Vase", { price: 20, stock: 4 });

  await addToCart(page, vase, 3);
  const orderId = await checkout(page);
  await expect(page.getByRole("heading", { name: "Order confirmed" })).toBeVisible({ timeout: 30_000 });
  expect(await data.stock(vase.id)).toBe(1);

  await page.getByRole("button", { name: "Cancel order" }).click();
  // Changing their mind keeps the order.
  await page.getByRole("button", { name: "Keep my order" }).click();
  await page.getByRole("button", { name: "Cancel order" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();

  await expect(page.getByRole("heading", { name: "Order cancelled" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("You cancelled this order");
  await expect(page.getByRole("button", { name: "Cancel order" })).toHaveCount(0);
  // Inventory returns the stock from the event, a moment later.
  await expect.poll(() => data.stock(vase.id), { timeout: 30_000 }).toBe(4);

  await open(page, `${SHOP}/orders/${orderId}`);
  await expect(page.getByRole("heading", { name: "Order cancelled" })).toBeVisible();
});

test("an admin cancels an order; once shipped, neither side can", async ({ browser, page, data }) => {
  const bowl = await data.product("E2E Cancel Bowl", { price: 9, stock: 10 });
  const admin = await data.user("Admin", { admin: true });

  // Two orders from the same guest.
  await addToCart(page, bowl, 2);
  const toCancel = await checkout(page);
  await expect(page.getByRole("heading", { name: "Order confirmed" })).toBeVisible({ timeout: 30_000 });
  await addToCart(page, bowl, 1);
  const toShip = await checkout(page);
  await expect(page.getByRole("heading", { name: "Order confirmed" })).toBeVisible({ timeout: 30_000 });
  expect(await data.stock(bowl.id)).toBe(7);

  const context = await browser.newContext();
  const adminPage = await context.newPage();
  await logInToAdmin(adminPage, admin);

  await open(adminPage, `${ADMIN}/orders/${toCancel}`);
  await adminPage.getByRole("button", { name: "Cancel order" }).click();
  await adminPage.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(adminPage.getByText("Cancelled by an admin")).toBeVisible();
  await expect(adminPage.getByRole("button", { name: "Mark as shipped" })).toHaveCount(0);
  await expect.poll(() => data.stock(bowl.id), { timeout: 30_000 }).toBe(9);

  await open(page, `${SHOP}/orders/${toCancel}`);
  await expect(page.getByRole("status")).toContainText("We cancelled this order");

  // The shopper has the second order open; the admin ships it meanwhile.
  await open(page, `${SHOP}/orders/${toShip}`);
  await open(adminPage, `${ADMIN}/orders/${toShip}`);
  await adminPage.getByLabel("Carrier").fill("DPD");
  await adminPage.getByLabel("Tracking number").fill("DPD-2");
  await adminPage.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(adminPage.getByRole("button", { name: "Cancel order" })).toHaveCount(0);
  await context.close();

  await page.getByRole("button", { name: "Cancel order" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByText("This order can no longer be cancelled; it may already have shipped.")).toBeVisible();
  expect(await data.stock(bowl.id)).toBe(9);
});
