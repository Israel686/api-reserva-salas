import type { RequestHandler } from "express";
import { AppError } from "../errors/app.error.js";
import { verifyToken, type JwtPayload } from "../lib/jwt.js";
import type { Role } from "../../generated/prisma/enums.js";

declare global {
  namespace Express {
    interface Request {
      auth?: JwtPayload;
    }
  }
}

export const authenticate: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header) throw new AppError(401, "Token não informado");

  const [scheme, token, ...rest] = header.split(" ");
  if (scheme !== "Bearer" || !token || rest.length > 0) {
    throw new AppError(401, "Formato do token inválido. Use: Bearer <token>");
  }

  req.auth = verifyToken(token);
  next();
};

// Deve vir depois de authenticate. 401 = não sabemos quem é; 403 = sabemos, mas não tem permissão.
export function authorize(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) throw new AppError(401, "Token não informado");
    if (!roles.includes(req.auth.role)) {
      throw new AppError(403, "Você não tem permissão para acessar este recurso");
    }

    next();
  };
}
