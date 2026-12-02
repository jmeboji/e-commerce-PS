import { Router } from "express";
import * as sessionsController from "../controllers/sessions.controller.js";

export const sessionsRouter = Router();

sessionsRouter.post("/", sessionsController.create);
sessionsRouter.get("/current", sessionsController.current);
sessionsRouter.delete("/current", sessionsController.destroyCurrent);
