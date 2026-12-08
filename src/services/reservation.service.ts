import { AppError } from "../errors/app.error.js";
import { prisma } from "../lib/prisma.js";
import { reservationRepository } from "../repositories/reservation.repository.js";
import { userRepository } from "../repositories/user.repository.js";
import type { CreateReservationInput } from "../schemas/reservation.schema.js";

export const reservationService = {
  async create(userId: number, data: CreateReservationInput) {
    const user = await userRepository.findById(userId);
    if (!user) throw new AppError(401, "Usuário do token não existe mais");

    return prisma.$transaction(
      async (tx) => {
        // Pedidos para a mesma sala aguardam a transação anterior antes de consultar a agenda.
        const room = await reservationRepository.lockRoom(data.roomId, tx);
        if (!room) throw new AppError(404, "Sala não encontrada");
        if (!room.active) throw new AppError(422, "Sala inativa não pode ser reservada");

        const conflict = await reservationRepository.findConflicting(data, tx);
        if (conflict) throw new AppError(409, "Já existe uma reserva para essa sala nesse horário");

        return reservationRepository.create({ userId, ...data }, tx);
      },
      { isolationLevel: "ReadCommitted" },
    );
  },
};
