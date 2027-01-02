# 11. Redrive the data-ingestion dead-letter queue

Alarm: `festgrid-prod-data-ingestion-dlq-not-empty` (ops alert topic). A message in `festgrid-data-ingestion-queue-dlq-prod` is one extracted event that the Ingestor failed to save three times.

## The deadline

**A message is deleted 1 day (86 400 s) after it was first put on `festgrid-data-ingestion-queue-prod`, not 1 day after the alarm.** Deleted messages cannot be recovered; the event then comes back only through a later scrape or a moderator re-extract.

- The dead-letter queue retention is 1 day (`DataIngestionQueueDlq` in `apps/infrastructure/lib/festgrid-backend-stack.ts`). It is short on purpose: a message can carry a registration phone number.
- A message reaches the dead-letter queue about 15 to 20 minutes after its first enqueue (three receives, 300 s apart). So there are at most about 23 hours left when the alarm fires.
- The main queue keeps a message for 4 days. A message that waited there more than 1 day (the Ingestor was down) is deleted as soon as it moves to the dead-letter queue.

The alarm notifies only when it changes to ALARM. While it stays in ALARM, new failures send nothing.

## 1. See the messages

The bodies are post data and may hold phone numbers. Do not copy them into the repository, an issue or a chat that others read.

```bash
REGION=us-east-1
DLQ_URL=$(aws sqs get-queue-url --region $REGION --queue-name festgrid-data-ingestion-queue-dlq-prod --query QueueUrl --output text)
QUEUE_URL=$(aws sqs get-queue-url --region $REGION --queue-name festgrid-data-ingestion-queue-prod --query QueueUrl --output text)

aws sqs get-queue-attributes --region $REGION --queue-url $DLQ_URL \
  --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible

# Up to 10 messages; --visibility-timeout 0 leaves them visible, so a move task still takes them.
aws sqs receive-message --region $REGION --queue-url $DLQ_URL \
  --max-number-of-messages 10 --visibility-timeout 0 --attribute-names All
```

`SentTimestamp` (milliseconds) is the first enqueue: the message is deleted 86 400 seconds after it. `body` holds `postId` and `extractionOrdinal`.

## 2. Fix the cause first

Read the Ingestor Lambda's log (`IngestorLambda`) for `pollAndDrainQueue: failed to process message`. Moving the messages back before the cause is fixed only fails them again. If the cause is the remote port function (`RemotePortError`), set the repository variable `PORTS_MODE` back to `compare` and redeploy.

If the fix cannot land before the deadline, move the messages back anyway (step 3). A moved message counts as new, so the main queue keeps it for 4 days again. If it fails again it returns to the dead-letter queue, where the 1 day counts from the move.

## 3. Move them back

```bash
DLQ_ARN=$(aws sqs get-queue-attributes --region $REGION --queue-url $DLQ_URL --attribute-names QueueArn --query Attributes.QueueArn --output text)
QUEUE_ARN=$(aws sqs get-queue-attributes --region $REGION --queue-url $QUEUE_URL --attribute-names QueueArn --query Attributes.QueueArn --output text)

aws sqs start-message-move-task --region $REGION --source-arn $DLQ_ARN --destination-arn $QUEUE_ARN
aws sqs list-message-move-tasks --region $REGION --source-arn $DLQ_ARN
```

Running an event twice is safe: the Ingestor skips a `(postId, extractionOrdinal)` it has already saved.

## 4. Check the result

1. The move task shows `COMPLETED`.
2. The Ingestor drains the main queue every 5 minutes. Wait at least 20 minutes, long enough for a message to fail three times again.
3. `ApproximateNumberOfMessages` is 0 on both queues and the alarm is back to OK. An OK alarm alone proves nothing: it also turns OK when messages expire.
4. The Ingestor log shows the events saved, or `Skipped duplicate ingestion`, and no new error.

Reference: [SQS dead-letter queue redrive](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-configure-dead-letter-queue-redrive.html).
