import type { ErrorHandler } from "hono";

export const errorHandler: ErrorHandler = (err, c) => {
  console.error("[error]", err.message);
  return c.json({ error: "Internal server error" }, 500);
};
