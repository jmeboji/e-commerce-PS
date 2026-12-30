import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4003),
  // This machine only by default (ECOM-38): reachable from other devices on
  // the network only if HOST is set to something else, e.g. 0.0.0.0.
  HOST: z.string().min(1).default("127.0.0.1"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  PRODUCTS_SERVICE_URL: z.string().url().default("http://localhost:4002"),
});

export const env = envSchema.parse(process.env);
