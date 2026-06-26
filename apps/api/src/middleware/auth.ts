import { createMiddleware } from "hono/factory";
import { verifyToken } from "../lib/jwt";

declare module "hono" {
  interface ContextVariableMap {
    userId: string;
  }
}

export const authenticate = createMiddleware(async (c, next) => {
  const header = c.req.header("Authorization");
  if (!header?.startsWith("Bearer ")) {
    return c.json({ error: "Unauthorized" }, 401);
  }
  try {
    const payload = await verifyToken(header.slice(7));
    c.set("userId", payload.sub as string);
    await next();
  } catch {
    return c.json({ error: "Invalid token" }, 401);
  }
});
