locals {
  max_receive_count = 3
}

resource "aws_sqs_queue" "inventory_dlq" {
  name = "local-inventory-order-placed-dlq"
}

resource "aws_sqs_queue" "email_dlq" {
  name = "local-email-order-placed-dlq"
}

resource "aws_sqs_queue" "inventory_queue" {
  name = "local-inventory-order-placed-queue"

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.inventory_dlq.arn
    maxReceiveCount     = local.max_receive_count
  })
}

resource "aws_sqs_queue" "email_queue" {
  name = "local-email-order-placed-queue"

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.email_dlq.arn
    maxReceiveCount     = local.max_receive_count
  })
}

resource "aws_sqs_queue" "recommendations_dlq" {
  name = "local-recommendations-product-changed-dlq"
}

resource "aws_sqs_queue" "recommendations_queue" {
  name = "local-recommendations-product-changed-queue"

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.recommendations_dlq.arn
    maxReceiveCount     = local.max_receive_count
  })
}

# Inventory owns stock (ECOM-30): it creates a stock row when a product is
# created and removes it when the product is deleted.
resource "aws_sqs_queue" "inventory_product_changed_dlq" {
  name = "local-inventory-product-changed-dlq"
}

resource "aws_sqs_queue" "inventory_product_changed_queue" {
  name = "local-inventory-product-changed-queue"

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.inventory_product_changed_dlq.arn
    maxReceiveCount     = local.max_receive_count
  })
}
