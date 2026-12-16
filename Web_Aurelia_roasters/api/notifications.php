<?php
require_once __DIR__ . '/../config/db.php';
header('Content-Type: application/json');

if (!isset($_SESSION['user'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'auth_required' => true, 'message' => 'Please sign in first.']);
    exit;
}

$userId = (int)$_SESSION['user']['id'];

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $stmt = $pdo->prepare(
        'SELECT id, product_id, message, is_read, created_at
        FROM customer_notifications
        WHERE user_id = ?
        ORDER BY created_at DESC
        LIMIT 30'
    );
    $stmt->execute([$userId]);
    $unreadStmt = $pdo->prepare(
        'SELECT COUNT(*) FROM customer_notifications WHERE user_id = ? AND is_read = 0'
    );
    $unreadStmt->execute([$userId]);

    echo json_encode([
        'success' => true,
        'notifications' => $stmt->fetchAll(),
        'unread_count' => (int)$unreadStmt->fetchColumn(),
    ]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: GET, POST');
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'This request method is not supported.']);
    exit;
}

$rawBody = file_get_contents('php://input');
$input = $rawBody !== '' ? json_decode($rawBody, true) : $_POST;
if (!is_array($input)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Invalid notification request.']);
    exit;
}

verify_csrf($input);
$action = is_string($input['action'] ?? null) ? $input['action'] : '';

if ($action === 'subscribe_stock_alert') {
    $rawProductId = $input['product_id'] ?? null;
    $productId = is_scalar($rawProductId) ? filter_var($rawProductId, FILTER_VALIDATE_INT) : false;
    if (!$productId || $productId < 1) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Select a valid product.']);
        exit;
    }

    $pdo->beginTransaction();
    $productStmt = $pdo->prepare('SELECT name, stock, is_active FROM products WHERE id = ? FOR UPDATE');
    $productStmt->execute([$productId]);
    $product = $productStmt->fetch();
    if (!$product || !(int)$product['is_active']) {
        $pdo->rollBack();
        http_response_code(404);
        echo json_encode(['success' => false, 'message' => 'This coffee blend is no longer available.']);
        exit;
    }
    if ((int)$product['stock'] > 0) {
        $pdo->rollBack();
        echo json_encode(['success' => false, 'message' => 'This blend is already back in stock.']);
        exit;
    }

    $stmt = $pdo->prepare(
        'INSERT IGNORE INTO stock_alert_subscriptions (user_id, product_id) VALUES (?, ?)'
    );
    $stmt->execute([$userId, $productId]);
    $pdo->commit();
    echo json_encode([
        'success' => true,
        'subscribed' => $stmt->rowCount() > 0,
        'message' => $stmt->rowCount() > 0
            ? "We'll notify you when {$product['name']} is back in stock."
            : 'You are already subscribed to this restock alert.',
    ]);
    exit;
}

if ($action === 'mark_read') {
    $rawNotificationId = $input['notification_id'] ?? null;
    $notificationId = is_scalar($rawNotificationId)
        ? filter_var($rawNotificationId, FILTER_VALIDATE_INT)
        : false;
    if (!$notificationId || $notificationId < 1) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Select a valid notification.']);
        exit;
    }

    $stmt = $pdo->prepare(
        'UPDATE customer_notifications SET is_read = 1 WHERE id = ? AND user_id = ?'
    );
    $stmt->execute([$notificationId, $userId]);
    echo json_encode(['success' => true, 'message' => 'Notification marked as read.']);
    exit;
}

http_response_code(400);
echo json_encode(['success' => false, 'message' => 'Invalid notification action.']);
