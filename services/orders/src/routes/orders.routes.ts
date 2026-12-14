import { Router } from "express";
import * as ordersController from "../controllers/orders.controller.js";

export const ordersRouter = Router();

ordersRouter.get("/", ordersController.index);
// Before /:id, so "all" isn't taken for an order id.
ordersRouter.get("/all", ordersController.indexAll);
ordersRouter.post("/", ordersController.create);
ordersRouter.get("/:id", ordersController.show);
