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

export const reservationIdSchema = z.object({
  id: z.coerce
    .number({ error: "id deve ser um número" })
    .int("id deve ser um número inteiro")
    .positive("id deve ser maior que zero")
    .max(MAX_INT, `id deve ser no máximo ${MAX_INT}`),
});

export const MIN_DURATION_MINUTES = 30;
export const MAX_DURATION_MINUTES = 4 * 60;

const MINUTE_MS = 60 * 1000;

export const createReservationSchema = z
  .object({
    roomId: z
      .number({ error: "roomId é obrigatório e deve ser um número" })
      .int("roomId deve ser um número inteiro")
      .positive("roomId deve ser maior que zero")
      .max(MAX_INT, `roomId deve ser no máximo ${MAX_INT}`),
    start: dateTime("start"),
    end: dateTime("end"),
  })
  .superRefine(({ start, end }, ctx) => {
    // O Zod roda este refinamento mesmo quando start/end já falharam no formato.
    if (!(start instanceof Date) || !(end instanceof Date)) return;

    if (start.getTime() < Date.now()) {
      ctx.addIssue({
        code: "custom",
        path: ["start"],
        message: "start não pode estar no passado",
      });
    }

    if (end.getTime() <= start.getTime()) {
      ctx.addIssue({
        code: "custom",
        path: ["end"],
        message: "end deve ser posterior a start",
      });
      return;
    }

    const minutes = (end.getTime() - start.getTime()) / MINUTE_MS;

    if (minutes < MIN_DURATION_MINUTES) {
      ctx.addIssue({
        code: "custom",
        path: ["end"],
        message: `A reserva deve durar no mínimo ${MIN_DURATION_MINUTES} minutos`,
      });
    }

    if (minutes > MAX_DURATION_MINUTES) {
      ctx.addIssue({
        code: "custom",
        path: ["end"],
        message: `A reserva deve durar no máximo ${MAX_DURATION_MINUTES / 60} horas`,
      });
    }
  });

export type CreateReservationInput = z.infer<typeof createReservationSchema>;
