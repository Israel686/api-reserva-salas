import { fileURLToPath } from "node:url";
import express from "express";
import { errorHandler, notFoundHandler } from "./middlewares/error.middleware.js";
import { authRoutes } from "./routes/auth.routes.js";
import { reservationRoutes } from "./routes/reservation.routes.js";
import { roomRoutes } from "./routes/room.routes.js";
import { userRoutes } from "./routes/user.routes.js";

export const app = express();

app.use(express.json());

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.use("/auth", authRoutes);

app.use("/rooms", roomRoutes);

app.use("/reservations", reservationRoutes);

app.use("/users", userRoutes);

app.use("/demo", express.static(fileURLToPath(new URL("../public/", import.meta.url))));

app.use(notFoundHandler);
app.use(errorHandler);
