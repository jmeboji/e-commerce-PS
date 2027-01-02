import { env } from "@/lib/env";

// fetch, with the admin app's token for the services (ECOM-39). Every call to one
// of our services goes through this; a service answers 401 without it.
// Server-side only: SERVICE_TOKEN has no NEXT_PUBLIC_ prefix, so it never
// reaches browser code.
export function serviceFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  // Its own header: Authorization carries the user's login session.
  headers.set("X-Service-Token", env.SERVICE_TOKEN);
  return fetch(url, { ...init, headers });
}
