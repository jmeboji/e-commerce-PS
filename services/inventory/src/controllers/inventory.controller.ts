import type { NextFunction, Request, Response } from "express";
import * as stockService from "../services/stock.service.js";
import { listStockQuerySchema, productIdParamSchema, setStockSchema } from "../schemas/inventory.schema.js";

export async function index(req: Request, res: Response, next: NextFunction) {
  try {
    const { productIds } = listStockQuerySchema.parse(req.query);
    res.json(await stockService.listStock(productIds));
  } catch (err) {
    next(err);
  }
}

export async function show(req: Request, res: Response, next: NextFunction) {
  try {
    const { productId } = productIdParamSchema.parse(req.params);
    res.json(await stockService.getStock(productId));
  } catch (err) {
    next(err);
  }
}

export async function set(req: Request, res: Response, next: NextFunction) {
  try {
    const { productId } = productIdParamSchema.parse(req.params);
    const { stock } = setStockSchema.parse(req.body);
    res.json(await stockService.setStock(productId, stock));
  } catch (err) {
    next(err);
  }
}
