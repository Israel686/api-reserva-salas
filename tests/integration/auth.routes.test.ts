import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../../src/app.js";
import { signToken, verifyToken } from "../../src/lib/jwt.js";
import { hashPassword } from "../../src/lib/password.js";
import { createUser } from "../helpers/factories.js";

const PASSWORD = "senha-de-teste";

async function createLoginUser(overrides: Parameters<typeof createUser>[0] = {}) {
  return createUser({ passwordHash: await hashPassword(PASSWORD), ...overrides });
}

describe("POST /auth/login", () => {
  let user: Awaited<ReturnType<typeof createLoginUser>>;

  beforeEach(async () => {
    user = await createLoginUser();
  });

  it("responde 200 com token válido e dados do usuário, sem o hash", async () => {
    const response = await request(app)
      .post("/auth/login")
      .send({ email: user.email, password: PASSWORD });

    expect(response.status).toBe(200);
    expect(response.body.user).toEqual({
      id: user.id,
      name: user.name,
      email: user.email,
      role: "USER",
    });
    expect(response.body.user).not.toHaveProperty("passwordHash");
    expect(verifyToken(response.body.token)).toEqual({ sub: user.id, role: "USER" });
  });

  it("aceita o e-mail com maiúsculas e espaços", async () => {
    const response = await request(app)
      .post("/auth/login")
      .send({ email: `  ${user.email.toUpperCase()} `, password: PASSWORD });

    expect(response.status).toBe(200);
  });

  it("devolve o papel ADMIN no token de um administrador", async () => {
    const admin = await createLoginUser({ email: "admin@exemplo.com", role: "ADMIN" });

    const response = await request(app)
      .post("/auth/login")
      .send({ email: admin.email, password: PASSWORD });

    expect(response.status).toBe(200);
    expect(verifyToken(response.body.token).role).toBe("ADMIN");
  });

  it("responde 401 com a mesma mensagem para senha errada e e-mail inexistente", async () => {
    const wrongPassword = await request(app)
      .post("/auth/login")
      .send({ email: user.email, password: "senha-errada" });
    const unknownEmail = await request(app)
      .post("/auth/login")
      .send({ email: "ninguem@exemplo.com", password: PASSWORD });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual({ message: "E-mail ou senha inválidos" });
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it("não trata _ do e-mail como curinga", async () => {
    // "_" casaria com qualquer caractere (ex.: o "1" de usuario1) se não fosse escapado.
    const response = await request(app)
      .post("/auth/login")
      .send({ email: user.email.replace(/\d/, "_"), password: PASSWORD });

    expect(response.status).toBe(401);
  });

  it("responde 400 quando o corpo é inválido", async () => {
    const response = await request(app).post("/auth/login").send({ email: "abc" });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Dados inválidos");
    expect(response.body.errors.map((e: { field: string }) => e.field).sort()).toEqual([
      "email",
      "password",
    ]);
  });
});

describe("GET /auth/me", () => {
  it("responde 200 com o usuário do token", async () => {
    const user = await createLoginUser();
    const token = signToken({ sub: user.id, role: user.role });

    const response = await request(app).get("/auth/me").set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: user.id,
      name: user.name,
      email: user.email,
      role: "USER",
    });
  });

  it("responde 401 sem token", async () => {
    const response = await request(app).get("/auth/me");

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: "Token não informado" });
  });

  it("responde 401 quando falta o prefixo Bearer", async () => {
    const user = await createLoginUser();
    const token = signToken({ sub: user.id, role: user.role });

    const response = await request(app).get("/auth/me").set("Authorization", token);

    expect(response.status).toBe(401);
  });

  it("responde 401 com token adulterado", async () => {
    const user = await createLoginUser();
    const token = signToken({ sub: user.id, role: user.role });

    const response = await request(app)
      .get("/auth/me")
      .set("Authorization", `Bearer ${token}x`);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: "Token inválido" });
  });

  it("responde 401 quando o usuário do token não existe mais", async () => {
    const token = signToken({ sub: 999999, role: "USER" });

    const response = await request(app).get("/auth/me").set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(401);
  });
});
