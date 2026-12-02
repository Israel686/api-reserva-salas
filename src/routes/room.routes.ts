import { Router } from "express";
import { roomController } from "../controllers/room.controller.js";
import { authenticate, authorize } from "../middlewares/auth.middleware.js";

export const roomRoutes = Router();

// Consultar salas exige login; criar, alterar e remover exige ser ADMIN.
roomRoutes.use(authenticate);

roomRoutes.get("/", roomController.list);
roomRoutes.get("/:id", roomController.getById);
roomRoutes.post("/", authorize("ADMIN"), roomController.create);
roomRoutes.patch("/:id", authorize("ADMIN"), roomController.update);
roomRoutes.delete("/:id", authorize("ADMIN"), roomController.remove);
