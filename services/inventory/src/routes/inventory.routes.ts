import { Router } from "express";
import { allow } from "../middleware/auth.js";
import * as inventoryController from "../controllers/inventory.controller.js";

export const inventoryRouter = Router();

// Both apps read stock; only the admin app sets it.

inventoryRouter.get("/", allow("shop", "admin"), inventoryController.index);
inventoryRouter.get("/:productId", allow("shop", "admin"), inventoryController.show);
inventoryRouter.put("/:productId", allow("admin"), inventoryController.set);
