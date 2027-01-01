import "dotenv/config";
import { z } from "zod";
import { parseApiTokens } from "../middleware/auth.js";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4004),
  // This machine only by default (ECOM-38): reachable from other devices on
  // the network only if HOST is set to something else, e.g. 0.0.0.0.
  HOST: z.string().min(1).default("127.0.0.1"),
  // Which callers may use this service, and their tokens (ECOM-39):
  // "shop:<token>,admin:<token>". See src/middleware/auth.ts.
  API_TOKENS: z.string().min(1, "API_TOKENS is required"),
  // The token this service presents when it calls another service.
  SERVICE_TOKEN: z.string().min(16, "SERVICE_TOKEN is required"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  CART_SERVICE_URL: z.string().url().default("http://localhost:4003"),
  AWS_REGION: z.string().min(1).default("us-east-1"),
  AWS_ENDPOINT_URL: z.string().url().default("http://localhost:4566"),
  ORDER_CREATED_TOPIC_ARN: z.string().min(1, "ORDER_CREATED_TOPIC_ARN is required"),
  ORDER_CANCELLED_TOPIC_ARN: z.string().min(1, "ORDER_CANCELLED_TOPIC_ARN is required"),
  STOCK_RESULT_QUEUE_URL: z.string().min(1, "STOCK_RESULT_QUEUE_URL is required"),
});

const parsed = envSchema.parse(process.env);

export const env = {
  ...parsed,
  API_TOKENS: parseApiTokens(parsed.API_TOKENS, { production: parsed.NODE_ENV === "production" }),
};
