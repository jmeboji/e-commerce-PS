import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { as, TEST_API_TOKENS } from "../test-callers.js";
import { prisma } from "../db/prisma.js";
import { applyStockResult } from "./orders.service.js";

const app = createApp({ apiTokens: TEST_API_TOKENS });
const ids: string[] = [];
async function pendingOrder() {
  const order = await prisma.order.create({ data: { userId: `guest-${randomUUID()}`, total: "5.00" } });
  ids.push(order.id);
  return order.id;
}
const statusOf = async (id: string) => (await prisma.order.findUniqueOrThrow({ where: { id } })).status;
const shortage = { productId: randomUUID(), requested: 3, available: 1 };

afterAll(async () => {
  await prisma.order.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

describe("applyStockResult", () => {
  it("reserved: PENDING -> CONFIRMED", async () => {
    const id = await pendingOrder();
    expect(await applyStockResult({ eventType: "reserved", orderId: id })).toBe(true);
    expect(await statusOf(id)).toBe("CONFIRMED");
  });

  it("rejected: PENDING -> REJECTED, with the shortages", async () => {
    const id = await pendingOrder();
    await applyStockResult({ eventType: "rejected", orderId: id, shortages: [shortage] });

    const order = await prisma.order.findUniqueOrThrow({ where: { id } });
    expect(order.status).toBe("REJECTED");
    expect(order.shortages).toEqual([shortage]);
  });

  it("a duplicate answer is a no-op", async () => {
    const id = await pendingOrder();
    await applyStockResult({ eventType: "reserved", orderId: id });
    expect(await applyStockResult({ eventType: "reserved", orderId: id })).toBe(true);
    expect(await statusOf(id)).toBe("CONFIRMED");
  });

  it("never changes an order that's no longer PENDING", async () => {
    const id = await pendingOrder();
    await applyStockResult({ eventType: "reserved", orderId: id });
    await applyStockResult({ eventType: "rejected", orderId: id, shortages: [shortage] });

    const order = await prisma.order.findUniqueOrThrow({ where: { id } });
    expect(order.status).toBe("CONFIRMED");
    expect(order.shortages).toBeNull();
  });

  it("returns false for an unknown order", async () => {
    expect(await applyStockResult({ eventType: "reserved", orderId: randomUUID() })).toBe(false);
  });
});

describe("order responses", () => {
  it("include the status and, when rejected, the shortages", async () => {
    const id = await pendingOrder();
    expect((await as(app, "shop").get(`/orders/${id}`)).body).toMatchObject({ status: "PENDING", shortages: null });

    await applyStockResult({ eventType: "rejected", orderId: id, shortages: [shortage] });
    expect((await as(app, "shop").get(`/orders/${id}`)).body).toMatchObject({ status: "REJECTED", shortages: [shortage] });
  });
});
