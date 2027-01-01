import { env } from "@/lib/env";
import { serviceFetch } from "@/lib/api/service-fetch";

// Local shape of the users service's public user (it never sends the
// password hash). Same boundary rule as lib/api/products.ts.
export interface UserResponse {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface SessionResponse {
  token: string;
  expiresAt: string;
  user: UserResponse;
}

export type CreateUserResult =
  | { ok: true; user: UserResponse }
  | { ok: false; reason: "email-taken" | "invalid" };

export async function createUser(input: { name: string; email: string; password: string }): Promise<CreateUserResult> {
  const res = await serviceFetch(`${env.USERS_URL}/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (res.status === 409) return { ok: false, reason: "email-taken" };
  if (res.status === 400) return { ok: false, reason: "invalid" };
  if (!res.ok) throw new Error(`Users service responded with ${res.status}`);
  return { ok: true, user: (await res.json()) as UserResponse };
}

export type CreateSessionResult =
  | { ok: true; session: SessionResponse }
  // Wrong email or password (the service doesn't say which).
  | { ok: false; reason: "invalid" }
  // Too many failed attempts; message says how long to wait.
  | { ok: false; reason: "rate-limited"; message: string };

// clientIp feeds the users service's per-IP login limit: it can't see the
// shopper's address itself, since this call comes from the web server.
export async function createSession(email: string, password: string, clientIp?: string): Promise<CreateSessionResult> {
  const res = await serviceFetch(`${env.USERS_URL}/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, clientIp }),
  });
  if (res.status === 401 || res.status === 400) return { ok: false, reason: "invalid" };
  if (res.status === 429) {
    const { error } = (await res.json()) as { error: string };
    return { ok: false, reason: "rate-limited", message: error };
  }
  if (!res.ok) throw new Error(`Users service responded with ${res.status}`);
  return { ok: true, session: (await res.json()) as SessionResponse };
}

// null means the token is unknown, expired or logged out.
export async function getSessionUser(token: string): Promise<UserResponse | null> {
  const res = await serviceFetch(`${env.USERS_URL}/sessions/current`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`Users service responded with ${res.status}`);
  return ((await res.json()) as { user: UserResponse }).user;
}

export async function deleteSession(token: string): Promise<void> {
  const res = await serviceFetch(`${env.USERS_URL}/sessions/current`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok && res.status !== 401) throw new Error(`Users service responded with ${res.status}`);
}
