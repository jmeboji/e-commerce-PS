import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { as, TEST_API_TOKENS } from "./test-callers.js";
import { prisma } from "./db/prisma.js";
import * as snsClient from "./clients/sns.client.js";

vi.mock("./clients/sns.client.js");

const publishProductChangedMock = vi.mocked(snsClient.publishProductChanged);

const app = createApp({ apiTokens: TEST_API_TOKENS });

beforeEach(() => {
  vi.resetAllMocks();
  publishProductChangedMock.mockResolvedValue(undefined);
});

describe("GET /health", () => {
  it("returns ok", async () => {
    const res = await as(app, "admin").get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });
});

describe("validation", () => {
  it("rejects an invalid product payload on create", async () => {
    const res = await as(app, "admin").post("/products").send({ name: "Widget", price: -5 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Validation failed");
    expect(publishProductChangedMock).not.toHaveBeenCalled();
  });

  it("rejects a non-uuid id on get", async () => {
    const res = await as(app, "admin").get("/products/not-a-uuid");
    expect(res.status).toBe(400);
  });
});

describe("unknown routes", () => {
  it("returns 404", async () => {
    const res = await as(app, "admin").get("/does-not-exist");
    expect(res.status).toBe(404);
  });
});

describe("CRUD happy path", () => {
  const payload = {
    name: "Widget",
    description: "A basic widget",
    price: 19.99,
    sku: `WIDGET-${randomUUID()}`,
    stock: 100,
  };
  let createdId: string;

  afterAll(async () => {
    if (createdId) {
      await prisma.product.delete({ where: { id: createdId } }).catch(() => {});
    }
    await prisma.$disconnect();
  });

  it("creates a product and publishes a created event", async () => {
    const res = await as(app, "admin").post("/products").send(payload);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: payload.name,
      description: payload.description,
      price: String(payload.price),
      sku: payload.sku,
    });
    // Stock belongs to inventory now: not in the response, only in the event.
    expect(res.body).not.toHaveProperty("stock");
    expect(res.body.id).toEqual(expect.any(String));
    createdId = res.body.id;

    expect(publishProductChangedMock).toHaveBeenCalledTimes(1);
    expect(publishProductChangedMock).toHaveBeenCalledWith({
      eventType: "created",
      productId: createdId,
      name: payload.name,
      description: payload.description,
      initialStock: payload.stock,
    });
  });

  it("lists products including the created one", async () => {
    const res = await as(app, "admin").get("/products");
    expect(res.status).toBe(200);
    expect(res.body.some((product: { id: string }) => product.id === createdId)).toBe(true);
  });

  it("gets the product by id", async () => {
    const res = await as(app, "admin").get(`/products/${createdId}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: createdId,
      name: payload.name,
      sku: payload.sku,
    });
  });

  it("updates the product and publishes an updated event with the full current name/description", async () => {
    const res = await as(app, "admin").patch(`/products/${createdId}`).send({ price: 24.5 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: createdId,
      price: "24.5",
    });

    // The PATCH only touched price, but the published event must still carry
    // the product's full current name/description — recommendations needs
    // the complete text to re-embed, not just whatever this request changed.
    expect(publishProductChangedMock).toHaveBeenCalledTimes(1);
    expect(publishProductChangedMock).toHaveBeenCalledWith({
      eventType: "updated",
      productId: createdId,
      name: payload.name,
      description: payload.description,
    });
  });

  it("returns 404 when updating an unknown id", async () => {
    const res = await as(app, "admin").patch(`/products/${randomUUID()}`).send({ price: 1 });
    expect(res.status).toBe(404);
    expect(publishProductChangedMock).not.toHaveBeenCalled();
  });

  it("returns 404 when deleting an unknown id", async () => {
    const res = await as(app, "admin").delete(`/products/${randomUUID()}`);
    expect(res.status).toBe(404);
    expect(publishProductChangedMock).not.toHaveBeenCalled();
  });

  it("deletes the product and publishes a deleted event with only productId", async () => {
    const deleteRes = await as(app, "admin").delete(`/products/${createdId}`);
    expect(deleteRes.status).toBe(204);

    const getRes = await as(app, "admin").get(`/products/${createdId}`);
    expect(getRes.status).toBe(404);

    expect(publishProductChangedMock).toHaveBeenCalledTimes(1);
    expect(publishProductChangedMock).toHaveBeenCalledWith({
      eventType: "deleted",
      productId: createdId,
    });
  });
});

describe("duplicate SKU", () => {
  const ids: string[] = [];
  const newProduct = (sku: string) => ({ name: "Widget", description: "A widget", price: 9.99, sku, stock: 1 });

  afterAll(async () => {
    await prisma.product.deleteMany({ where: { id: { in: ids } } });
  });

  it("returns 409 on create, without publishing an event", async () => {
    const sku = `DUP-${randomUUID()}`;
    const first = await as(app, "admin").post("/products").send(newProduct(sku));
    ids.push(first.body.id);
    publishProductChangedMock.mockClear();

    const res = await as(app, "admin").post("/products").send(newProduct(sku));

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("A product with this SKU already exists");
    expect(publishProductChangedMock).not.toHaveBeenCalled();
  });

  it("returns 409 when PATCH changes the SKU to a taken one", async () => {
    const taken = `DUP-${randomUUID()}`;
    const a = await as(app, "admin").post("/products").send(newProduct(taken));
    const b = await as(app, "admin").post("/products").send(newProduct(`DUP-${randomUUID()}`));
    ids.push(a.body.id, b.body.id);

    const res = await as(app, "admin").patch(`/products/${b.body.id}`).send({ sku: taken });

    expect(res.status).toBe(409);
  });
});

describe("stock (owned by inventory)", () => {
  const ids: string[] = [];

  afterAll(async () => {
    await prisma.product.deleteMany({ where: { id: { in: ids } } });
  });

  it("a create without stock starts inventory at 0", async () => {
    const res = await as(app, "admin")
      .post("/products")
      .send({ name: "Widget", description: "A widget", price: 1, sku: `NOSTOCK-${randomUUID()}` });
    ids.push(res.body.id);

    expect(res.status).toBe(201);
    expect(publishProductChangedMock).toHaveBeenCalledWith(expect.objectContaining({ eventType: "created", initialStock: 0 }));
  });

  it("PATCH refuses stock and says where it lives", async () => {
    const created = await as(app, "admin")
      .post("/products")
      .send({ name: "Widget", description: "A widget", price: 1, sku: `PATCHSTOCK-${randomUUID()}` });
    ids.push(created.body.id);

    const res = await as(app, "admin").patch(`/products/${created.body.id}`).send({ stock: 5 });

    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body.details)).toContain("managed by the inventory service");
  });
});
