// Moves orders out of PENDING as inventory answers them (ECOM-32).
import { ReceiveMessageCommand, DeleteMessageCommand, type Message } from "@aws-sdk/client-sqs";
import { sqsClient } from "../clients/sqs.client.js";
import { env } from "../config/env.js";
import { stockResultEventSchema } from "../schemas/order.schema.js";
import { applyStockResult } from "../services/orders.service.js";

async function handleMessage(message: Message): Promise<boolean> {
  if (!message.MessageId || !message.ReceiptHandle || !message.Body) {
    console.error("Skipping malformed SQS message (missing id/receipt/body):", message);
    return false;
  }

  try {
    const event = stockResultEventSchema.parse(JSON.parse(message.Body));
    const found = await applyStockResult(event);
    if (!found) {
      // Retrying can't make an unknown order appear; drop it rather than
      // send it round to the DLQ.
      console.warn(`[orders-worker] stock result for unknown order ${event.orderId}; dropping`);
    }

    await sqsClient.send(
      new DeleteMessageCommand({ QueueUrl: env.STOCK_RESULT_QUEUE_URL, ReceiptHandle: message.ReceiptHandle }),
    );
    return true;
  } catch (err) {
    // Don't delete on failure — leave it for SQS to redeliver after the
    // visibility timeout, up to the queue's maxReceiveCount, then DLQ.
    console.error(`Failed to process message ${message.MessageId}:`, err);
    return false;
  }
}

// One receive-and-process cycle, exported so a test can drive it directly.
// Returns the SQS MessageIds that were processed and deleted.
export async function pollOnce(signal?: AbortSignal): Promise<string[]> {
  const result = await sqsClient.send(
    new ReceiveMessageCommand({ QueueUrl: env.STOCK_RESULT_QUEUE_URL, WaitTimeSeconds: 20, MaxNumberOfMessages: 10 }),
    { abortSignal: signal },
  );

  const processed: string[] = [];
  for (const message of result.Messages ?? []) {
    if ((await handleMessage(message)) && message.MessageId) processed.push(message.MessageId);
  }
  return processed;
}

export async function startStockResultConsumer(signal?: AbortSignal): Promise<void> {
  console.log(`[orders-worker] polling ${env.STOCK_RESULT_QUEUE_URL}`);

  while (!signal?.aborted) {
    try {
      await pollOnce(signal);
    } catch (err) {
      if (signal?.aborted) break;
      console.error("[orders-worker] poll cycle failed, retrying:", err);
    }
  }

  console.log("[orders-worker] stopped");
}
