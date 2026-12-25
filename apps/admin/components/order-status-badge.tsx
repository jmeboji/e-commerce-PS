import type { OrderResponse } from "@/lib/api/orders";

const STYLES: Record<OrderResponse["status"], { label: string; className: string }> = {
  PENDING: { label: "Pending", className: "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300" },
  CONFIRMED: { label: "Confirmed", className: "bg-green-600/15 text-green-700 dark:text-green-400" },
  REJECTED: { label: "Rejected", className: "bg-red-600/15 text-red-700 dark:text-red-400" },
  SHIPPED: { label: "Shipped", className: "bg-blue-600/15 text-blue-700 dark:text-blue-400" },
  CANCELLED: { label: "Cancelled", className: "bg-amber-600/15 text-amber-700 dark:text-amber-400" },
  DELIVERED: { label: "Delivered", className: "bg-violet-600/15 text-violet-700 dark:text-violet-400" },
};

export function OrderStatusBadge({ status }: { status: OrderResponse["status"] }) {
  const { label, className } = STYLES[status] ?? STYLES.PENDING;
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${className}`}>{label}</span>;
}
