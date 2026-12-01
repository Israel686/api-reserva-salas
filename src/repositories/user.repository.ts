import { prisma } from "../lib/prisma.js";
import type { Prisma } from "../../generated/prisma/client.js";

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, "\\$&");
}

export const userRepository = {
  findByEmail(email: string) {
    // A comparação insensível a maiúsculas usa ILIKE no PostgreSQL.
    const escapedEmail = escapeLike(email);

    return prisma.user.findFirst({
      where: { email: { equals: escapedEmail, mode: "insensitive" } },
      select: { id: true },
    });
  },

  // Usado no login: precisa do passwordHash para conferir a senha.
  findForLogin(email: string) {
    return prisma.user.findFirst({
      where: { email: { equals: escapeLike(email), mode: "insensitive" } },
      select: { id: true, name: true, email: true, role: true, passwordHash: true },
    });
  },

  findById(id: number) {
    return prisma.user.findUnique({
      where: { id },
      select: { id: true, name: true, email: true, role: true },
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
