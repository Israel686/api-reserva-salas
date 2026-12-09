import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { prisma } from "../../src/lib/prisma.js";
import { MAX_INT } from "../../src/schemas/room.schema.js";
import { createRoom, createUser } from "../helpers/factories.js";

const START = "2099-12-10T08:00:00.000Z";
const END = "2099-12-10T10:00:00.000Z";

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
      start: "2099-12-10T05:00:00-03:00",
      end: "2099-12-10T07:00:00-03:00",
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

  it.each([["amanhã"], ["2026-12-10"], ["2099-12-10T08:00:00"], [1765353600000]])(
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

describe("POST /reservations - validação de datas e horários", () => {
  const at = (time: string) => `2099-12-10T${time}:00.000Z`;

  async function expectInvalid(body: { start: string; end: string }, field: string, message: string) {
    const { token } = await loggedUser();
    const room = await createRoom();

    const response = await postReservation(token, { roomId: room.id, ...body });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Dados inválidos");
    expect(response.body.errors).toEqual([{ field, message }]);
    await expect(prisma.reservation.count()).resolves.toBe(0);
  }

  it("responde 400 quando end é igual a start", async () => {
    await expectInvalid({ start: at("08:00"), end: at("08:00") }, "end", "end deve ser posterior a start");
  });

  it("responde 400 quando end é anterior a start", async () => {
    await expectInvalid({ start: at("10:00"), end: at("08:00") }, "end", "end deve ser posterior a start");
  });

  it("responde 400 quando start está no passado", async () => {
    const start = new Date(Date.now() - 60 * 60 * 1000);
    const end = new Date(start.getTime() + 60 * 60 * 1000);

    await expectInvalid(
      { start: start.toISOString(), end: end.toISOString() },
      "start",
      "start não pode estar no passado",
    );
  });

  it("responde 400 quando a reserva dura menos de 30 minutos", async () => {
    await expectInvalid(
      { start: at("08:00"), end: at("08:29") },
      "end",
      "A reserva deve durar no mínimo 30 minutos",
    );
  });

  it("responde 400 quando a reserva dura mais de 4 horas", async () => {
    await expectInvalid(
      { start: at("08:00"), end: at("12:01") },
      "end",
      "A reserva deve durar no máximo 4 horas",
    );
  });

  it.each([
    ["30 minutos", at("08:30")],
    ["4 horas", at("12:00")],
  ])("aceita a duração no limite de %s", async (_label, end) => {
    const { token } = await loggedUser();
    const room = await createRoom();

    const response = await postReservation(token, { roomId: room.id, start: at("08:00"), end });

    expect(response.status).toBe(201);
  });

  it("aceita uma reserva que começa daqui a poucos minutos", async () => {
    const { token } = await loggedUser();
    const room = await createRoom();
    const start = new Date(Date.now() + 5 * 60 * 1000);
    const end = new Date(start.getTime() + 60 * 60 * 1000);

    const response = await postReservation(token, {
      roomId: room.id,
      start: start.toISOString(),
      end: end.toISOString(),
    });

    expect(response.status).toBe(201);
  });

  it("responde 422 quando a sala está inativa", async () => {
    const { token } = await loggedUser();
    const room = await createRoom({ active: false });

    const response = await postReservation(token, { roomId: room.id, start: START, end: END });

    expect(response.status).toBe(422);
    expect(response.body).toEqual({ message: "Sala inativa não pode ser reservada" });
    await expect(prisma.reservation.count()).resolves.toBe(0);
  });
});

async function reservationFor(
  userId: number,
  overrides: { start?: string; end?: string; status?: "ACTIVE" | "CANCELLED"; roomId?: number } = {},
) {
  const roomId = overrides.roomId ?? (await createRoom()).id;

  return prisma.reservation.create({
    data: {
      userId,
      roomId,
      start: new Date(overrides.start ?? START),
      end: new Date(overrides.end ?? END),
      status: overrides.status ?? "ACTIVE",
    },
  });
}

function getMine(token: string) {
  return request(app).get("/reservations/me").set("Authorization", `Bearer ${token}`);
}

function cancelReservation(token: string, id: number | string) {
  return request(app).patch(`/reservations/${id}/cancel`).set("Authorization", `Bearer ${token}`);
}

describe("GET /reservations/me", () => {
  it("lista só as reservas do usuário do token, ordenadas pelo início", async () => {
    const { user, token } = await loggedUser();
    const other = await createUser();
    const later = await reservationFor(user.id, {
      start: "2099-12-11T08:00:00.000Z",
      end: "2099-12-11T09:00:00.000Z",
    });
    const earlier = await reservationFor(user.id);
    await reservationFor(other.id);

    const response = await getMine(token);

    expect(response.status).toBe(200);
    expect(response.body.map((r: { id: number }) => r.id)).toEqual([earlier.id, later.id]);
    expect(response.body.every((r: { userId: number }) => r.userId === user.id)).toBe(true);
  });

  it("inclui os dados da sala e as reservas canceladas", async () => {
    const { user, token } = await loggedUser();
    const room = await createRoom({ number: 42, type: "LABORATORY" });
    await reservationFor(user.id, { roomId: room.id, status: "CANCELLED" });

    const response = await getMine(token);

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0]).toMatchObject({
      status: "CANCELLED",
      room: { id: room.id, number: 42, type: "LABORATORY" },
    });
  });

  it("responde lista vazia quando o usuário não tem reservas", async () => {
    const { token } = await loggedUser();

    const response = await getMine(token);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it("mostra ao ADMIN apenas as reservas dele", async () => {
    const admin = await createUser({ role: "ADMIN" });
    const other = await createUser();
    await reservationFor(other.id);

    const response = await getMine(signToken({ sub: admin.id, role: "ADMIN" }));

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it("responde 401 sem token", async () => {
    const response = await request(app).get("/reservations/me");

    expect(response.status).toBe(401);
  });
});

function getAll(token?: string) {
  const req = request(app).get("/reservations");
  return token ? req.set("Authorization", `Bearer ${token}`) : req;
}

describe("GET /reservations", () => {
  it("lista ao ADMIN as reservas de todos os usuários, ordenadas pelo início", async () => {
    const admin = await createUser({ role: "ADMIN" });
    const first = await createUser();
    const second = await createUser();
    const later = await reservationFor(second.id, {
      start: "2099-12-11T08:00:00.000Z",
      end: "2099-12-11T09:00:00.000Z",
    });
    const earlier = await reservationFor(first.id);

    const response = await getAll(signToken({ sub: admin.id, role: "ADMIN" }));

    expect(response.status).toBe(200);
    expect(response.body.map((r: { id: number }) => r.id)).toEqual([earlier.id, later.id]);
    expect(response.body.map((r: { userId: number }) => r.userId)).toEqual([first.id, second.id]);
  });

  it("inclui os dados da sala e do usuário, sem expor a senha, e as reservas canceladas", async () => {
    const admin = await createUser({ role: "ADMIN" });
    const user = await createUser({ name: "Maria", email: "maria@exemplo.com" });
    const room = await createRoom({ number: 42, type: "LABORATORY" });
    await reservationFor(user.id, { roomId: room.id, status: "CANCELLED" });

    const response = await getAll(signToken({ sub: admin.id, role: "ADMIN" }));

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0]).toMatchObject({
      status: "CANCELLED",
      room: { id: room.id, number: 42, type: "LABORATORY" },
      user: { id: user.id, name: "Maria", email: "maria@exemplo.com" },
    });
    expect(response.body[0].user).not.toHaveProperty("passwordHash");
  });

  it("responde lista vazia quando não há reservas", async () => {
    const admin = await createUser({ role: "ADMIN" });

    const response = await getAll(signToken({ sub: admin.id, role: "ADMIN" }));

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it("responde 403 para um USER comum", async () => {
    const { user, token } = await loggedUser();
    await reservationFor(user.id);

    const response = await getAll(token);

    expect(response.status).toBe(403);
  });

  it("responde 401 sem token", async () => {
    const response = await getAll();

    expect(response.status).toBe(401);
  });
});

describe("PATCH /reservations/:id/cancel", () => {
  it("o dono cancela a própria reserva e recebe 200 com status CANCELLED", async () => {
    const { user, token } = await loggedUser();
    const reservation = await reservationFor(user.id);

    const response = await cancelReservation(token, reservation.id);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id: reservation.id, status: "CANCELLED" });
    await expect(
      prisma.reservation.findUniqueOrThrow({ where: { id: reservation.id } }),
    ).resolves.toMatchObject({ status: "CANCELLED" });
  });

  it("ADMIN cancela a reserva de outro usuário", async () => {
    const owner = await createUser();
    const admin = await createUser({ role: "ADMIN" });
    const reservation = await reservationFor(owner.id);

    const response = await cancelReservation(
      signToken({ sub: admin.id, role: "ADMIN" }),
      reservation.id,
    );

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("CANCELLED");
  });

  it("responde 403 quando um USER tenta cancelar a reserva de outro", async () => {
    const owner = await createUser();
    const { token } = await loggedUser();
    const reservation = await reservationFor(owner.id);

    const response = await cancelReservation(token, reservation.id);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: "Você só pode cancelar as suas próprias reservas" });
    await expect(
      prisma.reservation.findUniqueOrThrow({ where: { id: reservation.id } }),
    ).resolves.toMatchObject({ status: "ACTIVE" });
  });

  it("responde 404 quando a reserva não existe", async () => {
    const { token } = await loggedUser();

    const response = await cancelReservation(token, 999);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: "Reserva não encontrada" });
  });

  it("responde 409 quando a reserva já está cancelada", async () => {
    const { user, token } = await loggedUser();
    const reservation = await reservationFor(user.id, { status: "CANCELLED" });

    const response = await cancelReservation(token, reservation.id);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ message: "Reserva já está cancelada" });
  });

  it("cancela só uma vez quando chegam dois pedidos ao mesmo tempo", async () => {
    const { user, token } = await loggedUser();
    const reservation = await reservationFor(user.id);

    const statuses = (
      await Promise.all([
        cancelReservation(token, reservation.id),
        cancelReservation(token, reservation.id),
      ])
    )
      .map((r) => r.status)
      .sort();

    expect(statuses).toEqual([200, 409]);
  });

  it("libera o horário para uma nova reserva depois do cancelamento", async () => {
    const { user, token } = await loggedUser();
    const room = await createRoom();
    const reservation = await reservationFor(user.id, { roomId: room.id });

    await cancelReservation(token, reservation.id);
    const response = await postReservation(token, { roomId: room.id, start: START, end: END });

    expect(response.status).toBe(201);
  });

  it.each([["abc"], [0], [-1], [1.5], [MAX_INT + 1]])(
    "responde 400 quando o id é inválido (%j)",
    async (id) => {
      const { token } = await loggedUser();

      const response = await cancelReservation(token, id);

      expect(response.status).toBe(400);
      expect(response.body.errors.map((e: { field: string }) => e.field)).toEqual(["id"]);
    },
  );

  it("responde 401 sem token", async () => {
    const response = await request(app).patch("/reservations/1/cancel");

    expect(response.status).toBe(401);
  });
});
