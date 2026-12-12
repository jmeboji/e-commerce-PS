import Link from "next/link";
import { listStock } from "@/lib/api/inventory";
import { listProducts } from "@/lib/api/products";
import { requireAdmin } from "@/lib/auth";
import { formatPrice } from "@/lib/format";

// The list still works if inventory is down; the stock column shows "?".
async function listStockOrNull(productIds: string[]): Promise<Map<string, number> | null> {
  try {
    return await listStock(productIds);
  } catch (err) {
    console.error("Couldn't load stock for the product list:", err);
    return null;
  }
}

export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  await requireAdmin();
  const [products, params] = await Promise.all([listProducts(), searchParams]);
  products.sort((a, b) => a.name.localeCompare(b.name));
  const stock = await listStockOrNull(products.map((p) => p.id));

  const notice = params.created ? "Product added." : params.updated ? "Product saved." : params.deleted ? "Product deleted." : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Products</h1>
        <Link href="/products/new" className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background">
          Add product
        </Link>
      </div>
      {notice && (
        <p role="status" className="rounded-md bg-green-600/10 px-3 py-2 text-sm text-green-700 dark:text-green-400">
          {notice}
        </p>
      )}
      {products.length === 0 ? (
        <p className="text-zinc-600 dark:text-zinc-400">No products yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-black/10 text-zinc-600 dark:border-white/15 dark:text-zinc-400">
              <tr>
                <th className="py-2 pr-4 font-medium">Name</th>
                <th className="py-2 pr-4 font-medium">SKU</th>
                <th className="py-2 pr-4 text-right font-medium">Price</th>
                <th className="py-2 text-right font-medium">Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10 dark:divide-white/15">
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="py-2 pr-4">
                    <Link href={`/products/${p.id}`} className="font-medium hover:underline">
                      {p.name}
                    </Link>
                  </td>
                  <td className="py-2 pr-4 font-mono text-xs">{p.sku}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatPrice(p.price)}</td>
                  <td className="py-2 text-right tabular-nums">
                    {stock === null ? "?" : (stock.get(p.id) ?? <span title="No stock record yet">–</span>)}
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
