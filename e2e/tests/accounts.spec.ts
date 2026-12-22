import { SHOP, addToCart, checkout, expect, logInToShop, open, test } from "./support";

const cartLink = (page: import("@playwright/test").Page) => page.getByRole("banner").getByRole("link", { name: /^Cart/ });

test("sign up keeps the guest cart, log out hides it, log in brings it back", async ({ page, data }) => {
  const towel = await data.product("E2E Account Towel");
  // Created through the API so the test can delete it afterwards; the
  // sign-up form itself is covered below.
  const user = await data.user("Kemi");

  await addToCart(page, towel, 2);
  await expect(cartLink(page)).toHaveText("Cart (2)");

  await logInToShop(page, user, "/cart");
  await expect(page).toHaveURL(`${SHOP}/cart`);
  await expect(page.getByRole("listitem").filter({ hasText: towel.name })).toContainText("2 ×");

  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("banner")).toContainText("Log in");
  await expect(cartLink(page)).toHaveText("Cart");

  await logInToShop(page, user);
  await expect(cartLink(page)).toHaveText("Cart (2)");
});

test("sign-up form: a duplicate email is refused, and what was typed is kept", async ({ page, data }) => {
  const existing = await data.user("Existing");

  await open(page, `${SHOP}/signup`);
  await page.getByLabel("Name").fill("Tolu");
  await page.getByLabel("Email").fill(existing.email.toUpperCase());
  await page.getByLabel("Password").fill("long-enough-password");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("An account with this email already exists. Log in instead.")).toBeVisible();
  // What was typed is kept, except the password.
  await expect(page.getByLabel("Name")).toHaveValue("Tolu");
  await expect(page.getByLabel("Password")).toHaveValue("");
});

test("wrong password gets a message that doesn't say which part was wrong", async ({ page, data }) => {
  const user = await data.user("Wale");

  await open(page, `${SHOP}/login`);
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("That email and password don't match an account.")).toBeVisible();
});

test("order history lists the account's orders, and needs a login", async ({ page, data }) => {
  const candle = await data.product("E2E History Candle", { price: 6 });
  const user = await data.user("Ife");

  await open(page, `${SHOP}/orders`);
  await expect(page).toHaveURL(`${SHOP}/login?next=%2Forders`);

  await logInToShop(page, user, "/orders");
  await expect(page.getByText("You haven't placed any orders yet.")).toBeVisible();

  await addToCart(page, candle, 3);
  await checkout(page);
  await expect(page.getByRole("heading", { name: "Order confirmed" })).toBeVisible({ timeout: 30_000 });

  await page.getByRole("banner").getByRole("link", { name: "Orders" }).click();
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("listitem")).toContainText("3 items · Confirmed");
  await expect(page.getByRole("listitem")).toContainText("$18.00");
});
