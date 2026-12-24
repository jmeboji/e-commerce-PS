import { env } from "@/lib/env";

// Local shape of the orders service's order. userId is either an account
// id (a UUID) or a guest id ("guest-..."); prices are decimal strings.
export interface OrderItemResponse {
  id: string;
  productId: string;
  quantity: number;
  price: string;
}

export interface OrderResponse {
  id: string;
  userId: string;
  // PENDING until inventory answers, then CONFIRMED or REJECTED (ECOM-32);
  // an admin moves CONFIRMED to SHIPPED, then DELIVERED (ECOM-36).
  status: "PENDING" | "CONFIRMED" | "REJECTED" | "SHIPPED" | "DELIVERED";
  // REJECTED only: what inventory couldn't cover.
  shortages: { productId: string; requested: number; available: number }[] | null;
  // Set once shipped.
  carrier: string | null;
  trackingNumber: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  total: string;
  items: OrderItemResponse[];
  createdAt: string;
}

export interface OrdersPage {
  orders: OrderResponse[];
  nextCursor: string | null;
}

// Every customer's orders, newest first. cursor is the previous page's
// nextCursor.
export async function listAllOrders(cursor?: string, limit = 50): Promise<OrdersPage> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set("cursor", cursor);
  const res = await fetch(`${env.ORDERS_URL}/orders/all?${params}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Orders service responded with ${res.status}`);
  return (await res.json()) as OrdersPage;
}

// null for an unknown or malformed id.
export async function getOrder(id: string): Promise<OrderResponse | null> {
  const res = await fetch(`${env.ORDERS_URL}/orders/${id}`, { cache: "no-store" });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`Orders service responded with ${res.status}`);
  return (await res.json()) as OrderResponse;
}

// ok: false with "conflict" when the order is no longer in the status the
// step needs (e.g. another admin got there first), "not-found" when it's
// gone, "invalid" when the service rejected the details.
export type AdvanceResult = { ok: true; order: OrderResponse } | { ok: false; reason: "conflict" | "not-found" | "invalid" };

async function advance(id: string, step: "ship" | "deliver", body?: unknown): Promise<AdvanceResult> {
  const res = await fetch(`${env.ORDERS_URL}/orders/${id}/${step}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  if (res.status === 409) return { ok: false, reason: "conflict" };
  if (res.status === 404) return { ok: false, reason: "not-found" };
  if (res.status === 400) return { ok: false, reason: "invalid" };
  if (!res.ok) throw new Error(`Orders service responded with ${res.status}`);
  return { ok: true, order: (await res.json()) as OrderResponse };
}

export function shipOrder(id: string, details: { carrier: string; trackingNumber: string }) {
  return advance(id, "ship", details);
}

export function deliverOrder(id: string) {
  return advance(id, "deliver");
}
