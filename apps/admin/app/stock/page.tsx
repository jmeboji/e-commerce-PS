import Link from "next/link";
import { listStock } from "@/lib/api/inventory";
import { listProducts } from "@/lib/api/products";
import { requireAdmin } from "@/lib/auth";
import { LOW_STOCK } from "@/lib/stock";

export default async function StockPage() {
  await requireAdmin();
  const products = await listProducts();
  const stock = await listStock(products.map((p) => p.id));

  // Lowest first, so what needs restocking is at the top. A product with no
  // stock record yet counts as 0.
  const rows = products
    .map((p) => ({ ...p, stock: stock.get(p.id) ?? 0 }))
    .sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name));
  const out = rows.filter((r) => r.stock === 0).length;
  const low = rows.filter((r) => r.stock > 0 && r.stock <= LOW_STOCK).length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Stock</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {out} out of stock · {low} low (≤ {LOW_STOCK}) · {rows.length - out - low} fine
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="text-zinc-600 dark:text-zinc-400">No products yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-black/10 text-zinc-600 dark:border-white/15 dark:text-zinc-400">
              <tr>
                <th className="py-2 pr-4 font-medium">Product</th>
                <th className="py-2 pr-4 font-medium">SKU</th>
                <th className="py-2 pr-4 text-right font-medium">Stock</th>
                <th className="py-2 font-medium">
                  <span className="sr-only">Status</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10 dark:divide-white/15">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="py-2 pr-4">
                    <Link href={`/products/${r.id}`} className="font-medium hover:underline">
                      {r.name}
                    </Link>
                  </td>
                  <td className="py-2 pr-4 font-mono text-xs">{r.sku}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{r.stock}</td>
                  <td className="py-2">
                    {r.stock === 0 ? (
                      <span className="rounded bg-red-600/15 px-2 py-0.5 text-xs font-medium text-red-700 dark:text-red-400">
                        Out of stock
                      </span>
                    ) : r.stock <= LOW_STOCK ? (
                      <span className="rounded bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                        Low
                      </span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
