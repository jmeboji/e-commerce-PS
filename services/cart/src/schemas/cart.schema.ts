import { z } from "zod";

export const addItemSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().positive(),
});

export const cartIdParamSchema = z.object({
  cartId: z.string().uuid(),
});

export const cartItemParamSchema = z.object({
  cartId: z.string().uuid(),
  productId: z.string().uuid(),
});

// Absolute quantity, not an increment. 0 is rejected rather than treated as
// a remove: removing is DELETE /carts/:cartId/items/:productId.
export const updateItemSchema = z.object({
  quantity: z.number().int().positive(),
});

export const mergeCartSchema = z.object({
  sourceCartId: z.string().uuid(),
});

export type MergeCartInput = z.infer<typeof mergeCartSchema>;
export type AddItemInput = z.infer<typeof addItemSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;

export const createCartSchema = z.object({
  userId: z.string().min(1),
});

export type CreateCartInput = z.infer<typeof createCartSchema>;
