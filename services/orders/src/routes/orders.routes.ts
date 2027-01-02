import { Router } from "express";
import { allow } from "../middleware/auth.js";
import * as ordersController from "../controllers/orders.controller.js";

export const ordersRouter = Router();

// Shoppers order and see their own orders through the shop; the admin app
// sees every order and moves them on. Cancelling is both: who cancelled is
// taken from the caller.

ordersRouter.get("/", allow("shop"), ordersController.index);
// Before /:id, so "all" isn't taken for an order id.
ordersRouter.get("/all", allow("admin"), ordersController.indexAll);
ordersRouter.post("/", allow("shop"), ordersController.create);
ordersRouter.get("/:id", allow("shop", "admin"), ordersController.show);
// ECOM-36, from the admin app.
ordersRouter.post("/:id/ship", allow("admin"), ordersController.ship);
ordersRouter.post("/:id/deliver", allow("admin"), ordersController.deliver);
// ECOM-37, from the shop (the shopper's own order) and the admin app.
ordersRouter.post("/:id/cancel", allow("shop", "admin"), ordersController.cancel);
