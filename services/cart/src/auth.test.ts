import "dotenv/config";
import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "./app.js";
import { prisma } from "./db/prisma.js";
import { CALLERS, parseApiTokens, type Caller } from "./middleware/auth.js";
import { as, TEST_API_TOKENS, testToken } from "./test-callers.js";

// ECOM-39: only our own callers get in, and each only to its own routes.
const app = createApp({ apiTokens: TEST_API_TOKENS });
const SERVICE_TOKEN_REFUSED = "Missing or unrecognised service token";

afterAll(async () => {
  await prisma.$disconnect();
});

describe("service tokens", () => {
  it("/health needs no token", async () => {
    expect((await request(app).get("/health")).status).toBe(200);
  });

  it("401 with no token, an unknown one, or a token sent as Authorization", async () => {
    for (const req of [
      request(app).get("/carts/00000000-0000-4000-8000-000000000000"),
      request(app).get("/carts/00000000-0000-4000-8000-000000000000").set("X-Service-Token", "not-a-real-token-at-all"),
      request(app).get("/carts/00000000-0000-4000-8000-000000000000").set("Authorization", `Bearer ${testToken("admin")}`),
    ]) {
      const res = await req;
      expect(res.status).toBe(401);
      expect(res.body.error).toBe(SERVICE_TOKEN_REFUSED);
    }
  });

  it("a service with a narrower list refuses callers left off it", async () => {
    const onlyAdmin = createApp({ apiTokens: parseApiTokens(`admin:${testToken("admin")}`) });
    expect((await as(onlyAdmin, "shop").get("/carts/00000000-0000-4000-8000-000000000000")).status).toBe(401);
  });
});

// Every route, and which callers may use it. Everyone else gets 403 before
// the route does anything; an allowed caller gets past the check (whatever
// the route then answers).
const ROUTES: [method: "get" | "post" | "put" | "patch" | "delete", path: string, allowed: Caller[]][] = [
  ["get", "/carts/00000000-0000-4000-8000-000000000000", ["shop", "orders"]],
  ["post", "/carts", ["shop"]],
  ["post", "/carts/00000000-0000-4000-8000-000000000000/items", ["shop"]],
  ["delete", "/carts/00000000-0000-4000-8000-000000000000/items", ["shop", "orders"]],
  ["patch", "/carts/00000000-0000-4000-8000-000000000000/items/00000000-0000-4000-8000-000000000000", ["shop"]],
  ["delete", "/carts/00000000-0000-4000-8000-000000000000/items/00000000-0000-4000-8000-000000000000", ["shop"]],
  ["post", "/carts/00000000-0000-4000-8000-000000000000/merge", ["shop"]],
];

describe.each(ROUTES)("%s %s", (method, path, allowed) => {
  it.each(CALLERS.map((c) => [c, allowed.includes(c)] as const))("%s allowed: %s", async (caller, isAllowed) => {
    const res = await as(app, caller)[method](path).send({});
    if (isAllowed) {
      // (A 401 can still come from the route itself, e.g. no login session.)
      expect(res.status).not.toBe(403);
      expect(res.body.error).not.toBe(SERVICE_TOKEN_REFUSED);
    } else {
      expect(res.status).toBe(403);
    }
  });
});

describe("parseApiTokens", () => {
  it("reads caller:token pairs", () => {
    const tokens = parseApiTokens("shop:aaaaaaaaaaaaaaaa, admin:bbbbbbbbbbbbbbbb");
    expect([...tokens.values()].sort()).toEqual(["admin", "shop"]);
  });

  it.each([
    ["", "at least one caller"],
    ["stranger:aaaaaaaaaaaaaaaa", "isn't a known caller"],
    ["shop", "isn't a known caller"],
    ["shop:short", "at least 16 characters"],
    ["shop:aaaaaaaaaaaaaaaa,admin:aaaaaaaaaaaaaaaa", "share a token"],
  ])("refuses %j", (raw, message) => {
    expect(() => parseApiTokens(raw)).toThrow(message);
  });

  it("a production service refuses the published example tokens", () => {
    expect(() => parseApiTokens("shop:dev-shop-token-not-secret", { production: true })).toThrow("published example");
    expect(() => parseApiTokens("shop:dev-shop-token-not-secret")).not.toThrow();
  });
});
