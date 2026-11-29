import { AppError } from "../errors/app.error.js";
import { hashPassword } from "../lib/password.js";
import { userRepository } from "../repositories/user.repository.js";
import type { CreateUserInput } from "../schemas/user.schema.js";

export const userService = {
  async create({ name, email, password }: CreateUserInput) {
    const existing = await userRepository.findByEmail(email);
    if (existing) throw new AppError(409, "Já existe um usuário com esse e-mail");

    return userRepository.create({
      name,
      email,
      passwordHash: await hashPassword(password),
      role: "USER",
    });
  },
};