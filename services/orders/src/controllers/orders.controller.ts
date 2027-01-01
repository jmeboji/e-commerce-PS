import type { NextFunction, Request, Response } from "express";
import { callerOf } from "../middleware/auth.js";
import * as ordersService from "../services/orders.service.js";
import {
  createOrderSchema,
  listAllOrdersQuerySchema,
  listOrdersQuerySchema,
  orderIdParamSchema,
  shipOrderSchema,
} from "../schemas/order.schema.js";

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createOrderSchema.parse(req.body);
    const order = await ordersService.createOrder(input);
    res.status(201).json(order);
  } catch (err) {
    next(err);
  }
}

export async function index(req: Request, res: Response, next: NextFunction) {
  try {
    const { userId } = listOrdersQuerySchema.parse(req.query);
    const orders = await ordersService.listOrdersForUser(userId);
    res.json(orders);
  } catch (err) {
    next(err);
  }
}

export async function indexAll(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listAllOrdersQuerySchema.parse(req.query);
    res.json(await ordersService.listAllOrders(query));
  } catch (err) {
    next(err);
  }
}

export async function show(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = orderIdParamSchema.parse(req.params);
    const order = await ordersService.getOrder(id);
    res.json(order);
  } catch (err) {
    next(err);
  }
}

export async function ship(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = orderIdParamSchema.parse(req.params);
    const input = shipOrderSchema.parse(req.body);
    res.json(await ordersService.shipOrder(id, input));
  } catch (err) {
    next(err);
  }
}

export async function deliver(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = orderIdParamSchema.parse(req.params);
    res.json(await ordersService.deliverOrder(id));
  } catch (err) {
    next(err);
  }
}

export async function cancel(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = orderIdParamSchema.parse(req.params);
    // Who cancelled comes from who's calling, not from the request.
    const by = callerOf(res) === "admin" ? "ADMIN" : "CUSTOMER";
    res.json(await ordersService.cancelOrder(id, { by }));
  } catch (err) {
    next(err);
  }
}
