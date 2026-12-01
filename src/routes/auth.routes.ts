import { Router } from "express";
import { authController } from "../controllers/auth.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

export const authRoutes = Router();

authRoutes.post("/login", authController.login);
authRoutes.get("/me", authenticate, authController.me);
