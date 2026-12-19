import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";
import { prisma } from "../db/prisma.js";
import { pollOnce } from "./stock-result.consumer.js";

const snsClient = new SNSClient({
  region: "us-east-1",
  endpoint: "http://localhost:4566",
  credentials: { accessKeyId: "test", secretAccessKey: "test" },
});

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
