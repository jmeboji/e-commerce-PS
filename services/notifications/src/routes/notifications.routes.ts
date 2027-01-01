import { Router } from "express";
import { allow } from "../middleware/auth.js";
import * as notificationsController from "../controllers/notifications.controller.js";

export const notificationsRouter = Router();

// No app calls this yet; it's the admin app's if one does.

notificationsRouter.get("/:orderId", allow("admin"), notificationsController.index);
