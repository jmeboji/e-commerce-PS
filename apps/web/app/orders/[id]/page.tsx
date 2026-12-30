import Link from "next/link";
import { notFound } from "next/navigation";
import { CancelOrder } from "@/components/cancel-order";
import { RefreshWhilePending } from "@/components/refresh-while-pending";
import { getOrderById } from "@/lib/api/orders";
import { getProductById } from "@/lib/api/products";
import { getCurrentUser } from "@/lib/auth";
import { getGuestId } from "@/lib/cart-session";
import { formatPrice } from "@/lib/format";
import { fromCents, toCents } from "@/lib/money";
import { cancelOrderAction } from "../actions";

const HEADINGS: Record<string, string> = {
  PENDING: "Order placed",
  CONFIRMED: "Order confirmed",
  REJECTED: "Sorry, we couldn't complete this order",
  SHIPPED: "Your order is on its way",
  DELIVERED: "Order delivered",
  CANCELLED: "Order cancelled",
};
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium" });

export default async function OrderPage(props: PageProps<"/orders/[id]">) {
  const { id } = await props.params;
  const [order, user, guestId] = await Promise.all([getOrderById(id), getCurrentUser(), getGuestId()]);

  // Order ids end up in URLs, logs and events, so holding one isn't proof
  // of ownership. Viewable by the account that placed it, or by the guest
  // (this browser) that placed it. Someone else's order gets the same 404 as
  // a missing one, so the page doesn't confirm that an id exists.
  const owners = [user?.id, guestId].filter(Boolean);
  if (!order || !owners.includes(order.userId)) {
    notFound();
  }

  const products = await Promise.all(order.items.map((item) => getProductById(item.productId)));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{HEADINGS[order.status] ?? "Order placed"}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Order {order.id} · {new Date(order.createdAt).toLocaleString("en-US")}
        </p>
      </div>
      {order.status === "PENDING" && (
        <p role="status" className="text-zinc-600 dark:text-zinc-400">
          Confirming stock for your order. This usually takes a few seconds.
          <RefreshWhilePending />
        </p>
      )}
      {order.status === "REJECTED" && (
        <div role="alert" className="flex flex-col gap-2 rounded-lg border border-red-600/40 p-4">
          <p>Some items ran out before we could reserve them, so nothing from this order will be sent:</p>
          <ul className="list-disc pl-5 text-sm">
            {(order.shortages ?? []).map((s) => {
              const name = products[order.items.findIndex((item) => item.productId === s.productId)]?.name ?? "An item";
              return (
                <li key={s.productId}>
                  {name}:{" "}
                  {s.available === 0 ? "out of stock" : `you asked for ${s.requested}, only ${s.available} left`}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {(order.status === "SHIPPED" || order.status === "DELIVERED") && (
        <p role="status" className="rounded-lg border border-black/10 p-4 dark:border-white/15">
          {order.status === "DELIVERED" && order.deliveredAt
            ? `Delivered on ${day(order.deliveredAt)}. `
            : order.shippedAt
              ? `Shipped on ${day(order.shippedAt)}. `
              : ""}
          Sent with {order.carrier}, tracking number <span className="font-mono">{order.trackingNumber}</span>.
        </p>
      )}
      {order.status === "CANCELLED" && (
        <p role="status" className="rounded-lg border border-black/10 p-4 dark:border-white/15">
          {order.cancelledBy === "ADMIN" ? "We cancelled this order" : "You cancelled this order"}
          {order.cancelledAt ? ` on ${day(order.cancelledAt)}` : ""}. Nothing will be sent.
        </p>
      )}
      <ul className="divide-y divide-black/10 border-y border-black/10 dark:divide-white/15 dark:border-white/15">
        {order.items.map((item, i) => {
          const product = products[i];
          return (
            <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-2 py-4">
              <div className="flex flex-col">
                <span className="font-medium">{product?.name ?? "No longer available"}</span>
                <span className="text-sm text-zinc-600 dark:text-zinc-400">
                  {item.quantity} × {formatPrice(item.price)}
                </span>
              </div>
              <span className="font-medium">{formatPrice(fromCents(toCents(item.price) * item.quantity))}</span>
            </li>
          );
        })}
      </ul>
      <p className="self-end text-lg font-semibold">Total {formatPrice(order.total)}</p>
      {order.status === "CONFIRMED" && <CancelOrder action={cancelOrderAction.bind(null, order.id)} />}
      <Link href="/" className="underline">
        Continue shopping
      </Link>
    </div>
  );
}
