import { Router } from "express";
import { allow } from "../middleware/auth.js";
import * as sessionsController from "../controllers/sessions.controller.js";

export const sessionsRouter = Router();

// Both apps log people in.

sessionsRouter.post("/", allow("shop", "admin"), sessionsController.create);
sessionsRouter.get("/current", allow("shop", "admin"), sessionsController.current);
sessionsRouter.delete("/current", allow("shop", "admin"), sessionsController.destroyCurrent);
