import { env } from "@/lib/env";
import { serviceFetch } from "@/lib/api/service-fetch";

// Local shape of the products service's product (price is a decimal
// string, e.g. "89.99"). Same boundary rule as lib/api/users.ts.
export interface ProductResponse {
  id: string;
  name: string;
  description: string;
  price: string;
  sku: string;
  createdAt: string;
  updatedAt: string;
}

// Stock isn't a product field (ECOM-30: inventory owns it). On create,
// stock is the starting level, handed on to inventory; edits go to
// lib/api/inventory.ts.
export interface ProductInput {
  name: string;
  description: string;
  price: number;
  sku: string;
}

export type WriteResult =
  | { ok: true; product: ProductResponse }
  | { ok: false; reason: "sku-taken" | "invalid" | "not-found" };

export async function listProducts(): Promise<ProductResponse[]> {
  const res = await serviceFetch(`${env.PRODUCTS_URL}/products`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Products service responded with ${res.status}`);
  return (await res.json()) as ProductResponse[];
}

// null for an unknown or malformed id.
export async function getProduct(id: string): Promise<ProductResponse | null> {
  const res = await serviceFetch(`${env.PRODUCTS_URL}/products/${id}`, { cache: "no-store" });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`Products service responded with ${res.status}`);
  return (await res.json()) as ProductResponse;
}

async function write(url: string, method: "POST" | "PATCH", input: ProductInput & { stock?: number }): Promise<WriteResult> {
  const res = await serviceFetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (res.status === 409) return { ok: false, reason: "sku-taken" };
  if (res.status === 400) return { ok: false, reason: "invalid" };
  if (res.status === 404) return { ok: false, reason: "not-found" };
  if (!res.ok) throw new Error(`Products service responded with ${res.status}`);
  return { ok: true, product: (await res.json()) as ProductResponse };
}

export function createProduct(input: ProductInput & { stock: number }): Promise<WriteResult> {
  return write(`${env.PRODUCTS_URL}/products`, "POST", input);
}

export function updateProduct(id: string, input: ProductInput): Promise<WriteResult> {
  return write(`${env.PRODUCTS_URL}/products/${id}`, "PATCH", input);
}

// false if the product was already gone.
export async function deleteProduct(id: string): Promise<boolean> {
  const res = await serviceFetch(`${env.PRODUCTS_URL}/products/${id}`, { method: "DELETE" });
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`Products service responded with ${res.status}`);
  return true;
}
