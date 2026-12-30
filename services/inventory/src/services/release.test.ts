import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { prisma } from "../db/prisma.js";
import { processOrderCreated, releaseReservation } from "./inventory.service.js";

const productIds: string[] = [];
const orderIds: string[] = [];

async function product(stock: number) {
  const productId = randomUUID();
  productIds.push(productId);
  await prisma.inventory.create({ data: { productId, stock } });
  return productId;
}
const stockOf = async (productId: string) => (await prisma.inventory.findUnique({ where: { productId } }))?.stock;
const statusOf = async (orderId: string) => (await prisma.stockReservation.findUnique({ where: { orderId } }))?.status;

// An order inventory has already processed.
async function placed(items: { productId: string; quantity: number }[]) {
  const orderId = randomUUID();
  orderIds.push(orderId);
  await processOrderCreated({ orderId, userId: "guest-x", total: "0.00", items: items.map((i) => ({ ...i, price: "1.00" })) });
  return orderId;
}

afterEach(async () => {
  await prisma.inventory.deleteMany({ where: { productId: { in: productIds.splice(0) } } });
  await prisma.stockReservation.deleteMany({ where: { orderId: { in: orderIds.splice(0) } } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("releaseReservation", () => {
  it("returns a reserved order's stock, including repeated products, and marks it RELEASED", async () => {
    const [a, b] = [await product(10), await product(5)];
    const items = [
      { productId: a, quantity: 2 },
      { productId: b, quantity: 1 },
      { productId: a, quantity: 3 },
    ];
    const orderId = await placed(items);
    expect([await stockOf(a), await stockOf(b)]).toEqual([5, 4]);

    expect(await releaseReservation({ orderId, items })).toBe("released");

    expect([await stockOf(a), await stockOf(b)]).toEqual([10, 5]);
    expect(await statusOf(orderId)).toBe("RELEASED");
  });

  it("a repeat returns nothing more", async () => {
    const a = await product(4);
    const items = [{ productId: a, quantity: 4 }];
    const orderId = await placed(items);

    await releaseReservation({ orderId, items });
    expect(await releaseReservation({ orderId, items })).toBe("already-released");

    expect(await stockOf(a)).toBe(4);
  });

  it("two at once return the stock once", async () => {
    const a = await product(6);
    const items = [{ productId: a, quantity: 6 }];
    const orderId = await placed(items);

    const outcomes = await Promise.all([releaseReservation({ orderId, items }), releaseReservation({ orderId, items })]);

    expect(outcomes.sort()).toEqual(["already-released", "released"]);
    expect(await stockOf(a)).toBe(6);
  });

  it("a rejected order, or one inventory never saw, has nothing to return", async () => {
    const a = await product(1);
    const items = [{ productId: a, quantity: 2 }];
    const rejected = await placed(items);
    expect(await statusOf(rejected)).toBe("REJECTED");

    expect(await releaseReservation({ orderId: rejected, items })).toBe("not-reserved");
    expect(await releaseReservation({ orderId: randomUUID(), items })).toBe("not-reserved");

    expect(await stockOf(a)).toBe(1);
    expect(await statusOf(rejected)).toBe("REJECTED");
  });

  it("skips a product deleted since the order, and still returns the rest", async () => {
    const [a, gone] = [await product(3), await product(3)];
    const items = [
      { productId: a, quantity: 1 },
      { productId: gone, quantity: 1 },
    ];
    const orderId = await placed(items);
    await prisma.inventory.delete({ where: { productId: gone } });

    expect(await releaseReservation({ orderId, items })).toBe("released");

    expect(await stockOf(a)).toBe(3);
    expect(await stockOf(gone)).toBeUndefined();
  });
});
