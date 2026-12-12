import { Prisma } from "../generated/prisma/index.js";
import { prisma } from "../db/prisma.js";
import { HttpError } from "../middleware/error-handler.js";
import { publishProductChanged } from "../clients/sns.client.js";
import type { CreateProductInput, UpdateProductInput } from "../schemas/product.schema.js";

// sku is @unique: a clash is the caller's mistake (409), not a server
// error. Caught rather than checked first, so two concurrent writes with
// the same SKU can't both pass a check; the unique index decides.
function rethrowDuplicateSku(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    throw new HttpError(409, "A product with this SKU already exists");
  }
  throw err;
}

export function listProducts() {
  return prisma.product.findMany();
}

export async function getProduct(id: string) {
  const product = await prisma.product.findUnique({ where: { id } });
  if (!product) {
    throw new HttpError(404, `Product ${id} not found`);
  }
  return product;
}

export async function createProduct({ stock, ...input }: CreateProductInput) {
  const product = await prisma.product.create({ data: input }).catch(rethrowDuplicateSku);
  await publishProductChanged({
    eventType: "created",
    productId: product.id,
    name: product.name,
    description: product.description,
    initialStock: stock ?? 0,
  });
  return product;
}

export async function updateProduct(id: string, input: UpdateProductInput) {
  await getProduct(id);
  const { stock: _stock, ...fields } = input; // never set; the schema rejects it
  const product = await prisma.product.update({ where: { id }, data: fields }).catch(rethrowDuplicateSku);
  // Always publish the full current name/description, not just the fields
  // this particular PATCH touched — recommendations needs the complete text
  // to re-embed, not a delta.
  await publishProductChanged({
    eventType: "updated",
    productId: product.id,
    name: product.name,
    description: product.description,
  });
  return product;
}

export async function deleteProduct(id: string) {
  await getProduct(id);
  await prisma.product.delete({ where: { id } });
  await publishProductChanged({ eventType: "deleted", productId: id });
}
