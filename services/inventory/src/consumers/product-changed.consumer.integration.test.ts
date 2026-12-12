import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";
import { prisma } from "../db/prisma.js";
import { pollOnce } from "./product-changed.consumer.js";

const snsClient = new SNSClient({
  region: "us-east-1",
  endpoint: "http://localhost:4566",
  credentials: { accessKeyId: "test", secretAccessKey: "test" },
});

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
    await publish({ eventType: "created", productId, name: "Test", description: "Test", initialStock: 17 });
    processed.push(...(await pollUntil(1)));
    expect((await prisma.inventory.findUnique({ where: { productId } }))?.stock).toBe(17);

    await publish({ eventType: "deleted", productId });
    processed.push(...(await pollUntil(1)));
    expect(await prisma.inventory.findUnique({ where: { productId } })).toBeNull();
  }, 60_000);
});
