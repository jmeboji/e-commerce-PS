import { z } from "zod";

const productFields = {
  name: z.string().min(1),
  description: z.string().min(1),
  price: z.number().positive(),
  sku: z.string().min(1),
};

// Stock is owned by the inventory service (ECOM-30). On create, stock is
// only the starting level: it's handed to inventory in the created event,
// not stored here.
export const createProductSchema = z.object({
  ...productFields,
  stock: z.number().int().nonnegative().max(1_000_000).optional(),
});

// Rejecting stock outright, rather than silently dropping it, tells any
// caller still sending it where stock lives now.
export const updateProductSchema = z
  .object(productFields)
  .partial()
  .extend({
    stock: z.never({ error: "Stock is managed by the inventory service: PUT /inventory/:productId" }).optional(),
  });

export const productIdParamSchema = z.object({
  id: z.string().uuid(),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

// Shared wire contract with recommendations (Python) over the
// product_changed SNS topic — name/description only matter for
// created/updated, since that's what gets embedded; deleted only carries
// enough to remove the row (existing productId).
const productChangedFieldsSchema = z.object({
  productId: z.string().uuid(),
  name: z.string(),
  description: z.string(),
});

// initialStock is for inventory, which creates the product's stock row
// from it; recommendations ignores it.
export const productCreatedEventSchema = productChangedFieldsSchema.extend({
  eventType: z.literal("created"),
  initialStock: z.number().int().nonnegative().optional(),
});

export const productUpdatedEventSchema = productChangedFieldsSchema.extend({
  eventType: z.literal("updated"),
});

export const productDeletedEventSchema = z.object({
  eventType: z.literal("deleted"),
  productId: z.string().uuid(),
});

export const productChangedEventSchema = z.discriminatedUnion("eventType", [
  productCreatedEventSchema,
  productUpdatedEventSchema,
  productDeletedEventSchema,
]);

export type ProductChangedEvent = z.infer<typeof productChangedEventSchema>;
