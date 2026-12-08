import type { Request, Response } from "express";
import { createReservationSchema } from "../schemas/reservation.schema.js";
import { reservationService } from "../services/reservation.service.js";

export const reservationController = {
  async create(req: Request, res: Response) {
    const data = createReservationSchema.parse(req.body ?? {});
    const reservation = await reservationService.create(req.auth!.sub, data);
    res.status(201).json(reservation);
  },
};
