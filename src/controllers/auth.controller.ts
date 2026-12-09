import type { Request, Response } from "express";
import { loginSchema } from "../schemas/auth.schema.js";
import { authService } from "../services/auth.service.js";

export const authController = {
  async login(req: Request, res: Response) {
    const data = loginSchema.parse(req.body ?? {});
    const result = await authService.login(data);
    res.status(200).json(result);
  },

  async me(req: Request, res: Response) {
    const user = await authService.me(req.auth!.sub);
    res.status(200).json(user);
  },
};
