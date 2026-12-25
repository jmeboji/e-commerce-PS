import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrder } from "@/lib/api/orders";
import { getProduct } from "@/lib/api/products";
import { requireAdmin } from "@/lib/auth";
import { describeCustomers } from "@/lib/customers";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { CancelOrderButton, DeliverOrderButton, ShipOrderForm } from "@/components/order-shipping";
import { formatPrice } from "@/lib/format";
import { cancelOrderAction, deliverOrderAction, shipOrderAction } from "../actions";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

export default async function OrderPage({ params }: PageProps<"/orders/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const order = await getOrder(id);
  if (!order) notFound();

  // The order keeps its own price copy per item; names come from products
  // (null if the product has since been deleted).
  const [customers, products] = await Promise.all([
    describeCustomers([order.userId]),
    Promise.all(order.items.map((item) => getProduct(item.productId))),
  ]);
  const customer = customers.get(order.userId);

  return (
    <div className="flex flex-col gap-6">
      <Link href="/orders" className="text-sm hover:underline">
        ← All orders
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Order {order.id.slice(0, 8)}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          <OrderStatusBadge status={order.status} />{" "}
          {when(order.createdAt)} ·{" "}
          {customer?.label}
          {customer?.email && ` (${customer.email})`}
        </p>
        <p className="font-mono text-xs text-zinc-500">{order.id}</p>
      </div>
      {order.status === "REJECTED" && (
        <div className="flex flex-col gap-1 rounded-lg border border-red-600/40 p-4 text-sm">
          <p className="font-medium">Rejected by inventory: not enough stock.</p>
          <ul className="list-disc pl-5">
            {(order.shortages ?? []).map((s) => {
              const product = products[order.items.findIndex((item) => item.productId === s.productId)];
              return (
                <li key={s.productId}>
                  {product?.name ?? "Deleted product"}: requested {s.requested}, available {s.available}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {order.status === "CONFIRMED" && (
        <>
          <ShipOrderForm action={shipOrderAction.bind(null, order.id)} />
          <CancelOrderButton action={cancelOrderAction.bind(null, order.id)} />
        </>
      )}
      {order.status === "CANCELLED" && (
        <p className="rounded-lg border border-amber-600/40 p-4 text-sm">
          Cancelled by {order.cancelledBy === "ADMIN" ? "an admin" : "the customer"}
          {order.cancelledAt ? ` on ${when(order.cancelledAt)}` : ""}. Its stock was returned to inventory.
        </p>
      )}
      {(order.status === "SHIPPED" || order.status === "DELIVERED") && (
        <div className="flex flex-col gap-3 rounded-lg border border-black/10 p-4 text-sm dark:border-white/15">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-zinc-600 dark:text-zinc-400">Carrier</dt>
            <dd>{order.carrier}</dd>
            <dt className="text-zinc-600 dark:text-zinc-400">Tracking number</dt>
            <dd className="font-mono">{order.trackingNumber}</dd>
            {order.shippedAt && (
              <>
                <dt className="text-zinc-600 dark:text-zinc-400">Shipped</dt>
                <dd>{when(order.shippedAt)}</dd>
              </>
            )}
            {order.deliveredAt && (
              <>
                <dt className="text-zinc-600 dark:text-zinc-400">Delivered</dt>
                <dd>{when(order.deliveredAt)}</dd>
              </>
            )}
          </dl>
          {order.status === "SHIPPED" && <DeliverOrderButton action={deliverOrderAction.bind(null, order.id)} />}
        </div>
      )}
      <table className="w-full text-left text-sm">
        <thead className="border-b border-black/10 text-zinc-600 dark:border-white/15 dark:text-zinc-400">
          <tr>
            <th className="py-2 pr-4 font-medium">Product</th>
            <th className="py-2 pr-4 text-right font-medium">Quantity</th>
            <th className="py-2 pr-4 text-right font-medium">Price</th>
            <th className="py-2 text-right font-medium">Line total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-black/10 dark:divide-white/15">
          {order.items.map((item, i) => {
            const product = products[i];
            return (
              <tr key={item.id}>
                <td className="py-2 pr-4">
                  {product ? (
                    <Link href={`/products/${product.id}`} className="hover:underline">
                      {product.name}
                    </Link>
                  ) : (
                    <span className="text-zinc-500">Deleted product</span>
                  )}
                </td>
                <td className="py-2 pr-4 text-right tabular-nums">{item.quantity}</td>
                <td className="py-2 pr-4 text-right tabular-nums">{formatPrice(item.price)}</td>
                <td className="py-2 text-right tabular-nums">{formatPrice(String(Number(item.price) * item.quantity))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="self-end text-lg font-semibold">Total {formatPrice(order.total)}</p>
    </div>
  );
}
