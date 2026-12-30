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
# "rejected" with the shortages; orders subscribes.
resource "aws_sns_topic" "stock_result" {
  name = "local-inventory-stock-result-topic"
}

resource "aws_sns_topic_subscription" "orders_stock_result" {
  topic_arn = aws_sns_topic.stock_result.arn
  protocol  = "sqs"
  endpoint  = aws_sqs_queue.orders_stock_result_queue.arn

  raw_message_delivery = true
}

# A customer or admin cancelled a confirmed order (ECOM-37); inventory
# subscribes and returns the order's stock.
resource "aws_sns_topic" "order_cancelled" {
  name = "local-orders-order-cancelled-topic"
}

resource "aws_sns_topic_subscription" "inventory_order_cancelled" {
  topic_arn = aws_sns_topic.order_cancelled.arn
  protocol  = "sqs"
  endpoint  = aws_sqs_queue.inventory_order_cancelled_queue.arn

  raw_message_delivery = true
}
