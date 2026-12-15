import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SNSClient, PublishCommand, SubscribeCommand, UnsubscribeCommand } from "@aws-sdk/client-sns";
import {
  SQSClient,
  CreateQueueCommand,
  DeleteQueueCommand,
  GetQueueAttributesCommand,
  ReceiveMessageCommand,
} from "@aws-sdk/client-sqs";
import { prisma } from "../db/prisma.js";
import { env } from "../config/env.js";
import { pollOnce } from "./order-placed.consumer.js";
import type { OrderCreatedEvent, StockResultEvent } from "../schemas/inventory.schema.js";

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

// Same topic ARN orders publishes to — bypassing orders entirely and
// publishing directly is sufficient here, since orders.service.integration.test.ts
// already proves the orders -> SNS -> SQS leg independently. This test's job
// is proving the other half: SQS -> inventory's poller -> DB -> stock result.
const ORDER_TOPIC_ARN = "arn:aws:sns:us-east-1:000000000000:local-orders-order-placed-topic";

const publishOrderCreated = (event: OrderCreatedEvent) =>
  snsClient.send(new PublishCommand({ TopicArn: ORDER_TOPIC_ARN, Message: JSON.stringify(event) }));

// A throwaway queue subscribed to the stock-result topic, so the test can
// read what inventory announced.
let resultQueueUrl: string;
let subscriptionArn: string | undefined;

async function nextResult(orderId: string): Promise<StockResultEvent> {
  for (let i = 0; i < 10; i++) {
    const received = await sqsClient.send(
      new ReceiveMessageCommand({ QueueUrl: resultQueueUrl, WaitTimeSeconds: 1, MaxNumberOfMessages: 10 }),
    );
    for (const message of received.Messages ?? []) {
      const event = JSON.parse(message.Body!) as StockResultEvent;
      if (event.orderId === orderId) return event;
    }
  }
  throw new Error(`No stock result announced for order ${orderId}`);
}

async function queueDepth() {
  const { Attributes } = await sqsClient.send(
    new GetQueueAttributesCommand({ QueueUrl: env.INVENTORY_QUEUE_URL, AttributeNames: ["ApproximateNumberOfMessages"] }),
  );
  return Number(Attributes?.ApproximateNumberOfMessages ?? 0);
}

describe("order-placed consumer (integration, real LocalStack SNS/SQS)", () => {
  const productIds: string[] = [];
  const orderIds: string[] = [];

  beforeAll(async () => {
    // pollOnce() processes whatever is on the queue. Real pending orders
    // there would be consumed (and stock decremented) by this test, so
    // refuse to run rather than purge them.
    const depth = await queueDepth();
    if (depth > 0) {
      throw new Error(`${env.INVENTORY_QUEUE_URL} has ${depth} message(s); not running so they aren't consumed`);
    }

    const queue = await sqsClient.send(new CreateQueueCommand({ QueueName: `test-stock-results-${randomUUID()}` }));
    resultQueueUrl = queue.QueueUrl!;
    const { Attributes } = await sqsClient.send(
      new GetQueueAttributesCommand({ QueueUrl: resultQueueUrl, AttributeNames: ["QueueArn"] }),
    );
    const subscription = await snsClient.send(
      new SubscribeCommand({
        TopicArn: env.STOCK_RESULT_TOPIC_ARN,
        Protocol: "sqs",
        Endpoint: Attributes!.QueueArn,
        Attributes: { RawMessageDelivery: "true" },
      }),
    );
    subscriptionArn = subscription.SubscriptionArn;
  });

  afterAll(async () => {
    if (subscriptionArn) await snsClient.send(new UnsubscribeCommand({ SubscriptionArn: subscriptionArn }));
    if (resultQueueUrl) await sqsClient.send(new DeleteQueueCommand({ QueueUrl: resultQueueUrl }));
    await prisma.inventory.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.stockReservation.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.$disconnect();
  });

  it("reserves a real published order, announces reserved, and deletes the message", async () => {
    const productId = randomUUID();
    productIds.push(productId);
    await prisma.inventory.create({ data: { productId, stock: 10 } });
    const event: OrderCreatedEvent = {
      orderId: randomUUID(),
      userId: randomUUID(),
      total: "20.00",
      items: [{ productId, quantity: 4, price: "5.00" }],
    };
    orderIds.push(event.orderId);

    await publishOrderCreated(event);
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(await pollOnce()).toHaveLength(1);
    expect((await prisma.inventory.findUnique({ where: { productId } }))?.stock).toBe(6);
    expect(await nextResult(event.orderId)).toEqual({ eventType: "reserved", orderId: event.orderId });
    expect(await queueDepth()).toBe(0);
  }, 30000);

  it("rejects an order it can't cover, announces rejected with the shortage, and deletes the message (no DLQ)", async () => {
    const productId = randomUUID();
    productIds.push(productId);
    await prisma.inventory.create({ data: { productId, stock: 1 } });
    const event: OrderCreatedEvent = {
      orderId: randomUUID(),
      userId: randomUUID(),
      total: "10.00",
      items: [{ productId, quantity: 2, price: "5.00" }],
    };
    orderIds.push(event.orderId);

    await publishOrderCreated(event);
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(await pollOnce()).toHaveLength(1);
    expect((await prisma.inventory.findUnique({ where: { productId } }))?.stock).toBe(1);
    expect(await nextResult(event.orderId)).toEqual({
      eventType: "rejected",
      orderId: event.orderId,
      shortages: [{ productId, requested: 2, available: 1 }],
    });
    expect(await queueDepth()).toBe(0);
  }, 30000);
});
