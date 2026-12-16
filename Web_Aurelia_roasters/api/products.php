<?php
require_once __DIR__ . '/../config/db.php';
header('Content-Type: application/json');

if (($_GET['action'] ?? '') === 'reviews') {
    $pid = (int)($_GET['product_id'] ?? 0);
    $stmt = $pdo->prepare("
        SELECT r.rating, r.comment, r.created_at, u.full_name
        FROM reviews r
        JOIN users u ON u.id = r.user_id
        WHERE r.product_id = ?
        ORDER BY r.created_at DESC
        LIMIT 15
    ");
    $stmt->execute([$pid]);
    echo json_encode(['success' => true, 'reviews' => $stmt->fetchAll()]);
    exit;
}

$stmt = $pdo->query("
    SELECT p.id, p.blend_code, p.name, p.category, p.roast_level, p.roast_date,
        p.origin_region, p.altitude, p.process_method,
        p.acidity, p.body, p.sweetness, p.price, p.stock, p.rating, p.notes, p.allergen_info, p.image_url,
        COUNT(r.id) AS review_count
    FROM products p
    LEFT JOIN reviews r ON r.product_id = p.id
    WHERE p.is_active = 1
    GROUP BY p.id
    ORDER BY p.id ASC
");
$products = $stmt->fetchAll();

$favorites = [];
$alertSubscriptions = [];
if (isset($_SESSION['user'])) {
    $favStmt = $pdo->prepare("SELECT product_id FROM user_favorites WHERE user_id = ?");
    $favStmt->execute([(int)$_SESSION['user']['id']]);
    $favorites = array_map('intval', $favStmt->fetchAll(PDO::FETCH_COLUMN));

    $alertStmt = $pdo->prepare("SELECT product_id FROM stock_alert_subscriptions WHERE user_id = ?");
    $alertStmt->execute([(int)$_SESSION['user']['id']]);
    $alertSubscriptions = array_map('intval', $alertStmt->fetchAll(PDO::FETCH_COLUMN));
}

echo json_encode([
    'success'   => true,
    'products'  => $products,
    'favorites' => $favorites,
    'alert_subscriptions' => $alertSubscriptions,
]);
