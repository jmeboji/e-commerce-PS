import { Router } from "express";
import { allow } from "../middleware/auth.js";
import * as cartController from "../controllers/cart.controller.js";

export const cartRouter = Router();

// The shop's; orders reads a cart at checkout and then clears it.

cartRouter.get("/:cartId", allow("shop", "orders"), cartController.show);
cartRouter.post("/:cartId/items", allow("shop"), cartController.addItem);
cartRouter.delete("/:cartId/items", allow("shop", "orders"), cartController.clear);
cartRouter.patch("/:cartId/items/:productId", allow("shop"), cartController.updateItem);
cartRouter.delete("/:cartId/items/:productId", allow("shop"), cartController.removeItem);
cartRouter.post("/:cartId/merge", allow("shop"), cartController.merge);
cartRouter.post("/", allow("shop"), cartController.create);
