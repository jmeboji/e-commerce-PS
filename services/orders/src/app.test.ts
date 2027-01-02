import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { as, TEST_API_TOKENS } from "./test-callers.js";
import { prisma } from "./db/prisma.js";
import * as cartClient from "./clients/cart.client.js";
import * as snsClient from "./clients/sns.client.js";
import type { CartResponse } from "./clients/cart.client.js";

vi.mock("./clients/cart.client.js");
vi.mock("./clients/sns.client.js");

const getCartByIdMock = vi.mocked(cartClient.getCartById);
const publishOrderCreatedMock = vi.mocked(snsClient.publishOrderCreated);

const app = createApp({ apiTokens: TEST_API_TOKENS });

beforeEach(() => {
  vi.resetAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("POST /orders", () => {
  it("checks out a cart over real HTTP and returns the created order", async () => {
    const userId = randomUUID();
    const cartId = randomUUID();
    const productId = randomUUID();

    const cart: CartResponse = {
      id: cartId,
      userId,
      items: [
        {
          id: randomUUID(),
          cartId,
          productId,
          quantity: 2,
          price: "12.50",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    getCartByIdMock.mockResolvedValueOnce(cart);
    publishOrderCreatedMock.mockResolvedValueOnce(undefined);

    const res = await as(app, "shop").post("/orders").send({ userId, cartId });

    // Directly confirmed by running this test with the actual response body
    // printed: 2 * 12.50 = 25.00, and Prisma's Decimal.toString() strips the
    // trailing zero to "25" (same behavior observed everywhere else in this
    // repo that serializes a Decimal, e.g. cart's own price snapshots).
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      userId,
      status: "PENDING",
      total: "25",
    });
    expect(res.body.items).toHaveLength(1);

    // Not just "it didn't throw" — assert the exact shape sent to SNS.
    expect(publishOrderCreatedMock).toHaveBeenCalledTimes(1);
    expect(publishOrderCreatedMock).toHaveBeenCalledWith({
      orderId: res.body.id,
      userId,
      total: "25",
      items: [{ productId, quantity: 2, price: "12.5" }],
    });

    await prisma.order.delete({ where: { id: res.body.id } });
  });

  it("returns 404 and does not publish when the cart does not exist", async () => {
    getCartByIdMock.mockResolvedValueOnce(null);

    const res = await as(app, "shop")
      .post("/orders")
      .send({ userId: randomUUID(), cartId: randomUUID() });

    expect(res.status).toBe(404);
    expect(publishOrderCreatedMock).not.toHaveBeenCalled();
  });

  it("returns 400 and does not publish when the cart is empty", async () => {
    getCartByIdMock.mockResolvedValueOnce({
      id: randomUUID(),
      userId: randomUUID(),
      items: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const res = await as(app, "shop")
      .post("/orders")
      .send({ userId: randomUUID(), cartId: randomUUID() });

    expect(res.status).toBe(400);
    expect(publishOrderCreatedMock).not.toHaveBeenCalled();
  });

  it("returns 400 via Zod for an invalid payload and never touches the cart client", async () => {
    const res = await as(app, "shop").post("/orders").send({ userId: "not-a-uuid" });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Validation failed");
    expect(getCartByIdMock).not.toHaveBeenCalled();
  });
});

describe("GET /orders/:id", () => {
  it("returns the order over real HTTP", async () => {
    const order = await prisma.order.create({
      data: {
        userId: randomUUID(),
        total: "9.99",
        items: { create: [{ productId: randomUUID(), quantity: 1, price: "9.99" }] },
      },
    });

    const res = await as(app, "shop").get(`/orders/${order.id}`);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(order.id);
    expect(res.body.items).toHaveLength(1);

    await prisma.order.delete({ where: { id: order.id } });
  });

  it("returns 404 for an unknown order", async () => {
    const res = await as(app, "shop").get(`/orders/${randomUUID()}`);
    expect(res.status).toBe(404);
  });
});

describe("GET /orders?userId=", () => {
  it("lists only that user's orders, newest first, with items", async () => {
    const userId = randomUUID();
    const older = await prisma.order.create({
      data: {
        userId,
        total: "5.00",
        createdAt: new Date(Date.now() - 60_000),
        items: { create: [{ productId: randomUUID(), quantity: 1, price: "5.00" }] },
      },
    });
    const newer = await prisma.order.create({
      data: { userId, total: "9.99", items: { create: [{ productId: randomUUID(), quantity: 1, price: "9.99" }] } },
    });
    const someoneElse = await prisma.order.create({ data: { userId: randomUUID(), total: "1.00" } });

    const res = await as(app, "shop").get("/orders").query({ userId });

    expect(res.status).toBe(200);
    expect(res.body.map((o: { id: string }) => o.id)).toEqual([newer.id, older.id]);
    expect(res.body[0].items).toHaveLength(1);

    await prisma.order.deleteMany({ where: { id: { in: [older.id, newer.id, someoneElse.id] } } });
  });

  it("returns an empty list for a user with no orders", async () => {
    const res = await as(app, "shop").get("/orders").query({ userId: randomUUID() });
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("refuses to list without a userId", async () => {
    const res = await as(app, "shop").get("/orders");
    expect(res.status).toBe(400);
  });
});

describe("GET /orders/all", () => {
  const ids: string[] = [];

  afterAll(async () => {
    await prisma.order.deleteMany({ where: { id: { in: ids } } });
  });

  it("pages through every order, newest first, without skipping or repeating", async () => {
    // Five orders in the future, so they're the newest whatever else the
    // shared dev database holds; two share a timestamp to exercise the
    // id tie-break.
    const base = Date.now() + 365 * 86_400_000;
    const times = [base + 4000, base + 3000, base + 3000, base + 2000, base + 1000];
    for (const t of times) {
      const order = await prisma.order.create({ data: { userId: `guest-${randomUUID()}`, total: "1.00", createdAt: new Date(t) } });
      ids.push(order.id);
    }

    const seen: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 3; page++) {
      const res = await as(app, "admin").get("/orders/all").query({ limit: 2, ...(cursor ? { cursor } : {}) });
      expect(res.status).toBe(200);
      expect(res.body.orders.length).toBeLessThanOrEqual(2);
      seen.push(...res.body.orders.map((o: { id: string }) => o.id));
      cursor = res.body.nextCursor;
    }

    const mine = seen.filter((id) => ids.includes(id));
    expect(mine).toHaveLength(5);
    expect(new Set(mine).size).toBe(5);
    const createdAt = await Promise.all(mine.map(async (id) => (await prisma.order.findUniqueOrThrow({ where: { id } })).createdAt.getTime()));
    expect(createdAt).toEqual([...createdAt].sort((a, b) => b - a));
  });

  it("includes items", async () => {
    const order = await prisma.order.create({
      data: {
        userId: `guest-${randomUUID()}`,
        total: "2.00",
        createdAt: new Date(Date.now() + 400 * 86_400_000),
        items: { create: [{ productId: randomUUID(), quantity: 2, price: "1.00" }] },
      },
    });
    ids.push(order.id);

    const res = await as(app, "admin").get("/orders/all").query({ limit: 1 });
    expect(res.body.orders[0].id).toBe(order.id);
    expect(res.body.orders[0].items).toHaveLength(1);
  });

  it.each([{ limit: 0 }, { limit: 101 }, { cursor: "nope" }])("rejects %j with a 400", async (query) => {
    const res = await as(app, "admin").get("/orders/all").query(query);
    expect(res.status).toBe(400);
  });

  it("still refuses GET /orders without a userId", async () => {
    expect((await as(app, "shop").get("/orders")).status).toBe(400);
  });
});
