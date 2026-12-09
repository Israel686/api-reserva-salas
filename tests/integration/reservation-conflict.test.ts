import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { prisma } from "../../src/lib/prisma.js";
import { createRoom, createUser } from "../helpers/factories.js";

const CONFLICT_MESSAGE = "Já existe uma reserva para essa sala nesse horário";

function at(time: string, day = "10") {
  return `2099-12-${day}T${time}:00.000Z`;
}

async function loggedUser() {
  const user = await createUser();
  return { user, token: signToken({ sub: user.id, role: user.role }) };
}

function postReservation(token: string, roomId: number, start: string, end: string) {
  return request(app)
    .post("/reservations")
    .set("Authorization", `Bearer ${token}`)
    .send({ roomId, start, end });
}

async function seedReservation(
  roomId: number,
  start: string,
  end: string,
  status: "ACTIVE" | "CANCELLED" = "ACTIVE",
) {
  const user = await createUser();

  return prisma.reservation.create({
    data: {
      user: { connect: { id: user.id } },
      room: { connect: { id: roomId } },
      start: new Date(start),
      end: new Date(end),
      status,
    },
  });
}

// Reserva existente usada na maior parte dos testes: 10:00 às 12:00.
async function setup() {
  const room = await createRoom();
  await seedReservation(room.id, at("10:00"), at("12:00"));
  const { user, token } = await loggedUser();

  return { room, user, token };
}

describe("POST /reservations - conflito de horário", () => {
  describe("períodos que se sobrepõem respondem 409", () => {
    it.each([
      ["sobreposição parcial no início (09:00 às 11:00)", "09:00", "11:00"],
      ["sobreposição parcial no fim (11:00 às 13:00)", "11:00", "13:00"],
      ["nova reserva contida na existente (10:30 às 11:30)", "10:30", "11:30"],
      ["nova reserva que contém a existente (09:00 às 13:00)", "09:00", "13:00"],
      ["período idêntico (10:00 às 12:00)", "10:00", "12:00"],
      ["mesmo início, mais curta (10:00 às 10:30)", "10:00", "10:30"],
      ["mesmo fim, mais curta (11:30 às 12:00)", "11:30", "12:00"],
      ["mesmo início, mais longa (10:00 às 13:00)", "10:00", "13:00"],
      ["mesmo fim, mais longa (09:00 às 12:00)", "09:00", "12:00"],
    ])("%s", async (_descricao, start, end) => {
      const { room, token } = await setup();

      const response = await postReservation(token, room.id, at(start), at(end));

      expect(response.status).toBe(409);
      expect(response.body).toEqual({ message: CONFLICT_MESSAGE });
      await expect(prisma.reservation.count()).resolves.toBe(1);
    });

    it("conflita também quando a reserva existente é do próprio usuário", async () => {
      const room = await createRoom();
      const { user, token } = await loggedUser();
      await prisma.reservation.create({
        data: {
          user: { connect: { id: user.id } },
          room: { connect: { id: room.id } },
          start: new Date(at("10:00")),
          end: new Date(at("12:00")),
        },
      });

      const response = await postReservation(token, room.id, at("11:00"), at("13:00"));

      expect(response.status).toBe(409);
    });

    it("conflita com qualquer uma de várias reservas existentes", async () => {
      const room = await createRoom();
      await seedReservation(room.id, at("08:00"), at("09:00"));
      await seedReservation(room.id, at("10:00"), at("11:00"));
      const { token } = await loggedUser();

      const response = await postReservation(token, room.id, at("08:30"), at("10:30"));

      expect(response.status).toBe(409);
    });
  });

  describe("períodos que não se sobrepõem respondem 201", () => {
    it("aceita reserva adjacente logo depois (começa quando a outra termina)", async () => {
      const { room, token } = await setup();

      const response = await postReservation(token, room.id, at("12:00"), at("13:00"));

      expect(response.status).toBe(201);
    });

    it("aceita reserva adjacente logo antes (termina quando a outra começa)", async () => {
      const { room, token } = await setup();

      const response = await postReservation(token, room.id, at("09:00"), at("10:00"));

      expect(response.status).toBe(201);
    });

    it("aceita reserva que cabe exatamente entre duas existentes", async () => {
      const room = await createRoom();
      await seedReservation(room.id, at("08:00"), at("09:00"));
      await seedReservation(room.id, at("10:00"), at("11:00"));
      const { token } = await loggedUser();

      const response = await postReservation(token, room.id, at("09:00"), at("10:00"));

      expect(response.status).toBe(201);
    });

    it("aceita o mesmo horário em outra sala", async () => {
      const { token } = await setup();
      const otherRoom = await createRoom();

      const response = await postReservation(token, otherRoom.id, at("10:00"), at("12:00"));

      expect(response.status).toBe(201);
    });

    it("aceita o mesmo horário em outro dia", async () => {
      const { room, token } = await setup();

      const response = await postReservation(token, room.id, at("10:00", "11"), at("12:00", "11"));

      expect(response.status).toBe(201);
    });

    it("aceita reserva longe do horário existente", async () => {
      const { room, token } = await setup();

      const response = await postReservation(token, room.id, at("15:00"), at("16:00"));

      expect(response.status).toBe(201);
    });
  });

  describe("reserva cancelada", () => {
    it("não bloqueia o horário: o período idêntico passa a ser aceito", async () => {
      const room = await createRoom();
      await seedReservation(room.id, at("10:00"), at("12:00"), "CANCELLED");
      const { token } = await loggedUser();

      const response = await postReservation(token, room.id, at("10:00"), at("12:00"));

      expect(response.status).toBe(201);
      expect(response.body.status).toBe("ACTIVE");
    });

    it("não bloqueia sobreposição parcial", async () => {
      const room = await createRoom();
      await seedReservation(room.id, at("10:00"), at("12:00"), "CANCELLED");
      const { token } = await loggedUser();

      const response = await postReservation(token, room.id, at("11:00"), at("13:00"));

      expect(response.status).toBe(201);
    });

    it("continua valendo a reserva ativa quando há uma cancelada no mesmo horário", async () => {
      const room = await createRoom();
      await seedReservation(room.id, at("10:00"), at("12:00"), "CANCELLED");
      await seedReservation(room.id, at("10:00"), at("12:00"), "ACTIVE");
      const { token } = await loggedUser();

      const response = await postReservation(token, room.id, at("11:00"), at("11:30"));

      expect(response.status).toBe(409);
    });

    it("libera o horário depois de cancelar pela API", async () => {
      const { room, token } = await setup();
      const first = await postReservation(token, room.id, at("14:00"), at("15:00"));
      expect(first.status).toBe(201);

      const blocked = await postReservation(token, room.id, at("14:30"), at("15:30"));
      expect(blocked.status).toBe(409);

      const cancel = await request(app)
        .patch(`/reservations/${first.body.id}/cancel`)
        .set("Authorization", `Bearer ${token}`);
      expect(cancel.status).toBe(200);

      const again = await postReservation(token, room.id, at("14:30"), at("15:30"));
      expect(again.status).toBe(201);
    });
  });

  describe("ordem das verificações", () => {
    it("responde 422 para sala inativa mesmo havendo conflito de horário", async () => {
      const room = await createRoom({ active: false });
      await seedReservation(room.id, at("10:00"), at("12:00"));
      const { token } = await loggedUser();

      const response = await postReservation(token, room.id, at("10:00"), at("12:00"));

      expect(response.status).toBe(422);
    });

    it("responde 404 para sala inexistente", async () => {
      const { token } = await loggedUser();

      const response = await postReservation(token, 999999, at("10:00"), at("12:00"));

      expect(response.status).toBe(404);
    });

    it("não grava nada quando há conflito", async () => {
      const { room, token } = await setup();

      await postReservation(token, room.id, at("11:00"), at("13:00"));

      const reservations = await prisma.reservation.findMany({ where: { roomId: room.id } });
      expect(reservations).toHaveLength(1);
    });
  });

  describe("requisições simultâneas", () => {
    it("cria só uma entre várias reservas idênticas feitas ao mesmo tempo", async () => {
      const room = await createRoom();
      const users = await Promise.all(Array.from({ length: 6 }, () => loggedUser()));

      const responses = await Promise.all(
        users.map(({ token }) => postReservation(token, room.id, at("10:00"), at("12:00"))),
      );

      const statuses = responses.map((response) => response.status).sort();
      expect(statuses).toEqual([201, 409, 409, 409, 409, 409]);
      await expect(prisma.reservation.count({ where: { roomId: room.id } })).resolves.toBe(1);
    });

    it("cria só uma quando os períodos simultâneos se sobrepõem sem serem idênticos", async () => {
      const room = await createRoom();
      const users = await Promise.all(Array.from({ length: 3 }, () => loggedUser()));
      const periods = [
        ["08:00", "10:00"],
        ["09:00", "11:00"],
        ["09:30", "10:30"],
      ] as const;

      const responses = await Promise.all(
        users.map(({ token }, index) =>
          postReservation(token, room.id, at(periods[index][0]), at(periods[index][1])),
        ),
      );

      const statuses = responses.map((response) => response.status).sort();
      expect(statuses).toEqual([201, 409, 409]);
      await expect(prisma.reservation.count({ where: { roomId: room.id } })).resolves.toBe(1);
    });

    it("aceita todas quando os períodos simultâneos não se sobrepõem", async () => {
      const room = await createRoom();
      const users = await Promise.all(Array.from({ length: 3 }, () => loggedUser()));
      const periods = [
        ["08:00", "09:00"],
        ["09:00", "10:00"],
        ["10:00", "11:00"],
      ] as const;

      const responses = await Promise.all(
        users.map(({ token }, index) =>
          postReservation(token, room.id, at(periods[index][0]), at(periods[index][1])),
        ),
      );

      expect(responses.map((response) => response.status)).toEqual([201, 201, 201]);
      await expect(prisma.reservation.count({ where: { roomId: room.id } })).resolves.toBe(3);
    });

    it("salas diferentes não se bloqueiam: o mesmo horário é aceito em cada uma", async () => {
      const rooms = await Promise.all([createRoom(), createRoom(), createRoom()]);
      const users = await Promise.all(rooms.map(() => loggedUser()));

      const responses = await Promise.all(
        rooms.map((room, index) =>
          postReservation(users[index].token, room.id, at("10:00"), at("12:00")),
        ),
      );

      expect(responses.map((response) => response.status)).toEqual([201, 201, 201]);
      await expect(prisma.reservation.count()).resolves.toBe(3);
    });
  });
});
