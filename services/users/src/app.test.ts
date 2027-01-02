import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { as, TEST_API_TOKENS } from "./test-callers.js";
import { prisma } from "./db/prisma.js";
import { verifyPassword } from "./lib/password.js";
import { setUserRole } from "./services/users.service.js";

const app = createApp({ apiTokens: TEST_API_TOKENS });

describe("GET /health", () => {
  it("returns ok", async () => {
    const res = await as(app, "admin").get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });
});

describe("validation", () => {
  it("rejects an invalid user payload on create", async () => {
    const res = await as(app, "shop").post("/users").send({ email: "not-an-email" });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Validation failed");
  });

  it("rejects a non-uuid id on get", async () => {
    const res = await as(app, "admin").get("/users/not-a-uuid");
    expect(res.status).toBe(400);
  });
});

describe("unknown routes", () => {
  it("returns 404", async () => {
    const res = await as(app, "admin").get("/does-not-exist");
    expect(res.status).toBe(404);
  });
});

describe("POST /users", () => {
  const created: string[] = [];
  const newUser = (overrides: Record<string, unknown> = {}) => ({
    email: `user-${randomUUID()}@example.com`,
    name: "Ada",
    password: "a-long-enough-password",
    ...overrides,
  });
  async function create(body: Record<string, unknown>) {
    const res = await as(app, "shop").post("/users").send(body);
    if (res.status === 201) created.push(res.body.id);
    return res;
  }

  afterEach(async () => {
    await prisma.user.deleteMany({ where: { id: { in: created.splice(0) } } });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("creates a user and never returns the password or its hash", async () => {
    const body = newUser();
    const res = await create(body);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ email: body.email, name: "Ada" });
    expect(res.body).not.toHaveProperty("passwordHash");
    expect(res.body).not.toHaveProperty("password");
    expect(JSON.stringify(res.body)).not.toContain(body.password);
  });

  it("stores a verifiable hash, not the password", async () => {
    const body = newUser();
    const res = await create(body);

    const { passwordHash } = await prisma.user.findUniqueOrThrow({
      where: { id: res.body.id },
      omit: { passwordHash: false },
    });
    expect(passwordHash).not.toContain(body.password);
    expect(await verifyPassword(body.password, passwordHash)).toBe(true);
  });

  it("normalises the email to trimmed lowercase", async () => {
    const res = await create(newUser({ email: "  Mixed.Case@Example.COM " }));
    expect(res.body.email).toBe("mixed.case@example.com");
  });

  it("returns 409 for an email that's already taken, ignoring case", async () => {
    const body = newUser();
    await create(body);

    const res = await create(newUser({ email: body.email.toUpperCase() }));
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("A user with this email already exists");
  });

  it.each([
    ["a missing password", { password: undefined }],
    ["a 7-character password", { password: "1234567" }],
    ["a 129-character password", { password: "x".repeat(129) }],
    ["a blank name", { name: "   " }],
  ])("rejects %s with a 400", async (_label, overrides) => {
    const res = await create(newUser(overrides));
    expect(res.status).toBe(400);
  });

  it("leaves the hash out of GET /users/:id and GET /users", async () => {
    const res = await create(newUser());

    const one = await as(app, "admin").get(`/users/${res.body.id}`);
    expect(one.status).toBe(200);
    expect(one.body).not.toHaveProperty("passwordHash");

    const all = await as(app, "admin").get("/users");
    expect(all.body.every((u: object) => !("passwordHash" in u))).toBe(true);
  });

  it("returns 409 when PATCH changes the email to one that's taken", async () => {
    const taken = newUser();
    await create(taken);
    const other = await create(newUser());

    const res = await as(app, "admin").patch(`/users/${other.body.id}`).send({ email: taken.email });
    expect(res.status).toBe(409);
  });

  it("ignores a password sent to PATCH", async () => {
    const body = newUser();
    const res = await create(body);

    await as(app, "admin").patch(`/users/${res.body.id}`).send({ name: "Grace", password: "a-different-password" });

    const { passwordHash } = await prisma.user.findUniqueOrThrow({
      where: { id: res.body.id },
      omit: { passwordHash: false },
    });
    expect(await verifyPassword(body.password, passwordHash)).toBe(true);
  });
});

describe("roles", () => {
  const ids: string[] = [];
  const signUp = async (body: Record<string, unknown> = {}) => {
    const res = await as(app, "shop")
      .post("/users")
      .send({ email: `user-${randomUUID()}@example.com`, name: "Ada", password: "a-long-enough-password", ...body });
    ids.push(res.body.id);
    return res;
  };

  afterEach(async () => {
    await prisma.user.deleteMany({ where: { id: { in: ids.splice(0) } } });
  });

  it("new accounts are customers, and the role is in responses", async () => {
    const res = await signUp();
    expect(res.body.role).toBe("CUSTOMER");
    expect((await as(app, "admin").get(`/users/${res.body.id}`)).body.role).toBe("CUSTOMER");
  });

  it("ignores a role sent at sign-up", async () => {
    const res = await signUp({ role: "ADMIN" });
    expect(res.status).toBe(201);
    expect(res.body.role).toBe("CUSTOMER");
  });

  it("ignores a role sent to PATCH", async () => {
    const created = await signUp();
    await as(app, "admin").patch(`/users/${created.body.id}`).send({ role: "ADMIN" });
    expect((await as(app, "admin").get(`/users/${created.body.id}`)).body.role).toBe("CUSTOMER");
  });

  it("setUserRole promotes and revokes by email, in any case", async () => {
    const created = await signUp();
    expect((await setUserRole(created.body.email.toUpperCase(), "ADMIN")).role).toBe("ADMIN");
    expect((await setUserRole(created.body.email, "CUSTOMER")).role).toBe("CUSTOMER");
  });

  it("setUserRole 404s for an unknown email", async () => {
    await expect(setUserRole(`nobody-${randomUUID()}@example.com`, "ADMIN")).rejects.toMatchObject({ status: 404 });
  });
});
