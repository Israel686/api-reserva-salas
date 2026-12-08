import { AppError } from "../errors/app.error.js";
import { reservationRepository } from "../repositories/reservation.repository.js";
import { roomRepository } from "../repositories/room.repository.js";
import { userRepository } from "../repositories/user.repository.js";
import type { CreateReservationInput } from "../schemas/reservation.schema.js";

export const reservationService = {
  async create(userId: number, data: CreateReservationInput) {
    const user = await userRepository.findById(userId);
    if (!user) throw new AppError(401, "Usuário do token não existe mais");

    const room = await roomRepository.findById(data.roomId);
    if (!room) throw new AppError(404, "Sala não encontrada");

    return reservationRepository.create({ userId, ...data });
  },
};
