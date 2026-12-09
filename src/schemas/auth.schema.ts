import { z } from "zod";

export const loginSchema = z.object({
  email: z
    .string({ error: "email é obrigatório e deve ser um texto" })
    .trim()
    .pipe(z.email({ error: "email deve ser válido" }))
    .transform((email) => email.toLowerCase()),
  password: z
    .string({ error: "password é obrigatória e deve ser um texto" })
    .min(1, "password é obrigatória"),
});

export type LoginInput = z.infer<typeof loginSchema>;
