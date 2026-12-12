import { SQSClient } from "@aws-sdk/client-sqs";
import { env } from "../config/env.js";

// One client for both consumers.
export const sqsClient = new SQSClient({
  region: env.AWS_REGION,
  endpoint: env.AWS_ENDPOINT_URL,
  credentials: {
    accessKeyId: "test",
    secretAccessKey: "test",
  },
});

// AWS SDK v3 clients keep an HTTP keep-alive connection pool open until
// explicitly destroyed — without this, the Node process never exits on its
// own after a graceful shutdown (tsx/a process supervisor ends up having to
// force-kill it instead).
export function shutdownSqsClient(): void {
  sqsClient.destroy();
}
