import { z } from "zod";

// userId is min(1), not uuid(), to match orders' createOrderSchema: guest
// checkout userIds are client-minted, not UUIDs. A stricter rule here would
// reject every guest OrderCreated event, leaving it to redeliver into the
// DLQ after the order has already committed.
export const orderCreatedEventSchema = z.object({
  orderId: z.string().uuid(),
  userId: z.string().min(1),
  total: z.string(),
  items: z.array(
    z.object({
      productId: z.string().uuid(),
      quantity: z.number().int().positive(),
      price: z.string(),
    }),
  ),
});

export type OrderCreatedEvent = z.infer<typeof orderCreatedEventSchema>;

// OrderCancelled, from orders (ECOM-37): only a CONFIRMED order (stock
// reserved) can be cancelled. Carries the items, since a reservation
// doesn't record them.
export const orderCancelledEventSchema = z.object({
  orderId: z.string().uuid(),
  items: z
    .array(z.object({ productId: z.string().uuid(), quantity: z.number().int().positive() }))
    .min(1),
});

export type OrderCancelledEvent = z.infer<typeof orderCancelledEventSchema>;

// Inventory's answer to an OrderCreated, published on the stock_result
// topic (ECOM-31). available is 0 for a product with no stock record.
export const shortageSchema = z.object({
  productId: z.string().uuid(),
  requested: z.number().int().positive(),
  available: z.number().int().nonnegative(),
});

export const stockResultEventSchema = z.discriminatedUnion("eventType", [
  z.object({ eventType: z.literal("reserved"), orderId: z.string().uuid() }),
  z.object({ eventType: z.literal("rejected"), orderId: z.string().uuid(), shortages: z.array(shortageSchema).min(1) }),
]);

export type Shortage = z.infer<typeof shortageSchema>;
export type StockResultEvent = z.infer<typeof stockResultEventSchema>;

// ProductChanged, as published by products on the product_changed topic.
// Only the fields inventory uses: created carries the product's starting
// stock (initialStock, optional so older events without it still parse);
// updated is ignored here (stock changes go through PUT /inventory); deleted
// removes the row. Unknown extra fields are stripped, like recommendations
// does.
export const productChangedEventSchema = z.discriminatedUnion("eventType", [
  z.object({
    eventType: z.literal("created"),
    productId: z.string().uuid(),
    initialStock: z.number().int().nonnegative().optional(),
  }),
  z.object({ eventType: z.literal("updated"), productId: z.string().uuid() }),
  z.object({ eventType: z.literal("deleted"), productId: z.string().uuid() }),
]);

export type ProductChangedEvent = z.infer<typeof productChangedEventSchema>;

export const MAX_STOCK = 1_000_000;

export const productIdParamSchema = z.object({
  productId: z.string().uuid(),
});

// Absolute, not a delta: what the admin sees is what gets stored.
export const setStockSchema = z.object({
  stock: z.number().int().nonnegative().max(MAX_STOCK),
});

// ?productIds=a,b,c for list pages; capped so one request can't ask for
// the whole table.
export const listStockQuerySchema = z.object({
  productIds: z
    .string()
    .transform((s) => s.split(",").filter(Boolean))
    .pipe(z.array(z.string().uuid()).min(1).max(200)),
});
