import Link from "next/link";
import { redirect } from "next/navigation";
import { listOrdersForUser } from "@/lib/api/orders";
import { getCurrentUser } from "@/lib/auth";
import { formatPrice } from "@/lib/format";
import { ORDER_STATUS_LABEL } from "@/lib/order-status";

export default async function OrdersPage() {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent("/orders")}`);

  // Orders placed while logged in. Guest orders from before signing up
  // aren't linked to the account.
  const orders = await listOrdersForUser(user.id);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Your orders</h1>
      {orders.length === 0 ? (
        <div className="flex flex-col gap-4">
          <p className="text-zinc-600 dark:text-zinc-400">You haven&apos;t placed any orders yet.</p>
          <Link href="/" className="underline">
            Browse products
          </Link>
        </div>
      ) : (
        <ul className="divide-y divide-black/10 border-y border-black/10 dark:divide-white/15 dark:border-white/15">
          {orders.map((order) => {
            const count = order.items.reduce((sum, item) => sum + item.quantity, 0);
            return (
              <li key={order.id}>
                <Link
                  href={`/orders/${order.id}`}
                  className="flex flex-wrap items-baseline justify-between gap-2 py-4 hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <div className="flex flex-col">
                    <span className="font-medium">{new Date(order.createdAt).toLocaleDateString("en-US", { dateStyle: "medium" })}</span>
                    <span className="text-sm text-zinc-600 dark:text-zinc-400">
                      {count} {count === 1 ? "item" : "items"} · {ORDER_STATUS_LABEL[order.status]}
                    </span>
                  </div>
                  <span className="font-medium">{formatPrice(order.total)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
