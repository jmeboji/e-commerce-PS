import Link from "next/link";
import { listStock } from "@/lib/api/inventory";
import { listAllOrders } from "@/lib/api/orders";
import { listProducts } from "@/lib/api/products";
import { requireAdmin } from "@/lib/auth";
import { LOW_STOCK } from "@/lib/stock";

// Each card's summary is best-effort: one service being down blanks that
// line, not the dashboard.
async function summaries() {
  const [products, latest] = await Promise.allSettled([listProducts(), listAllOrders(undefined, 1)]);
  let stockLine: string | null = null;
  if (products.status === "fulfilled") {
    try {
      const stock = await listStock(products.value.map((p) => p.id));
      const levels = products.value.map((p) => stock.get(p.id) ?? 0);
      const out = levels.filter((n) => n === 0).length;
      const low = levels.filter((n) => n > 0 && n <= LOW_STOCK).length;
      stockLine = out + low === 0 ? "Everything is in stock." : `${out} out of stock, ${low} low.`;
    } catch (err) {
      console.error("Dashboard couldn't load stock:", err);
    }
  }
  const lastOrder = latest.status === "fulfilled" ? latest.value.orders[0] : undefined;
  return {
    productsLine:
      products.status === "fulfilled" ? `${products.value.length} ${products.value.length === 1 ? "product" : "products"}.` : null,
    ordersLine:
      latest.status !== "fulfilled"
        ? null
        : lastOrder
          ? `Latest: ${new Date(lastOrder.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}.`
          : "No orders yet.",
    stockLine,
  };
}

export default async function DashboardPage() {
  const admin = await requireAdmin();
  const { productsLine, ordersLine, stockLine } = await summaries();

  const cards = [
    { href: "/products", title: "Products", text: "Add, edit and remove products.", summary: productsLine },
    { href: "/orders", title: "Orders", text: "Every order, newest first.", summary: ordersLine },
    { href: "/stock", title: "Stock", text: "Stock levels, lowest first.", summary: stockLine },
  ];

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <p className="text-zinc-600 dark:text-zinc-400">Welcome, {admin.name}.</p>
      <ul className="grid gap-4 sm:grid-cols-3">
        {cards.map((card) => (
          <li key={card.href}>
            <Link
              href={card.href}
              className="block h-full rounded-lg border border-black/10 p-4 hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
            >
              <h2 className="font-medium">{card.title}</h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">{card.text}</p>
              {card.summary && <p className="mt-2 text-sm font-medium">{card.summary}</p>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
