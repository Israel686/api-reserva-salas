import { Router } from "express";
import { reservationController } from "../controllers/reservation.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

export const reservationRoutes = Router();

reservationRoutes.use(authenticate);

reservationRoutes.post("/", reservationController.create);
