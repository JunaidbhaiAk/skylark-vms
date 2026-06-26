import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { createHash } from "crypto";
import { prisma } from "../lib/prisma";
import { signAccessToken, signRefreshToken, verifyToken } from "../lib/jwt";

const auth = new Hono();

const credentialsSchema = z.object({
  username: z.string().min(3).max(50),
  password: z.string().min(8),
});

auth.post("/signup", zValidator("json", credentialsSchema), async (c) => {
  const { username, password } = c.req.valid("json");

  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) return c.json({ error: "Username taken" }, 409);

  const passwordHash = await Bun.password.hash(password, "bcrypt");
  const user = await prisma.user.create({
    data: { username, passwordHash },
    select: { id: true, username: true, createdAt: true },
  });

  const [accessToken, refreshToken] = await Promise.all([
    signAccessToken(user.id),
    signRefreshToken(user.id),
  ]);

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: createHash("sha256").update(refreshToken).digest("hex"),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  return c.json({ user, accessToken, refreshToken }, 201);
});

auth.post("/login", zValidator("json", credentialsSchema), async (c) => {
  const { username, password } = c.req.valid("json");

  const user = await prisma.user.findUnique({ where: { username } });
  if (!user) return c.json({ error: "Invalid credentials" }, 401);

  const valid = await Bun.password.verify(password, user.passwordHash, "bcrypt");
  if (!valid) return c.json({ error: "Invalid credentials" }, 401);

  const [accessToken, refreshToken] = await Promise.all([
    signAccessToken(user.id),
    signRefreshToken(user.id),
  ]);

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: createHash("sha256").update(refreshToken).digest("hex"),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  return c.json({
    user: { id: user.id, username: user.username },
    accessToken,
    refreshToken,
  });
});

auth.post("/refresh", async (c) => {
  const body = await c.req.json().catch(() => null);
  const refreshToken = body?.refreshToken;
  if (!refreshToken) return c.json({ error: "Missing refreshToken" }, 400);

  let sub: string;
  try {
    const payload = await verifyToken(refreshToken);
    sub = payload.sub as string;
  } catch {
    return c.json({ error: "Invalid token" }, 401);
  }

  const tokenHash = createHash("sha256").update(refreshToken).digest("hex");
  const stored = await prisma.refreshToken.findFirst({
    where: { userId: sub, tokenHash, expiresAt: { gt: new Date() } },
  });
  if (!stored) return c.json({ error: "Token revoked" }, 401);

  // Rotate: delete old, issue new
  await prisma.refreshToken.delete({ where: { id: stored.id } });

  const [newAccess, newRefresh] = await Promise.all([
    signAccessToken(sub),
    signRefreshToken(sub),
  ]);

  await prisma.refreshToken.create({
    data: {
      userId: sub,
      tokenHash: createHash("sha256").update(newRefresh).digest("hex"),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  return c.json({ accessToken: newAccess, refreshToken: newRefresh });
});

export default auth;
