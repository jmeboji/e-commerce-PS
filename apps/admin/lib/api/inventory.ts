import { env } from "@/lib/env";
import { serviceFetch } from "@/lib/api/service-fetch";

// Stock is owned by the inventory service (ECOM-30).

// Stock for one product; 0 if it has no stock record yet (saving the form
// creates one).
export async function getStock(productId: string): Promise<number> {
  const res = await serviceFetch(`${env.INVENTORY_URL}/inventory/${productId}`, { cache: "no-store" });
  if (res.status === 404) return 0;
  if (!res.ok) throw new Error(`Inventory service responded with ${res.status}`);
  return ((await res.json()) as { stock: number }).stock;
}

// productId -> stock. Products without a stock record are missing from the
// map. Batched in 200s, the service's limit per request.
export async function listStock(productIds: string[]): Promise<Map<string, number>> {
  const stock = new Map<string, number>();
  for (let i = 0; i < productIds.length; i += 200) {
    const batch = productIds.slice(i, i + 200);
    const res = await serviceFetch(`${env.INVENTORY_URL}/inventory?productIds=${batch.join(",")}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`Inventory service responded with ${res.status}`);
    for (const row of (await res.json()) as { productId: string; stock: number }[]) {
      stock.set(row.productId, row.stock);
    }
  }
  return stock;
}

// Absolute stock level; creates the record if there isn't one.
export async function setStock(productId: string, stock: number): Promise<void> {
  const res = await serviceFetch(`${env.INVENTORY_URL}/inventory/${productId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stock }),
  });
  if (!res.ok) throw new Error(`Inventory service responded with ${res.status}`);
}
