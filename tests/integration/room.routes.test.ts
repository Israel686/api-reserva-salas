import request, { type Test } from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../../src/app.js";
import { prisma } from "../../src/lib/prisma.js";
import { createTokenFor, withToken } from "../helpers/auth.js";
import { createReservation, createRoom } from "../helpers/factories.js";
import { MAX_INT } from "../../src/schemas/room.schema.js";

// O banco é truncado antes de cada teste, então o admin precisa ser recriado a cada vez.
let adminToken: string;

beforeEach(async () => {
  adminToken = await createTokenFor("ADMIN");
});

function asAdmin(test: Test) {
  return withToken(test, adminToken);
}

describe("GET /rooms", () => {
  it("devolve lista vazia quando não há salas", async () => {
    const response = await asAdmin(request(app).get("/rooms"));

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it("devolve as salas ordenadas por id", async () => {
    await createRoom({ number: 10 });
    await createRoom({ number: 5 });

    const response = await asAdmin(request(app).get("/rooms"));

    expect(response.status).toBe(200);
    expect(response.body.map((room: { number: number }) => room.number)).toEqual([10, 5]);
  });
});

describe("GET /rooms/:id", () => {
  it("devolve a sala existente", async () => {
    const room = await createRoom({ number: 101, type: "LABORATORY" });

    const response = await asAdmin(request(app).get(`/rooms/${room.id}`));

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id: room.id, number: 101, type: "LABORATORY" });
  });

  it("responde 404 quando a sala não existe", async () => {
    const response = await asAdmin(request(app).get("/rooms/999"));

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: "Sala não encontrada" });
  });

  it("responde 400 quando o id não é numérico", async () => {
    const response = await asAdmin(request(app).get("/rooms/abc"));

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Dados inválidos");
    expect(response.body.errors).toContainEqual({
      field: "id",
      message: "id deve ser um número",
    });
  });

  it("responde 400 quando o id é negativo", async () => {
    const response = await asAdmin(request(app).get("/rooms/-1"));

    expect(response.status).toBe(400);
  });

  it("responde 400 quando o id passa do limite de INT do banco", async () => {
    const response = await asAdmin(request(app).get(`/rooms/${MAX_INT + 1}`));

    expect(response.status).toBe(400);
    expect(response.body.errors).toContainEqual({
      field: "id",
      message: `id deve ser no máximo ${MAX_INT}`,
    });
  });

  it("responde 404 quando o id está no limite de INT mas não existe", async () => {
    const response = await asAdmin(request(app).get(`/rooms/${MAX_INT}`));

    expect(response.status).toBe(404);
  });
});

describe("POST /rooms", () => {
  it("cria a sala e responde 201", async () => {
    const response = await asAdmin(request(app).post("/rooms")).send({ number: 201, type: "CLASSROOM" });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ number: 201, type: "CLASSROOM", active: true });
    expect(response.body.id).toEqual(expect.any(Number));

    await expect(prisma.room.count()).resolves.toBe(1);
  });

  it("respeita o active enviado", async () => {
    const response = await asAdmin(request(app).post("/rooms"))
      .send({ number: 202, type: "LABORATORY", active: false });

    expect(response.status).toBe(201);
    expect(response.body.active).toBe(false);
  });

  it("preenche createdAt e updatedAt", async () => {
    const response = await asAdmin(request(app).post("/rooms")).send({ number: 203, type: "CLASSROOM" });

    expect(Date.parse(response.body.createdAt)).not.toBeNaN();
    expect(Date.parse(response.body.updatedAt)).not.toBeNaN();
  });

  it("responde 409 ao repetir o par type + number", async () => {
    await createRoom({ number: 301, type: "CLASSROOM" });

    const response = await asAdmin(request(app).post("/rooms")).send({ number: 301, type: "CLASSROOM" });

    expect(response.status).toBe(409);
    expect(response.body.message).toMatch(/Já existe/);
    await expect(prisma.room.count()).resolves.toBe(1);
  });

  it("permite o mesmo número em tipos diferentes", async () => {
    await createRoom({ number: 301, type: "CLASSROOM" });

    const response = await asAdmin(request(app).post("/rooms")).send({ number: 301, type: "LABORATORY" });

    expect(response.status).toBe(201);
  });

  it("responde 400 quando faltam campos obrigatórios", async () => {
    const response = await asAdmin(request(app).post("/rooms")).send({});

    expect(response.status).toBe(400);
    expect(response.body.errors.map((error: { field: string }) => error.field)).toEqual(
      expect.arrayContaining(["number", "type"]),
    );
  });

  it("responde 400 quando o type não é um valor do enum", async () => {
    const response = await asAdmin(request(app).post("/rooms")).send({ number: 1, type: "AUDITORIO" });

    expect(response.status).toBe(400);
  });

  it("responde 400 quando o number não é inteiro positivo", async () => {
    const response = await asAdmin(request(app).post("/rooms")).send({ number: -3, type: "CLASSROOM" });

    expect(response.status).toBe(400);
  });

  it("responde 400 quando o number passa do limite de INT do banco", async () => {
    const response = await asAdmin(request(app).post("/rooms"))
      .send({ number: MAX_INT + 1, type: "CLASSROOM" });

    expect(response.status).toBe(400);
    expect(response.body.errors).toContainEqual({
      field: "number",
      message: `number deve ser no máximo ${MAX_INT}`,
    });
    await expect(prisma.room.count()).resolves.toBe(0);
  });

  it("aceita o number no limite de INT do banco", async () => {
    const response = await asAdmin(request(app).post("/rooms")).send({ number: MAX_INT, type: "CLASSROOM" });

    expect(response.status).toBe(201);
    expect(response.body.number).toBe(MAX_INT);
  });

  it("ignora campos desconhecidos em vez de persisti-los", async () => {
    const response = await asAdmin(request(app).post("/rooms"))
      .send({ number: 400, type: "CLASSROOM", id: 999, hackeado: true });

    expect(response.status).toBe(201);
    expect(response.body.id).not.toBe(999);
    expect(response.body).not.toHaveProperty("hackeado");
  });
});

describe("PATCH /rooms/:id", () => {
  it("atualiza apenas os campos enviados", async () => {
    const room = await createRoom({ number: 10, type: "CLASSROOM", active: true });

    const response = await asAdmin(request(app).patch(`/rooms/${room.id}`)).send({ active: false });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ number: 10, type: "CLASSROOM", active: false });
  });

  it("responde 400 quando o corpo está vazio", async () => {
    const room = await createRoom();

    const response = await asAdmin(request(app).patch(`/rooms/${room.id}`)).send({});

    expect(response.status).toBe(400);
    expect(response.body.errors[0].message).toBe("Informe ao menos um campo para atualizar");
  });

  it("responde 400 ao atualizar o number para além do limite de INT", async () => {
    const room = await createRoom();

    const response = await asAdmin(request(app).patch(`/rooms/${room.id}`))
      .send({ number: MAX_INT + 1 });

    expect(response.status).toBe(400);
  });

  it("responde 404 quando a sala não existe", async () => {
    const response = await asAdmin(request(app).patch("/rooms/999")).send({ active: false });

    expect(response.status).toBe(404);
  });

  it("responde 409 ao colidir com outra sala", async () => {
    await createRoom({ number: 1, type: "CLASSROOM" });
    const alvo = await createRoom({ number: 2, type: "CLASSROOM" });

    const response = await asAdmin(request(app).patch(`/rooms/${alvo.id}`)).send({ number: 1 });

    expect(response.status).toBe(409);
  });

  it("permite reenviar os próprios valores sem conflitar consigo mesma", async () => {
    const room = await createRoom({ number: 7, type: "CLASSROOM" });

    const response = await asAdmin(request(app).patch(`/rooms/${room.id}`))
      .send({ number: 7, type: "CLASSROOM" });

    expect(response.status).toBe(200);
  });
});

describe("DELETE /rooms/:id", () => {
  it("remove a sala e responde 204", async () => {
    const room = await createRoom();

    const response = await asAdmin(request(app).delete(`/rooms/${room.id}`));

    expect(response.status).toBe(204);
    expect(response.body).toEqual({});
    await expect(prisma.room.count()).resolves.toBe(0);
  });

  it("responde 404 quando a sala não existe", async () => {
    const response = await asAdmin(request(app).delete("/rooms/999"));

    expect(response.status).toBe(404);
  });

  it("responde 409 quando a sala tem reservas", async () => {
    const reservation = await createReservation();

    const response = await asAdmin(request(app).delete(`/rooms/${reservation.roomId}`));

    expect(response.status).toBe(409);
    expect(response.body.message).toMatch(/possui reservas/);
    await expect(prisma.room.count()).resolves.toBe(1);
  });
});

describe("PUT /rooms/:id", () => {
  it("não está implementado, pois a atualização é parcial", async () => {
    const room = await createRoom();

    const response = await asAdmin(request(app).put(`/rooms/${room.id}`)).send({ active: false });

    expect(response.status).toBe(404);
  });
});

describe("Autorização em /rooms", () => {
  const FORBIDDEN = { message: "Você não tem permissão para acessar este recurso" };

  let userToken: string;

  beforeEach(async () => {
    userToken = await createTokenFor("USER");
  });

  it.each([
    ["GET", "/rooms"],
    ["GET", "/rooms/1"],
    ["POST", "/rooms"],
    ["PATCH", "/rooms/1"],
    ["DELETE", "/rooms/1"],
  ])("responde 401 em %s %s sem token", async (method, url) => {
    const response = await request(app)[method.toLowerCase() as "get"](url);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: "Token não informado" });
  });

  it("responde 401 com token inválido", async () => {
    const response = await withToken(request(app).get("/rooms"), "token-qualquer");

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: "Token inválido" });
  });

  it("permite que um usuário comum liste e consulte salas", async () => {
    const room = await createRoom();

    const list = await withToken(request(app).get("/rooms"), userToken);
    const detail = await withToken(request(app).get(`/rooms/${room.id}`), userToken);

    expect(list.status).toBe(200);
    expect(detail.status).toBe(200);
  });

  it("responde 403 quando um usuário comum tenta criar sala", async () => {
    const response = await withToken(request(app).post("/rooms"), userToken).send({
      number: 1,
      type: "CLASSROOM",
    });

    expect(response.status).toBe(403);
    expect(response.body).toEqual(FORBIDDEN);
    await expect(prisma.room.count()).resolves.toBe(0);
  });

  it("responde 403 quando um usuário comum tenta alterar sala", async () => {
    const room = await createRoom({ active: true });

    const response = await withToken(request(app).patch(`/rooms/${room.id}`), userToken).send({
      active: false,
    });

    expect(response.status).toBe(403);
    expect(response.body).toEqual(FORBIDDEN);
    await expect(prisma.room.findUnique({ where: { id: room.id } })).resolves.toMatchObject({
      active: true,
    });
  });

  it("responde 403 quando um usuário comum tenta remover sala", async () => {
    const room = await createRoom();

    const response = await withToken(request(app).delete(`/rooms/${room.id}`), userToken);

    expect(response.status).toBe(403);
    expect(response.body).toEqual(FORBIDDEN);
    await expect(prisma.room.count()).resolves.toBe(1);
  });

  it("checa a permissão antes de validar o corpo", async () => {
    // Um usuário sem permissão não deve descobrir as regras de validação do recurso.
    const response = await withToken(request(app).post("/rooms"), userToken).send({});

    expect(response.status).toBe(403);
  });
});
