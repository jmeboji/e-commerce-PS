import { SHOP, addToCart, checkout, expect, open, test } from "./support";

const cartLink = (page: import("@playwright/test").Page) => page.getByRole("banner").getByRole("link", { name: /^Cart/ });

test("browse to a product and see its price and stock", async ({ page, data }) => {
  const product = await data.product("E2E Browse Lamp", { price: 24.5, stock: 7 });

  await open(page, SHOP);
  await page.getByRole("link", { name: product.name }).click();

  await expect(page.getByRole("heading", { name: product.name })).toBeVisible();
  await expect(page.getByText("$24.50")).toBeVisible();
  await expect(page.getByText(`7 in stock · SKU ${product.sku}`)).toBeVisible();
});

test("cart: add, change quantity, remove, with the header count following", async ({ page, data }) => {
  const mug = await data.product("E2E Cart Mug", { price: 8 });
  const bowl = await data.product("E2E Cart Bowl", { price: 5 });

  await addToCart(page, mug, 2);
  await expect(page.getByText("Added 2 to cart.")).toBeVisible();
  await expect(cartLink(page)).toHaveText("Cart (2)");
  await addToCart(page, bowl, 1);
  await expect(cartLink(page)).toHaveText("Cart (3)");

  await open(page, `${SHOP}/cart`);
  await expect(page.getByText("Total $21.00")).toBeVisible();

  const mugLine = page.getByRole("listitem").filter({ hasText: mug.name });
  await mugLine.getByLabel("Quantity").fill("4");
  await mugLine.getByRole("button", { name: "Update" }).click();
  await expect(mugLine).toContainText("4 × $8.00");
  await expect(cartLink(page)).toHaveText("Cart (5)");

  await page.getByRole("listitem").filter({ hasText: bowl.name }).getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: bowl.name })).toHaveCount(0);
  await expect(page.getByText("Total $32.00")).toBeVisible();
});

test("stock checks: can't add more than is in stock, and checkout is blocked when stock drops", async ({ page, data }) => {
  const kettle = await data.product("E2E Stock Kettle", { price: 30, stock: 3 });

  await open(page, `${SHOP}/products/${kettle.id}`);
  await expect(page.getByLabel("Quantity")).toHaveAttribute("max", "3");

  await addToCart(page, kettle, 2);
  await expect(page.getByText("Added 2 to cart.")).toBeVisible();
  // Bypass the box's max to prove the server checks too, counting the cart.
  await open(page, `${SHOP}/products/${kettle.id}`);
  await page.getByLabel("Quantity").evaluate((el) => el.removeAttribute("max"));
  await page.getByLabel("Quantity").fill("2");
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText("Only 3 left, and you already have 2 in your cart.")).toBeVisible();

  // Someone else buys some: the cart warns and checkout is disabled.
  await data.setStock(kettle.id, 1);
  await open(page, `${SHOP}/cart`);
  await expect(page.getByText("Only 1 left: lower the quantity to check out.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Checkout" })).toBeDisabled();

  const line = page.getByRole("listitem").filter({ hasText: kettle.name });
  await line.getByLabel("Quantity").fill("1");
  await line.getByRole("button", { name: "Update" }).click();
  await expect(page.getByRole("button", { name: "Checkout" })).toBeEnabled();
});

test("guest checkout: the order is confirmed and stock goes down", async ({ page, data }) => {
  const plate = await data.product("E2E Checkout Plate", { price: 12, stock: 5 });

  await addToCart(page, plate, 2);
  await expect(page.getByText("Added 2 to cart.")).toBeVisible();
  await checkout(page);

  // The page starts as "Order placed" and updates itself once inventory
  // answers.
  await expect(page.getByRole("heading", { name: "Order confirmed" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Total $24.00")).toBeVisible();
  await expect(cartLink(page)).toHaveText("Cart");
  expect(await data.stock(plate.id)).toBe(3);
});
