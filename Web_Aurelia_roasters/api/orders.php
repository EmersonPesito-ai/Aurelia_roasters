<?php
require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/stock_alert_helpers.php';
require_once __DIR__ . '/business_rules.php';
header('Content-Type: application/json');
date_default_timezone_set('Asia/Manila');

$BRANCHES = [
    'Cabadbaran City' => [
        'lat'     => 9.1228,
        'lng'     => 125.5347,
        'address' => 'Poblacion, Cabadbaran City, Agusan del Norte',
        'phone'   => '+63 917 555 0195',
    ],
    'Butuan City' => [
        'lat'     => 8.9475,
        'lng'     => 125.5406,
        'address' => 'J.C. Aquino Ave., Butuan City, Agusan del Norte',
        'phone'   => '+63 917 555 0196',
    ],
];

// Operating Hours: 7:00 AM – 9:00 PM Philippine Time
function is_store_open(): bool {
    $hour = (int)date('G');
    return ($hour >= 7 && $hour < 21);
}

function evaluate_promo(PDO $pdo, string $rawCode, float $subtotal): array {
    $code = strtoupper(trim($rawCode));
    if ($code === '') {
        return ['valid' => false, 'code' => '', 'discount_type' => '', 'discount_value' => 0, 'min_order' => 0, 'discount' => 0.0, 'free_shipping' => false, 'message' => ''];
    }

    $stmt = $pdo->prepare("SELECT * FROM promo_codes WHERE code = ? AND is_active = 1");
    $stmt->execute([$code]);
    $promo = $stmt->fetch();

    if (!$promo) {
        return ['valid' => false, 'code' => '', 'discount_type' => '', 'discount_value' => 0, 'min_order' => 0, 'discount' => 0.0, 'free_shipping' => false, 'message' => 'Invalid or inactive promo code.'];
    }
    if (!empty($promo['expires_at']) && $promo['expires_at'] < date('Y-m-d')) {
        return ['valid' => false, 'code' => '', 'discount_type' => '', 'discount_value' => 0, 'min_order' => 0, 'discount' => 0.0, 'free_shipping' => false, 'message' => "Promo code {$code} has expired."];
    }
    if ((int)$promo['max_uses'] > 0 && (int)$promo['used_count'] >= (int)$promo['max_uses']) {
        return ['valid' => false, 'code' => '', 'discount_type' => '', 'discount_value' => 0, 'min_order' => 0, 'discount' => 0.0, 'free_shipping' => false, 'message' => "Promo code {$code} has reached its redemption limit."];
    }
    if ($subtotal < (float)$promo['min_order']) {
        return [
            'valid' => false,
            'code' => '',
            'discount_type' => '',
            'discount_value' => 0,
            'min_order' => (float)$promo['min_order'],
            'discount' => 0.0,
            'free_shipping' => false,
            'message' => "Minimum order of ₱" . number_format((float)$promo['min_order'], 2) . " required for {$code}.",
        ];
    }

    $discount = 0.0;
    $freeShip = false;
    if ($promo['discount_type'] === 'percent') {
        $discount = round($subtotal * ((float)$promo['discount_value'] / 100), 2);
    } elseif ($promo['discount_type'] === 'fixed') {
        $discount = min($subtotal, (float)$promo['discount_value']);
    } elseif ($promo['discount_type'] === 'freeship') {
        $freeShip = true;
    }

    return [
        'valid'          => true,
        'id'             => (int)$promo['id'],
        'code'           => $code,
        'discount_type'  => $promo['discount_type'],
        'discount_value' => (float)$promo['discount_value'],
        'min_order'      => (float)$promo['min_order'],
        'discount'       => $discount,
        'free_shipping'  => $freeShip,
        'message'        => $freeShip ? "Code {$code} applied: Complimentary Shipping!" : "Code {$code} applied: -₱" . number_format($discount, 2),
    ];
}

// Public GET: Store Operating Status
if ($_SERVER['REQUEST_METHOD'] === 'GET' && ($_GET['action'] ?? '') === 'store_status') {
    echo json_encode([
        'success' => true,
        'is_open' => is_store_open(),
        'hours'   => 'Monday – Sunday, 7:00 AM – 9:00 PM',
        'branches'=> array_keys($BRANCHES),
    ]);
    exit;
}

// Public GET: Live Order Map & Status Tracking
if ($_SERVER['REQUEST_METHOD'] === 'GET' && ($_GET['action'] ?? '') === 'track_order') {
    header('Cache-Control: no-store, private');
    $code = strtoupper(trim($_GET['order_code'] ?? ''));
    if ($code === '') {
        echo json_encode(['success' => false, 'message' => 'Enter an order code (e.g. AUR-261208-C3D4) to track.']);
        exit;
    }

    $stmt = $pdo->prepare("
        SELECT order_code, branch, delivery_city, fulfillment_type, pickup_at, status
        FROM orders
        WHERE order_code = ?
    ");
    $stmt->execute([$code]);
    $order = $stmt->fetch();

    if (!$order) {
        echo json_encode(['success' => false, 'message' => "Order {$code} was not found."]);
        exit;
    }

    $banners = $order['fulfillment_type'] === 'pickup'
        ? [
            'Pending'            => 'Pickup order received! Waiting for barista confirmation.',
            'Brewing & Roasting' => 'Your pickup order is being prepared at our ' . $order['branch'] . ' branch.',
            'Ready for Pickup'   => 'Your order is ready at our ' . $order['branch'] . ' branch for collection.',
            'Completed'          => 'Your pickup order is complete. Enjoy your brew!',
            'Cancelled'          => 'This pickup order was cancelled.',
        ]
        : [
            'Pending'            => 'Order received! Waiting for barista confirmation.',
            'Brewing & Roasting' => 'Your coffee is freshly grinding, roasting, and packing at our ' . $order['branch'] . ' branch.',
            'Out for Delivery'   => 'Your coffee is out for delivery!',
            'Completed'          => 'Your coffee has been delivered. Enjoy your brew!',
            'Cancelled'          => 'This order was cancelled.',
        ];

    $branchInfo = $BRANCHES[$order['branch']] ?? $BRANCHES['Butuan City'];

    echo json_encode([
        'success'       => true,
        'order'         => $order,
        'status_banner' => $banners[$order['status']] ?? $order['status'],
        'branch_info'   => $branchInfo,
    ]);
    exit;
}

// Public GET: Promo Code Validation
if ($_SERVER['REQUEST_METHOD'] === 'GET' && ($_GET['action'] ?? '') === 'validate_promo') {
    $code = $_GET['code'] ?? '';
    $subtotal = max(0, (float)($_GET['subtotal'] ?? 0));
    echo json_encode(evaluate_promo($pdo, $code, $subtotal));
    exit;
}

if (!isset($_SESSION['user'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'auth_required' => true, 'message' => 'Please sign in to manage or place orders.']);
    exit;
}

$userId = (int)$_SESSION['user']['id'];

if ($_SERVER['REQUEST_METHOD'] === 'GET' && ($_GET['action'] ?? '') === 'my_orders') {
    $stmt = $pdo->prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC");
    $stmt->execute([$userId]);
    $orders = $stmt->fetchAll();

    $itemStmt = $pdo->prepare("
        SELECT oi.product_id, oi.grind_size, oi.bag_weight, oi.quantity, oi.unit_price,
            p.name, p.roast_level, p.price AS current_price, p.stock, p.is_active,
            r.rating AS user_rating
        FROM order_items oi
        JOIN products p ON p.id = oi.product_id
        LEFT JOIN reviews r ON r.order_id = oi.order_id AND r.product_id = oi.product_id AND r.user_id = ?
        WHERE oi.order_id = ?
    ");

    foreach ($orders as &$order) {
        $itemStmt->execute([$userId, $order['id']]);
        $order['items'] = $itemStmt->fetchAll();
    }

    $pointsStmt = $pdo->prepare('SELECT points FROM loyalty_accounts WHERE user_id = ?');
    $pointsStmt->execute([$userId]);
    $loyaltyPoints = (int)$pointsStmt->fetchColumn();

    echo json_encode([
        'success' => true,
        'orders' => $orders,
        'loyalty_points' => $loyaltyPoints,
    ]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $contentType = $_SERVER['CONTENT_TYPE'] ?? '';
    $input = str_contains($contentType, 'application/json')
        ? (json_decode(file_get_contents('php://input'), true) ?? [])
        : $_POST;

    verify_csrf($input);
    $action = $input['action'] ?? 'create_order';

    if ($action === 'toggle_favorite') {
        $pid = (int)($input['product_id'] ?? 0);
        $check = $pdo->prepare("SELECT 1 FROM user_favorites WHERE user_id = ? AND product_id = ?");
        $check->execute([$userId, $pid]);

        if ($check->fetch()) {
            $pdo->prepare("DELETE FROM user_favorites WHERE user_id = ? AND product_id = ?")->execute([$userId, $pid]);
            $favorited = false;
        } else {
            $pdo->prepare("INSERT INTO user_favorites (user_id, product_id) VALUES (?, ?)")->execute([$userId, $pid]);
            $favorited = true;
        }
        echo json_encode(['success' => true, 'favorited' => $favorited]);
        exit;
    }

    if ($action === 'submit_review') {
        $orderId = (int)($input['order_id'] ?? 0);
        $pid     = (int)($input['product_id'] ?? 0);
        $rating  = max(1, min(5, (int)($input['rating'] ?? 5)));
        $rawComment = $input['comment'] ?? '';
        $comment = is_string($rawComment) ? trim($rawComment) : '';

        if (!is_text_length_valid($comment, 3, 300)) {
            echo json_encode(['success' => false, 'message' => 'Tasting comments must be between 3 and 300 characters.']);
            exit;
        }

        $verifyOrd = $pdo->prepare("
            SELECT o.id FROM orders o
            JOIN order_items oi ON oi.order_id = o.id
            WHERE o.id = ? AND o.user_id = ? AND o.status = 'Completed' AND oi.product_id = ?
        ");
        $verifyOrd->execute([$orderId, $userId, $pid]);
        if (!$verifyOrd->fetch()) {
            echo json_encode(['success' => false, 'message' => 'Only completed orders can be reviewed.']);
            exit;
        }

        $revStmt = $pdo->prepare("
            INSERT INTO reviews (product_id, user_id, order_id, rating, comment)
            VALUES (?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE rating = VALUES(rating), comment = VALUES(comment)
        ");
        $revStmt->execute([$pid, $userId, $orderId, $rating, $comment]);

        $avgStmt = $pdo->prepare("SELECT ROUND(AVG(rating), 1) FROM reviews WHERE product_id = ?");
        $avgStmt->execute([$pid]);
        $newAvg = $avgStmt->fetchColumn() ?: 4.9;

        $pdo->prepare("UPDATE products SET rating = ? WHERE id = ?")->execute([$newAvg, $pid]);

        echo json_encode(['success' => true, 'message' => 'Thank you! Your verified review has been published.']);
        exit;
    }

    if ($action === 'cancel_order') {
        $orderId = (int)($input['order_id'] ?? 0);
        try {
            $pdo->beginTransaction();

            $ordStmt = $pdo->prepare("
                SELECT id, order_code, status, loyalty_points_redeemed
                FROM orders
                WHERE id = ? AND user_id = ?
                FOR UPDATE
            ");
            $ordStmt->execute([$orderId, $userId]);
            $order = $ordStmt->fetch();

            if (!$order) throw new Exception('Order not found.');
            if ($order['status'] !== 'Pending') throw new Exception('Only Pending orders can be cancelled.');

            $itemsStmt = $pdo->prepare("SELECT product_id, bag_weight, quantity FROM order_items WHERE order_id = ?");
            $itemsStmt->execute([$orderId]);

            $productStmt = $pdo->prepare("SELECT name, stock FROM products WHERE id = ? FOR UPDATE");
            $restoreStmt = $pdo->prepare("UPDATE products SET stock = stock + ? WHERE id = ?");
            foreach ($itemsStmt->fetchAll() as $oi) {
                $units = ($oi['bag_weight'] === '1kg') ? 4 * (int)$oi['quantity'] : (int)$oi['quantity'];
                $productId = (int)$oi['product_id'];
                $productStmt->execute([$productId]);
                $product = $productStmt->fetch();
                if (!$product) throw new Exception('A product in this order no longer exists.');
                $restoreStmt->execute([$units, $productId]);
                if ((int)$product['stock'] <= 0) {
                    notify_stock_alert_subscribers($pdo, $productId, $product['name']);
                }
            }

            $pointsRedeemed = (int)$order['loyalty_points_redeemed'];
            if ($pointsRedeemed > 0) {
                $pdo->prepare('INSERT IGNORE INTO loyalty_accounts (user_id) VALUES (?)')->execute([$userId]);
                $pdo->prepare('UPDATE loyalty_accounts SET points = points + ? WHERE user_id = ?')
                    ->execute([$pointsRedeemed, $userId]);
                $pdo->prepare("
                    INSERT INTO loyalty_transactions (user_id, order_id, points_delta, reason)
                    VALUES (?, ?, ?, 'refund')
                ")->execute([$userId, $orderId, $pointsRedeemed]);
            }

            $pdo->prepare("UPDATE orders SET status = 'Cancelled' WHERE id = ?")->execute([$orderId]);
            $pdo->commit();
            if ($pointsRedeemed > 0) {
                $_SESSION['user']['loyalty_points'] = (int)($_SESSION['user']['loyalty_points'] ?? 0) + $pointsRedeemed;
            }
            echo json_encode(['success' => true, 'message' => "Order {$order['order_code']} cancelled and stock restored."]);
        } catch (Exception $ex) {
            $pdo->rollBack();
            echo json_encode(['success' => false, 'message' => $ex->getMessage()]);
        }
        exit;
    }

    // Create Order — Enforce Operating Hours (7:00 AM – 9:00 PM)
    if (!is_store_open()) {
        echo json_encode([
            'success' => false,
            'message' => 'Store is currently CLOSED. Operating hours are 7:00 AM – 9:00 PM (Cabadbaran & Butuan Branches).'
        ]);
        exit;
    }

    $rawFulfillmentType = $input['fulfillment_type'] ?? 'delivery';
    $fulfillmentType = is_string($rawFulfillmentType) ? trim($rawFulfillmentType) : '';
    if (!in_array($fulfillmentType, ['delivery', 'pickup'], true)) {
        echo json_encode(['success' => false, 'message' => 'Choose delivery or branch pickup.']);
        exit;
    }

    // Both delivery and pickup are limited to the two staffed branches.
    $rawDeliveryCity = $input['delivery_city'] ?? '';
    $deliveryCity = is_string($rawDeliveryCity) ? trim($rawDeliveryCity) : '';
    $allowedAreas = ['Cabadbaran City', 'Butuan City'];
    if (!in_array($deliveryCity, $allowedAreas, true)) {
        echo json_encode([
            'success' => false,
            'message' => 'Choose the Cabadbaran City or Butuan City branch.'
        ]);
        exit;
    }

    $branch   = $deliveryCity;
    $origin   = $BRANCHES[$branch];
    $destLat  = $fulfillmentType === 'pickup'
        ? $origin['lat']
        : (!empty($input['delivery_lat']) ? (float)$input['delivery_lat'] : ($origin['lat'] + 0.0045));
    $destLng  = $fulfillmentType === 'pickup'
        ? $origin['lng']
        : (!empty($input['delivery_lng']) ? (float)$input['delivery_lng'] : ($origin['lng'] + 0.0045));
    $riderLat = $origin['lat'];
    $riderLng = $origin['lng'];

    $items = is_string($input['items'] ?? null)
        ? (json_decode($input['items'], true) ?? [])
        : ($input['items'] ?? []);

    $rawAddress = $input['delivery_address'] ?? '';
    $rawPhone = $input['customer_phone'] ?? '';
    $rawPayment = $input['payment_method'] ?? 'Cash on Delivery';
    $rawPaymentRef = $input['payment_reference'] ?? '';
    $rawPromoValue = $input['promo_code'] ?? '';
    $address = is_string($rawAddress) ? trim($rawAddress) : '';
    $phone = is_string($rawPhone) ? trim($rawPhone) : '';
    $payment = is_string($rawPayment) ? trim($rawPayment) : '';
    $paymentRef = is_string($rawPaymentRef) ? trim($rawPaymentRef) : '';
    $rawPromo = is_string($rawPromoValue) ? trim($rawPromoValue) : '';
    $rawPickupSchedule = $input['pickup_schedule'] ?? 'asap';
    $pickupSchedule = is_string($rawPickupSchedule) ? trim($rawPickupSchedule) : '';
    $rawPickupAtValue = $input['pickup_at'] ?? '';
    $rawPickupAt = is_string($rawPickupAtValue) ? trim($rawPickupAtValue) : '';
    $rawRequestedPoints = $input['loyalty_points_to_redeem'] ?? 0;
    $requestedPoints = is_scalar($rawRequestedPoints)
        ? filter_var($rawRequestedPoints, FILTER_VALIDATE_INT)
        : false;

    $allowedGrinds  = ['Whole Bean', 'Espresso', 'Pour-Over / V60', 'French Press'];
    $allowedWeights = ['250g', '1kg'];

    if (empty($items)) {
        echo json_encode(['success' => false, 'message' => 'Your cart is empty.']);
        exit;
    }
    if ($fulfillmentType === 'delivery' && !is_text_length_valid($address, 5, 238)) {
        echo json_encode(['success' => false, 'message' => 'Delivery address must be between 5 and 238 characters.']);
        exit;
    }
    if (!is_text_length_valid($phone, 6, 40)) {
        echo json_encode(['success' => false, 'message' => 'Phone number must be between 6 and 40 characters.']);
        exit;
    }
    if (!in_array($payment, ['Cash on Delivery', 'GCash / E-Wallet'], true)) {
        echo json_encode(['success' => false, 'message' => 'Choose a supported payment method.']);
        exit;
    }
    if (!is_text_length_valid($paymentRef, 0, 100)) {
        echo json_encode(['success' => false, 'message' => 'Payment reference must be 100 characters or fewer.']);
        exit;
    }
    if (!is_text_length_valid($rawPromo, 0, 30)) {
        echo json_encode(['success' => false, 'message' => 'Promo code must be 30 characters or fewer.']);
        exit;
    }
    if ($requestedPoints === false || $requestedPoints < 0 || $requestedPoints % 100 !== 0) {
        echo json_encode(['success' => false, 'message' => 'Loyalty points must be redeemed in 100-point increments.']);
        exit;
    }
    if ($payment === 'GCash / E-Wallet' && strlen($paymentRef) < 4) {
        echo json_encode(['success' => false, 'message' => 'Please enter your GCash / E-Wallet Reference Number.']);
        exit;
    }

    $pickupAt = null;
    if ($fulfillmentType === 'pickup' && !in_array($pickupSchedule, ['asap', 'slot'], true)) {
        echo json_encode(['success' => false, 'message' => 'Choose ASAP pickup or a valid half-hour pickup time.']);
        exit;
    }
    if ($fulfillmentType === 'pickup' && $pickupSchedule === 'slot' && $rawPickupAt === '') {
        echo json_encode(['success' => false, 'message' => 'Choose an available half-hour pickup time.']);
        exit;
    }
    if ($fulfillmentType === 'pickup' && $pickupSchedule === 'asap' && $rawPickupAt !== '') {
        echo json_encode(['success' => false, 'message' => 'ASAP pickup should not include a scheduled time.']);
        exit;
    }
    if ($fulfillmentType === 'pickup' && $pickupSchedule === 'slot') {
        $pickupAt = parse_pickup_datetime($rawPickupAt, new DateTimeImmutable('now', new DateTimeZone('Asia/Manila')));
        if (!$pickupAt) {
            echo json_encode(['success' => false, 'message' => 'Choose a future, same-day pickup time in a half-hour slot between 7:00 AM and 8:30 PM.']);
            exit;
        }
    }

    $proofPath = '';
    if (!empty($_FILES['payment_proof']['name']) && $_FILES['payment_proof']['error'] === UPLOAD_ERR_OK) {
        if ($_FILES['payment_proof']['size'] > 5 * 1024 * 1024) {
            echo json_encode(['success' => false, 'message' => 'Payment screenshot must be under 5MB.']);
            exit;
        }
        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mime = $finfo->file($_FILES['payment_proof']['tmp_name']);
        $mimeMap = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
        if (!isset($mimeMap[$mime])) {
            echo json_encode(['success' => false, 'message' => 'Invalid image format. Upload JPG, PNG, or WEBP.']);
            exit;
        }

        $proofDir = __DIR__ . '/../assets/uploads/proofs/';
        if (!is_dir($proofDir)) mkdir($proofDir, 0755, true);
        $proofFile = 'proof_' . time() . '_' . bin2hex(random_bytes(3)) . '.' . $mimeMap[$mime];
        if (move_uploaded_file($_FILES['payment_proof']['tmp_name'], $proofDir . $proofFile)) {
            $proofPath = 'assets/uploads/proofs/' . $proofFile;
        }
    }

    try {
        $pdo->beginTransaction();

        $subtotal = 0.0;
        $verifiedItems = [];

        $prodStmt = $pdo->prepare("SELECT id, name, price, stock, is_active FROM products WHERE id = ? FOR UPDATE");
        foreach ($items as $item) {
            $pid    = (int)($item['id'] ?? 0);
            $qty    = max(1, (int)($item['qty'] ?? 1));
            $grind  = in_array($item['grind'] ?? '', $allowedGrinds, true) ? $item['grind'] : 'Whole Bean';
            $weight = in_array($item['weight'] ?? '', $allowedWeights, true) ? $item['weight'] : '250g';

            $prodStmt->execute([$pid]);
            $product = $prodStmt->fetch();

            if (!$product || !(int)$product['is_active']) {
                throw new Exception("One of the selected coffee blends is no longer available.");
            }

            $stockUnitsNeeded = ($weight === '1kg') ? 4 * $qty : $qty;
            if ((int)$product['stock'] < $stockUnitsNeeded) {
                throw new Exception("Insufficient stock for {$product['name']} ({$product['stock']} × 250g bags left).");
            }

            $unitPrice = ($weight === '1kg') ? round((float)$product['price'] * 3.4, 2) : (float)$product['price'];
            $subtotal += $unitPrice * $qty;

            $verifiedItems[] = [
                'id'          => (int)$product['id'],
                'grind'       => $grind,
                'weight'      => $weight,
                'qty'         => $qty,
                'stock_units' => $stockUnitsNeeded,
                'price'       => $unitPrice,
            ];
        }

        $promoEval     = evaluate_promo($pdo, $rawPromo, $subtotal);
        $discountAmt   = $promoEval['valid'] ? $promoEval['discount'] : 0.0;
        $appliedCode   = $promoEval['valid'] ? $promoEval['code'] : '';
        $discountedSub = max(0, $subtotal - $discountAmt);
        $pdo->prepare('INSERT IGNORE INTO loyalty_accounts (user_id) VALUES (?)')->execute([$userId]);
        $balanceStmt = $pdo->prepare('SELECT points FROM loyalty_accounts WHERE user_id = ? FOR UPDATE');
        $balanceStmt->execute([$userId]);
        $loyaltyBalance = (int)$balanceStmt->fetchColumn();
        if (!is_valid_loyalty_redemption($requestedPoints, $loyaltyBalance, $discountedSub)) {
            if ($requestedPoints > $discountedSub) {
                throw new Exception('Loyalty redemption cannot exceed the eligible order subtotal.');
            }
            if ($requestedPoints > $loyaltyBalance) {
                throw new Exception('You do not have enough loyalty points for that redemption.');
            }
            throw new Exception('Loyalty points must be redeemed in 100-point increments.');
        }

        $loyaltyDiscount = (float)$requestedPoints;
        $shipping = $fulfillmentType === 'pickup'
            ? 0.0
            : (($discountedSub >= 2500 || ($promoEval['valid'] && $promoEval['free_shipping'])) ? 0.0 : 150.0);
        $totalAmount = round($discountedSub - $loyaltyDiscount + $shipping, 2);
        $pointsEarned = loyalty_points_for_spend($discountedSub - $loyaltyDiscount);

        $fullAddress = $fulfillmentType === 'pickup'
            ? "Pickup at {$branch} Branch"
            : "{$address}, {$deliveryCity}";
        if (!is_text_length_valid($fullAddress, 1, 255)) {
            throw new Exception('The saved delivery address exceeds the 255-character limit.');
        }
        $orderCode = 'AUR-' . date('ymd') . '-' . strtoupper(bin2hex(random_bytes(6)));
        $orderStmt = $pdo->prepare("
            INSERT INTO orders (
                order_code, user_id, branch, delivery_city, fulfillment_type, pickup_at,
                total_amount, discount_amount, loyalty_points_redeemed, loyalty_points_earned, promo_code,
                customer_phone, delivery_address, delivery_lat, delivery_lng, rider_lat, rider_lng,
                payment_method, payment_reference, payment_proof, status
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
        ");
        $orderStmt->execute([
            $orderCode, $userId, $branch, $deliveryCity, $fulfillmentType,
            $pickupAt ? $pickupAt->format('Y-m-d H:i:s') : null,
            $totalAmount, $discountAmt, $requestedPoints, $pointsEarned, $appliedCode,
            $phone, $fullAddress, $destLat, $destLng, $riderLat, $riderLng,
            $payment, $paymentRef, $proofPath,
        ]);
        $orderId = (int)$pdo->lastInsertId();

        if ($promoEval['valid'] && !empty($promoEval['id'])) {
            $pdo->prepare("UPDATE promo_codes SET used_count = used_count + 1 WHERE id = ?")->execute([$promoEval['id']]);
        }

        $insertItem = $pdo->prepare("
            INSERT INTO order_items (order_id, product_id, grind_size, bag_weight, quantity, unit_price)
            VALUES (?, ?, ?, ?, ?, ?)
        ");
        $deductStock = $pdo->prepare("UPDATE products SET stock = stock - ? WHERE id = ?");

        foreach ($verifiedItems as $v) {
            $insertItem->execute([$orderId, $v['id'], $v['grind'], $v['weight'], $v['qty'], $v['price']]);
            $deductStock->execute([$v['stock_units'], $v['id']]);
        }

        if ($requestedPoints > 0) {
            $pdo->prepare('UPDATE loyalty_accounts SET points = points - ? WHERE user_id = ?')
                ->execute([$requestedPoints, $userId]);
            $pdo->prepare("
                INSERT INTO loyalty_transactions (user_id, order_id, points_delta, reason)
                VALUES (?, ?, ?, 'redeemed')
            ")->execute([$userId, $orderId, -$requestedPoints]);
        }

        if ($fulfillmentType === 'delivery') {
            $pdo->prepare("UPDATE users SET phone = ?, saved_address = ? WHERE id = ?")
                ->execute([$phone, $fullAddress, $userId]);
            $_SESSION['user']['saved_address'] = $fullAddress;
        } else {
            $pdo->prepare("UPDATE users SET phone = ? WHERE id = ?")->execute([$phone, $userId]);
        }
        $_SESSION['user']['phone'] = $phone;
        $_SESSION['user']['loyalty_points'] = $loyaltyBalance - $requestedPoints;

        $pdo->commit();
        echo json_encode([
            'success'    => true,
            'message'    => "Order {$orderCode} confirmed at {$branch} Branch!",
            'order_code' => $orderCode,
            'branch'     => $branch,
            'loyalty_points' => $_SESSION['user']['loyalty_points'],
            'user'       => $_SESSION['user'],
        ]);
    } catch (Exception $ex) {
        $pdo->rollBack();
        echo json_encode(['success' => false, 'message' => $ex->getMessage()]);
    }
    exit;
}