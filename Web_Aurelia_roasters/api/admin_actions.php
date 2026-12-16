<?php
require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/stock_alert_helpers.php';
require_once __DIR__ . '/business_rules.php';

if (!isset($_SESSION['user']) || $_SESSION['user']['role'] !== 'admin') {
    header('Content-Type: application/json');
    http_response_code(403);
    echo json_encode(['success' => false, 'unauthorized' => true, 'message' => 'Admin access required.']);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET' && ($_GET['action'] ?? '') === 'export_csv') {
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="aurelia-orders-' . date('Y-m-d') . '.csv"');

    $out = fopen('php://output', 'w');
    fputcsv($out, ['Order Code', 'Date', 'Customer Name', 'Email', 'Phone', 'Fulfillment', 'Pickup Time', 'Address / Branch', 'Payment Method', 'Payment Ref', 'Promo Code', 'Discount (PHP)', 'Loyalty Points Used', 'Items', 'Total (PHP)', 'Status']);

    $orders = $pdo->query("
        SELECT o.*, u.full_name, u.email
        FROM orders o
        JOIN users u ON u.id = o.user_id
        ORDER BY o.created_at DESC
    ")->fetchAll();

    $itemStmt = $pdo->prepare("
        SELECT oi.quantity, oi.bag_weight, oi.grind_size, p.name
        FROM order_items oi
        JOIN products p ON p.id = oi.product_id
        WHERE oi.order_id = ?
    ");

    foreach ($orders as $o) {
        $itemStmt->execute([$o['id']]);
        $itemSummary = implode(' | ', array_map(
            fn($i) => "{$i['quantity']}x {$i['name']} ({$i['bag_weight']}, {$i['grind_size']})",
            $itemStmt->fetchAll()
        ));

        fputcsv($out, [
            $o['order_code'],
            $o['created_at'],
            $o['full_name'],
            $o['email'],
            $o['customer_phone'],
            $o['fulfillment_type'],
            $o['pickup_at'] ?? '',
            $o['delivery_address'],
            $o['payment_method'],
            $o['payment_reference'] ?? '',
            $o['promo_code'] ?? '',
            number_format((float)($o['discount_amount'] ?? 0), 2, '.', ''),
            (int)($o['loyalty_points_redeemed'] ?? 0),
            $itemSummary,
            number_format((float)$o['total_amount'], 2, '.', ''),
            $o['status'],
        ]);
    }
    fclose($out);
    exit;
}

header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] === 'GET' && ($_GET['action'] ?? '') === 'dashboard') {
    $totalRevenue   = (float)$pdo->query("SELECT COALESCE(SUM(total_amount), 0) FROM orders WHERE status != 'Cancelled'")->fetchColumn();
    $activeOrders   = (int)$pdo->query("SELECT COUNT(*) FROM orders WHERE status IN ('Pending', 'Brewing & Roasting', 'Out for Delivery', 'Ready for Pickup')")->fetchColumn();
    $totalCustomers = (int)$pdo->query("SELECT COUNT(*) FROM users WHERE role = 'customer'")->fetchColumn();
    $lowStockCount  = (int)$pdo->query("SELECT COUNT(*) FROM products WHERE is_active = 1 AND stock <= 10")->fetchColumn();

    $orders = $pdo->query("
        SELECT o.*, u.full_name, u.email
        FROM orders o
        JOIN users u ON u.id = o.user_id
        ORDER BY o.created_at DESC
    ")->fetchAll();

    $itemStmt = $pdo->prepare("
        SELECT oi.quantity, oi.grind_size, oi.bag_weight, p.name
        FROM order_items oi
        JOIN products p ON p.id = oi.product_id
        WHERE oi.order_id = ?
    ");
    foreach ($orders as &$ord) {
        $itemStmt->execute([$ord['id']]);
        $ord['items'] = $itemStmt->fetchAll();
    }
    unset($ord);

    $products = $pdo->query("SELECT * FROM products WHERE is_active = 1 ORDER BY stock ASC")->fetchAll();

    $customers = $pdo->query("
        SELECT u.id, u.full_name, u.email, u.phone, u.saved_address, u.created_at,
            COUNT(o.id) AS order_count,
            COALESCE(SUM(o.total_amount), 0) AS total_spent
        FROM users u
        LEFT JOIN orders o ON o.user_id = u.id AND o.status != 'Cancelled'
        WHERE u.role = 'customer'
        GROUP BY u.id
        ORDER BY u.created_at DESC
    ")->fetchAll();

    $promos = $pdo->query("SELECT * FROM promo_codes ORDER BY created_at DESC")->fetchAll();

    $audioDir = __DIR__ . '/../assets/audio/';
    $tracks = [];
    if (is_dir($audioDir)) {
        foreach (scandir($audioDir) as $file) {
            if ($file === '.' || $file === '..') continue;
            $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
            if (in_array($ext, ['mp3', 'wav', 'ogg', 'm4a'], true)) {
                $tracks[] = [
                    'filename' => $file,
                    'title'    => ucwords(trim(preg_replace('/[-_]+/', ' ', pathinfo($file, PATHINFO_FILENAME)))),
                    'size_mb'  => round(filesize($audioDir . $file) / 1048576, 2),
                    'src'      => 'assets/audio/' . rawurlencode($file),
                ];
            }
        }
    }

    $revRows = array_reverse($pdo->query("
        SELECT DATE(created_at) AS order_date, SUM(total_amount) AS revenue
        FROM orders
        WHERE status != 'Cancelled'
        GROUP BY DATE(created_at)
        ORDER BY order_date DESC
        LIMIT 7
    ")->fetchAll());

    $topRows = $pdo->query("
        SELECT p.name, SUM(oi.quantity * IF(oi.bag_weight = '1kg', 4, 1)) AS units_sold
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id AND o.status != 'Cancelled'
        JOIN products p ON p.id = oi.product_id
        GROUP BY p.id, p.name
        ORDER BY units_sold DESC
        LIMIT 5
    ")->fetchAll();

    echo json_encode([
        'success'      => true,
        'admin'        => $_SESSION['user'],
        'csrf_token'   => $_SESSION['csrf_token'],
        'kpis'         => [
            'totalRevenue'   => $totalRevenue,
            'activeOrders'   => $activeOrders,
            'totalCustomers' => $totalCustomers,
            'lowStockCount'  => $lowStockCount,
        ],
        'analytics'    => [
            'dailyRevenue' => $revRows,
            'topProducts'  => $topRows,
        ],
        'orders'       => $orders,
        'products'     => $products,
        'customers'    => $customers,
        'promos'       => $promos,
        'music_tracks' => $tracks,
    ]);
    exit;
}

$contentType = $_SERVER['CONTENT_TYPE'] ?? '';
$input = str_contains($contentType, 'application/json')
    ? (json_decode(file_get_contents('php://input'), true) ?? [])
    : $_POST;

verify_csrf($input);
$action = $input['action'] ?? '';

function delete_local_upload(string $relativePath): void {
    if (!str_starts_with($relativePath, 'assets/uploads/')) return;
    $baseDir = realpath(__DIR__ . '/../assets/uploads/');
    $target  = realpath(__DIR__ . '/../' . $relativePath);
    if ($baseDir && $target && str_starts_with($target, $baseDir) && is_file($target)) {
        unlink($target);
    }
}

if ($action === 'update_order_status') {
    $orderId   = (int)($input['order_id'] ?? 0);
    $newStatus = $input['status'] ?? '';
    $allowed   = ['Pending', 'Brewing & Roasting', 'Out for Delivery', 'Ready for Pickup', 'Completed', 'Cancelled'];

    if (!in_array($newStatus, $allowed, true)) {
        echo json_encode(['success' => false, 'message' => 'Invalid status value.']);
        exit;
    }

    try {
        $pdo->beginTransaction();
        $ordStmt = $pdo->prepare("
            SELECT id, status, fulfillment_type, user_id, loyalty_points_redeemed, loyalty_points_earned
            FROM orders
            WHERE id = ?
            FOR UPDATE
        ");
        $ordStmt->execute([$orderId]);
        $order = $ordStmt->fetch();
        if (!$order) throw new Exception('Order not found.');
        if ($order['fulfillment_type'] === 'pickup' && $newStatus === 'Out for Delivery') {
            throw new Exception('Pickup orders must use the Ready for Pickup status.');
        }
        if ($order['fulfillment_type'] === 'delivery' && $newStatus === 'Ready for Pickup') {
            throw new Exception('Delivery orders cannot be marked ready for pickup.');
        }

        $oldStatus = $order['status'];
        if ($oldStatus !== $newStatus) {
            if ($oldStatus === 'Completed') {
                throw new Exception('Completed orders cannot be changed to another status.');
            }

            $itemsStmt = $pdo->prepare("SELECT product_id, bag_weight, quantity FROM order_items WHERE order_id = ?");
            $itemsStmt->execute([$orderId]);
            $orderItems = $itemsStmt->fetchAll();

            if ($oldStatus !== 'Cancelled' && $newStatus === 'Cancelled') {
                $stockLookup = $pdo->prepare("SELECT name, stock FROM products WHERE id = ? FOR UPDATE");
                $stockStmt = $pdo->prepare("UPDATE products SET stock = stock + ? WHERE id = ?");
                foreach ($orderItems as $oi) {
                    $units = ($oi['bag_weight'] === '1kg') ? 4 * (int)$oi['quantity'] : (int)$oi['quantity'];
                    $productId = (int)$oi['product_id'];
                    $stockLookup->execute([$productId]);
                    $product = $stockLookup->fetch();
                    if (!$product) {
                        throw new Exception('A product in this order no longer exists.');
                    }
                    $stockStmt->execute([$units, $productId]);
                    if (should_notify_restock_subscribers(
                        (int)$product['stock'],
                        (int)$product['stock'] + $units
                    )) {
                        notify_stock_alert_subscribers($pdo, $productId, $product['name']);
                    }
                }
            } elseif ($oldStatus === 'Cancelled' && $newStatus !== 'Cancelled') {
                $checkProd  = $pdo->prepare("SELECT name, stock FROM products WHERE id = ? FOR UPDATE");
                $deductStmt = $pdo->prepare("UPDATE products SET stock = stock - ? WHERE id = ?");
                foreach ($orderItems as $oi) {
                    $units = ($oi['bag_weight'] === '1kg') ? 4 * (int)$oi['quantity'] : (int)$oi['quantity'];
                    $checkProd->execute([(int)$oi['product_id']]);
                    $p = $checkProd->fetch();
                    if (!$p) {
                        throw new Exception('A product in this order no longer exists.');
                    }
                    if ((int)$p['stock'] < $units) {
                        throw new Exception("Cannot reactivate order: insufficient stock for {$p['name']}.");
                    }
                    $deductStmt->execute([$units, (int)$oi['product_id']]);
                }

            }

            foreach (loyalty_transition_entries(
                $oldStatus,
                $newStatus,
                (int)$order['loyalty_points_redeemed'],
                (int)$order['loyalty_points_earned']
            ) as $entry) {
                $customerId = (int)$order['user_id'];
                $pointsDelta = (int)$entry['points_delta'];
                $pdo->prepare('INSERT IGNORE INTO loyalty_accounts (user_id) VALUES (?)')
                    ->execute([$customerId]);

                if ($entry['reason'] === 'redeemed') {
                    $balanceStmt = $pdo->prepare('SELECT points FROM loyalty_accounts WHERE user_id = ? FOR UPDATE');
                    $balanceStmt->execute([$customerId]);
                    if ((int)$balanceStmt->fetchColumn() < abs($pointsDelta)) {
                        throw new Exception('Cannot reactivate order: the refunded loyalty points have already been spent.');
                    }
                }

                $pdo->prepare('UPDATE loyalty_accounts SET points = points + ? WHERE user_id = ?')
                    ->execute([$pointsDelta, $customerId]);
                $pdo->prepare("
                    INSERT INTO loyalty_transactions (user_id, order_id, points_delta, reason)
                    VALUES (?, ?, ?, ?)
                ")->execute([$customerId, $orderId, $pointsDelta, $entry['reason']]);
            }
            
            if ($newStatus === 'Out for Delivery') {
                $pdo->prepare("
                    UPDATE orders
                    SET status = ?,
                        rider_lat = (rider_lat + delivery_lat) / 2,
                        rider_lng = (rider_lng + delivery_lng) / 2
                    WHERE id = ?
                ")->execute([$newStatus, $orderId]);
            } elseif ($newStatus === 'Completed') {
                $pdo->prepare("
                    UPDATE orders
                    SET status = ?,
                        rider_lat = delivery_lat,
                        rider_lng = delivery_lng
                    WHERE id = ?
                ")->execute([$newStatus, $orderId]);
            } else {
                $pdo->prepare("UPDATE orders SET status = ? WHERE id = ?")->execute([$newStatus, $orderId]);
            }
        }

        $pdo->commit();
        echo json_encode(['success' => true, 'message' => "Order status updated to {$newStatus}."]);
    } catch (Exception $ex) {
        $pdo->rollBack();
        echo json_encode(['success' => false, 'message' => $ex->getMessage()]);
    }
    exit;
}

if ($action === 'restock_product') {
    $productId = (int)($input['product_id'] ?? 0);
    $addQty    = max(1, (int)($input['add_qty'] ?? 10));
    $pdo->beginTransaction();
    $productStmt = $pdo->prepare("SELECT name, stock FROM products WHERE id = ? FOR UPDATE");
    $productStmt->execute([$productId]);
    $product = $productStmt->fetch();
    if (!$product) {
        $pdo->rollBack();
        http_response_code(404);
        echo json_encode(['success' => false, 'message' => 'Product not found.']);
        exit;
    }

    $pdo->prepare("UPDATE products SET stock = stock + ? WHERE id = ?")->execute([$addQty, $productId]);
    if (should_notify_restock_subscribers((int)$product['stock'], (int)$product['stock'] + $addQty)) {
        notify_stock_alert_subscribers($pdo, $productId, $product['name']);
    }
    $pdo->commit();
    echo json_encode(['success' => true, 'message' => "Added +{$addQty} bags (250g) to inventory."]);
    exit;
}

if ($action === 'save_product') {
    $productId = (int)($input['product_id'] ?? 0);
    foreach (['blend_code', 'name', 'category', 'roast_level', 'roast_date', 'origin_region', 'altitude', 'process_method', 'notes', 'allergen_info', 'image_url'] as $field) {
        if (isset($input[$field]) && !is_string($input[$field])) {
            echo json_encode(['success' => false, 'message' => 'Product fields must be submitted as text.']);
            exit;
        }
    }

    $blendCode = strtoupper(preg_replace('/[^A-Z0-9-]/i', '', trim($input['blend_code'] ?? '')));
    $name      = trim($input['name'] ?? '');
    $category  = in_array($input['category'] ?? '', ['Single Origin', 'Espresso', 'Cold Brew'], true) ? $input['category'] : 'Single Origin';
    $roast     = trim($input['roast_level'] ?? 'Medium Roast');
    $roastDate = trim($input['roast_date'] ?? date('Y-m-d'));
    $origin    = trim($input['origin_region'] ?? 'Single Estate');
    $altitude  = trim($input['altitude'] ?? '1,800 MASL');
    $process   = trim($input['process_method'] ?? 'Washed');
    $acidity   = max(1, min(5, (int)($input['acidity'] ?? 3)));
    $body      = max(1, min(5, (int)($input['body'] ?? 3)));
    $sweetness = max(1, min(5, (int)($input['sweetness'] ?? 4)));
    $rawPrice  = $input['price'] ?? 0;
    $price     = is_scalar($rawPrice) && is_numeric($rawPrice) ? (float)$rawPrice : 0.0;
    $rawStock  = $input['stock'] ?? 25;
    $validatedStock = is_scalar($rawStock) ? filter_var($rawStock, FILTER_VALIDATE_INT) : false;
    $stock     = $validatedStock === false ? -1 : $validatedStock;
    $notes     = trim($input['notes'] ?? '');
    $rawAllergenInfo = $input['allergen_info'] ?? '';
    $allergenInfo = is_string($rawAllergenInfo) ? trim($rawAllergenInfo) : '';
    $imageUrl  = trim($input['image_url'] ?? '');

    $productTextLimits = [
        'Blend Code' => [$blendCode, 30],
        'Blend Name' => [$name, 140],
        'Roast Level' => [$roast, 60],
        'Origin Region' => [$origin, 120],
        'Altitude' => [$altitude, 60],
        'Process Method' => [$process, 80],
        'Tasting Notes' => [$notes, 2000],
        'Allergen Information' => [$allergenInfo, 500],
        'Image URL' => [$imageUrl, 500],
    ];
    foreach ($productTextLimits as $field => [$value, $maxLength]) {
        if (!is_text_length_valid($value, 0, $maxLength)) {
            echo json_encode(['success' => false, 'message' => "{$field} must be {$maxLength} characters or fewer."]);
            exit;
        }
    }

    if (!$blendCode || !$name || !$notes || !$allergenInfo || $price <= 0) {
        echo json_encode(['success' => false, 'message' => 'Please complete Blend Code, Name, Price (> 0), Tasting Notes, and Allergen Information (max 500 characters).']);
        exit;
    }
    if (!is_finite($price) || $price > 99999999.99) {
        echo json_encode(['success' => false, 'message' => 'Price must be a positive amount no greater than 99,999,999.99.']);
        exit;
    }
    if ($stock < 0 || $stock > 2147483647) {
        echo json_encode(['success' => false, 'message' => 'Stock must be a whole number between 0 and 2,147,483,647.']);
        exit;
    }

    $dt = DateTime::createFromFormat('Y-m-d', $roastDate);
    if (!$dt || $dt->format('Y-m-d') !== $roastDate) {
        echo json_encode(['success' => false, 'message' => 'Invalid Roast Date format. Please use YYYY-MM-DD.']);
        exit;
    }

    // Prevent duplicate unique Blend Code
    $codeCheck = $pdo->prepare("SELECT id FROM products WHERE blend_code = ? AND id != ?");
    $codeCheck->execute([$blendCode, $productId]);
    if ($codeCheck->fetch()) {
        echo json_encode(['success' => false, 'message' => 'Blend Code "' . $blendCode . '" is already assigned to another coffee lot.']);
        exit;
    }

    // Prevent duplicate active Blend Name
    $dupStmt = $pdo->prepare("SELECT id FROM products WHERE LOWER(name) = LOWER(?) AND is_active = 1 AND id != ?");
    $dupStmt->execute([$name, $productId]);
    if ($dupStmt->fetch()) {
        echo json_encode(['success' => false, 'message' => 'A coffee blend named "' . $name . '" already exists.']);
        exit;
    }

    $oldImage = '';
    $oldStock = 0;
    if ($productId > 0) {
        $cur = $pdo->prepare("SELECT image_url, stock FROM products WHERE id = ?");
        $cur->execute([$productId]);
        $productState = $cur->fetch();
        $oldImage = (string)($productState['image_url'] ?? '');
        $oldStock = (int)($productState['stock'] ?? 0);
    }

    if (!empty($_FILES['image_file']['name']) && $_FILES['image_file']['error'] === UPLOAD_ERR_OK) {
        if ($_FILES['image_file']['size'] > 5 * 1024 * 1024) {
            echo json_encode(['success' => false, 'message' => 'Product image must be under 5MB.']);
            exit;
        }
        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mime = $finfo->file($_FILES['image_file']['tmp_name']);
        $mimeMap = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
        if (!isset($mimeMap[$mime])) {
            echo json_encode(['success' => false, 'message' => 'Invalid image file. Upload JPG, PNG, or WEBP.']);
            exit;
        }

        $uploadDir = __DIR__ . '/../assets/uploads/';
        if (!is_dir($uploadDir)) mkdir($uploadDir, 0755, true);
        $fileName = 'blend_' . time() . '_' . bin2hex(random_bytes(3)) . '.' . $mimeMap[$mime];
        if (move_uploaded_file($_FILES['image_file']['tmp_name'], $uploadDir . $fileName)) {
            if ($oldImage) delete_local_upload($oldImage);
            $imageUrl = 'assets/uploads/' . $fileName;
        }
    }

    if ($productId > 0) {
        if (!$imageUrl) {
            $imageUrl = $oldImage ?: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80';
        }
        $stmt = $pdo->prepare("
            UPDATE products
            SET blend_code = ?, name = ?, category = ?, roast_level = ?, roast_date = ?,
                origin_region = ?, altitude = ?, process_method = ?,
                acidity = ?, body = ?, sweetness = ?, price = ?, stock = ?, notes = ?, allergen_info = ?, image_url = ?
            WHERE id = ?
        ");
        $pdo->beginTransaction();
        $stockLookup = $pdo->prepare('SELECT stock FROM products WHERE id = ? FOR UPDATE');
        $stockLookup->execute([$productId]);
        $currentStock = $stockLookup->fetchColumn();
        if ($currentStock === false) {
            $pdo->rollBack();
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Product not found.']);
            exit;
        }
        $oldStock = (int)$currentStock;
        $stmt->execute([$blendCode, $name, $category, $roast, $roastDate, $origin, $altitude, $process, $acidity, $body, $sweetness, $price, $stock, $notes, $allergenInfo, $imageUrl, $productId]);
        if (should_notify_restock_subscribers($oldStock, $stock)) {
            notify_stock_alert_subscribers($pdo, $productId, $name);
        }
        $pdo->commit();
        echo json_encode(['success' => true, 'message' => "{$name} ({$blendCode}) updated successfully."]);
    } else {
        if (!$imageUrl) {
            $imageUrl = 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80';
        }
        $stmt = $pdo->prepare("
            INSERT INTO products (blend_code, name, category, roast_level, roast_date, origin_region, altitude, process_method, acidity, body, sweetness, price, stock, rating, notes, allergen_info, image_url)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 4.9, ?, ?, ?)
        ");
        $stmt->execute([$blendCode, $name, $category, $roast, $roastDate, $origin, $altitude, $process, $acidity, $body, $sweetness, $price, $stock, $notes, $allergenInfo, $imageUrl]);
        echo json_encode(['success' => true, 'message' => "{$name} ({$blendCode}) is now live on the storefront!"]);
    }
    exit;
}

if ($action === 'delete_product') {
    $productId = (int)($input['product_id'] ?? 0);
    $cur = $pdo->prepare("SELECT image_url FROM products WHERE id = ?");
    $cur->execute([$productId]);
    $img = (string)$cur->fetchColumn();
    if ($img) delete_local_upload($img);

    $pdo->prepare("UPDATE products SET is_active = 0 WHERE id = ?")->execute([$productId]);
    echo json_encode(['success' => true, 'message' => 'Coffee blend deleted from active inventory.']);
    exit;
}

if ($action === 'save_promo') {
    foreach (['code', 'expires_at'] as $field) {
        if (isset($input[$field]) && !is_string($input[$field])) {
            echo json_encode(['success' => false, 'message' => 'Promo code and expiration date must be text values.']);
            exit;
        }
    }

    $code    = strtoupper(preg_replace('/[^A-Z0-9_-]/i', '', trim($input['code'] ?? '')));
    $rawType = $input['discount_type'] ?? 'percent';
    $type    = is_string($rawType) ? $rawType : '';
    $rawValue = $input['discount_value'] ?? 10;
    $rawMinimum = $input['min_order'] ?? 0;
    $val     = is_scalar($rawValue) && is_numeric($rawValue) ? (float)$rawValue : -1.0;
    $min     = is_scalar($rawMinimum) && is_numeric($rawMinimum) ? (float)$rawMinimum : -1.0;
    $rawMaxUses = $input['max_uses'] ?? 0;
    $maxUses = is_scalar($rawMaxUses) ? filter_var($rawMaxUses, FILTER_VALIDATE_INT) : false;

    $rawExp = trim($input['expires_at'] ?? '');
    $expiresAt = null;
    if ($rawExp !== '') {
        $dt = DateTime::createFromFormat('Y-m-d', $rawExp);
        if (!$dt || $dt->format('Y-m-d') !== $rawExp) {
            echo json_encode(['success' => false, 'message' => 'Invalid expiration date format (use YYYY-MM-DD).']);
            exit;
        }
        $expiresAt = $rawExp;
    }

    if (!is_text_length_valid($code, 3, 30)) {
        echo json_encode(['success' => false, 'message' => 'Promo code must be between 3 and 30 characters.']);
        exit;
    }
    if (!in_array($type, ['percent', 'fixed', 'freeship'], true)) {
        echo json_encode(['success' => false, 'message' => 'Choose a supported promo discount type.']);
        exit;
    }
    if (!is_finite($val) || $val < 0 || $val > 99999999.99 || ($type === 'percent' && $val > 100)) {
        echo json_encode(['success' => false, 'message' => 'Discount value is outside the allowed range. Percent discounts cannot exceed 100%.']);
        exit;
    }
    if (!is_finite($min) || $min < 0 || $min > 99999999.99) {
        echo json_encode(['success' => false, 'message' => 'Minimum order must be between 0 and 99,999,999.99.']);
        exit;
    }
    if ($maxUses === false || $maxUses < 0 || $maxUses > 2147483647) {
        echo json_encode(['success' => false, 'message' => 'Maximum uses must be a whole number between 0 and 2,147,483,647.']);
        exit;
    }

    $stmt = $pdo->prepare("
        INSERT INTO promo_codes (code, discount_type, discount_value, min_order, max_uses, expires_at, is_active)
        VALUES (?, ?, ?, ?, ?, ?, 1)
        ON DUPLICATE KEY UPDATE
            discount_type = VALUES(discount_type),
            discount_value = VALUES(discount_value),
            min_order = VALUES(min_order),
            max_uses = VALUES(max_uses),
            expires_at = VALUES(expires_at),
            is_active = 1
    ");
    $stmt->execute([$code, $type, $val, $min, $maxUses, $expiresAt]);
    echo json_encode(['success' => true, 'message' => "Promo code {$code} saved!"]);
    exit;
}

if ($action === 'toggle_promo') {
    $promoId = (int)($input['promo_id'] ?? 0);
    $pdo->prepare("UPDATE promo_codes SET is_active = IF(is_active = 1, 0, 1) WHERE id = ?")->execute([$promoId]);
    echo json_encode(['success' => true, 'message' => 'Promo code status updated.']);
    exit;
}

if ($action === 'delete_promo') {
    $promoId = (int)($input['promo_id'] ?? 0);
    $pdo->prepare("DELETE FROM promo_codes WHERE id = ?")->execute([$promoId]);
    echo json_encode(['success' => true, 'message' => 'Promo code deleted.']);
    exit;
}

if ($action === 'upload_music') {
    if (empty($_FILES['audio_files']['name'][0])) {
        echo json_encode(['success' => false, 'message' => 'Please choose at least one MP3/WAV/OGG file.']);
        exit;
    }

    $audioDir = __DIR__ . '/../assets/audio/';
    if (!is_dir($audioDir)) mkdir($audioDir, 0755, true);

    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $allowedMimes = ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/mp4', 'audio/x-m4a'];
    $allowedExt = ['mp3', 'wav', 'ogg', 'm4a'];
    $uploaded = 0;

    foreach ($_FILES['audio_files']['name'] as $idx => $origName) {
        if ($_FILES['audio_files']['error'][$idx] !== UPLOAD_ERR_OK) continue;
        if ($_FILES['audio_files']['size'][$idx] > 20 * 1024 * 1024) continue;

        $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
        $mime = $finfo->file($_FILES['audio_files']['tmp_name'][$idx]);
        if (!in_array($ext, $allowedExt, true) || !in_array($mime, $allowedMimes, true)) continue;

        $base = preg_replace('/[^a-zA-Z0-9_-]+/', '-', pathinfo($origName, PATHINFO_FILENAME));
        $base = trim($base, '-') ?: 'roastery-track-' . time();
        $destFile = $base . '.' . $ext;

        if (move_uploaded_file($_FILES['audio_files']['tmp_name'][$idx], $audioDir . $destFile)) {
            $uploaded++;
        }
    }

    echo json_encode([
        'success' => $uploaded > 0,
        'message' => $uploaded > 0 ? "Uploaded {$uploaded} audio track(s) to lounge playlist!" : 'No valid audio files uploaded (max 20MB per file).',
    ]);
    exit;
}

if ($action === 'delete_music') {
    $file = basename((string)($input['filename'] ?? ''));
    $audioDir = realpath(__DIR__ . '/../assets/audio/');
    $target = $audioDir ? realpath($audioDir . DIRECTORY_SEPARATOR . $file) : false;

    if ($target && $audioDir && str_starts_with($target, $audioDir) && is_file($target)) {
        unlink($target);
        echo json_encode(['success' => true, 'message' => "Removed {$file} from lounge playlist."]);
    } else {
        echo json_encode(['success' => false, 'message' => 'Audio file not found.']);
    }
    exit;
}

echo json_encode(['success' => false, 'message' => 'Unknown admin action.']);
