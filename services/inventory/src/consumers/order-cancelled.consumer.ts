// Returns a cancelled order's stock (ECOM-37).
import { ReceiveMessageCommand, DeleteMessageCommand, type Message } from "@aws-sdk/client-sqs";
import { sqsClient } from "../clients/sqs.client.js";
import { env } from "../config/env.js";
import { orderCancelledEventSchema } from "../schemas/inventory.schema.js";
import { releaseReservation } from "../services/inventory.service.js";

async function handleMessage(message: Message): Promise<string | null> {
  if (!message.MessageId || !message.ReceiptHandle || !message.Body) {
    console.error("Skipping malformed SQS message (missing id/receipt/body):", message);
    return null;
  }

  try {
    const event = orderCancelledEventSchema.parse(JSON.parse(message.Body));
    const outcome = await releaseReservation(event);
    if (outcome === "not-reserved") {
      // Nothing to return, and retrying won't change that.
      console.warn(`[inventory-worker] order ${event.orderId} was cancelled but had no stock reserved`);
    }

    await sqsClient.send(
      new DeleteMessageCommand({
        QueueUrl: env.ORDER_CANCELLED_QUEUE_URL,
        ReceiptHandle: message.ReceiptHandle,
      }),
    );
    return event.orderId;
  } catch (err) {
    // Don't delete on failure — leave it for SQS to redeliver after the
    // visibility timeout, up to the queue's maxReceiveCount, then DLQ.
    console.error(`Failed to process message ${message.MessageId}:`, err);
    return null;
  }
}

// One receive-and-process cycle, for tests. Returns the order ids handled.
export async function pollOnce(signal?: AbortSignal): Promise<string[]> {
  const result = await sqsClient.send(
    new ReceiveMessageCommand({
      QueueUrl: env.ORDER_CANCELLED_QUEUE_URL,
      WaitTimeSeconds: 20,
      MaxNumberOfMessages: 10,
    }),
    { abortSignal: signal },
  );

  const handled: string[] = [];
  for (const message of result.Messages ?? []) {
    const orderId = await handleMessage(message);
    if (orderId) handled.push(orderId);
  }
  return handled;
}

export async function startOrderCancelledConsumer(signal?: AbortSignal): Promise<void> {
  console.log(`[inventory-worker] polling cancellations from ${env.ORDER_CANCELLED_QUEUE_URL}`);

  while (!signal?.aborted) {
    try {
      await pollOnce(signal);
    } catch (err) {
      if (signal?.aborted) break;
      console.error("[inventory-worker] poll cycle failed, retrying:", err);
    }
  }

  console.log("[inventory-worker] cancellations consumer stopped");
}
