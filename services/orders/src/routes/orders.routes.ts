import { Router } from "express";
import * as ordersController from "../controllers/orders.controller.js";

export const ordersRouter = Router();

ordersRouter.get("/", ordersController.index);
// Before /:id, so "all" isn't taken for an order id.
ordersRouter.get("/all", ordersController.indexAll);
ordersRouter.post("/", ordersController.create);
ordersRouter.get("/:id", ordersController.show);
// ECOM-36, from the admin app.
ordersRouter.post("/:id/ship", ordersController.ship);
ordersRouter.post("/:id/deliver", ordersController.deliver);
// ECOM-37, from the shop (the shopper's own order) and the admin app.
ordersRouter.post("/:id/cancel", ordersController.cancel);
