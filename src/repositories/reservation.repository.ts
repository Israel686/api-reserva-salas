import { prisma } from "../lib/prisma.js";

type CreateReservationData = {
  userId: number;
  roomId: number;
  start: Date;
  end: Date;
};

export const reservationRepository = {
  create({ userId, roomId, start, end }: CreateReservationData) {
    return prisma.reservation.create({
      data: {
        start,
        end,
        user: { connect: { id: userId } },
        room: { connect: { id: roomId } },
      },
    });
  },
};
