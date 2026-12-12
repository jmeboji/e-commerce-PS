import { Router } from "express";
import * as inventoryController from "../controllers/inventory.controller.js";

export const inventoryRouter = Router();

inventoryRouter.get("/", inventoryController.index);
inventoryRouter.get("/:productId", inventoryController.show);
inventoryRouter.put("/:productId", inventoryController.set);
