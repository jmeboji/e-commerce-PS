import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";
import { SQSClient, GetQueueAttributesCommand, PurgeQueueCommand } from "@aws-sdk/client-sqs";
import { env } from "../config/env.js";
import { prisma } from "../db/prisma.js";
import { processOrderCreated } from "../services/inventory.service.js";
import { pollOnce } from "./order-cancelled.consumer.js";

const snsClient = new SNSClient({
  region: "us-east-1",
  endpoint: "http://localhost:4566",
  credentials: { accessKeyId: "test", secretAccessKey: "test" },
});

const sqsClient = new SQSClient({
  region: "us-east-1",
  endpoint: "http://localhost:4566",
  credentials: { accessKeyId: "test", secretAccessKey: "test" },
});

// These queues are shared with local development, where they can hold real
// messages (e.g. orders waiting for a worker). Purging is only allowed where
// nothing real can be on them: CI sets ALLOW_QUEUE_PURGE=1. Anywhere else the
// test refuses to run rather than delete someone's messages.
async function clearQueueForTest(sqs: SQSClient, queueUrl: string): Promise<void> {
  if (process.env.ALLOW_QUEUE_PURGE === "1") {
    await sqs.send(new PurgeQueueCommand({ QueueUrl: queueUrl }));
    return;
  }
  const { Attributes } = await sqs.send(
    new GetQueueAttributesCommand({
      QueueUrl: queueUrl,
      AttributeNames: ["ApproximateNumberOfMessages", "ApproximateNumberOfMessagesNotVisible"],
    }),
  );
  const depth =
    Number(Attributes?.ApproximateNumberOfMessages ?? 0) + Number(Attributes?.ApproximateNumberOfMessagesNotVisible ?? 0);
  if (depth > 0) {
    throw new Error(
      `${queueUrl} has ${depth} message(s); not running so they aren't lost. ` +
        "Set ALLOW_QUEUE_PURGE=1 to clear it, only where nothing real is on it (e.g. CI).",
    );
  }
}

// The topic orders publishes cancellations to. Publishing directly is
// enough here: orders' own tests prove it sends this event; this proves
// SNS -> inventory's queue -> poller -> stock returned.
const TOPIC_ARN = "arn:aws:sns:us-east-1:000000000000:local-orders-order-cancelled-topic";

const publish = (event: object) =>
  snsClient.send(new PublishCommand({ TopicArn: TOPIC_ARN, Message: JSON.stringify(event) }));

// Polls until the order has been handled (SNS fan-out isn't instant).
async function pollUntilHandled(orderId: string): Promise<string[]> {
  const handled: string[] = [];
  for (let i = 0; i < 5 && !handled.includes(orderId); i++) {
    handled.push(...(await pollOnce()));
  }
  return handled;
}

describe("order-cancelled consumer (integration, real LocalStack SNS/SQS)", () => {
  const productId = randomUUID();
  const orderId = randomUUID();

  afterAll(async () => {
    await prisma.inventory.deleteMany({ where: { productId } });
    await prisma.stockReservation.deleteMany({ where: { orderId } });
    await prisma.$disconnect();
  });

  it("returns a cancelled order's stock once, even when the event arrives twice", async () => {
    await clearQueueForTest(sqsClient, env.ORDER_CANCELLED_QUEUE_URL);
    await prisma.inventory.create({ data: { productId, stock: 5 } });
    await processOrderCreated({ orderId, userId: "guest-x", total: "6.00", items: [{ productId, quantity: 3, price: "2.00" }] });
    expect((await prisma.inventory.findUniqueOrThrow({ where: { productId } })).stock).toBe(2);

    const event = { orderId, items: [{ productId, quantity: 3 }] };
    await publish(event);
    expect(await pollUntilHandled(orderId)).toContain(orderId);
    expect((await prisma.inventory.findUniqueOrThrow({ where: { productId } })).stock).toBe(5);

    // A duplicate delivery is handled (deleted from the queue) but returns nothing more.
    await publish(event);
    expect(await pollUntilHandled(orderId)).toContain(orderId);
    expect((await prisma.inventory.findUniqueOrThrow({ where: { productId } })).stock).toBe(5);
    expect((await prisma.stockReservation.findUniqueOrThrow({ where: { orderId } })).status).toBe("RELEASED");
  });
});
