import { Router } from "express";
import * as cartController from "../controllers/cart.controller.js";

export const cartRouter = Router();

cartRouter.get("/:cartId", cartController.show);
cartRouter.post("/:cartId/items", cartController.addItem);
cartRouter.delete("/:cartId/items", cartController.clear);
cartRouter.patch("/:cartId/items/:productId", cartController.updateItem);
cartRouter.delete("/:cartId/items/:productId", cartController.removeItem);
cartRouter.post("/:cartId/merge", cartController.merge);
cartRouter.post("/", cartController.create);
