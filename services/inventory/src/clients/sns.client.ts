import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";
import { env } from "../config/env.js";
import type { StockResultEvent } from "../schemas/inventory.schema.js";

// Credentials are dummy values by convention — LocalStack ignores them entirely.
const snsClient = new SNSClient({
  region: env.AWS_REGION,
  endpoint: env.AWS_ENDPOINT_URL,
  credentials: {
    accessKeyId: "test",
    secretAccessKey: "test",
  },
});

// Unlike orders' best-effort publish, this throws on failure: the consumer
// then leaves the OrderCreated message for redelivery, and the stored
// outcome is announced again.
export async function publishStockResult(event: StockResultEvent): Promise<void> {
  await snsClient.send(
    new PublishCommand({
      TopicArn: env.STOCK_RESULT_TOPIC_ARN,
      Message: JSON.stringify(event),
    }),
  );
}

export function shutdownSnsClient(): void {
  snsClient.destroy();
}
