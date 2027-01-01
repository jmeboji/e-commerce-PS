import express from "express";
import { env } from "./config/env.js";
import { authenticate, type ApiTokens } from "./middleware/auth.js";
import { notificationsRouter } from "./routes/notifications.routes.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";

// Tests pass their own tokens (src/test-callers.ts); the service uses API_TOKENS.
export function createApp({ apiTokens = env.API_TOKENS }: { apiTokens?: ApiTokens } = {}) {
  const app = express();

  app.use(express.json());

  app.get("/health", (req, res) => res.json({ status: "ok" }));
  // Everything after /health needs a caller token.
  app.use(authenticate(apiTokens));
  app.use("/notifications", notificationsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
