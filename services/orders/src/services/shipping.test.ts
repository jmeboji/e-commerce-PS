import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { as, TEST_API_TOKENS } from "../test-callers.js";
import { prisma } from "../db/prisma.js";

const app = createApp({ apiTokens: TEST_API_TOKENS });
const ids: string[] = [];
async function orderWithStatus(status: string) {
  const order = await prisma.order.create({ data: { userId: `guest-${randomUUID()}`, total: "5.00", status } });
  ids.push(order.id);
  return order.id;
}
const tracking = { carrier: "Royal Mail", trackingNumber: "AB123456789GB" };

afterAll(async () => {
  await prisma.order.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

describe("POST /orders/:id/ship", () => {
  it("CONFIRMED -> SHIPPED, recording the carrier, tracking number and time", async () => {
    const id = await orderWithStatus("CONFIRMED");
    const before = Date.now();

    const res = await as(app, "admin").post(`/orders/${id}/ship`).send({ carrier: " Royal Mail ", trackingNumber: tracking.trackingNumber });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id, status: "SHIPPED", ...tracking, deliveredAt: null });
    expect(new Date(res.body.shippedAt).getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  it.each(["PENDING", "REJECTED", "SHIPPED", "DELIVERED"])("refuses a %s order with 409 and leaves it alone", async (status) => {
    const id = await orderWithStatus(status);

    const res = await as(app, "admin").post(`/orders/${id}/ship`).send(tracking);

    expect(res.status).toBe(409);
    expect(res.body.error).toContain(status);
    const order = await prisma.order.findUniqueOrThrow({ where: { id } });
    expect(order).toMatchObject({ status, carrier: null, trackingNumber: null, shippedAt: null });
  });

  it("only one of two simultaneous ships wins", async () => {
    const id = await orderWithStatus("CONFIRMED");

    const results = await Promise.all([
      as(app, "admin").post(`/orders/${id}/ship`).send({ carrier: "A", trackingNumber: "1" }),
      as(app, "admin").post(`/orders/${id}/ship`).send({ carrier: "B", trackingNumber: "2" }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = results.find((r) => r.status === 200)!.body;
    const order = await prisma.order.findUniqueOrThrow({ where: { id } });
    expect(order.carrier).toBe(winner.carrier);
  });

  it("needs a carrier and a tracking number", async () => {
    const id = await orderWithStatus("CONFIRMED");
    for (const body of [{}, { carrier: "  ", trackingNumber: "1" }, { carrier: "A", trackingNumber: "" }]) {
      expect((await as(app, "admin").post(`/orders/${id}/ship`).send(body)).status).toBe(400);
    }
    expect((await prisma.order.findUniqueOrThrow({ where: { id } })).status).toBe("CONFIRMED");
  });

  it("404 for an unknown order, 400 for a malformed id", async () => {
    expect((await as(app, "admin").post(`/orders/${randomUUID()}/ship`).send(tracking)).status).toBe(404);
    expect((await as(app, "admin").post(`/orders/not-a-uuid/ship`).send(tracking)).status).toBe(400);
  });
});

describe("POST /orders/:id/deliver", () => {
  it("SHIPPED -> DELIVERED, keeping the tracking details", async () => {
    const id = await orderWithStatus("CONFIRMED");
    await as(app, "admin").post(`/orders/${id}/ship`).send(tracking);

    const res = await as(app, "admin").post(`/orders/${id}/deliver`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "DELIVERED", ...tracking });
    expect(res.body.deliveredAt).not.toBeNull();
  });

  it.each(["PENDING", "CONFIRMED", "REJECTED", "DELIVERED"])("refuses a %s order with 409", async (status) => {
    const id = await orderWithStatus(status);

    const res = await as(app, "admin").post(`/orders/${id}/deliver`);

    expect(res.status).toBe(409);
    expect((await prisma.order.findUniqueOrThrow({ where: { id } })).status).toBe(status);
  });

  it("404 for an unknown order", async () => {
    expect((await as(app, "admin").post(`/orders/${randomUUID()}/deliver`)).status).toBe(404);
  });
});
