import { env } from "./config/env.js";
import { prisma } from "./db/prisma.js";
import { shutdownSqsClient } from "./clients/sqs.client.js";
import { startStockResultConsumer } from "./consumers/stock-result.consumer.js";

const controller = new AbortController();

process.on("SIGINT", () => {
  console.log("[orders-worker] received SIGINT, shutting down...");
  controller.abort();
});

process.on("SIGTERM", () => {
  console.log("[orders-worker] received SIGTERM, shutting down...");
  controller.abort();
});

startStockResultConsumer(controller.signal)
  .then(async () => {
    // Without these, the SQS client's HTTP keep-alive pool and Prisma's DB
    // connection pool both stay open, and the process never exits on its
    // own — the loop stopping isn't enough by itself.
    shutdownSqsClient();
    await prisma.$disconnect();
    console.log("[orders-worker] shutdown complete");
  })
  .catch((err) => {
    console.error("[orders-worker] crashed:", err);
    process.exit(1);
  });

console.log(`[orders-worker] started (env: ${env.NODE_ENV})`);
