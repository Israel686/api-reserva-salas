import { z } from "zod";
import { MAX_INT } from "./room.schema.js";

const dateTime = (field: string) =>
  z
    .iso
    .datetime({
      offset: true,
      error: `${field} deve ser uma data e hora no formato ISO 8601, como "2026-12-10T08:00:00Z"`,
    })
    .transform((value) => new Date(value));

export const createReservationSchema = z.object({
  roomId: z
    .number({ error: "roomId é obrigatório e deve ser um número" })
    .int("roomId deve ser um número inteiro")
    .positive("roomId deve ser maior que zero")
    .max(MAX_INT, `roomId deve ser no máximo ${MAX_INT}`),
  start: dateTime("start"),
  end: dateTime("end"),
});

export type CreateReservationInput = z.infer<typeof createReservationSchema>;
