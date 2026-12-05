import type { NextFunction, Request, Response } from "express";
import * as cartService from "../services/cart.service.js";
import {
  addItemSchema,
  cartIdParamSchema,
  cartItemParamSchema,
  createCartSchema,
  mergeCartSchema,
  updateItemSchema,
} from "../schemas/cart.schema.js";

export async function show(req: Request, res: Response, next: NextFunction) {
  try {
    const { cartId } = cartIdParamSchema.parse(req.params);
    const cart = await cartService.getCartWithItems(cartId);
    res.json(cart);
  } catch (err) {
    next(err);
  }
}

export async function addItem(req: Request, res: Response, next: NextFunction) {
  try {
    const { cartId } = cartIdParamSchema.parse(req.params);
    const input = addItemSchema.parse(req.body);
    const item = await cartService.addItemToCart(cartId, input);
    res.status(201).json(item);
  } catch (err) {
    next(err);
  }
}

export async function updateItem(req: Request, res: Response, next: NextFunction) {
  try {
    const { cartId, productId } = cartItemParamSchema.parse(req.params);
    const input = updateItemSchema.parse(req.body);
    const item = await cartService.updateItemQuantity(cartId, productId, input);
    res.json(item);
  } catch (err) {
    next(err);
  }
}

export async function removeItem(req: Request, res: Response, next: NextFunction) {
  try {
    const { cartId, productId } = cartItemParamSchema.parse(req.params);
    await cartService.removeItem(cartId, productId);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

export async function merge(req: Request, res: Response, next: NextFunction) {
  try {
    const { cartId } = cartIdParamSchema.parse(req.params);
    const input = mergeCartSchema.parse(req.body);
    const cart = await cartService.mergeCarts(cartId, input);
    res.json(cart);
  } catch (err) {
    next(err);
  }
}

export async function clear(req: Request, res: Response, next: NextFunction) {
  try {
    const { cartId } = cartIdParamSchema.parse(req.params);
    await cartService.clearCart(cartId);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createCartSchema.parse(req.body);
    const { cart, created } = await cartService.createCart(input.userId);
    res.status(created ? 201 : 200).json(cart);
  } catch (err) {
    next(err);
  }
}
