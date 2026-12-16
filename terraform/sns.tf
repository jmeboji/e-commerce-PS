resource "aws_sns_topic" "order_placed" {
  name = "local-orders-order-placed-topic"
}

resource "aws_sns_topic_subscription" "inventory" {
  topic_arn = aws_sns_topic.order_placed.arn
  protocol  = "sqs"
  endpoint  = aws_sqs_queue.inventory_queue.arn

  raw_message_delivery = true
}

resource "aws_sns_topic_subscription" "email" {
  topic_arn = aws_sns_topic.order_placed.arn
  protocol  = "sqs"
  endpoint  = aws_sqs_queue.email_queue.arn

  raw_message_delivery = true
}

resource "aws_sns_topic" "product_changed" {
  name = "local-products-product-changed-topic"
}

resource "aws_sns_topic_subscription" "recommendations" {
  topic_arn = aws_sns_topic.product_changed.arn
  protocol  = "sqs"
  endpoint  = aws_sqs_queue.recommendations_queue.arn

  raw_message_delivery = true
}

resource "aws_sns_topic_subscription" "inventory_product_changed" {
  topic_arn = aws_sns_topic.product_changed.arn
  protocol  = "sqs"
  endpoint  = aws_sqs_queue.inventory_product_changed_queue.arn

  raw_message_delivery = true
}

# Inventory's answer to each OrderCreated (ECOM-31): "reserved" or
# "rejected" with the shortages. orders subscribes (ECOM-32).
resource "aws_sns_topic" "stock_result" {
  name = "local-inventory-stock-result-topic"
}
