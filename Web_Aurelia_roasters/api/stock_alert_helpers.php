<?php

function notify_stock_alert_subscribers(PDO $pdo, int $productId, string $productName): void
{
    $subscribers = $pdo->prepare('SELECT user_id FROM stock_alert_subscriptions WHERE product_id = ?');
    $subscribers->execute([$productId]);
    $userIds = $subscribers->fetchAll(PDO::FETCH_COLUMN);
    if (!$userIds) {
        return;
    }

    $insert = $pdo->prepare(
        'INSERT INTO customer_notifications (user_id, product_id, message) VALUES (?, ?, ?)'
    );
    $message = "{$productName} is back in stock.";
    foreach ($userIds as $userId) {
        $insert->execute([(int)$userId, $productId, $message]);
    }

    $pdo->prepare('DELETE FROM stock_alert_subscriptions WHERE product_id = ?')->execute([$productId]);
}
