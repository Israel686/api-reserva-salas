import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";

type ReservationPeriod = {
  roomId: number;
  start: Date;
  end: Date;
};

type CreateReservationData = ReservationPeriod & { userId: number };

export const reservationRepository = {
  async lockRoom(roomId: number, tx: Prisma.TransactionClient) {
    const [room] = await tx.$queryRaw<{ active: boolean }[]>`
      SELECT "active"
      FROM "Room"
      WHERE "id" = ${roomId}
      FOR UPDATE
    `;
    return room ?? null;
  },

  findConflicting({ roomId, start, end }: ReservationPeriod, tx: Prisma.TransactionClient) {
    return tx.reservation.findFirst({
      where: {
        roomId,
        status: "ACTIVE",
        start: { lt: end },
        end: { gt: start },
      },
      select: { id: true },
    });
  },

  create({ userId, roomId, start, end }: CreateReservationData, tx: Prisma.TransactionClient) {
    return tx.reservation.create({
      data: {
        start,
        end,
        user: { connect: { id: userId } },
        room: { connect: { id: roomId } },
      },
    });
  },

  findByUser(userId: number) {
    return prisma.reservation.findMany({
      where: { userId },
      orderBy: [{ start: "asc" }, { id: "asc" }],
      include: { room: { select: { id: true, number: true, type: true } } },
    });
  },

  findAll() {
    return prisma.reservation.findMany({
      orderBy: [{ start: "asc" }, { id: "asc" }],
      include: {
        room: { select: { id: true, number: true, type: true } },
        user: { select: { id: true, name: true, email: true } },
      },
    });
  },

  findById(id: number) {
    return prisma.reservation.findUnique({ where: { id } });
  },

  // Só muda reservas ainda ativas: se duas requisições cancelarem ao mesmo tempo,
  // apenas uma atualiza a linha e a outra recebe count = 0.
  async cancel(id: number) {
    const { count } = await prisma.reservation.updateMany({
      where: { id, status: "ACTIVE" },
      data: { status: "CANCELLED" },
    });
    return count > 0;
  },
};
