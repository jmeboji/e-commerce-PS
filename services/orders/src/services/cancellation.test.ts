import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { as, TEST_API_TOKENS } from "../test-callers.js";
import { prisma } from "../db/prisma.js";
import * as snsClient from "../clients/sns.client.js";

vi.mock("../clients/sns.client.js");
const publishMock = vi.mocked(snsClient.publishOrderCancelled);

const app = createApp({ apiTokens: TEST_API_TOKENS });
const ids: string[] = [];
const [productA, productB] = [randomUUID(), randomUUID()];
async function orderWithStatus(status: string) {
  const order = await prisma.order.create({
    data: {
      userId: `guest-${randomUUID()}`,
      total: "25.00",
      status,
      items: {
        create: [
          { productId: productA, quantity: 2, price: "5.00" },
          { productId: productB, quantity: 3, price: "5.00" },
        ],
      },
    },
  });
  ids.push(order.id);
  return order.id;
}

beforeEach(() => {
  vi.resetAllMocks();
});

afterAll(async () => {
  await prisma.order.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

describe("POST /orders/:id/cancel", () => {
  it.each([
    ["shop", "CUSTOMER"],
    ["admin", "ADMIN"],
  ] as const)("cancels a CONFIRMED order (called by the %s: cancelled by %s) and tells inventory what to return", async (caller, by) => {
    const id = await orderWithStatus("CONFIRMED");

    const res = await as(app, caller).post(`/orders/${id}/cancel`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id, status: "CANCELLED", cancelledBy: by });
    expect(res.body.cancelledAt).not.toBeNull();
    expect(publishMock).toHaveBeenCalledOnce();
    const event = publishMock.mock.calls[0][0];
    expect(event.orderId).toBe(id);
    expect(event.items).toEqual(
      expect.arrayContaining([
        { productId: productA, quantity: 2 },
        { productId: productB, quantity: 3 },
      ]),
    );
  });

  it.each(["PENDING", "REJECTED", "SHIPPED", "DELIVERED", "CANCELLED"])(
    "refuses a %s order with 409, without telling inventory",
    async (status) => {
      const id = await orderWithStatus(status);

      const res = await as(app, "shop").post(`/orders/${id}/cancel`);

      expect(res.status).toBe(409);
      expect(res.body.error).toContain(status);
      expect(publishMock).not.toHaveBeenCalled();
      expect((await prisma.order.findUniqueOrThrow({ where: { id } })).status).toBe(status);
    },
  );

  it("if inventory can't be told, the order stays CONFIRMED (503) and can be cancelled later", async () => {
    const id = await orderWithStatus("CONFIRMED");
    publishMock.mockRejectedValueOnce(new Error("SNS down"));

    const failed = await as(app, "shop").post(`/orders/${id}/cancel`);
    expect(failed.status).toBe(503);
    expect(await prisma.order.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "CONFIRMED", cancelledAt: null });

    expect((await as(app, "shop").post(`/orders/${id}/cancel`)).status).toBe(200);
  });

  it("cancel and ship at the same moment: exactly one wins", async () => {
    const id = await orderWithStatus("CONFIRMED");

    const [cancel, ship] = await Promise.all([
      as(app, "shop").post(`/orders/${id}/cancel`),
      as(app, "admin").post(`/orders/${id}/ship`).send({ carrier: "DPD", trackingNumber: "1" }),
    ]);

    expect([cancel.status, ship.status].sort()).toEqual([200, 409]);
    const order = await prisma.order.findUniqueOrThrow({ where: { id } });
    expect(order.status).toBe(cancel.status === 200 ? "CANCELLED" : "SHIPPED");
    expect(publishMock).toHaveBeenCalledTimes(cancel.status === 200 ? 1 : 0);
  });

  it("two cancels at once: one 200, one 409, one event", async () => {
    const id = await orderWithStatus("CONFIRMED");

    const results = await Promise.all([
      as(app, "shop").post(`/orders/${id}/cancel`),
      as(app, "admin").post(`/orders/${id}/cancel`),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(publishMock).toHaveBeenCalledOnce();
  });

  it("who cancelled comes from the caller, not the request", async () => {
    const id = await orderWithStatus("CONFIRMED");

    const res = await as(app, "shop").post(`/orders/${id}/cancel`).send({ by: "ADMIN" });

    expect(res.status).toBe(200);
    expect(res.body.cancelledBy).toBe("CUSTOMER");
  });

  it("404 for an unknown order", async () => {
    expect((await as(app, "admin").post(`/orders/${randomUUID()}/cancel`)).status).toBe(404);
    expect(publishMock).not.toHaveBeenCalled();
  });
});
