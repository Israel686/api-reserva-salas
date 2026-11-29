import type { Request, Response } from "express";
import { createUserSchema } from "../schemas/user.schema.js";
import { userService } from "../services/user.service.js";

export const userController = {
  async create(req: Request, res: Response) {
    const data = createUserSchema.parse(req.body ?? {});
    const user = await userService.create(data);
    res.status(201).json(user);
  },
};