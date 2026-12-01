import jwt from "jsonwebtoken";
import type { SignOptions } from "jsonwebtoken";
import { AppError } from "../errors/app.error.js";
import { jwtEnv } from "./jwt-env.js";
import { Role } from "../../generated/prisma/enums.js";

export const JWT_ISSUER = "api-reserva-salas";

const ALGORITHM = "HS256";

export type JwtPayload = {
  sub: number;
  role: Role;
};

export function signToken({ sub, role }: JwtPayload) {
  return jwt.sign({ role }, jwtEnv.JWT_SECRET, {
    subject: String(sub),
    issuer: JWT_ISSUER,
    algorithm: ALGORITHM,
    expiresIn: jwtEnv.JWT_EXPIRES_IN as SignOptions["expiresIn"],
  });
}

export function verifyToken(token: string): JwtPayload {
  let decoded: unknown;

  try {
    decoded = jwt.verify(token, jwtEnv.JWT_SECRET, {
      issuer: JWT_ISSUER,
      algorithms: [ALGORITHM],
    });
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) throw new AppError(401, "Token expirado");

    // Cobre assinatura inválida, issuer divergente, algoritmo não permitido e token malformado.
    if (error instanceof jwt.JsonWebTokenError) throw new AppError(401, "Token inválido");

    throw error;
  }

  return toPayload(decoded);
}

function toPayload(decoded: unknown): JwtPayload {
  if (typeof decoded !== "object" || decoded === null) throw new AppError(401, "Token inválido");

  const { sub, role } = decoded as { sub?: unknown; role?: unknown };

  const id = typeof sub === "string" ? Number(sub) : Number.NaN;
  if (!Number.isSafeInteger(id) || id <= 0) throw new AppError(401, "Token inválido");

  if (role !== Role.USER && role !== Role.ADMIN) throw new AppError(401, "Token inválido");

  return { sub: id, role };
}
