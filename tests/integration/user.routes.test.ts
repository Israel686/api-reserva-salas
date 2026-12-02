import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../src/app.js";
import { MAX_PASSWORD_BYTES, verifyPassword } from "../../src/lib/password.js";
import { prisma } from "../../src/lib/prisma.js";
import { createUser } from "../helpers/factories.js";

const PASSWORD = "senha-de-teste";

function validBody(overrides: Record<string, unknown> = {}) {
  return { name: "Maria Silva", email: "maria@exemplo.com", password: PASSWORD, ...overrides };
}

function post(body: unknown) {
  return request(app).post("/users").send(body as object);
}

function errorFields(body: { errors: { field: string }[] }) {
  return body.errors.map((error) => error.field).sort();
}

describe("POST /users", () => {
  describe("cadastro bem-sucedido", () => {
    it("responde 201 com os dados públicos do usuário", async () => {
      const response = await post(validBody());

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({
        name: "Maria Silva",
        email: "maria@exemplo.com",
        role: "USER",
      });
      expect(response.body.id).toEqual(expect.any(Number));
      expect(response.body.createdAt).toEqual(expect.any(String));
      expect(response.body.updatedAt).toEqual(expect.any(String));
    });

    it("não devolve a senha nem o hash", async () => {
      const response = await post(validBody());

      expect(response.body).not.toHaveProperty("password");
      expect(response.body).not.toHaveProperty("passwordHash");
    });

    it("grava a senha como hash bcrypt, nunca em texto plano", async () => {
      const response = await post(validBody());

      const saved = await prisma.user.findUniqueOrThrow({ where: { id: response.body.id } });

      expect(saved.passwordHash).not.toBe(PASSWORD);
      expect(saved.passwordHash).toMatch(/^\$2[aby]\$/);
      await expect(verifyPassword(PASSWORD, saved.passwordHash)).resolves.toBe(true);
    });

    it("permite entrar em /auth/login com a conta recém-criada", async () => {
      await post(validBody());

      const login = await request(app)
        .post("/auth/login")
        .send({ email: "maria@exemplo.com", password: PASSWORD });

      expect(login.status).toBe(200);
      expect(login.body.user).toMatchObject({ email: "maria@exemplo.com", role: "USER" });
    });

    it("remove espaços do nome e do e-mail e converte o e-mail para minúsculas", async () => {
      const response = await post(
        validBody({ name: "  Maria Silva  ", email: "  Maria@Exemplo.COM " }),
      );

      expect(response.status).toBe(201);
      expect(response.body.name).toBe("Maria Silva");
      expect(response.body.email).toBe("maria@exemplo.com");
    });

    it("cria sempre com o papel USER, ignorando um role enviado pelo cliente", async () => {
      const response = await post(validBody({ role: "ADMIN" }));

      expect(response.status).toBe(201);
      expect(response.body.role).toBe("USER");

      const saved = await prisma.user.findUniqueOrThrow({ where: { id: response.body.id } });
      expect(saved.role).toBe("USER");
    });

    it("ignora campos desconhecidos, como um id enviado pelo cliente", async () => {
      const response = await post(validBody({ id: 9999 }));

      expect(response.status).toBe(201);
      expect(response.body.id).not.toBe(9999);
    });

    it("não exige autenticação", async () => {
      const response = await request(app).post("/users").send(validBody());

      expect(response.status).toBe(201);
    });
  });

  describe("e-mail duplicado", () => {
    it("responde 409 ao repetir o e-mail", async () => {
      await post(validBody());

      const response = await post(validBody({ name: "Outra Pessoa" }));

      expect(response.status).toBe(409);
      expect(response.body).toEqual({ message: "Já existe um usuário com esse e-mail" });
      await expect(prisma.user.count()).resolves.toBe(1);
    });

    it("responde 409 mesmo quando o e-mail muda só nas maiúsculas", async () => {
      await post(validBody());

      const response = await post(validBody({ email: "MARIA@EXEMPLO.COM" }));

      expect(response.status).toBe(409);
    });

    it("responde 409 quando o e-mail já existe no banco com maiúsculas", async () => {
      await createUser({ email: "Maria@Exemplo.com" });

      const response = await post(validBody({ email: "maria@exemplo.com" }));

      expect(response.status).toBe(409);
    });

    it("não trata _ do e-mail como curinga na verificação de duplicidade", async () => {
      await createUser({ email: "usuario1@exemplo.com" });

      // "_" casaria com o "1" se não fosse escapado, e a conta seria barrada por engano.
      const response = await post(validBody({ email: "usuario_@exemplo.com" }));

      expect(response.status).toBe(201);
    });
  });

  describe("validação de name", () => {
    it("responde 400 quando o name não é enviado", async () => {
      const response = await post({ email: "maria@exemplo.com", password: PASSWORD });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe("Dados inválidos");
      expect(errorFields(response.body)).toEqual(["name"]);
    });

    it("responde 400 quando o name não é um texto", async () => {
      const response = await post(validBody({ name: 123 }));

      expect(response.status).toBe(400);
      expect(errorFields(response.body)).toEqual(["name"]);
    });

    it.each(["", "   "])("responde 400 quando o name é vazio (%j)", async (name) => {
      const response = await post(validBody({ name }));

      expect(response.status).toBe(400);
      expect(errorFields(response.body)).toEqual(["name"]);
    });

    it("responde 400 quando o name tem caractere nulo, que o PostgreSQL recusa", async () => {
      const response = await post(validBody({ name: "Maria\u0000Silva" }));

      expect(response.status).toBe(400);
      expect(errorFields(response.body)).toEqual(["name"]);
    });
  });

  describe("validação de email", () => {
    it("responde 400 quando o email não é enviado", async () => {
      const response = await post({ name: "Maria", password: PASSWORD });

      expect(response.status).toBe(400);
      expect(errorFields(response.body)).toEqual(["email"]);
    });

    it("responde 400 quando o email não é um texto", async () => {
      const response = await post(validBody({ email: 42 }));

      expect(response.status).toBe(400);
      expect(errorFields(response.body)).toEqual(["email"]);
    });

    it.each(["abc", "maria@", "@exemplo.com", "maria exemplo.com", "maria@@exemplo.com"])(
      "responde 400 quando o email tem formato inválido (%j)",
      async (email) => {
        const response = await post(validBody({ email }));

        expect(response.status).toBe(400);
        expect(errorFields(response.body)).toEqual(["email"]);
      },
    );

    it("responde 400 quando o email passa de 254 caracteres", async () => {
      const email = `${"a".repeat(250)}@exemplo.com`;

      const response = await post(validBody({ email }));

      expect(response.status).toBe(400);
      expect(errorFields(response.body)).toEqual(["email"]);
    });
  });

  describe("validação de password", () => {
    it("responde 400 quando a password não é enviada", async () => {
      const response = await post({ name: "Maria", email: "maria@exemplo.com" });

      expect(response.status).toBe(400);
      expect(errorFields(response.body)).toEqual(["password"]);
    });

    it("responde 400 quando a password não é um texto", async () => {
      const response = await post(validBody({ password: 12345678 }));

      expect(response.status).toBe(400);
      expect(errorFields(response.body)).toEqual(["password"]);
    });

    it("responde 400 quando a password tem menos de 8 caracteres", async () => {
      const response = await post(validBody({ password: "1234567" }));

      expect(response.status).toBe(400);
      expect(errorFields(response.body)).toEqual(["password"]);
    });

    it("aceita a password com exatamente 8 caracteres", async () => {
      const response = await post(validBody({ password: "12345678" }));

      expect(response.status).toBe(201);
    });

    it("responde 400, em vez de truncar, quando a password passa de 72 bytes", async () => {
      const response = await post(validBody({ password: "a".repeat(MAX_PASSWORD_BYTES + 1) }));

      expect(response.status).toBe(400);
      expect(errorFields(response.body)).toEqual(["password"]);
      await expect(prisma.user.count()).resolves.toBe(0);
    });

    it("aceita a password com exatamente 72 bytes", async () => {
      const response = await post(validBody({ password: "a".repeat(MAX_PASSWORD_BYTES) }));

      expect(response.status).toBe(201);
    });

    it("conta o limite em bytes, não em caracteres", async () => {
      // 37 caracteres, mas 74 bytes em UTF-8.
      const password = "é".repeat(37);
      expect(password.length).toBeLessThanOrEqual(MAX_PASSWORD_BYTES);

      const response = await post(validBody({ password }));

      expect(response.status).toBe(400);
      expect(errorFields(response.body)).toEqual(["password"]);
    });
  });

  describe("corpo da requisição", () => {
    it("responde 400 listando todos os campos quando o corpo está vazio", async () => {
      const response = await post({});

      expect(response.status).toBe(400);
      expect(response.body.message).toBe("Dados inválidos");
      expect(errorFields(response.body)).toEqual(["email", "name", "password"]);
    });

    it("responde 400 quando não há corpo", async () => {
      const response = await request(app).post("/users");

      expect(response.status).toBe(400);
      expect(errorFields(response.body)).toEqual(["email", "name", "password"]);
    });

    it("responde 400 quando o JSON é inválido", async () => {
      const response = await request(app)
        .post("/users")
        .set("Content-Type", "application/json")
        .send("{ isso nao e json");

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ message: "JSON inválido no corpo da requisição" });
    });

    it("não cria nenhum usuário quando a validação falha", async () => {
      await post(validBody({ email: "invalido" }));

      await expect(prisma.user.count()).resolves.toBe(0);
    });
  });
});
