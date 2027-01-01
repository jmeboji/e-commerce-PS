import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { as, TEST_API_TOKENS } from "./test-callers.js";
import { prisma } from "./db/prisma.js";
import { EMAIL_LIMIT, IP_LIMIT, WINDOW_MS } from "./services/login-attempts.service.js";

const app = createApp({ apiTokens: TEST_API_TOKENS });
const PASSWORD = "a-long-enough-password";

let userId: string;
let email: string;
let ip: string;

beforeEach(async () => {
  email = `user-${randomUUID()}@example.com`;
  ip = `test-${randomUUID()}`;
  const res = await as(app, "shop").post("/users").send({ email, name: "Ada", password: PASSWORD });
  userId = res.body.id;
});

afterEach(async () => {
  await prisma.user.delete({ where: { id: userId } }).catch(() => {});
  await prisma.loginAttempt.deleteMany({ where: { OR: [{ email }, { ip }] } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

const login = (password: string, overrides: Record<string, unknown> = {}) =>
  as(app, "shop").post("/sessions").send({ email, password, clientIp: ip, ...overrides });

async function failTimes(n: number, overrides: Record<string, unknown> = {}) {
  for (let i = 0; i < n; i++) {
    const res = await login("wrong-password", overrides);
    expect(res.status).toBe(401);
  }
}

describe("per-email login limit", () => {
  it(`allows ${EMAIL_LIMIT} failures, then refuses with 429 and Retry-After`, async () => {
    await failTimes(EMAIL_LIMIT);

    const res = await login("wrong-password");

    expect(res.status).toBe(429);
    expect(res.body.error).toBe("Too many login attempts. Try again in 15 minutes.");
    const retryAfter = Number(res.headers["retry-after"]);
    expect(retryAfter).toBeGreaterThan(WINDOW_MS / 1000 - 30);
    expect(retryAfter).toBeLessThanOrEqual(WINDOW_MS / 1000);
  });

  it("refuses even the right password while limited", async () => {
    await failTimes(EMAIL_LIMIT);

    const res = await login(PASSWORD);
    expect(res.status).toBe(429);
    expect(await prisma.session.count({ where: { userId } })).toBe(0);
  });

  it("applies per email, from any IP", async () => {
    await failTimes(EMAIL_LIMIT, { clientIp: `test-${randomUUID()}` });

    const res = await login(PASSWORD, { clientIp: `test-${randomUUID()}` });
    expect(res.status).toBe(429);
  });

  it("counts attempts on emails with no account the same way", async () => {
    const nobody = `nobody-${randomUUID()}@example.com`;
    await failTimes(EMAIL_LIMIT, { email: nobody });

    const res = await login("wrong-password", { email: nobody });
    expect(res.status).toBe(429);
    await prisma.loginAttempt.deleteMany({ where: { email: nobody } });
  });

  it("doesn't count refused attempts, so retrying doesn't extend the wait", async () => {
    await failTimes(EMAIL_LIMIT);
    await login("wrong-password");
    await login("wrong-password");

    expect(await prisma.loginAttempt.count({ where: { email } })).toBe(EMAIL_LIMIT);
  });

  it("lets the email in again once the failures leave the window", async () => {
    await failTimes(EMAIL_LIMIT);
    await prisma.loginAttempt.updateMany({
      where: { email },
      data: { createdAt: new Date(Date.now() - WINDOW_MS - 1000) },
    });

    const res = await login(PASSWORD);
    expect(res.status).toBe(201);
  });

  it("reports the time left from the oldest counted failure", async () => {
    await failTimes(EMAIL_LIMIT);
    // Pretend the oldest failure was 13 minutes ago: about 2 minutes left.
    const oldest = await prisma.loginAttempt.findFirstOrThrow({ where: { email }, orderBy: { createdAt: "asc" } });
    await prisma.loginAttempt.update({ where: { id: oldest.id }, data: { createdAt: new Date(Date.now() - 13 * 60 * 1000) } });

    const res = await login("wrong-password");
    expect(res.body.error).toBe("Too many login attempts. Try again in 2 minutes.");
    expect(Number(res.headers["retry-after"])).toBeLessThanOrEqual(120);
  });

  it("resets the count after a successful login", async () => {
    await failTimes(EMAIL_LIMIT - 1);
    expect((await login(PASSWORD)).status).toBe(201);

    await failTimes(EMAIL_LIMIT - 1);
    expect((await login(PASSWORD)).status).toBe(201);
  });

  it("holds the limit under parallel attempts", async () => {
    const responses = await Promise.all(Array.from({ length: 12 }, () => login("wrong-password")));
    const statuses = responses.map((r) => r.status);

    expect(statuses.filter((s) => s === 401).length).toBeLessThanOrEqual(EMAIL_LIMIT);
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThanOrEqual(12 - EMAIL_LIMIT);
  });
});

describe("per-IP login limit", () => {
  it(`refuses an IP after ${IP_LIMIT} failures across different emails`, async () => {
    const emails = Array.from({ length: IP_LIMIT }, () => `nobody-${randomUUID()}@example.com`);
    for (const other of emails) {
      expect((await login("wrong-password", { email: other })).status).toBe(401);
    }

    const blocked = await login(PASSWORD);
    expect(blocked.status).toBe(429);

    const otherIp = await login(PASSWORD, { clientIp: `test-${randomUUID()}` });
    expect(otherIp.status).toBe(201);
    await prisma.loginAttempt.deleteMany({ where: { email: { in: emails } } });
  });
});
