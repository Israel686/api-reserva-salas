import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { prisma } from "../../src/lib/prisma.js";
import { MAX_INT } from "../../src/schemas/room.schema.js";
import { createRoom, createUser } from "../helpers/factories.js";

const START = "2026-12-10T08:00:00.000Z";
const END = "2026-12-10T10:00:00.000Z";

async function loggedUser() {
  const user = await createUser();
  return { user, token: signToken({ sub: user.id, role: user.role }) };
}

function postReservation(token: string, body: unknown) {
  return request(app)
    .post("/reservations")
    .set("Authorization", `Bearer ${token}`)
    .send(body as object);
}

describe("POST /reservations", () => {
  it("cria a reserva para o usuário do token e responde 201", async () => {
    const { user, token } = await loggedUser();
    const room = await createRoom();

    const response = await postReservation(token, { roomId: room.id, start: START, end: END });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      userId: user.id,
      roomId: room.id,
      start: START,
      end: END,
      status: "ACTIVE",
    });
    expect(response.body.id).toEqual(expect.any(Number));
    await expect(prisma.reservation.count()).resolves.toBe(1);
  });

  it("aceita datas com fuso horário e grava em UTC", async () => {
    const { token } = await loggedUser();
    const room = await createRoom();

    const response = await postReservation(token, {
      roomId: room.id,
      start: "2026-12-10T05:00:00-03:00",
      end: "2026-12-10T07:00:00-03:00",
    });

    expect(response.status).toBe(201);
    expect(response.body.start).toBe(START);
    expect(response.body.end).toBe(END);
  });

  it("usa o usuário do token, ignorando um userId enviado no corpo", async () => {
    const { user, token } = await loggedUser();
    const other = await createUser();
    const room = await createRoom();

    const response = await postReservation(token, {
      roomId: room.id,
      start: START,
      end: END,
      userId: other.id,
    });

    expect(response.status).toBe(201);
    expect(response.body.userId).toBe(user.id);
  });

  it("ignora um status enviado pelo cliente", async () => {
    const { token } = await loggedUser();
    const room = await createRoom();

    const response = await postReservation(token, {
      roomId: room.id,
      start: START,
      end: END,
      status: "CANCELLED",
    });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe("ACTIVE");
  });

  it("responde 401 sem token", async () => {
    const room = await createRoom();

    const response = await request(app)
      .post("/reservations")
      .send({ roomId: room.id, start: START, end: END });

    expect(response.status).toBe(401);
    await expect(prisma.reservation.count()).resolves.toBe(0);
  });

  it("responde 401 com token inválido", async () => {
    const response = await postReservation("token-invalido", { roomId: 1, start: START, end: END });

    expect(response.status).toBe(401);
  });

  it("responde 404 quando a sala não existe", async () => {
    const { token } = await loggedUser();

    const response = await postReservation(token, { roomId: 999, start: START, end: END });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: "Sala não encontrada" });
  });

  it("responde 400 listando os campos quando o corpo está vazio", async () => {
    const { token } = await loggedUser();

    const response = await postReservation(token, {});

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Dados inválidos");
    expect(response.body.errors.map((e: { field: string }) => e.field).sort()).toEqual([
      "end",
      "roomId",
      "start",
    ]);
  });

  it.each([["texto"], [0], [-1], [1.5], [MAX_INT + 1]])(
    "responde 400 quando o roomId é inválido (%j)",
    async (roomId) => {
      const { token } = await loggedUser();

      const response = await postReservation(token, { roomId, start: START, end: END });

      expect(response.status).toBe(400);
      expect(response.body.errors.map((e: { field: string }) => e.field)).toEqual(["roomId"]);
    },
  );

  it.each([["amanhã"], ["2026-12-10"], ["2026-12-10T08:00:00"], [1765353600000]])(
    "responde 400 quando a data não é ISO 8601 com fuso (%j)",
    async (start) => {
      const { token } = await loggedUser();
      const room = await createRoom();

      const response = await postReservation(token, { roomId: room.id, start, end: END });

      expect(response.status).toBe(400);
      expect(response.body.errors.map((e: { field: string }) => e.field)).toEqual(["start"]);
    },
  );

  it("responde 401 quando o usuário do token não existe mais", async () => {
    const room = await createRoom();
    const token = signToken({ sub: 999999, role: "USER" });

    const response = await postReservation(token, { roomId: room.id, start: START, end: END });

    expect(response.status).toBe(401);
    await expect(prisma.reservation.count()).resolves.toBe(0);
  });
});
