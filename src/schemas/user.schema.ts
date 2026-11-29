import { z } from "zod";
import { MAX_PASSWORD_BYTES } from "../lib/password.js";

export const createUserSchema = z.object({
  name: z
    .string({ error: "name é obrigatório e deve ser um texto" })
    .trim()
    .min(1, "name não pode ficar vazio")
    .refine((name) => !name.includes("\0"), "name contém um caractere inválido"),
  email: z
    .string({ error: "email é obrigatório e deve ser um texto" })
    .trim()
    .max(254, "email deve ter no máximo 254 caracteres")
    .pipe(z.email({ error: "email deve ser válido" }))
    .transform((email) => email.toLowerCase()),
  password: z
    .string({ error: "password é obrigatória e deve ser um texto" })
    .min(8, "password deve ter no mínimo 8 caracteres")
    .refine(
      (password) => Buffer.byteLength(password, "utf8") <= MAX_PASSWORD_BYTES,
      `password deve ter no máximo ${MAX_PASSWORD_BYTES} bytes`,
    ),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;