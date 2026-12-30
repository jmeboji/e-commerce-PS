import type { OrderResponse } from "@/lib/api/orders";

// How each order status reads to a shopper.
export const ORDER_STATUS_LABEL: Record<OrderResponse["status"], string> = {
  PENDING: "Confirming",
  CONFIRMED: "Confirmed",
  REJECTED: "Couldn't be completed",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};
