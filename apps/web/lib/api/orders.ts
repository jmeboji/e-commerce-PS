import { env } from "@/lib/env";
import { serviceFetch } from "@/lib/api/service-fetch";

export interface OrderItemResponse {
  id: string;
  orderId: string;
  productId: string;
  quantity: number;
  price: string;
  createdAt: string;
}

export interface OrderResponse {
  id: string;
  userId: string;
  // PENDING until inventory answers, then CONFIRMED or REJECTED (ECOM-32);
  // the shop's staff then mark it SHIPPED and DELIVERED (ECOM-36).
  // A CONFIRMED order can instead be CANCELLED (ECOM-37).
  status: "PENDING" | "CONFIRMED" | "REJECTED" | "SHIPPED" | "DELIVERED" | "CANCELLED";
  // REJECTED only: what inventory couldn't cover.
  shortages: { productId: string; requested: number; available: number }[] | null;
  // Set once shipped.
  carrier: string | null;
  trackingNumber: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  // Set once cancelled.
  cancelledAt: string | null;
  cancelledBy: "CUSTOMER" | "ADMIN" | null;
  total: string;
  items: OrderItemResponse[];
  createdAt: string;
  updatedAt: string;
}

export async function createOrder(userId: string, cartId: string): Promise<OrderResponse> {
  const res = await serviceFetch(`${env.ORDERS_URL}/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, cartId }),
  });
  if (!res.ok) throw new Error(`Orders service responded with ${res.status}`);
  return (await res.json()) as OrderResponse;
}

export async function getOrderById(id: string): Promise<OrderResponse | null> {
  const res = await serviceFetch(`${env.ORDERS_URL}/orders/${id}`, { cache: "no-store" });
  // 400 is orders rejecting a malformed (non-UUID) id; same answer as 404.
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`Orders service responded with ${res.status}`);
  return (await res.json()) as OrderResponse;
}

// Newest first.
export async function listOrdersForUser(userId: string): Promise<OrderResponse[]> {
  const res = await serviceFetch(`${env.ORDERS_URL}/orders?userId=${encodeURIComponent(userId)}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Orders service responded with ${res.status}`);
  return (await res.json()) as OrderResponse[];
}

// ok: false with "conflict" when the order is no longer CONFIRMED (shipped,
// or already cancelled), "unavailable" when orders couldn't reach
// inventory and nothing changed.
export async function cancelOrder(id: string): Promise<{ ok: true } | { ok: false; reason: "conflict" | "unavailable" }> {
  const res = await serviceFetch(`${env.ORDERS_URL}/orders/${id}/cancel`, {
    // Recorded as cancelled by the customer: orders takes that from the
    // shop's token.
    method: "POST",
  });
  if (res.status === 409) return { ok: false, reason: "conflict" };
  if (res.status === 503) return { ok: false, reason: "unavailable" };
  if (!res.ok) throw new Error(`Orders service responded with ${res.status}`);
  return { ok: true };
}
