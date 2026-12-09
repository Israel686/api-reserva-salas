import "dotenv/config";
import { z } from "zod";

const MIN_JWT_SECRET_LENGTH = 32;

// Aceita um número de segundos ("3600") ou a notação de duração do jsonwebtoken ("15m", "1h", "7d").
const EXPIRES_IN_PATTERN = /^\d+\s*(ms|s|m|h|d|w|y)?$/;

const jwtEnvSchema = z.object({
  JWT_SECRET: z
    .string({ error: "JWT_SECRET é obrigatória" })
    .min(
      MIN_JWT_SECRET_LENGTH,
      `JWT_SECRET deve ter no mínimo ${MIN_JWT_SECRET_LENGTH} caracteres`,
    ),
  JWT_EXPIRES_IN: z
    .string()
    .regex(EXPIRES_IN_PATTERN, 'JWT_EXPIRES_IN deve ser uma duração válida, como "1h" ou "3600"')
    .default("1h"),
});

function loadJwtEnv() {
  const result = jwtEnvSchema.safeParse(process.env);

  if (!result.success) {
    const details = result.error.issues.map((issue) => `  - ${issue.message}`).join("\n");
    throw new Error(`Variáveis de ambiente do JWT inválidas:\n${details}`);
  }

  return result.data;
}

export const jwtEnv = loadJwtEnv();
