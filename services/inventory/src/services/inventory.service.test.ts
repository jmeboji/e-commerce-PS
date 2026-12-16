import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../db/prisma.js";
import { processOrderCreated } from "./inventory.service.js";
import type { OrderCreatedEvent } from "../schemas/inventory.schema.js";

describe("processOrderCreated", () => {
  let productIds: string[];
  let orderIds: string[];

  function fakeEvent(overrides: Partial<OrderCreatedEvent> = {}): OrderCreatedEvent {
    const event = { orderId: randomUUID(), userId: randomUUID(), total: "0.00", items: [], ...overrides };
    orderIds.push(event.orderId);
    return event;
  }
  async function product(stock: number | null) {
    const productId = randomUUID();
    productIds.push(productId);
    if (stock !== null) await prisma.inventory.create({ data: { productId, stock } });
    return productId;
  }
  const stockOf = async (productId: string) => (await prisma.inventory.findUnique({ where: { productId } }))?.stock;
  const reservation = (orderId: string) => prisma.stockReservation.findUnique({ where: { orderId } });

  beforeEach(() => {
    productIds = [];
    orderIds = [];
  });

  afterEach(async () => {
    await prisma.inventory.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.stockReservation.deleteMany({ where: { orderId: { in: orderIds } } });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("reserves a single item: decrements stock and records RESERVED", async () => {
    const productId = await product(10);
    const event = fakeEvent({ items: [{ productId, quantity: 3, price: "10.00" }] });

    const result = await processOrderCreated(event);

    expect(result).toEqual({ eventType: "reserved", orderId: event.orderId });
    expect(await stockOf(productId)).toBe(7);
    expect((await reservation(event.orderId))?.status).toBe("RESERVED");
  });

  it("reserves multiple items in one event", async () => {
    const productA = await product(10);
    const productB = await product(5);

    await processOrderCreated(
      fakeEvent({
        items: [
          { productId: productA, quantity: 4, price: "1.00" },
          { productId: productB, quantity: 2, price: "1.00" },
        ],
      }),
    );

    expect(await stockOf(productA)).toBe(6);
    expect(await stockOf(productB)).toBe(3);
  });

  it("is idempotent per order: a repeat returns the same outcome without decrementing again", async () => {
    const productId = await product(10);
    const event = fakeEvent({ items: [{ productId, quantity: 3, price: "10.00" }] });

    const first = await processOrderCreated(event);
    const second = await processOrderCreated(event);

    expect(second).toEqual(first);
    expect(await stockOf(productId)).toBe(7);
  });

  it("rejects, without throwing, when the product has no stock record at all", async () => {
    const missing = await product(null);
    const event = fakeEvent({ items: [{ productId: missing, quantity: 1, price: "1.00" }] });

    const result = await processOrderCreated(event);

    expect(result).toEqual({
      eventType: "rejected",
      orderId: event.orderId,
      shortages: [{ productId: missing, requested: 1, available: 0 }],
    });
    expect((await reservation(event.orderId))?.status).toBe("REJECTED");
  });

  it("rejects and decrements nothing if any product is short, even when others in the order are fine", async () => {
    const fine = await product(10);
    const missing = await product(null);

    const result = await processOrderCreated(
      fakeEvent({
        items: [
          { productId: fine, quantity: 5, price: "1.00" },
          { productId: missing, quantity: 1, price: "1.00" },
        ],
      }),
    );

    expect(result.eventType).toBe("rejected");
    // All or nothing: the product that had stock must not have been
    // decremented — the transaction rolled back.
    expect(await stockOf(fine)).toBe(10);
  });

  it("rejects with what was requested and available when the quantity exceeds stock", async () => {
    const productId = await product(5);
    const event = fakeEvent({ items: [{ productId, quantity: 10, price: "1.00" }] });

    const result = await processOrderCreated(event);

    expect(result).toEqual({
      eventType: "rejected",
      orderId: event.orderId,
      shortages: [{ productId, requested: 10, available: 5 }],
    });
    expect(await stockOf(productId)).toBe(5);
    expect((await reservation(event.orderId))?.shortages).toEqual([{ productId, requested: 10, available: 5 }]);
  });

  it("reserves when the quantity exactly equals stock (lands on zero, not negative)", async () => {
    const productId = await product(5);

    const result = await processOrderCreated(fakeEvent({ items: [{ productId, quantity: 5, price: "1.00" }] }));

    expect(result.eventType).toBe("reserved");
    expect(await stockOf(productId)).toBe(0);
  });

  it("aggregates quantity for the same product across line items before checking stock", async () => {
    const productId = await product(5);

    // 3 + 3 = 6, which exceeds 5 even though neither item alone would.
    const result = await processOrderCreated(
      fakeEvent({
        items: [
          { productId, quantity: 3, price: "1.00" },
          { productId, quantity: 3, price: "1.00" },
        ],
      }),
    );

    expect(result).toMatchObject({ eventType: "rejected", shortages: [{ productId, requested: 6, available: 5 }] });
    expect(await stockOf(productId)).toBe(5);
  });

  it("a rejected order stays rejected on redelivery, even if stock was added in between", async () => {
    const productId = await product(1);
    const event = fakeEvent({ items: [{ productId, quantity: 2, price: "1.00" }] });

    await processOrderCreated(event);
    await prisma.inventory.update({ where: { productId }, data: { stock: 50 } });
    const again = await processOrderCreated(event);

    expect(again.eventType).toBe("rejected");
    expect(await stockOf(productId)).toBe(50);
  });

  it("two different orders can't jointly oversell: one reserved, one rejected", async () => {
    const productId = await product(5);

    const results = await Promise.all([
      processOrderCreated(fakeEvent({ items: [{ productId, quantity: 3, price: "1.00" }] })),
      processOrderCreated(fakeEvent({ items: [{ productId, quantity: 3, price: "1.00" }] })),
    ]);

    expect(results.map((r) => r.eventType).sort()).toEqual(["rejected", "reserved"]);
    expect(await stockOf(productId)).toBe(2);
  });

  it("two concurrent deliveries of the same order decrement once and agree on the outcome", async () => {
    const productId = await product(5);
    const event = fakeEvent({ items: [{ productId, quantity: 3, price: "1.00" }] });

    const results = await Promise.all([processOrderCreated(event), processOrderCreated(event)]);

    expect(results[0]).toEqual({ eventType: "reserved", orderId: event.orderId });
    expect(results[1]).toEqual(results[0]);
    expect(await stockOf(productId)).toBe(2);
  });
});
