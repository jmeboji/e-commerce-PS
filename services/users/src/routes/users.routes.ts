import { Router } from "express";
import { allow } from "../middleware/auth.js";
import * as usersController from "../controllers/users.controller.js";

export const usersRouter = Router();

// Sign-up is the shop's; looking up and changing accounts is the admin app's.

usersRouter.get("/", allow("admin"), usersController.index);
usersRouter.get("/:id", allow("admin"), usersController.show);
usersRouter.post("/", allow("shop"), usersController.create);
usersRouter.patch("/:id", allow("admin"), usersController.update);
usersRouter.delete("/:id", allow("admin"), usersController.destroy);
