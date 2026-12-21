import os


def clear_queue_for_test(sqs_client, queue_url: str) -> None:
    """Empty a LocalStack queue before an integration test, but only where
    nothing real can be on it.

    The queues are shared with local development, where they can hold real
    messages. CI sets ALLOW_QUEUE_PURGE=1; anywhere else the test refuses to
    run rather than delete someone's messages.
    """
    if os.environ.get("ALLOW_QUEUE_PURGE") == "1":
        sqs_client.purge_queue(QueueUrl=queue_url)
        return
    attributes = sqs_client.get_queue_attributes(
        QueueUrl=queue_url,
        AttributeNames=["ApproximateNumberOfMessages", "ApproximateNumberOfMessagesNotVisible"],
    )["Attributes"]
    depth = int(attributes["ApproximateNumberOfMessages"]) + int(attributes["ApproximateNumberOfMessagesNotVisible"])
    if depth > 0:
        raise RuntimeError(
            f"{queue_url} has {depth} message(s); not running so they aren't lost. "
            "Set ALLOW_QUEUE_PURGE=1 to clear it, only where nothing real is on it (e.g. CI)."
        )
