import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";
import { SQSClient, GetQueueAttributesCommand, PurgeQueueCommand } from "@aws-sdk/client-sqs";
import { env } from "../config/env.js";
import { prisma } from "../db/prisma.js";
import { pollOnce } from "./stock-result.consumer.js";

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


// The topic inventory publishes to. Publishing directly is enough here:
// inventory's own integration test proves inventory -> topic; this proves
// topic -> orders' queue -> poller -> order status.
const TOPIC_ARN = "arn:aws:sns:us-east-1:000000000000:local-inventory-stock-result-topic";

describe("stock-result consumer (integration, real LocalStack SNS/SQS)", () => {
  const ids: string[] = [];

  afterAll(async () => {
    await prisma.order.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it("confirms one order and rejects another from real published results", async () => {
    // Earlier tests (and local use) can leave other messages here, and
    // pollOnce() would count them as this test's.
    await clearQueueForTest(sqsClient, env.STOCK_RESULT_QUEUE_URL);
    const [confirmed, rejected] = await Promise.all(
      [0, 1].map(() => prisma.order.create({ data: { userId: `guest-${randomUUID()}`, total: "5.00" } })),
    );
    ids.push(confirmed.id, rejected.id);
    const shortages = [{ productId: randomUUID(), requested: 2, available: 0 }];

    await snsClient.send(
      new PublishCommand({ TopicArn: TOPIC_ARN, Message: JSON.stringify({ eventType: "reserved", orderId: confirmed.id }) }),
    );
    await snsClient.send(
      new PublishCommand({
        TopicArn: TOPIC_ARN,
        Message: JSON.stringify({ eventType: "rejected", orderId: rejected.id, shortages }),
      }),
    );

    let processed = 0;
    for (let i = 0; i < 5 && processed < 2; i++) processed += (await pollOnce()).length;

    expect((await prisma.order.findUniqueOrThrow({ where: { id: confirmed.id } })).status).toBe("CONFIRMED");
    const r = await prisma.order.findUniqueOrThrow({ where: { id: rejected.id } });
    expect(r.status).toBe("REJECTED");
    expect(r.shortages).toEqual(shortages);
  }, 60_000);
});
