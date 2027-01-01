import { Router } from "express";
import { allow } from "../middleware/auth.js";
import * as productsController from "../controllers/products.controller.js";

export const productsRouter = Router();

// Anyone of ours can read the catalogue; only the admin app changes it.
const READERS = ["shop", "admin", "cart", "recommendations"] as const;

productsRouter.get("/", allow(...READERS), productsController.index);
productsRouter.get("/:id", allow(...READERS), productsController.show);
productsRouter.post("/", allow("admin"), productsController.create);
productsRouter.patch("/:id", allow("admin"), productsController.update);
productsRouter.delete("/:id", allow("admin"), productsController.destroy);
