import type { Request, Response } from "express";
import { createReservationSchema, reservationIdSchema } from "../schemas/reservation.schema.js";
import { reservationService } from "../services/reservation.service.js";

export const reservationController = {
  async create(req: Request, res: Response) {
    const data = createReservationSchema.parse(req.body ?? {});
    const reservation = await reservationService.create(req.auth!.sub, data);
    res.status(201).json(reservation);
  },

  async listAll(_req: Request, res: Response) {
    const reservations = await reservationService.listAll();
    res.status(200).json(reservations);
  },

  async listMine(req: Request, res: Response) {
    const reservations = await reservationService.listMine(req.auth!.sub);
    res.status(200).json(reservations);
  },

  async cancel(req: Request, res: Response) {
    const { id } = reservationIdSchema.parse(req.params);
    const reservation = await reservationService.cancel(id, req.auth!);
    res.status(200).json(reservation);
  },
};
