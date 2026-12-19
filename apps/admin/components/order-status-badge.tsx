import type { OrderResponse } from "@/lib/api/orders";

const STYLES: Record<OrderResponse["status"], { label: string; className: string }> = {
  PENDING: { label: "Pending", className: "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300" },
  CONFIRMED: { label: "Confirmed", className: "bg-green-600/15 text-green-700 dark:text-green-400" },
  REJECTED: { label: "Rejected", className: "bg-red-600/15 text-red-700 dark:text-red-400" },
};

export function OrderStatusBadge({ status }: { status: OrderResponse["status"] }) {
  const { label, className } = STYLES[status] ?? STYLES.PENDING;
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${className}`}>{label}</span>;
}
