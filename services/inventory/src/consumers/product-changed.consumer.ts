// Keeps inventory's stock rows in step with the catalogue: a row per
// product, created and removed by products' ProductChanged events.
import { ReceiveMessageCommand, DeleteMessageCommand, type Message } from "@aws-sdk/client-sqs";
import { sqsClient } from "../clients/sqs.client.js";
import { env } from "../config/env.js";
import { productChangedEventSchema } from "../schemas/inventory.schema.js";
import { processProductChanged } from "../services/stock.service.js";

async function handleMessage(message: Message): Promise<boolean> {
  if (!message.MessageId || !message.ReceiptHandle || !message.Body) {
    console.error("Skipping malformed SQS message (missing id/receipt/body):", message);
    return false;
  }

  try {
    const event = productChangedEventSchema.parse(JSON.parse(message.Body));
    await processProductChanged(message.MessageId, event);

    await sqsClient.send(
      new DeleteMessageCommand({
        QueueUrl: env.PRODUCT_CHANGED_QUEUE_URL,
        ReceiptHandle: message.ReceiptHandle,
      }),
    );
    return true;
  } catch (err) {
    // Don't delete on failure — leave it for SQS to redeliver after the
    // visibility timeout, up to the queue's maxReceiveCount, then DLQ.
    console.error(`Failed to process message ${message.MessageId}:`, err);
    return false;
  }
}

// One receive-and-process cycle, exported separately so it can be driven
// directly (e.g. from a test) without needing the infinite loop below.
// Returns the SQS MessageIds that were successfully processed (and thus
// used as ProcessedMessage.messageId) — lets a test identify exactly which
// row it created instead of guessing from a shared table by timestamp.
export async function pollOnce(signal?: AbortSignal): Promise<string[]> {
  const result = await sqsClient.send(
    new ReceiveMessageCommand({
      QueueUrl: env.PRODUCT_CHANGED_QUEUE_URL,
      WaitTimeSeconds: 20,
      MaxNumberOfMessages: 10,
    }),
    { abortSignal: signal },
  );

  const processedMessageIds: string[] = [];
  for (const message of result.Messages ?? []) {
    const succeeded = await handleMessage(message);
    if (succeeded && message.MessageId) {
      processedMessageIds.push(message.MessageId);
    }
  }
  return processedMessageIds;
}

export async function startProductChangedConsumer(signal?: AbortSignal): Promise<void> {
  console.log(`[inventory-worker] polling product changes from ${env.PRODUCT_CHANGED_QUEUE_URL}`);

  while (!signal?.aborted) {
    try {
      await pollOnce(signal);
    } catch (err) {
      if (signal?.aborted) break;
      console.error("[inventory-worker] poll cycle failed, retrying:", err);
    }
  }

  console.log("[inventory-worker] product changes consumer stopped");
}
