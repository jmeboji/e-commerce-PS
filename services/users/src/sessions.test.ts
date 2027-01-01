import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { as, TEST_API_TOKENS } from "./test-callers.js";
import { prisma } from "./db/prisma.js";

const app = createApp({ apiTokens: TEST_API_TOKENS });
const PASSWORD = "a-long-enough-password";

let userId: string;
let email: string;

beforeEach(async () => {
  email = `user-${randomUUID()}@example.com`;
  const res = await as(app, "shop").post("/users").send({ email, name: "Ada", password: PASSWORD });
  userId = res.body.id;
});

afterEach(async () => {
  // Cascades to the user's sessions.
  await prisma.user.delete({ where: { id: userId } }).catch(() => {});
  await prisma.loginAttempt.deleteMany({ where: { email } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

// A fresh clientIp per login keeps these tests clear of the per-IP login
// limit, which would otherwise build up across runs from one machine.
const login = (body: Record<string, unknown>) =>
  as(app, "shop").post("/sessions").send({ clientIp: `test-${randomUUID()}`, ...body });
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

describe("POST /sessions", () => {
  it("logs in with the right password and returns a token, expiry and the user", async () => {
    const res = await login({ email, password: PASSWORD });

    expect(res.status).toBe(201);
    expect(res.body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(res.body.user).toMatchObject({ id: userId, email, name: "Ada" });
    expect(res.body.user).not.toHaveProperty("passwordHash");
    const days = (new Date(res.body.expiresAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThanOrEqual(30);
  });

  it("stores only a hash of the token", async () => {
    const res = await login({ email, password: PASSWORD });

    const sessions = await prisma.session.findMany({ where: { userId } });
    expect(sessions).toHaveLength(1);
    expect(sessions[0].tokenHash).not.toBe(res.body.token);
    expect(sessions[0].tokenHash).toBe(createHash("sha256").update(res.body.token).digest("hex"));
  });

  it("accepts the email in any case and with spaces", async () => {
    const res = await login({ email: `  ${email.toUpperCase()} `, password: PASSWORD });
    expect(res.status).toBe(201);
  });

  it("gives the same 401 for a wrong password and an unknown email", async () => {
    const wrongPassword = await login({ email, password: "not-the-password" });
    const unknownEmail = await login({ email: `nobody-${randomUUID()}@example.com`, password: PASSWORD });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
    expect(wrongPassword.body).toEqual({ error: "Invalid email or password" });
    expect(await prisma.session.count({ where: { userId } })).toBe(0);
  });

  it("rejects a missing password with a 400", async () => {
    const res = await login({ email });
    expect(res.status).toBe(400);
  });
});

describe("GET /sessions/current", () => {
  it("returns the logged-in user for a valid token", async () => {
    const { body } = await login({ email, password: PASSWORD });

    const res = await as(app, "shop").get("/sessions/current").set(bearer(body.token));

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: userId, email });
    expect(res.body.user).not.toHaveProperty("passwordHash");
  });

  it.each([
    ["no Authorization header", {}],
    ["an unknown token", bearer("unknown-token")],
    ["a malformed header", { Authorization: "Basic abc" }],
  ])("returns 401 for %s", async (_label, headers) => {
    const res = await as(app, "shop").get("/sessions/current").set(headers);
    expect(res.status).toBe(401);
  });

  it("returns 401 for an expired session and deletes it", async () => {
    const { body } = await login({ email, password: PASSWORD });
    await prisma.session.updateMany({ where: { userId }, data: { expiresAt: new Date(Date.now() - 1000) } });

    const res = await as(app, "shop").get("/sessions/current").set(bearer(body.token));

    expect(res.status).toBe(401);
    expect(await prisma.session.count({ where: { userId } })).toBe(0);
  });
});

describe("DELETE /sessions/current", () => {
  it("logs out: the token stops working, other sessions keep working", async () => {
    const first = await login({ email, password: PASSWORD });
    const second = await login({ email, password: PASSWORD });

    const res = await as(app, "shop").delete("/sessions/current").set(bearer(first.body.token));
    expect(res.status).toBe(204);

    expect((await as(app, "shop").get("/sessions/current").set(bearer(first.body.token))).status).toBe(401);
    expect((await as(app, "shop").get("/sessions/current").set(bearer(second.body.token))).status).toBe(200);
  });

  it("is idempotent for a token that's already logged out", async () => {
    const { body } = await login({ email, password: PASSWORD });
    await as(app, "shop").delete("/sessions/current").set(bearer(body.token));

    const res = await as(app, "shop").delete("/sessions/current").set(bearer(body.token));
    expect(res.status).toBe(204);
  });
});

describe("deleting a user", () => {
  it("ends their sessions", async () => {
    const { body } = await login({ email, password: PASSWORD });
    await as(app, "admin").delete(`/users/${userId}`);

    const res = await as(app, "shop").get("/sessions/current").set(bearer(body.token));
    expect(res.status).toBe(401);
  });
});
