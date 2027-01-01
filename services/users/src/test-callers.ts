import request from "supertest";
import type { Express } from "express";
import { CALLERS, parseApiTokens, type Caller } from "./middleware/auth.js";

// For tests only: a fixed token per caller, passed to createApp({ apiTokens }),
// and a supertest client that sends the given caller's token.
export const testToken = (caller: Caller) => `test-${caller}-token-0123456789`;
export const TEST_API_TOKENS = parseApiTokens(CALLERS.map((c) => `${c}:${testToken(c)}`).join(","));

export function as(app: Express, caller: Caller) {
  const agent = request(app);
  const auth = { "X-Service-Token": testToken(caller) };
  return {
    get: (url: string) => agent.get(url).set(auth),
    post: (url: string) => agent.post(url).set(auth),
    put: (url: string) => agent.put(url).set(auth),
    patch: (url: string) => agent.patch(url).set(auth),
    delete: (url: string) => agent.delete(url).set(auth),
  };
}
