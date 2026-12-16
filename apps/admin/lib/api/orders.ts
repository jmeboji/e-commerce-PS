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
  // PENDING until inventory answers, then CONFIRMED or REJECTED (ECOM-32).
  status: "PENDING" | "CONFIRMED" | "REJECTED";
  // REJECTED only: what inventory couldn't cover.
  shortages: { productId: string; requested: number; available: number }[] | null;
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
