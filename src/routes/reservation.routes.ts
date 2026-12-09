import { Router } from "express";
import { reservationController } from "../controllers/reservation.controller.js";
import { authenticate, authorize } from "../middlewares/auth.middleware.js";

export const reservationRoutes = Router();

reservationRoutes.use(authenticate);

reservationRoutes.post("/", reservationController.create);
reservationRoutes.get("/", authorize("ADMIN"), reservationController.listAll);
reservationRoutes.get("/me", reservationController.listMine);
// Dono da reserva ou ADMIN; a regra fica no service porque depende de quem é o dono.
reservationRoutes.patch("/:id/cancel", reservationController.cancel);
