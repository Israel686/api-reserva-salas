import type { Test } from "supertest";
import type { Role } from "../../generated/prisma/enums.js";
import { signToken } from "../../src/lib/jwt.js";
import { createUser } from "./factories.js";

/** Cria um usuário com o papel informado e devolve um token válido para ele. */
export async function createTokenFor(role: Role) {
  const user = await createUser({ role });

  return signToken({ sub: user.id, role: user.role });
}

/** Adiciona o cabeçalho Authorization: Bearer <token> à requisição. */
export function withToken(test: Test, token: string) {
  return test.set("Authorization", `Bearer ${token}`);
}
