import { env } from "./config/env.js";
import { prisma } from "./db/prisma.js";
import { shutdownSnsClient } from "./clients/sns.client.js";
import { shutdownSqsClient } from "./clients/sqs.client.js";
import { startOrderPlacedConsumer } from "./consumers/order-placed.consumer.js";
import { startOrderCancelledConsumer } from "./consumers/order-cancelled.consumer.js";
import { startProductChangedConsumer } from "./consumers/product-changed.consumer.js";

const controller = new AbortController();

process.on("SIGINT", () => {
  console.log("[inventory-worker] received SIGINT, shutting down...");
  controller.abort();
});

process.on("SIGTERM", () => {
  console.log("[inventory-worker] received SIGTERM, shutting down...");
  controller.abort();
});

// All three queues, side by side; every loop stops on the same signal.
Promise.all([
  startOrderPlacedConsumer(controller.signal),
  startProductChangedConsumer(controller.signal),
  startOrderCancelledConsumer(controller.signal),
])
  .then(async () => {
    // Without these, the SQS client's HTTP keep-alive pool and Prisma's DB
    // connection pool both stay open, and the process never exits on its
    // own — the loop stopping isn't enough by itself.
    shutdownSqsClient();
    shutdownSnsClient();
    await prisma.$disconnect();
    console.log("[inventory-worker] shutdown complete");
  })
  .catch((err) => {
    console.error("[inventory-worker] crashed:", err);
    process.exit(1);
  });

console.log(`[inventory-worker] started (env: ${env.NODE_ENV})`);
