import { AppError } from "../errors/app.error.js";
import { prisma } from "../lib/prisma.js";
import { reservationRepository } from "../repositories/reservation.repository.js";
import { userRepository } from "../repositories/user.repository.js";
import type { CreateReservationInput } from "../schemas/reservation.schema.js";
import type { JwtPayload } from "../lib/jwt.js";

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

  listMine(userId: number) {
    return reservationRepository.findByUser(userId);
  },

  listAll() {
    return reservationRepository.findAll();
  },

  // 404 vem antes de 403: não dá para falar de permissão sobre algo que não existe.
  async cancel(id: number, auth: JwtPayload) {
    const reservation = await reservationRepository.findById(id);
    if (!reservation) throw new AppError(404, "Reserva não encontrada");

    const isOwner = reservation.userId === auth.sub;
    if (!isOwner && auth.role !== "ADMIN") {
      throw new AppError(403, "Você só pode cancelar as suas próprias reservas");
    }

    if (reservation.status === "CANCELLED") throw new AppError(409, "Reserva já está cancelada");

    const cancelled = await reservationRepository.cancel(id);
    // Outra requisição cancelou entre a leitura e a atualização.
    if (!cancelled) throw new AppError(409, "Reserva já está cancelada");

    return reservationRepository.findById(id);
  },
};
