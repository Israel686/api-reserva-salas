import { AppError } from "../errors/app.error.js";
import { signToken } from "../lib/jwt.js";
import { verifyPassword } from "../lib/password.js";
import { userRepository } from "../repositories/user.repository.js";
import type { LoginInput } from "../schemas/auth.schema.js";

export const authService = {
  async login({ email, password }: LoginInput) {
    const user = await userRepository.findForLogin(email);

    // Mesma mensagem para e-mail inexistente e senha errada, para não revelar quais e-mails existem.
    const validPassword = user ? await verifyPassword(password, user.passwordHash) : false;
    if (!user || !validPassword) throw new AppError(401, "E-mail ou senha inválidos");

    const token = signToken({ sub: user.id, role: user.role });

    return {
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    };
  },

  async me(id: number) {
    const user = await userRepository.findById(id);
    if (!user) throw new AppError(401, "Usuário do token não existe mais");

    return user;
  },
};
