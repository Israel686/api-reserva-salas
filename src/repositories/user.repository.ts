import { prisma } from "../lib/prisma.js";
import type { Prisma } from "../../generated/prisma/client.js";

export const userRepository = {
  findByEmail(email: string) {
    // A comparação insensível a maiúsculas usa ILIKE no PostgreSQL.
    const escapedEmail = email.replace(/[\\%_]/g, "\\$&");

    return prisma.user.findFirst({
      where: { email: { equals: escapedEmail, mode: "insensitive" } },
      select: { id: true },
    });
  },

  create(data: Prisma.UserCreateInput) {
    return prisma.user.create({
      data,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  },
};