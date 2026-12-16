import Link from "next/link";
import { listAllOrders } from "@/lib/api/orders";
import { requireAdmin } from "@/lib/auth";
import { describeCustomers } from "@/lib/customers";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { formatPrice } from "@/lib/format";

export default async function OrdersPage({ searchParams }: PageProps<"/orders">) {
  await requireAdmin();
  const { cursor } = await searchParams;
  const { orders, nextCursor } = await listAllOrders(typeof cursor === "string" ? cursor : undefined);
  const customers = await describeCustomers(orders.map((o) => o.userId));

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Orders</h1>
      {orders.length === 0 ? (
        <p className="text-zinc-600 dark:text-zinc-400">No orders{cursor ? " older than these" : " yet"}.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-black/10 text-zinc-600 dark:border-white/15 dark:text-zinc-400">
              <tr>
                <th className="py-2 pr-4 font-medium">Placed</th>
                <th className="py-2 pr-4 font-medium">Customer</th>
                <th className="py-2 pr-4 text-right font-medium">Items</th>
                <th className="py-2 pr-4 text-right font-medium">Total</th>
                <th className="py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10 dark:divide-white/15">
              {orders.map((order) => {
                const customer = customers.get(order.userId);
                const items = order.items.reduce((sum, item) => sum + item.quantity, 0);
                return (
                  <tr key={order.id}>
                    <td className="py-2 pr-4">
                      <Link href={`/orders/${order.id}`} className="font-medium hover:underline">
                        {new Date(order.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
                      </Link>
                    </td>
                    <td className="py-2 pr-4">
                      {customer?.label}
                      {customer?.email && <span className="block text-xs text-zinc-500">{customer.email}</span>}
                    </td>
                    <td className="py-2 pr-4 text-right tabular-nums">{items}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{formatPrice(order.total)}</td>
                    <td className="py-2">
                      <OrderStatusBadge status={order.status} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex gap-4 text-sm">
        {cursor && (
          <Link href="/orders" className="hover:underline">
            ← Newest orders
          </Link>
        )}
        {nextCursor && (
          <Link href={`/orders?cursor=${nextCursor}`} className="hover:underline">
            Older orders →
          </Link>
        )}
      </div>
    </div>
  );
}
