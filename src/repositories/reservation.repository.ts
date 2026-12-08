import type { Prisma } from "../../generated/prisma/client.js";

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
};
