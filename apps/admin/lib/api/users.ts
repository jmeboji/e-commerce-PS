import { env } from "@/lib/env";
import { serviceFetch } from "@/lib/api/service-fetch";

// Local shape of the users service's public user (it never sends the
// password hash). Kept separate from apps/web's copy on purpose: each app
// consumes the contract on its own.
export interface UserResponse {
  id: string;
  email: string;
  name: string;
  role: "CUSTOMER" | "ADMIN";
  createdAt: string;
  updatedAt: string;
}

export interface SessionResponse {
  token: string;
  expiresAt: string;
  user: UserResponse;
}

export type CreateSessionResult =
  | { ok: true; session: SessionResponse }
  | { ok: false; reason: "invalid" }
  | { ok: false; reason: "rate-limited"; message: string };

// Same login endpoint (and login limit) as the shop.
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

// null for an unknown (e.g. deleted) or malformed id.
export async function getUser(id: string): Promise<UserResponse | null> {
  const res = await serviceFetch(`${env.USERS_URL}/users/${id}`, { cache: "no-store" });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`Users service responded with ${res.status}`);
  return (await res.json()) as UserResponse;
}
