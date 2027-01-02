import { env } from "@/lib/env";
import { serviceFetch } from "@/lib/api/service-fetch";

// Stock is owned by the inventory service (ECOM-30), not products.
// A product with no stock record (e.g. created moments ago, before
// inventory has caught up) counts as 0.
export async function getStock(productId: string): Promise<number> {
  const res = await serviceFetch(`${env.INVENTORY_URL}/inventory/${productId}`, { cache: "no-store" });
  if (res.status === 404 || res.status === 400) return 0;
  if (!res.ok) throw new Error(`Inventory service responded with ${res.status}`);
  return ((await res.json()) as { stock: number }).stock;
}

// productId -> stock for several products; ones with no stock record are
// missing from the map (treat as 0). Batched in 200s, the service's limit.
export async function listStock(productIds: string[]): Promise<Map<string, number>> {
  const stock = new Map<string, number>();
  const unique = [...new Set(productIds)];
  for (let i = 0; i < unique.length; i += 200) {
    const batch = unique.slice(i, i + 200);
    const res = await serviceFetch(`${env.INVENTORY_URL}/inventory?productIds=${batch.join(",")}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`Inventory service responded with ${res.status}`);
    for (const row of (await res.json()) as { productId: string; stock: number }[]) stock.set(row.productId, row.stock);
  }
  return stock;
}
