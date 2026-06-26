import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { authenticate } from "../middleware/auth";
import { prisma } from "../lib/prisma";

const users = new Hono();
users.use("*", authenticate);

const updateSchema = z.object({
  username: z.string().min(3).max(50).optional(),
  password: z.string().min(8).optional(),
}).refine((d) => d.username || d.password, { message: "Provide username or password" });

users.get("/me", async (c) => {
  const user = await prisma.user.findUnique({
    where: { id: c.get("userId") },
    select: { id: true, username: true, createdAt: true },
  });
  if (!user) return c.json({ error: "Not found" }, 404);
  return c.json(user);
});

users.put("/me", zValidator("json", updateSchema), async (c) => {
  const { username, password } = c.req.valid("json");

  if (username) {
    const taken = await prisma.user.findFirst({
      where: { username, NOT: { id: c.get("userId") } },
    });
    if (taken) return c.json({ error: "Username taken" }, 409);
  }

  const data: Record<string, string> = {};
  if (username) data.username = username;
  if (password) data.passwordHash = await Bun.password.hash(password, "bcrypt");

  const updated = await prisma.user.update({
    where: { id: c.get("userId") },
    data,
    select: { id: true, username: true, createdAt: true },
  });
  return c.json(updated);
});

users.delete("/me", async (c) => {
  await prisma.user.delete({ where: { id: c.get("userId") } });
  return c.body(null, 204);
});

export default users;
