import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

// Service-to-service authentication (ECOM-39). Every caller (our two apps
// and the services that call each other) has its own secret token, sent in
// an X-Service-Token header. Not Authorization: that carries a shopper's or
// admin's login session to the users service. Each service lists the callers it
// accepts in API_TOKENS, and each route says which of them may use it.
// Only /health is open.
//
// This file is the same in every Node service (like error-handler.ts);
// change them together.

export const CALLERS = ["shop", "admin", "orders", "cart", "recommendations"] as const;
export type Caller = (typeof CALLERS)[number];

// Keyed by a hash of the token, so looking one up doesn't compare secrets
// character by character.
export type ApiTokens = ReadonlyMap<string, Caller>;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

// The published example tokens contain this; a production service refuses
// them.
const EXAMPLE_MARKER = "not-secret";

// "shop:<token>,admin:<token>". Throws on anything malformed, so a bad
// setting stops the service at startup instead of locking everyone out.
export function parseApiTokens(raw: string, { production = false } = {}): ApiTokens {
  const tokens = new Map<string, Caller>();
  for (const entry of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
    const separator = entry.indexOf(":");
    const caller = entry.slice(0, separator) as Caller;
    const token = entry.slice(separator + 1);
    if (separator < 1 || !CALLERS.includes(caller)) {
      throw new Error(`API_TOKENS: "${entry.slice(0, Math.max(separator, 0))}" isn't a known caller (${CALLERS.join(", ")})`);
    }
    if (token.length < 16) throw new Error(`API_TOKENS: the token for ${caller} must be at least 16 characters`);
    if (production && token.includes(EXAMPLE_MARKER)) {
      throw new Error(`API_TOKENS: the token for ${caller} is the published example; set a real secret`);
    }
    if (tokens.has(hash(token))) throw new Error(`API_TOKENS: two callers share a token`);
    tokens.set(hash(token), caller);
  }
  if (tokens.size === 0) throw new Error("API_TOKENS must list at least one caller");
  return tokens;
}

export function callerOf(res: Response): Caller {
  return res.locals.caller as Caller;
}

// 401 unless the request carries a token this service accepts.
export function authenticate(tokens: ApiTokens) {
  return (req: Request, res: Response, next: NextFunction) => {
    const token = req.get("x-service-token");
    const caller = token ? tokens.get(hash(token)) : undefined;
    if (!caller) {
      res.status(401).json({ error: "Missing or unrecognised service token" });
      return;
    }
    res.locals.caller = caller;
    next();
  };
}

// 403 unless the authenticated caller is one of these.
export function allow(...callers: Caller[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (callers.includes(callerOf(res))) {
      next();
      return;
    }
    res.status(403).json({ error: `${callerOf(res)} may not call ${req.method} ${req.baseUrl}${req.route?.path ?? ""}` });
  };
}
