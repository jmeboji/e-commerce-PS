import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";
import { SQSClient, GetQueueAttributesCommand, PurgeQueueCommand } from "@aws-sdk/client-sqs";
import { env } from "../config/env.js";
import { prisma } from "../db/prisma.js";
import { pollOnce } from "./product-changed.consumer.js";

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


// The topic products publishes to. Publishing directly is enough here:
// products' own integration test proves products -> SNS; this proves
// SNS -> inventory's queue -> poller -> DB. The recommendations queue gets
// these too; a created-then-deleted product is a no-op there.
const TOPIC_ARN = "arn:aws:sns:us-east-1:000000000000:local-products-product-changed-topic";

const publish = (event: object) =>
  snsClient.send(new PublishCommand({ TopicArn: TOPIC_ARN, Message: JSON.stringify(event) }));

// Polls until the given number of messages has been processed (SNS fan-out
// isn't instant).
async function pollUntil(count: number): Promise<string[]> {
  const processed: string[] = [];
  for (let i = 0; i < 5 && processed.length < count; i++) {
    processed.push(...(await pollOnce()));
  }
  return processed;
}

describe("product-changed consumer (integration, real LocalStack SNS/SQS)", () => {
  const productId = randomUUID();
  const processed: string[] = [];

  afterEach(async () => {
    await prisma.inventory.deleteMany({ where: { productId } });
  });

  afterAll(async () => {
    await prisma.processedMessage.deleteMany({ where: { messageId: { in: processed } } });
    await prisma.$disconnect();
  });

  it("creates a stock row from a real created event, then removes it on deleted", async () => {
    // Earlier tests (and local use) can leave other messages here, and
    // pollOnce() would count them as this test's.
    await clearQueueForTest(sqsClient, env.PRODUCT_CHANGED_QUEUE_URL);
    await publish({ eventType: "created", productId, name: "Test", description: "Test", initialStock: 17 });
    processed.push(...(await pollUntil(1)));
    expect((await prisma.inventory.findUnique({ where: { productId } }))?.stock).toBe(17);

    await publish({ eventType: "deleted", productId });
    processed.push(...(await pollUntil(1)));
    expect(await prisma.inventory.findUnique({ where: { productId } })).toBeNull();
  }, 60_000);
});
