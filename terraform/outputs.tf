output "order_placed_topic_arn" {
  value = aws_sns_topic.order_placed.arn
}

output "inventory_queue_arn" {
  value = aws_sqs_queue.inventory_queue.arn
}

output "email_queue_arn" {
  value = aws_sqs_queue.email_queue.arn
}

output "product_changed_topic_arn" {
  value = aws_sns_topic.product_changed.arn
}

output "recommendations_queue_arn" {
  value = aws_sqs_queue.recommendations_queue.arn
}

output "recommendations_queue_url" {
  value = aws_sqs_queue.recommendations_queue.url
}

output "inventory_product_changed_queue_url" {
  value = aws_sqs_queue.inventory_product_changed_queue.url
}

output "stock_result_topic_arn" {
  value = aws_sns_topic.stock_result.arn
}

output "orders_stock_result_queue_url" {
  value = aws_sqs_queue.orders_stock_result_queue.url
}

output "order_cancelled_topic_arn" {
  value = aws_sns_topic.order_cancelled.arn
}

output "inventory_order_cancelled_queue_url" {
  value = aws_sqs_queue.inventory_order_cancelled_queue.url
}
