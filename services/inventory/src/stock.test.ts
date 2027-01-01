import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { as, TEST_API_TOKENS } from "./test-callers.js";
import { prisma } from "./db/prisma.js";
import { processProductChanged } from "./services/stock.service.js";

const app = createApp({ apiTokens: TEST_API_TOKENS });
const productIds: string[] = [];
const messageIds: string[] = [];
const newProductId = () => {
  const id = randomUUID();
  productIds.push(id);
  return id;
};
const newMessageId = () => {
  const id = `test-${randomUUID()}`;
  messageIds.push(id);
  return id;
};

afterEach(async () => {
  const ids = productIds.splice(0);
  await prisma.inventory.deleteMany({ where: { productId: { in: ids } } });
  await prisma.deletedProduct.deleteMany({ where: { productId: { in: ids } } });
  await prisma.processedMessage.deleteMany({ where: { messageId: { in: messageIds.splice(0) } } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("PUT /inventory/:productId", () => {
  it("creates a row, then sets an absolute stock level", async () => {
    const productId = newProductId();

    const created = await as(app, "admin").put(`/inventory/${productId}`).send({ stock: 12 });
    const updated = await as(app, "admin").put(`/inventory/${productId}`).send({ stock: 5 });

    expect(created.status).toBe(200);
    expect(created.body).toEqual({ productId, stock: 12 });
    expect(updated.body).toEqual({ productId, stock: 5 });
  });

  it.each([-1, 1.5, "3", 1_000_001])("rejects stock %j with a 400", async (stock) => {
    const res = await as(app, "admin").put(`/inventory/${newProductId()}`).send({ stock });
    expect(res.status).toBe(400);
  });

  it("rejects a non-uuid product id with a 400", async () => {
    const res = await as(app, "admin").put("/inventory/nope").send({ stock: 1 });
    expect(res.status).toBe(400);
  });
});

describe("GET /inventory", () => {
  it("returns one product's stock, or 404 without a row", async () => {
    const productId = newProductId();
    await as(app, "admin").put(`/inventory/${productId}`).send({ stock: 7 });

    expect((await as(app, "admin").get(`/inventory/${productId}`)).body).toEqual({ productId, stock: 7 });
    expect((await as(app, "admin").get(`/inventory/${randomUUID()}`)).status).toBe(404);
  });

  it("lists several products' stock, leaving out ones without a row", async () => {
    const a = newProductId();
    const b = newProductId();
    await as(app, "admin").put(`/inventory/${a}`).send({ stock: 1 });
    await as(app, "admin").put(`/inventory/${b}`).send({ stock: 2 });

    const res = await as(app, "admin").get("/inventory").query({ productIds: [a, b, randomUUID()].join(",") });

    expect(res.status).toBe(200);
    expect(res.body).toEqual(expect.arrayContaining([{ productId: a, stock: 1 }, { productId: b, stock: 2 }]));
    expect(res.body).toHaveLength(2);
  });

  it("rejects a list without productIds, or with a bad id", async () => {
    expect((await as(app, "admin").get("/inventory")).status).toBe(400);
    expect((await as(app, "admin").get("/inventory").query({ productIds: "nope" })).status).toBe(400);
  });
});

describe("processProductChanged", () => {
  const stockOf = async (productId: string) => (await prisma.inventory.findUnique({ where: { productId } }))?.stock;

  it("created: makes a row with the product's starting stock", async () => {
    const productId = newProductId();
    await processProductChanged(newMessageId(), { eventType: "created", productId, initialStock: 25 });
    expect(await stockOf(productId)).toBe(25);
  });

  it("created without initialStock starts at 0", async () => {
    const productId = newProductId();
    await processProductChanged(newMessageId(), { eventType: "created", productId });
    expect(await stockOf(productId)).toBe(0);
  });

  it("created never overwrites an existing row (redelivery, backfill)", async () => {
    const productId = newProductId();
    await processProductChanged(newMessageId(), { eventType: "created", productId, initialStock: 25 });
    await as(app, "admin").put(`/inventory/${productId}`).send({ stock: 3 });

    await processProductChanged(newMessageId(), { eventType: "created", productId, initialStock: 25 });
    expect(await stockOf(productId)).toBe(3);
  });

  it("the same message twice is applied once", async () => {
    const productId = newProductId();
    const messageId = newMessageId();
    await processProductChanged(messageId, { eventType: "created", productId, initialStock: 4 });
    await prisma.inventory.delete({ where: { productId } });

    await processProductChanged(messageId, { eventType: "created", productId, initialStock: 4 });
    expect(await stockOf(productId)).toBeUndefined();
  });

  it("deleted: removes the row, and is fine when there's none", async () => {
    const productId = newProductId();
    await processProductChanged(newMessageId(), { eventType: "created", productId, initialStock: 9 });

    await processProductChanged(newMessageId(), { eventType: "deleted", productId });
    await processProductChanged(newMessageId(), { eventType: "deleted", productId });
    expect(await stockOf(productId)).toBeUndefined();
  });

  it("a created that arrives after its deleted (out of order) doesn't bring the row back", async () => {
    const productId = newProductId();
    await processProductChanged(newMessageId(), { eventType: "created", productId, initialStock: 9 });
    await processProductChanged(newMessageId(), { eventType: "deleted", productId });

    await processProductChanged(newMessageId(), { eventType: "created", productId, initialStock: 9 });
    expect(await stockOf(productId)).toBeUndefined();
  });

  it("a created that arrives only after its deleted creates no row at all", async () => {
    const productId = newProductId();
    await processProductChanged(newMessageId(), { eventType: "deleted", productId });
    await processProductChanged(newMessageId(), { eventType: "created", productId, initialStock: 4 });
    expect(await stockOf(productId)).toBeUndefined();
  });

  it("updated: leaves stock alone", async () => {
    const productId = newProductId();
    await processProductChanged(newMessageId(), { eventType: "created", productId, initialStock: 9 });
    await processProductChanged(newMessageId(), { eventType: "updated", productId });
    expect(await stockOf(productId)).toBe(9);
  });
});
