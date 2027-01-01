import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { as, TEST_API_TOKENS } from "./test-callers.js";
import { prisma } from "./db/prisma.js";
import * as productsClient from "./clients/products.client.js";
import type { ProductResponse } from "./clients/products.client.js";

vi.mock("./clients/products.client.js");

const getProductByIdMock = vi.mocked(productsClient.getProductById);

const app = createApp({ apiTokens: TEST_API_TOKENS });

describe("POST /carts", () => {
  it("creates a new cart and returns it", async () => {
    const userId = `guest-${randomUUID()}`;
    const res = await as(app, "shop").post("/carts").send({ userId });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ userId, items: [] });
    expect(res.body.id).toEqual(expect.any(String));

    await prisma.cart.delete({ where: { id: res.body.id } }).catch(() => {});
  });

  it("returns the existing cart, with its items, when the user already has one", async () => {
    const userId = `guest-${randomUUID()}`;
    const first = await as(app, "shop").post("/carts").send({ userId });
    const productId = randomUUID();
    await prisma.cartItem.create({
      data: { cartId: first.body.id, productId, quantity: 2, price: "9.99" },
    });

    const second = await as(app, "shop").post("/carts").send({ userId });

    expect(second.status).toBe(200);
    expect(second.body.id).toBe(first.body.id);
    expect(second.body.items).toEqual([expect.objectContaining({ productId, quantity: 2 })]);

    await prisma.cart.delete({ where: { id: first.body.id } }).catch(() => {});
  });

  it("creates exactly one cart for concurrent requests from the same user", async () => {
    const userId = `guest-${randomUUID()}`;
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => as(app, "shop").post("/carts").send({ userId })),
    );

    expect(responses.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 201]);
    expect(new Set(responses.map((r) => r.body.id)).size).toBe(1);
    expect(await prisma.cart.count({ where: { userId } })).toBe(1);

    await prisma.cart.delete({ where: { id: responses[0].body.id } }).catch(() => {});
  });

  it("rejects a missing userId", async () => {
    const res = await as(app, "shop").post("/carts").send({});
    expect(res.status).toBe(400);
  });
});

describe("POST /carts/:cartId/items", () => {
  let cartId: string;

  beforeEach(async () => {
    vi.resetAllMocks();
    const cart = await prisma.cart.create({ data: { userId: `user-${randomUUID()}` } });
    cartId = cart.id;
  });

  afterEach(async () => {
    await prisma.cart.delete({ where: { id: cartId } }).catch(() => {});
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("adds an item to the cart over real HTTP and returns the created row", async () => {
    const product: ProductResponse = {
      id: randomUUID(),
      name: "Widget",
      description: "A test widget",
      price: "9.99",
      sku: `WIDGET-${randomUUID()}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    getProductByIdMock.mockResolvedValueOnce(product);

    const res = await as(app, "shop")
      .post(`/carts/${cartId}/items`)
      .send({ productId: product.id, quantity: 2 });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      cartId,
      productId: product.id,
      quantity: 2,
      price: "9.99",
    });
  });
});

describe("GET /carts/:cartId", () => {
  let cartId: string;

  beforeEach(async () => {
    const cart = await prisma.cart.create({ data: { userId: `user-${randomUUID()}` } });
    cartId = cart.id;
  });

  afterEach(async () => {
    await prisma.cart.delete({ where: { id: cartId } }).catch(() => {});
  });

  it("returns the cart with its items over real HTTP", async () => {
    const productId = randomUUID();
    await prisma.cartItem.create({
      data: { cartId, productId, quantity: 1, price: "5.00" },
    });

    const res = await as(app, "shop").get(`/carts/${cartId}`);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(cartId);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({ productId, quantity: 1 });
  });

  it("returns 404 for an unknown cart", async () => {
    const res = await as(app, "shop").get(`/carts/${randomUUID()}`);
    expect(res.status).toBe(404);
  });
});

describe("DELETE /carts/:cartId/items", () => {
  let cartId: string;

  beforeEach(async () => {
    const cart = await prisma.cart.create({ data: { userId: `user-${randomUUID()}` } });
    cartId = cart.id;
  });

  afterEach(async () => {
    await prisma.cart.delete({ where: { id: cartId } }).catch(() => {});
  });

  it("clears the cart's items over real HTTP", async () => {
    await prisma.cartItem.create({
      data: { cartId, productId: randomUUID(), quantity: 2, price: "9.99" },
    });

    const res = await as(app, "shop").delete(`/carts/${cartId}/items`);
    expect(res.status).toBe(204);

    const followUp = await as(app, "shop").get(`/carts/${cartId}`);
    expect(followUp.status).toBe(200);
    expect(followUp.body.items).toEqual([]);
  });

  it("returns 404 for an unknown cart", async () => {
    const res = await as(app, "shop").delete(`/carts/${randomUUID()}/items`);
    expect(res.status).toBe(404);
  });
});

describe("PATCH /carts/:cartId/items/:productId", () => {
  let cartId: string;
  let productId: string;

  beforeEach(async () => {
    vi.resetAllMocks();
    const cart = await prisma.cart.create({ data: { userId: `user-${randomUUID()}` } });
    cartId = cart.id;
    productId = randomUUID();
    await prisma.cartItem.create({ data: { cartId, productId, quantity: 2, price: "9.99" } });
  });

  afterEach(async () => {
    await prisma.cart.delete({ where: { id: cartId } }).catch(() => {});
  });

  it("sets the quantity (absolute, not an increment) over real HTTP", async () => {
    const res = await as(app, "shop").patch(`/carts/${cartId}/items/${productId}`).send({ quantity: 5 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ cartId, productId, quantity: 5 });
  });

  it("keeps the price snapshot and doesn't call products", async () => {
    const res = await as(app, "shop").patch(`/carts/${cartId}/items/${productId}`).send({ quantity: 1 });

    expect(res.body.price).toBe("9.99");
    expect(getProductByIdMock).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5, "3"])("rejects quantity %j with a 400", async (quantity) => {
    const res = await as(app, "shop").patch(`/carts/${cartId}/items/${productId}`).send({ quantity });

    expect(res.status).toBe(400);
    const item = await prisma.cartItem.findUniqueOrThrow({ where: { cartId_productId: { cartId, productId } } });
    expect(item.quantity).toBe(2);
  });

  it("rejects a non-uuid productId with a 400", async () => {
    const res = await as(app, "shop").patch(`/carts/${cartId}/items/not-a-uuid`).send({ quantity: 1 });
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown cart", async () => {
    const res = await as(app, "shop").patch(`/carts/${randomUUID()}/items/${productId}`).send({ quantity: 1 });
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/^Cart .* not found$/);
  });

  it("returns 404 for a product that isn't in the cart", async () => {
    const res = await as(app, "shop").patch(`/carts/${cartId}/items/${randomUUID()}`).send({ quantity: 1 });
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/is not in cart/);
  });
});

describe("DELETE /carts/:cartId/items/:productId", () => {
  let cartId: string;
  let productId: string;
  let otherProductId: string;

  beforeEach(async () => {
    const cart = await prisma.cart.create({ data: { userId: `user-${randomUUID()}` } });
    cartId = cart.id;
    productId = randomUUID();
    otherProductId = randomUUID();
    await prisma.cartItem.createMany({
      data: [
        { cartId, productId, quantity: 2, price: "9.99" },
        { cartId, productId: otherProductId, quantity: 1, price: "5.00" },
      ],
    });
  });

  afterEach(async () => {
    await prisma.cart.delete({ where: { id: cartId } }).catch(() => {});
  });

  it("removes only that item over real HTTP", async () => {
    const res = await as(app, "shop").delete(`/carts/${cartId}/items/${productId}`);
    expect(res.status).toBe(204);

    const followUp = await as(app, "shop").get(`/carts/${cartId}`);
    expect(followUp.body.items).toEqual([expect.objectContaining({ productId: otherProductId })]);
  });

  it("returns 404 when the item was already removed", async () => {
    await as(app, "shop").delete(`/carts/${cartId}/items/${productId}`);
    const res = await as(app, "shop").delete(`/carts/${cartId}/items/${productId}`);
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/is not in cart/);
  });

  it("returns 404 for an unknown cart", async () => {
    const res = await as(app, "shop").delete(`/carts/${randomUUID()}/items/${productId}`);
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/^Cart .* not found$/);
  });

  it("rejects a non-uuid productId with a 400", async () => {
    const res = await as(app, "shop").delete(`/carts/${cartId}/items/not-a-uuid`);
    expect(res.status).toBe(400);
  });
});

describe("POST /carts/:cartId/merge", () => {
  let targetId: string;
  let sourceId: string;
  const shared = randomUUID();
  const sourceOnly = randomUUID();
  const targetOnly = randomUUID();

  beforeEach(async () => {
    vi.resetAllMocks();
    const target = await prisma.cart.create({ data: { userId: `user-${randomUUID()}` } });
    const source = await prisma.cart.create({ data: { userId: `guest-${randomUUID()}` } });
    targetId = target.id;
    sourceId = source.id;
    await prisma.cartItem.createMany({
      data: [
        { cartId: targetId, productId: shared, quantity: 1, price: "10.00" },
        { cartId: targetId, productId: targetOnly, quantity: 4, price: "3.00" },
        { cartId: sourceId, productId: shared, quantity: 2, price: "12.00" },
        { cartId: sourceId, productId: sourceOnly, quantity: 3, price: "7.50" },
      ],
    });
  });

  afterEach(async () => {
    await prisma.cart.deleteMany({ where: { id: { in: [targetId, sourceId] } } });
  });

  it("moves the source's items into the target and deletes the source", async () => {
    const res = await as(app, "shop").post(`/carts/${targetId}/merge`).send({ sourceCartId: sourceId });

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(targetId);
    const byProduct = Object.fromEntries(
      res.body.items.map((i: { productId: string; quantity: number; price: string }) => [i.productId, i]),
    );
    // Shared product: quantities add up, the target's price snapshot stays.
    expect(byProduct[shared]).toMatchObject({ quantity: 3, price: "10" });
    // Source-only product: keeps the price the guest saw.
    expect(byProduct[sourceOnly]).toMatchObject({ quantity: 3, price: "7.5" });
    expect(byProduct[targetOnly]).toMatchObject({ quantity: 4, price: "3" });
    expect(await prisma.cart.findUnique({ where: { id: sourceId } })).toBeNull();
    expect(getProductByIdMock).not.toHaveBeenCalled();
  });

  it("moves each item exactly once under concurrent merges of the same source", async () => {
    const responses = await Promise.all(
      Array.from({ length: 3 }, () => as(app, "shop").post(`/carts/${targetId}/merge`).send({ sourceCartId: sourceId })),
    );

    expect(responses.map((r) => r.status).sort()).toEqual([200, 404, 404]);
    const sharedItem = await prisma.cartItem.findUniqueOrThrow({
      where: { cartId_productId: { cartId: targetId, productId: shared } },
    });
    expect(sharedItem.quantity).toBe(3);
  });

  it("returns 404 for an unknown source or target", async () => {
    const unknownSource = await as(app, "shop").post(`/carts/${targetId}/merge`).send({ sourceCartId: randomUUID() });
    const unknownTarget = await as(app, "shop").post(`/carts/${randomUUID()}/merge`).send({ sourceCartId: sourceId });

    expect(unknownSource.status).toBe(404);
    expect(unknownTarget.status).toBe(404);
    expect(await prisma.cartItem.count({ where: { cartId: sourceId } })).toBe(2);
  });

  it("rejects merging a cart into itself with a 400", async () => {
    const res = await as(app, "shop").post(`/carts/${targetId}/merge`).send({ sourceCartId: targetId });
    expect(res.status).toBe(400);
  });

  it("rejects a non-uuid sourceCartId with a 400", async () => {
    const res = await as(app, "shop").post(`/carts/${targetId}/merge`).send({ sourceCartId: "nope" });
    expect(res.status).toBe(400);
  });
});
