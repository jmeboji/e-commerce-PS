import type { Page } from "@playwright/test";
import { ADMIN, SHOP, addToCart, expect, logInToAdmin, logInToShop, open, test } from "./support";

const CONFIRMED = "Order confirmed";
const REJECTED = "Sorry, we couldn't complete this order";

// Waits for the order page to settle on its outcome.
async function outcome(page: Page): Promise<"confirmed" | "rejected"> {
  const heading = page.getByRole("heading", { name: new RegExp(`^(${CONFIRMED}|${REJECTED})$`) });
  await expect(heading).toBeVisible({ timeout: 30_000 });
  return (await heading.innerText()) === CONFIRMED ? "confirmed" : "rejected";
}

test("two shoppers race for the last 2: one confirmed, the other told what ran out", async ({ browser, data }) => {
  const mug = await data.product("E2E Race Mug", { price: 12, stock: 2 });
  const shopper = await data.user("Bola");
  const admin = await data.user("Ade", { admin: true });

  // Each shopper has their own browser context (their own cookies).
  const contexts = [await browser.newContext(), await browser.newContext()];
  const [guest, account] = await Promise.all(contexts.map((c) => c.newPage()));

  // Both fill their carts while 2 are in stock.
  await logInToShop(account, shopper);
  for (const page of [guest, account]) {
    await addToCart(page, mug, 2);
    await expect(page.getByText("Added 2 to cart.")).toBeVisible();
    await open(page, `${SHOP}/cart`);
  }

  // Both press Checkout at once. The shop's stock check passes for both
  // (nothing is reserved until inventory processes an order); inventory
  // then handles the orders one at a time, so exactly one gets the stock.
  await Promise.all([guest, account].map((page) => page.getByRole("button", { name: "Checkout" }).click()));
  await Promise.all([guest, account].map((page) => page.waitForURL(/\/orders\/[0-9a-f-]{36}$/)));
  const results = await Promise.all([outcome(guest), outcome(account)]);
  expect(results.sort()).toEqual(["confirmed", "rejected"]);
  expect(await data.stock(mug.id)).toBe(0);

  const rejectedPage = (await guest.getByRole("heading", { name: REJECTED }).count()) > 0 ? guest : account;
  const confirmedPage = rejectedPage === guest ? account : guest;
  await expect(rejectedPage.getByText(`${mug.name}: out of stock`)).toBeVisible();

  // The admin sees both outcomes.
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await logInToAdmin(adminPage, admin);
  await open(adminPage, `${ADMIN}/orders/${rejectedPage.url().split("/").pop()}`);
  await expect(adminPage.getByText("Rejected", { exact: true })).toBeVisible();
  await expect(adminPage.getByText(`${mug.name}: requested 2, available 0`)).toBeVisible();
  await open(adminPage, `${ADMIN}/orders/${confirmedPage.url().split("/").pop()}`);
  await expect(adminPage.getByText("Confirmed", { exact: true })).toBeVisible();

  for (const c of [...contexts, adminContext]) await c.close();
});
